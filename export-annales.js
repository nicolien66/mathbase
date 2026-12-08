/* Export en LECTURE SEULE des annales telles qu'elles sont en base.
   Ne modifie rien : un simple SELECT, écrit dans export-annales-site.json.

   Usage (PowerShell, depuis le dossier du site) :
     $env:DATABASE_URL = "postgresql://..."
     node export-annales.js
*/
const fs = require("fs");
const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL manquant (Railway : DATABASE_PUBLIC_URL).");
  process.exit(1);
}
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

(async () => {
  const { rows } = await pool.query(
    "SELECT id, title, exam, year, classe, image_url, questions FROM annales ORDER BY id");
  fs.writeFileSync("export-annales-site.json", JSON.stringify(rows));
  console.log(rows.length + " sujets exportés dans export-annales-site.json");
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
