const express    = require("express");
const { Pool }   = require("pg");
const bodyParser = require("body-parser");
const path       = require("path");
const crypto     = require("crypto");
const fs         = require("fs");
const KHOLLES    = require("./kholles");
const GRILLES    = require("./grilles");   // grilles d'évaluation par type de question   // le Khôlleur : génération, chat, correction

/* ── LECTURE TOLÉRANTE DU JSON RENVOYÉ PAR LE MODÈLE ──────────────────────
   Les modèles insèrent souvent de vrais retours à la ligne à l'intérieur des
   chaînes (ce que JSON interdit), ou encadrent leur réponse de texte. On
   répare ces deux cas avant d'abandonner. */
function parseJsonTolerant(raw) {
  let t = String(raw || "").replace(/```json|```/g, "").trim();

  // 1er essai : tel quel
  try { return JSON.parse(t); } catch (_) {}

  // 2e essai : ne garder que le premier objet { ... }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) {
    t = t.slice(a, b + 1);
    try { return JSON.parse(t); } catch (_) {}
  }

  // 3e essai : échapper les sauts de ligne bruts présents DANS les chaînes
  let out = "", dansChaine = false, echap = false;
  for (const c of t) {
    if (echap) { out += c; echap = false; continue; }
    if (c === "\\") { out += c; echap = true; continue; }
    if (c === '"') { dansChaine = !dansChaine; out += c; continue; }
    if (dansChaine) {
      if (c === "\n") { out += "\\n"; continue; }
      if (c === "\r") { continue; }
      if (c === "\t") { out += "\\t"; continue; }
    }
    out += c;
  }
  try { return JSON.parse(out); } catch (_) {}
  return null;
}

/* ── RENDU D'UNE PAGE DE SUJET EN IMAGE ───────────────────────────────────
   Le correcteur doit VOIR la figure, pas seulement en lire une description.
   On convertit la page du PDF en PNG et on la joint à l'appel Mistral.
   En cas d'échec (dépendance absente, fichier manquant), on renvoie null :
   la correction est alors REFUSÉE pour les annales : sans la page, le
   correcteur inventerait la configuration. Le champ figure_desc subsiste
   pour l'import et le diagnostic, mais n'est plus jamais transmis à l'IA. */
let _pdfjs = null, _canvas = null, _renderKO = false;
const _pageCache = new Map();               // clé "fichier#page" -> data URL
const PAGE_CACHE_MAX = 60;

/* pdfjs (lecture du texte) et canvas (rendu d'images) sont chargés séparément :
   canvas embarque des binaires natifs et peut manquer sur certains hébergeurs,
   sans que cela doive empêcher l'analyse du texte. */
let _pdfjsKO = false, _canvasKO = false;

async function _loadPdfjs() {
  if (_pdfjsKO) return null;
  if (_pdfjs) return _pdfjs;
  /* pdfjs a besoin de DOMMatrix / Path2D pour certains motifs et images ; sous
     Node, @napi-rs/canvas les fournit (sinon : « DOMMatrix is not defined »). */
  try {
    const c = require("@napi-rs/canvas");
    for (const k of ["DOMMatrix", "Path2D", "ImageData"]) if (!globalThis[k] && c[k]) globalThis[k] = c[k];
  } catch (_) { /* rendu d'images indisponible : le texte reste lisible */ }
  // Le chemin du module varie selon la version de pdfjs-dist : on essaie les
  // variantes connues plutôt que d'échouer sur la première.
  const chemins = [
    "pdfjs-dist/legacy/build/pdf.mjs",
    "pdfjs-dist/build/pdf.mjs",
    "pdfjs-dist/legacy/build/pdf.js",
    "pdfjs-dist",
  ];
  const erreurs = [];
  for (const c of chemins) {
    try {
      const m = await import(c);
      _pdfjs = m.getDocument ? m : (m.default || m);
      if (_pdfjs && _pdfjs.getDocument) {
        console.log("[pdf] pdfjs-dist chargé depuis " + c);
        return _pdfjs;
      }
      erreurs.push(c + " : pas de getDocument");
    } catch (e) { erreurs.push(c + " : " + e.code || e.message); }
  }
  _pdfjsKO = true;
  console.warn("[pdf] pdfjs-dist introuvable. Tentatives : " + erreurs.join(" | "));
  return null;
}

function _loadCanvas() {
  if (_canvasKO) return null;
  if (_canvas) return _canvas;
  try {
    _canvas = require("@napi-rs/canvas");
    return _canvas;
  } catch (e) {
    _canvasKO = true;
    console.warn("[pdf] @napi-rs/canvas indisponible (" + e.message +
                 ") : pas d'image de page, on reste en mode texte.");
    return null;
  }
}

async function _loadRenderer() {
  if (_renderKO) return null;
  const pdfjs = await _loadPdfjs();
  const canvas = _loadCanvas();
  if (!pdfjs || !canvas) { _renderKO = true; return null; }
  return { pdfjs, canvas };
}

/* Seuls les PDF d'annales sont rasterisables : garde-fou anti-traversée. */
function _cheminSujet(relUrl) {
  const rel = String(relUrl || "").replace(/^\/+/, "");
  /* Sujets déposés, en attente de validation : hors de public/, donc jamais
     servis tels quels ; seul le serveur les lit (rendu des pages). */
  const dep = rel.match(/^depots\/(\d+)\.pdf$/i);
  if (dep) return path.join(__dirname, "depots-cache", dep[1] + ".pdf");
  if (!/^annales-pdf\/[A-Za-z0-9._-]+\.pdf$/i.test(rel)) return null;
  return path.join(__dirname, "public", rel);
}

class _FabriqueCanevas {
  constructor(lib) { this.lib = lib; }
  create(w, h) {
    const canvas = this.lib.createCanvas(Math.max(1, w | 0), Math.max(1, h | 0));
    return { canvas, context: canvas.getContext("2d") };
  }
  reset(c, w, h) { c.canvas.width = Math.max(1, w | 0); c.canvas.height = Math.max(1, h | 0); }
  destroy(c) { if (c.canvas) { c.canvas.width = 1; c.canvas.height = 1; } c.canvas = null; c.context = null; }
}
function _policesPdfjs() {
  try { return path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts") + path.sep; }
  catch (_) { return undefined; }
}

async function renderPageImage(relUrl, pageNum, scale = 1.7) {
  const cle = relUrl + "#" + pageNum;
  if (_pageCache.has(cle)) return _pageCache.get(cle);

  const file = _cheminSujet(relUrl);
  if (!file || !fs.existsSync(file)) return null;
  const mod = await _loadRenderer();
  if (!mod) return null;

  try {
    const data = new Uint8Array(fs.readFileSync(file));
    /* pdfjs crée des canevas intermédiaires pour les photos (image B des sujets de
       français, cartes…) : sans fabrique, il réclame le module « canvas », absent,
       et l'erreur, levée hors de toute promesse, faisait tomber tout le serveur. */
    const fabrique = new _FabriqueCanevas(mod.canvas);
    const task = mod.pdfjs.getDocument({ data, isEvalSupported: false, canvasFactory: fabrique,
      standardFontDataUrl: _policesPdfjs() });
    const doc  = await task.promise;
    const fermer = () => { try { task.destroy(); } catch (_) {} };
    if (pageNum < 1 || pageNum > doc.numPages) { fermer(); return null; }
    const page     = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const cv  = mod.canvas.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport, canvasFactory: fabrique }).promise;
    const url = "data:image/png;base64," + cv.toBuffer("image/png").toString("base64");
    fermer();

    if (_pageCache.size >= PAGE_CACHE_MAX) _pageCache.delete(_pageCache.keys().next().value);
    _pageCache.set(cle, url);
    return url;
  } catch (e) {
    console.warn("[pages] échec du rendu " + relUrl + " p." + pageNum + " : " + e.message);
    return null;
  }
}
const MISTRAL_API_KEY = process.env.MISTRAL_KEY;

/* Garde-fou : une erreur levée hors d'une promesse (rendu PDF notamment) ne doit
   plus arrêter le serveur entier — la requête concernée échoue, les autres continuent. */
process.on("uncaughtException", e => console.error("[serveur] erreur non rattrapée :", e && (e.stack || e.message)));
process.on("unhandledRejection", e => console.error("[serveur] promesse rejetée non traitée :", e && (e.stack || e.message || e)));

/* ═══════════ AUTHENTIFICATION (zéro dépendance : crypto natif) ═══════════ */
/* Secret de signature des jetons. Il n'y a plus de valeur par défaut écrite dans
   le code (elle était publique sur GitHub : n'importe qui pouvait se fabriquer un
   jeton administrateur). Sans JWT_SECRET, un secret aléatoire est tiré au
   démarrage : le site reste sûr, mais chaque redémarrage déconnecte tout le monde.
   Définissez JWT_SECRET (longue chaîne aléatoire) dans les variables Railway. */
const JWT_SECRET = (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32)
  ? process.env.JWT_SECRET
  : (() => {
      console.error("⚠ SÉCURITÉ : JWT_SECRET absente ou trop courte (32 caractères min). " +
        "Secret aléatoire temporaire utilisé : les sessions seront perdues à chaque redémarrage.");
      return crypto.randomBytes(48).toString("hex");
    })();

/* — mots de passe : scrypt + sel aléatoire — */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return salt + ":" + hash;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = stored.split(":");
  const test = crypto.scryptSync(pw, salt, 64);
  const ref  = Buffer.from(hash, "hex");
  return test.length === ref.length && crypto.timingSafeEqual(test, ref);
}

/* Version asynchrone : scryptSync bloque tout le serveur ~50 ms par appel, de
   quoi le figer avec quelques requêtes de connexion en rafale. */
function scryptAsync(pw, salt) {
  return new Promise((ok, ko) => crypto.scrypt(pw, salt, 64, (e, k) => e ? ko(e) : ok(k)));
}
async function verifyPasswordAsync(pw, stored) {
  pw = String(pw || "");
  if (!stored || !stored.includes(":") || pw.length > 200) return false;
  const [salt, hash] = stored.split(":");
  const test = await scryptAsync(pw, salt);
  const ref  = Buffer.from(hash, "hex");
  return test.length === ref.length && crypto.timingSafeEqual(test, ref);
}

/* Limite des essais de connexion, sur 15 minutes : 10 échecs par pseudo visé,
   30 par adresse IP (plus large : une classe entière peut partager la même IP),
   puis blocage jusqu'à la fin de la fenêtre. Empêche de deviner un mot de passe
   en essayant des milliers de combinaisons. */
const ESSAIS = new Map();
const ESSAIS_MAX = 10, ESSAIS_FENETRE = 15 * 60 * 1000;
function essaisBloque(cle) {
  const e = ESSAIS.get(cle);
  if (!e || Date.now() > e.fin) return 0;
  return e.n >= (cle.startsWith("ip:") ? 3 * ESSAIS_MAX : ESSAIS_MAX) ? Math.ceil((e.fin - Date.now()) / 60000) : 0;
}
function essaiRate(cle) {
  const e = ESSAIS.get(cle);
  if (!e || Date.now() > e.fin) ESSAIS.set(cle, { n: 1, fin: Date.now() + ESSAIS_FENETRE });
  else e.n++;
}
setInterval(() => { const t = Date.now(); for (const [k, e] of ESSAIS) if (t > e.fin) ESSAIS.delete(k); },
            10 * 60 * 1000).unref();

/* — jetons signés HMAC-SHA256 (format JWT) — */
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
function signToken(payload, days = 30) {
  const body = { ...payload, iat: Date.now(), exp: Date.now() + days * 864e5 };
  const data = b64u({ alg: "HS256", typ: "JWT" }) + "." + b64u(body);
  const sig  = crypto.createHmac("sha256", JWT_SECRET).update(data).digest("base64url");
  return data + "." + sig;
}
function verifyToken(token) {
  try {
    const [h, b, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", JWT_SECRET).update(h + "." + b).digest("base64url");
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(b, "base64url").toString());
    if (payload.exp && payload.exp < Date.now()) return null;
    return payload;
  } catch { return null; }
}

/* Adresse d'un sujet ou d'une image : chemin du site (annales-pdf/…, /…) ou http(s).
   Tout autre schéma (javascript:, data:…) permettrait d'exécuter du code dans la page. */
function urlSujetSure(u) {
  const t = String(u || "").trim();
  if (!t) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return /^https?:\/\//i.test(t);
  return !t.startsWith("//");
}

/* Erreur interne : le détail part dans les journaux Railway ; seul un
   administrateur le voit aussi dans sa réponse. Un élève reçoit un message
   neutre (les messages bruts révèlent tables, chemins et requêtes SQL). */
function erreurServeur(req, res, err, code = 500) {
  console.error("[erreur]", req.method, req.path, "—", err && (err.stack || err.message || err));
  const admin = req.user && req.user.role === "admin";
  res.status(code).json({ error: admin && err && err.message ? err.message : "Erreur serveur, réessaie dans un instant." });
}

/* — middlewares — */
/* Le jeton seul ne suffit plus : à chaque requête, le compte est relu en base
   (avec un cache de 30 s). Un compte supprimé, rétrogradé ou dont le mot de
   passe a changé perd donc ses anciennes sessions, au lieu de les garder 30 jours.
   sessions_depuis : tout jeton émis avant cette date est refusé. */
const COMPTES_CACHE = new Map();          // id → { u, t }
function oublierCompte(id) { COMPTES_CACHE.delete(Number(id)); }
async function compteActuel(id) {
  const c = COMPTES_CACHE.get(id);
  if (c && Date.now() - c.t < 30000) return c.u;
  const { rows } = await pool.query(
    "SELECT id, email, pseudo, role, classe, sessions_depuis FROM users WHERE id = $1", [id]);
  const u = rows[0] || null;
  COMPTES_CACHE.set(id, { u, t: Date.now() });
  if (COMPTES_CACHE.size > 5000) COMPTES_CACHE.clear();
  return u;
}
/* — cookie de session : il ne sert qu'à ouvrir les FICHIERS —
   Le navigateur n'envoie pas l'en-tête Authorization quand il charge une page,
   un script, une image ou un PDF ; il envoie en revanche ses cookies. Les routes
   de l'API continuent d'exiger l'en-tête : le cookie ne permet donc à aucun
   autre site d'agir au nom d'un élève. */
const COOKIE = "mb_session";
function poserCookie(req, res, token, jours = 30) {
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: req.secure,
                              path: "/", maxAge: jours * 864e5 });
}
function jetonDuCookie(req) {
  const m = (req.headers.cookie || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
  return m ? m[1] : null;
}
/* Jeton -> compte encore valable, ou null. */
async function sessionDe(token) {
  const payload = token && verifyToken(token);
  if (!payload || !Number.isInteger(payload.id)) return null;
  const u = await compteActuel(payload.id);
  if (!u) return null;
  if (u.sessions_depuis && (payload.iat || 0) < new Date(u.sessions_depuis).getTime()) return null;
  return u;
}

async function auth(req, res, next) {
  const m = (req.headers.authorization || "").match(/^Bearer (.+)$/);
  const payload = m && verifyToken(m[1]);
  if (!payload || !Number.isInteger(payload.id)) return res.status(401).json({ error: "Connexion requise." });
  let u;
  try { u = await compteActuel(payload.id); }
  catch (e) { console.error("[auth]", e.message); return res.status(503).json({ error: "Service momentanément indisponible." }); }
  if (!u) return res.status(401).json({ error: "Compte introuvable : reconnecte-toi." });
  if (u.sessions_depuis && (payload.iat || 0) < new Date(u.sessions_depuis).getTime())
    return res.status(401).json({ error: "Session expirée : reconnecte-toi." });
  req.user = { ...payload, id: u.id, email: u.email, pseudo: u.pseudo, role: u.role, classe: u.classe };
  next();
}
function requireAdmin(req, res, next) {
  /* req.user peut manquer si la route est câblée sans `auth` en amont : on
     refuse alors, plutôt que de lever une exception qui renverrait un 500 —
     une erreur serveur laisse croire à un incident, pas à un refus. */
  if (!req.user || req.user.role !== "admin")
    return res.status(403).json({ error: "Accès administrateur requis." });
  next();
}

/* ══════════════════════════════════════════════════════════════════════════
   ANALYSE AUTOMATIQUE D'UNE ANNALE DÉPOSÉE EN PDF
   Reprend la chaîne validée hors ligne : découpage en exercices, association
   de chaque exercice à ses pages, puis description des figures par l'IA à
   partir de l'image de la page (et non du texte, qui perd les dessins).
   ══════════════════════════════════════════════════════════════════════════ */

/* Petites capitales LaTeX : « E XERCICE 1 » -> « EXERCICE 1 ». */
function recolleCapitales(l) {
  return l.replace(/\b([A-ZÀ-Þ])\s+([A-ZÀ-Þ]{2,})/g, "$1$2");
}
const ENTETE = /^[ \t]*(?:exercice\s*n?[°o]?\s*\d*|probl[eè]me(?:\s+n?[°o]?\s*\d+)?|question\s+\d+\b)/i;
const REBUT  = /^\s*(?:A\.\s*P\.\s*M\.\s*E\.\s*P\.|L['’]?(?:int[ée]grale|ann[ée]e)\s+\d{4}|Brevet des coll[èe]ges.*|\d+)\s*$/i;

/* Texte page par page via pdfjs (déjà utilisé pour le rendu d'images). */
async function texteParPage(buffer) {
  const pdfjs = await _loadPdfjs();
  if (!pdfjs) throw new Error(
    "Lecture des PDF indisponible sur le serveur : la bibliothèque pdfjs-dist n'est pas installée. " +
    "Ajoutez-la aux dépendances (npm install pdfjs-dist) et redéployez.");
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false });
  const doc = await task.promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    // Reconstitution des lignes d'après la position verticale des fragments.
    const lignes = new Map();
    for (const it of tc.items) {
      const y = Math.round(it.transform[5]);
      if (!lignes.has(y)) lignes.set(y, []);
      lignes.get(y).push({ x: it.transform[4], s: it.str });
    }
    const ordonnees = [...lignes.keys()].sort((a, b) => b - a);
    pages.push(ordonnees.map(y =>
      lignes.get(y).sort((a, b) => a.x - b.x).map(o => o.s).join(" ").replace(/\s+/g, " ").trim()
    ).filter(Boolean).join("\n"));
  }
  try { task.destroy(); } catch (_) {}
  return pages;
}

/* Découpe en exercices et associe les pages. */
function decouper(pages) {
  const lp = [];
  pages.forEach((txt, i) => txt.split("\n").forEach(l => {
    if (!REBUT.test(l)) lp.push({ page: i + 1, l });
  }));
  const marques = [];
  lp.forEach((o, i) => { if (ENTETE.test(recolleCapitales(o.l))) marques.push(i); });
  // en-têtes identiques rapprochés = coupure de page
  const norm = i => recolleCapitales(lp[i].l).trim().toLowerCase();
  const gardees = marques.filter((m, k) =>
    k === 0 || !(norm(m) === norm(marques[k - 1]) && m - marques[k - 1] <= 3));

  return gardees.map((deb, k) => {
    const fin = k + 1 < gardees.length ? gardees[k + 1] : lp.length;
    const seg = lp.slice(deb, fin);
    const pp = [...new Set(seg.filter(o => o.l.trim()).map(o => o.page))].sort((a, b) => a - b);
    const texte = seg.map(o => o.l).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const tete = recolleCapitales(seg[0].l).replace(/\s+/g, " ").trim();
    return { titre: tete, enonce: texte, pages: pp.length ? pp : [seg[0].page] };
  });
}

/* Décrit les figures d'une page à partir de son image. */
async function decrisFigures(dataUrl, numeroPage) {
  const key = process.env.MISTRAL_KEY;
  if (!key) return null;
  const consigne =
    "Voici la page " + numeroPage + " d'un sujet de brevet de mathématiques. " +
    "Décris PRÉCISÉMENT chaque figure géométrique, graphique, schéma ou tableau qui y est DESSINÉ " +
    "(pas le texte de l'énoncé). Pour chaque figure : la forme, les points nommés, les longueurs et " +
    "angles portés sur le dessin, les codages (angle droit, égalités de longueurs), le parallélisme " +
    "visible, et à quel exercice elle se rapporte. " +
    "Réponds UNIQUEMENT en JSON : {\"figures\":[{\"exercice\":\"Exercice 2\",\"description\":\"…\"}]} " +
    "Si la page ne contient aucune figure dessinée, réponds {\"figures\":[]}.";
  try {
    const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [{ role: "user", content: [
          { type: "text", text: consigne },
          { type: "image_url", image_url: dataUrl },
        ] }],
        response_format: { type: "json_object" },
        temperature: 0.1, max_tokens: 900,
      }),
    });
    if (!r.ok) return null;
    const d = await r.json();
    const parsed = parseJsonTolerant((d.choices && d.choices[0] && d.choices[0].message.content) || "");
    return parsed && Array.isArray(parsed.figures) ? parsed.figures : null;
  } catch (_) { return null; }
}

/* Chaîne complète : PDF -> questions prêtes pour la correction. */
async function analyseAnnalePdf(buffer, nomFichier, pagesFournies) {
  // Le navigateur sait extraire le texte : on l'utilise s'il l'a fourni,
  // ce qui évite de dépendre de pdfjs côté serveur.
  const pages = (Array.isArray(pagesFournies) && pagesFournies.length)
    ? pagesFournies : await texteParPage(buffer);
  const blocs = decouper(pages);
  if (!blocs.length) {
    throw new Error("Aucun exercice détecté : le PDF est peut-être scanné (sans couche texte).");
  }

  // Description des figures, page par page (plafonné pour limiter le coût).
  const parPage = {};
  const aVoir = [...new Set(blocs.flatMap(b => b.pages))].slice(0, 10);
  for (const n of aVoir) {
    const img = await renderPageImage("annales-pdf/" + nomFichier, n);
    if (!img) continue;
    const figs = await decrisFigures(img, n);
    if (figs && figs.length) parPage[n] = figs;
  }

  const questions = blocs.map((b, i) => {
    const q = {
      enonce: (b.titre || ("Exercice " + (i + 1))) + " — reporte-toi au sujet PDF ci-dessus.",
      enonce_correction: b.enonce,
      pages: b.pages,
      pages_total: pages.length,
    };
    // On rattache la figure dont l'exercice cité correspond, sinon celle de la page.
    const candidates = b.pages.flatMap(n => parPage[n] || []);
    const exact = candidates.find(f =>
      f.exercice && b.titre && f.exercice.toLowerCase().replace(/\s+/g, "")
        .startsWith(b.titre.toLowerCase().replace(/\s+/g, "").slice(0, 10)));
    const choisie = exact || (candidates.length === 1 ? candidates[0] : null);
    if (choisie && choisie.description) q.figure_desc = choisie.description;
    return q;
  });

  return { questions, pages_total: pages.length, nb_exercices: blocs.length };
}

const app  = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
/* En-têtes de sécurité : pas d'intégration du site dans une page étrangère
   (clickjacking), pas de devinette du type de fichier, HTTPS imposé, pas de
   fuite de l'adresse complète vers les autres sites. */
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), payment=(), usb=()");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'");
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});   // Railway : un proxy devant, req.ip = vrai visiteur
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});
/* Le certificat de la base Railway est auto-signé, d'où rejectUnauthorized:false.
   Sans risque tant que l'adresse est celle du réseau privé Railway
   (*.railway.internal) : le trafic ne passe pas par Internet. */
try {
  const hote = new URL(process.env.DATABASE_URL || "").hostname;
  if (hote && !hote.endsWith(".railway.internal") && !["localhost", "127.0.0.1"].includes(hote))
    console.warn("⚠ SÉCURITÉ : DATABASE_URL passe par Internet (" + hote + "). " +
      "Utilisez l'adresse privée : DATABASE_URL = ${{Postgres.DATABASE_URL}} dans les variables Railway.");
} catch {}

/* 25 Mo seulement pour les routes qui reçoivent des PDF ou des photos, et
   seulement avec un jeton valide ; 1 Mo partout ailleurs. Évite qu'un inconnu
   fasse lire au serveur des dizaines de requêtes de 25 Mo. */
const jsonLourd = bodyParser.json({ limit: "25mb" });
const jsonLeger = bodyParser.json({ limit: "1mb" });
const ROUTES_LOURDES = /^\/(annales|depots|admin|problemes|exercises|examens)(\/|$)/;
app.use((req, res, next) => {
  const m = (req.headers.authorization || "").match(/^Bearer (.+)$/);
  const lourd = ROUTES_LOURDES.test(req.path) && m && verifyToken(m[1]);
  (lourd ? jsonLourd : jsonLeger)(req, res, next);
});
/* Fichiers statiques. Sans en-tête de cache explicite, le navigateur applique
   une fraîcheur « heuristique » et peut resservir un script.js périmé pendant
   des heures après un déploiement — les corrections semblent alors sans effet.
   « no-cache » n'interdit pas le cache : il impose de revalider. Avec l'ETag,
   un fichier inchangé coûte un simple 304. */
/* Repère de version : affiché par le diagnostic admin et au démarrage. Si ce
   numéro ne correspond pas à la dernière version déployée, c'est que le
   serveur n'a pas redémarré sur le code attendu. */
const SERVEUR_VERSION = "2026-09-24-cours";

/* ── ACCÈS AUX FICHIERS ──
   Tout public/ est réservé aux comptes connectés, SAUF la liste ci-dessous (la
   page de connexion et ce qu'il lui faut). Un fichier ajouté plus tard est donc
   protégé d'office. « private » interdit à Cloudflare de garder une copie d'un
   fichier protégé et de la resservir à un visiteur anonyme. */
const FICHIERS_LIBRES = new Set([
  "/", "/index.html", "/login.html", "/presentation.html", "/auth.js",
  "/robots.txt", "/sitemap.xml", "/google43b7637e76b0a488.html",
]);
function statique(portee) {
  return express.static(path.join(__dirname, "public"), {
    etag: true,
    setHeaders(res, chemin) {
      if (/\.(html|js|css|json)$/i.test(chemin)) res.setHeader("Cache-Control", portee + ", no-cache");
      else res.setHeader("Cache-Control", portee + ", max-age=86400");
    },
  });
}
const statiqueLibre = statique("public"), statiqueProtege = statique("private");

/* Anciennes pages de Français, Histoire, Géographie et SVT : remplacées par
   la banque d'annales de la matière. */
const ANCIENNES_PAGES = /^\/(francais(-[a-z]+)?|apercu-francais|histoire|geographie|humanites)\.html$/i;
app.get(ANCIENNES_PAGES, (req, res) => {
  const nom = req.path.slice(1).toLowerCase();
  const matiere = nom.startsWith("histoire") || nom.startsWith("humanites") ? "histoire"
                : nom.startsWith("geographie") ? "geographie" : "francais";
  res.redirect(302, "/app.html?matiere=" + matiere);
});
app.get("/medecine.html", (req, res, next) => {
  const m = String(req.query.matiere || "");
  if (m === "svt") return res.redirect(302, "/app.html?matiere=svt");
  /* cours de médecine remplacés par les banques d'annales */
  if (/^(biologie-cellulaire|histologie|anatomie|embryologie)$/.test(m)) return res.redirect(302, "/annales-sup.html?g=medecine&f=" + m);
  /* cours de bac pro remplacés par les banques de sujets */
  if (/^(pse|eco-gestion|eco-droit)$|^(bp|fam)-/.test(m)) return res.redirect(302, "/matieres.html#filiere-professionnelle");
  next();
});

app.use(async (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  if (FICHIERS_LIBRES.has(req.path)) return statiqueLibre(req, res, next);
  let u = null;
  try { u = await sessionDe(jetonDuCookie(req)); }
  catch (e) { console.error("[fichiers]", e.message); return res.status(503).send("Service momentanément indisponible."); }
  if (u) {
    const partie = PAGES_MASQUABLES[req.path.toLowerCase()];
    if (partie) {
      try {
        const matiere = typeof req.query.matiere === "string" ? req.query.matiere : "";
        if (await partieFermee(u, partie, matiere)) {
          res.set("Cache-Control", "no-store");
          return res.redirect(302, partie === "orientation" ? "/matieres.html"
            : "/app.html" + (matiere ? "?matiere=" + encodeURIComponent(matiere) : ""));
        }
      } catch (e) { console.error("[fichiers]", e.message); return res.status(503).send("Service momentanément indisponible."); }
    }
    return statiqueProtege(req, res, next);
  }
  /* Visiteur sans session : une page renvoie vers la connexion ; le reste
     passe aux routes de l'API, sans jamais toucher au disque. */
  if (/\.html$/i.test(req.path)) {
    res.set("Cache-Control", "no-store");
    return res.redirect(302, "/index.html?next=" + encodeURIComponent(req.originalUrl.replace(/^\/+/, "")));
  }
  next();
});

