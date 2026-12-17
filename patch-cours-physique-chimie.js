/* POLYMATHES — patch-cours-physique-chimie.js
   Branche les cours animés de physique-chimie (fichier cours-physique-chimie.js)
   sur la page cours.html.

   Trois modifications, toutes réversibles :

     1. chargement du fichier de leçons, juste après matiere.js ;
     2. l'état vide « les cours arrivent » ne s'affiche plus que si la matière
        n'a AUCUNE leçon enregistrée — la physique-chimie en a désormais ;
     3. après la génération des cours de maths, si la matière courante possède
        sa propre banque, elle remplace LESSONS et BRANCHES.

   Le point 3 procède par mutation (length = 0 puis push) et non par
   réaffectation : LESSONS et BRANCHES sont des `const` dans cours.html.

   Une sauvegarde horodatée est écrite à côté du fichier avant toute écriture.

   Usage :
     node patch-cours-physique-chimie.js              # simulation
     node patch-cours-physique-chimie.js --execute    # applique
   Options : --fichier "chemin/cours.html"
*/
"use strict";
const fs = require("fs"), path = require("path");

const ARGS = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const gv = (n, d) => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] && !ARGS[i + 1].startsWith("--") ? ARGS[i + 1] : d; };

/* ── Localiser cours.html ── */
function cherche(r, c, p = 0) {
  if (p > 4) return [];
  let o = [], e;
  try { e = fs.readdirSync(r, { withFileTypes: true }); } catch (x) { return []; }
  for (const t of e) {
    if (t.name === "node_modules" || t.name.startsWith(".")) continue;
    const q = path.join(r, t.name);
    if (t.isFile() && t.name === c) o.push(q);
    else if (t.isDirectory()) o = o.concat(cherche(q, c, p + 1));
  }
  return o;
}
let cible = gv("--fichier", "cours.html");
if (!fs.existsSync(cible)) {
  const t = cherche(process.cwd(), "cours.html");
  if (t.length === 1) { cible = t[0]; console.log(`cours.html localisé : ${cible}\n`); }
  else if (t.length > 1) {
    console.error("✗ Plusieurs cours.html — précisez avec --fichier :");
    t.forEach(f => console.error("   " + f)); process.exit(1);
  } else { console.error(`✗ cours.html introuvable sous ${process.cwd()}.`); process.exit(1); }
}

const avant = fs.readFileSync(cible, "utf8");
console.log(`Fichier : ${path.resolve(cible)} (${avant.length} caractères)\n`);
if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

/* Le fichier de leçons doit être déployé à côté de cours.html. */
const voisin = path.join(path.dirname(path.resolve(cible)), "cours-physique-chimie.js");
if (!fs.existsSync(voisin)) {
  console.log("⚠  cours-physique-chimie.js n'est pas encore à côté de cours.html.");
  console.log("   Le patch peut être appliqué, mais copiez le fichier avant de tester.\n");
}

let src = avant;
const etapes = [];
let dejaFait = 0;

/* ── 1. Charger le fichier de leçons ────────────────────────────────── */
const ANCRE_SCRIPT = '<script src="matiere.js"></script>';
const AJOUT_SCRIPT = ANCRE_SCRIPT + '\n<script src="cours-physique-chimie.js"></script>';
if (src.includes('cours-physique-chimie.js')) {
  dejaFait++;
  console.log("· 1/3  le fichier de leçons est déjà chargé.");
} else if (src.includes(ANCRE_SCRIPT)) {
  src = src.replace(ANCRE_SCRIPT, AJOUT_SCRIPT);
  etapes.push("chargement de cours-physique-chimie.js ajouté après matiere.js");
} else {
  console.error("✗ 1/3  balise <script src=\"matiere.js\"> introuvable : patch interrompu.");
  process.exit(1);
}

