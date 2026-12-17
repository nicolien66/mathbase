/* Polymathes — reorganise-puissances.js
   Réorganise les familles du chapitre « Puissances ».

   1. SUPPRIME les exercices de sept familles :
        Écriture scientifique
        Comparer en écriture scientifique
        Produits en écriture scientifique
        Quotients en écriture scientifique
        (−6)² ou −6²
        Écritures décimales
        Priorités avec les puissances

   2. FUSIONNE deux groupes :
        Formules sur les puissances de 10
          + Produits et quotients de puissances de 10
                              → « Produit et quotient de puissances »
        Le signe d'une puissance + Puissances d'un nombre négatif
                              → « Puissances et parenthèses »

   Une famille n'étant qu'une valeur de colonne, celles qui se retrouvent
   sans exercice disparaissent d'elles-mêmes.

   La correspondance ignore la casse, les accents, la ponctuation et le
   singulier/pluriel. Plusieurs graphies sont prévues pour chaque libellé
   (le signe « moins » typographique − et le tiret -, « de 10 » présent ou
   non), car l'expérience montre qu'un simple article suffit à faire échouer
   une correspondance. Ce qui n'est pas retrouvé est signalé explicitement.

   Sécurité : simulation par défaut, sauvegarde avant écriture. La
   suppression est définitive : la sauvegarde JSON est le seul recours.

   Usage (PowerShell) :
     $env:DATABASE_URL = "postgresql://..."
     node reorganise-puissances.js              # simulation
     node reorganise-puissances.js --execute    # applique
*/

const fs = require("fs");
const { Pool } = require("pg");

const EXECUTE = process.argv.includes("--execute");
if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

/* ── CORRESPONDANCE DES LIBELLÉS ──────────────────────────────────────────
   Premier niveau : casse, accents, ponctuation et pluriels ignorés.        */
