/* Polymathes — repare-familles-tronquees.js
   Répare les noms de familles amputés de leur nombre final.

   ── LA CAUSE ─────────────────────────────────────────────────────────────
   Au démarrage, le serveur renseigne les familles vides à partir du titre de
   l'exercice, en retirant le numéro de fin (server.js) :

       regexp_replace(title, '\s*(n[°o]\s*)?[0-9]+\s*$', '', 'i')

   Cette règle sert à transformer « Calculer une puissance 3 » en « Calculer
   une puissance ». Mais elle ne fait pas la différence entre un numéro
   d'exercice et un nombre qui FAIT PARTIE du nom : « Puissances de 10 » est
   donc devenu « Puissances de », et « Formules sur les puissances de 10 » →
   « Formules sur les puissances de ».

   Le symptôme est reconnaissable : un libellé qui se termine par un mot de
   liaison (de, en, à, sur, par, pour…) est presque toujours tronqué.

   ── CE QUE FAIT LE SCRIPT ────────────────────────────────────────────────
   Il repère les familles se terminant par un mot de liaison et propose de
   restaurer le nombre en le relisant dans le TITRE des exercices concernés
   — la source d'origine, donc la réparation est fidèle et non devinée.
   Les familles dont le titre ne permet pas de trancher sont signalées et
   laissées intactes.

   Usage :
     $env:DATABASE_URL = "postgresql://..."
     node repare-familles-tronquees.js              # simulation
     node repare-familles-tronquees.js --execute
   Option : --chapitre "puissance"   (par défaut : toute la base)
*/

const fs = require("fs");
const { Pool } = require("pg");

const ARGS = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const iCh = ARGS.indexOf("--chapitre");
const CHAP = iCh >= 0 && ARGS[iCh + 1] ? ARGS[iCh + 1] : null;

if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

/* Un nom de famille ne se termine jamais par un mot de liaison, ni par un
   signe qui appelle une suite. « La maquette au 1/ » est ainsi reconnue :
   la migration a retiré le dénominateur de l'échelle (1/500 → 1/). */
const LIAISON = /(\s(de|du|des|d|en|à|a|au|aux|sur|par|pour|avec|et|le|la|les|un|une)|[\/:×x]|\s\d+[\/:])$/i;

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  const where = CHAP ? "WHERE chapitre ILIKE $1" : "";
  const params = CHAP ? ["%" + CHAP + "%"] : [];
  const { rows } = await pool.query(
    `SELECT id, title, chapitre, famille FROM exercises ${where} ORDER BY id`, params);

  const suspectes = new Map();     // famille tronquée -> [exercices]
  rows.forEach(r => {
    const f = (r.famille || "").trim();
    if (!f || !LIAISON.test(f)) return;
    if (!suspectes.has(f)) suspectes.set(f, []);
    suspectes.get(f).push(r);
  });

  if (!suspectes.size) {
    console.log("Aucune famille tronquée détectée" + (CHAP ? ` dans « ${CHAP} »` : "") + ".");
    await pool.end(); return;
  }

  console.log(`${suspectes.size} famille(s) au libellé suspect :\n`);
  const plan = [];

  for (const [f, items] of suspectes) {
    /* On relit le titre : la famille tronquée en est le préfixe, ce qui suit
       est le nombre à restaurer (suivi éventuellement du numéro d'exercice). */
    const candidats = new Map();
    items.forEach(r => {
      const t = String(r.title || "").trim();
      if (!t.toLowerCase().startsWith(f.toLowerCase())) return;
      const reste = t.slice(f.length).trim();
      /* Le nombre qui suit, éventuellement collé au « / » d'une échelle. */
      const m = reste.match(/^([0-9]+(?:[\s.,][0-9]{3})*(?:[.,][0-9]+)?)/);
      if (m) candidats.set(m[1], (candidats.get(m[1]) || 0) + 1);
    });

    const meilleur = [...candidats.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!meilleur) {
      console.log(`  · « ${f} » — ${items.length} exercice(s) : nombre introuvable dans les titres, laissée intacte`);
      items.slice(0, 2).forEach(r => console.log(`      titre : ${r.title}`));
      continue;
    }
    /* On ne remet un espace que si le libellé ne se termine pas déjà par un
       signe collant (« 1/ » + « 500 » = « 1/500 », sans espace). */
    const colle = /[\/:]$/.test(f);
    const repare = f + (colle ? "" : " ") + meilleur[0];
    plan.push({ ancienne: f, nouvelle: repare, exercices: items.length, ids: items.map(r => r.id) });
    console.log(`  · « ${f} »  →  « ${repare} »   (${items.length} exercice(s))`);
  }

  if (!plan.length) { console.log("\nRien à réparer automatiquement."); await pool.end(); return; }

  console.log("");
  console.table(plan.map(p => ({ ancienne: p.ancienne, nouvelle: p.nouvelle, exercices: p.exercices })));

  if (!EXECUTE) { console.log("(simulation — relancez avec --execute)"); await pool.end(); return; }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  fs.writeFileSync(`familles-avant-reparation-${stamp}.json`,
    JSON.stringify(rows.filter(r => suspectes.has((r.famille || "").trim())), null, 2), "utf8");
  console.log(`Sauvegarde : familles-avant-reparation-${stamp}.json`);

  for (const p of plan) {
    const r = await pool.query("UPDATE exercises SET famille = $1 WHERE id = ANY($2)",
      [p.nouvelle, p.ids]);
    console.log(`${r.rowCount} exercice(s) → « ${p.nouvelle} »`);
  }

  console.log("\nNote : la migration de server.js qui a causé cette troncature ne");
  console.log("s'applique qu'aux familles VIDES. Les libellés réparés ne seront");
  console.log("donc pas écrasés au prochain démarrage.");
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
