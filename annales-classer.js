/* Classement des annales du supérieur pour la navigation
   année de cursus › option ou spécialité › matière › sujets (CC, partiels, examens…).
   Tout est déduit du titre et du niveau de chaque entrée du catalogue :
     matiere  : nom de la matière ou de l'épreuve (« Mathématiques », « E2 », « UE5 — Économie contemporaine »)
     options  : options ou spécialités auxquelles le sujet s'adresse ([] = commun à toutes)
     epreuve  : genre d'épreuve (« Contrôle continu », « Partiel », « Examen »…)
     semestre : « S1 » à « S10 » quand le titre le dit */
"use strict";

const FILIERES_CPGE = ["MPI", "MP", "PC", "PSI", "PT", "TSI", "TPC", "BCPST", "TB", "ATS",
  "A/L", "B/L", "ECG", "ECT", "D1", "D2", "D3", "BL"];

const majuscule = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
const propre = t => String(t || "").replace(/\s+/g, " ").replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, "").trim();

/* retire les mentions qui ne changent pas la matière : (corrigé), lieu, numéro d'épreuve… */
function nettoyerMatiere(m) {
  let t = propre(m)
    .replace(/\((?:corrigé|corrige|sujet zéro|sujet 0|Nouvelle-Calédonie|métropole|Métropole[^)]*|Antilles[^)]*|Polynésie[^)]*|session [^)]*)\)/gi, "")
    .replace(/\s*[—–-]\s*sujet zéro\b.*/i, "")
    .replace(/,?\s*corrigé$/i, "");
  t = t.replace(/\s*\((?:langue [AB]|jury de [^)]*|[^)]*semestre[^)]*|Lyon|Metz|Nantes|Lille|Bastia|Strasbourg|Paris)\)/gi, "")
       .replace(/\s*\((?:support|épreuve|analyse|résolution)[^)]*\)/gi, "")
       .replace(/,\s*(?:sujet|corrigé)$/i, "");
  t = propre(t);
  if (/^Rapports? du (?:jury|président)/i.test(t)) return "Rapports du jury";
  if (/^Meilleures? copies?/i.test(t)) return "Meilleures copies";
  if (/^(?:Épreuve de )?qcm$/i.test(t)) return "QCM";
  t = t.replace(/^Econom[ée]trie|^Econométie/i, "Économétrie").replace(/^Economie/, "Économie")
       .replace(/\s*\((LC\d+|LP\d+)\)$/, " $1");
  /* « Mathématiques 2 », « Physique-chimie 1 » → même matière */
  t = t.replace(/\s+(?:[1-4]|I{1,3}|IV)$/, "");
  /* parenthèse finale d'option d'épreuve : « Physique (résolution de problème) » garde « Physique » */
  t = t.replace(/\s*\((?:épreuve|analyse|support|résolution|composition|synthèse|écrit|oral)[^)]*\)$/i, "");
  return majuscule(propre(t));
}

