/* Polymathes — supprimer-chapitre-triangles-semblables.js
   Supprime le CHAPITRE « Triangles semblables » et tous ses exercices.

   ⚠ LE PIÈGE DE CE SCRIPT
   « Triangles semblables » est AUSSI le nom d'une FAMILLE du chapitre
   « Théorème de Thalès », créée récemment et contenant 100 exercices.
   Un script qui filtrerait sur le nom sans distinguer chapitre et famille
   la supprimerait aussi. Ici, seule la colonne `chapitre` est examinée, et
   un contrôle explicite vérifie que la famille homonyme reste intacte.

   Sécurité : simulation par défaut, sauvegarde JSON avant écriture. La
   suppression est définitive : cette sauvegarde est le seul recours.

   Usage :
     $env:DATABASE_URL = "postgresql://..."
     node supprimer-chapitre-triangles-semblables.js              # simulation
     node supprimer-chapitre-triangles-semblables.js --execute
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

/* Le chapitre visé, et lui seul. */
const CIBLE = "triangle semblable";

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  /* On liste d'abord TOUS les chapitres, pour montrer précisément lequel part.
     Le regroupement se fait en JavaScript : la requête n'utilise ainsi que des
     constructions élémentaires, qui ne peuvent pas échouer selon la version. */
  const compter = (lignes, champ) => {
    const c = new Map();
    lignes.forEach(r => { const v = r[champ]; if (v) c.set(v, (c.get(v) || 0) + 1); });
    return [...c.entries()].map(([k, n]) => ({ [champ]: k, n }))
      .sort((a, b) => String(a[champ]).localeCompare(String(b[champ])));
  };
  const { rows: toutes } = await pool.query(
    "SELECT chapitre, famille FROM exercises WHERE chapitre IS NOT NULL");
  const chapitres = compter(toutes, "chapitre");
  const vises = chapitres.filter(c => cle(c.chapitre) === CIBLE);

  console.log("Chapitres de la base :");
  console.table(chapitres.map(c => ({
    chapitre: c.chapitre, exercices: c.n,
    supprimé: cle(c.chapitre) === CIBLE ? "OUI" : "" })));

  if (!vises.length) {
    console.log("\nAucun chapitre « Triangles semblables » : rien à supprimer.");
    await pool.end(); return;
  }

  const { rows } = await pool.query(
    `SELECT id, title, chapitre, famille FROM exercises WHERE chapitre = ANY($1) ORDER BY id`,
    [vises.map(c => c.chapitre)]);

  const parFam = {};
  rows.forEach(r => { const f = r.famille || "(sans famille)"; parFam[f] = (parFam[f] || 0) + 1; });
  console.log(`\n→ à supprimer : ${rows.length} exercice(s) du chapitre ` +
    vises.map(c => "« " + c.chapitre + " »").join(", "));
  Object.entries(parFam).sort((a, b) => b[1] - a[1])
    .forEach(([f, n]) => console.log(`   · ${f} : ${n}`));

  /* ── Le contrôle qui compte : la famille homonyme est-elle préservée ? ── */
  const nomsVises = vises.map(c => c.chapitre);
  const homonymes = compter(
    toutes.filter(r => /triangles?\s+semblables?/i.test(r.famille || "") &&
                       !nomsVises.includes(r.chapitre)), "chapitre");
  if (homonymes.length) {
    console.log("\n✓ Familles homonymes CONSERVÉES (elles sont dans d'autres chapitres) :");
    console.table(homonymes.map(h => ({ chapitre: h.chapitre,
      famille: "Triangles semblables", exercices: h.n })));
  }

  if (!EXECUTE) {
    console.log(`\n(simulation — ${rows.length} suppression(s) ; relancez avec --execute)`);
    await pool.end(); return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const nom = `triangles-semblables-avant-suppression-${stamp}.json`;
  const { rows: complet } = await pool.query(
    "SELECT * FROM exercises WHERE id = ANY($1)", [rows.map(r => r.id)]);
  fs.writeFileSync(nom, JSON.stringify(complet, null, 2), "utf8");
  console.log(`\nSauvegarde : ${nom}`);

  const r = await pool.query("DELETE FROM exercises WHERE id = ANY($1)", [rows.map(x => x.id)]);
  console.log(`${r.rowCount} exercice(s) supprimé(s) — le chapitre a disparu.`);

  /* Vérification après coup : la famille homonyme est-elle toujours là ? */
  const { rows: apresLignes } = await pool.query(
    "SELECT chapitre, famille FROM exercises WHERE chapitre IS NOT NULL");
  const reste = compter(
    apresLignes.filter(r => /triangles?\s+semblables?/i.test(r.famille || "")), "chapitre");
  if (reste.length) {
    console.log("\n✓ Vérification : la famille « Triangles semblables » est intacte.");
    console.table(reste.map(x => ({ chapitre: x.chapitre, exercices: x.n })));
  } else {
    console.log("\n⚠ Plus aucune famille « Triangles semblables » en base.");
    console.log("  Si le chapitre de Thalès devait en contenir une, restaurez la sauvegarde.");
  }

  const final = compter(apresLignes, "chapitre");
  console.log("\nChapitres restants :");
  console.table(final);
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