const cle = t => String(t || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").map(m => m.replace(/s$/, "")).join(" ");

/* Second niveau : on compare les MOTS PORTEURS DE SENS, en ignorant les
   articles et prépositions. « Les formules sur les puissances de 10 » et
   « Formules puissances 10 » donnent alors le même ensemble.
   L'égalité est exigée sur l'ensemble complet — pas l'inclusion — pour que
   « Puissances de 10 » ne soit jamais confondue avec une famille plus
   longue qui la contiendrait. */
const VIDES = new Set(["le", "la", "l", "un", "une", "de", "du", "d", "en", "et",
                       "sur", "avec", "a", "au", "aux", "dan", "pour", "par"]);
function mots(t) {
  return new Set(cle(t).split(" ").filter(m => m && !VIDES.has(m)));
}
const memeEnsemble = (a, b) => {
  const A = mots(a), B = mots(b);
  if (A.size !== B.size) return false;
  for (const m of A) if (!B.has(m)) return false;
  return true;
};
/* Proximité, uniquement pour signaler les quasi-correspondances à l'écran. */
function proximite(a, b) {
  const A = mots(a), B = mots(b);
  let communs = 0; A.forEach(m => { if (B.has(m)) communs++; });
  return communs / Math.max(1, new Set([...A, ...B]).size);
}

/* ── 1. Familles à supprimer (avec leurs graphies possibles) ── */
const A_SUPPRIMER = [
  "Écriture scientifique",
  "Écritures scientifiques",
  "Comparer en écriture scientifique",
  "Comparer des écritures scientifiques",
  "Produits en écriture scientifique",
  "Produit en écriture scientifique",
  "Quotients en écriture scientifique",
  "Quotient en écriture scientifique",
  "(−6)² ou −6²",
  "(-6)² ou -6²",
  "(−6)^2 ou −6^2",
  "Écritures décimales",
  "Écriture décimale",
  "Priorités avec les puissances",
  "Priorité avec les puissances",
  "Priorités avec des puissances",
];

/* ── 2. Fusions : { nom retenu, familles absorbées } ── */
const FUSIONS = [
  { cible: "Produit et quotient de puissances", sources: [
      "Formules sur les puissances de 10",
      "Formules sur les puissances",
      "Produits et quotients de puissances de 10",
      "Produits et quotients de puissances",
      "Produit et quotient de puissances de 10",
      "Produit et quotient de puissances",
    ] },
  { cible: "Puissances et parenthèses", sources: [
      "Le signe d'une puissance",
      "Signe d'une puissance",
      "Puissances d'un nombre négatif",
      "Puissance d'un nombre négatif",
      "Puissances et parenthèses",
    ] },
];

const CLES_SUPPR = A_SUPPRIMER.map(cle);
FUSIONS.forEach(f => { f._cles = f.sources.map(cle); });

/* Destination d'un exercice : null = à supprimer, chaîne = famille finale. */
function destination(famille) {
  const k = cle(famille);
  /* 1er niveau : correspondance exacte après normalisation. */
  if (CLES_SUPPR.includes(k)) return null;
  let f = FUSIONS.find(x => x._cles.includes(k));
  if (f) return f.cible;
  /* 2e niveau : mêmes mots porteurs de sens, articles ignorés. */
  if (A_SUPPRIMER.some(n => memeEnsemble(n, famille))) return null;
  f = FUSIONS.find(x => x.sources.some(n => memeEnsemble(n, famille)));
  return f ? f.cible : famille;
}

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  const { rows } = await pool.query(
    `SELECT id, title, chapitre, famille FROM exercises
      WHERE chapitre ILIKE '%puissance%' ORDER BY id`);
  if (!rows.length) {
    console.log("Aucun exercice dans le chapitre « Puissances ».");
    await pool.end(); return;
  }
  console.log(`${rows.length} exercice(s) dans le chapitre.\n`);

  const avant = {};
  rows.forEach(r => { const f = r.famille || "(sans famille)"; avant[f] = (avant[f] || 0) + 1; });
  console.log("Familles avant :");
  console.table(Object.entries(avant).sort((a, b) => b[1] - a[1])
    .map(([famille, n]) => ({ famille, n })));

  /* Contrôle : les familles demandées existent-elles vraiment ?
     On ne signale une absence que si AUCUNE graphie du groupe n'a été
     trouvée, pour ne pas alarmer sur des variantes prévues par précaution. */
  const presentes = new Set(rows.map(r => cle(r.famille)));
  const groupes = [
    { nom: "Écriture scientifique", cles: ["Écriture scientifique", "Écritures scientifiques"] },
    { nom: "Comparer en écriture scientifique", cles: ["Comparer en écriture scientifique", "Comparer des écritures scientifiques"] },
    { nom: "Produits en écriture scientifique", cles: ["Produits en écriture scientifique", "Produit en écriture scientifique"] },
    { nom: "Quotients en écriture scientifique", cles: ["Quotients en écriture scientifique", "Quotient en écriture scientifique"] },
    { nom: "(−6)² ou −6²", cles: ["(−6)² ou −6²", "(-6)² ou -6²", "(−6)^2 ou −6^2"] },
    { nom: "Écritures décimales", cles: ["Écritures décimales", "Écriture décimale"] },
    { nom: "Priorités avec les puissances", cles: ["Priorités avec les puissances", "Priorité avec les puissances", "Priorités avec des puissances"] },
    { nom: "Formules sur les puissances de 10", cles: ["Formules sur les puissances de 10", "Formules sur les puissances"] },
    { nom: "Produits et quotients de puissances de 10", cles: ["Produits et quotients de puissances de 10", "Produits et quotients de puissances"] },
    { nom: "Le signe d'une puissance", cles: ["Le signe d'une puissance", "Signe d'une puissance"] },
    { nom: "Puissances d'un nombre négatif", cles: ["Puissances d'un nombre négatif", "Puissance d'un nombre négatif"] },
  ];
  const introuvables = groupes.filter(g => !g.cles.some(c => presentes.has(cle(c))));
  if (introuvables.length) {
    console.log("\n⚠ Familles demandées mais absentes du chapitre :");
    const presentesNoms = [...new Set(rows.map(r => r.famille).filter(Boolean))];
    introuvables.forEach(g => {
      console.log("   · " + g.nom);
      /* On propose le libellé de la base qui s'en rapproche le plus : c'est
         presque toujours la famille visée, à un mot près. */
      const proches = presentesNoms
        .map(n => ({ n, p: proximite(g.nom, n) }))
        .filter(x => x.p >= 0.34)
        .sort((a, b) => b.p - a.p).slice(0, 2);
      proches.forEach(x => console.log("       ressemble à « " + x.n +
        " » (" + Math.round(x.p * 100) + " %) — dites-le-moi si c'est la bonne"));
    });
  }

  /* Aide au diagnostic : la liste brute des familles, prête à être recopiée. */
  if (process.argv.includes("--libelles")) {
    console.log("\nLibellés exacts présents en base :");
    [...new Set(rows.map(r => r.famille).filter(Boolean))].sort()
      .forEach(n => console.log("   " + JSON.stringify(n)));
  }

  /* Les familles à supprimer sont peut-être rangées sous un autre chapitre :
     on regarde dans toute la base avant de conclure qu'elles n'existent pas. */
  const { rows: partout } = await pool.query(
    `SELECT chapitre, famille, count(*)::int AS n FROM exercises
      WHERE famille IS NOT NULL GROUP BY 1,2`);
  const ailleurs = partout.filter(r =>
    !/puissance/i.test(r.chapitre || "") && destination(r.famille) === null);
  if (ailleurs.length) {
    console.log("\n⚠ Familles demandées trouvées dans D'AUTRES chapitres :");
    console.table(ailleurs.map(r => ({ chapitre: r.chapitre, famille: r.famille, n: r.n })));
    console.log("  Ce script ne touche qu'au chapitre « Puissances ». Dites-moi si");
    console.log("  ces exercices doivent être supprimés eux aussi.");
  }

  const aSupprimer = rows.filter(r => destination(r.famille) === null);
  const aDeplacer  = rows.filter(r => {
    const d = destination(r.famille);
    return d !== null && d !== r.famille;
  });

  console.log(`\n→ à supprimer : ${aSupprimer.length} exercice(s)`);
  if (aSupprimer.length) {
    const parFam = {};
    aSupprimer.forEach(r => { parFam[r.famille] = (parFam[r.famille] || 0) + 1; });
    Object.entries(parFam).forEach(([f, n]) => console.log(`   · ${f} : ${n}`));
  }
  FUSIONS.forEach(f => {
    /* On compte par DESTINATION, pas par correspondance de premier niveau :
       sinon les familles reconnues par comparaison des mots porteurs de sens
       n'étaient pas comptabilisées et la ligne affichait 0 à tort. */
    const membres = rows.filter(r => destination(r.famille) === f.cible);
    const origines = [...new Set(membres.map(r => r.famille))];
    console.log(`→ « ${f.cible} » : ${membres.length} exercice(s) regroupé(s)`);
    origines.filter(o => o !== f.cible)
      .forEach(o => console.log(`     ← « ${o} »`));
  });

  const apres = {};
  rows.forEach(r => {
    const d = destination(r.famille);
    if (d === null) return;
    const f = d || "(sans famille)";
    apres[f] = (apres[f] || 0) + 1;
  });
  console.log("\nFamilles après :");
  console.table(Object.entries(apres).sort((a, b) => b[1] - a[1])
    .map(([famille, n]) => ({ famille, n })));

  if (!EXECUTE) {
    console.log(`\n(simulation — ${aSupprimer.length} suppression(s) et ` +
                `${aDeplacer.length} déplacement(s) en attente ; relancez avec --execute)`);
    await pool.end(); return;
  }

  /* Sauvegarde AVANT toute écriture : la suppression est irréversible. */
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const nom = `puissances-avant-reorganisation-${stamp}.json`;
  fs.writeFileSync(nom, JSON.stringify(rows, null, 2), "utf8");
  console.log(`\nSauvegarde : ${nom}`);

  if (aSupprimer.length) {
    const r = await pool.query("DELETE FROM exercises WHERE id = ANY($1)",
      [aSupprimer.map(x => x.id)]);
    console.log(`${r.rowCount} exercice(s) supprimé(s)`);
  }

  for (const f of FUSIONS) {
    const ids = rows.filter(r => destination(r.famille) === f.cible && r.famille !== f.cible)
                    .map(r => r.id);
    if (!ids.length) continue;
    const r = await pool.query("UPDATE exercises SET famille = $1 WHERE id = ANY($2)",
      [f.cible, ids]);
    console.log(`${r.rowCount} exercice(s) → « ${f.cible} »`);
  }

  const { rows: bilan } = await pool.query(
    `SELECT COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS n
       FROM exercises WHERE chapitre ILIKE '%puissance%'
      GROUP BY 1 ORDER BY n DESC, famille`);
  console.log("\nFamilles après (base) :");
  console.table(bilan);
  console.log("Les familles devenues vides ont disparu (une famille n'existe " +
              "que par les exercices qui la portent).");

  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