function epreuveDe(e, matiereBrute) {
  const t = (e.titre + " " + (e.niveau || "")).toLowerCase();
  if (e.type === "rapport" || /rapport (?:du|de) (?:jury|président)/.test(t)) return "Rapport du jury";
  if (e.type === "recueil") return "Recueil de sujets";
  if (/sujet z[ée]ro|sujet 0\b/.test(t)) return "Sujet zéro (exemple officiel)";
  const g = e.g;
  if (g === "licences" || g === "informatique" || g === "medecine" && !/\becn\b|\bedn\b/.test(t)) {
    if (/contr[oô]le continu|\bcc ?\d?\b|galop d'essai|interrogation|devoir surveill|\bds ?\d?\b|contr[oô]le (?:n°|no )?\d|\bcontr[oô]le\b(?! terminal)/.test(t)) return "Contrôle continu";
    if (/partiel|mi-semestre|midterm/.test(t)) return "Partiel";
    if (/rattrapage|2(?:nde|e|ème) session|seconde session|session 2|septembre/.test(t)) return "Rattrapage (2e session)";
    if (/td\b|travaux dirigés|exercices? corrigés|feuille d'exercices/.test(t)) return "Exercices (TD)";
    return "Examen";
  }
  if (/^concours|concours d'entrée|concours de |fonction publique/i.test(e.niveau || "") || /^(concours|banque) /i.test(e.titre)) return "Concours";
  if (/\becn\b|\bedn\b/.test(t)) return "Concours (ECN / EDN)";
  if (g === "bts" || g === "filiere-professionnelle" || /^D?S?CG\b/.test(e.niveau || "")) return "Examen national";
  return "Examen";
}

function semestreDe(t) {
  const m = t.match(/\bsemestre\s*(\d{1,2})\b/i) || t.match(/\bS(\d{1,2})\b/);
  return m ? "S" + m[1] : "";
}

/* filières CPGE citées dans « Concours CCINP MP/PC — … » */
function filieresDe(prefixe) {
  const out = [];
  prefixe.split(/[\s/,]+/).forEach(tok => {
    const t = tok.replace(/[()]/g, "");
    if (FILIERES_CPGE.includes(t) && !out.includes(t)) out.push(t);
  });
  /* A/L et B/L sont coupés par le split : on les recolle */
  if (/\bA\/L\b/.test(prefixe)) out.push("A/L");
  if (/\bB\/L\b/.test(prefixe)) out.push("B/L");
  return out.filter((x, i) => out.indexOf(x) === i && x !== "A" && x !== "B");
}

function classer(e) {
  const titre = propre(e.titre);
  const niveau = e.niveau || "";
  const g = e.g;
  let matiere = "", options = [], m;

  /* ── concours de grandes écoles : « Concours X FILIÈRES — Matière » ── */
  if ((m = titre.match(/^((?:Concours|Banque)\s[^—–]+?)\s+[—–]\s+(.+)$/))) {
    options = filieresDe(m[1]);
    matiere = m[2];
    /* « Langue vivante — anglais » → « Anglais » */
    matiere = matiere.replace(/^Langues? vivantes?(?: [A-Z12]+)?\s+[—–]\s+/i, "");
    if (/^Langues? vivantes?\s*$/i.test(matiere)) matiere = "Langue vivante";
  }
  /* ── médecine ── */
  else if (g === "medecine") {
    if ((m = titre.match(/^E[CD]N[^—–]*[—–]\s*(.+)$/))) matiere = m[1].replace(/^(?:\d+(?:er|e)\s+)?/i, "").replace(/\s*\d+$/, "");
    else if (/^Examens /.test(titre)) matiere = "Examens de l'année (recueil)";
    else matiere = titre.split(/\s+[—–]\s+/)[0];
    if (/^DCP$/i.test(matiere)) matiere = "Dossiers cliniques progressifs (DCP)";
    if (/^LCA$|^Article LCA/i.test(matiere)) matiere = "Lecture critique d'article (LCA)";
    if (/^Unité de composition/i.test(matiere)) matiere = "Unités de composition";
  }
  /* ── DCG / DSCG : « DCG UE5 — Économie contemporaine » ── */
  else if ((m = titre.match(/^(D?S?CG)\s+(UE\s*\d+)\s*[—–]\s*(.+)$/))) {
    matiere = m[2].replace(/\s+/, "") + " — " + nettoyerMatiere(m[3]);
  }
  /* ── bac pro : épreuves E2, E31… ── */
  else if (g === "filiere-professionnelle" && /\b[EU]\d{1,2}[ab]?\b/.test(titre)) {
    const codes = titre.match(/\b[EU]\d{1,2}[ab]?\b/g) || [];
    /* le code le plus précis : E22 plutôt que E2, U22 → E22 */
    let code = codes.map(c => "E" + c.slice(1)).sort((a, b) => b.length - a.length)[0];
    matiere = code;
    /* nom de l'épreuve, pour le libellé */
    const nom = (titre.split(/\s+[—–]\s+/)[1] || "").split(/\s*[:(]/)[0];
    e._nomEpreuve = propre(nom.replace(/,? ?option .*/i, ""));
    if ((m = titre.match(/\boption\s+([A-Z])(?=[\s:()]|$)\s*(?:\(([^)]*)\)|([^,:()—–]*))/))) options = ["Option " + m[1] + ((m[2] || m[3]) ? " " + propre(m[2] || m[3]) : "")];
    else if ((m = titre.match(/\boption\s+([a-zéè][^,:()—–]*)/))) options = ["Option " + propre(m[1])];
    else if ((m = titre.match(/^([^,—–]+?),\s*E\d/))) options = [propre(m[1])];
    else if ((m = titre.match(/^Ancienne (?:option|spécialité) ([^,]+),/i))) options = [propre(m[1])];
  }
  /* ── BTS : « Épreuve E31 », « Mathématiques — Groupement B 2014 » ── */
  else if (g === "bts" && (m = titre.match(/^Épreuve\s+(E\d+)/))) {
    matiere = m[1];
  }
  /* ── licences : « Matière (L2 parcours) — … » ou « Matière — L1 droit (semestre 1) » ── */
  else if (g === "licences") {
    const avantPar = titre.split(/\s+\(L\d|\s+\(Licence/i)[0];
    matiere = avantPar !== titre ? avantPar : titre.split(/\s+[—–]\s+/)[0];
    /* « Ingénierie : filtrage », « Ingénierie : capteurs » → « Ingénierie » */
    matiere = matiere.split(/\s+:\s+/)[0];
    const parc = titre.match(/\(L\d\s+([^)]*(?:\([^)]*\))?[^)]*)\)/);
    if (parc) {
      const op = parc[1].match(/\((?:option|parcours)\s+([^)]+)\)/i) || parc[1].match(/(?:option|parcours)\s+([^,)]+)/i);
      if (op) options = ["Parcours " + propre(op[1])];
    }
    if ((m = titre.match(/[—–]\s*L\d\s+[^—–(]*?\((?:option|parcours)\s+([^)]+)\)/i))) options = ["Parcours " + propre(m[1])];
  }
  /* ── service public, militaires (rapports) et le reste : « Matière — concours » ── */
  else {
    const parts = titre.split(/\s+[—–]\s+/);
    matiere = parts[0];
    if (g === "ecoles-du-service-public" && parts[1]) options = [majuscule(propre(parts[1].replace(/\(.*?\)/g, "")))];
    if (/^Rapport/i.test(matiere)) matiere = "Rapports du jury";
    if (/^Concours IRA/i.test(matiere)) { matiere = "Copies et sujets IRA"; options = ["Instituts régionaux d'administration"]; }
  }

  matiere = nettoyerMatiere(matiere) || "Autres sujets";
  if (/^E\d+$/.test(matiere) && e._nomEpreuve) { /* libellé gardé à part */ }
  return {
    matiere,
    nomEpreuve: e._nomEpreuve || "",
    options,
    epreuve: epreuveDe(e, matiere),
    semestre: semestreDe(titre + " " + niveau),
  };
}

/* année de cursus courte pour les boutons de choix */
function anneeCourte(anneeCursus) {
  const a = anneeCursus || "";
  let m;
  if ((m = a.match(/\(L([123])\)/))) return "L" + m[1];
  if (/L1 à L3/.test(a)) return "Licence (année non précisée)";
  return a;
}

/* Dans un même bouton, « Option A » et « Option A voitures particulières » sont la
   même option : on garde le libellé le plus complet, rangé par lettre. */
function unifierOptions(entrees) {
  const parBouton = new Map();
  entrees.forEach(e => (e.options || []).forEach(o => {
    const m = o.match(/^Option ([A-Z])\b/);
    if (!m) return;
    const k = e.g + "/" + e.f + "/" + m[1];
    const v = parBouton.get(k);
    if (!v || o.length > v.length) parBouton.set(k, o);
  }));
  entrees.forEach(e => {
    if (!e.options || !e.options.length) return;
    e.options = e.options.map(o => {
      const m = o.match(/^Option ([A-Z])\b/);
      return m ? parBouton.get(e.g + "/" + e.f + "/" + m[1]) || o : o;
    });
  });
  return entrees;
}

module.exports = { classer, anneeCourte, unifierOptions };