/* Les sujets du supérieur sortent de la base et non de public/ : même règle. */
app.use(["/annales-sup/f", "/annales-sup/catalogue", "/annales-sup/programme", "/annales-sup/comptes", "/annales-sup/feuilles"],
  async (req, res, next) => {
    try {
      if (await sessionDe(jetonDuCookie(req))) return next();
    } catch (e) { return res.status(503).json({ error: "Service momentanément indisponible." }); }
    res.status(401).json({ error: "Connexion requise." });
  });

/* ═══════════ ROUTES AUTH ═══════════ */
const pubUser = (u) => ({ id: u.id, email: u.email, pseudo: u.pseudo, role: u.role, classe: u.classe });

app.get("/auth/ping", (req, res) => res.json({ ok: true }));

/* Annales du supérieur (licences, médecine, BTS, concours…) : catalogue + copie des PDF */
require("./annales-sup")(app, pool, auth, requireAdmin);

/* Un pseudo : 2 à 40 caractères, sans « @ » (le « @ » sert à reconnaître une
   adresse e-mail à la connexion, pour les anciens comptes et l'administrateur). */
function pseudoValide(p) {
  const t = String(p || "").trim();
  if (t.length < 2)  return { erreur: "Pseudo trop court (2 caractères min)." };
  if (t.length > 40) return { erreur: "Pseudo trop long (40 caractères max)." };
  if (t.includes("@")) return { erreur: "Le pseudo ne peut pas contenir de « @ »." };
  return { pseudo: t };
}
async function pseudoPris(pseudo, sauf) {
  const { rows } = await pool.query(
    "SELECT id FROM users WHERE lower(pseudo) = lower($1) AND id <> $2 LIMIT 1", [pseudo, sauf || 0]);
  return rows.length > 0;
}

/* L'inscription ne demande plus que le pseudo et le mot de passe (la classe
   reste facultative). L'adresse e-mail n'est plus recueillie : la colonne est
   facultative, les anciens comptes gardent la leur. */
app.post("/auth/register", (req, res) =>
  res.status(403).json({ error: "Les inscriptions sont fermées. Demande un compte à l'administrateur." }));

/* Création d'un compte par l'administrateur (les inscriptions publiques sont fermées). */
app.post("/admin/users", auth, requireAdmin, async (req, res) => {
  try {
    const { pseudo, password, classe, role } = req.body || {};
    const v = pseudoValide(pseudo);
    if (v.erreur) return res.status(400).json({ error: v.erreur });
    if (!password || String(password).length < 8) return res.status(400).json({ error: "Mot de passe trop court (8 caractères min)." });
    if (role && !["eleve", "admin"].includes(role)) return res.status(400).json({ error: "Rôle invalide." });
    if (await pseudoPris(v.pseudo)) return res.status(409).json({ error: "Ce pseudo est déjà pris." });
    const { rows } = await pool.query(
      `INSERT INTO users (email, pseudo, password_hash, classe, role)
       VALUES (NULL, $1, $2, $3, $4) RETURNING id, email, pseudo, role, classe, created_at`,
      [v.pseudo, hashPassword(String(password)), classe || null, role || "eleve"]);
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "Ce pseudo est déjà pris." });
    console.error(e); res.status(500).json({ error: "Erreur serveur." });
  }
});

/* Connexion par pseudo + mot de passe. Un identifiant contenant « @ » est lu
   comme une adresse e-mail : l'administrateur et les anciens comptes peuvent
   continuer à se connecter ainsi. */
app.post("/auth/login", async (req, res) => {
  try {
    const { identifiant, pseudo, email, password } = req.body || {};
    const id = String(identifiant || pseudo || email || "").trim();
    /* Derrière Cloudflare, req.ip est l'adresse d'un serveur Cloudflare, partagée
       par des milliers de visiteurs : la vraie adresse est dans CF-Connecting-IP. */
    const ipReelle = String(req.headers["cf-connecting-ip"] || req.ip || "").slice(0, 64);
    const cles = ["ip:" + ipReelle, "id:" + id.toLowerCase()];
    const attente = Math.max(...cles.map(essaisBloque));
    if (attente) return res.status(429).json({ error: `Trop d'essais. Réessaie dans ${attente} min.` });
    const { rows } = id.includes("@")
      ? await pool.query("SELECT * FROM users WHERE email = $1", [id.toLowerCase()])
      : await pool.query("SELECT * FROM users WHERE lower(pseudo) = lower($1)", [id]);
    /* deux anciens comptes pourraient porter le même pseudo : on essaie chacun */
    let user = null;
    for (const u of rows) if (await verifyPasswordAsync(password, u.password_hash)) { user = u; break; }
    if (!user) { cles.forEach(essaiRate); return res.status(401).json({ error: "Pseudo ou mot de passe incorrect." }); }
    ESSAIS.delete(cles[1]);
    const token = signToken(pubUser(user));
    poserCookie(req, res, token);
    res.json({ token, user: pubUser(user) });
  } catch (e) { console.error(e); res.status(500).json({ error: "Erreur serveur." }); }
});

/* ── ACCÈS AUX MATIÈRES : « accessible » ou « à venir » ──
   Un bouton « à venir » qui contient quelque chose reste ouvert à l'administrateur ;
   seuls les élèves en sont privés. La liste est lisible par tout compte connecté
   (la page Matières et le garde d'accès des pages en ont besoin) ; seul
   l'administrateur peut la modifier. */
/* Hors matières scolaires, la partie « cours et QCM » de chaque bouton est cachée
   aux élèves tant que l'administrateur ne l'a pas rendue visible (table
   matieres_cours_visibles) ; seule la banque d'annales reste visible.
   COURS_PAGES : les pages qui portent ces cours ; COURS_LIBRES : les cours scolaires
   servis par ces mêmes pages, toujours ouverts. */
const COURS_PAGES  = ["medecine.html", "permis.html"];
const COURS_LIBRES = [];
/* ── COURS ET EXERCICES SCOLAIRES : maths et physique-chimie ──
   Deux interrupteurs réservés à l'administrateur (page Admin). Une clé présente
   dans scolaire_masques (« cours » ou « exercices ») ferme cette partie aux élèves ;
   l'administrateur garde l'accès à tout, et les annales restent ouvertes. */
const PARTIES_SCOLAIRES = ["cours", "exercices", "orientation"];
/* « orientation » (Parcours et orientation) ne dépend d'aucune matière. */
const MATIERES_MASQUABLES = ["mathematiques", "physique-chimie"];
const PAGES_MASQUABLES = {
  "/cours.html": "cours", "/tutoriel.html": "cours", "/tutoriels.html": "cours",
  "/kholleur.html": "exercices",
  "/orientation.html": "orientation",
};
async function partiesMasquees() {
  const { rows } = await pool.query("SELECT cle FROM scolaire_masques ORDER BY cle");
  return rows.map(r => r.cle);
}
/* Cette partie est-elle fermée à ce compte, pour cette matière ? */
async function partieFermee(user, partie, matiere) {
  if (user.role === "admin") return false;
  if (partie !== "orientation" && !MATIERES_MASQUABLES.includes(matiere || "mathematiques")) return false;
  return (await partiesMasquees()).includes(partie);
}
const REFUS_EXERCICES = { error: "Les exercices ne sont pas disponibles pour le moment." };

app.put("/admin/scolaire/masques", auth, requireAdmin, async (req, res) => {
  try {
    const { partie, cache } = req.body || {};
    if (!PARTIES_SCOLAIRES.includes(partie)) return res.status(400).json({ error: "Partie inconnue (cours, exercices ou orientation)." });
    if (typeof cache !== "boolean") return res.status(400).json({ error: "« cache » doit valoir true ou false." });
    if (cache) {
      await pool.query(
        `INSERT INTO scolaire_masques (cle, modifie_par) VALUES ($1, $2)
         ON CONFLICT (cle) DO UPDATE SET modifie_par = EXCLUDED.modifie_par, modifie_le = CURRENT_TIMESTAMP`,
        [partie, req.user.pseudo || String(req.user.id)]);
    } else {
      await pool.query("DELETE FROM scolaire_masques WHERE cle = $1", [partie]);
    }
    res.json({ ok: true, scolaire_masques: await partiesMasquees() });
  } catch (e) { console.error(e); res.status(500).json({ error: "Erreur serveur." }); }
});

app.get("/matieres/etat", auth, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT cle FROM matieres_a_venir ORDER BY cle");
    const vis = await pool.query("SELECT cle FROM matieres_cours_visibles ORDER BY cle");
    res.json({ a_venir: rows.map(r => r.cle), cours_visibles: vis.rows.map(r => r.cle),
               cours_pages: COURS_PAGES, cours_libres: COURS_LIBRES,
               scolaire_masques: await partiesMasquees() });
  } catch (e) { console.error(e); res.status(500).json({ error: "Erreur serveur." }); }
});

app.put("/admin/matieres/cours", auth, requireAdmin, async (req, res) => {
  try {
    const { cles, visible } = req.body || {};
    if (!Array.isArray(cles) || !cles.length || cles.length > 1500)
      return res.status(400).json({ error: "Liste de boutons invalide." });
    if (typeof visible !== "boolean") return res.status(400).json({ error: "« visible » doit valoir true ou false." });
    const propres = [...new Set(cles.map(c => String(c || "").trim()).filter(c => c && c.length <= 300))];
    if (!propres.length) return res.status(400).json({ error: "Liste de boutons vide." });
    if (visible) {
      await pool.query(
        `INSERT INTO matieres_cours_visibles (cle, modifie_par)
         SELECT c, $2 FROM unnest($1::text[]) AS c
         ON CONFLICT (cle) DO UPDATE SET modifie_par = EXCLUDED.modifie_par, modifie_le = CURRENT_TIMESTAMP`,
        [propres, req.user.pseudo || String(req.user.id)]);
    } else {
      await pool.query("DELETE FROM matieres_cours_visibles WHERE cle = ANY($1::text[])", [propres]);
    }
    const { rows } = await pool.query("SELECT cle FROM matieres_cours_visibles ORDER BY cle");
    res.json({ ok: true, modifies: propres.length, cours_visibles: rows.map(r => r.cle) });
  } catch (e) { console.error(e); res.status(500).json({ error: "Erreur serveur." }); }
});

app.put("/admin/matieres/etat", auth, requireAdmin, async (req, res) => {
  try {
    const { cles, etat } = req.body || {};
    if (!Array.isArray(cles) || !cles.length || cles.length > 1500)
      return res.status(400).json({ error: "Liste de boutons invalide." });
    if (etat !== "a_venir" && etat !== "accessible")
      return res.status(400).json({ error: "État inconnu (a_venir ou accessible)." });
    const propres = [...new Set(cles.map(c => String(c || "").trim()).filter(c => c && c.length <= 300))];
    if (!propres.length) return res.status(400).json({ error: "Liste de boutons vide." });
    if (etat === "a_venir") {
      await pool.query(
        `INSERT INTO matieres_a_venir (cle, modifie_par)
         SELECT c, $2 FROM unnest($1::text[]) AS c
         ON CONFLICT (cle) DO UPDATE SET modifie_par = EXCLUDED.modifie_par, modifie_le = CURRENT_TIMESTAMP`,
        [propres, req.user.pseudo || String(req.user.id)]);
    } else {
      await pool.query("DELETE FROM matieres_a_venir WHERE cle = ANY($1::text[])", [propres]);
    }
    const { rows } = await pool.query("SELECT cle FROM matieres_a_venir ORDER BY cle");
    res.json({ ok: true, modifies: propres.length, a_venir: rows.map(r => r.cle) });
  } catch (e) { console.error(e); res.status(500).json({ error: "Erreur serveur." }); }
});

app.post("/auth/logout", (req, res) => {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: "lax", secure: req.secure, path: "/" });
  res.json({ ok: true });
});

app.get("/auth/me", auth, async (req, res) => {
  /* redonne le cookie aux sessions ouvertes avant son introduction */
  const jeton = (req.headers.authorization || "").slice(7);
  poserCookie(req, res, jeton, Math.max(0, (req.user.exp - Date.now()) / 864e5));
  const { rows } = await pool.query("SELECT * FROM users WHERE id = $1", [req.user.id]);
  if (!rows.length) return res.status(401).json({ error: "Compte introuvable." });
  res.json({ user: pubUser(rows[0]) });
});

/* ═══════════ ROUTES ADMIN ═══════════ */
app.get("/admin/users", auth, requireAdmin, async (req, res) => {
  const { rows } = await pool.query(
    "SELECT id, email, pseudo, role, classe, created_at FROM users ORDER BY created_at DESC");
  res.json(rows);
});

app.patch("/admin/users/:id", auth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const { role, classe } = req.body || {};
  if (role && !["eleve", "admin"].includes(role)) return res.status(400).json({ error: "Rôle invalide." });
  if (role && id === req.user.id) return res.status(400).json({ error: "Impossible de modifier son propre rôle." });
  const { rows } = await pool.query(
    `UPDATE users SET role = COALESCE($1, role), classe = COALESCE($2, classe)
     WHERE id = $3 RETURNING id, email, pseudo, role, classe, created_at`,
    [role || null, classe || null, id]);
  oublierCompte(id);
  if (!rows.length) return res.status(404).json({ error: "Utilisateur introuvable." });
  res.json(rows[0]);
});

app.delete("/admin/users/:id", auth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "Impossible de supprimer son propre compte." });
  await pool.query("DELETE FROM users WHERE id = $1", [id]);
  oublierCompte(id);
  await pool.query("DELETE FROM orientation_discussions WHERE user_id = $1", [id]);
  await pool.query("DELETE FROM orientation_usage WHERE user_id = $1", [id]);
  res.json({ ok: true });
});

/* ═══════════ ANNALES FOURNIES AVEC LE SITE ═══════════
   Les sujets officiels de physique-chimie (bac, brevet de sciences) sont livrés
   avec le code : data/annales-*.json décrit chaque sujet, son PDF est dans
   public/annales-pdf/, son découpage dans public/annales-zones/ et
   public/annales-decoupage/ (fichiers nommés comme le PDF). Au démarrage, on
   ajoute les sujets absents de la base et on met à jour leurs questions ;
   un sujet supprimé par un administrateur n'est pas recréé (liste des
   suppressions dans annales_retirees). */
async function importerAnnalesFournies() {
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS annales_retirees (image_url TEXT PRIMARY KEY)`);
    const dossier = path.join(__dirname, "data");
    if (!fs.existsSync(dossier)) return;
    const retirees = new Set((await pool.query("SELECT image_url FROM annales_retirees")).rows.map(r => r.image_url));
    let ajouts = 0, majs = 0;
    for (const f of fs.readdirSync(dossier).filter(n => /^annales-.*\.json$/.test(n))) {
      const liste = JSON.parse(fs.readFileSync(path.join(dossier, f), "utf8"));
      /* data/ contient aussi des fichiers « annales-… » qui ne sont pas des listes
         de sujets (programmes, libellés) : on les passe sans interrompre l'import. */
      if (!Array.isArray(liste)) continue;
      for (const a of liste) {
        if (!a.image_url || retirees.has(a.image_url)) continue;
        if (!fs.existsSync(path.join(__dirname, "public", a.image_url))) continue;
        const ex = await pool.query("SELECT id FROM annales WHERE image_url = $1 LIMIT 1", [a.image_url]);
        if (ex.rows.length) {
          await pool.query(
            `UPDATE annales SET title=$1, exam=$2, year=$3, level=$4, classe=$5, subject=$6, duration=$7,
               content=$8, questions=$9, matiere=$10 WHERE id=$11`,
            [a.title, a.exam, a.year, a.level, a.classe, a.subject, a.duration, a.content,
             JSON.stringify(a.questions || []), a.matiere, ex.rows[0].id]);
          majs++;
        } else {
          await pool.query(
            `INSERT INTO annales (title, exam, year, level, classe, subject, duration, content, image_url, questions, matiere)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [a.title, a.exam, a.year, a.level, a.classe, a.subject, a.duration, a.content, a.image_url,
             JSON.stringify(a.questions || []), a.matiere]);
          ajouts++;
        }
      }
    }
    console.log("[annales] sujets fournis : " + ajouts + " ajouté(s), " + majs + " à jour");
  } catch (e) {
    console.error("[annales] import des sujets fournis impossible :", e.message);
  }
}

/* Un contrôle sans PDF supprimé par l'administrateur est noté dans annales_retirees. */
const cleControle = (classe, title) => "controle:" + classe + "|" + title;
/* Les contrôles rédigés pour le site sont retirés : seuls des sujets réels sont
   proposés. On efface ceux qui avaient été importés (classe et titre exacts). */
async function retirerControlesRediges() {
  try {
    const fichier = path.join(__dirname, "data", "controles-retires.json");
    if (!fs.existsSync(fichier)) return;
    let n = 0;
    for (const [classe, title] of JSON.parse(fs.readFileSync(fichier, "utf8"))) {
      const r = await pool.query(
        "DELETE FROM annales WHERE classe = $1 AND title = $2 AND exam = 'Contrôle' AND image_url IS NULL RETURNING id",
        [classe, title]);
      if (r.rowCount) {
        n += r.rowCount;
        await pool.query("DELETE FROM examen_sessions WHERE annale_id = ANY($1)", [r.rows.map(x => x.id)]).catch(() => {});
      }
    }
    if (n) console.log("[controles] " + n + " contrôle(s) rédigé(s) retiré(s)");
  } catch (e) {
    console.error("[controles] retrait des contrôles rédigés impossible :", e.message);
  }
}

/* ═══════════ SUJETS DE BREVET ILLISIBLES ═══════════
   Ces sept sujets n'ont jamais eu de PDF valable (le fichier téléchargé était
   une page d'erreur de 583 octets) : ils sont retirés de la base au démarrage,
   et notés dans annales_retirees pour ne pas revenir. Sans effet une fois faits. */
const ANNALES_ILLISIBLES = [
  "annales-pdf/Brevet_Nouvelle_Caledonie_decembre_2021.pdf",
  "annales-pdf/Brevet_Nouvelle_Caledonie_decembre_2023.pdf",
  "annales-pdf/Brevet_Polynesie_23_juin_2023.pdf",
  "annales-pdf/Brevet_Nouvelle_Caledonie_9_decembre_2014.pdf",
  "annales-pdf/Brevet_Nouvelle_Caledonie_mars_2015.pdf",
  "annales-pdf/Brevet_Asie_20_juin_2022.pdf",
  "annales-pdf/Brevet_Polynesie_23_juin_2022.pdf",
];
async function retirerAnnalesIllisibles() {
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS annales_retirees (image_url TEXT PRIMARY KEY)`);
    const r = await pool.query("DELETE FROM annales WHERE image_url = ANY($1) RETURNING id", [ANNALES_ILLISIBLES]);
    for (const url of ANNALES_ILLISIBLES)
      await pool.query("INSERT INTO annales_retirees (image_url) VALUES ($1) ON CONFLICT DO NOTHING", [url]);
    if (r.rowCount) {
      const ids = r.rows.map(x => x.id);
      await pool.query("DELETE FROM examen_sessions WHERE annale_id = ANY($1)", [ids]).catch(() => {});
      console.log("[annales] sujets illisibles retirés : " + ids.join(", "));
    }
  } catch (e) {
    console.error("[annales] retrait des sujets illisibles impossible :", e.message);
  }
}

/* ═══════════ SUJETS « À VENIR » ═══════════
   Un sujet de brevet de mathématiques n'est proposé aux élèves que si son
   découpage (public/annales-decoupage/<id>.json) porte des corrigés de
   référence : sans eux, la correction serait moins fiable. Les autres restent
   listés, marqués « à venir », et ne s'ouvrent pas ; l'administrateur y garde
   accès. Les fichiers ne changent qu'au déploiement : le résultat est mis en cache. */
const _corrigesPresents = new Map();
function annaleAVenir(a) {
  if ((a.matiere || "mathematiques") !== "mathematiques") return false;
  if (!/brevet/i.test(String(a.exam || ""))) return false;
  if (!/^\/?annales-pdf\//i.test(String(a.image_url || ""))) return false;
  const id = Number(a.id);
  if (!_corrigesPresents.has(id)) {
    let ok = false;
    try {
      const d = JSON.parse(fs.readFileSync(path.join(__dirname, "public", "annales-decoupage", id + ".json"), "utf8"));
      ok = Array.isArray(d.q) && d.q.some(e => e && e.k);
    } catch (e) { ok = false; }
    _corrigesPresents.set(id, ok);
  }
  return !_corrigesPresents.get(id);
}

/* ═══════════ ROUTES ANNALES ═══════════ */
/* PDF d'un sujet inutilisable (absent ou vide) : le correcteur ne pourrait
   corriger aucune question. Ces sujets ne sont plus proposés aux élèves tant
   que le fichier n'est pas remplacé ; l'administrateur les voit toujours. */
const PDF_MIN_OCTETS = 5000;
function pdfInutilisable(imageUrl) {
  const chemin = _cheminSujet(imageUrl);
  if (!chemin || !/^\/?annales-pdf\//i.test(String(imageUrl))) return false;   /* lien externe ou dépôt : pas jugé ici */
  try { return fs.statSync(chemin).size < PDF_MIN_OCTETS; } catch (e) { return true; }
}

app.get("/annales", auth, async (req, res) => {
  const { level, exam, year, matiere } = req.query;
  let query = "SELECT * FROM annales WHERE 1=1";
  const params = [];
  let i = 1;
  query += ` AND COALESCE(matiere, 'mathematiques') = $${i++}`;
  params.push(matiere || "mathematiques");
  if (level) { query += ` AND level = $${i++}`; params.push(level); }
  if (exam)  { query += ` AND exam = $${i++}`;  params.push(exam); }
  if (year)  { query += ` AND year = $${i++}`;  params.push(Number(year)); }
  query += " ORDER BY year DESC NULLS LAST, created_at DESC";
  try {
    const result = await pool.query(query, params);
    const admin = req.user && req.user.role === "admin";
    const rows = (admin ? result.rows : result.rows.filter(a => !pdfInutilisable(a.image_url)))
      .map(a => {
        const extra = {};
        if (admin && pdfInutilisable(a.image_url)) extra.pdf_inutilisable = true;
        if (annaleAVenir(a)) extra.a_venir = true;
        return Object.keys(extra).length ? Object.assign({}, a, extra) : a;
      });
    res.json(rows);
  } catch (err) { erreurServeur(req, res, err); }
});

app.get("/annales/:id", auth, async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM annales WHERE id = $1", [Number(req.params.id)]);
    if (!result.rows.length) return res.status(404).json({ error: "Annale introuvable." });
    res.json(result.rows[0]);
  } catch (err) { erreurServeur(req, res, err); }
});

app.post("/annales", auth, requireAdmin, async (req, res) => {
  const { title, exam, year, level, classe, subject, duration, content, image_url, solution, questions, matiere } = req.body || {};
  if (!title || !content) return res.status(400).json({ error: "Titre et énoncé requis." });
  if (image_url && !urlSujetSure(image_url))
    return res.status(400).json({ error: "Adresse du sujet refusée : chemin du site ou lien http(s) uniquement." });
  try {
    const result = await pool.query(
      `INSERT INTO annales (title, exam, year, level, classe, subject, duration, content, image_url, solution, questions, matiere)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [title, exam || null, year ? Number(year) : null, level || null, classe || null, subject || null,
       duration ? Number(duration) : null, content, image_url || null, solution || null,
       JSON.stringify(Array.isArray(questions) ? questions : []), matiere || "mathematiques"]
    );
    res.json({ id: result.rows[0].id, message: "Annale ajoutée." });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── Dépôt d'une annale en PDF (administrateurs) ──────────────────────────
   Le PDF arrive encodé en base64 dans le JSON : pas de dépendance multipart.
   Il est écrit dans public/annales-pdf/, puis analysé. */