/* ── 2. N'afficher l'état vide que si la matière n'a pas de leçons ──── */
const ANCIEN_VIDE = `if (window.MB_MAT && !MB_MAT.estMaths()) {
  document.querySelector('.page-eyebrow').textContent = 'Cours animés · ' + MB_MAT.nom;
  document.getElementById('filter-bar').remove();
  MB_MAT.etatVide('#lesson-host', 'Les cours animés de ' + MB_MAT.nom + ' arrivent',
    "Aucune animation n'est encore enregistrée pour cette matière.");
  window.MB_SANS_COURS = true;
}`;
const NOUVEAU_VIDE = `if (window.MB_MAT && !MB_MAT.estMaths()) {
  document.querySelector('.page-eyebrow').textContent = 'Cours animés · ' + MB_MAT.nom;
  /* Une matière peut apporter sa propre banque de cours animés (voir
     cours-physique-chimie.js). Sans banque, la page reste un état vide. */
  const banque = (window.COURS_PAR_MATIERE || {})[MB_MAT.id];
  if (!banque || !banque.lecons || !banque.lecons.length) {
    document.getElementById('filter-bar').remove();
    MB_MAT.etatVide('#lesson-host', 'Les cours animés de ' + MB_MAT.nom + ' arrivent',
      "Aucune animation n'est encore enregistrée pour cette matière.");
    window.MB_SANS_COURS = true;
  }
}`;
if (src.includes('COURS_PAR_MATIERE || {})[MB_MAT.id]')) {
  dejaFait++;
  console.log("· 2/3  l'état vide tient déjà compte des autres matières.");
} else if (src.includes(ANCIEN_VIDE)) {
  src = src.replace(ANCIEN_VIDE, NOUVEAU_VIDE);
  etapes.push("état vide conditionné à l'absence de leçons pour la matière");
} else {
  console.error("✗ 2/3  le bloc d'état vide n'a pas la forme attendue : patch interrompu.");
  console.error("   (cours.html a peut-être déjà été modifié à la main.)");
  process.exit(1);
}

/* ── 3. Substituer la banque de leçons de la matière ────────────────── */
const ANCRE_GEN = "CHAPTERS.forEach((c, i) => LESSONS.push(makeExplainer(c, i)));";
const SUBSTITUTION = ANCRE_GEN + `

/* ── Matière autre que les mathématiques ───────────────────────────────
   Les leçons ci-dessus sont celles des maths. Si la matière courante
   apporte sa propre banque, elle s'y substitue entièrement : on ne veut
   pas voir Pythagore dans l'espace physique-chimie.
   LESSONS et BRANCHES sont des const : on les vide et on les remplit,
   plutôt que de les réaffecter. */
(function remplacerBanqueMatiere() {
  if (!window.MB_MAT || MB_MAT.estMaths()) return;
  const banque = (window.COURS_PAR_MATIERE || {})[MB_MAT.id];
  if (!banque || !banque.lecons || !banque.lecons.length) return;
  LESSONS.length = 0;
  banque.lecons.forEach(l => LESSONS.push(l));
  if (banque.branches && banque.branches.length) {
    BRANCHES.length = 0;
    banque.branches.forEach(b => BRANCHES.push(b));
  }
  window.MB_SANS_COURS = false;
})();`;
if (src.includes('remplacerBanqueMatiere')) {
  dejaFait++;
  console.log("· 3/3  la substitution de banque est déjà en place.");
} else if (src.includes(ANCRE_GEN)) {
  src = src.replace(ANCRE_GEN, SUBSTITUTION);
  etapes.push("substitution de LESSONS / BRANCHES pour les matières non mathématiques");
} else {
  console.error("✗ 3/3  la ligne de génération des cours de maths est introuvable : patch interrompu.");
  process.exit(1);
}

/* ── Compte rendu ── */
if (!etapes.length) {
  console.log(`\nRien à faire : les ${dejaFait} modifications sont déjà présentes.`);
  process.exit(0);
}
console.log("\nModifications :");
etapes.forEach(e => console.log("  · " + e));
console.log(`\n${avant.length} → ${src.length} caractères (+${src.length - avant.length}).`);

if (!EXECUTE) {
  console.log("\nSimulation terminée. Relancez avec --execute pour écrire le fichier.");
  process.exit(0);
}

const horodatage = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const sauvegarde = cible.replace(/\.html$/, "_html") + ".avant-cours-pc-" + horodatage;
fs.writeFileSync(sauvegarde, avant, "utf8");
fs.writeFileSync(cible, src, "utf8");
console.log(`\n✓ cours.html modifié.`);
console.log(`✓ sauvegarde : ${path.basename(sauvegarde)}`);
console.log("\nÀ ne pas oublier : copier cours-physique-chimie.js dans le même dossier (public/).");
