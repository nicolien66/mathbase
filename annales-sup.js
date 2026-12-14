/* ── ANNALES DU SUPÉRIEUR ──
   Sujets d'examens et de concours des cursus de la page Matières (hors
   matières scolaires) : licences, médecine, BTS, bac pro, concours…

   Le catalogue (data/annales-sup.json) donne pour chaque fichier sa partie,
   son bouton, son année d'études et l'adresse du PDF d'origine. Le serveur
   en garde une copie en base : un fichier est copié la première fois qu'on
   l'ouvre, ou d'avance par l'administrateur (POST /admin/annales-sup/copier).
   La copie sert ensuite même si le site d'origine ferme ou déplace le PDF.

   Les routes de lecture sont publiques : le lecteur de PDF du navigateur
   (iframe) n'envoie pas l'en-tête d'authentification. */
const fs = require("fs");
const path = require("path");

const FICHIER_CATALOGUE = path.join(__dirname, "data", "annales-sup.json");
const TAILLE_MAX = 40 * 1024 * 1024;       // au-delà, on renvoie vers l'original
const DELAI_TELECHARGEMENT = 90 * 1000;

module.exports = function installerAnnalesSup(app, pool, auth, requireAdmin) {
  let catalogue = [];
  let parId = new Map();
  function charger() {
    try {
      catalogue = JSON.parse(fs.readFileSync(FICHIER_CATALOGUE, "utf8"));
    } catch (e) {
      console.error("annales-sup : catalogue illisible —", e.message);
      catalogue = [];
    }
    parId = new Map();
    catalogue.forEach(e => { if (!parId.has(e.id)) parId.set(e.id, e); });
    console.log(`annales-sup : ${catalogue.length} entrées, ${parId.size} fichiers`);
  }
  charger();

  const pret = pool.query(`
    CREATE TABLE IF NOT EXISTS annales_sup_fichiers (
      id         TEXT PRIMARY KEY,
      url        TEXT NOT NULL,
      contenu    BYTEA,
      type       TEXT,
      taille     INTEGER,
      etat       TEXT NOT NULL DEFAULT 'copie',   -- copie | echec | trop_gros
      erreur     TEXT,
      maj        TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`).catch(e => console.error("annales-sup : table —", e.message));

  /* état des copies, pour marquer dans la liste ce qui est déjà sur le site */
  let etats = new Map();
  async function lireEtats() {
    await pret;
    try {
      const r = await pool.query("SELECT id, etat FROM annales_sup_fichiers");
      etats = new Map(r.rows.map(x => [x.id, x.etat]));
    } catch (_) {}
  }
  lireEtats();

  async function telecharger(url) {
    const ctrl = new AbortController();
    const minuteur = setTimeout(() => ctrl.abort(), DELAI_TELECHARGEMENT);
    try {
      const r = await fetch(url, {
        signal: ctrl.signal, redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept": "application/pdf,text/html;q=0.9,*/*;q=0.8",
          "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
          "Referer": new URL(url).origin + "/",
        },
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const long = Number(r.headers.get("content-length") || 0);
      if (long > TAILLE_MAX) return { tropGros: true };
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > TAILLE_MAX) return { tropGros: true };
      const type = (r.headers.get("content-type") || "").split(";")[0].trim();
      /* une page HTML d'erreur servie en 200 n'est pas un sujet */
      if (buf.slice(0, 5).toString() !== "%PDF-" && !/pdf/i.test(type))
        throw new Error("le site n'a pas renvoyé un PDF (" + (type || "type inconnu") + ")");
      return { buf, type: "application/pdf" };
    } finally { clearTimeout(minuteur); }
  }

  async function copier(e) {
    await pret;
    try {
      const t = await telecharger(e.url);
      if (t.tropGros) {
        await pool.query(`INSERT INTO annales_sup_fichiers (id, url, etat) VALUES ($1,$2,'trop_gros')
          ON CONFLICT (id) DO UPDATE SET etat='trop_gros', contenu=NULL, maj=NOW()`, [e.id, e.url]);
        etats.set(e.id, "trop_gros");
        return null;
      }
      await pool.query(`INSERT INTO annales_sup_fichiers (id, url, contenu, type, taille, etat)
        VALUES ($1,$2,$3,$4,$5,'copie')
        ON CONFLICT (id) DO UPDATE SET contenu=$3, type=$4, taille=$5, etat='copie', erreur=NULL, maj=NOW()`,
        [e.id, e.url, t.buf, t.type, t.buf.length]);
      etats.set(e.id, "copie");
      return t.buf;
    } catch (err) {
      await pool.query(`INSERT INTO annales_sup_fichiers (id, url, etat, erreur) VALUES ($1,$2,'echec',$3)
        ON CONFLICT (id) DO UPDATE SET etat=CASE WHEN annales_sup_fichiers.contenu IS NULL THEN 'echec' ELSE annales_sup_fichiers.etat END,
        erreur=$3, maj=NOW()`, [e.id, e.url, String(err.message || err).slice(0, 300)]).catch(() => {});
      if (!etats.has(e.id) || etats.get(e.id) !== "copie") etats.set(e.id, "echec");
      return null;
    }
  }

  /* liste : le catalogue, filtré par partie (?g=) et bouton (?f=) */
  app.get("/annales-sup/catalogue", (req, res) => {
    const g = String(req.query.g || ""), f = String(req.query.f || "");
    let liste = catalogue;
    if (g) liste = liste.filter(e => e.g === g);
    if (f) liste = liste.filter(e => e.f === f || e.f === "");
    res.set("Cache-Control", "no-cache");
    res.json({
      entrees: liste.map(e => ({ ...e, copie: etats.get(e.id) === "copie" })),
    });
  });

  /* compte par bouton, pour la page Matières (badge « Annales ») */
  app.get("/annales-sup/comptes", (req, res) => {
    const c = {};
    const vus = new Set();
    catalogue.forEach(e => {
      const k = e.g + "/" + e.f;
      const u = k + "#" + e.id;
      if (vus.has(u)) return;
      vus.add(u);
      c[k] = (c[k] || 0) + 1;
    });
    res.set("Cache-Control", "public, max-age=300");
    res.json(c);
  });

  /* le fichier : copie en base, sinon copiée maintenant, sinon l'original */
  app.get("/annales-sup/f/:id", async (req, res) => {
    const e = parId.get(req.params.id);
    if (!e) return res.status(404).send("Sujet inconnu.");
    await pret;
    try {
      const r = await pool.query("SELECT contenu, type FROM annales_sup_fichiers WHERE id=$1 AND contenu IS NOT NULL", [e.id]);
      let buf = r.rows[0] && r.rows[0].contenu;
      if (!buf) buf = await copier(e);
      if (!buf) return res.redirect(302, e.url);
      res.set("Content-Type", "application/pdf");
      res.set("Content-Disposition", `inline; filename="${e.id}.pdf"`);
      res.set("Cache-Control", "public, max-age=86400");
      res.send(buf);
    } catch (err) {
      res.redirect(302, e.url);
    }
  });

  /* ── administration : copie de tout le catalogue en tâche de fond ── */
  let travail = null;
  app.post("/admin/annales-sup/copier", auth, requireAdmin, async (req, res) => {
    if (travail && travail.enCours) return res.json(travail);
    await lireEtats();
    const refaire = !!(req.body && req.body.refaireEchecs);
    const aFaire = [...parId.values()].filter(e => {
      const s = etats.get(e.id);
      return !s || (refaire && s === "echec");
    });
    travail = { enCours: true, total: aFaire.length, faits: 0, copies: 0, echecs: 0, debut: new Date() };
    res.json(travail);
    const file = aFaire.slice();
    const ouvrier = async () => {
      while (file.length) {
        const e = file.shift();
        const buf = await copier(e);
        await new Promise(r => setTimeout(r, 1500));
        travail.faits++;
        if (buf) travail.copies++; else travail.echecs++;
      }
    };
    await Promise.all([ouvrier(), ouvrier()]);
    travail.enCours = false;
    travail.fin = new Date();
  });

  app.get("/admin/annales-sup/etat", auth, requireAdmin, async (req, res) => {
    await lireEtats();
    const r = await pool.query(`SELECT etat, COUNT(*)::int n, COALESCE(SUM(taille),0)::bigint octets
      FROM annales_sup_fichiers GROUP BY etat`).catch(() => ({ rows: [] }));
    const ech = await pool.query(`SELECT id, url, erreur FROM annales_sup_fichiers WHERE etat <> 'copie' ORDER BY maj DESC LIMIT 50`)
      .catch(() => ({ rows: [] }));
    res.json({ fichiers: parId.size, entrees: catalogue.length, par_etat: r.rows, travail, echecs: ech.rows });
  });
};