app.post("/annales/upload", auth, requireAdmin, async (req, res) => {
  try {
    const { nom, pdf_base64, title, exam, year, classe, duration } = req.body || {};
    if (!pdf_base64) return res.status(400).json({ error: "Aucun PDF reçu." });

    const propre = String(nom || "annale.pdf")
      .replace(/[^A-Za-z0-9._-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
    const fichier = /\.pdf$/i.test(propre) ? propre : propre + ".pdf";

    const dossier = path.join(__dirname, "public", "annales-pdf");
    fs.mkdirSync(dossier, { recursive: true });
    const cible = path.join(dossier, fichier);
    if (fs.existsSync(cible)) return res.status(409).json({ error: "Un sujet portant ce nom de fichier existe déjà." });

    const buffer = Buffer.from(String(pdf_base64).replace(/^data:.*?base64,/, ""), "base64");
    if (buffer.slice(0, 4).toString() !== "%PDF") return res.status(400).json({ error: "Le fichier n'est pas un PDF." });
    fs.writeFileSync(cible, buffer);

    let analyse;
    try {
      analyse = await analyseAnnalePdf(buffer, fichier, req.body.pages_texte);
    } catch (e) {
      fs.unlinkSync(cible);                       // on ne garde pas un PDF inexploitable
      return erreurServeur(req, res, e, 422);
    }

    /* `content` est obligatoire dans la table (NOT NULL) : on y range le texte
       complet du sujet, exercice par exercice. Sans lui, l'insertion échouait
       et le PDF restait sur le disque, ce qui bloquait ensuite tout nouvel
       essai avec le même fichier (« existe déjà »). */
    const texteComplet = analyse.questions.map(q => q.enonce_correction || q.enonce).join("\n\n");
    let rows;
    try {
      ({ rows } = await pool.query(
        `INSERT INTO annales (title, exam, year, level, classe, subject, duration, content, image_url, questions, matiere)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, title`,
        [title || fichier.replace(/\.pdf$/i, "").replace(/_/g, " "),
         exam || "Brevet", year ? Number(year) : null, "college",
         classe || "3ème", "Mathématiques", duration ? Number(duration) : null,
         texteComplet || "(sujet déposé en PDF)",
         "annales-pdf/" + fichier, JSON.stringify(analyse.questions),
         req.body.matiere || "mathematiques"]));
    } catch (e) {
      try { fs.unlinkSync(cible); } catch (_) {}   // pas de PDF orphelin si l'enregistrement échoue
      throw e;
    }

    res.json({
      id: rows[0].id, title: rows[0].title, fichier,
      nb_exercices: analyse.nb_exercices, pages: analyse.pages_total,
      avec_figure: analyse.questions.filter(q => q.figure_desc).length,
      apercu: analyse.questions.map((q, i) => ({
        index: i, titre: q.enonce.split(" — ")[0], pages: q.pages, figure: !!q.figure_desc,
      })),
    });
  } catch (e) {
    console.error("Erreur upload annale:", e.message);
    erreurServeur(req, res, e);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   DÉPÔTS DE SUJETS : tout élève connecté dépose un PDF, l'administrateur le
   valide en trois temps avant qu'il ne rejoigne la banque d'annales.

     1. LECTURE   — l'admin lit le PDF et corrige les informations du sujet ;
     2. ANALYSE   — découpage en exercices, puis l'IA regarde chaque exercice
                    (image des pages + texte) : description des figures,
                    widgets interactifs adaptés aux questions, erreurs ;
                    l'admin relit et corrige tout ;
     3. TEST      — l'admin compose le sujet comme un élève (app.html,
                    #test-depot=ID), avec la vraie correction ;
     puis PUBLICATION dans la banque d'annales.

   Le PDF est conservé EN BASE (colonne pdf). Le disque d'un hébergement
   comme Railway est effacé à chaque redéploiement : un fichier seul y serait
   perdu. Les copies sur disque (depots-cache/, public/annales-pdf/) ne sont
   que des caches, réécrits depuis la base dès qu'ils manquent.
   ═══════════════════════════════════════════════════════════════════════════ */
const DOSSIER_DEPOTS = path.join(__dirname, "depots-cache");
const MAX_DEPOTS_EN_ATTENTE = 10;             // par élève, contre les abus
const MISTRAL_URL = process.env.MISTRAL_API_URL || "https://api.mistral.ai/v1/chat/completions";
const MODELE_ANALYSE_SUJET = process.env.MISTRAL_MODEL_SUJET || "mistral-small-latest";
let MB_SQ_SERVEUR = null;                      // le même découpeur de sous-questions que la page Examen
try { MB_SQ_SERVEUR = require("./public/sous-questions.js"); } catch (_) {}

async function initDepots() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS depots_sujets (
      id            SERIAL PRIMARY KEY,
      user_id       INTEGER,
      nom_fichier   TEXT NOT NULL,
      pdf           BYTEA NOT NULL,
      taille        INTEGER,
      title         TEXT,
      exam          TEXT,
      classe        TEXT,
      year          INTEGER,
      duration      INTEGER,
      matiere       TEXT DEFAULT 'mathematiques',
      commentaire   TEXT,
      statut        TEXT NOT NULL DEFAULT 'en_attente',  -- en_attente | lu | analyse | teste | publie | refuse
      motif_refus   TEXT,
      "analyse"     JSONB,                               -- { questions, anomalies, pages_total, date, ia } (ANALYSE est un mot réservé : guillemets)
      fichier_public TEXT,                               -- annales-pdf/xxx.pdf une fois publié
      annale_id     INTEGER,
      created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_depots_statut ON depots_sujets (statut)`);
  /* Sujet envoyé en images (PNG/JPEG, une par page) : le navigateur les a
     assemblées en PDF, mais ce PDF n'a pas de texte. Nombre d'images. */
  await pool.query(`ALTER TABLE depots_sujets ADD COLUMN IF NOT EXISTS depuis_images INTEGER`);
  await restaurerPdfPublies();
}

/* Au démarrage : les PDF des sujets publiés depuis un dépôt sont réécrits sur
   le disque s'ils ont disparu (redéploiement). */
async function restaurerPdfPublies() {
  try {
    const { rows } = await pool.query(
      "SELECT id, fichier_public FROM depots_sujets WHERE statut = 'publie' AND fichier_public IS NOT NULL");
    let n = 0;
    for (const r of rows) {
      const cible = _cheminSujet(r.fichier_public);
      if (!cible || fs.existsSync(cible)) continue;
      const { rows: b } = await pool.query("SELECT pdf FROM depots_sujets WHERE id = $1", [r.id]);
      fs.mkdirSync(path.dirname(cible), { recursive: true });
      fs.writeFileSync(cible, b[0].pdf); n++;
    }
    if (n) console.log("[dépôts] " + n + " PDF de sujets publiés restaurés depuis la base.");
  } catch (e) { console.error("[dépôts] restauration :", e.message); }
}

/* Le PDF d'un dépôt, sous forme de fichier, pour le rendu des pages. */
async function assurerFichierDepot(id) {
  const fichier = path.join(DOSSIER_DEPOTS, Number(id) + ".pdf");
  if (fs.existsSync(fichier)) return "depots/" + Number(id) + ".pdf";
  const { rows } = await pool.query("SELECT pdf FROM depots_sujets WHERE id = $1", [Number(id)]);
  if (!rows.length) return null;
  fs.mkdirSync(DOSSIER_DEPOTS, { recursive: true });
  fs.writeFileSync(fichier, rows[0].pdf);
  return "depots/" + Number(id) + ".pdf";
}

function depotVisible(d) {
  const o = Object.assign({}, d);
  delete o.pdf;
  return o;
}

/* ── DÉPOSER (tout compte connecté) ── */
app.post("/depots", auth, async (req, res) => {
  try {
    const { nom, pdf_base64, title, exam, classe, year, duration, matiere, commentaire, depuis_images } = req.body || {};
    if (!pdf_base64) return res.status(400).json({ error: "Aucun PDF reçu." });
    const buffer = Buffer.from(String(pdf_base64).replace(/^data:.*?base64,/, ""), "base64");
    if (buffer.slice(0, 4).toString() !== "%PDF") return res.status(400).json({ error: "Le fichier n'est pas un PDF." });
    if (req.user.role !== "admin") {
      const { rows } = await pool.query(
        "SELECT COUNT(*)::int AS n FROM depots_sujets WHERE user_id = $1 AND statut NOT IN ('publie','refuse')", [req.user.id]);
      if (rows[0].n >= MAX_DEPOTS_EN_ATTENTE)
        return res.status(429).json({ error: "Tu as déjà " + rows[0].n + " sujets en attente : attends qu'ils soient validés." });
    }
    const propre = String(nom || "sujet.pdf").replace(/[^A-Za-z0-9._-]/g, "_").replace(/_+/g, "_").slice(0, 120);
    const { rows } = await pool.query(
      `INSERT INTO depots_sujets (user_id, nom_fichier, pdf, taille, title, exam, classe, year, duration, matiere, commentaire, depuis_images)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id, statut, created_at`,
      [req.user.id, propre, buffer, buffer.length, (title || "").trim() || null, exam || null, classe || null,
       year ? Number(year) : null, duration ? Number(duration) : null, matiere || "mathematiques",
       (commentaire || "").trim().slice(0, 1000) || null, Number(depuis_images) > 0 ? Number(depuis_images) : null]);
    res.json({ ok: true, id: rows[0].id, statut: rows[0].statut });
  } catch (e) { console.error("[dépôts] envoi :", e.message); erreurServeur(req, res, e); }
});

/* Mes dépôts, avec leur état. */
app.get("/depots/mes", auth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, nom_fichier, title, exam, classe, year, statut, motif_refus, annale_id, created_at, updated_at
         FROM depots_sujets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [req.user.id]);
    res.json(rows);
  } catch (e) { erreurServeur(req, res, e); }
});

/* ── ADMINISTRATION ── */
app.get("/admin/depots", auth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT d.id, d.nom_fichier, d.taille, d.title, d.exam, d.classe, d.year, d.duration, d.matiere, d.depuis_images,
              d.commentaire, d.statut, d.motif_refus, d.annale_id, d.created_at, d.updated_at,
              u.pseudo, u.email,
              COALESCE(jsonb_array_length(d."analyse"->'questions'), 0) AS nb_exercices,
              COALESCE(jsonb_array_length(d."analyse"->'anomalies'), 0) AS nb_anomalies
         FROM depots_sujets d LEFT JOIN users u ON u.id = d.user_id
        ORDER BY CASE d.statut WHEN 'en_attente' THEN 0 WHEN 'lu' THEN 1 WHEN 'analyse' THEN 2
                               WHEN 'teste' THEN 3 WHEN 'publie' THEN 4 ELSE 5 END, d.created_at DESC`);
    res.json(rows);
  } catch (e) { erreurServeur(req, res, e); }
});

app.get("/admin/depots/:id", auth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT d.*, u.pseudo, u.email FROM depots_sujets d LEFT JOIN users u ON u.id = d.user_id WHERE d.id = $1`,
      [Number(req.params.id)]);
    if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
    res.json(depotVisible(rows[0]));
  } catch (e) { erreurServeur(req, res, e); }
});

/* Le PDF lui-même (lecture dans la page d'administration). */
app.get("/admin/depots/:id/pdf", auth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT pdf, nom_fichier FROM depots_sujets WHERE id = $1", [Number(req.params.id)]);
    if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline; filename=\"" + rows[0].nom_fichier + "\"");
    res.send(rows[0].pdf);
  } catch (e) { erreurServeur(req, res, e); }
});

/* Une page du dépôt en image (phase d'analyse : contrôle visuel des figures). */
app.get("/admin/depots/:id/page/:n", auth, requireAdmin, async (req, res) => {
  try {
    const rel = await assurerFichierDepot(req.params.id);
    if (!rel) return res.status(404).json({ error: "Dépôt introuvable." });
    const img = await renderPageImage(rel, Number(req.params.n), 1.4);
    if (!img) return res.status(404).json({ error: "Page indisponible (moteur de rendu absent ou numéro hors limites)." });
    res.json({ image: img, page: Number(req.params.n) });
  } catch (e) { erreurServeur(req, res, e); }
});

/* Modifier les informations, l'état ou les questions. */
app.patch("/admin/depots/:id", auth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const champs = [], vals = [];
    const pose = (col, v) => { vals.push(v); champs.push(col + " = $" + vals.length); };
    if ("title" in b)    pose("title", (b.title || "").trim() || null);
    if ("exam" in b)     pose("exam", b.exam || null);
    if ("classe" in b)   pose("classe", b.classe || null);
    if ("year" in b)     pose("year", b.year ? Number(b.year) : null);
    if ("duration" in b) pose("duration", b.duration ? Number(b.duration) : null);
    if ("statut" in b) {
      if (!["en_attente", "lu", "analyse", "teste"].includes(b.statut))
        return res.status(400).json({ error: "État inconnu." });
      pose("statut", b.statut);
    }
    if (Array.isArray(b.questions) || Array.isArray(b.anomalies_ia)) {
      const { rows } = await pool.query('SELECT "analyse" FROM depots_sujets WHERE id = $1', [id]);
      if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
      const an = rows[0].analyse || {};
      if (Array.isArray(b.questions)) an.questions = b.questions;
      /* L'admin peut écarter une remarque de l'IA qu'il a traitée. */
      if (Array.isArray(b.anomalies_ia)) an.anomalies_ia = b.anomalies_ia;
      an.questions = an.questions || [];
      an.anomalies = anomaliesDuSujet(an.questions, an.pages_total || 0, an.anomalies_ia || []);
      an.modifie = new Date().toISOString();
      pose('"analyse"', JSON.stringify(an));
    }
    if (!champs.length) return res.status(400).json({ error: "Rien à modifier." });
    pose("updated_at", new Date());
    vals.push(id);
    const { rows } = await pool.query(
      "UPDATE depots_sujets SET " + champs.join(", ") + " WHERE id = $" + vals.length + " RETURNING *", vals);
    if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
    res.json(depotVisible(rows[0]));
  } catch (e) { erreurServeur(req, res, e); }
});

app.post("/admin/depots/:id/refuser", auth, requireAdmin, async (req, res) => {
  try {
    const motif = String((req.body && req.body.motif) || "").trim().slice(0, 500) || null;
    const { rows } = await pool.query(
      "UPDATE depots_sujets SET statut = 'refuse', motif_refus = $2, updated_at = NOW() WHERE id = $1 RETURNING id",
      [Number(req.params.id), motif]);
    if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
    try { fs.unlinkSync(path.join(DOSSIER_DEPOTS, Number(req.params.id) + ".pdf")); } catch (_) {}
    res.json({ ok: true });
  } catch (e) { erreurServeur(req, res, e); }
});

app.delete("/admin/depots/:id", auth, requireAdmin, async (req, res) => {
  try {
    await pool.query("DELETE FROM depots_sujets WHERE id = $1 AND statut <> 'publie'", [Number(req.params.id)]);
    try { fs.unlinkSync(path.join(DOSSIER_DEPOTS, Number(req.params.id) + ".pdf")); } catch (_) {}
    res.json({ ok: true });
  } catch (e) { erreurServeur(req, res, e); }
});

/* ── PHASE 2 : DÉCOUPAGE ET ANALYSE PAR L'IA ── */

/* Ce que l'IA doit savoir des widgets pour en proposer de valides. */
const SCHEMAS_WIDGETS = `
WIDGETS DISPONIBLES (champ "interactif" d'une sous-question ; n'en propose QUE si l'élève doit vraiment manipuler ou compléter quelque chose) :
1. tableau — compléter un tableau (proportionnalité, valeurs…). Cases vides = null.
   {"widget":"tableau","titre":"…","lignes":[{"entete":"x","cellules":[1,2,null]},{"entete":"f(x)","cellules":[3,null,7]}],
    "choix":{"question":"…","options":["Oui","Non"]} (facultatif),
    "reponse":{"cellules":{"0,2":3,"1,1":5},"choix":"Oui"}}   clé "ligne,colonne" à partir de 0, seulement les cases vides.
2. axe — placer des points sur une droite graduée.
   {"widget":"axe","min":-5,"max":5,"pas":1,"etiquettes":1,"fixes":[{"nom":"O","x":0}],"placer":["A","B"],
    "reponse":{"points":[{"nom":"A","x":-3},{"nom":"B","x":2}]}}
3. quadrillage — colorier des cases ou tracer des segments sur une grille (symétries, translations, constructions).
   {"widget":"quadrillage","COLS":12,"ROWS":10,"geste":"segments"|"cases",
    "fixe":{"cases":[[x,y]],"segments":[[[x1,y1],[x2,y2]]]},"reperes":[{"type":"v","x":6}],
    "reponse":{"cases":[[x,y]],"segments":[[[x1,y1],[x2,y2]]]}}   repères : v (axe vertical x), h (axe horizontal y), c (centre x,y), t (vecteur de/vers), r (centre x,y).
4. diagramme — construire un diagramme.
   {"widget":"diagramme","impose":"batons"|"courbe"|"circulaire","categories":["A","B"],"max":10,"pas":1,"secteurs":12,
    "xLabel":"…","yLabel":"…","reponse":{"type":"batons","valeurs":[3,5]}}
5. figure — QCM sur une figure dessinée (points, segments, codages).
   {"widget":"figure","figure":{"largeur":420,"hauteur":260,"elements":[{"t":"point","x":40,"y":200,"nom":"A","pos":"bas"},{"t":"segment","a":[40,200],"b":[300,200]}]},
    "question":"…","options":["…","…"],"reponse":{"choix":"…"}}
6. solide — affiche un solide ou une figure plane (aucune réponse) : {"widget":"solide","type":"cube"|"pave"|"cylindre"|"cone"|"boule"|"pyramide_carree"|"prisme_triangulaire"|…}
Les réponses (champ "reponse") doivent être EXACTES : calcule-les.`;

function textePagesPourAnalyse(pagesFournies, buffer) {
  return (Array.isArray(pagesFournies) && pagesFournies.length) ? Promise.resolve(pagesFournies) : texteParPage(buffer);
}

async function appelMistralJson(contenu, maxTokens) {
  const key = process.env.MISTRAL_KEY;
  if (!key) throw new Error("Clé MISTRAL_KEY manquante.");
  const r = await fetch(MISTRAL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({
      model: MODELE_ANALYSE_SUJET,
      messages: [{ role: "user", content: contenu }],
      response_format: { type: "json_object" },
      temperature: 0.1, max_tokens: maxTokens || 2500,
    }),
  });
  if (!r.ok) throw new Error("IA indisponible (HTTP " + r.status + ")");
  const d = await r.json();
  const parsed = parseJsonTolerant((d.choices && d.choices[0] && d.choices[0].message.content) || "");
  if (!parsed) throw new Error("Réponse de l'IA illisible.");
  return parsed;
}

/* Pages sans texte (sujet photographié ou envoyé en images) : l'IA lit
   l'image de chaque page et en recopie le texte, mise en forme comprise,
   pour que le découpage en exercices et en questions puisse se faire. */
function pagesSansTexte(pages) {
  return !pages.length || pages.join("").replace(/\s+/g, "").length < 30 * pages.length;
}
async function transcrirePages(rel, nbPages) {
  const sortie = [];
  for (let n = 1; n <= nbPages; n++) {
    const img = await renderPageImage(rel, n, 2);
    if (!img) throw new Error("impossible de dessiner la page " + n + " (moteur de rendu PDF indisponible)");
    const r = await appelMistralJson([
      { type: "text", text:
        "Voici la page " + n + " d'un sujet de mathématiques (collège), photographiée ou scannée. " +
        "Recopie FIDÈLEMENT tout son texte, dans l'ordre de lecture, sans rien résoudre ni ajouter. " +
        "Une ligne par ligne du sujet. Garde les titres « Exercice 1 », « Exercice 2 »… (avec le barème « (5 points) » s'il est écrit), " +
        "et les numéros de questions en début de ligne (« 1. », « 2. », « a. », « b. »). " +
        "Écris les fractions a/b, les puissances x^2, les racines sqrt(…). Les figures ne se recopient pas : " +
        "écris seulement [figure] à leur place. Les tableaux : une ligne par rangée, cellules séparées par « | ». " +
        "Réponds UNIQUEMENT en JSON : {\"texte\":\"…\"}" },
      { type: "image_url", image_url: img },
    ], 3000);
    sortie.push(String(r.texte || "").trim());
  }
  return sortie;
}

function sousQuestionsDe(texte) {
  if (!MB_SQ_SERVEUR) return null;
  try { return MB_SQ_SERVEUR.parse(texte); } catch (_) { return null; }
}

/* Une analyse IA pour UN exercice : images de ses pages + son texte. */
async function analyserExercice(rel, q, numero) {
  const dec = sousQuestionsDe(q.enonce_correction || "");
  const labels = dec ? dec.items.map(x => x.label) : [];
  const images = [];
  for (const n of (q.pages || []).slice(0, 2)) {
    const img = await renderPageImage(rel, Number(n));
    if (img) images.push(img);
  }
  const consigne =
`Tu prépares un exercice de sujet de mathématiques (collège) pour une plateforme d'entraînement.
EXERCICE ${numero} — texte extrait du PDF (peut contenir des défauts d'extraction) :
"""
${String(q.enonce_correction || "").slice(0, 6000)}
"""
Sous-questions détectées automatiquement : ${labels.length ? labels.map(l => "« " + l + " »").join(", ") : "aucune"}.
${images.length ? "Les images jointes sont les pages du sujet où se trouve cet exercice : c'est la référence." : "Aucune image de page n'est disponible : appuie-toi sur le texte."}
${SCHEMAS_WIDGETS}

Réponds UNIQUEMENT en JSON :
{
 "figure_desc": "description PRÉCISE de la ou des figures de CET exercice (points, longueurs, angles, codages, axes, valeurs) ou \\"\\" s'il n'y en a pas",
 "widgets": [ { "question": "label EXACT d'une sous-question ci-dessus, ou \\"\\" si l'exercice n'en a pas", "interactif": { … } } ],
 "anomalies": [ { "gravite": "erreur"|"attention", "question": "label ou \\"\\"", "message": "court, précis, en français" } ]
}
Signale comme anomalies : texte tronqué ou mal extrait (mots collés, symboles perdus, fractions ou puissances illisibles), sous-question manquante ou mal découpée, donnée nécessaire absente du texte mais présente seulement sur la figure, renvoi à une annexe, incohérence de l'énoncé, barème absent.`;
  const contenu = [{ type: "text", text: consigne }].concat(images.map(u => ({ type: "image_url", image_url: u })));
  const r = await appelMistralJson(contenu, 3000);
  return {
    figure_desc: typeof r.figure_desc === "string" ? r.figure_desc.trim() : "",
    widgets: Array.isArray(r.widgets) ? r.widgets.filter(w => w && w.interactif && w.interactif.widget) : [],
    anomalies: Array.isArray(r.anomalies) ? r.anomalies.filter(a => a && a.message).map(a => ({
      gravite: a.gravite === "erreur" ? "erreur" : "attention", question: a.question || "",
      message: String(a.message).slice(0, 400), source: "ia" })) : [],
    images: images.length,
  };
}

const WIDGETS_CONNUS = ["tableau", "axe", "quadrillage", "diagramme", "figure", "solide"];

/* Contrôles sans IA : ce qui se vérifie à coup sûr. */
function anomaliesDuSujet(questions, pagesTotal, anomaliesIa) {
  const out = [];
  const add = (gravite, exercice, message, question) => out.push({ gravite, exercice, question: question || "", message, source: "controle" });
  if (!questions.length) add("erreur", null, "Aucun exercice détecté : le PDF n'a pas de texte, ou pas de titres « Exercice 1 », « Exercice 2 »…");
  const couvertes = new Set(questions.flatMap(q => q.pages || []));
  for (let p = 1; p <= pagesTotal; p++)
    if (!couvertes.has(p)) add("attention", null, "La page " + p + " n'est rattachée à aucun exercice (annexe, page de garde ou exercice non détecté ?).");
  let total = 0, sansBareme = 0;
  questions.forEach((q, i) => {
    const t = String(q.enonce_correction || "");
    const titre = (q.enonce || "").split(" — ")[0] || ("Exercice " + (i + 1));
    if (t.replace(/\s+/g, " ").trim().length < 40) add("erreur", i, titre + " : le texte est vide ou presque — extraction ratée ?");
    const m = t.match(/\((\s*\d+(?:[.,]\d+)?)\s*points?\s*\)/i);
    if (m) total += parseFloat(m[1].replace(",", ".")); else sansBareme++;
    const dec = sousQuestionsDe(t);
    if (dec) dec.items.forEach(it => {
      if (/null|undefined/i.test(it.label)) add("erreur", i, titre + " : sous-question mal découpée « " + it.label + " » (une lettre isolée du texte a été prise pour un numéro).", it.label);
      else if (!String(it.texte || "").trim()) add("erreur", i, titre + " : la sous-question « " + it.label + " » est vide.", it.label);
    });
    if (/\b(figure|ci-contre|ci-dessous|sch[ée]ma|graphique|annexe|dessin)\b/i.test(t) && !q.figure_desc)
      add("attention", i, titre + " : le texte parle d'une figure, mais aucune description n'est enregistrée.");
    (q.widgets || []).forEach(w => {
      const p = w.interactif || {};
      if (!WIDGETS_CONNUS.includes(p.widget)) add("erreur", i, titre + " : widget inconnu « " + p.widget + " ».", w.question);
      else if (p.widget !== "solide" && !p.reponse) add("erreur", i, titre + " : le widget « " + p.widget + " » n'a pas de réponse attendue.", w.question);
      if (dec && w.question && !dec.items.some(it => normLabel(it.label) === normLabel(w.question)))
        add("attention", i, titre + " : le widget vise la sous-question « " + w.question + " », introuvable dans le découpage.", w.question);
    });
  });
  if (questions.length && sansBareme) add("attention", null, sansBareme + " exercice(s) sans barème lisible « (n points) » : la note sera estimée.");
  return out.concat((anomaliesIa || []).map(a => Object.assign({ source: "ia" }, a)));
}
function normLabel(l) { return String(l || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); }

app.post("/admin/depots/:id/analyser", auth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { rows } = await pool.query("SELECT * FROM depots_sujets WHERE id = $1", [id]);
    if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
    const d = rows[0];
    const rel = await assurerFichierDepot(id);
    const seul = Number.isInteger(req.body && req.body.exercice) ? req.body.exercice : null;

    let questions, pagesTotal, transcrit = !!(d.analyse && d.analyse.transcrit);
    if (seul !== null && d.analyse && Array.isArray(d.analyse.questions) && d.analyse.questions[seul]) {
      /* Réanalyse d'un seul exercice : on garde le reste tel que l'admin l'a laissé. */
      questions = d.analyse.questions;
      if (req.body.question) questions[seul] = Object.assign({}, questions[seul], req.body.question);
      pagesTotal = d.analyse.pages_total || 0;
    } else {
      let pages = await textePagesPourAnalyse(req.body && req.body.pages_texte, d.pdf);
      if (pagesSansTexte(pages)) {
        /* Sujet sans couche texte : transcription des pages par l'IA. */
        const nb = pages.length || d.depuis_images || 1;
        pages = await transcrirePages(rel, nb);
        transcrit = true;
      }
      pagesTotal = pages.length;
      questions = decouper(pages).map((b, i) => ({
        enonce: (b.titre || ("Exercice " + (i + 1))) + " — reporte-toi au sujet PDF ci-dessus.",
        enonce_correction: b.enonce, pages: b.pages, pages_total: pages.length,
        figure_desc: "", widgets: [],
      }));
    }

    const anomaliesIa = seul !== null ? ((d.analyse && d.analyse.anomalies_ia) || []).filter(a => a.exercice !== seul) : [];
    let iaOk = 0, iaKo = 0, derniereErreur = null;
    for (let i = 0; i < questions.length; i++) {
      if (seul !== null && i !== seul) continue;
      try {
        const r = await analyserExercice(rel, questions[i], i + 1);
        questions[i].figure_desc = r.figure_desc;
        questions[i].widgets = r.widgets;
        r.anomalies.forEach(a => anomaliesIa.push(Object.assign({ exercice: i }, a)));
        iaOk++;
      } catch (e) {
        iaKo++; derniereErreur = e.message;
        anomaliesIa.push({ exercice: i, gravite: "attention", message: "Analyse IA impossible pour cet exercice : " + e.message, source: "ia" });
      }
    }
    if (transcrit && seul === null)
      anomaliesIa.unshift({ exercice: null, gravite: "attention", source: "ia",
        message: "Le sujet n'avait pas de texte (images ou scan) : son texte a été recopié par l'IA à partir des images. Relis chaque exercice." });
    const analyse = {
      questions, pages_total: pagesTotal, anomalies_ia: anomaliesIa, transcrit,
      anomalies: anomaliesDuSujet(questions, pagesTotal, anomaliesIa),
      ia: { reussies: iaOk, echouees: iaKo, erreur: derniereErreur, modele: MODELE_ANALYSE_SUJET },
      date: new Date().toISOString(),
    };
    const upd = await pool.query(
      `UPDATE depots_sujets SET "analyse" = $2, statut = CASE WHEN statut IN ('en_attente','lu') THEN 'analyse' ELSE statut END, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id, JSON.stringify(analyse)]);
    res.json(depotVisible(upd.rows[0]));
  } catch (e) { console.error("[dépôts] analyse :", e.message); erreurServeur(req, res, e); }
});

/* ── PHASE 3 : le sujet tel que la page Examen le recevra ── */
app.get("/admin/depots/:id/annale", auth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM depots_sujets WHERE id = $1", [Number(req.params.id)]);
    if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
    const d = rows[0];
    if (!d.analyse || !Array.isArray(d.analyse.questions) || !d.analyse.questions.length)
      return res.status(400).json({ error: "Lance d'abord le découpage et l'analyse." });
    const rel = await assurerFichierDepot(d.id);
    res.json({
      id: "depot-" + d.id, depot_id: d.id, test: true,
      title: d.title || d.nom_fichier.replace(/\.pdf$/i, "").replace(/_/g, " "),
      exam: d.exam || "Brevet", year: d.year, classe: d.classe || "3ème", level: "college",
      duration: d.duration, content: "", pdf_serveur: rel, questions: d.analyse.questions,
    });
  } catch (e) { erreurServeur(req, res, e); }
});

/* ── PUBLICATION ── */
app.post("/admin/depots/:id/publier", auth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { rows } = await pool.query("SELECT * FROM depots_sujets WHERE id = $1", [id]);
    if (!rows.length) return res.status(404).json({ error: "Dépôt introuvable." });
    const d = rows[0];
    if (d.statut === "publie") return res.status(409).json({ error: "Ce sujet est déjà publié." });
    if (!d.analyse || !Array.isArray(d.analyse.questions) || !d.analyse.questions.length)
      return res.status(400).json({ error: "Le sujet n'a pas encore été découpé." });
    const base = d.nom_fichier.replace(/\.pdf$/i, "").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) || "sujet";
    const fichier = base + "-" + d.id + ".pdf";
    const rel = "annales-pdf/" + fichier;
    const cible = _cheminSujet(rel);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, d.pdf);
    const questions = d.analyse.questions;
    const titre = d.title || base.replace(/_/g, " ");
    const ins = await pool.query(
      `INSERT INTO annales (title, exam, year, level, classe, subject, duration, content, image_url, questions, matiere)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [titre, d.exam || "Brevet", d.year, "college", d.classe || "3ème",
       d.matiere === "physique-chimie" ? "Physique-Chimie" : "Mathématiques", d.duration,
       questions.map(q => q.enonce_correction || q.enonce).join("\n\n") || "(sujet déposé en PDF)",
       rel, JSON.stringify(questions), d.matiere || "mathematiques"]);
    await pool.query(
      "UPDATE depots_sujets SET statut = 'publie', fichier_public = $2, annale_id = $3, updated_at = NOW() WHERE id = $1",
      [id, rel, ins.rows[0].id]);
    try { fs.unlinkSync(path.join(DOSSIER_DEPOTS, id + ".pdf")); } catch (_) {}
    res.json({ ok: true, annale_id: ins.rows[0].id, image_url: rel });
  } catch (e) { console.error("[dépôts] publication :", e.message); erreurServeur(req, res, e); }
});

/* ═══════════════════════════════════════════════════════════════════════════
   ÉPREUVES EN COURS : la mémoire des sujets commencés et pas terminés.
   Une ligne par (élève, sujet) : la question où il s'est arrêté, ses réponses
   déjà corrigées, le temps écoulé au chronomètre. Elle est mise à jour à
   chaque réponse et à chaque changement de question ; « terminee » quand
   l'élève arrive au bilan. En base, donc retrouvée sur n'importe quel appareil.
   ═══════════════════════════════════════════════════════════════════════════ */
async function initExamens() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS examen_sessions (
      id             SERIAL PRIMARY KEY,
      user_id        INTEGER NOT NULL,
      annale_id      INTEGER NOT NULL,
      matiere        TEXT DEFAULT 'mathematiques',
      etat           TEXT NOT NULL DEFAULT 'en_cours',   -- en_cours | terminee
      question_index INTEGER NOT NULL DEFAULT 0,
      nb_questions   INTEGER,
      reponses       JSONB NOT NULL DEFAULT '[]'::jsonb,
      temps_sec      INTEGER NOT NULL DEFAULT 0,
      created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, annale_id)
    )`);
  /* note du dernier passage terminé (bilan) : historique des sujets */
  await pool.query(`ALTER TABLE examen_sessions ADD COLUMN IF NOT EXISTS note REAL`);
  await pool.query(`ALTER TABLE examen_sessions ADD COLUMN IF NOT EXISTS points REAL`);
  await pool.query(`ALTER TABLE examen_sessions ADD COLUMN IF NOT EXISTS total REAL`);
}

/* Historique des sujets commencés (en cours et terminés), toutes matières,
   éventuellement limité à un examen (?exam=Brevet). */
app.get("/examens/historique", auth, async (req, res) => {
  try {
    const params = [req.user.id];
    let filtre = "";
    if (req.query.exam) { params.push(String(req.query.exam)); filtre = ` AND a.exam ILIKE $2`; }
    const { rows } = await pool.query(
      `SELECT s.annale_id, s.etat, s.question_index, s.nb_questions, s.reponses, s.temps_sec, s.note, s.points, s.total,
              s.created_at, s.updated_at, a.title, a.exam, a.year, a.classe, a.duration,
              COALESCE(a.matiere, 'mathematiques') AS matiere
         FROM examen_sessions s JOIN annales a ON a.id = s.annale_id
        WHERE s.user_id = $1${filtre}
        ORDER BY s.updated_at DESC LIMIT 200`, params);
    res.json(rows);
  } catch (e) { erreurServeur(req, res, e); }
});

app.get("/examens/en-cours", auth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.annale_id, s.question_index, s.nb_questions, s.reponses, s.temps_sec, s.created_at, s.updated_at,
              a.title, a.exam, a.year, a.classe, a.duration
         FROM examen_sessions s JOIN annales a ON a.id = s.annale_id
        WHERE s.user_id = $1 AND s.etat = 'en_cours' AND COALESCE(a.matiere, 'mathematiques') = $2
        ORDER BY s.updated_at DESC`,
      [req.user.id, req.query.matiere || "mathematiques"]);
    res.json(rows);
  } catch (e) { erreurServeur(req, res, e); }
});

