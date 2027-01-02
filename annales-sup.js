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
const zlib = require("zlib");

const FICHIER_CATALOGUE = path.join(__dirname, "data", "annales-sup.json");
/* programmes officiels ou types (années, options, matières ou UE) de chaque bouton */
const FICHIER_PROGRAMMES = path.join(__dirname, "data", "annales-programmes.json");
let PROGRAMMES = {};
try { PROGRAMMES = JSON.parse(fs.readFileSync(FICHIER_PROGRAMMES, "utf8")); }
catch (e) { if (e.code !== "ENOENT") console.error("annales-sup : programmes illisibles —", e.message); }
const TAILLE_MAX = 40 * 1024 * 1024;       // au-delà, on renvoie vers l'original
const DELAI_TELECHARGEMENT = 90 * 1000;

/* ── fiche de chaque sujet : établissement, année de cursus, domaine ──
   Ces trois informations servent à trier et regrouper les sujets. Elles
   viennent de l'entrée elle-même quand la source les donne, sinon elles sont
   déduites de la source, de l'adresse du fichier et de l'année d'études. */
let LIBELLES = {};
try { LIBELLES = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "annales-sup-libelles.json"), "utf8")); } catch (_) {}

const ETAB_PAR_SOURCE = [
  [/^APMEP/, "Examen national du BTS (Éducation nationale)"],
  [/agronomiques et vétérinaires/, "Concours commun Agro-Véto (écoles d'agronomie et vétérinaires)"],
  [/^ENS \(rapports/, "ENS (banque commune Ulm, Lyon, Paris-Saclay, Rennes)"],
  [/facultés de droit/, "Faculté de droit (recueil Pamplemousse, université non précisée)"],
  [/^CRCF/, "Examen national DCG / DSCG (ministère de l'Enseignement supérieur)"],
  [/Centrale-Supélec/, "Concours Centrale-Supélec"],
  [/Concours commun INP/, "Concours commun INP"],
  [/Mines-Ponts/, "Concours commun Mines-Ponts"],
  [/Université de Bourgogne/, "Université de Bourgogne (UFR STAPS, Dijon)"],
  [/annales IRA|\(IRA\)/, "Instituts régionaux d'administration (IRA)"],
  [/Finances publiques/, "DGFiP (concours des finances publiques)"],
  [/pénitentiaires/, "Administration pénitentiaire (ENAP)"],
  [/greffes/, "École nationale des greffes"],
  [/police/i, "Police nationale"],
  [/Gendarmerie/, "Gendarmerie nationale"],
  [/\(INSP\)/, "Institut national du service public (INSP)"],
  [/\(ENM\)/, "École nationale de la magistrature (ENM)"],
  [/territoriale/, "Fonction publique territoriale (CNFPT / INET)"],
  [/^CNG/, "Épreuves nationales de médecine (CNG)"],
  [/Lyon 1/, "Université Claude Bernard Lyon 1"],
  [/^L'Etudiant/, "Examen national (Éducation nationale)"],
  [/Saint-Cyr/, "École spéciale militaire de Saint-Cyr"],
  [/Marine nationale/, "École navale"],
];
function etablissementDe(e, sourceEtab) {
  if (e.etablissement) return e.etablissement;
  if (sourceEtab && sourceEtab.get(e.source)) return sourceEtab.get(e.source);
  if (/Banque X-ENS/.test(e.titre)) return "École polytechnique et ENS (banque X-ENS)";
  const t = ETAB_PAR_SOURCE.find(([re]) => re.test(e.source || ""));
  if (t) {
    if (/Lyon 1/.test(t[1])) { const fac = (e.titre.match(/faculté ([^,—]+)/i) || [])[1]; if (fac) return t[1] + " — faculté " + fac.trim(); }
    return t[1];
  }
  return e.source || "";
}
function anneeCursusDe(e) {
  const n = e.niveau || "", g = e.g;
  let m;
  if ((m = n.match(/\bL ?([123])\b/)) && !/L1 à L3/.test(n))
    return "Licence " + (m[1] === "1" ? "1re" : m[1] + "e") + " année (L" + m[1] + ")";
  if (/L1 à L3/.test(n)) return "Licence (L1 à L3)";
  if (g === "bts") return /^btsa-/.test(e.f) ? "BTSA 2e année (épreuves finales)" : "BTS 2e année (épreuves finales)";
  if (/^DCG/.test(n)) return "Bac+3 (DCG)";
  if (/^DSCG/.test(n)) return "Bac+5 (DSCG)";
  if (/^Bac pro/.test(n)) return "Bac pro (terminale)";
  if (/^CAP/.test(n)) return "CAP";
  if (g === "medecine" || /^Master [12] \(M[12]\)$/.test(n)) return n;
  if (/enseignement \(CRPE/.test(n)) return "Bac+3 à bac+5 (concours de recrutement des enseignants)";
  if (g === "instituts-d-etudes-politiques-sciences-po" || /médecins des armées/.test(n)) return "Après le bac (concours post-bac)";
  if (/CPGE|Concours D[12]|Concours BL|Concours D3|Concours BCPST|Concours Design|Concours scientifiques|rapports du jury|ECT/.test(n)) return "Bac+2 (concours après classe préparatoire)";
  if (/admission parallèle|pré-master/i.test(n)) return "Bac+2 / bac+3 (admission parallèle)";
  if (/étudiants de licence/.test(n)) return "Bac+2 / bac+3 (concours étudiants)";
  if (g === "ecoles-du-service-public" || /fonction publique/i.test(n)) return "Concours de la fonction publique (bac+3 à bac+5)";
  if (g === "ecoles-militaires-et-de-la-defense" && /^Concours d'entrée$/.test(n)) return "Concours d'officier (bac+3 à bac+5)";
  if (/^Concours/.test(n)) return n;
  if (/non précisée/.test(n)) return "Année non précisée";
  return n;
}
function domaineDe(e) {
  const G = LIBELLES[e.g];
  if (!G) return "";
  const b = e.f && G.items[e.f];
  return b ? G.titre + " › " + b : G.titre + " (toute la partie)";
}
const { classer, anneeCourte, unifierOptions } = require("./annales-classer");
const { lireEduscol } = require("./annales-eduscol");
function ficher(e, sourceEtab) {
  const anneeCursus = anneeCursusDe(e);
  return { ...e, etablissement: etablissementDe(e, sourceEtab), anneeCursus, annee: anneeCourte(anneeCursus),
           domaine: domaineDe(e), ...classer({ ...e }) };
}

module.exports = function installerAnnalesSup(app, pool, auth, requireAdmin) {
  let catalogue = [];
  let parId = new Map();
  let base = [];
  let dynamiques = new Map();   // id de source -> entrées extraites de sa page
  function charger() {
    try {
      base = JSON.parse(fs.readFileSync(FICHIER_CATALOGUE, "utf8"));
    } catch (e) {
      console.error("annales-sup : catalogue illisible —", e.message);
      base = [];
    }
    assembler();
  }
  function assembler() {
    const sourceEtab = new Map();
    try { lireSources().forEach(s => { if (s.etablissement) sourceEtab.set(s.source, s.etablissement); }); } catch (_) {}
    /* Éduscol publie le même fichier sous deux adresses : une seule entrée */
    const cleDe = e => e.url.replace(/^https?:\/\/(sti\.)?eduscol\.education\.fr\/(sti\/)?/, "eduscol:") + "|" + e.g + "|" + e.f;
    /* liens « de secours » (sujets Éduscol ajoutés au catalogue) : cachés quand la lecture automatique d'Éduscol
       a déjà des fichiers pour le même bouton et la même session */
    const lus = new Set();
    for (const liste of dynamiques.values())
      for (const e of liste)
        if (e.session && /eduscol\.education\.fr/.test(e.url)) lus.add(e.g + "|" + e.f + "|" + e.session);
    const gardes = base.filter(e => !(e.secours && lus.has(e.g + "|" + e.f + "|" + e.session)));
    const deja = new Set(gardes.map(cleDe));
    catalogue = gardes.map(e => ficher(e, sourceEtab));
    for (const liste of dynamiques.values())
      for (const e of liste) {
        /* banques professionnelles : pas d'enseignement général (français, maths…) ni de CAP */
        if (e.g === "filiere-professionnelle" && !e.f) continue;
        const k = cleDe(e);
        if (!deja.has(k)) { deja.add(k); catalogue.push(ficher(e, sourceEtab)); }
      }
    unifierOptions(catalogue);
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

  /* ── sources dynamiques ──
     Certaines universités publient leurs annales sur une page qui s'enrichit
     chaque année. data/annales-sup-sources.json décrit ces pages et des règles
     (expressions régulières sur le texte du lien et le nom du fichier) qui
     disent à quel bouton et à quelle année d'études rattacher chaque PDF.
     Le serveur relit ces pages (POST /admin/annales-sup/sources) et garde le
     résultat en base. */
  const FICHIER_SOURCES = path.join(__dirname, "data", "annales-sup-sources.json");
  const crypto = require("crypto");
  function lireSources() {
    try { return JSON.parse(fs.readFileSync(FICHIER_SOURCES, "utf8")); } catch (_) { return []; }
  }
  const pretDyn = pret.then(() => pool.query(`
    CREATE TABLE IF NOT EXISTS annales_sup_sources (
      id TEXT PRIMARY KEY, entrees JSONB NOT NULL DEFAULT '[]', nb INTEGER, ignores JSONB, erreur TEXT,
      maj TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`)).catch(e => console.error("annales-sup : table sources —", e.message));
  pretDyn.then(async () => {
    try {
      const r = await pool.query("SELECT id, entrees FROM annales_sup_sources");
      const valides = new Set(lireSources().map(x => x.id));
      r.rows.forEach(x => { if (valides.has(x.id)) dynamiques.set(x.id, x.entrees || []); });
      assembler();
      /* première mise en service : on lit les pages jamais lues */
      const jamais = lireSources().filter(x => !dynamiques.has(x.id));
      if (jamais.length) setTimeout(() => {
        if (enCours) return;
        enCours = { debut: new Date(), total: jamais.length, auto: true };
        rafraichirSources(jamais).catch(() => {}).finally(() => { enCours = null; });
      }, 20 * 1000);
    } catch (_) {}
  });

  const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
  function texte(h) {
    return h.replace(/<[^>]+>/g, " ")
      .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, c) => {
        if (c[0] === "#") { const n = c[1] === "x" || c[1] === "X" ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10); return isNaN(n) ? m : String.fromCodePoint(n); }
        return ENTITES[c.toLowerCase()] !== undefined ? ENTITES[c.toLowerCase()] : m;
      })
      .replace(/\s+/g, " ").trim();
  }
  function liensPdf(html, page) {
    const out = [], vus = new Set();
    const re = /<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html))) {
      let href = texte(m[2]);
      let u;
      try { u = new URL(href, page); } catch (_) { continue; }
      if (!/\.pdf$/i.test(u.pathname)) continue;
      u.hash = "";
      const url = u.href;
      if (vus.has(url)) continue;
      vus.add(url);
      out.push({ url, texte: texte(m[3]), fichier: decodeURIComponent(u.pathname.split("/").pop()).replace(/\.pdf$/i, "") });
    }
    return out;
  }
  function annee(t) {
    const m = t.match(/(20\d\d)\s*[-_/]\s*(20\d\d)/);
    if (m) return m[1] + "-" + m[2];
    const n = t.match(/20\d\d/);
    return n ? n[0] : "";
  }
  /* ChloroFil (enseignement agricole) : la liste n'apparaît qu'après l'envoi du
     formulaire de recherche (TYPO3) ; on rejoue ce formulaire pour chaque option. */
  async function lireChlorofil(src) {
    const ENTETES = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Accept-Language": "fr-FR,fr;q=0.9" };
    const r = await fetch(src.page, { headers: ENTETES });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const html = await r.text();
    const action = ([...html.matchAll(/<form[^>]*action="([^"]*)"/gi)].map(m => m[1]).find(a => a.includes(src.prefixe.replace(/^tx_|_[^_]*$/g, "").replace(/_/g, ""))) || "").replace(/&amp;/g, "&");
    const caches = [...html.matchAll(/<input\b[^>]*type="hidden"[^>]*>/gi)].map(m => m[0])
      .map(t => [(t.match(/name="([^"]*)"/) || [])[1], ((t.match(/value="([^"]*)"/) || [])[1] || "").replace(/&quot;/g, '"').replace(/&amp;/g, "&")])
      .filter(x => x[0] && x[0].includes(src.prefixe));
    if (!action || !caches.length) throw new Error("formulaire introuvable");
    const entrees = [], ignores = [];
    for (const [valeur, opt] of Object.entries(src.options)) {
      const corps = new URLSearchParams();
      caches.forEach(([n, v]) => corps.append(n, v));
      corps.set(src.prefixe + "[option]", valeur);
      ["annee", "zoneGeo", "session"].forEach(k => corps.set(src.prefixe + "[" + k + "]", ""));
      const rr = await fetch(new URL(action, src.page).href, { method: "POST", body: corps,
        headers: { ...ENTETES, "Content-Type": "application/x-www-form-urlencoded" } });
      if (!rr.ok) { ignores.push(valeur + " : HTTP " + rr.status); continue; }
      const page = await rr.text();
      const vus = new Map();
      for (const bloc of page.split('accordion-title-link-text">').slice(1)) {
        const epreuve = texte(bloc.slice(0, bloc.indexOf("</span>"))).replace(/\s*-\s*\d+\s*sujets?\s*$/i, "").trim();
        const re = /fa-calendar-alt[\s\S]*?<\/span>([^<]*)<\/li>[\s\S]*?fa-map-marker-alt[\s\S]*?<\/span>([^<]*)<\/li>[\s\S]*?href="([^"]+\.pdf)"/gi;
        let m;
        while ((m = re.exec(bloc))) {
          const url = new URL(m[3].replace(/&amp;/g, "&"), src.page).href;
          if (src.garder && !new RegExp(src.garder).test(url)) continue;
          const date = texte(m[1]).trim(), zone = texte(m[2]).trim();
          if (vus.has(url)) { const e = vus.get(url); if (zone && !e._z.includes(zone)) e._z.push(zone); continue; }
          vus.set(url, { url, epreuve: epreuve || "Épreuve", date, _z: zone ? [zone] : [] });
        }
      }
      for (const e of vus.values()) {
        const id = crypto.createHash("sha1").update(e.url).digest("hex").slice(0, 12);
        const zones = e._z.length && !(e._z.length === 1 && e._z[0] === "Métropole") ? " — " + e._z.join(", ") : "";
        entrees.push({ id, g: opt.g, f: opt.f, niveau: opt.niveau || "Épreuves finales", ordre: 2,
          titre: e.epreuve + (e.date ? " — " + e.date.toLowerCase() : "") + zones,
          session: annee(e.date) || (e.url.match(/\/(20\d\d)\//) || [, ""])[1], type: /corrig/i.test(e.url) ? "corrigé" : "sujet",
          url: e.url, source: src.source });
      }
    }
    return { entrees, ignores };
  }

  /* Éduscol : une page à la fois, sans se presser ; si le site est débordé, on patiente,
     et on n'insiste pas quand il refuse */
  async function lireDoux(u) {
    let erreur;
    for (const attente of [500, 5000, 20000]) {
      await new Promise(ok => setTimeout(ok, attente));
      try {
        const r = await fetch(u, { headers: { "User-Agent": "Polymathes-annales/1.0", "Accept": "text/html", "Accept-Language": "fr-FR" },
          signal: AbortSignal.timeout(30000) });
        if (r.ok) return await r.text();
        erreur = new Error("HTTP " + r.status);
        if (r.status === 403 || r.status === 404 || r.status === 410) break;
      } catch (e) { erreur = e; }
    }
    throw erreur;
  }

  async function lirePage(src) {
    if (src.type === "chlorofil") return lireChlorofil(src);
    if (src.type === "eduscol-sti")
      return lireEduscol(src, lireDoux, u => crypto.createHash("sha1").update(u).digest("hex").slice(0, 12));
    const ENT = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept": "text/html,*/*;q=0.8", "Accept-Language": "fr-FR,fr;q=0.9" };
    let liens;
    if (src.type === "drupal-annales") {
      /* vue Drupal paginée (ENS Paris-Saclay) : une passe par année, page=0,1,2… */
      liens = []; const vus = new Set();
      for (const an of src.annees) {
        for (let p = 0; p < 60; p++) {
          const u = src.page + "?" + src.champAnnee + "%5B%5D=" + an + "&page=" + p;
          const r = await fetch(u, { headers: ENT });
          if (!r.ok) throw new Error("HTTP " + r.status + " (" + an + "/" + p + ")");
          const html = await r.text();
          const blocs = html.split('class="annal-title"').slice(1);
          if (!blocs.length) break;
          for (const b of blocs) {
            const h = b.match(/>\s*(\d{4})\s*-\s*<span>([\s\S]*?)<\/span>/);
            const cat = b.match(/annal-category">([\s\S]*?)<\/div>/);
            const a = b.match(/href="([^"]+\.pdf)"/i);
            if (!h || !a) continue;
            const url = new URL(a[1].replace(/&amp;/g, "&"), src.page).href;
            if (vus.has(url)) continue; vus.add(url);
            const categorie = texte(cat ? cat[1] : "").replace(/\s*-\s*-\s*/g, " — ").trim();
            liens.push({ url, texte: categorie + " | " + texte(h[2]), fichier: url.split("/").pop(),
              titre: texte(h[2]).trim(), annee: h[1], rapport: /rapport/i.test(categorie) });
          }
          await new Promise(ok => setTimeout(ok, 300));
        }
      }
    } else if (src.type === "rubriques") {
      /* page découpée en rubriques (CNG…) : le titre de chaque lien est complété
         par l'intitulé de sa rubrique, et l'année vient du dernier titre « 20xx … » */
      const r = await fetch(src.page, { headers: ENT });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const html = await r.text();
      const garder = new RegExp(src.garder || "\\.pdf$", "i");
      const re = /<(h[2-6]|button)\b[^>]*>([\s\S]*?)<\/\1>|<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let m, rubrique = "", an = ""; const vus = new Set(); liens = [];
      while ((m = re.exec(html))) {
        if (m[2] !== undefined) {
          const t = texte(m[2]).replace(/\s+/g, " ").trim();
          const y = t.match(/^(20\d\d)\b/);
          if (y) { an = y[1]; rubrique = ""; } else if (t && t.length > 3 && t.length < 120) rubrique = t;
          continue;
        }
        const href = m[3].replace(/&amp;/g, "&");
        if (!garder.test(href.split("?")[0])) continue;
        const url = new URL(href, src.page).href;
        if (vus.has(url)) continue; vus.add(url);
        const lt = texte(m[4]).replace(/\s+/g, " ").trim();
        const ti = (rubrique ? rubrique.replace(/\s*-\s*concours$/i, "") + " — " : "") + lt;
        liens.push({ url, texte: ti, fichier: decodeURIComponent(href.split("/").pop()), titre: ti.charAt(0).toUpperCase() + ti.slice(1),
          annee: (lt.match(/\b(20\d\d)\b/) || [, ""])[1] || an, rapport: /rapport/i.test(lt) });
      }
    } else if (src.type === "pagine") {
      /* liste paginée (devenirenseignant.gouv.fr…) : page=0,1,2… jusqu'à une page vide */
      liens = []; const vus = new Set();
      const re = new RegExp(src.lien, "gi");
      for (let p = 0; p < (src.maxPages || 600); p++) {
        if (p > 0 && !src.page.includes("{p}")) break;
        const u = src.page.replace("{p}", p);
        let r;
        for (let essai = 0; essai < 3; essai++) {
          r = await fetch(u, { headers: ENT }).catch(() => null);
          if (r && r.ok) break;
          await new Promise(ok => setTimeout(ok, 3000));
        }
        if (!r || !r.ok) throw new Error("HTTP " + (r ? r.status : "réseau") + " (page " + p + ")");
        const html = await r.text();
        let m, n = 0;
        re.lastIndex = 0;
        while ((m = re.exec(html))) {
          n++;
          const url = new URL(m[1].replace(/&amp;/g, "&"), src.page).href;
          if (vus.has(url)) continue; vus.add(url);
          liens.push({ url, texte: texte(m[2]).replace(/\s+/g, " ").trim(), fichier: "" });
        }
        if (!n) break;
        await new Promise(ok => setTimeout(ok, src.pause || 250));
      }
    } else {
      const r = await fetch(src.page, { headers: ENT });
      if (!r.ok) throw new Error("HTTP " + r.status);
      liens = liensPdf(await r.text(), src.page);
    }
    const regles = (src.regles || []).map(x => ({ ...x, re: new RegExp(x.si, "i") }));
    const exclure = src.exclure ? new RegExp(src.exclure, "i") : null;
    const nettoyer = src.nettoyer ? new RegExp(src.nettoyer, "i") : null;
    const entrees = [], ignores = [];
    for (const l of liens) {
      const cle = (l.texte + " | " + l.fichier).replace(/_/g, " ");
      if (exclure && exclure.test(cle)) continue;
      const regle = regles.find(x => x.re.test(cle));
      if (!regle) { ignores.push(l.texte || l.fichier); continue; }
      let titre = l.titre || l.texte || l.fichier;
      if (src.titreFichier) {
        titre = l.fichier.replace(/[-_]+/g, " ").replace(/\s\d{5,}(\s\d+)?$/, "")
          .replace(/^(baccalaur[ée]?at|bac)\s+professionnel\s+(20\d\d\s+)?/i, "")
          .replace(/^cap\s+(20\d\d\s+)?/i, "").trim();
        titre = titre.charAt(0).toUpperCase() + titre.slice(1);
      }
      if (nettoyer) titre = titre.replace(nettoyer, "");
      titre = titre.replace(/_/g, " ");
      if (regle.titre) titre = regle.titre + " — " + titre;
      titre = titre.replace(/\s+/g, " ").trim();
      const id = crypto.createHash("sha1").update(l.url).digest("hex").slice(0, 12);
      const cibles = String(regle.f).split(",").map(f => ({ g: regle.g, f: f.trim(), niveau: regle.niveau, ordre: regle.ordre || 0 }))
        .concat((regle.aussi || []).map(a => ({ g: a.g, f: a.f, niveau: a.niveau || regle.niveau, ordre: a.ordre ?? regle.ordre ?? 0 })));
      for (const c of cibles) entrees.push({
        id, g: c.g, f: c.f, niveau: c.niveau, ordre: c.ordre,
        titre, session: l.annee || annee(cle) || src.annee || "", type: (l.rapport || src.typeEntrees === "rapport") ? "rapport" : /corrig/i.test(cle) ? "corrigé" : "sujet",
        url: l.url, source: src.source, ...(src.etablissement ? { etablissement: src.etablissement } : {}),
      });
    }
    return { entrees, ignores };
  }
  let majSources = null;
  async function rafraichirSources(liste) {
    await pretDyn;
    const bilan = [];
    for (const src of liste) {
      if (enCours) { enCours.actuelle = src.id; enCours.faites = bilan.length; }
      try {
        const { entrees, ignores } = await lirePage(src);
        dynamiques.set(src.id, entrees);
        await pool.query(`INSERT INTO annales_sup_sources (id, entrees, nb, ignores, erreur, maj) VALUES ($1,$2,$3,$4,NULL,NOW())
          ON CONFLICT (id) DO UPDATE SET entrees=$2, nb=$3, ignores=$4, erreur=NULL, maj=NOW()`,
          [src.id, JSON.stringify(entrees), entrees.length, JSON.stringify(ignores.slice(0, 200))]);
        bilan.push({ id: src.id, entrees: entrees.length, ignores: ignores.length });
      } catch (err) {
        await pool.query(`INSERT INTO annales_sup_sources (id, erreur, maj) VALUES ($1,$2,NOW())
          ON CONFLICT (id) DO UPDATE SET erreur=$2, maj=NOW()`, [src.id, String(err.message || err)]).catch(() => {});
        bilan.push({ id: src.id, erreur: String(err.message || err) });
      }
    }
    assembler();
    majSources = { fin: new Date(), bilan };
    return bilan;
  }
  /* la lecture de toutes les sources peut prendre plusieurs minutes : elle tourne en
     arrière-plan ; GET /admin/annales-sup/sources donne l'avancement et le bilan. */
  let enCours = null;
  app.post("/admin/annales-sup/sources", auth, requireAdmin, async (req, res) => {
    if (enCours) return res.json({ ok: true, deja: true, message: "lecture déjà en cours" });
    const toutes = lireSources();
    const liste = req.query.id ? toutes.filter(s => String(req.query.id).split(",").includes(s.id)) : toutes;
    enCours = { debut: new Date(), total: liste.length };
    rafraichirSources(liste).catch(err => { majSources = { fin: new Date(), erreur: String(err.message || err) }; })
      .finally(() => { enCours = null; });
    res.json({ ok: true, lance: liste.length, message: "lecture lancée en arrière-plan ; vérifie l'avancement avec GET /admin/annales-sup/sources" });
  });
  app.get("/admin/annales-sup/sources", auth, requireAdmin, async (req, res) => {
    const r = await pool.query("SELECT id, nb, ignores, erreur, maj FROM annales_sup_sources ORDER BY id").catch(() => ({ rows: [] }));
    res.json({ enCours, sources: r.rows.map(x => ({ id: x.id, nb: x.nb, erreur: x.erreur, maj: x.maj, ignores: (x.ignores || []).length })),
      derniere: majSources, total: catalogue.length });
  });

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
  /* programme d'un bouton : années, options et toutes les matières, même sans sujet */
  app.get("/annales-sup/programme", (req, res) => {
    const k = String(req.query.g || "") + "/" + String(req.query.f || "");
    res.set("Cache-Control", "no-cache");
    res.json({ programme: PROGRAMMES[k] || null });
  });

  app.get("/annales-sup/catalogue", (req, res) => {
    const g = String(req.query.g || ""), f = String(req.query.f || "");
    let liste = catalogue;
    if (g) liste = liste.filter(e => e.g === g);
    if (f) liste = liste.filter(e => e.f === f || (e.f === "" && !(e.sauf || []).includes(f)));
    res.set("Cache-Control", "no-cache");
    const corps = JSON.stringify({
      entrees: liste.map(e => ({ ...e, copie: etats.get(e.fichier || e.id) === "copie" })),
    });
    res.type("json");
    if (!/\bgzip\b/.test(req.headers["accept-encoding"] || "")) return res.send(corps);
    zlib.gzip(corps, (err, zip) => {
      if (err) return res.send(corps);
      res.set({ "Content-Encoding": "gzip", "Vary": "Accept-Encoding" });
      res.send(zip);
    });
  });

  /* export pour le tri : un fichier CSV (séparateur « ; », lisible par Excel) */
  app.get("/admin/annales-sup/export.csv", auth, requireAdmin, (req, res) => {
    const col = ["id", "etablissement", "anneeCursus", "domaine", "g", "f", "niveau", "session", "type", "titre", "source", "url"];
    const q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const lignes = [col.join(";")].concat(catalogue.map(e => col.map(c => q(e[c])).join(";")));
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", 'attachment; filename="annales-sup.csv"');
    res.send("\ufeff" + lignes.join("\r\n"));
  });

  /* compte par bouton, pour la page Matières (badge « Annales ») */
  app.get("/annales-sup/comptes", (req, res) => {
    const c = {};
    const vus = new Set();
    const communs = {}, propres = {};
    catalogue.forEach(e => {
      const k = e.g + "/" + e.f;
      const u = k + "#" + e.id;
      if (vus.has(u)) return;
      vus.add(u);
      c[k] = (c[k] || 0) + 1;
      if (e.f) (propres[k] || (propres[k] = new Set())).add(e.url);
      else (communs[e.g] || (communs[e.g] = [])).push(e);
    });
    /* un bouton qui a un programme (années, UE) s'ouvre même sans sujet : il est compté 0 */
    Object.keys(PROGRAMMES).forEach(k => { if (!(k in c)) c[k] = 0; });
    /* bac pro : chaque bouton a sa banque de sujets, même encore vide */
    Object.keys((LIBELLES["filiere-professionnelle"] || {}).items || {}).forEach(f => {
      const k = "filiere-professionnelle/" + f;
      if (!(k in c)) c[k] = 0;
    });
    /* épreuves communes à une partie, comptées à part pour chaque bouton qui les montre
       (clé « +partie/bouton ») : le total de la partie ne les compte ainsi qu'une fois */
    Object.keys(c).forEach(k => {
      const [g, f] = k.split("/");
      if (!f || !communs[g]) return;
      const n = communs[g].filter(e => !(e.sauf || []).includes(f) && !(propres[k] && propres[k].has(e.url))).length;
      if (n) c["+" + k] = n;
    });
    res.set("Cache-Control", "private, max-age=300");
    res.json(c);
  });

  /* le fichier : copie en base, sinon copiée maintenant, sinon l'original */
  app.get("/annales-sup/f/:id", async (req, res) => {
    let e = parId.get(req.params.id);
    if (!e) return res.status(404).send("Sujet inconnu.");
    /* plusieurs entrées (une par épreuve) peuvent viser le même PDF : une seule copie en base */
    if (e.fichier) e = parId.get(e.fichier) || e;
    await pret;
    try {
      const r = await pool.query("SELECT contenu, type FROM annales_sup_fichiers WHERE id=$1 AND contenu IS NOT NULL", [e.id]);
      let buf = r.rows[0] && r.rows[0].contenu;
      if (!buf) buf = await copier(e);
      if (!buf) return res.redirect(302, e.url);
      res.set("Content-Type", "application/pdf");
      res.set("Content-Disposition", `inline; filename="${e.id}.pdf"`);
      res.set("Cache-Control", "private, max-age=86400");
      res.send(buf);
    } catch (err) {
      res.redirect(302, e.url);
    }
  });

  /* ── feuilles d'exercices par chapitre, ajoutées par l'administrateur ──
     Le PDF est gardé en base : un redéploiement ne l'efface pas. La clé
     « bouton|année|matière|semestre|chapitre » rattache la feuille. */
  const pretFeuilles = pool.query(`
    CREATE TABLE IF NOT EXISTS feuilles_exercices (
      id      SERIAL PRIMARY KEY,
      cle     TEXT NOT NULL,
      titre   TEXT NOT NULL,
      contenu BYTEA NOT NULL,
      maj     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`).catch(e => console.error("annales-sup : table des feuilles —", e.message));
  const panne = (res, e) => { console.error("[feuilles]", e.message); res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." }); };

  /* feuilles trouvées en ligne (data/feuilles-liens.json). Avec une licence de
     réutilisation : copiées dans la base. Sans licence : simple lien vers l'auteur. */
  let LIENS = [];
  try { LIENS = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "feuilles-liens.json"), "utf8")); }
  catch (e) { if (e.code !== "ENOENT") console.error("annales-sup : liens de feuilles illisibles —", e.message); }
  /* contrôles continus (bouton « Annales » des prépas) : mêmes règles, clés préfixées par « ds| » */
  try { LIENS = LIENS.concat(JSON.parse(fs.readFileSync(path.join(__dirname, "data", "controles-liens.json"), "utf8"))); }
  catch (e) { if (e.code !== "ENOENT") console.error("annales-sup : liens de contrôles illisibles —", e.message); }
  const pretCopies = pool.query(`CREATE TABLE IF NOT EXISTS feuilles_copies (url TEXT PRIMARY KEY, contenu BYTEA NOT NULL)`)
    .catch(e => console.error("annales-sup : table des copies —", e.message));
  async function copierFeuille(url) {
    await pretCopies;
    const deja = await pool.query("SELECT contenu FROM feuilles_copies WHERE url = $1", [url]);
    if (deja.rows.length) return deja.rows[0].contenu;
    const r = await fetch(url, { signal: AbortSignal.timeout(DELAI_TELECHARGEMENT), headers: { "User-Agent": "Polymathes (copie de feuilles sous licence libre)" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > TAILLE_MAX || buf.slice(0, 4).toString() !== "%PDF") throw new Error("pas un PDF exploitable");
    await pool.query("INSERT INTO feuilles_copies (url, contenu) VALUES ($1,$2) ON CONFLICT (url) DO NOTHING", [url, buf]);
    return buf;
  }
  /* au démarrage : on copie en tâche de fond ce qui manque, un fichier à la fois */
  setTimeout(async () => {
    const urls = [...new Set(LIENS.filter(x => x.licence).map(x => x.url))];
    let echecs = 0;
    for (const url of urls) {
      try { await copierFeuille(url); } catch (e) { echecs++; console.error("[feuilles] copie impossible :", url, e.message); }
      await new Promise(ok => setTimeout(ok, 1000));
    }
    if (urls.length) console.log(`[feuilles] ${urls.length - echecs}/${urls.length} fichiers sous licence libre copiés`);
  }, 30 * 1000).unref();

  app.get("/annales-sup/feuilles", async (req, res) => {
    try {
      await pretFeuilles;
      const r = await pool.query("SELECT id, cle, titre FROM feuilles_exercices WHERE starts_with(cle, $1) ORDER BY titre, id",
        [String(req.query.prefixe || "")]);
      res.set("Cache-Control", "private, no-store");
      const prefixe = String(req.query.prefixe || "");
      res.json({ feuilles: r.rows.concat(LIENS.filter(x => x.cle.startsWith(prefixe))
        .map(x => ({ id: x.id, cle: x.cle, titre: x.titre, source: x.source, licence: x.licence, url: x.url }))) });
    } catch (e) { panne(res, e); }
  });

  app.get("/annales-sup/feuilles/:id", async (req, res) => {
    const lien = LIENS.find(x => x.id === req.params.id);
    if (lien) {
      if (!lien.licence) return res.redirect(302, lien.url);
      try {
        const buf = await copierFeuille(lien.url);
        res.set("Content-Type", "application/pdf");
        res.set("Content-Disposition", 'inline; filename="feuille-' + lien.id + '.pdf"');
        res.set("Cache-Control", "private, max-age=86400");
        return res.send(buf);
      } catch (e) { return res.redirect(302, lien.url); }
    }
    try {
      await pretFeuilles;
      const r = await pool.query("SELECT contenu FROM feuilles_exercices WHERE id = $1", [parseInt(req.params.id, 10) || 0]);
      if (!r.rows.length) return res.status(404).send("Feuille inconnue.");
      res.set("Content-Type", "application/pdf");
      res.set("Content-Disposition", 'inline; filename="feuille-' + parseInt(req.params.id, 10) + '.pdf"');
      res.set("Cache-Control", "private, no-cache");
      res.send(r.rows[0].contenu);
    } catch (e) { panne(res, e); }
  });

  app.post("/admin/feuilles", auth, requireAdmin, async (req, res) => {
    try {
      const { cle, titre, pdf_base64 } = req.body || {};
      if (!cle || !String(titre || "").trim() || !pdf_base64) return res.status(400).json({ error: "Il faut un titre et un PDF." });
      const buf = Buffer.from(String(pdf_base64).replace(/^data:.*?base64,/, ""), "base64");
      if (buf.slice(0, 4).toString() !== "%PDF") return res.status(400).json({ error: "Le fichier n'est pas un PDF." });
      await pretFeuilles;
      const r = await pool.query("INSERT INTO feuilles_exercices (cle, titre, contenu) VALUES ($1,$2,$3) RETURNING id",
        [String(cle).slice(0, 600), String(titre).trim().slice(0, 200), buf]);
      res.json({ id: r.rows[0].id });
    } catch (e) { panne(res, e); }
  });

  app.delete("/admin/feuilles/:id", auth, requireAdmin, async (req, res) => {
    try {
      await pretFeuilles;
      await pool.query("DELETE FROM feuilles_exercices WHERE id = $1", [parseInt(req.params.id, 10) || 0]);
      res.json({ ok: true });
    } catch (e) { panne(res, e); }
  });

  /* ── administration : copie de tout le catalogue en tâche de fond ── */
  let travail = null;
  app.post("/admin/annales-sup/copier", auth, requireAdmin, async (req, res) => {
    if (travail && travail.enCours) return res.json(travail);
    await lireEtats();
    const refaire = !!(req.body && req.body.refaireEchecs);
    const aFaire = [...parId.values()].filter(e => !e.fichier && !/\.(docx?|zip)$/i.test(e.url)).filter(e => {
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

  /* ── administration : vérification des liens (sans rien copier) ──
     chaque URL est lue sur ses premiers octets : on regarde le code HTTP et si le
     fichier commence bien par « %PDF- ». Résultat gardé en base (table annales_sup_liens). */
  let verif = null;
  async function tableLiens() {
    await pret;
    await pool.query(`CREATE TABLE IF NOT EXISTS annales_sup_liens (
      url TEXT PRIMARY KEY, statut TEXT, code INT, detail TEXT, maj TIMESTAMPTZ DEFAULT NOW())`);
  }
  async function testerLien(url) {
    const ctrl = new AbortController();
    const minuteur = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(url, {
        signal: ctrl.signal, redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept": "application/pdf,text/html;q=0.9,*/*;q=0.8",
          "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
          "Range": "bytes=0-1023",
          "Referer": new URL(url).origin + "/",
        },
      });
      const code = r.status;
      let debut = Buffer.alloc(0);
      try {
        const lecteur = r.body.getReader();
        const { value } = await lecteur.read();
        if (value) debut = Buffer.from(value.slice(0, 1024));
        lecteur.cancel().catch(() => {});
      } catch (_) {}
      const type = (r.headers.get("content-type") || "").split(";")[0].trim();
      if (code === 404 || code === 410) return { statut: "mort", code, detail: "introuvable" };
      if (code === 401 || code === 403 || code === 429 || code === 503)
        return { statut: "bloque", code, detail: "le site refuse le serveur (non concluant)" };
      if (code >= 400) return { statut: "mort", code, detail: "HTTP " + code };
      if (/\.docx?$/i.test(url)) return { statut: "ok", code, detail: "document Word" };
      if (/\.zip$/i.test(url)) return { statut: "ok", code, detail: "archive ZIP" };
      if (debut.slice(0, 5).toString() === "%PDF-" || /pdf/i.test(type)) return { statut: "ok", code, detail: type };
      return { statut: "pas_pdf", code, detail: "le lien ne renvoie pas un PDF (" + (type || "type inconnu") + ")" };
    } catch (err) {
      const m = String((err && (err.cause && err.cause.code || err.message)) || err);
      if (/ENOTFOUND|ECONNREFUSED/.test(m)) return { statut: "mort", code: 0, detail: "site introuvable (" + m + ")" };
      return { statut: "inconnu", code: 0, detail: m.slice(0, 120) };
    } finally { clearTimeout(minuteur); }
  }

  app.post("/admin/annales-sup/verifier", auth, requireAdmin, async (req, res) => {
    if (verif && verif.enCours) return res.json(verif);
    await tableLiens();
    const refaire = !!(req.body && req.body.tout);
    const deja = new Set((await pool.query("SELECT url FROM annales_sup_liens").catch(() => ({ rows: [] }))).rows.map(x => x.url));
    const urls = [...new Set([...parId.values()].map(e => e.url))].filter(u => refaire || !deja.has(u));
    /* on alterne les sites pour ne pas marteler le même serveur */
    const parSite = new Map();
    urls.forEach(u => { let h = ""; try { h = new URL(u).host; } catch (_) {} (parSite.get(h) || parSite.set(h, []).get(h)).push(u); });
    const file = [];
    for (let i = 0; file.length < urls.length; i++)
      for (const l of parSite.values()) if (i < l.length) file.push(l[i]);
    verif = { enCours: true, total: file.length, faits: 0, ok: 0, morts: 0, bloques: 0, debut: new Date() };
    res.json(verif);
    const ouvrier = async () => {
      while (file.length) {
        const u = file.shift();
        const t = await testerLien(u);
        await pool.query(`INSERT INTO annales_sup_liens (url, statut, code, detail) VALUES ($1,$2,$3,$4)
          ON CONFLICT (url) DO UPDATE SET statut=$2, code=$3, detail=$4, maj=NOW()`, [u, t.statut, t.code, t.detail]).catch(() => {});
        verif.faits++;
        if (t.statut === "ok") verif.ok++; else if (t.statut === "mort" || t.statut === "pas_pdf") verif.morts++; else verif.bloques++;
        await new Promise(r => setTimeout(r, 300));
      }
    };
    await Promise.all([ouvrier(), ouvrier(), ouvrier(), ouvrier(), ouvrier()]);
    verif.enCours = false; verif.fin = new Date();
  });

  app.get("/admin/annales-sup/verifier", auth, requireAdmin, async (req, res) => {
    await tableLiens();
    const r = await pool.query("SELECT statut, COUNT(*)::int n FROM annales_sup_liens GROUP BY statut").catch(() => ({ rows: [] }));
    res.json({ travail: verif, par_statut: r.rows, fichiers: parId.size });
  });

  /* rapport des liens à remplacer : un CSV avec l'entrée du catalogue à côté de chaque lien */
  app.get("/admin/annales-sup/verifier.csv", auth, requireAdmin, async (req, res) => {
    await tableLiens();
    const voir = String(req.query.statuts || "mort,pas_pdf,inconnu").split(",");
    const r = await pool.query("SELECT url, statut, code, detail FROM annales_sup_liens WHERE statut = ANY($1)", [voir]).catch(() => ({ rows: [] }));
    const mauvais = new Map(r.rows.map(x => [x.url, x]));
    const q = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const col = ["statut", "code", "detail", "g", "f", "niveau", "session", "titre", "etablissement", "url"];
    const lignes = [col.join(";")];
    const vus = new Set();
    catalogue.forEach(e => {
      const m = mauvais.get(e.url); const k = e.url + "|" + e.f;
      if (!m || vus.has(k)) return; vus.add(k);
      lignes.push(col.map(c => q(c in m ? m[c] : e[c])).join(";"));
    });
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", 'attachment; filename="annales-sup-liens.csv"');
    res.send("﻿" + lignes.join("\r\n"));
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
