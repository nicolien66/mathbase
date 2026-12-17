/* Polymathes — reorganise-pourcentages.js
   Réorganise les familles du chapitre « Pourcentages ».

   1. SUPPRIME :
        Pourcentage de tête
        Hausse puis baisse de 10 %

   2. RENOMME :
        Pourcentage d'une classe  →  Pourcentage d'une proportion

   ── CORRESPONDANCE DES LIBELLÉS ──────────────────────────────────────────
   Deux niveaux, comme pour les chapitres précédents :
     1. casse, accents, ponctuation et pluriels ignorés ;
     2. comparaison des MOTS PORTEURS DE SENS, articles et prépositions mis
        de côté, avec égalité de l'ensemble complet (jamais l'inclusion) pour
        qu'une famille voisine ne soit pas happée.
   Attention particulière au « 10 % » : le signe et l'espace disparaissent à
   la normalisation, et la migration de server.js a pu amputer le nombre
   final du libellé (« Hausse puis baisse de 10 % » → « Hausse puis baisse
   de »). Les deux graphies sont donc prévues.

   Sécurité : simulation par défaut, sauvegarde JSON avant écriture.

   Usage :
     $env:DATABASE_URL = "postgresql://..."
     node reorganise-pourcentages.js              # simulation
     node reorganise-pourcentages.js --libelles   # + libellés exacts
     node reorganise-pourcentages.js --execute
*/

const fs = require("fs");
const { Pool } = require("pg");