/* Enregistre (ou crée) l'épreuve en cours de l'élève sur ce sujet. */
app.put("/examens/:annaleId", auth, async (req, res) => {
  try {
    const annaleId = Number(req.params.annaleId);
    if (!Number.isInteger(annaleId) || annaleId < 1) return res.status(400).json({ error: "Sujet invalide." });
    const b = req.body || {};
    const reponses = Array.isArray(b.reponses) ? b.reponses.slice(0, 300) : [];
    const json = JSON.stringify(reponses);
    if (json.length > 2000000) return res.status(413).json({ error: "Épreuve trop volumineuse." });
    await pool.query(
      `INSERT INTO examen_sessions (user_id, annale_id, matiere, question_index, nb_questions, reponses, temps_sec)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id, annale_id) DO UPDATE SET
         etat = 'en_cours', matiere = EXCLUDED.matiere, question_index = EXCLUDED.question_index,
         nb_questions = EXCLUDED.nb_questions, reponses = EXCLUDED.reponses, temps_sec = EXCLUDED.temps_sec,
         created_at = CASE WHEN examen_sessions.etat = 'terminee' THEN NOW() ELSE examen_sessions.created_at END,
         updated_at = NOW()`,
      [req.user.id, annaleId, b.matiere || "mathematiques", Math.max(0, Number(b.question_index) || 0),
       Number(b.nb_questions) || null, json, Math.max(0, Math.round(Number(b.temps_sec) || 0))]);
    res.json({ ok: true });
  } catch (e) { erreurServeur(req, res, e); }
});

app.post("/examens/:annaleId/terminer", auth, async (req, res) => {
  try {
    const b = req.body || {};
    const nombre = v => (v === null || v === undefined || v === "" || !isFinite(Number(v))) ? null : Number(v);
    await pool.query(
      `UPDATE examen_sessions SET etat = 'terminee', updated_at = NOW(),
         note = COALESCE($3, note), points = COALESCE($4, points), total = COALESCE($5, total),
         temps_sec = COALESCE($6, temps_sec)
       WHERE user_id = $1 AND annale_id = $2`,
      [req.user.id, Number(req.params.annaleId), nombre(b.note), nombre(b.points), nombre(b.total),
       nombre(b.temps_sec) === null ? null : Math.round(nombre(b.temps_sec))]);
    res.json({ ok: true });
  } catch (e) { erreurServeur(req, res, e); }
});

app.delete("/examens/:annaleId", auth, async (req, res) => {
  try {
    await pool.query("DELETE FROM examen_sessions WHERE user_id = $1 AND annale_id = $2",
      [req.user.id, Number(req.params.annaleId)]);
    res.json({ ok: true });
  } catch (e) { erreurServeur(req, res, e); }
});

/* ── Vérification qu'un énoncé est bien un PROBLÈME ─────────────────────── */
/* ── Problème déposé en PDF ───────────────────────────────────────────────
   Le PDF est conservé (figures, annexes, documents-réponses). Son texte est
   extrait puis remis en forme par l'IA : le découpage d'un PDF casse souvent
   la continuité de l'énoncé (colonnes, encarts, sauts de page), donc on lui
   demande de rétablir la cohérence et d'ajouter les précisions nécessaires,
   en signalant explicitement les renvois aux figures restées dans le PDF. */
app.post("/problemes/depuis-pdf", auth, requireAdmin, async (req, res) => {
  try {
    const { nom, pdf_base64 } = req.body || {};
    if (!pdf_base64) return res.status(400).json({ error: "Aucun PDF reçu." });
    const key = process.env.MISTRAL_KEY;
    if (!key) return res.status(500).json({ error: "Clé MISTRAL_KEY manquante." });

    const propre = String(nom || "probleme.pdf")
      .replace(/[^A-Za-z0-9._-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
    const fichier = (/\.pdf$/i.test(propre) ? propre : propre + ".pdf")
      .replace(/\.pdf$/i, "") + "-" + Date.now().toString(36) + ".pdf";

    const buffer = Buffer.from(String(pdf_base64).replace(/^data:.*?base64,/, ""), "base64");
    if (buffer.slice(0, 4).toString() !== "%PDF") return res.status(400).json({ error: "Le fichier n'est pas un PDF." });

    const dossier = path.join(__dirname, "public", "annales-pdf");
    fs.mkdirSync(dossier, { recursive: true });
    fs.writeFileSync(path.join(dossier, fichier), buffer);

    const pages = (Array.isArray(req.body.pages_texte) && req.body.pages_texte.length)
      ? req.body.pages_texte : await texteParPage(buffer);
    const texteBrut = pages.map((t, i) => `--- page ${i + 1} ---\n${t}`).join("\n\n").slice(0, 14000);

    // Images des premières pages : l'IA voit ainsi les figures réellement dessinées.
    const images = [];
    for (let n = 1; n <= Math.min(pages.length, 3); n++) {
      const img = await renderPageImage("annales-pdf/" + fichier, n);
      if (img) images.push(img);
    }

    const consigne = `Voici un problème de mathématiques extrait d'un PDF. Le texte ci-dessous provient d'une extraction automatique : la mise en page (colonnes, encarts, figures, sauts de page) a pu mélanger ou tronquer des phrases.

TEXTE EXTRAIT :
${texteBrut}

Ta tâche : reconstituer un énoncé PROPRE et COHÉRENT, destiné à être affiché tel quel à un élève de collège.

Règles impératives :
- N'invente aucune donnée numérique. Si une valeur est illisible ou manquante, écris « (voir le document joint) ».
- Rétablis l'ordre logique des phrases mélangées par les colonnes, et supprime les fragments parasites (en-têtes, numéros de page, étiquettes de figure isolées).
- Conserve la numérotation des questions telle qu'elle est dans le sujet.
- Chaque fois que l'énoncé renvoie à une figure, un schéma, un tableau ou une annexe qui ne peut pas être retranscrit en texte, insère une phrase explicite du type « Voir la figure du document joint. » afin que l'élève sache où regarder.
- Ajoute, si nécessaire, une courte phrase de liaison pour rendre l'énoncé compréhensible sans le PDF sous les yeux, sans jamais changer les données.

Réponds UNIQUEMENT en JSON :
{
  "titre": "un titre court et parlant",
  "enonce": "l'énoncé complet remis en forme, avec des retours à la ligne",
  "figures": "description précise des figures et annexes présentes dans le PDF (formes, points nommés, longueurs et angles portés sur le dessin, codages), ou chaîne vide",
  "est_probleme": true | false,
  "justification": "2 phrases : est-ce un vrai problème (plusieurs étapes, choix de méthode) ou un simple exercice d'application ?",
  "classe": "6ème | 5ème | 4ème | 3ème",
  "difficulte": "Facile | Moyen | Difficile",
  "notions": ["notion 1", "notion 2"]
}`;

    const contenu = images.length
      ? [{ type: "text", text: consigne }].concat(images.map(u => ({ type: "image_url", image_url: u })))
      : consigne;

    const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [{ role: "user", content: contenu }],
        response_format: { type: "json_object" },
        temperature: 0.1, max_tokens: 2500,
      }),
    });
    if (!r.ok) throw new Error(await r.text());
    const d = await r.json();
    const parsed = parseJsonTolerant((d.choices && d.choices[0] && d.choices[0].message.content) || "");
    if (!parsed || !parsed.enonce) throw new Error("Le modèle n'a pas renvoyé d'énoncé exploitable.");

    res.json(Object.assign({ image_url: "annales-pdf/" + fichier, pages_total: pages.length }, parsed));
  } catch (e) {
    console.error("Erreur problème depuis PDF:", e.message);
    erreurServeur(req, res, e);
  }
});

app.post("/problemes/verifier", auth, async (req, res) => {
  const { titre, enonce } = req.body || {};
  if (!enonce || String(enonce).trim().length < 40)
    return res.status(400).json({ error: "L'énoncé est trop court pour être analysé." });
  const key = process.env.MISTRAL_KEY;
  if (!key) return res.status(500).json({ error: "Clé MISTRAL_KEY manquante." });

  const prompt = `Tu es professeur de mathématiques. On te soumet un énoncé destiné à être classé comme « problème ».

Un PROBLÈME comporte plusieurs étapes liées, demande de choisir soi-même une méthode, mobilise plusieurs notions ou exige d'interpréter une situation concrète pour décider quoi calculer.
Un simple EXERCICE D'APPLICATION consiste à appliquer directement une formule ou une technique qu'on vient d'apprendre, en une ou deux étapes évidentes.

TITRE : ${titre || "(sans titre)"}
ÉNONCÉ :
${enonce}

Réponds UNIQUEMENT en JSON :
{
  "est_probleme": true | false,
  "justification": "2 phrases expliquant ton classement, adressées à l'enseignant.",
  "notions": ["notion 1", "notion 2"],
  "classe": "6ème | 5ème | 4ème | 3ème",
  "difficulte": "Facile | Moyen | Difficile",
  "conseil": "Si ce n'est pas un problème, comment l'enrichir pour en faire un. Sinon, chaîne vide."
}`;
  try {
    const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: "mistral-small-latest",
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        temperature: 0.1, max_tokens: 700,
      }),
    });
    if (!r.ok) throw new Error(await r.text());
    const d = await r.json();
    const parsed = parseJsonTolerant((d.choices && d.choices[0] && d.choices[0].message.content) || "");
    if (!parsed) throw new Error("Réponse illisible du modèle.");
    res.json(parsed);
  } catch (e) {
    console.error("Erreur vérification problème:", e.message);
    erreurServeur(req, res, e);
  }
});

/* ── PAGE D'ANNALE EN IMAGE, POUR LE CLIENT ──
   Les exercices de CONSTRUCTION (« compléter la figure de l'annexe »,
   « tracer », « construire ») demandent que l'élève dessine SUR le document
   du sujet. Le client a donc besoin de la page en image ; jusqu'ici, seul le
   serveur y avait accès pour la correction.

   La réponse est mise en cache par renderPageImage : demander deux fois la
   même page ne coûte qu'un rendu. */
app.get("/annales/:id/page/:n", auth, async (req, res) => {
  try {
    const id = Number(req.params.id), n = Number(req.params.n);
    if (!Number.isInteger(id) || !Number.isInteger(n) || n < 1)
      return res.status(400).json({ error: "Paramètres invalides." });

    const { rows } = await pool.query("SELECT image_url FROM annales WHERE id = $1", [id]);
    if (!rows.length) return res.status(404).json({ error: "Sujet introuvable." });
    const url = rows[0].image_url;
    if (!url) return res.status(404).json({ error: "Ce sujet n'a pas de PDF rattaché." });

    /* Échelle modérée : l'élève dessine par-dessus, une image trop lourde
       ralentirait le navigateur sans rien apporter. */
    const img = await renderPageImage(url, n, 1.5);
    if (!img) return res.status(404).json({
      error: "Page indisponible (PDF absent du serveur, ou numéro hors limites)." });
    res.json({ image: img, page: n });
  } catch (err) { console.error(err); erreurServeur(req, res, err); }
});

app.delete("/annales/:id", auth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "Identifiant invalide." });
    /* On répond franchement quand rien n'a été supprimé : un « ok » silencieux
       sur zéro ligne laisse croire à une suppression qui n'a pas eu lieu. */
    const r = await pool.query("DELETE FROM annales WHERE id = $1 RETURNING image_url, title, classe, exam", [id]);
    if (!r.rowCount) return res.status(404).json({ error: "Aucun sujet ne porte l'identifiant " + id + "." });
    /* sujet fourni avec le site : on retient qu'il a été retiré, pour ne pas le recréer au démarrage */
    const sup = r.rows[0] || {};
    const url = sup.image_url || (sup.exam === "Contrôle" ? cleControle(sup.classe, sup.title) : null);
    if (url) await pool.query(
      "CREATE TABLE IF NOT EXISTS annales_retirees (image_url TEXT PRIMARY KEY)").catch(() => {});
    if (url) await pool.query("INSERT INTO annales_retirees (image_url) VALUES ($1) ON CONFLICT DO NOTHING", [url]).catch(() => {});
    console.log("[annales] sujet " + id + " supprimé par " + (req.user && req.user.email || "?"));
    res.json({ ok: true, supprimes: r.rowCount });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── SIGNALEMENTS : dépôt par l'élève ── */
app.post("/signalements", auth, async (req, res) => {
  try {
    const { annale_id, annale_titre, question, type, message,
            exercise_id, exercise_titre, chapitre, famille } = req.body || {};
    const texte = String(message || "").trim();
    if (texte.length < 5)
      return res.status(400).json({ error: "Décris le problème en quelques mots." });
    if (texte.length > 2000)
      return res.status(400).json({ error: "Message trop long (2000 caractères au plus)." });
    const types = ["enonce", "correction", "figure", "note", "solution", "plateau", "autre"];
    /* La source se déduit de ce qui est fourni : un exercice d'entraînement
       ou une question d'annale. Le titre est conservé dans le même champ, ce
       qui évite de dupliquer l'affichage côté administration. */
    const estExercice = !!Number(exercise_id);
    await pool.query(
      `INSERT INTO signalements (annale_id, annale_titre, question, type, message,
                                 user_id, pseudo, exercise_id, source, chapitre, famille)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [estExercice ? null : (Number(annale_id) || null),
       String(estExercice ? (exercise_titre || "") : (annale_titre || "")).slice(0, 200) || null,
       String(question || "").slice(0, 120) || null,
       types.includes(type) ? type : "autre", texte,
       req.user && req.user.id, (req.user && req.user.pseudo) || null,
       estExercice ? Number(exercise_id) : null,
       estExercice ? "exercice" : "annale",
       String(chapitre || "").slice(0, 120) || null,
       String(famille || "").slice(0, 120) || null]);
    res.json({ ok: true });
  } catch (err) { console.error(err); erreurServeur(req, res, err); }
});

/* ── SIGNALEMENTS : consultation par l'administrateur ── */
app.get("/admin/signalements", auth, requireAdmin, async (req, res) => {
  try {
    const statut = req.query.statut;
    const source = req.query.source;               // annale | exercice
    const conds = [], params = [];
    if (statut === "nouveau" || statut === "traite") { params.push(statut); conds.push("statut = $" + params.length); }
    if (source === "annale" || source === "exercice") { params.push(source); conds.push("COALESCE(source,'annale') = $" + params.length); }
    const { rows } = await pool.query(
      `SELECT * FROM signalements ${conds.length ? "WHERE " + conds.join(" AND ") : ""}
        ORDER BY created_at DESC LIMIT 1000`, params);

    /* Regroupé par sujet : c'est ainsi qu'on repère un sujet qui pose
       vraiment problème, plutôt qu'un signalement isolé. */
    const parSujet = new Map();
    rows.forEach(r => {
      /* On regroupe par SUJET pour les annales, par FAMILLE pour les
         exercices : c'est l'unité qui a du sens de chaque côté. */
      const estEx = (r.source || "annale") === "exercice";
      const k = estEx ? "f:" + (r.famille || r.chapitre || "?") : "a:" + (r.annale_id || 0);
      if (!parSujet.has(k)) parSujet.set(k, {
        source: estEx ? "exercice" : "annale",
        annale_id: r.annale_id, exercise_id: r.exercise_id,
        titre: estEx ? (r.famille || r.chapitre || "(sans famille)")
                     : (r.annale_titre || "(sujet supprimé)"),
        chapitre: r.chapitre || null,
        total: 0, nouveaux: 0, types: {} });
      const e = parSujet.get(k);
      e.total++;
      if (r.statut === "nouveau") e.nouveaux++;
      e.types[r.type] = (e.types[r.type] || 0) + 1;
    });

    res.json({
      total: rows.length,
      nouveaux: rows.filter(r => r.statut === "nouveau").length,
      non_lus: rows.filter(r => !r.lu_at).length,
      par_source: {
        annale: rows.filter(r => (r.source || "annale") === "annale").length,
        exercice: rows.filter(r => r.source === "exercice").length },
      par_sujet: [...parSujet.values()].sort((a, b) => b.total - a.total),
      signalements: rows
    });
  } catch (err) { console.error(err); erreurServeur(req, res, err); }
});

/* ── SIGNALEMENTS : la messagerie de l'administrateur ──
   Trois informations indépendantes par signalement :
   - lu_at  : l'administrateur l'a ouvert (rempli à l'ouverture, effaçable) ;
   - statut : nouveau | traite (le problème a été corrigé ou écarté) ;
   - note   : un mot pour soi (« corrigé dans la question 2 », « méprise »).
   Seuls les champs envoyés sont modifiés. Traiter un signalement le marque lu. */
app.patch("/admin/signalements/:id", auth, requireAdmin, async (req, res) => {
  try {
    const b = req.body || {}, sets = [], params = [];
    if (b.statut !== undefined) {
      params.push(b.statut === "nouveau" ? "nouveau" : "traite");
      sets.push("statut = $" + params.length);
      sets.push("traite_at = " + (b.statut === "nouveau" ? "NULL" : "CURRENT_TIMESTAMP"));
      if (b.statut !== "nouveau" && b.lu === undefined) sets.push("lu_at = COALESCE(lu_at, CURRENT_TIMESTAMP)");
    }
    if (b.lu !== undefined) sets.push(b.lu ? "lu_at = COALESCE(lu_at, CURRENT_TIMESTAMP)" : "lu_at = NULL");
    if (b.note !== undefined) {
      params.push(String(b.note || "").trim().slice(0, 2000) || null);
      sets.push("note = $" + params.length);
    }
    if (!sets.length) return res.status(400).json({ error: "Rien à modifier." });
    params.push(Number(req.params.id));
    const r = await pool.query(`UPDATE signalements SET ${sets.join(", ")} WHERE id = $${params.length}
                                RETURNING id, statut, lu_at, traite_at, note`, params);
    if (!r.rowCount) return res.status(404).json({ error: "Signalement introuvable." });
    res.json({ ok: true, ...r.rows[0] });
  } catch (err) { erreurServeur(req, res, err); }
});

/* Tout marquer comme lu (optionnellement une seule source). */
app.post("/admin/signalements/tout-lu", auth, requireAdmin, async (req, res) => {
  try {
    const source = req.body && req.body.source;
    const r = (source === "annale" || source === "exercice")
      ? await pool.query("UPDATE signalements SET lu_at = CURRENT_TIMESTAMP WHERE lu_at IS NULL AND COALESCE(source,'annale') = $1", [source])
      : await pool.query("UPDATE signalements SET lu_at = CURRENT_TIMESTAMP WHERE lu_at IS NULL");
    res.json({ ok: true, marques: r.rowCount });
  } catch (err) { erreurServeur(req, res, err); }
});

/* Compteur pour la pastille de la page d'administration. */
app.get("/admin/signalements/compte", auth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT
        COUNT(*) FILTER (WHERE lu_at IS NULL)::int AS non_lus,
        COUNT(*) FILTER (WHERE statut = 'nouveau')::int AS a_traiter,
        COUNT(*)::int AS total FROM signalements`);
    res.json(rows[0]);
  } catch (err) { erreurServeur(req, res, err); }
});

