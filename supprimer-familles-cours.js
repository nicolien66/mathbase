/* ═══════════════════════════════════════════════════════════════════════════
   POLYMATHES — supprimer-familles-cours.js

   Supprime, en mathématiques, les familles d'exercices de type « cours » —
   ces séries d'une trentaine de questions de cours qui se sont glissées dans
   certains chapitres à côté des vrais exercices.

   Le libellé exact n'est pas deviné : le script cherche en base toutes les
   familles dont le nom évoque le cours, les affiche chapitre par chapitre
   avec leur effectif et un énoncé témoin, et ne supprime qu'ensuite. C'est
   la seule manière sûre de procéder, « Cours », « Questions de cours » et
   « cours » pouvant coexister.

   ── SÉCURITÉ ──────────────────────────────────────────────────────────────
   Par défaut : n'écrit RIEN, se contente de lister. La suppression exige
   --supprimer et sauvegarde d'abord les exercices visés dans un fichier JSON
   qui permet de les réinsérer.

   ── USAGE (PowerShell) ────────────────────────────────────────────────────
     node supprimer-familles-cours.js                 # liste
     node supprimer-familles-cours.js --supprimer     # supprime
     node supprimer-familles-cours.js --motif "cours" # affine la recherche
     node supprimer-familles-cours.js --matiere toutes
*/

"use strict";
const fs = require("fs");
const { Pool } = require("pg");

const ARGS      = process.argv.slice(2);
const SUPPRIMER = ARGS.includes("--supprimer");
const iMotif    = ARGS.indexOf("--motif");
const MOTIF     = iMotif !== -1 ? ARGS[iMotif + 1] : "cours";
const iMat      = ARGS.indexOf("--matiere");
const MATIERE   = iMat !== -1 ? ARGS[iMat + 1] : "mathematiques";

if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL,
                        ssl: { rejectUnauthorized: false } });

/* Une famille « cours » est reconnue au mot lui-même, pas à une égalité
   stricte : selon la façon dont elles ont été créées, on trouve « Cours »,
   « Questions de cours » ou « Cours - définitions ». En revanche on écarte
   ce qui contient « cours » par accident, comme « Parcours » ou « Concours »,
   d'où la frontière de mot. */
const REGEX = "(^|[^a-zà-ÿ])" + MOTIF + "([^a-zà-ÿ]|$)";

(async () => {
  const filtreMat = MATIERE === "toutes" ? "" : "AND coalesce(matiere,'mathematiques') = $2";
  const params = MATIERE === "toutes" ? [REGEX] : [REGEX, MATIERE];

  const { rows } = await pool.query(
    `SELECT id, title, content, chapitre, famille, classe, matiere
       FROM exercises
      WHERE famille IS NOT NULL AND famille ~* $1 ${filtreMat}
      ORDER BY chapitre, famille, id`, params);

  if (!rows.length) {
    console.log("Aucune famille contenant « " + MOTIF + " » en "
      + (MATIERE === "toutes" ? "toutes matières" : MATIERE) + ".");
    await pool.end();
    return;
  }

  /* Regroupement chapitre → famille, pour que la décision se prenne sur des
     effectifs et un énoncé, pas sur un simple libellé. */
  const parChapitre = new Map();
  for (const r of rows) {
    const ch = r.chapitre || "(sans chapitre)";
    if (!parChapitre.has(ch)) parChapitre.set(ch, new Map());
    const fam = parChapitre.get(ch);
    const f = r.famille;
    if (!fam.has(f)) fam.set(f, []);
    fam.get(f).push(r);
  }

  console.log("Matière : " + (MATIERE === "toutes" ? "toutes" : MATIERE)
    + "   |   motif : « " + MOTIF + " »");
  console.log("Exercices concernés : " + rows.length
    + "   dans " + parChapitre.size + " chapitre(s)\n");

  for (const [ch, familles] of parChapitre) {
    console.log("▤ " + ch);
    for (const [f, items] of familles) {
      const temoin = String(items[0].content || items[0].title || "")
        .replace(/\s+/g, " ").trim().slice(0, 90);
      console.log("   « " + f + " »  —  " + items.length + " exercice(s)");
      console.log("     témoin : " + temoin);
    }
  }

  /* Les signalements pointent vers les exercices : on prévient plutôt que de
     laisser des références orphelines s'accumuler en silence. */
  const ids = rows.map(r => r.id);
  const { rows: sig } = await pool.query(
    "SELECT count(*)::int AS n FROM signalements WHERE exercise_id = ANY($1::int[])", [ids]);
  if (sig[0].n) console.log("\n⚠ " + sig[0].n + " signalement(s) visent ces exercices ; ils seront détachés.");

  if (!SUPPRIMER) {
    console.log("\n─────────────────────────────────────────");
    console.log("  Rien n'a été supprimé.");
    console.log("  Relance avec --supprimer pour agir.");
    console.log("─────────────────────────────────────────");
    await pool.end();
    return;
  }

  const horodatage = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const nom = "sauvegarde-exercices-cours-" + horodatage + ".json";
  fs.writeFileSync(nom, JSON.stringify(rows, null, 2), "utf8");
  console.log("\n✓ Sauvegarde : " + nom
    + "  (" + Math.round(fs.statSync(nom).size / 1024) + " Ko)");

  await pool.query("UPDATE signalements SET exercise_id = NULL WHERE exercise_id = ANY($1::int[])", [ids]);
  const res = await pool.query("DELETE FROM exercises WHERE id = ANY($1::int[])", [ids]);
  console.log("✓ " + res.rowCount + " exercice(s) supprimé(s).");

  const { rows: reste } = await pool.query("SELECT count(*)::int AS n FROM exercises");
  console.log("  Exercices restants en base : " + reste[0].n);

  await pool.end();
})().catch(e => { console.error("✗ " + e.message); process.exit(1); });
