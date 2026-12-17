/* Polymathes — reorganise-proportionnalite.js
   Supprime six familles du chapitre « Proportionnalité ».

   Familles visées :
        Coefficient de proportionnalité
        Convertir m/s en km/h
        La règle de trois
        Le retour à l'unité
        Reconnaître un tableau de proportionnalité
        Utiliser une échelle

   Aucune fusion : ce script ne fait que supprimer. Une famille n'étant
   qu'une valeur de colonne, celles qui se vident disparaissent d'elles-mêmes.

   ── CORRESPONDANCE DES LIBELLÉS ──────────────────────────────────────────
   Deux niveaux, mis au point sur les chapitres précédents :
     1. casse, accents, ponctuation et pluriels ignorés ;
     2. comparaison des MOTS PORTEURS DE SENS, articles et prépositions mis
        de côté — « La règle de trois » et « Règle de trois » sont alors
        identiques. L'égalité porte sur l'ensemble complet des mots, jamais
        l'inclusion, pour qu'une famille voisine plus longue ne soit jamais
        happée par erreur.
   Ce qui n'est pas retrouvé est signalé, avec le libellé de la base qui s'en
   rapproche le plus.

   Sécurité : simulation par défaut, sauvegarde JSON avant écriture. La
   suppression est DÉFINITIVE : cette sauvegarde est le seul recours.

   Usage (PowerShell) :
     $env:DATABASE_URL = "postgresql://..."
     node reorganise-proportionnalite.js              # simulation
     node reorganise-proportionnalite.js --libelles   # + libellés exacts
     node reorganise-proportionnalite.js --execute    # applique
*/

const fs = require("fs");
const { Pool } = require("pg");

const EXECUTE = process.argv.includes("--execute");
if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