app.delete("/admin/signalements/:id", auth, requireAdmin, async (req, res) => {
  try {
    const r = await pool.query("DELETE FROM signalements WHERE id = $1", [Number(req.params.id)]);
    if (!r.rowCount) return res.status(404).json({ error: "Signalement introuvable." });
    res.json({ ok: true });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── CONFIG CLIENT (clé Mistral pour la séance) — réservé aux connectés ── */
/* La route /config renvoyait la clé MISTRAL_KEY à tout compte connecté : supprimée.
   La clé ne quitte plus jamais le serveur. */

/* ── CRÉATION / MIGRATION TABLE ── */
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS exercises (
      id         SERIAL PRIMARY KEY,
      title      TEXT    NOT NULL,
      content    TEXT    NOT NULL,
      level      TEXT    NOT NULL,
      subject    TEXT,
      difficulty TEXT,
      solution   TEXT,
      classe     TEXT,
      chapitre   TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS classe   TEXT`);
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS chapitre TEXT`);

  /* ── Ouverture du site à plusieurs matières ──
     `subject` désignait déjà les domaines internes (Arithmétique, Géométrie…) :
     la matière scolaire a donc sa propre colonne. Tout le contenu existant est
     rattaché aux mathématiques, ce qui laisse le site identique à l'existant.
     (La migration des annales suit la création de leur table, plus bas.) */
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS matiere TEXT`);
  await pool.query(`UPDATE exercises SET matiere = 'mathematiques' WHERE matiere IS NULL`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_exercises_matiere ON exercises (matiere)`);
  /* Fusion du chapitre « Développement et factorisation » dans « Calcul littéral » :
     on rebascule les exercices déjà en base sur le chapitre unique. */
  await pool.query(
    `UPDATE exercises SET chapitre = 'Calcul littéral'
      WHERE chapitre IN ('Développement et factorisation', 'Developpement et factorisation')`);
  /* Problèmes déposés en PDF : le texte va dans `content` (affiché à l'élève),
     tandis que le PDF d'origine reste consultable pour ses figures et annexes,
     et sert de source principale au correcteur. */
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS image_url   TEXT`);
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS figure_desc TEXT`);
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS pages       TEXT`);
  /* `famille` : type d'exercice, sur lequel les chapitres sont regroupés.
     Rempli à l'ajout ; pour les exercices déjà en base, il est déduit du titre. */
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS famille     TEXT`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_exercises_famille ON exercises (famille)`);
  const { rows: aRemplir } = await pool.query(
    `SELECT count(*)::int AS n FROM exercises WHERE famille IS NULL OR btrim(famille) = ''`);
  if (aRemplir[0].n > 0) {
    await pool.query(`
      UPDATE exercises
         SET famille = btrim(regexp_replace(title, '\\s*(n[°o]\\s*)?[0-9]+\\s*$', '', 'i'))
       WHERE (famille IS NULL OR btrim(famille) = '') AND title IS NOT NULL`);
    console.log(`Familles d'exercices renseignées : ${aRemplir[0].n} ligne(s).`);
  }
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'exercice'`);
  /* Exercices interactifs : { widget, params…, reponse } décrivant le plateau
     et la réponse attendue. La route /exercises fait un SELECT *, la colonne
     est donc servie sans autre modification. */
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS interactif JSONB`);
  /* ── KHÔLLES ──
     Un type d'exercice à part : un seul problème long, que l'élève travaille
     avec le khôlleur (chat) avant de rédiger. Le champ `kholle` contient le
     dossier confidentiel de l'examinateur (réponse finale, étapes clés,
     indices, pièges) : il ne sort JAMAIS vers le navigateur, pas plus que
     `solution`. Les routes /kholles s'en chargent ; /exercises exclut le type. */
  await pool.query(`ALTER TABLE exercises ADD COLUMN IF NOT EXISTS kholle JSONB`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_exercises_type ON exercises (type)`);
  /* Une session par (élève, khôlle) : l'historique du chat, l'état
     (reflexion → valide → redige), la rédaction et sa correction. Recommencer
     une khôlle efface la session ; l'historique des tentatives reste dans
     `progression`, comme pour les autres exercices. */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS kholle_sessions (
      id             SERIAL PRIMARY KEY,
      user_id        INTEGER NOT NULL,
      exercise_id    INTEGER NOT NULL,
      etat           TEXT NOT NULL DEFAULT 'reflexion',   -- reflexion | valide | redige
      messages       JSONB NOT NULL DEFAULT '[]'::jsonb,  -- [{ role, texte, t }]
      proximite      INTEGER NOT NULL DEFAULT 0,
      indices_donnes INTEGER NOT NULL DEFAULT 0,
      reponse        TEXT,
      correction     JSONB,
      note           NUMERIC,
      created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, exercise_id)
    )
  `);
  /* ── LECTURE DES COURS ──
     Une ligne par (élève, livre) : dernière page vue, nombre de pages, lu
     jusqu'au bout ou non. Le livre est identifié par l'id que cours.html
     donne à chaque leçon (l_<chapitre>_<n>). */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS lecture_cours (
      user_id    INTEGER NOT NULL,
      matiere    TEXT NOT NULL DEFAULT 'mathematiques',
      lecon      TEXT NOT NULL,
      page       INTEGER NOT NULL DEFAULT 1,
      total      INTEGER NOT NULL DEFAULT 1,
      terminee   BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, lecon)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            SERIAL PRIMARY KEY,
      email         TEXT UNIQUE,
      pseudo        TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'eleve',
      classe        TEXT,
      created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  /* Inscription sans adresse e-mail : la colonne devient facultative (les
     adresses déjà enregistrées sont conservées) et le pseudo doit être unique,
     sans tenir compte des majuscules. Si d'anciens comptes partagent un pseudo,
     l'index ne peut pas se créer : on le signale, et l'inscription vérifie
     quand même l'unicité côté code. */
  await pool.query("ALTER TABLE users ALTER COLUMN email DROP NOT NULL");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_depuis TIMESTAMPTZ");
  try {
    await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS users_pseudo_unique ON users (lower(pseudo))");
  } catch (e) {
    console.warn("[auth] pseudos en double parmi les anciens comptes : index d'unicité non créé (" + e.message + ")");
  }
  /* Boutons de la page « Matières » mis « à venir » par l'administrateur.
     On ne garde que les exceptions : un bouton absent de cette table est accessible.
     La clé est l'adresse du bouton (ex. « medecine.html?matiere=anatomie »). */
  /* Cours et QCM (hors matières scolaires) rendus visibles aux élèves par l'administrateur.
     Un bouton absent de cette table a sa partie cours cachée ; ses annales restent visibles. */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS matieres_cours_visibles (
      cle         TEXT PRIMARY KEY,
      modifie_par TEXT,
      modifie_le  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scolaire_masques (
      cle         TEXT PRIMARY KEY,
      modifie_par TEXT,
      modifie_le  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS matieres_a_venir (
      cle         TEXT PRIMARY KEY,
      modifie_par TEXT,
      modifie_le  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS annales (
      id          SERIAL PRIMARY KEY,
      title       TEXT NOT NULL,
      exam        TEXT,                       -- Brevet, Contrôle, DS, Bac blanc…
      year        INTEGER,
      level       TEXT,
      classe      TEXT,
      subject     TEXT,
      duration    INTEGER,                    -- durée en minutes
      content     TEXT NOT NULL,              -- énoncé complet du sujet
      image_url   TEXT,                       -- image du sujet (facultatif)
      solution    TEXT,                       -- corrigé global (facultatif)
      questions   JSONB DEFAULT '[]'::jsonb,  -- [{ enonce, solution }]
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  /* Matière des annales : même logique que pour les exercices, une fois la
     table créée. L'existant bascule en mathématiques. */
  await pool.query(`ALTER TABLE annales ADD COLUMN IF NOT EXISTS matiere TEXT`);
  await pool.query(`UPDATE annales SET matiere = 'mathematiques' WHERE matiere IS NULL`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_annales_matiere ON annales (matiere)`);
  await importerAnnalesFournies();
  await retirerControlesRediges();
  await retirerAnnalesIllisibles();
  /* ── SIGNALEMENTS ──
     Ce que l'élève remonte après une épreuve : un énoncé illisible, une
     correction qui lui paraît fausse, une figure absente. C'est la seule
     source d'information sur ce qui cloche réellement dans les sujets —
     un diagnostic automatique ne voit pas qu'une question est incompréhensible. */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS signalements (
      id          SERIAL PRIMARY KEY,
      annale_id   INTEGER,                    -- le sujet concerné
      annale_titre TEXT,                      -- conservé même si le sujet est supprimé
      question    TEXT,                       -- libellé de la question, ou null pour le sujet entier
      type        TEXT,                       -- enonce | correction | figure | autre
      message     TEXT NOT NULL,
      user_id     INTEGER,
      pseudo      TEXT,
      statut      TEXT DEFAULT 'nouveau',     -- nouveau | traite
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  /* Les signalements viennent de DEUX endroits : les annales (examen) et les
     exercices d'entraînement. On ajoute donc de quoi désigner un exercice,
     et un champ « source » pour les distinguer d'un coup d'œil. */
  await pool.query(`ALTER TABLE signalements ADD COLUMN IF NOT EXISTS exercise_id INTEGER`);
  await pool.query(`ALTER TABLE signalements ADD COLUMN IF NOT EXISTS source TEXT`);
  await pool.query(`ALTER TABLE signalements ADD COLUMN IF NOT EXISTS chapitre TEXT`);
  /* ── TIRELIRE ─────────────────────────────────────────────────────────
     Un grand livre plutôt qu'un solde : chaque mouvement est conservé, et le
     solde s'en déduit par somme. On peut ainsi montrer à l'élève d'où vient
     sa consommation, ce qu'un simple compteur rendrait impossible — et une
     erreur se corrige par un mouvement inverse, jamais par une réécriture.
     Les montants sont en CRÉDITS entiers, pas en euros : la conversion reste
     une décision commerciale, extérieure à la base. */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS credits (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL,
      delta      INTEGER NOT NULL,          -- positif : recharge ; négatif : consommation
      motif      TEXT    NOT NULL,          -- 'recharge', 'correction', 'annale', 'offert'…
      detail     TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_credits_user ON credits (user_id, created_at DESC)`);

  /* ── PROGRESSION ──────────────────────────────────────────────────────
     Une ligne par tentative : on garde l'historique complet plutôt qu'un
     simple drapeau « réussi », parce que le tableau de bord doit pouvoir
     afficher un taux de réussite par famille, ce qu'un drapeau écraserait.
     La contrainte d'unicité porte donc sur (élève, exercice, date) et non
     sur (élève, exercice). */
  await pool.query(`
    CREATE TABLE IF NOT EXISTS progression (
      id          SERIAL PRIMARY KEY,
      user_id     INTEGER NOT NULL,
      exercise_id INTEGER NOT NULL,
      matiere     TEXT,
      chapitre    TEXT,
      famille     TEXT,
      type        TEXT,
      difficulty  TEXT,
      reussi      BOOLEAN NOT NULL,
      note        NUMERIC,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_prog_user    ON progression (user_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_prog_ex      ON progression (user_id, exercise_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_prog_famille ON progression (user_id, chapitre, famille)`);

  await pool.query(`ALTER TABLE signalements ADD COLUMN IF NOT EXISTS famille TEXT`);
  /* Messagerie : lu / traité / note. Au premier passage, les signalements déjà
     traités sont considérés comme lus ; les autres arrivent « non lus ». */
  const dejaLu = await pool.query(`SELECT 1 FROM information_schema.columns
      WHERE table_name = 'signalements' AND column_name = 'lu_at'`);
  await pool.query(`ALTER TABLE signalements ADD COLUMN IF NOT EXISTS lu_at TIMESTAMP`);
  await pool.query(`ALTER TABLE signalements ADD COLUMN IF NOT EXISTS traite_at TIMESTAMP`);
  await pool.query(`ALTER TABLE signalements ADD COLUMN IF NOT EXISTS note TEXT`);
  if (!dejaLu.rowCount)
    await pool.query(`UPDATE signalements SET lu_at = created_at, traite_at = created_at WHERE statut = 'traite'`);
  await pool.query(`UPDATE signalements SET source = 'annale' WHERE source IS NULL`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_signalements_statut ON signalements (statut)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_signalements_exercice ON signalements (exercise_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_signalements_annale ON signalements (annale_id)`);

  console.log("Base de données prête.");
  await seedAdmin();
  await seedDB();
}

/* ── BOOTSTRAP DU COMPTE ADMINISTRATEUR ──
   L'ancienne version ne créait le compte QUE si aucun admin n'existait : une
   fois le premier créé, modifier ADMIN_PASSWORD n'avait plus aucun effet, et
   l'on restait bloqué sur le mot de passe du tout premier démarrage.
   Désormais, quand ADMIN_PASSWORD est défini, le compte correspondant est
   créé OU remis à jour à chaque démarrage : la variable fait foi. */
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || "admin@polymathes.fr").toLowerCase();
  const pwVar = process.env.ADMIN_PASSWORD;
  const pw    = pwVar;

  const { rows: existants } = await pool.query(
    "SELECT id, email FROM users WHERE role = 'admin' ORDER BY id");

  if (pwVar) {
    /* La variable est définie : elle commande. On crée le compte, ou l'on
       réaligne son mot de passe et son rôle. */
    await pool.query(
      `INSERT INTO users (email, pseudo, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash,
                                         role = 'admin'`,
      [email, "Administrateur", hashPassword(pw)]);
    console.log(`Compte admin aligné sur les variables d'environnement : ${email}`);
    if (existants.length && !existants.some(u => u.email === email))
      console.log("  ⚠ D'autres comptes admin existent : " +
        existants.map(u => u.email).join(", "));
    return;
  }

  /* Aucune variable : on ne crée le compte par défaut que s'il n'y a aucun
     administrateur, pour ne pas écraser un mot de passe choisi à la main. */
  if (existants.length) {
    console.log("Compte(s) admin existant(s) : " + existants.map(u => u.email).join(", "));
    console.log("  ⚠ ADMIN_PASSWORD n'est pas défini : impossible de réinitialiser " +
      "le mot de passe automatiquement. Définissez-le puis redémarrez.");
    return;
  }
  /* Aucun administrateur et aucun mot de passe fourni : on ne crée plus de compte
     avec un mot de passe connu de tous (« admin123 »). */
  console.log("⚠ Aucun compte administrateur : définissez ADMIN_PASSWORD (et ADMIN_EMAIL) " +
    "dans les variables d'environnement puis redémarrez.");
}

/* ── DIAGNOSTIC DU COMPTE ADMINISTRATEUR ──
   Route PUBLIQUE mais volontairement avare : elle ne révèle aucun mot de
   passe ni aucun jeton. Elle sert seulement à répondre à la question
   « pourquoi ne puis-je pas me connecter ? » — quelles adresses existent,
   et si les variables d'environnement sont bien lues. */
app.get("/admin/diagnostic-connexion", auth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT email, pseudo, role FROM users WHERE role = 'admin' ORDER BY id");
    const attendu = (process.env.ADMIN_EMAIL || "admin@polymathes.fr").toLowerCase();
    res.json({
      version_serveur: SERVEUR_VERSION,
      ADMIN_EMAIL_definie: !!process.env.ADMIN_EMAIL,
      ADMIN_PASSWORD_definie: !!process.env.ADMIN_PASSWORD,
      adresse_attendue: attendu,
      comptes_admin: rows.map(r => r.email),
      concordance: rows.some(r => r.email === attendu),
      conseil: !process.env.ADMIN_PASSWORD
        ? "ADMIN_PASSWORD n'est pas définie : définissez-la puis REDÉMARREZ le service. Le mot de passe sera alors réappliqué au démarrage."
        : (rows.some(r => r.email === attendu)
            ? "Tout est cohérent. Connectez-vous avec l'adresse ci-dessus et la valeur d'ADMIN_PASSWORD. Attention aux espaces en fin de variable."
            : "ADMIN_PASSWORD est définie mais aucun compte ne porte l'adresse attendue : redémarrez le service pour que le compte soit créé.")
    });
  } catch (e) { erreurServeur(req, res, e); }
});

/* ── SEED : banque de départ (insérée uniquement si la table est vide) ── */
const SEED = [
  ["Multiplier un décimal par 100","Calcule : 3,47 × 100.\nExplique comment se déplace la virgule.","college","Arithmétique","Facile","3,47 × 100 = 347. La virgule se déplace de 2 rangs vers la droite.","6ème","Entiers & décimaux"],
  ["Placer une fraction sur un partage","Un gâteau est coupé en 8 parts égales. Léa en mange 3.\nQuelle fraction du gâteau a-t-elle mangée ? Quelle fraction reste-t-il ?","college","Arithmétique","Facile","Léa a mangé 3/8 du gâteau. Il reste 8/8 − 3/8 = 5/8.","6ème","Fractions"],
  ["Simplifier une fraction","Simplifie la fraction 18/24 le plus possible.","college","Arithmétique","Moyen","18/24 = 3/4 (on divise le numérateur et le dénominateur par 6).","5ème","Fractions"],
  ["Addition de nombres relatifs","Calcule : (−7) + (+3) puis (−4) + (−5).","college","Arithmétique","Facile","(−7) + (+3) = −4 et (−4) + (−5) = −9.","5ème","Nombres relatifs"],
  ["Règle des signes","Calcule : (−3) × (−6) puis (−20) ÷ 4.","college","Arithmétique","Moyen","(−3) × (−6) = +18 (moins par moins donne plus) et (−20) ÷ 4 = −5.","4ème","Nombres relatifs"],
  ["Puissances de 10","Écris 10⁵ sous forme d'un nombre entier, puis écris 2³ × 2² sous la forme d'une seule puissance de 2.","college","Arithmétique","Facile","10⁵ = 100 000 et 2³ × 2² = 2⁵ = 32.","4ème","Puissances"],
  ["Tableau de proportionnalité","3 kg de pommes coûtent 7,50 €.\nCombien coûtent 5 kg de pommes ?","college","Arithmétique","Moyen","1 kg coûte 7,50 ÷ 3 = 2,50 €. Donc 5 kg coûtent 2,50 × 5 = 12,50 €.","4ème","Proportionnalité"],
  ["Calculer un pourcentage","Un jean coûte 60 €. Il est soldé à −30 %.\nCalcule le montant de la réduction, puis le nouveau prix.","college","Arithmétique","Facile","Réduction : 60 × 30/100 = 18 €. Nouveau prix : 60 − 18 = 42 €.","4ème","Pourcentages"],
  ["Vitesse moyenne","Un cycliste parcourt 45 km en 1 h 30 min.\nQuelle est sa vitesse moyenne en km/h ?","college","Arithmétique","Moyen","1 h 30 = 1,5 h. v = d ÷ t = 45 ÷ 1,5 = 30 km/h.","4ème","Vitesse, distance et temps"],
  ["Décomposition en facteurs premiers","Décompose 84 en produit de facteurs premiers, puis donne le PGCD de 84 et 60.","college","Arithmétique","Difficile","84 = 2² × 3 × 7. 60 = 2² × 3 × 5. PGCD(84, 60) = 2² × 3 = 12.","3ème","Arithmétique"],
  ["Priorités opératoires","Calcule en respectant les priorités : 7 + 3 × (8 − 5).","college","Algèbre","Facile","7 + 3 × (8 − 5) = 7 + 3 × 3 = 7 + 9 = 16.","5ème","Enchaînement d'opérations"],
  ["Réduire une expression","Réduis l'expression : A = 5x + 3 − 2x + 7.","college","Algèbre","Moyen","A = 5x − 2x + 3 + 7 = 3x + 10.","4ème","Calcul littéral"],
  ["Développer avec la distributivité","Développe et réduis : B = 4(2x − 3) + 5x.","college","Algèbre","Moyen","B = 8x − 12 + 5x = 13x − 12.","3ème","Calcul littéral"],
  ["Équation du premier degré","Résous l'équation : 3x + 5 = 20.","college","Algèbre","Moyen","3x = 20 − 5 = 15, donc x = 15 ÷ 3 = 5.","3ème","Équations du 1er degré"],
  ["Équation avec x des deux côtés","Résous l'équation : 7x − 4 = 3x + 12.","college","Algèbre","Difficile","7x − 3x = 12 + 4, soit 4x = 16, donc x = 4.","3ème","Équations du 1er degré"],
  ["Somme des angles d'un triangle","Dans un triangle ABC, l'angle A mesure 48° et l'angle B mesure 63°.\nCalcule la mesure de l'angle C.","college","Géométrie","Facile","C = 180 − (48 + 63) = 180 − 111 = 69°.","5ème","Géométrie du triangle"],
  ["Théorème de Pythagore","Un triangle ABC est rectangle en A, avec AB = 6 cm et AC = 8 cm.\nCalcule la longueur de l'hypoténuse BC.","college","Géométrie","Moyen","BC² = AB² + AC² = 36 + 64 = 100, donc BC = √100 = 10 cm.","4ème","Théorème de Pythagore"],
  ["Réciproque de Pythagore","Un triangle a des côtés de 5 cm, 12 cm et 13 cm.\nEst-il rectangle ? Justifie.","college","Géométrie","Difficile","13² = 169 et 5² + 12² = 169. Comme 13² = 5² + 12², le triangle est rectangle (réciproque de Pythagore).","4ème","Théorème de Pythagore"],
  ["Théorème de Thalès","Dans un triangle ABC, M est sur [AB], N est sur [AC] et (MN) // (BC).\nOn donne AM = 3 cm, AB = 9 cm et BC = 12 cm. Calcule MN.","college","Géométrie","Difficile","D'après Thalès : MN/BC = AM/AB = 3/9 = 1/3. Donc MN = 12 × 1/3 = 4 cm.","3ème","Théorème de Thalès"],
  ["Cosinus d'un angle","Dans un triangle rectangle, l'hypoténuse mesure 10 cm et le côté adjacent à l'angle x mesure 5 cm.\nCalcule cos(x), puis donne la mesure de l'angle x.","college","Géométrie","Difficile","cos(x) = 5/10 = 0,5, donc x = 60°.","3ème","Trigonométrie"],
  ["Image par une fonction","Soit f la fonction définie par f(x) = 3x − 2.\nCalcule l'image de 4 par f, puis l'antécédent de 10.","college","Analyse","Facile","f(4) = 3×4 − 2 = 10. Antécédent de 10 : 3x − 2 = 10 donne x = 4.","3ème","Notions de fonctions"],
  ["Fonction linéaire et proportionnalité","g est une fonction linéaire telle que g(2) = 7.\nDétermine le coefficient a, puis calcule g(6).","college","Analyse","Moyen","a = 7/2 = 3,5, donc g(x) = 3,5x et g(6) = 21.","3ème","Fonction linéaire"],
  ["Probabilité avec un dé","On lance un dé équilibré à 6 faces.\nQuelle est la probabilité d'obtenir un multiple de 3 ?","college","Probabilités","Facile","Les multiples de 3 sont 3 et 6 : P = 2/6 = 1/3.","3ème","Probabilités simples"],
  ["Moyenne et médiane","Voici les notes d'un élève : 8 ; 11 ; 12 ; 14 ; 15.\nCalcule la moyenne, puis donne la médiane de la série.","college","Statistiques","Moyen","Moyenne = 60/5 = 12. Médiane = 12 (3ᵉ valeur sur 5).","3ème","Indicateurs de position"],
  ["Périmètre et aire d'un rectangle","Un rectangle mesure 7 cm de longueur et 4 cm de largeur.\nCalcule son périmètre puis son aire.","primaire","Géométrie","Facile","Périmètre = 2 × (7 + 4) = 22 cm. Aire = 7 × 4 = 28 cm².","CM2","Périmètres et aires"],
  ["Fractions de quantité","Dans une classe de 28 élèves, 3/4 mangent à la cantine.\nCombien d'élèves mangent à la cantine ?","primaire","Arithmétique","Moyen","28 ÷ 4 = 7 et 7 × 3 = 21 élèves.","CM2","Fractions"],
  ["Développer une identité remarquable","Développe : (x + 5)² puis factorise : x² − 49.","lycee","Algèbre","Moyen","(x + 5)² = x² + 10x + 25 et x² − 49 = (x − 7)(x + 7).","2nde","Calcul littéral"],
  ["Résoudre une inéquation","Résous l'inéquation : −2x + 6 > 0.\nAttention au sens de l'inégalité !","college","Algèbre","Difficile","−2x > −6, on divise par −2 (négatif) donc on inverse : x < 3.","4ème","Inéquations"],
];

async function seedDB() {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM exercises");
  if (rows[0].n > 0) return;
  for (const [title, content, level, subject, difficulty, solution, classe, chapitre] of SEED) {
    await pool.query(
      `INSERT INTO exercises (title, content, level, subject, difficulty, solution, classe, chapitre)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [title, content, level, subject, difficulty, solution, classe, chapitre]
    );
  }
  console.log(`Base initialisée avec ${SEED.length} exercices.`);
}

initDB().then(initDepots).then(initExamens).catch(err => console.error("Erreur init DB :", err));
/* ── ANALYSE MISTRAL ── */
async function analyseWithMistral(title, content, existingExercises) {
  const MISTRAL_API_KEY = process.env.MISTRAL_KEY;
  if (!MISTRAL_API_KEY) throw new Error("Clé MISTRAL_API_KEY manquante.");

  // Résumés des exercices existants pour la détection de doublons
  const existingSummary = existingExercises.slice(0, 40).map(e =>
    `[ID:${e.id}] "${e.title}" — ${e.content.slice(0, 80)}`
  ).join("\n");

  let prompt = `Tu es un assistant pédagogique spécialisé en mathématiques françaises.

Voici un nouvel exercice soumis :
TITRE: ${title}
ÉNONCÉ: ${content}

Exercices déjà présents dans la base :
${existingSummary || "(base vide)"}

Réponds UNIQUEMENT en JSON valide, sans markdown, sans explication :
{
  "doublon": true/false,
  "doublon_id": null ou l'ID de l'exercice similaire,
  "doublon_raison": null ou explication courte de la similarité,
  "classe": "la classe française exacte (ex: 6ème, 5ème, 4ème, 3ème, 2nde, 1ère, Terminale, Licence 1, Licence 2, Licence 3, CM1, CM2, CE1, CE2)",
  "chapitre": "le chapitre mathématique précis (ex: Fractions, Équations du premier degré, Fonctions affines, Dérivation, Intégration, Probabilités, Trigonométrie, Vecteurs, Suites, Géométrie dans l'espace)",
  "type": "exercice ou probleme — choisis 'probleme' si l'énoncé est long, contextualisé (situation concrète) et comporte plusieurs questions/étapes de raisonnement ; sinon 'exercice'",
  "famille": "le TYPE d'exercice, c'est-à-dire la tâche demandée à l'élève, formulé en 2 à 5 mots commençant par un verbe à l'infinitif quand c'est possible (ex : 'Calculer une longueur avec Pythagore', 'Résoudre une équation du premier degré', 'Développer une expression', 'Lire un graphique', 'Construire une figure', 'Calculer une probabilité'). Ce libellé sert à regrouper les exercices qui se traitent de la MÊME MANIÈRE : deux énoncés relevant de la même technique doivent recevoir exactement la même famille. Reste général : ne mentionne ni les valeurs numériques, ni les noms de points, ni le contexte particulier de l'énoncé.",
  "suggestion_difficulte": "Facile / Moyen / Difficile"
}`;

  // On rappelle au modèle les familles déjà en base : réutiliser un libellé
  // existant vaut mieux qu'en inventer un quasi identique.
  try {
    const { rows: fam } = await pool.query(
      `SELECT famille, count(*)::int AS n FROM exercises
        WHERE famille IS NOT NULL AND btrim(famille) <> ''
        GROUP BY famille ORDER BY n DESC LIMIT 60`);
    if (fam.length) {
      prompt += `\n\nFAMILLES DÉJÀ UTILISÉES (reprends EXACTEMENT l'une d'elles si elle correspond, sinon crée-en une nouvelle) :\n`
        + fam.map(f => "- " + f.famille).join("\n");
    }
  } catch (_) { /* la suggestion reste possible sans cette liste */ }

  const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${MISTRAL_API_KEY}`
    },
    body: JSON.stringify({
      model: "mistral-small-latest",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1,
      max_tokens: 300
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error("Erreur Mistral : " + err);
  }

  const data = await res.json();
  const text = data.choices[0].message.content.trim();

  // Nettoyer les éventuels backticks markdown
  const clean = text.replace(/```json|```/g, "").trim();
  return JSON.parse(clean);
}

/* ── CORRIGER UNE RÉPONSE (séance) ── */
/* ── FILET DE COHÉRENCE DE LA CORRECTION ──
   Un petit modèle peut annoncer « incorrect » tout en décrivant la réponse de
   l'élève comme étant la bonne. On recalcule donc nous-mêmes les deux valeurs
   qu'il a extraites : si elles sont égales, le verdict négatif est impossible.

   Évaluation volontairement minimaliste et sûre : uniquement des nombres et
   les opérateurs + - * / ( ) ^ — toute autre écriture est rejetée. */
function valeurNumerique(expr) {
  if (typeof expr !== "string") return null;
  let e = expr.trim()
    .replace(/\s+/g, "")
    .replace(/^[a-zA-Z]+=/, "")        // « x=5,75 » → « 5,75 »
    .replace(/,/g, ".")                // virgule décimale française
    .replace(/\^/g, "**");
  if (!e || e.length > 60) return null;
  if (!/^[0-9.+\-*/()]+$/.test(e.replace(/\*\*/g, ""))) return null;
  if (!/[0-9]/.test(e)) return null;
  try {
    const v = Function('"use strict";return (' + e + ')')();
    return Number.isFinite(v) ? v : null;
  } catch { return null; }
}

function memeValeur(a, b) {
  const x = valeurNumerique(a), y = valeurNumerique(b);
  if (x === null || y === null) return false;
  return Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
}

/* Renvoie true si le verdict contredit la comparaison des valeurs. */
function verdictIncoherent(p) {
  if (!p || !p.verdict) return false;
  return p.verdict !== "correct" && memeValeur(p.valeur_eleve, p.valeur_attendue);
}

/* ── DIAGNOSTIC DES FIGURES (admin) ───────────────────────────────────────
   Vérifie, sujet par sujet, si le correcteur peut réellement VOIR les pages
   du PDF. S'exécute dans le conteneur : c'est le seul endroit où l'état du
   disque et des modules natifs est observable. Lecture seule.

   IMPORTANT : par défaut, AUCUNE page n'est rasterisée. Rendre une page de
   chaque sujet d'un coup remplit la mémoire (chaque image pèse plusieurs Mo)
   et fait tomber le conteneur — d'où le test de rendu isolé, un sujet à la
   fois, via ?rendu=<id>. */
/* ── RÉPARATION DES NUMÉROS DE PAGE ──
   Une centaine de sujets ont été importés par une version antérieure qui ne
   stockait pas la page de chaque question. Or la correction se fait
   désormais sur l'image de la page : sans numéro, l'exercice n'est plus
   corrigé du tout.

   Cette route relit les PDF — qui sont sur le serveur, pas sur le poste de
   l'administrateur — et retrouve la page de chaque question en trois passes,
   de la plus sûre à la plus tolérante :
     1. le TITRE de la question, tel qu'il apparaît en tête de page ;
     2. une empreinte de son énoncé : ses mots rares ;
     3. à défaut, la page de la question précédente.
   Une question dont la page reste indéterminée est laissée en l'état : mieux
   vaut ne pas corriger que pointer la mauvaise page.

   Le traitement se fait par LOTS (?lot=25 par défaut) pour ne pas saturer la
   mémoire : on relance jusqu'à ce que « restants » tombe à zéro. */
const _BANALS_PAGE = new Set(["pour","dans","avec","cette","donc","alors","plus","moins",
  "entre","chaque","tous","toutes","leur","elle","nous","vous","est","sont","une","des",
  "les","que","qui","par","sur","aux","son","ses","exercice","points","point","suivant",
  "suivante","calculer","determiner","justifier","reponse"]);

const _normPage = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/\s+/g, " ").trim();
const _compactPage = t => _normPage(t).replace(/[^a-z0-9]/g, "");

function _empreinte(texte, n) {
  const mots = _normPage(texte).replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter(m => m.length >= 5 && !_BANALS_PAGE.has(m));
  return [...new Set(mots)].slice(0, n || 14);
}

function _trouverPage(q, pagesTxt, precedente) {
  const pagesNorm = pagesTxt.map(_normPage);
  const pagesComp = pagesTxt.map(_compactPage);

  const titre = String(q.enonce || "").split(" — ")[0].trim();
  if (titre) {
    const t = _compactPage(titre);
    if (t.length >= 6) {
      const i = pagesComp.findIndex(p => p.includes(t));
      if (i >= 0) return { page: i + 1, methode: "titre" };
    }
  }
  const mots = _empreinte(q.enonce_correction || q.enonce || "", 14);
  if (mots.length >= 3) {
    let best = -1, score = 0;
    pagesNorm.forEach((p, i) => {
      const s2 = mots.filter(m => p.includes(m)).length / mots.length;
      if (s2 > score) { score = s2; best = i; }
    });
    if (best >= 0 && score >= 0.45) return { page: best + 1, methode: "empreinte" };
  }
  if (precedente) return { page: precedente, methode: "suite de la précédente" };
  return null;
}

app.post("/admin/reparer-pages", auth, requireAdmin, async (req, res) => {
  try {
    const seul = req.query.id ? Number(req.query.id) : null;
    const lot  = Math.max(1, Math.min(60, Number(req.query.lot) || 25));
    const appliquer = req.query.execute === "1";

    const { rows } = await pool.query(
      `SELECT id, title, image_url, questions FROM annales
        WHERE image_url IS NOT NULL AND btrim(image_url) <> ''
        ${seul ? "AND id = $1" : ""} ORDER BY id`, seul ? [seul] : []);

    /* On ne retient que les sujets dont au moins une question manque de page. */
    const aTraiter = [];
    for (const a of rows) {
      let qs = a.questions;
      if (typeof qs === "string") { try { qs = JSON.parse(qs); } catch { qs = null; } }
      if (!Array.isArray(qs) || !qs.length) continue;
      if (qs.some(q => !Array.isArray(q.pages) || !q.pages.length)) aTraiter.push({ a, qs });
    }
    const paquet = aTraiter.slice(0, lot);

    const detail = [];
    let repares = 0, echecs = 0, questionsTrouvees = 0;
    const methodes = {};

    for (const { a, qs } of paquet) {
      const chemin = _cheminSujet(a.image_url);
      if (!chemin || !fs.existsSync(chemin)) {
        echecs++;
        detail.push({ id: a.id, titre: a.title, resultat: "PDF absent du disque du serveur" });
        continue;
      }
      let pagesTxt;
      try { pagesTxt = await texteParPage(fs.readFileSync(chemin)); }
      catch (e) {
        echecs++;
        detail.push({ id: a.id, titre: a.title, resultat: "lecture impossible : " + e.message });
        continue;
      }

      let trouvees = 0, prec = null, sansPage = 0;
      qs.forEach(q => {
        if (Array.isArray(q.pages) && q.pages.length) { prec = q.pages[0]; return; }
        sansPage++;
        const r = _trouverPage(q, pagesTxt, prec);
        if (r) {
          q.pages = [r.page];
          q.pages_total = pagesTxt.length;
          prec = r.page;
          trouvees++;
          methodes[r.methode] = (methodes[r.methode] || 0) + 1;
        }
      });
      questionsTrouvees += trouvees;
      if (trouvees) repares++;
      detail.push({ id: a.id, titre: a.title, sans_page: sansPage, retrouvees: trouvees,
        resultat: trouvees === sansPage ? "complet"
                : trouvees ? "partiel" : "aucune page trouvée" });

      if (appliquer && trouvees)
        await pool.query("UPDATE annales SET questions = $1 WHERE id = $2",
          [JSON.stringify(qs), a.id]);
    }

    res.json({
      mode: appliquer ? "appliqué" : "simulation",
      sujets_a_reparer: aTraiter.length,
      traites: paquet.length,
      restants: Math.max(0, aTraiter.length - paquet.length),
      sujets_repares: repares,
      questions_retrouvees: questionsTrouvees,
      echecs,
      methodes,
      detail,
      memoire_mo: Math.round(process.memoryUsage().rss / 1048576)
    });
  } catch (e) { console.error(e); erreurServeur(req, res, e); }
});

/* ── QUELLES QUESTIONS DEMANDENT UN TRACÉ ? ──
   Avant d'outiller la construction, il faut savoir combien de questions sont
   concernées et de quelle nature elles sont. Cette route parcourt les
   annales et les classe. */
app.get("/admin/diagnostic-constructions", auth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, title, classe, image_url, questions FROM annales ORDER BY id");
    let questionsTotal = 0;
    const totaux = { geometrie: 0, repere: 0, diagramme: 0 };
    let avecAnnexe = 0, sujetsConcernes = 0;
    const sujets = [];

    rows.forEach(a => {
      let qs = a.questions;
      if (typeof qs === "string") { try { qs = JSON.parse(qs); } catch { qs = null; } }
      if (!Array.isArray(qs) || !qs.length) return;
      questionsTotal += qs.length;
      const r = analyserSujet(qs);
      if (!r.total) return;
      sujetsConcernes++;
      totaux.geometrie += r.parType.geometrie;
      totaux.repere    += r.parType.repere;
      totaux.diagramme += r.parType.diagramme;
      avecAnnexe += r.avecAnnexe;
      sujets.push({ id: a.id, titre: a.title, classe: a.classe,
        pdf: !!a.image_url, total: r.total, ...r.parType,
        annexe: r.avecAnnexe,
        /* les questions sans page ne pourront pas afficher leur annexe */
        sans_page: r.detail.filter(d => !d.pages.length).length,
        exemples: r.detail.slice(0, 3).map(d => d.titre) });
    });

    sujets.sort((a, b) => b.total - a.total);
    res.json({
      version_serveur: SERVEUR_VERSION,
      questions_analysees: questionsTotal,
      sujets_concernes: sujetsConcernes,
      questions_a_tracer: totaux.geometrie + totaux.repere + totaux.diagramme,
      par_type: totaux,
      renvoyant_a_une_annexe: avecAnnexe,
      sujets: sujets.slice(0, 60),
      sujets_total: sujets.length
    });
  } catch (e) { console.error(e); erreurServeur(req, res, e); }
});

app.get("/admin/diagnostic-figures", auth, requireAdmin, async (req, res) => {
  try {
    const moteur    = await _loadRenderer();
    const renduPour = req.query.rendu ? Number(req.query.rendu) : null;

    const { rows } = await pool.query(
      "SELECT id, title, classe, image_url, questions FROM annales ORDER BY id");

    const sujets = [];
    for (const a of rows) {
      // Un sujet illisible ne doit jamais interrompre le diagnostic entier.
      try {
        let questions = [];
        try {
          questions = Array.isArray(a.questions) ? a.questions : JSON.parse(a.questions || "[]");
        } catch { questions = []; }

        const chemin      = _cheminSujet(a.image_url);
        const pdfPresent  = !!(chemin && fs.existsSync(chemin));
        const avecPages   = questions.filter(q => Array.isArray(q.pages) && q.pages.length).length;
        const avecFigDesc = questions.filter(q => q.figure_desc).length;

        let cause = null;
        if (!a.image_url)     cause = "aucun PDF rattaché (image_url vide)";
        else if (!chemin)     cause = "nom de PDF refusé par le garde-fou : " + a.image_url;
        else if (!pdfPresent) cause = "PDF absent du disque (fichier perdu au redéploiement ?)";
        else if (!moteur)     cause = "moteur de rendu indisponible (@napi-rs/canvas / pdfjs-dist)";
        else if (!avecPages)  cause = "aucune question ne porte de numéro de page";

        // Test de rendu réel : uniquement sur le sujet demandé.
        let rendu = null;
        if (!cause && renduPour === a.id) {
          const premiere = (questions.find(q => Array.isArray(q.pages) && q.pages.length) || {}).pages;
          const n = premiere ? Number(premiere[0]) : 1;
          try {
            const img = await renderPageImage(a.image_url, n);
            rendu = img ? { ok: true, page: n, ko: Math.round(img.length / 1024) }
                        : { ok: false, page: n };
            if (!img) cause = "le rendu de la page " + n + " a échoué";
          } catch (e) {
            rendu = { ok: false, page: n };
            cause = "erreur au rendu de la page " + n + " : " + e.message;
          }
        }

        sujets.push({
          id: a.id, titre: a.title, classe: a.classe, image_url: a.image_url,
          pdf_present: pdfPresent, questions: questions.length,
          questions_avec_pages: avecPages, questions_avec_figure_desc: avecFigDesc,
          rendu, ok: !cause, cause,
        });
      } catch (e) {
        sujets.push({ id: a.id, titre: a.title || "?", classe: a.classe, image_url: a.image_url,
                      pdf_present: false, questions: 0, questions_avec_pages: 0,
                      questions_avec_figure_desc: 0, rendu: null, ok: false,
                      cause: "sujet illisible : " + e.message });
      }
    }

    let pdfSurDisque = 0;
    try { pdfSurDisque = fs.readdirSync(path.join(__dirname, "public", "annales-pdf")).length; }
    catch { pdfSurDisque = 0; }

    res.json({
      moteur_rendu: !!moteur,
      dossier_pdf: path.join(__dirname, "public", "annales-pdf"),
      pdf_sur_disque: pdfSurDisque,
      memoire_mo: Math.round(process.memoryUsage().rss / 1048576),
      sujets_ok: sujets.filter(s => s.ok).length,
      sujets_total: sujets.length,
      sujets,
    });
  } catch (err) {
    console.error("Erreur diagnostic figures:", err.message);
    erreurServeur(req, res, err);
  }
});

/* Le corrigé de référence, mis en forme pour la consigne du correcteur. Les
   textes viennent du navigateur : on ne garde que des chaînes, raccourcies. */
function formatCorrige(k, grille, initiative) {
  if (!k || typeof k !== "object") return "";
  const txt = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const modele = txt(k.reponse, 2500);
  if (!modele) return "";
  const libelles = {};
  (grille ? grille.criteres : []).forEach(c => { libelles[c.id] = c.libelle; });
  const attendus = k.criteres && typeof k.criteres === "object"
    ? Object.keys(k.criteres).slice(0, 12)
        .filter(id => !grille || libelles[id])
        .map(id => `  · "${id}"${libelles[id] ? " (" + libelles[id] + ")" : ""} : ${txt(k.criteres[id], 900)}`)
        .filter(l => !/: $/.test(l))
    : [];
  const accepte = txt(k.accepte, 800), erreurs = txt(k.erreurs, 800);
  return `\n\nCORRIGÉ DE RÉFÉRENCE (rédigé et vérifié sur le sujet officiel : ses RÉSULTATS FONT FOI) :
Copie modèle : ${modele}${attendus.length ? "\nCe qu'attend chaque critère de la grille :\n" + attendus.join("\n") : ""}${accepte ? "\nFormes et méthodes acceptées : " + accepte : ""}${erreurs ? "\nErreurs fréquentes à repérer : " + erreurs : ""}
Utilise ce corrigé ainsi : compare la copie de l'élève au corrigé, critère par critère, au lieu de refaire le problème. Ne contredis jamais ses résultats : si ta propre lecture de l'image aboutit à autre chose, c'est ta lecture qui se trompe. Une autre méthode correcte est acceptée si elle aboutit au même résultat${initiative === "ouverte" ? " — et pour cette question ouverte, la copie modèle n'est qu'une réponse possible : tout raisonnement juste et appuyé sur les documents est valorisé, même s'il est formulé ou organisé autrement, et les attendus du critère servent à situer le niveau de la copie" : initiative ? " — et pour cette question d'initiative, toute démarche pertinente est valorisée même si elle diffère du corrigé" : ""}. Appuie ton explication et ton corrigé (« solution ») sur lui.`;
}

app.post("/exercises/correct", auth, async (req, res) => {
  const { exercise, answer } = req.body;

  /* Construction géométrique : pas encore faisable sur ordinateur. La page la
     fait passer ; si elle arrive tout de même, on ne corrige ni ne facture. */
  if (GRILLES.constructionBloquee(exercise)) {
    const schema = exercise.type === "pc_schema";
    if (exercise.type === "fr_dictee") return res.json({
      verdict: "partial", non_corrige: true, note: null, score: null,
      analyse: "La dictée est indisponible pour le moment : cette question n'est pas corrigée et ne compte pas dans ta note.",
      demarche: "", solution: "", raison_technique: "dictée indisponible",
    });
    return res.json({
      verdict: "partial", non_corrige: true, note: null, score: null,
      analyse: schema
        ? "Les schémas (circuit, force représentée par un segment fléché) ne peuvent pas encore se faire sur ordinateur : cette question n'est pas corrigée et ne compte pas dans ta note."
        : "Les constructions géométriques ne peuvent pas encore se faire sur ordinateur : cette question n'est pas corrigée et ne compte pas dans ta note.",
      demarche: "", solution: "", raison_technique: schema ? "schéma" : "construction géométrique",
    });
  }
  const key = process.env.MISTRAL_KEY;
  if (!key) return res.status(500).json({ error: "Clé MISTRAL_KEY manquante." });

  /* Le barème vient du sujet lui-même : « Exercice 3 (5 points) ». À défaut,
     on note sur 4, valeur courante d'une question de brevet — et on le dit,
     pour que le correcteur ne s'imagine pas une précision qu'il n'a pas. */
  const baremeSujet = Number(exercise.bareme) > 0 ? Number(exercise.bareme) : null;
  const bareme = baremeSujet || 4;
  /* Question de maths typée (réponse seule, calcul, justification,
     vérification, interprétation) : notée critère par critère. */
  const grille = GRILLES.grillePour(exercise);
  /* Réponse seule (automatisme, QCM, valeur à donner, cellule à compléter) :
     l'énoncé n'attend aucune justification. On ne note alors que la valeur,
     quelle que soit la façon dont l'élève la formule. */
  const idG = GRILLES.idGrille(exercise);
  const sansRedaction = !!(exercise && (exercise.automatisme || idG === "reponse" || idG === "completer" || idG === "pc_reponse" || idG === "svt_reponse" || idG === "techno_reponse" || idG === "hg_releve"));
  const baremeCtx = baremeSujet
    ? `\nBARÈME : cette question vaut ${baremeSujet} points, d'après le sujet officiel. Note sur ${baremeSujet}.`
    : `\nBARÈME : le sujet n'indique pas de barème pour cette question. Note sur 4.`;

  /* Corrigé de référence d'une annale (champ `k` du découpage) : copie modèle,
     attendus de chaque critère de la grille, formes acceptées, erreurs
     fréquentes. Rédigé et vérifié sur le sujet officiel, il fait foi pour les
     résultats ; le correcteur compare au lieu de résoudre. */
  /* Questions ouvertes (démarche libre) : le corrigé donne une démarche
     possible, pas la seule ; toute démarche pertinente est valorisée. */
  const QUESTIONS_OUVERTES = ["pc_ouverte", "pc_experience", "svt_synthese", "svt_argumentation", "svt_demarche", "techno_argumentation", "hg_synthese", "hg_developpement", "emc_redaction", "fr_interpretation", "fr_texte_image", "fr_redaction"];
  const corrigeCtx = formatCorrige(exercise.corrige, grille, exercise.initiative ? "initiative" : QUESTIONS_OUVERTES.includes(idG) ? "ouverte" : null);
  const solutionCtx = corrigeCtx ? corrigeCtx
    : !exercise.solution ? ""
    : exercise.solution_verifiee
      ? `\nRÉPONSE ATTENDUE (vérifiée sur le sujet officiel, elle FAIT FOI) : ${exercise.solution}\nNe la remets jamais en cause : si ton analyse de l'image aboutit à autre chose, c'est ton analyse qui se trompe. Compare la réponse de l'élève à celle-ci (formes équivalentes acceptées) et appuie ton explication sur elle.`
      : `\nSOLUTION OFFICIELLE : ${exercise.solution}`;

  /* ── Source principale : l'IMAGE de la page du sujet ──
     On rasterise la ou les pages où figure l'exercice (champ `pages`, posé par
     seed-pages.js). Si le rendu échoue, on retombe sur figure_desc. */
  /* Sujet déposé pas encore publié (phase de test de l'administrateur) :
     son PDF vit en base, on en garantit la copie sur disque avant le rendu.
     Réservé aux administrateurs. */
  if (exercise.annale_url && /^depots\//i.test(String(exercise.annale_url))) {
    const idDepot = (String(exercise.annale_url).match(/\d+/) || [])[0];
    if (req.user && req.user.role === "admin" && idDepot) await assurerFichierDepot(idDepot);
    else exercise.annale_url = null;
  }
  const images = [];
  let raisonSansFigure = null;
  /* Jusqu'à 3 pages : la ou les pages de la question, puis le début de son
     exercice (énoncé commun, figures). Le client les choisit d'après les
     zones du sujet. Jusqu'à 5 quand la question s'appuie sur des documents
     (ou une annexe) répartis sur plus de pages. */
  const pagesVoulues = Array.isArray(exercise.pages)
    ? [...new Set(exercise.pages.map(Number).filter(n => Number.isInteger(n) && n >= 1))].slice(0, 5) : [];
  const pagesRendues = [];

  if (!exercise.annale_url) {
    raisonSansFigure = "cet exercice n'est rattaché à aucun PDF (champ annale_url vide)";
  } else if (!pagesVoulues.length) {
    raisonSansFigure = "aucun numéro de page n'est enregistré pour cette question (champ pages vide)";
  } else if (!_cheminSujet(exercise.annale_url)) {
    raisonSansFigure = "chemin de PDF refusé : " + exercise.annale_url;
  } else if (!fs.existsSync(_cheminSujet(exercise.annale_url))) {
    raisonSansFigure = "le PDF est absent du disque (" + exercise.annale_url +
      ") — sur un hébergement éphémère, les fichiers déposés disparaissent à chaque redéploiement";
  } else if (!(await _loadRenderer())) {
    raisonSansFigure = "moteur de rendu PDF indisponible (@napi-rs/canvas ou pdfjs-dist manquant)";
  } else {
    for (const n of pagesVoulues) {
      const img = await renderPageImage(exercise.annale_url, Number(n));
      if (img) { images.push(img); pagesRendues.push(Number(n)); }
    }
    if (!images.length) raisonSansFigure = "le rendu des pages " + pagesVoulues.join(", ") + " a échoué";
  }
  // Garde-fou : au-delà de ~5 Mo cumulés, on renonce aux images plutôt que de
  // risquer un rejet de l'API ; la correction repart alors en mode texte.
  const LIMITE_IMAGES = 5 * 1024 * 1024;
  /* Trop lourd : on retire d'abord les pages de contexte, en gardant celle
     de la question, plutôt que de renoncer à tout. */
  const pagesDeLaQuestion = (Array.isArray(exercise.pages_question) ? exercise.pages_question : []).map(Number);
  for (let i = images.length - 1; i >= 0 && images.reduce((n, u) => n + u.length, 0) > LIMITE_IMAGES; i--) {
    if (images.length > 1 && !pagesDeLaQuestion.includes(pagesRendues[i])) {
      images.splice(i, 1); pagesRendues.splice(i, 1);
    }
  }
  const poids = images.reduce((n, u) => n + u.length, 0);
  if (poids > LIMITE_IMAGES) {
    console.warn("[pages] images trop lourdes (" + Math.round(poids / 1024) +
      " Ko) — l'annale ne sera pas corrigée plutôt que corrigée à l'aveugle.");
    images.length = 0; pagesRendues.length = 0;
    raisonSansFigure = "images des pages trop lourdes (" + Math.round(poids / 1024) + " Ko)";
  }
  const avecImage = images.length > 0;
  if (avecImage) console.log("[pages] " + images.length + " page(s) jointe(s), " + Math.round(poids / 1024) + " Ko");
  else console.warn("[correction] « " + (exercise.title || "?") +
                    " » corrigé SANS la figure — raison : " + raisonSansFigure);

  /* Cette route sert DEUX sortes d'exercices, qu'il faut traiter autrement :
       · les ANNALES, rattachées à un PDF (champ annale_url) : leur énoncé
         n'existe qu'en image, et l'extraction textuelle est trompeuse ;
       · les exercices GÉNÉRÉS, dont l'énoncé est complet dans `content` et
         qui n'ont aucun PDF — ceux-là se corrigent très bien en texte. */
  const estAnnale = !!exercise.annale_url;

  /* ── RÈGLE ABSOLUE POUR LES ANNALES ──
     Sans l'image de la page, le correcteur ne dispose que d'une extraction
     textuelle et d'une description reconstituée : il complète alors les
     manques par des configurations inventées. On préfère ne pas corriger et
     le dire franchement à l'élève. */
  /* Un énoncé qui RENVOIE au PDF sans qu'aucune image ne soit disponible est
     tout aussi incorrigible qu'une annale sans page : le correcteur n'aurait
     qu'une phrase creuse. On refuse dans les deux cas. */
  const renvoieAuPdf = /reporte-toi au sujet|voir le sujet|ci-dessus/i.test(exercise.content || "");

  if ((estAnnale || renvoieAuPdf) && !avecImage) {
    console.warn("[correction] « " + (exercise.title || "?") +
      " » NON corrigé faute d'image — raison : " + raisonSansFigure);
    return res.json({
      verdict: "partial",
      analyse: "Je ne peux pas corriger cet exercice pour l'instant : la page du sujet " +
        "n'a pas pu être chargée, et je refuse de juger ton travail sans avoir " +
        "exactement la même chose que toi sous les yeux.",
      demarche: "Ta réponse a bien été enregistrée. Reprends l'exercice plus tard, " +
        "ou compare-la à la correction officielle si tu l'as.",
      solution: exercise.solution || "",
      score: null,
      non_corrige: true,
      raison_technique: raisonSansFigure
    });
  }

  /* Aucune description de figure n'est transmise : elles étaient reconstituées
     à partir du texte, donc muettes sur tout ce qui n'est codé que sur le
     dessin — et c'est précisément ce qui poussait le correcteur à inventer. */
  const figureCtx = "";   // aucune description reconstituée, jamais

  /* Texte de la question, relu à la main lors du découpage du sujet : il sert
     seulement à REPÉRER la question sur la page (« Question 2 » des
     automatismes n'a pas de numéro visible au même format). L'image reste la
     source des données et des figures. */
  const texteQuestion = typeof exercise.question_texte === "string"
    ? exercise.question_texte.replace(/\s+/g, " ").trim().slice(0, 1500) : "";
  /* Quelle image est quelle page, et où se trouve la question. */
  const pagesQ = (Array.isArray(exercise.pages_question) ? exercise.pages_question : [])
    .map(Number).filter(n => pagesRendues.includes(n));
  const plan = pagesRendues.length > 1
    ? "\nORDRE DES IMAGES : " + pagesRendues.map((p, i) => `image ${i + 1} = page ${p}`).join(" ; ") + "."
    : "";
  const ouEst = pagesQ.length
    ? `\nLa question à corriger se trouve en page${pagesQ.length > 1 ? "s" : ""} ${pagesQ.join(" et ")}${pagesRendues.length > 1 ? " (" + pagesQ.map(p => "image " + (pagesRendues.indexOf(p) + 1)).join(", ") + ")" : ""}. Les autres pages donnent l'énoncé commun et les figures de l'exercice.`
    : "";
  /* Documents cités par la question et image où chacun se trouve : le
     correcteur juge alors l'exploitation des documents sur pièces. */
  const docsCites = (Array.isArray(exercise.documents) ? exercise.documents : [])
    .slice(0, 12)
    .map(d => ({ titre: String((d && d.titre) || "").replace(/\s+/g, " ").trim().slice(0, 120),
                 pages: (Array.isArray(d && d.pages) ? d.pages : []).map(Number).filter(n => pagesRendues.includes(n)) }))
    .filter(d => d.titre && d.pages.length);
  const ouDocs = docsCites.length
    ? "\nDOCUMENTS UTILES À LA QUESTION (tous joints) : " + docsCites.map(d => d.titre + " → " +
        d.pages.map(p => "page " + p + (pagesRendues.length > 1 ? " (image " + (pagesRendues.indexOf(p) + 1) + ")" : "")).join(", ")).join(" ; ") +
      ". Vérifie sur ces images chaque information que l'élève dit en tirer ; une donnée qui n'y figure pas ne compte pas."
    : "";
  const repereQuestion = plan + ouEst + ouDocs + (texteQuestion
    ? `\nQUESTION À CORRIGER (pour la repérer sur la page ; en cas d'écart, l'image fait foi) : « ${texteQuestion} »`
    : "");

  const sourceCtx = !avecImage
    ? ""                                   // exercice généré : l'énoncé suffit
    : `\n\nSOURCE UNIQUE : ${images.length === 1 ? "l'image jointe est la page" : "les images jointes sont les pages"} du sujet officiel où se trouve cet exercice. C'est exactement ce que l'élève a sous les yeux, et c'est ta SEULE source pour l'énoncé et la figure.
Lis-y l'énoncé exact, les figures, les codages (angles droits, égalités de longueurs), les valeurs portées sur les dessins et les tableaux.
INTERDICTION : aucun texte d'énoncé ne t'est fourni à côté. Ne suppose donc RIEN qui ne se lise sur l'image — pas de point supplémentaire, pas de parallélisme deviné, pas de mesure reconstituée. Si un élément nécessaire est illisible ou hors cadre, dis-le franchement à l'élève et mets le verdict à "partial" plutôt que de deviner.
La page peut contenir d'autres exercices : ne corrige que celui indiqué par le titre.${repereQuestion}`;

  const discipline = ({ "physique-chimie": "physique-chimie", svt: "SVT", technologie: "technologie",
    francais: "français", histoire: "histoire-géographie et EMC", geographie: "histoire-géographie et EMC" })[String(exercise.matiere || "")] || "mathématiques";
  /* Lettres et histoire : la grille « démarche / théorème / unités » ne s'applique pas. */
  const consignesDisc = ({
    "français": `
CONSIGNES PROPRES AU FRANÇAIS (brevet) — elles priment sur les remarques de démarche, de théorème, d'unités, de QCM et de formes numériques ci-dessous, qui ne concernent pas cette épreuve.
· Texte et image : le texte support (avec ses numéros de ligne) et l'image sont joints. Vérifie sur eux chaque citation et chaque élément que l'élève dit y trouver : une citation inventée ou mal située ne compte pas. Les numéros de ligne figurent dans la marge du texte.
· Compréhension : juge la justesse de la compréhension et son appui sur le texte. Toute interprétation juste et défendable est acceptée, même formulée autrement que le corrigé. Une réponse juste sans la justification demandée ne vaut pas tous les points.
· Citations : une citation est recopiée entre guillemets ou désignée par ses lignes ; une paraphrase vague (« dans le texte il dit qu'il a peur ») n'est pas une citation.
· Procédés : attends le terme exact (comparaison, métaphore, personnification, énumération, gradation, répétition, anaphore, antithèse, hyperbole, champ lexical, ponctuation expressive, discours direct ou indirect, point de vue) et l'effet produit, relié au sens.
· Grammaire et lexique : le vocabulaire grammatical doit être exact (classe, fonction, temps, mode, valeur, proposition indépendante, principale, subordonnée relative ou conjonctive, juxtaposition, coordination). Les équivalents usuels sont acceptés (« nature » pour « classe », « COD »).
· Réécriture : compare mot à mot avec la réécriture du corrigé, qui fait foi ; compte une à une les transformations qu'il liste. Un mot transformé mais mal orthographié est une transformation fausse.
· Rédaction (sujet au choix, 40 points) : repère d'abord quel sujet l'élève a traité (imagination ou réflexion) et juge-le avec les attendus de CE sujet. Pour chaque point du critère « contenu » que tu accordes, cite dans le commentaire le passage de la copie qui le prouve. Dans "demarche", propose les pistes d'amélioration les plus utiles (deux ou trois), pas un texte complet ; dans "solution", résume en deux lignes ce qu'une très bonne copie aurait fait.
· Orthographe : elle n'est notée que dans la réécriture et dans la rédaction (critère « langue »). Ailleurs, ne retire pas de points pour une faute, sauf si elle rend la réponse fausse (terme grammatical mal écrit au point d'être méconnaissable).
· Les champs valeur_eleve, valeur_attendue et comparaison restent vides (chaînes vides).`,
    "physique-chimie": `
CONSIGNES PROPRES À LA PHYSIQUE-CHIMIE (brevet)
· Unités : toute unité juste et cohérente est acceptée (km/h ou m/s, kWh, Wh ou J, g/L, g/cm³), pas seulement celles du système international. Une unité absente ou fausse est une faute.
· Arrondi : un arrondi raisonnable suffit. Les chiffres significatifs ne sont pas exigés au collège : ne les reproche jamais.
· Vocabulaire : sanctionne les confusions masse et poids, tension et intensité, atome et molécule, énergie et puissance, trajectoire et vitesse.
· Relation : une relation inversée (t = v/d, ρ = V/m) est une erreur de fond, pas une étourderie.
· Transformation chimique : seule l'apparition de nouvelles espèces chimiques la prouve ; un changement d'état est une transformation physique.
· Documents : vérifie que l'élève a pris la valeur sur la bonne courbe, la bonne ligne du tableau ou le bon document.
· L'élève répond au clavier : il ne peut pas dessiner. Un schéma ou un protocole décrit par écrit vaut un schéma légendé.
· La maîtrise de la langue n'est pas notée question par question : ne retire pas de points pour l'orthographe.`,
    "SVT": `
CONSIGNES PROPRES AUX SVT (brevet)
· Documents : presque toutes les questions s'appuient sur des documents, joints en images. Vérifie que chaque information que l'élève dit tirer d'un document y figure vraiment, et qu'il a utilisé les documents que l'énoncé désigne. Une information inventée ou prise dans un autre document ne compte pas.
· Données chiffrées : quand l'énoncé les demande (« des valeurs chiffrées sont attendues »), une réponse sans chiffre ne peut pas avoir tous les points. Une lecture à une demi-graduation près est acceptée ; l'unité doit être présente.
· Raisonnement : on attend un lien logique entre les informations et la conclusion (« donc », « ce qui entraîne »). Recopier un document sans l'interpréter n'est pas expliquer.
· Vocabulaire : sanctionne les confusions organe et cellule, gène et allèle, météo et climat, séisme et volcan, plaque et faille, prédateur et parasite, espèce et individu.
· Erreur reportée : une erreur n'est pénalisée qu'une fois ; la suite logique qui en découle est créditée.
· Annexe : quand l'élève répond sur le document à compléter, ses réponses te sont recopiées mot pour mot ; l'image de l'annexe est vierge.
· La maîtrise de la langue n'est pas notée question par question : ne retire pas de points pour l'orthographe.
· Les champs valeur_eleve, valeur_attendue et comparaison restent vides (chaînes vides) sauf pour une valeur chiffrée lue dans un document.`,
    "technologie": `
CONSIGNES PROPRES À LA TECHNOLOGIE (brevet)
· Documents : les questions s'appuient sur les documents joints en images. Une valeur ou une caractéristique qui ne figure pas dans le document cité ne compte pas.
· Unités : toute unité juste est acceptée (Ah, mAh, Wh, kWh, W, V, A, h, min, €). Une unité absente ou fausse est une faute.
· Vocabulaire : sanctionne les confusions fonction et solution technique, énergie et information, puissance et énergie, capacité (Ah) et énergie (Wh).
· Programmes (Scratch, blocs) : un programme différent du corrigé qui produit le même fonctionnement est juste. Juge chaque élément attendu.
· Annexe ou document réponse : quand l'élève le complète à l'écran, ses réponses te sont recopiées mot pour mot et l'image est vierge. Quand aucune zone n'est proposée à l'écran, ce que l'élève écrit dans sa réponse vaut réponse sur l'annexe.
· Calcul : une erreur n'est pénalisée qu'une fois ; une conclusion cohérente avec un calcul faux est créditée.
· La maîtrise de la langue n'est pas notée question par question : ne retire pas de points pour l'orthographe.`,
    "histoire-géographie et EMC": `
CONSIGNES PROPRES À L'HISTOIRE-GÉOGRAPHIE ET À L'EMC (brevet) — elles priment sur les remarques de démarche, de théorème et d'unités ci-dessous, qui ne concernent pas cette épreuve.
· Documents : ils sont joints en images. Une information que l'élève attribue à un document doit y figurer ; « relevez » exige un élément tiré du document (citation exacte ou reformulation fidèle), « recopiez » exige le passage exact.
· Réponse courte : quand la consigne dit « réponse courte », aucune phrase n'est exigée.
· Exactitude : une date approchée est acceptée si la période est juste (« fin 1989 » pour la chute du mur) ; une erreur de siècle, de régime ou d'acteur est une faute de fond.
· Vocabulaire : attends les notions du programme (guerre totale, génocide, régime autoritaire ou totalitaire, espace de faible densité, métropolisation, mondialisation, valeurs de la République) ; une confusion entre notions proches coûte le critère concerné.
· Connaissances personnelles : ce sont des dates, acteurs, exemples et notions qui ne figurent pas dans les documents ; recopier les documents n'en apporte pas.
· Développement construit : attends un texte rédigé avec une introduction, des paragraphes organisés appuyés sur des connaissances précises et une conclusion ; un plan ou une liste n'est pas un développement.
· Repères (frise, carte) : les zones complétées par l'élève et les repères qu'il a placés te sont recopiés, avec leur position sur la page ; l'image montre le document vierge. Vérifie chaque repère.
· EMC : juge la justesse des notions (valeurs, symboles, institutions, droits, formes d'engagement) ; dans la production écrite finale, toute idée pertinente est acceptée.
· L'orthographe n'est pas notée question par question ; dans le développement construit, elle ne compte que si elle gêne la compréhension.
· Les champs valeur_eleve, valeur_attendue et comparaison restent vides (chaînes vides).`,
  })[discipline] || "";
  const prompt = `Tu es un professeur de ${discipline} qui corrige la copie d'un élève, comme dans la marge d'un cahier. Tu es précis, bienveillant et tu tutoies l'élève.

EXERCICE : ${exercise.title}${sourceCtx}

${avecImage
  ? "L'énoncé est à lire SUR L'IMAGE : aucune transcription ne t'en est donnée."
  : `ÉNONCÉ : ${exercise.content}`}${figureCtx}${solutionCtx}

CE QUE L'ÉLÈVE A ÉCRIT (son brouillon, mot pour mot) :
${answer}

Ta mission : réagir DIRECTEMENT à ce que l'élève a écrit, pas à une réponse idéale.
1. Reconstitue le raisonnement de l'élève à partir de ce qu'il a écrit.
2. Si c'est une erreur : trouve PRÉCISÉMENT à quelle étape il s'est trompé et SURTOUT pourquoi (règle mal appliquée, signe oublié, confusion entre deux notions, erreur de calcul, propriété inventée…). Explique l'origine de l'erreur AVANT de donner quoi que ce soit d'autre.
3. Si c'est juste : confirme et dis ce qui rend le raisonnement correct.
3 bis. En cas de doute entre « l'élève s'est trompé » et « l'énoncé dont je dispose est incomplet », choisis TOUJOURS la seconde hypothèse et signale-le. Mieux vaut ne pas trancher que sanctionner à tort.
4. Ensuite seulement, donne la bonne démarche puis la solution finale.

${baremeCtx}
${consignesDisc}

NOTATION — tu attribues une note, pas seulement un verdict.
· La note va de 0 au barème indiqué, par demi-points.
${sansRedaction
  ? "· Cette question attend une RÉPONSE SEULE : aucune justification, aucune phrase, aucune rédaction n'est demandée. Seule la valeur compte."
  : "· Un résultat juste SANS justification ne vaut pas tous les points : au brevet, la démarche compte. Compte environ deux tiers des points pour le raisonnement et le résultat, un tiers pour la rédaction (étapes visibles, théorème cité quand il est nécessaire, unités, phrase de réponse)."}
· Un résultat faux mais une démarche correcte mérite une part substantielle des points : ne mets pas 0 pour une erreur de calcul isolée.
· Une réponse vide, hors sujet ou recopiée de l'énoncé vaut 0.
· Sois exigeant mais juste, comme un correcteur de brevet : la moyenne d'une copie honnête doit rester atteignable.
· La note doit être COHÉRENTE avec le verdict : "correct" ne descend pas sous 80 % du barème, "incorrect" ne dépasse pas 35 %.
${grille ? GRILLES.consigneGrille(grille) : ""}

${sansRedaction ? `RÉPONSE SEULE${exercise.automatisme ? " (question d'automatismes)" : ""} : l'élève peut donner la valeur sous N'IMPORTE QUELLE formulation, du moment qu'elle désigne sans ambiguïté la bonne réponse. Exemples : à « Donner un diviseur de 387 », les réponses « 3 », « 387 est divisible par 3 », « c'est divisible par 3 » ou « 387 = 3 × 129 » sont toutes JUSTES et valent tous les points. Ne lui reproche jamais de ne pas avoir fait de phrase, de ne pas avoir conclu ou de ne pas avoir détaillé. Le critère de valeur vaut 1 si la réponse est juste, 0 si elle est fausse : jamais 0.5. Le champ "redaction" est une chaîne vide.

` : ""}CAS DU QCM : si l'élève répond par une lettre ou un numéro d'option (« réponse D », « c'est la B », « 3 »), retrouve dans l'énoncé le CONTENU de cette option et juge ce contenu, rien d'autre. Un QCM ne demande aucune rédaction : ne reproche JAMAIS à l'élève de ne pas avoir détaillé sa démarche, et ne le compte pas comme une erreur. Si tu n'arrives pas à retrouver les options dans l'énoncé, dis-le franchement et mets le verdict à "partial" plutôt que de deviner.

FORMES ÉQUIVALENTES : un même nombre écrit autrement reste juste. (20 + 3)/4, 23/4, 5,75 et 5.75 sont la MÊME réponse et valent toutes "correct". Idem pour une fraction non simplifiée, un calcul non effectué, ou un ordre de termes différent. Ne sanctionne jamais la forme quand la valeur est bonne.

${discipline === "mathématiques" ? `FIGURES : une figure tracée à main levée, ou « qui n'est pas en vraie grandeur », ne se MESURE JAMAIS. Seuls comptent les codages (traits de même longueur, angles droits) et les données écrites. Avant de rejeter la réponse de l'élève, vérifie si les codages la justifient ; ne lui conseille jamais de mesurer sur une telle figure.

` : ""}COHÉRENCE OBLIGATOIRE : ton verdict${grille ? ", et chaque critère de la grille," : ""} doit découler de ta propre analyse. Une analyse qui dit que la réponse ne correspond pas à la question ne peut pas donner « valeur juste ». Le champ "solution" désigne la même bonne réponse que ton analyse, sans se contredire. S'il est "incorrect" ou "partial", ton analyse doit nommer une erreur réelle et précise. Si, en rédigeant, tu constates que la réponse de l'élève coïncide avec la solution attendue, le verdict est "correct" — il est interdit de décrire la méthode de l'élève comme étant la bonne tout en la déclarant fausse.

Utilise des maths lisibles en texte simple (ex : x^2, sqrt(2), 3/4, x = -b/2a). Pas de LaTeX, pas de markdown.

Réponds UNIQUEMENT en JSON valide, sans markdown. Les champs sont dans l'ordre où tu dois RÉFLÉCHIR : remplis-les un par un, dans cet ordre exact, et ne conclus qu'à la fin.
{
  "question_trouvee": true | false — as-tu trouvé, sur la page ou dans l'énoncé, la question à corriger ? false si tu ne la vois pas ; tu n'as alors rien d'autre à juger.,
  "lecture_reponse": "Ce que l'élève a réellement répondu, reformulé. Pour un QCM : la lettre choisie ET le contenu de cette option, recopié depuis l'énoncé.",
  "valeur_eleve": "La valeur finale donnée par l'élève, sous forme d'expression arithmétique brute, par exemple (20+3)/4 ou 5,75. Chaîne vide si sa réponse n'est pas numérique.",
  "valeur_attendue": "La valeur finale attendue, même format. Chaîne vide si non numérique.",
  "comparaison": "Calcule les deux valeurs ci-dessus et dis explicitement si elles sont égales ou non.",
  "analyse": "Comment l'élève est arrivé à sa réponse. Si erreur, l'étape exacte qui cloche et la raison profonde de l'erreur. 2 à 4 phrases, adressées à l'élève.",
  "demarche": "La bonne démarche, étape par étape, claire et sobre. Sépare les étapes par des retours à la ligne.",
  "solution": "Le résultat final attendu, en une ou deux lignes.",
  "redaction": "Ce que vaut la RÉDACTION de l'élève : justifications, étapes apparentes, théorème cité quand il le faut, unités, phrase de conclusion. Dis ce qui manque, en une ou deux phrases.",
${grille ? GRILLES.formatGrille(grille) + "\n" : ""}  "note": nombre — la note attribuée, entre 0 et le barème indiqué. Utilise les demi-points. Voir les règles de notation ci-dessus.${grille ? " Elle doit correspondre à ta grille : c'est la grille qui fait foi." : ""},
  "verdict": "correct" | "partial" | "incorrect"
}`;

  /* Message multimodal : texte + image(s) de la page. */
  const userContent = avecImage
    ? [{ type: "text", text: prompt }].concat(
        images.map(u => ({ type: "image_url", image_url: u })))
    : prompt;

  /* Un seul appel au correcteur, renvoie le JSON analysé (ou null). */
  async function appelCorrecteur(contenu) {
    const mistralRes = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`
      },
      body: JSON.stringify({
        model: process.env.MISTRAL_MODEL_CORRECTION || "mistral-small-latest",
        messages: [{ role: "user", content: contenu }],
        response_format: { type: "json_object" },   // garantit un JSON valide
        temperature: 0.1,
        /* marge : une réponse tronquée casse le JSON ; la rédaction de français
           (quatre critères commentés avec citations de la copie) en demande plus */
        max_tokens: idG === "fr_redaction" ? 2400 : 1400
      })
    });
    if (!mistralRes.ok) {
      const err = await mistralRes.text();
      throw new Error("Erreur Mistral : " + err);
    }
    const data = await mistralRes.json();
    const brut = (data.choices && data.choices[0] && data.choices[0].message.content) || "";
    const parsed = parseJsonTolerant(brut);
    if (!parsed) console.error("Réponse non-JSON du modèle :", brut.slice(0, 400));
    return parsed;
  }

  try {
    let parsed = await appelCorrecteur(userContent);
    if (!parsed) {
      return res.status(502).json({ error: "Le correcteur a renvoyé une réponse illisible. Réessaie." });
    }

    /* Le verdict contredit la comparaison des valeurs faite par le modèle
       lui-même : on lui redonne une chance, en le mettant face à sa
       contradiction plutôt qu'en corrigeant le verdict en silence. */
    if (verdictIncoherent(parsed)) {
      console.warn("[correction] verdict incohérent (" + parsed.verdict + ") : " +
        parsed.valeur_eleve + " = " + parsed.valeur_attendue + " — relance.");
      const rappel = prompt +
        `\n\nATTENTION — ta première réponse était contradictoire : tu as annoncé le verdict "${parsed.verdict}" ` +
        `alors que la valeur de l'élève (${parsed.valeur_eleve}) et la valeur attendue (${parsed.valeur_attendue}) ` +
        `sont numériquement ÉGALES. Une réponse juste écrite sous une autre forme reste juste. ` +
        `Reprends la correction depuis le début et rends un verdict cohérent avec ta propre comparaison.`;
      const relance = await appelCorrecteur(
        avecImage ? [{ type: "text", text: rappel }].concat(images.map(u => ({ type: "image_url", image_url: u })))
                  : rappel);
      if (relance) parsed = relance;
    }

    /* Si la contradiction persiste, on tranche : l'élève ne peut pas être
       pénalisé pour une réponse numériquement exacte. */
    if (verdictIncoherent(parsed)) {
      console.warn("[correction] incohérence persistante — verdict forcé à correct.");
      parsed.verdict = "correct";
      /* La valeur est exacte : les critères qui portent sur elle sont acquis. */
      if (grille && Array.isArray(parsed.criteres)) {
        const ids = grille.criteres.filter(c => c.valeur).map(c => c.id);
        parsed.criteres.forEach(c => { if (c && ids.includes(c.id)) c.obtenu = 1; });
      }
      parsed.analyse = "Ta réponse est exacte : " + (parsed.valeur_eleve || "").trim() +
        " correspond bien au résultat attendu. La démarche ci-dessous te permet de vérifier chaque étape.";
    }

    /* On dit honnêtement à l'élève si la correction a été faite sans la figure. */
    parsed.figure_vue = avecImage;
    if (!avecImage) parsed.figure_diagnostic = raisonSansFigure;

    /* Question introuvable sur la page : on ne note pas et on ne facture pas.
       Juger quand même donnait une analyse qui contredisait sa propre note. */
    if (parsed.question_trouvee === false) {
      console.warn("[correction] « " + (exercise.title || "?") + " » : question introuvable sur la page.");
      return res.json({
        verdict: "partial",
        analyse: "Je n'ai pas réussi à repérer cette question sur la page du sujet : " +
          "je préfère ne pas juger ta réponse plutôt que de me tromper. Elle a bien été enregistrée.",
        demarche: "", solution: exercise.solution || "",
        note: null, non_corrige: true, raison_technique: "question introuvable sur la page",
      });
    }

    /* La note est bornée au barème : un correcteur généreux ne doit pas
       inventer des points qui n'existent pas, ni en retirer sous zéro.
       On arrondit au demi-point, comme au brevet. */
    const brute = Number(parsed.note);
    parsed.note = Number.isFinite(brute)
      ? Math.max(0, Math.min(bareme, Math.round(brute * 2) / 2))
      : null;
    /* Avec une grille, la note se déduit des critères : le correcteur juge,
       le serveur compte. Sans critères exploitables, on garde sa note. */
    if (grille && Array.isArray(parsed.criteres) && parsed.criteres.length) {
      const g = GRILLES.appliquerGrille(grille, parsed, bareme, GRILLES.idGrille(exercise), { toutOuRien: !!exercise.automatisme });
      parsed.note = g.note;
      parsed.grille = g.grille;
    }
    delete parsed.criteres;
    /* Aucune rédaction attendue : pas de remarque de rédaction à l'élève. */
    if (sansRedaction) parsed.redaction = "";
    parsed.bareme = bareme;
    parsed.bareme_du_sujet = !!baremeSujet;

    /* Cohérence note / verdict : un « correct » noté 1/5 laisserait l'élève
       perplexe. On aligne le verdict sur la note, qui est plus fine. */
    if (parsed.note !== null) {
      const part = parsed.note / bareme;
      parsed.verdict = part >= 0.8 ? "correct" : part >= 0.35 ? "partial" : "incorrect";
    }

    res.json(parsed);
  } catch (err) {
    console.error("Erreur correction:", err.message);
    erreurServeur(req, res, err);
  }
});

/* ── ANALYSER UN EXERCICE (avant soumission) ── */
app.post("/exercises/analyse", auth, async (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: "Titre et énoncé requis." });
  }

  try {
    const existing = await pool.query("SELECT id, title, content FROM exercises ORDER BY created_at DESC");
    const analyse  = await analyseWithMistral(title, content, existing.rows);
    res.json(analyse);
  } catch (err) {
    console.error("Erreur analyse Mistral:", err.message);
    erreurServeur(req, res, err);
  }
});