const EXECUTE = process.argv.includes("--execute");
if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const cle = t => String(t || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").map(m => m.replace(/s$/, "")).join(" ");
const VIDES = new Set(["le","la","l","un","une","de","du","d","en","et","sur","avec","a","au","aux","dan","pour","par"]);
const mots = t => new Set(cle(t).split(" ").filter(m => m && !VIDES.has(m)));
function memeEnsemble(a, b) {
  const A = mots(a), B = mots(b);
  if (A.size !== B.size) return false;
  for (const m of A) if (!B.has(m)) return false;
  return true;
}
function proximite(a, b) {
  const A = mots(a), B = mots(b);
  let c = 0; A.forEach(m => { if (B.has(m)) c++; });
  return c / Math.max(1, new Set([...A, ...B]).size);
}

/* ── Familles à supprimer ── */
const GROUPES_SUPPR = [
  { nom: "Pourcentage de tête", variantes: [
      "Pourcentage de tête", "Pourcentages de tête", "Le pourcentage de tête",
      "Calcul de pourcentage de tête", "Pourcentage mental" ] },
  { nom: "Hausse puis baisse de 10 %", variantes: [
      "Hausse puis baisse de 10 %", "Hausse puis baisse de 10%",
      "Hausse puis baisse de",              // libellé amputé par la migration
      "Hausse puis baisse", "Une hausse puis une baisse de 10 %" ] },
];

/* ── Renommages ── */
const RENOMMAGES = [
  { avant: ["Pourcentage d'une classe", "Le pourcentage d'une classe",
            "Pourcentages d'une classe", "Pourcentage dans une classe"],
    apres: "Pourcentage d'une proportion" },
];

const CLES_SUPPR = GROUPES_SUPPR.flatMap(g => g.variantes).map(cle);
const TOUS_SUPPR = GROUPES_SUPPR.flatMap(g => g.variantes);

function aSupprimer(f) {
  const k = cle(f);
  if (CLES_SUPPR.includes(k)) return true;
  return TOUS_SUPPR.some(n => memeEnsemble(n, f));
}
function nouveauNom(f) {
  const k = cle(f);
  for (const r of RENOMMAGES) {
    if (r.avant.some(n => cle(n) === k || memeEnsemble(n, f))) return r.apres;
  }
  return null;
}

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  const { rows } = await pool.query(
    `SELECT id, title, chapitre, famille FROM exercises
      WHERE chapitre ILIKE '%pourcentage%' ORDER BY id`);
  if (!rows.length) {
    console.log("Aucun exercice dans le chapitre « Pourcentages ».");
    await pool.end(); return;
  }
  console.log(`${rows.length} exercice(s) dans le chapitre.\n`);

  const avant = {};
  rows.forEach(r => { const f = r.famille || "(sans famille)"; avant[f] = (avant[f] || 0) + 1; });
  console.log("Familles avant :");
  console.table(Object.entries(avant).sort((a, b) => b[1] - a[1]).map(([famille, n]) => ({ famille, n })));

  const presents = [...new Set(rows.map(r => r.famille).filter(Boolean))];
  const attendus = GROUPES_SUPPR.map(g => ({ nom: g.nom, variantes: g.variantes }))
    .concat(RENOMMAGES.map(r => ({ nom: r.avant[0], variantes: r.avant })));
  const introuvables = attendus.filter(g =>
    !presents.some(n => g.variantes.some(v => cle(v) === cle(n) || memeEnsemble(v, n))));
  if (introuvables.length) {
    console.log("\n⚠ Familles demandées mais absentes du chapitre :");
    introuvables.forEach(g => {
      console.log("   · " + g.nom);
      presents.map(n => ({ n, p: proximite(g.nom, n) }))
        .filter(x => x.p >= 0.34).sort((a, b) => b.p - a.p).slice(0, 2)
        .forEach(x => console.log("       ressemble à « " + x.n + " » (" +
          Math.round(x.p * 100) + " %) — dites-le-moi si c'est la bonne"));
    });
  }

  if (process.argv.includes("--libelles")) {
    console.log("\nLibellés exacts présents en base :");
    presents.sort().forEach(n => console.log("   " + JSON.stringify(n)));
  }

  /* Les familles visées existent-elles ailleurs ? */
  const { rows: partout } = await pool.query(
    `SELECT chapitre, famille, count(*)::int AS n FROM exercises
      WHERE famille IS NOT NULL GROUP BY 1,2`);
  const ailleurs = partout.filter(r => !/pourcentage/i.test(r.chapitre || "") && aSupprimer(r.famille));
  if (ailleurs.length) {
    console.log("\n⚠ Familles demandées trouvées dans D'AUTRES chapitres :");
    console.table(ailleurs.map(r => ({ chapitre: r.chapitre, famille: r.famille, n: r.n })));
    console.log("  Ce script ne touche qu'au chapitre « Pourcentages ».");
  }

  const cibles = rows.filter(r => aSupprimer(r.famille));
  const aRenommer = rows.filter(r => !aSupprimer(r.famille) && nouveauNom(r.famille));

  console.log(`\n→ à supprimer : ${cibles.length} exercice(s)`);
  const parF = {}; cibles.forEach(r => { parF[r.famille] = (parF[r.famille] || 0) + 1; });
  Object.entries(parF).forEach(([f, n]) => console.log(`   · ${f} : ${n}`));

  console.log(`→ à renommer : ${aRenommer.length} exercice(s)`);
  const parR = {}; aRenommer.forEach(r => { parR[r.famille] = (parR[r.famille] || 0) + 1; });
  Object.entries(parR).forEach(([f, n]) =>
    console.log(`   · « ${f} » → « ${nouveauNom(f)} » : ${n}`));

  const apres = {};
  rows.forEach(r => {
    if (aSupprimer(r.famille)) return;
    const f = nouveauNom(r.famille) || r.famille || "(sans famille)";
    apres[f] = (apres[f] || 0) + 1;
  });
  console.log("\nFamilles après :");
  console.table(Object.entries(apres).sort((a, b) => b[1] - a[1]).map(([famille, n]) => ({ famille, n })));

  if (!EXECUTE) {
    console.log(`\n(simulation — ${cibles.length} suppression(s) et ${aRenommer.length} renommage(s) ; relancez avec --execute)`);
    await pool.end(); return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const nom = `pourcentages-avant-reorganisation-${stamp}.json`;
  fs.writeFileSync(nom, JSON.stringify(rows, null, 2), "utf8");
  console.log(`\nSauvegarde : ${nom}`);

  if (cibles.length) {
    const r = await pool.query("DELETE FROM exercises WHERE id = ANY($1)", [cibles.map(x => x.id)]);
    console.log(`${r.rowCount} exercice(s) supprimé(s)`);
  }
  for (const r of RENOMMAGES) {
    const ids = aRenommer.filter(x => nouveauNom(x.famille) === r.apres).map(x => x.id);
    if (!ids.length) continue;
    const q = await pool.query("UPDATE exercises SET famille = $1 WHERE id = ANY($2)", [r.apres, ids]);
    console.log(`${q.rowCount} exercice(s) → « ${r.apres} »`);
  }

  const { rows: bilan } = await pool.query(
    `SELECT COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS n
       FROM exercises WHERE chapitre ILIKE '%pourcentage%' GROUP BY 1 ORDER BY n DESC, famille`);
  console.log("\nFamilles après (base) :");
  console.table(bilan);
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