/* ── Niveau 1 : normalisation ── */
const cle = t => String(t || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").map(m => m.replace(/s$/, "")).join(" ");

/* ── Niveau 2 : mots porteurs de sens ── */
const VIDES = new Set(["le", "la", "l", "un", "une", "de", "du", "d", "en", "et",
                       "sur", "avec", "a", "au", "aux", "dan", "pour", "par"]);
const mots = t => new Set(cle(t).split(" ").filter(m => m && !VIDES.has(m)));
function memeEnsemble(a, b) {
  const A = mots(a), B = mots(b);
  if (A.size !== B.size) return false;
  for (const m of A) if (!B.has(m)) return false;
  return true;
}
function proximite(a, b) {
  const A = mots(a), B = mots(b);
  let communs = 0; A.forEach(m => { if (B.has(m)) communs++; });
  return communs / Math.max(1, new Set([...A, ...B]).size);
}

/* ── Familles à supprimer, avec leurs graphies plausibles ── */
const GROUPES = [
  { nom: "Coefficient de proportionnalité", variantes: [
      "Coefficient de proportionnalité", "Le coefficient de proportionnalité",
      "Coefficients de proportionnalité", "Trouver le coefficient de proportionnalité" ] },
  { nom: "Convertir m/s en km/h", variantes: [
      "Convertir m/s en km/h", "Convertir des m/s en km/h",
      "Convertir m.s en km.h", "Conversion m/s km/h", "Convertir m/s et km/h" ] },
  { nom: "La règle de trois", variantes: [
      "La règle de trois", "Règle de trois", "La règle de 3", "Règle de 3" ] },
  { nom: "Le retour à l'unité", variantes: [
      "Le retour à l'unité", "Retour à l'unité", "Le passage à l'unité", "Passage à l'unité" ] },
  { nom: "Reconnaître un tableau de proportionnalité", variantes: [
      "Reconnaître un tableau de proportionnalité", "Reconnaitre un tableau de proportionnalité",
      "Reconnaître un tableau", "Tableau de proportionnalité",
      "Reconnaître une situation de proportionnalité" ] },
  { nom: "Utiliser une échelle", variantes: [
      "Utiliser une échelle", "Les échelles", "Échelle", "Utiliser les échelles",
      "Calculer avec une échelle" ] },
];

const A_SUPPRIMER = GROUPES.flatMap(g => g.variantes);
const CLES_SUPPR = A_SUPPRIMER.map(cle);

/* true si l'exercice doit être supprimé. */
function aSupprimer(famille) {
  const k = cle(famille);
  if (CLES_SUPPR.includes(k)) return true;
  return A_SUPPRIMER.some(n => memeEnsemble(n, famille));
}

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  const { rows } = await pool.query(
    `SELECT id, title, chapitre, famille FROM exercises
      WHERE chapitre ILIKE '%proportionnalit%' ORDER BY id`);
  if (!rows.length) {
    console.log("Aucun exercice dans le chapitre « Proportionnalité ».");
    await pool.end(); return;
  }
  console.log(`${rows.length} exercice(s) dans le chapitre.\n`);

  const avant = {};
  rows.forEach(r => { const f = r.famille || "(sans famille)"; avant[f] = (avant[f] || 0) + 1; });
  console.log("Familles avant :");
  console.table(Object.entries(avant).sort((a, b) => b[1] - a[1])
    .map(([famille, n]) => ({ famille, n })));

  /* Contrôle : chaque famille demandée a-t-elle été retrouvée ? */
  const presentesNoms = [...new Set(rows.map(r => r.famille).filter(Boolean))];
  const introuvables = GROUPES.filter(g =>
    !presentesNoms.some(n => g.variantes.some(v => cle(v) === cle(n) || memeEnsemble(v, n))));
  if (introuvables.length) {
    console.log("\n⚠ Familles demandées mais absentes du chapitre :");
    introuvables.forEach(g => {
      console.log("   · " + g.nom);
      const proches = presentesNoms
        .map(n => ({ n, p: proximite(g.nom, n) }))
        .filter(x => x.p >= 0.34)
        .sort((a, b) => b.p - a.p).slice(0, 2);
      proches.forEach(x => console.log("       ressemble à « " + x.n +
        " » (" + Math.round(x.p * 100) + " %) — dites-le-moi si c'est la bonne"));
    });
  }

  if (process.argv.includes("--libelles")) {
    console.log("\nLibellés exacts présents en base :");
    presentesNoms.sort().forEach(n => console.log("   " + JSON.stringify(n)));
  }

  /* Les familles visées sont peut-être aussi rangées ailleurs. */
  const { rows: partout } = await pool.query(
    `SELECT chapitre, famille, count(*)::int AS n FROM exercises
      WHERE famille IS NOT NULL GROUP BY 1,2`);
  const ailleurs = partout.filter(r =>
    !/proportionnalit/i.test(r.chapitre || "") && aSupprimer(r.famille));
  if (ailleurs.length) {
    console.log("\n⚠ Familles demandées trouvées dans D'AUTRES chapitres :");
    console.table(ailleurs.map(r => ({ chapitre: r.chapitre, famille: r.famille, n: r.n })));
    console.log("  Ce script ne touche qu'au chapitre « Proportionnalité ».");
    console.log("  Dites-moi si ces exercices doivent être supprimés eux aussi.");
  }

  const cibles = rows.filter(r => aSupprimer(r.famille));
  const parFam = {};
  cibles.forEach(r => { parFam[r.famille] = (parFam[r.famille] || 0) + 1; });

  console.log(`\n→ à supprimer : ${cibles.length} exercice(s) sur ${rows.length}`);
  Object.entries(parFam).sort((a, b) => b[1] - a[1])
    .forEach(([f, n]) => console.log(`   · ${f} : ${n}`));

  const restant = rows.length - cibles.length;
  console.log(`→ il restera : ${restant} exercice(s) dans le chapitre`);
  if (restant === 0) {
    console.log("\n⚠ ATTENTION : le chapitre serait entièrement vidé.");
    console.log("  Vérifiez que c'est bien l'intention avant d'exécuter.");
  }

  const apres = {};
  rows.forEach(r => {
    if (aSupprimer(r.famille)) return;
    const f = r.famille || "(sans famille)";
    apres[f] = (apres[f] || 0) + 1;
  });
  console.log("\nFamilles après :");
  console.table(Object.entries(apres).sort((a, b) => b[1] - a[1])
    .map(([famille, n]) => ({ famille, n })));

  if (!EXECUTE) {
    console.log(`\n(simulation — ${cibles.length} suppression(s) en attente ; relancez avec --execute)`);
    await pool.end(); return;
  }
  if (!cibles.length) { console.log("\nRien à supprimer."); await pool.end(); return; }

  /* Sauvegarde AVANT écriture : la suppression est irréversible. */
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const nom = `proportionnalite-avant-suppression-${stamp}.json`;
  fs.writeFileSync(nom, JSON.stringify(rows, null, 2), "utf8");
  console.log(`\nSauvegarde : ${nom}`);

  const r = await pool.query("DELETE FROM exercises WHERE id = ANY($1)",
    [cibles.map(x => x.id)]);
  console.log(`${r.rowCount} exercice(s) supprimé(s)`);

  const { rows: bilan } = await pool.query(
    `SELECT COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS n
       FROM exercises WHERE chapitre ILIKE '%proportionnalit%'
      GROUP BY 1 ORDER BY n DESC, famille`);
  console.log("\nFamilles après (base) :");
  console.table(bilan);
  console.log("Les familles devenues vides ont disparu (une famille n'existe " +
              "que par les exercices qui la portent).");

  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
