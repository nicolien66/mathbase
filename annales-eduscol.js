/* Éduscol STI : sujets officiels des BTS et des bacs pro industriels.
   Trois niveaux de pages publiques :
     1. la formation (/contenus/formation/<n>) liste ses sessions ;
     2. la session liste ses épreuves ;
     3. l'épreuve donne ses fichiers (sujet, dossiers, éléments de correction).
   La source est décrite dans data/annales-sup-sources.json (type « eduscol-sti ») :
     { "formations": [ { "tid": n° Éduscol, "nom": …, "g": partie, "f": bouton ou [boutons],
                         "routes": [ { "si": regex sur le titre d'épreuve, "f": bouton ou null } ],
                         "depuis": première session gardée } ], "depuis": 2019 }
   Seuls des liens vers Éduscol sont gardés. */
"use strict";

const BASE = "https://sti.eduscol.education.fr";
const PAGE_LISTE = tid => BASE + "/contenus/formation/" + tid + "?type=concours_examen&items_per_page=All";
const PAGE_EPREUVE = /^\/concours_examens\/(?!formation\/)[^/?#]+$/;
const FICHIER = /\/files\/concours-examens\/[^"?#]+\.(pdf|docx?|odt|zip)$/i;

const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘",
  eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ecirc: "ê", ocirc: "ô", icirc: "î", Eacute: "É" };
function texte(h) {
  return String(h || "").replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, c) => {
      if (c[0] === "#") {
        const n = c[1] === "x" || c[1] === "X" ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
        return isNaN(n) ? m : String.fromCodePoint(n);
      }
      return ENTITES[c] !== undefined ? ENTITES[c] : m;
    })
    .replace(/\s+/g, " ").trim();
}
const sansAccent = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const chemin = u => u.replace(/&amp;/g, "&").replace(/^https?:\/\/sti\.eduscol\.education\.fr/i, "");

/* les liens d'une page dont l'adresse convient, avec leur texte */
function liens(html, re) {
  const out = new Map();
  const a = /<a\b[^>]*?href\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = a.exec(html))) {
    const u = chemin(m[1]);
    if (!re.test(u)) continue;
    const t = texte(m[2]);
    if (!out.has(u)) out.set(u, t);
    else if (!out.get(u) && t) out.set(u, t);
  }
  return [...out].map(([u, t]) => ({ u, t }));
}

const estSession = t => /^(BTS|Bac\b|BMA|Session)/i.test(t) && /20\d\d|sujets? ?0|sujets? z[ée]ro/i.test(t);
const anneeDe = t => (String(t).match(/20\d\d/g) || []).pop() || "";
/* le concours général des métiers n'est ni un examen ni un contrôle */
const HORS_SUJET = /concours g[ée]n[ée]ral/i;
const ressembleEpreuve = t => /[ée]preuve|\b[EU]\.?\s?\d|\bCCF\b/i.test(t);

function sessionsDe(html) {
  return liens(html, PAGE_EPREUVE).filter(x => estSession(x.t) && !HORS_SUJET.test(x.t));
}
/* certaines formations listent directement leurs épreuves, sans page de session */
function epreuvesDirectesDe(html) {
  return liens(html, PAGE_EPREUVE).filter(x => !estSession(x.t) && !HORS_SUJET.test(x.t) && ressembleEpreuve(x.t));
}
/* les épreuves d'une page de session (pas les autres sessions) */
function epreuvesDe(html, session) {
  return liens(html, PAGE_EPREUVE).filter(x => x.u !== session && !HORS_SUJET.test(x.t) &&
    !(estSession(x.t) && !ressembleEpreuve(x.t)));
}