/* ── AJOUTER UN EXERCICE ── */
/* ── RÉPARTITION DU CONTENU PAR MATIÈRE (admin) ───────────────────────────
   Dit la vérité de la base : combien d'exercices et d'annales portent quelle
   matière. Permet de distinguer un problème de données d'un fichier périmé
   servi par le cache du navigateur. */
app.get("/admin/diagnostic-matieres", auth, requireAdmin, async (req, res) => {
  try {
    const compter = async (table) => {
      const { rows } = await pool.query(
        `SELECT COALESCE(matiere, '(vide)') AS matiere, COUNT(*)::int AS n
           FROM ${table} GROUP BY 1 ORDER BY 2 DESC`);
      return rows;
    };
    const colonne = async (table, nom) => {
      const { rows } = await pool.query(
        `SELECT 1 FROM information_schema.columns
          WHERE table_name = $1 AND column_name = $2 LIMIT 1`, [table, nom || "matiere"]);
      return rows.length > 0;
    };
    /* Les fichiers du front sont-ils réellement déployés, et à jour ?
       Un serveur à jour avec un public/ ancien donne exactement le symptôme
       « je vois encore les maths partout ». */
    const pub = path.join(__dirname, "public");
    const attendus = [
      { nom: "matiere.js",                 doit_contenir: "MB_MAT" },
      { nom: "contenu-physique-chimie.js", doit_contenir: "physique-chimie" },
      { nom: "script.js",                  doit_contenir: "matiereCourante" },
      { nom: "app.html",                   doit_contenir: "matiere.js" },
      { nom: "matieres.html",              doit_contenir: "MB_MAT.liste" },
      { nom: "ui.js",                      doit_contenir: "mb-subject" },
      { nom: "axe.js",                     doit_contenir: "MB_AXE" },
      { nom: "tableau.js",                 doit_contenir: "MB_TABLEAU" },
    ];
    const fichiers = attendus.map(f => {
      try {
        const chemin = path.join(pub, f.nom);
        const st = fs.statSync(chemin);
        const contenuFichier = fs.readFileSync(chemin, "utf8");
        return {
          nom: f.nom, present: true,
          a_jour: contenuFichier.includes(f.doit_contenir),
          ko: Math.round(st.size / 1024),
          modifie: st.mtime.toISOString().slice(0, 16).replace("T", " "),
        };
      } catch {
        return { nom: f.nom, present: false, a_jour: false };
      }
    });

    /* Combien d'exercices portent un plateau interactif, et lequel ?
       C'est ce qui distingue « le widget n'est pas déployé » de
       « les exercices n'ont pas été enregistrés avec leur plateau ». */
    let interactifs = [];
    if (await colonne("exercises", "interactif")) {
      /* Le regroupement se fait en JavaScript plutôt qu'en SQL : un GROUP BY
         portant sur une extraction JSON est correct en PostgreSQL, mais rien
         ne garantit qu'il le reste selon la version ou le type réel de la
         colonne. La requête ci-dessous n'utilise que des constructions
         élémentaires, donc elle ne peut pas échouer. */
      const { rows: ia } = await pool.query(
        `SELECT chapitre, interactif ->> 'widget' AS widget
           FROM exercises
          WHERE interactif IS NOT NULL AND interactif::text NOT IN ('null', '', '{}')`);
      const compte = new Map();
      ia.forEach(r => {
        const k = (r.chapitre || "—") + "\u0000" + (r.widget || "(illisible)");
        compte.set(k, (compte.get(k) || 0) + 1);
      });
      interactifs = [...compte.entries()]
        .map(([k, n]) => ({ chapitre: k.split("\u0000")[0], widget: k.split("\u0000")[1], n }))
        .sort((a, b) => b.n - a.n);
    }

    res.json({
      version_serveur: SERVEUR_VERSION,
      colonne_matiere: { exercises: await colonne("exercises"), annales: await colonne("annales") },
      colonne_interactif: await colonne("exercises", "interactif"),
      interactifs,
      fichiers,
      exercices: await compter("exercises"),
      annales:   await compter("annales"),
    });
  } catch (err) {
    console.error("Erreur diagnostic matières:", err.message);
    erreurServeur(req, res, err);
  }
});

