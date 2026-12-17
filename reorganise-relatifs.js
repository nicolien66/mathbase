/* Polymathes — reorganise-relatifs.js
   Réorganise les familles du chapitre « Nombres relatifs ».

   1. SUPPRIME les exercices de cinq familles :
        Abscisses relatives
        Additionner deux nombres de même signe
        Additionner deux nombres de signes contraires
        Comparer deux relatifs
        Produits de décimaux relatifs

   2. FUSIONNE cinq groupes de familles :
        Calculer astucieusement + Somme de relatifs
          + Suite d'additions et de soustractions + Suite d'opérations
                                    → « Suite d'additions et de soustractions »
        Simplifier une soustraction + Transformer une soustraction
                                    → « Simplifier une opération »
        Distance entre deux points signes contraires
          + Distance entre deux points même signe
                                    → « Distance entre deux points »
        Priorité des relatifs + Quotient puis somme
                                    → « Priorité des relatifs »
        Produits de deux négatifs + Produits de signes contraires
                                    → « Produits de relatifs »

   Une famille n'étant qu'une valeur de colonne, celles qui se retrouvent
   sans exercice disparaissent d'elles-mêmes.

   La correspondance ignore la casse, les accents, la ponctuation et le
   singulier/pluriel, afin de retrouver les libellés quelle que soit leur
   graphie exacte en base.

   Sécurité : simulation par défaut, sauvegarde avant écriture. La
   suppression est définitive : la sauvegarde JSON est le seul recours.

   Usage (PowerShell) :
     $env:DATABASE_URL = "postgresql://..."
     node reorganise-relatifs.js              # simulation
     node reorganise-relatifs.js --execute    # applique
*/

const fs = require("fs");
const { Pool } = require("pg");

const EXECUTE = process.argv.includes("--execute");
if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

/* Comparaison souple : casse, accents, ponctuation et pluriels ignorés.
   « Produits de signes contraires » et « produit de signe contraire »
   donnent ainsi la même clé. */
const cle = t => String(t || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").map(m => m.replace(/s$/, "")).join(" ");

/* ── 1. Familles à supprimer ── */
const A_SUPPRIMER = [
  "Abscisses relatives",
  "Additionner deux nombres de même signe",
  "Additionner deux nombres de signes contraires",
  "Comparer deux relatifs",
  "Produits de décimaux relatifs",
];

/* ── 2. Fusions : { nom retenu, familles absorbées } ── */
const FUSIONS = [
  { cible: "Suite d'additions et de soustractions", sources: [
      "Calculer astucieusement",
      "Somme de relatifs",
      "Suite d'additions et de soustractions",
      "Suite d'opérations",
    ] },
  { cible: "Simplifier une opération", sources: [
      "Simplifier une soustraction",
      "Transformer une soustraction",
      "Simplifier une opération",
    ] },
  { cible: "Distance entre deux points", sources: [
      "Distance entre deux points signes contraires",
      "Distance entre deux points même signe",
    ] },
  { cible: "Priorité des relatifs", sources: [
      "Priorité des relatifs",
      "Quotient puis somme",
      /* Doublon constaté en base : deux familles pour la même notion. */
      "Priorités avec des relatifs",
    ] },
  { cible: "Produits de relatifs", sources: [
      "Produits de deux négatifs",
      "Produits de signes contraires",
    ] },
];

const CLES_SUPPR = A_SUPPRIMER.map(cle);
FUSIONS.forEach(f => { f._cles = f.sources.map(cle); });

/* Destination d'un exercice : null = à supprimer, chaîne = famille finale. */
function destination(famille) {
  const k = cle(famille);
  if (CLES_SUPPR.includes(k)) return null;
  const f = FUSIONS.find(x => x._cles.includes(k));
  return f ? f.cible : famille;
}

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  const { rows } = await pool.query(
    `SELECT id, title, chapitre, famille FROM exercises
      WHERE chapitre ILIKE '%relatif%' ORDER BY id`);
  if (!rows.length) {
    console.log("Aucun exercice dans le chapitre « Nombres relatifs ».");
    await pool.end(); return;
  }
  console.log(`${rows.length} exercice(s) dans le chapitre.\n`);

  const avant = {};
  rows.forEach(r => { const f = r.famille || "(sans famille)"; avant[f] = (avant[f] || 0) + 1; });
  console.log("Familles avant :");
  console.table(Object.entries(avant).sort((a, b) => b[1] - a[1])
    .map(([famille, n]) => ({ famille, n })));

  /* Contrôle : signaler les libellés demandés qui n'existent pas en base,
     pour qu'une faute de frappe ne passe pas pour un travail accompli. */
  const presentes = new Set(rows.map(r => cle(r.famille)));
  const introuvables = [...A_SUPPRIMER, ...FUSIONS.flatMap(f => f.sources)]
    .filter(nom => !presentes.has(cle(nom)));
  if (introuvables.length) {
    console.log("\n⚠ Familles demandées mais absentes du chapitre :");
    introuvables.forEach(n => console.log("   · " + n));
    console.log("  (vérifiez l'orthographe dans le tableau ci-dessus)");
  }

  const aSupprimer = rows.filter(r => destination(r.famille) === null);
  const aDeplacer  = rows.filter(r => {
    const d = destination(r.famille);
    return d !== null && d !== r.famille;
  });

  console.log(`\n→ à supprimer : ${aSupprimer.length} exercice(s)`);
  FUSIONS.forEach(f => {
    const n = rows.filter(r => f._cles.includes(cle(r.famille))).length;
    console.log(`→ « ${f.cible} » : ${n} exercice(s) regroupé(s)`);
  });

  /* Aperçu du résultat, en simulation comme avant écriture. */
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
  const nom = `relatifs-avant-reorganisation-${stamp}.json`;
  fs.writeFileSync(nom, JSON.stringify(rows, null, 2), "utf8");
  console.log(`\nSauvegarde : ${nom}`);

  if (aSupprimer.length) {
    const r = await pool.query("DELETE FROM exercises WHERE id = ANY($1)",
      [aSupprimer.map(x => x.id)]);
    console.log(`${r.rowCount} exercice(s) supprimé(s)`);
  }

  for (const f of FUSIONS) {
    const ids = rows.filter(r => f._cles.includes(cle(r.famille)) && r.famille !== f.cible)
                    .map(r => r.id);
    if (!ids.length) continue;
    const r = await pool.query("UPDATE exercises SET famille = $1 WHERE id = ANY($2)",
      [f.cible, ids]);
    console.log(`${r.rowCount} exercice(s) → « ${f.cible} »`);
  }

  const { rows: bilan } = await pool.query(
    `SELECT COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS n
       FROM exercises WHERE chapitre ILIKE '%relatif%'
      GROUP BY 1 ORDER BY n DESC`);
  console.log("\nFamilles après (base) :");
  console.table(bilan);
  console.log("Les familles devenues vides ont disparu (une famille n'existe " +
              "que par les exercices qui la portent).");

  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
