#!/usr/bin/env node
/* Exporte tous les exercices de mathématiques dans exercices-maths.json,
   groupés par chapitre puis par famille, avec pour chacun le titre, l'énoncé,
   la solution, la classe et la difficulté. Les khôlles sont exclues.
   Lancer avec DATABASE_URL défini :
     node export-exercices.js */
"use strict";
const { Pool } = require("pg");
const fs = require("fs");
const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL manquante."); process.exit(1); }
const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: false } });
(async () => {
  const { rows } = await pool.query(`
    SELECT id, chapitre, famille, title, content, solution, classe, difficulty,
           COALESCE(type, 'exercice') AS type,
           CASE WHEN interactif IS NULL THEN NULL ELSE interactif->>'widget' END AS widget
      FROM exercises
     WHERE COALESCE(matiere, 'mathematiques') = 'mathematiques'
       AND COALESCE(type, 'exercice') <> 'kholle'
     ORDER BY chapitre, famille, id`);
  const out = {};
  for (const r of rows) {
    const ch = r.chapitre || "(sans chapitre)", fa = r.famille || "(sans famille)";
    ((out[ch] = out[ch] || {})[fa] = out[ch][fa] || []).push({
      id: r.id, titre: r.title, classe: r.classe, difficulte: r.difficulty, type: r.type,
      widget: r.widget || undefined, enonce: r.content, solution: r.solution,
    });
  }
  fs.writeFileSync("exercices-maths.json", JSON.stringify(out, null, 1));
  const nbFam = Object.values(out).reduce((n, f) => n + Object.keys(f).length, 0);
  console.log(rows.length + " exercices, " + nbFam + " familles, " + Object.keys(out).length + " chapitres → exercices-maths.json");
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