app.post("/exercises", auth, requireAdmin, async (req, res) => {
  const { title, content, level, subject, difficulty, solution, classe, chapitre, type,
          image_url, figure_desc, matiere } = req.body;
  // Type d'exercice : fourni, sinon déduit du titre (numéro final retiré).
  const famille = (req.body.famille && String(req.body.famille).trim())
    || String(title || "").replace(/\s*(n[°o]\s*)?\d+\s*$/i, "").trim() || null;
  if (!title || !content || !level) {
    return res.status(400).json({ error: "Champs obligatoires manquants." });
  }
  if (image_url && !urlSujetSure(image_url))
    return res.status(400).json({ error: "Adresse de figure refusée : chemin du site ou lien http(s) uniquement." });
  try {
    // image_url / figure_desc : renseignés pour un problème déposé en PDF, afin que
    // les figures et annexes restent consultables et servent à la correction.
    const result = await pool.query(
      `INSERT INTO exercises (title, content, level, subject, difficulty, solution, classe, chapitre, type, image_url, figure_desc, famille, matiere)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [title, content, level, subject || null, difficulty || null, solution || null, classe || null, chapitre || null, (type === "probleme" ? "probleme" : "exercice"), image_url || null, figure_desc || null, famille, matiere || "mathematiques"]
    );
    res.json({ id: result.rows[0].id, message: "Exercice ajouté." });
  } catch (err) {
    erreurServeur(req, res, err);
  }
});

/* ── RÉCUPÉRER LES EXERCICES ── */
app.get("/exercises", auth, async (req, res) => {
  const { level, subject, difficulty, type, chapitre, matiere, famille, classe } = req.query;
  try {
    if (await partieFermee(req.user, "exercices", matiere)) return res.status(403).json(REFUS_EXERCICES);
  } catch (err) { return erreurServeur(req, res, err); }
  let query  = "SELECT * FROM exercises WHERE 1=1";
  let params = [];
  let i      = 1;
  /* Cloisonnement par matière : sans paramètre, on sert les mathématiques,
     ce qui garde le comportement d'origine pour tout appel existant. */
  query += ` AND COALESCE(matiere, 'mathematiques') = $${i++}`;
  params.push(matiere || "mathematiques");
  /* Les khôlles ont leurs propres routes (/kholles), qui ne servent jamais la
     solution. Ici, un SELECT * la servirait : on les exclut toujours. */
  if (type === "kholle") return res.status(400).json({ error: "Les khôlles se consultent via /kholles." });
  query += ` AND COALESCE(type, 'exercice') <> 'kholle'`;
  if (type)       { query += ` AND COALESCE(type, 'exercice') = $${i++}`; params.push(type); }
  if (level)      { query += ` AND level = $${i++}`;      params.push(level); }
  if (subject)    { query += ` AND subject = $${i++}`;    params.push(subject); }
  if (difficulty) { query += ` AND difficulty = $${i++}`; params.push(difficulty); }
  if (chapitre)   { query += ` AND chapitre = $${i++}`;   params.push(chapitre); }
  /* Famille et classe : le tableau de bord lance des séances ciblées
     (« travailler cette famille », « travailler ce chapitre pour ma classe »),
     ce que les filtres existants ne permettaient pas d'exprimer. */
  /* « (sans famille) » est l'étiquette que le tableau de bord donne aux
     exercices dont la famille est nulle : envoyée telle quelle, elle ne
     correspondrait à aucune ligne et la séance paraîtrait vide. */
  if (famille === "(sans famille)") {
    query += ` AND (famille IS NULL OR famille = '')`;
  } else if (famille) {
    query += ` AND famille = $${i++}`; params.push(famille);
  }
  if (classe)     { query += ` AND classe = $${i++}`;     params.push(classe); }

  /* ── Mémoire de l'élève ────────────────────────────────────────────────
     Un exercice déjà réussi ne doit pas revenir tant que sa famille n'a pas
     été bouclée. Mais dès que TOUTE la famille est réussie, elle redevient
     disponible en entier : sans cela l'élève finirait par épuiser le stock et
     n'aurait plus rien à travailler.
     Le filtre s'applique au tirage d'une séance (?nonReussis=1) et jamais à
     la consultation du catalogue, qui doit rester exhaustive. */
  if (req.query.nonReussis === "1" && req.user && req.user.id) {
    query += `
      AND NOT (
        id IN (SELECT exercise_id FROM progression
                WHERE user_id = $${i} AND reussi = TRUE)
        AND EXISTS (
          -- il reste au moins un exercice non réussi dans la même famille.
          -- La classe entre dans la comparaison : une famille enseignée sur
          -- deux années serait sinon jugée inachevée à cause d'exercices
          -- d'une autre classe, que l'élève n'a aucune raison de voir.
          SELECT 1 FROM exercises f
           WHERE COALESCE(f.matiere,'mathematiques') = COALESCE(exercises.matiere,'mathematiques')
             AND f.chapitre IS NOT DISTINCT FROM exercises.chapitre
             AND f.famille  IS NOT DISTINCT FROM exercises.famille
             AND f.classe   IS NOT DISTINCT FROM exercises.classe
             AND f.id NOT IN (SELECT exercise_id FROM progression
                               WHERE user_id = $${i} AND reussi = TRUE)
        )
      )`;
    params.push(req.user.id);
    i++;
  }
  query += " ORDER BY created_at DESC";
  try {
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    erreurServeur(req, res, err);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   COMPTE DE L'ÉLÈVE — informations, suppression, tirelire
   ═══════════════════════════════════════════════════════════════════════════ */

/* ── MODIFIER SES INFORMATIONS ──
   Le rôle n'est PAS modifiable ici : un élève pourrait sinon se promouvoir
   administrateur en éditant sa propre fiche. */
app.patch("/auth/me", auth, async (req, res) => {
  const { pseudo, email, classe, mot_de_passe_actuel, nouveau_mot_de_passe } = req.body || {};
  try {
    const champs = [], vals = [];
    let i = 1;
    if (pseudo !== undefined) {
      const v = pseudoValide(pseudo);
      if (v.erreur) return res.status(400).json({ error: v.erreur });
      if (await pseudoPris(v.pseudo, req.user.id)) return res.status(409).json({ error: "Ce pseudo est déjà pris." });
      champs.push(`pseudo = $${i++}`); vals.push(v.pseudo);
    }
    if (classe !== undefined) { champs.push(`classe = $${i++}`); vals.push(String(classe).slice(0, 40) || null); }
    if (email !== undefined) {
      const e = String(email).trim().toLowerCase();
      if (e === "") { champs.push(`email = $${i++}`); vals.push(null); }   /* adresse facultative : on peut la retirer */
      else {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return res.status(400).json({ error: "Adresse invalide." });
        const { rows } = await pool.query("SELECT id FROM users WHERE email = $1 AND id <> $2", [e, req.user.id]);
        if (rows.length) return res.status(409).json({ error: "Cette adresse est déjà utilisée." });
        champs.push(`email = $${i++}`); vals.push(e);
      }
    }

    /* Changer de mot de passe exige l'ancien : sans cela, un jeton volé
       permettrait de verrouiller le compte de son propriétaire. */
    if (nouveau_mot_de_passe) {
      if (String(nouveau_mot_de_passe).length < 6)
        return res.status(400).json({ error: "Mot de passe trop court (6 caractères minimum)." });
      const { rows } = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.user.id]);
      const ok = rows.length && await verifyPasswordAsync(mot_de_passe_actuel, rows[0].password_hash);
      if (!ok) return res.status(403).json({ error: "Mot de passe actuel incorrect." });
      champs.push(`password_hash = $${i++}`);
      vals.push(hashPassword(String(nouveau_mot_de_passe)));
      champs.push(`sessions_depuis = $${i++}`);
      vals.push(new Date());
    }

    if (!champs.length) return res.status(400).json({ error: "Rien à modifier." });
    vals.push(req.user.id);
    const { rows } = await pool.query(
      `UPDATE users SET ${champs.join(", ")} WHERE id = $${i} RETURNING id, email, pseudo, role, classe`,
      vals);
    oublierCompte(req.user.id);
    /* Après un nouveau mot de passe, les autres appareils sont déconnectés ;
       celui-ci reçoit un jeton neuf pour rester connecté. */
    if (nouveau_mot_de_passe) {
      const token = signToken(pubUser(rows[0]));
      poserCookie(req, res, token);
      return res.json({ ...rows[0], token });
    }
    res.json(rows[0]);
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── SUPPRIMER SON COMPTE ──
   Irréversible, donc protégé par le mot de passe : un jeton seul ne suffit
   pas. Les données rattachées partent avec le compte, les signalements sont
   seulement détachés pour ne pas perdre un retour utile. */
app.delete("/auth/me", auth, async (req, res) => {
  const { mot_de_passe } = req.body || {};
  try {
    const { rows } = await pool.query("SELECT password_hash, role FROM users WHERE id = $1", [req.user.id]);
    if (!rows.length) return res.status(404).json({ error: "Compte introuvable." });
    if (!(await verifyPasswordAsync(mot_de_passe, rows[0].password_hash)))
      return res.status(403).json({ error: "Mot de passe incorrect." });

    /* Garde-fou : le dernier administrateur ne peut pas se supprimer, sous
       peine de rendre le site inadministrable. */
    if (rows[0].role === "admin") {
      const { rows: a } = await pool.query("SELECT count(*)::int AS n FROM users WHERE role = 'admin'");
      if (a[0].n <= 1) return res.status(409).json({ error: "Dernier administrateur : suppression refusée." });
    }

    await pool.query("DELETE FROM progression WHERE user_id = $1", [req.user.id]);
    await pool.query("DELETE FROM credits     WHERE user_id = $1", [req.user.id]);
    await pool.query("DELETE FROM orientation_discussions WHERE user_id = $1", [req.user.id]);
    await pool.query("DELETE FROM orientation_usage WHERE user_id = $1", [req.user.id]);
    await pool.query("UPDATE signalements SET user_id = NULL WHERE user_id = $1", [req.user.id]);
    await pool.query("DELETE FROM users WHERE id = $1", [req.user.id]);
    res.json({ supprime: true });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ═══════════════════════════════════════════════════════════════════════════
   PROGRESSION DE L'ÉLÈVE
   Ce que l'élève a travaillé, réussi ou manqué. Toujours cloisonné par
   compte : req.user.id vient du jeton, jamais du corps de la requête, pour
   qu'un élève ne puisse ni lire ni écrire la progression d'un autre.
   ═══════════════════════════════════════════════════════════════════════════ */

/* ── ENREGISTRER UNE TENTATIVE ── */
app.post("/progression", auth, async (req, res) => {
  const { exercise_id, reussi, note } = req.body || {};
  if (!Number(exercise_id)) return res.status(400).json({ error: "exercise_id manquant." });
  try {
    /* Chapitre, famille et matière sont relus depuis l'exercice plutôt que
       repris du client : ils doivent rester justes même si le client est
       périmé ou si l'exercice a été reclassé depuis. */
    const { rows } = await pool.query(
      `SELECT chapitre, famille, type, difficulty, COALESCE(matiere,'mathematiques') AS matiere
         FROM exercises WHERE id = $1`, [Number(exercise_id)]);
    if (!rows.length) return res.status(404).json({ error: "Exercice introuvable." });
    const e = rows[0];
    await pool.query(
      `INSERT INTO progression (user_id, exercise_id, matiere, chapitre, famille,
                                type, difficulty, reussi, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [req.user.id, Number(exercise_id), e.matiere, e.chapitre, e.famille,
       e.type, e.difficulty, !!reussi,
       Number.isFinite(Number(note)) ? Number(note) : null]);
    res.json({ ok: true });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── STATISTIQUES POUR LE TABLEAU DE BORD ──
   Renvoie deux niveaux de lecture : par chapitre, et par famille dans chaque
   chapitre. Le pourcentage est calculé sur les TENTATIVES, pas sur les
   exercices distincts : réussir du premier coup et réussir au troisième essai
   ne racontent pas la même histoire. */
app.get("/progression/stats", auth, async (req, res) => {
  const matiere = req.query.matiere || "mathematiques";
  try {
    const { rows: familles } = await pool.query(
      `SELECT chapitre,
              COALESCE(famille, '(sans famille)') AS famille,
              count(*)::int                                  AS tentatives,
              count(*) FILTER (WHERE reussi)::int            AS reussies,
              count(DISTINCT exercise_id)::int               AS exercices_vus,
              count(DISTINCT exercise_id) FILTER (WHERE reussi)::int AS exercices_reussis,
              max(created_at)                                AS derniere
         FROM progression
        WHERE user_id = $1 AND COALESCE(matiere,'mathematiques') = $2
        GROUP BY chapitre, COALESCE(famille, '(sans famille)')
        ORDER BY chapitre, famille`, [req.user.id, matiere]);

    /* Effectif total de chaque famille, pour dire « 12 réussis sur 40 » et
       non seulement « 12 réussis ». */
    const { rows: tailles } = await pool.query(
      `SELECT chapitre, COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS total
         FROM exercises
        WHERE COALESCE(matiere,'mathematiques') = $1
        GROUP BY chapitre, COALESCE(famille,'(sans famille)')`, [matiere]);
    const taille = new Map(tailles.map(t => [t.chapitre + "\u0000" + t.famille, t.total]));

    const chapitres = new Map();
    for (const f of familles) {
      f.total_famille = taille.get(f.chapitre + "\u0000" + f.famille) || 0;
      f.taux = f.tentatives ? Math.round(100 * f.reussies / f.tentatives) : 0;
      const ch = f.chapitre || "(sans chapitre)";
      if (!chapitres.has(ch)) chapitres.set(ch, {
        chapitre: ch, tentatives: 0, reussies: 0,
        exercices_reussis: 0, familles: [] });
      const c = chapitres.get(ch);
      c.tentatives        += f.tentatives;
      c.reussies          += f.reussies;
      c.exercices_reussis += f.exercices_reussis;
      c.familles.push(f);
    }
    const parChapitre = [...chapitres.values()].map(c => Object.assign(c, {
      taux: c.tentatives ? Math.round(100 * c.reussies / c.tentatives) : 0,
    }));

    const total = parChapitre.reduce((a, c) => ({
      tentatives: a.tentatives + c.tentatives,
      reussies:   a.reussies   + c.reussies,
    }), { tentatives: 0, reussies: 0 });

    res.json({
      matiere,
      total: Object.assign(total, {
        taux: total.tentatives ? Math.round(100 * total.reussies / total.tentatives) : 0,
      }),
      chapitres: parChapitre,
    });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── LISTE DES CLASSES ──
   Tirée des exercices eux-mêmes plutôt que d'une liste écrite en dur : elle
   reste juste quand le contenu évolue, et ne propose jamais une classe pour
   laquelle il n'existe rien à travailler. */
app.get("/programme/classes", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT classe, count(*)::int AS n
         FROM exercises
        WHERE classe IS NOT NULL AND classe <> ''
          AND COALESCE(matiere,'mathematiques') = $1
        GROUP BY classe ORDER BY classe`,
      [req.query.matiere || "mathematiques"]);
    res.json({ classes: rows });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── PROGRAMME DE LA CLASSE, AVEC LA PROGRESSION ──
   Renvoie l'arbre complet chapitre → famille pour la classe demandée, y
   compris ce qui n'a jamais été travaillé : le tableau de bord doit montrer
   ce qui RESTE à faire autant que ce qui est fait. Les statistiques y sont
   greffées quand elles existent, sinon la famille apparaît à zéro.

   La classe vient du compte par défaut ; le paramètre ?classe= permet de
   consulter une autre année, par exemple pour réviser. */
app.get("/progression/programme", auth, async (req, res) => {
  const matiere = req.query.matiere || "mathematiques";
  try {
    let classe = req.query.classe;
    if (!classe) {
      const { rows } = await pool.query("SELECT classe FROM users WHERE id = $1", [req.user.id]);
      classe = rows.length ? rows[0].classe : null;
    }

    const parClasse = classe ? "AND classe = $2" : "";
    const args = classe ? [matiere, classe] : [matiere];
    const { rows: prog } = await pool.query(
      `SELECT chapitre,
              COALESCE(famille,'(sans famille)') AS famille,
              count(*)::int AS total
         FROM exercises
        WHERE COALESCE(matiere,'mathematiques') = $1 ${parClasse}
          AND chapitre IS NOT NULL
        GROUP BY chapitre, COALESCE(famille,'(sans famille)')
        ORDER BY chapitre, famille`, args);

    const { rows: stats } = await pool.query(
      `SELECT chapitre, COALESCE(famille,'(sans famille)') AS famille,
              count(*)::int                                          AS tentatives,
              count(*) FILTER (WHERE reussi)::int                    AS reussies,
              count(DISTINCT exercise_id)::int                       AS exercices_vus,
              count(DISTINCT exercise_id) FILTER (WHERE reussi)::int AS exercices_reussis,
              max(created_at)                                        AS derniere
         FROM progression
        WHERE user_id = $1 AND COALESCE(matiere,'mathematiques') = $2
        GROUP BY chapitre, COALESCE(famille,'(sans famille)')`,
      [req.user.id, matiere]);
    const cle = x => x.chapitre + "\u0000" + x.famille;
    const vu = new Map(stats.map(x => [cle(x), x]));

    const chapitres = new Map();
    for (const f of prog) {
      const st = vu.get(cle(f)) || {
        tentatives: 0, reussies: 0, exercices_vus: 0, exercices_reussis: 0, derniere: null };
      const famille = {
        famille: f.famille, total: f.total,
        tentatives: st.tentatives, reussies: st.reussies,
        exercices_vus: st.exercices_vus, exercices_reussis: st.exercices_reussis,
        derniere: st.derniere,
        /* Deux mesures distinctes : le taux dit la qualité des réponses,
           l'avancement dit la couverture du programme. */
        taux: st.tentatives ? Math.round(100 * st.reussies / st.tentatives) : null,
        avancement: f.total ? Math.round(100 * st.exercices_reussis / f.total) : 0,
        bouclee: f.total > 0 && st.exercices_reussis >= f.total,
      };
      if (!chapitres.has(f.chapitre))
        chapitres.set(f.chapitre, { chapitre: f.chapitre, familles: [] });
      chapitres.get(f.chapitre).familles.push(famille);
    }

    const liste = [...chapitres.values()].map(c => {
      const t  = c.familles.reduce((a, f) => a + f.tentatives, 0);
      const r  = c.familles.reduce((a, f) => a + f.reussies, 0);
      const er = c.familles.reduce((a, f) => a + f.exercices_reussis, 0);
      const to = c.familles.reduce((a, f) => a + f.total, 0);
      return Object.assign(c, {
        total: to, tentatives: t, reussies: r, exercices_reussis: er,
        taux: t ? Math.round(100 * r / t) : null,
        avancement: to ? Math.round(100 * er / to) : 0,
        familles_bouclees: c.familles.filter(f => f.bouclee).length,
      });
    }).sort((a, b) => a.chapitre.localeCompare(b.chapitre, "fr"));

    res.json({ matiere, classe: classe || null, chapitres: liste });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── RÉINITIALISER ──
   Sans chapitre : tout. Avec : ce chapitre seulement. Utile quand l'élève veut
   refaire une famille qu'il a bouclée il y a longtemps. */
app.delete("/progression", auth, async (req, res) => {
  try {
    const { chapitre, matiere } = req.query;
    let q = "DELETE FROM progression WHERE user_id = $1", p = [req.user.id], i = 2;
    if (matiere)  { q += ` AND COALESCE(matiere,'mathematiques') = $${i++}`; p.push(matiere); }
    if (chapitre) { q += ` AND chapitre = $${i++}`; p.push(chapitre); }
    const r = await pool.query(q, p);
    res.json({ efface: r.rowCount });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── RÉCUPÉRER UN EXERCICE PAR ID ── */
app.get("/exercises/:id", auth, async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM exercises WHERE id = $1", [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: "Exercice introuvable." });
    const ex = result.rows[0];
    if (ex.type === "kholle") return res.status(403).json({ error: "Les khôlles se consultent via /kholles." });
    if (await partieFermee(req.user, "exercices", ex.matiere)) return res.status(403).json(REFUS_EXERCICES);
    res.json(ex);
  } catch (err) {
    erreurServeur(req, res, err);
  }
});

/* ── SUPPRIMER UN EXERCICE ── */
/* ── SUPPRIMER UN EXERCICE ──
   Réservé aux administrateurs. Cette route était ouverte à tous, sans même
   exiger d'être connecté : n'importe quelle requête pouvait vider la banque
   d'exercices. La protection se pose ici, au serveur, et non dans l'interface
   — masquer un bouton n'empêche personne d'appeler l'adresse directement. */
app.delete("/exercises/:id", auth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Identifiant invalide." });
  try {
    /* Les signalements sont détachés plutôt que supprimés : un retour d'élève
       garde sa valeur même quand l'exercice visé disparaît. */
    await pool.query("UPDATE signalements SET exercise_id = NULL WHERE exercise_id = $1", [id]);
    await pool.query("DELETE FROM progression WHERE exercise_id = $1", [id]);
    const result = await pool.query("DELETE FROM exercises WHERE id = $1", [id]);
    console.log(`[admin] exercice ${id} supprimé par ${req.user.email || req.user.id}`);
    res.json({ deleted: result.rowCount });
  } catch (err) {
    erreurServeur(req, res, err);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   LE KHÔLLEUR
   Un problème long par chapitre, travaillé en trois temps :
     ① réflexion — l'élève expose son raisonnement au khôlleur (chat), qui
        guide, situe (froid / tiède / chaud) et distribue au plus trois
        indices, sans jamais donner la réponse ;
     ② validation — quand le plan est complet et juste, le khôlleur l'annonce
        et la rédaction se déverrouille ;
     ③ rédaction — l'élève rédige seul, et la copie est notée sur 20.
   Principe de sécurité : `solution` et `kholle` (le dossier de l'examinateur)
   ne quittent jamais le serveur avant que la copie soit rendue.
   ═══════════════════════════════════════════════════════════════════════════ */

/* Ce que le navigateur a le droit de voir d'une khôlle. */
function kholleVisible(ex) {
  const k = ex.kholle || {};
  return {
    id: ex.id, title: ex.title, content: ex.content,
    chapitre: ex.chapitre, matiere: ex.matiere, level: ex.level,
    classe: ex.classe, theme: ex.subject,
    duree: k.duree || 25, notions: k.notions || [],
    nb_indices: (k.indices || []).length,
  };
}
function sessionVisible(s) {
  if (!s) return null;
  return {
    etat: s.etat, messages: s.messages || [], proximite: s.proximite,
    indices_donnes: s.indices_donnes, reponse: s.reponse, correction: s.correction,
    note: s.note == null ? null : Number(s.note),
    created_at: s.created_at, updated_at: s.updated_at,
  };
}
async function chargerKholle(id) {
  const { rows } = await pool.query(
    "SELECT * FROM exercises WHERE id = $1 AND type = 'kholle'", [Number(id)]);
  return rows[0] || null;
}
async function chargerSession(userId, exerciseId) {
  const { rows } = await pool.query(
    "SELECT * FROM kholle_sessions WHERE user_id = $1 AND exercise_id = $2", [userId, exerciseId]);
  return rows[0] || null;
}

/* ── CATALOGUE : les khôlles d'une matière, avec l'état de l'élève ── */
app.get("/kholles", auth, async (req, res) => {
  const matiere  = req.query.matiere || "mathematiques";
  const chapitre = req.query.chapitre || null;
  try {
    if (await partieFermee(req.user, "exercices", matiere)) return res.status(403).json(REFUS_EXERCICES);
    const params = [req.user.id, matiere];
    let sql = `
      SELECT e.id, e.title, e.chapitre, e.classe, e.level, e.subject AS theme,
             COALESCE((e.kholle->>'duree')::int, 25) AS duree,
             s.etat, s.note, s.proximite, s.updated_at
        FROM exercises e
        LEFT JOIN kholle_sessions s ON s.exercise_id = e.id AND s.user_id = $1
       WHERE e.type = 'kholle' AND COALESCE(e.matiere,'mathematiques') = $2`;
    if (chapitre) { sql += " AND e.chapitre = $3"; params.push(chapitre); }
    sql += " ORDER BY e.chapitre, e.id";
    const { rows } = await pool.query(sql, params);
    res.json(rows.map(r => ({ ...r, note: r.note == null ? null : Number(r.note) })));
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── UNE KHÔLLE ET LA SESSION DE L'ÉLÈVE ── */
app.get("/kholles/:id", auth, async (req, res) => {
  try {
    const ex = await chargerKholle(req.params.id);
    if (!ex) return res.status(404).json({ error: "Khôlle introuvable." });
    if (await partieFermee(req.user, "exercices", ex.matiere)) return res.status(403).json(REFUS_EXERCICES);
    const s = await chargerSession(req.user.id, ex.id);
    const out = { kholle: kholleVisible(ex), session: sessionVisible(s) };
    /* Le corrigé n'est révélé qu'une fois la copie rendue. */
    if (s && s.etat === "redige") out.corrige = ex.solution;
    res.json(out);
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── (RE)COMMENCER : efface la session ── */
app.post("/kholles/:id/reset", auth, async (req, res) => {
  try {
    const ex = await chargerKholle(req.params.id);
    if (!ex) return res.status(404).json({ error: "Khôlle introuvable." });
    if (await partieFermee(req.user, "exercices", ex.matiere)) return res.status(403).json(REFUS_EXERCICES);
    await pool.query("DELETE FROM kholle_sessions WHERE user_id = $1 AND exercise_id = $2",
      [req.user.id, ex.id]);
    res.json({ ok: true });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── UN TOUR DE CHAT AVEC LE KHÔLLEUR ── */
app.post("/kholles/:id/chat", auth, async (req, res) => {
  const key = process.env.MISTRAL_KEY;
  if (!key) return res.status(500).json({ error: "Clé MISTRAL_KEY manquante." });
  const texte = String((req.body && req.body.message) || "").trim().slice(0, 3000);
  if (!texte) return res.status(400).json({ error: "Message vide." });
  try {
    const ex = await chargerKholle(req.params.id);
    if (!ex) return res.status(404).json({ error: "Khôlle introuvable." });
    if (await partieFermee(req.user, "exercices", ex.matiere)) return res.status(403).json(REFUS_EXERCICES);

    let s = await chargerSession(req.user.id, ex.id);
    if (!s) {
      const ins = await pool.query(
        "INSERT INTO kholle_sessions (user_id, exercise_id) VALUES ($1,$2) RETURNING *",
        [req.user.id, ex.id]);
      s = ins.rows[0];
    }
    if (s.etat === "redige")
      return res.status(409).json({ error: "Cette khôlle est terminée. Recommence-la pour en discuter à nouveau." });

    const historique = Array.isArray(s.messages) ? s.messages : [];
    if (historique.length >= 80)
      return res.status(429).json({ error: "La khôlle est longue : passe à la rédaction, ou recommence-la." });

    const tour = await KHOLLES.tourDeKholle({ key, exercice: ex, session: s, historique, nouveauMessage: texte });

    const maintenant = new Date().toISOString();
    const messages = historique.concat(
      { role: "eleve",    texte, t: maintenant },
      { role: "khôlleur", texte: tour.message, t: maintenant,
        proximite: tour.proximite, indice: tour.indice_donne });
    const indices = (Number(s.indices_donnes) || 0) + (tour.indice_donne ? 1 : 0);
    /* Une validation acquise ne se perd pas : l'élève peut continuer à
       discuter sans que le bouton de rédaction se reverrouille. */
    const etat = (s.etat === "valide" || tour.raisonnement_valide) ? "valide" : "reflexion";

    const upd = await pool.query(
      `UPDATE kholle_sessions
          SET messages = $3, proximite = $4, indices_donnes = $5, etat = $6, updated_at = NOW()
        WHERE user_id = $1 AND exercise_id = $2 RETURNING *`,
      [req.user.id, ex.id, JSON.stringify(messages), tour.proximite, indices, etat]);

    res.json({ session: sessionVisible(upd.rows[0]) });
  } catch (err) {
    console.error("[kholle] chat :", err.message);
    erreurServeur(req, res, err);
  }
});

/* ── RENDRE SA COPIE ── */
app.post("/kholles/:id/reponse", auth, async (req, res) => {
  const key = process.env.MISTRAL_KEY;
  if (!key) return res.status(500).json({ error: "Clé MISTRAL_KEY manquante." });
  const redaction = String((req.body && req.body.reponse) || "").trim().slice(0, 12000);
  if (redaction.length < 30) return res.status(400).json({ error: "Rédaction trop courte." });
  try {
    const ex = await chargerKholle(req.params.id);
    if (!ex) return res.status(404).json({ error: "Khôlle introuvable." });
    if (await partieFermee(req.user, "exercices", ex.matiere)) return res.status(403).json(REFUS_EXERCICES);
    const s = await chargerSession(req.user.id, ex.id);
    if (!s || s.etat !== "valide")
      return res.status(403).json({ error: "Ton raisonnement doit d'abord être validé par le khôlleur." });

    const correction = await KHOLLES.corrigerRedaction({ key, exercice: ex, redaction });
    const upd = await pool.query(
      `UPDATE kholle_sessions
          SET etat = 'redige', reponse = $3, correction = $4, note = $5, updated_at = NOW()
        WHERE user_id = $1 AND exercise_id = $2 RETURNING *`,
      [req.user.id, ex.id, redaction, JSON.stringify(correction), correction.note]);

    /* La khôlle compte dans la progression comme n'importe quel exercice :
       réussie à partir de 10/20. */
    await pool.query(
      `INSERT INTO progression (user_id, exercise_id, matiere, chapitre, famille, type, difficulty, reussi, note)
       VALUES ($1,$2,$3,$4,$5,'kholle',$6,$7,$8)`,
      [req.user.id, ex.id, ex.matiere || "mathematiques", ex.chapitre, ex.famille || "Khôlle",
       ex.difficulty, correction.note >= 10, correction.note]);

    res.json({ session: sessionVisible(upd.rows[0]), corrige: ex.solution });
  } catch (err) {
    console.error("[kholle] correction :", err.message);
    erreurServeur(req, res, err);
  }
});

/* ── ADMINISTRATION : état de la couverture, génération ──
   Une génération par appel (une dizaine de secondes chacune) : l'admin lance
   « générer les manquantes » et la page enchaîne les appels jusqu'à épuisement.
   Le remplissage complet d'un coup se fait avec seed-kholles.js. */
app.get("/admin/kholles/couverture", auth, requireAdmin, async (req, res) => {
  try {
    const chapitres = KHOLLES.chargerChapitres(path.join(__dirname, "public"));
    const { rows } = await pool.query(
      `SELECT COALESCE(matiere,'mathematiques') AS matiere, chapitre, count(*)::int AS n, array_agg(title) AS titres
         FROM exercises WHERE type = 'kholle' GROUP BY 1, 2`);
    const existants = {};
    rows.forEach(r => { existants[r.matiere + "|" + r.chapitre] = r; });
    res.json({
      modele: KHOLLES.MODELE_GENERATION,
      chapitres: chapitres.map(c => {
        const e = existants[c.matiere + "|" + c.chapitre];
        return { ...c, n: e ? e.n : 0, titres: e ? e.titres : [] };
      }),
    });
  } catch (err) { erreurServeur(req, res, err); }
});

app.post("/admin/kholles/generer", auth, requireAdmin, async (req, res) => {
  const key = process.env.MISTRAL_KEY;
  if (!key) return res.status(500).json({ error: "Clé MISTRAL_KEY manquante." });
  const { matiere, chapitre } = req.body || {};
  try {
    const chapitres = KHOLLES.chargerChapitres(path.join(__dirname, "public"))
      .filter(c => (!matiere || c.matiere === matiere) && (!chapitre || c.chapitre === chapitre));
    if (!chapitres.length) return res.status(404).json({ error: "Aucun chapitre ne correspond." });

    /* Sans chapitre précis : le premier qui n'a encore aucune khôlle. */
    let cible = null, existants = [];
    for (const c of chapitres) {
      const { rows } = await pool.query(
        `SELECT title FROM exercises WHERE type = 'kholle'
          AND COALESCE(matiere,'mathematiques') = $1 AND chapitre = $2`, [c.matiere, c.chapitre]);
      if (chapitre || !rows.length) { cible = c; existants = rows.map(r => r.title); break; }
    }
    if (!cible) return res.json({ fait: false, message: "Tous les chapitres ont déjà une khôlle." });

    const k = await KHOLLES.genererKholle({ key, ...cible, existants });
    const ins = await pool.query(
      `INSERT INTO exercises (title, content, level, subject, difficulty, solution, classe, chapitre,
                              matiere, type, famille, kholle)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'kholle','Khôlle',$10) RETURNING id`,
      [k.title, k.content, k.level, k.subject, k.difficulty, k.solution, k.classe, k.chapitre,
       k.matiere, JSON.stringify(k.kholle)]);
    console.log(`[kholle] générée #${ins.rows[0].id} — ${cible.matiere} / ${cible.chapitre} : ${k.title}`);
    res.json({ fait: true, id: ins.rows[0].id, matiere: cible.matiere, chapitre: cible.chapitre, titre: k.title });
  } catch (err) {
    console.error("[kholle] génération :", err.message);
    erreurServeur(req, res, err);
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   PROGRESSION DE LECTURE DES COURS
   ═══════════════════════════════════════════════════════════════════════════ */
app.get("/cours/progression", auth, async (req, res) => {
  const matiere = req.query.matiere || "mathematiques";
  try {
    const { rows } = await pool.query(
      "SELECT lecon, page, total, terminee, updated_at FROM lecture_cours WHERE user_id = $1 AND matiere = $2",
      [req.user.id, matiere]);
    const progression = {};
    rows.forEach(r => { progression[r.lecon] = { page: r.page, derniere: r.page, total: r.total, terminee: r.terminee, updated_at: r.updated_at }; });
    res.json({ progression });
  } catch (err) { erreurServeur(req, res, err); }
});

app.post("/cours/progression", auth, async (req, res) => {
  const { matiere, lecon, page, total, terminee } = req.body || {};
  if (!lecon || typeof lecon !== "string" || lecon.length > 120) return res.status(400).json({ error: "Leçon invalide." });
  const p = Math.max(1, Number(page) || 1), t = Math.max(1, Number(total) || 1);
  try {
    await pool.query(
      `INSERT INTO lecture_cours (user_id, matiere, lecon, page, total, terminee, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,NOW())
       ON CONFLICT (user_id, lecon) DO UPDATE
         SET page = EXCLUDED.page, total = EXCLUDED.total,
             terminee = lecture_cours.terminee OR EXCLUDED.terminee, updated_at = NOW()`,
      [req.user.id, String(matiere || "mathematiques"), lecon, p, t, !!terminee]);
    res.json({ ok: true });
  } catch (err) { erreurServeur(req, res, err); }
});

/* ── PARCOURS ET ORIENTATION ── */
require("./orientation")(app, { pool, auth, erreurServeur, mistralUrl: MISTRAL_URL,
  estFermee: user => partieFermee(user, "orientation") });

/* ── LANCEMENT ── */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Serveur lancé sur http://localhost:${PORT} — version ${SERVEUR_VERSION}`);
  /* Diagnostic de démarrage : sans ce moteur de rendu, le correcteur ne voit
     JAMAIS les figures des sujets et travaille à l'aveugle sur le texte. */
  _loadRenderer().then(mod => {
    console.log(mod
      ? "[pages] moteur de rendu PDF disponible : les figures seront transmises au correcteur."
      : "[pages] ⚠ MOTEUR DE RENDU INDISPONIBLE — le correcteur ne verra AUCUNE figure. "
        + "Installez @napi-rs/canvas et pdfjs-dist (npm i @napi-rs/canvas pdfjs-dist).");
  });
});