/* le code le plus précis : « Épreuve E4 … U41 » → E41 */
function codeDe(titre) {
  const codes = [...titre.matchAll(/\b[EU]\s?\.?\s?(\d{1,2})(?![\d])/g)].map(m => m[1]);
  if (!codes.length) return "";
  const premier = codes[0];
  return "E" + (codes.find(c => c.length > premier.length && c.startsWith(premier)) || premier);
}
const FIN_NOM = "(?=\\s+(?:dur[ée]e|coefficient|support|pr[ée]sentation|le candidat|partie|session|th[èe]me|travail)\\b|\\s*\\.|$)";
function nettoyerNom(t) {
  let s = String(t || "")
    .replace(/\b[EU]\s?\.?\s?\d{1,2}(?![\d])[ab]?\b/g, " ")
    .replace(/\b(?:BTS|Bac(?:calaur[ée]at)?\s?Pro(?:fessionnel)?)\b.*?(?=\s+[-–—]\s|\s*:|\s+(?:session|juin|mai|septembre|janvier|20\d\d|toutes|option)\b|$)/gi, " ")
    .replace(/\b(?:session\s+)?(?:de\s+)?(?:janvier|mai|juin|septembre)?\s*20\d\d\b/gi, " ")
    .replace(/\bsession\b/gi, " ")
    .replace(/\btoutes options\b/gi, " ")
    .replace(/[-–—]?\s*\b(?:m[ée]tropole|r[ée]union)\b(?:\s*\/\s*(?:m[ée]tropole|r[ée]union))?/gi, " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/(?:\s*[-–—:;]\s*){2,}/g, " — ");
  let avant;
  do {
    avant = s;
    s = s.replace(/^[\s\-–—:;.,/)]+|[\s\-–—:;.,/(]+$/g, "")
      .replace(/^(?:sous[- ]?)?[ée]preuves?(?![a-zéè])(?:\s+de(?![a-z]))?/i, "")
      .replace(/^(?:et|ou)(?![a-zéè])/i, "")
      .replace(/(?:^|\s)sujets?(?:\s+de)?$/i, "");
  } while (s !== avant);
  s = s.trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/* le nom de l'épreuve : celui du titre, sinon celui annoncé dans la description */
function nomDe(titre, description) {
  let nom = nettoyerNom(titre);
  if (nom) return nom;
  const code = codeDe(titre).slice(1);
  if (!code) return "";
  const d = String(description || "");
  const res = [
    new RegExp("sous[- ]?[ée]preuve\\s+[EU]?\\s?\\.?\\s?" + code + "\\s*[:–—-]\\s*([^:.]{3,90}?)" + FIN_NOM, "i"),
    new RegExp("[ée]preuve\\s+[EU]\\s?\\.?\\s?" + code + "\\s*[:–—-]\\s*([^:.]{3,90}?)" + FIN_NOM, "i"),
  ];
  for (const re of res) {
    const m = d.match(re);
    if (m) return nettoyerNom(m[1]);
  }
  return "";
}

/* ce qu'est un fichier ; null = simple page de garde */
function natureDe(fichier, libelle, seul) {
  const t = sansAccent(fichier.replace(/^\d+-/, "").replace(/[-_.]+/g, " ") + " | " + libelle.replace(/[-_]+/g, " "));
  if (/corrige|correction|\bcorr\b|\bec\b|bareme/.test(t)) return "corrigé";
  if (!seul && /chemise|page de garde/.test(t)) return null;
  if (/\bdsr\b|sujet reponses?/.test(t)) return "sujet et documents réponses";
  if (/repons|\bdr\b/.test(t)) return "documents réponses";
  if (/\bdtr\b/.test(t)) return "dossier technique et ressources";
  if (/technique|\bdt\b/.test(t)) return "dossier technique";
  if (/ressource/.test(t)) return "dossier ressources";
  if (/annexe/.test(t)) return "annexes";
  if (/candidat/.test(t)) return "dossier candidat";
  if (/presentation/.test(t)) return "dossier de présentation";
  if (/sujet|\bds\b/.test(t) || seul) return "sujet";
  if (/dossier (de )?travail/.test(t)) return "dossier de travail";
  const l = libelle.replace(/\((?:pdf|docx?|zip)\)/gi, "").replace(/\s+/g, " ").trim();
  return l && l.length <= 60 && !/\.(pdf|docx?|zip|odt)\b/i.test(l) ? l : "document";
}

/* les fichiers d'une épreuve : le PDF prime sur son double Word, le ZIP ne sert
   que s'il n'y a rien d'autre */
function fichiersDe(html) {
  const tous = liens(html, FICHIER).map(x => {
    const nom = decodeURIComponent(x.u.split("/").pop());
    return { u: x.u, t: x.t, nom, base: sansAccent(nom.replace(/\.\w+$/, "")), ext: nom.split(".").pop().toLowerCase() };
  });
  const pdf = new Set(tous.filter(x => x.ext === "pdf").map(x => x.base));
  let gardes = tous.filter(x => x.ext === "pdf" || (/^(docx?|odt)$/.test(x.ext) && !pdf.has(x.base)));
  if (!gardes.length) gardes = tous.filter(x => x.ext === "zip");
  return gardes;
}

const titrePrincipal = html => texte((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]);
/* le texte de présentation de l'épreuve (sans les scripts ni le bandeau) */
function descriptionDe(html) {
  const sans = String(html).replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ");
  const h = Math.max(0, sans.search(/<h1\b/i));
  const t = texte(sans.slice(h, h + 15000));
  const i = Math.max(0, t.search(/\bDescription\b/));
  return t.slice(i, i + 3000).split(/Fichiers et liens/)[0];
}

function boutonsDe(formation, titre) {
  const r = (formation.routes || []).find(x => new RegExp(x.si, "i").test(titre));
  const f = r ? r.f : formation.f;
  return !f ? [] : Array.isArray(f) ? f : [f];
}

/* les entrées du catalogue pour une page d'épreuve */
function entreesEpreuve(html, { formation, session, titreSession, source, idDe }) {
  const titre = titrePrincipal(html) || session.t || "";
  const boutons = boutonsDe(formation, titre);
  if (!boutons.length) return [];
  const code = codeDe(titre);
  const nom = nomDe(titre, descriptionDe(html));
  const bts = formation.g === "bts";
  const fichiers = fichiersDe(html);
  const out = [], vus = new Map();
  for (const x of fichiers) {
    const nature = natureDe(x.nom, x.t, fichiers.length === 1);
    if (!nature) continue;
    const url = new URL(x.u, BASE).href;
    const tete = code ? (bts ? "Épreuve " + code : code) : "";
    let t = [tete, nom].filter(Boolean).join(" — ") || formation.nom || "Épreuve";
    t += " (" + nature + (x.ext === "zip" ? ", archive ZIP" : /^(docx?|odt)$/.test(x.ext) ? ", Word" : "") + ")";
    if (formation.ancien) t += " — " + formation.ancien;
    const n = (vus.get(t) || 0) + 1;
    vus.set(t, n);
    if (n > 1) t += " · fichier " + n;
    for (const f of boutons) out.push({
      id: idDe(url), g: formation.g, f,
      niveau: bts ? "BTS (épreuves professionnelles)" : "Bac pro (épreuves professionnelles)",
      ordre: 4, titre: t, session: anneeDe(titreSession) || anneeDe(titre),
      type: nature === "corrigé" ? "corrigé" : "sujet", url, source, etablissement: source,
    });
  }
  return out;
}

/* lit toute la source ; lire(url) rend le HTML d'une page */
async function lireEduscol(src, lire, idDe) {
  const entrees = [], ignores = [], vues = new Set();
  let demandes = 0, echecs = 0, suite = 0;
  const page = async u => {
    demandes++;
    try { const h = await lire(u); suite = 0; return h; }
    catch (e) {
      echecs++; suite++; ignores.push(u.replace(BASE, "") + " : " + (e.message || e));
      /* le site refuse ou ne répond plus : on n'insiste pas */
      if (suite >= 6) throw new Error("Éduscol ne répond plus (" + (e.message || e) + "), lecture arrêtée");
      return null;
    }
  };
  for (const formation of src.formations || []) {
    const liste = await page(PAGE_LISTE(formation.tid));
    if (!liste) continue;
    const depuis = formation.depuis || src.depuis || 2020;
    const recente = x => { const a = +anneeDe(x.t); return !a || a >= depuis; };
    const epreuve = async (ep, titreSession, suivre = true) => {
      if (vues.has(ep.u + "|" + formation.tid)) return;
      vues.add(ep.u + "|" + formation.tid);
      const h = await page(new URL(ep.u, BASE).href);
      if (!h) return;
      /* une page sans fichier renvoie parfois vers la page qui les porte */
      if (suivre && !fichiersDe(h).length) {
        for (const sous of epreuvesDe(h, ep.u)) await epreuve(sous, titreSession, false);
        return;
      }
      entrees.push(...entreesEpreuve(h, { formation, session: ep, titreSession, source: src.source, idDe }));
    };
    for (const s of sessionsDe(liste).filter(recente)) {
      const hs = await page(new URL(s.u, BASE).href);
      if (!hs) continue;
      for (const ep of epreuvesDe(hs, s.u)) await epreuve(ep, s.t);
    }
    for (const ep of epreuvesDirectesDe(liste).filter(recente)) await epreuve(ep, ep.t);
  }
  /* trop de pages illisibles : on garde l'ancienne lecture plutôt qu'une liste trouée */
  if (demandes && echecs > demandes * 0.2) throw new Error(echecs + " pages illisibles sur " + demandes);
  const uniques = new Map();
  for (const e of entrees) uniques.set(e.url + "|" + e.g + "|" + e.f, e);
  return { entrees: [...uniques.values()], ignores };
}

module.exports = { lireEduscol, sessionsDe, epreuvesDe, epreuvesDirectesDe, fichiersDe, entreesEpreuve, nomDe, codeDe, natureDe };
