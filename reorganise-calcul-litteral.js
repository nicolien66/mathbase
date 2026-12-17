/* Polymathes — reorganise-calcul-litteral.js
   Réorganise les familles du chapitre « Calcul littéral ».

   1. SUPPRIME sept familles :
        Valeur avec un nombre décimal
        Simplifier une écriture littérale
        Développer x(x+…)
        Développer avec la distributivité
        Développer 2x(3x+4)
        Calculer la valeur d'une expression
        Tester une égalité

   2. FUSIONNE trois groupes :
        Factoriser + Factoriser avec un facteur commun         → « Factoriser »
        La distributivité + Distributivité simple
          + Double distributivité avec signes
          + Double distributivité                             → « Distributivité »
        Réduire une expression + Supprimer des parenthèses
          + Réduire avec des x²                               → « Réduction »

   3. RENOMME trois familles :
        Factoriser avec a²−b²   → Factoriser a²−b²
        L'identité (a+b)(a−b)   → Développer (a+b)(a−b)
        L'identité (a−b)²       → Développer (a−b)² et (a+b)²

   ── UNE PRÉCAUTION PROPRE À CE CHAPITRE ──────────────────────────────────
   Les libellés portent ici des SYMBOLES qui les distinguent : ², les signes
   + et −, les parenthèses. La normalisation employée pour les autres
   chapitres les efface, si bien que « L'identité (a+b)(a−b) » et
   « L'identité (a−b)² » se réduisaient au même jeu de mots — deux familles
   différentes auraient été confondues. La clé conserve donc les exposants
   (² devient 2) ainsi que les signes, et les groupes comme « a+b » restent
   des éléments à part entière.

   Sécurité : simulation par défaut, sauvegarde JSON avant écriture.

   Usage :
     $env:DATABASE_URL = "postgresql://..."
     node reorganise-calcul-litteral.js              # simulation
     node reorganise-calcul-litteral.js --libelles   # + libellés exacts
     node reorganise-calcul-litteral.js --execute
*/

const fs = require("fs");
const { Pool } = require("pg");

const EXECUTE = process.argv.includes("--execute");
if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

/* ── Normalisation, exposants et signes conservés ── */
const EXPOSANTS = { "²": "2", "³": "3", "⁴": "4", "¹": "1", "⁰": "0" };
const cle = t => String(t || "")
  .replace(/[²³⁴¹⁰]/g, c => EXPOSANTS[c])
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[−–—]/g, "-")            // tirets typographiques ramenés au signe moins
  .replace(/…/g, "...")
  .replace(/[^a-z0-9+\-.]+/g, " ")   // on GARDE + - . : ils distinguent les identités
  /* Les signes sont collés à leurs opérandes : « a² − b² » et « a²-b² »
     doivent donner la même clé, sinon un simple espace fait échouer la
     correspondance. */
  .replace(/\s*([+\-])\s*/g, "$1")
  .trim().split(/\s+/).map(m => m.replace(/s$/, "")).join(" ");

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

/* ── 1. Suppressions ── */
const GROUPES_SUPPR = [
  { nom: "Valeur avec un nombre décimal", variantes: [
      "Valeur avec un nombre décimal", "Valeur avec des nombres décimaux",
      "La valeur avec un nombre décimal" ] },
  { nom: "Simplifier une écriture littérale", variantes: [
      "Simplifier une écriture littérale", "Simplifier l'écriture littérale",
      "Simplifier une écriture" ] },
  { nom: "Développer x(x+…)", variantes: [
      "Développer x(x+...)", "Développer x(x+…)", "Développer x(x + ...)",
      "Developper x(x+...)" ] },
  { nom: "Développer avec la distributivité", variantes: [
      "Développer avec la distributivité", "Développer par la distributivité" ] },
  { nom: "Développer 2x(3x+4)", variantes: [
      "Développer 2x(3x+4)", "Développer 2x(3x + 4)", "Developper 2x(3x+4)" ] },
  { nom: "Calculer la valeur d'une expression", variantes: [
      "Calculer la valeur d'une expression", "Calculer la valeur d'une expression littérale",
      "Valeur d'une expression" ] },
  { nom: "Tester une égalité", variantes: [
      "Tester une égalité", "Tester l'égalité", "Tester une identité" ] },
];

/* ── 2. Fusions ── */
const FUSIONS = [
  { cible: "Factoriser", sources: [
      "Factoriser", "Factoriser avec un facteur commun", "Facteur commun" ] },
  { cible: "Distributivité", sources: [
      "La distributivité", "Distributivité", "Distributivité simple",
      "Double distributivité avec signes", "Double distributivité" ] },
  { cible: "Réduction", sources: [
      "Réduire une expression", "Supprimer des parenthèses",
      "Supprimer les parenthèses", "Réduire avec des x²", "Réduction" ] },
];

/* ── 3. Renommages ── */
const RENOMMAGES = [
  { avant: ["Factoriser avec a²-b²", "Factoriser avec a²−b²", "Factoriser avec a2-b2"],
    apres: "Factoriser a²−b²" },
  { avant: ["L'identité (a+b)(a-b)", "L'identité (a+b)(a−b)", "Identité (a+b)(a-b)"],
    apres: "Développer (a+b)(a−b)" },
  /* Le nom retenu couvre les DEUX carrés : la famille « L'identité (a+b)² »
     y est donc jointe, sans quoi elle resterait seule à côté d'une famille
     qui porte son nom. */
  { avant: ["L'identité (a-b)²", "L'identité (a−b)²", "Identité (a-b)²",
            "L'identité (a+b)²", "L'identité (a+b)2", "Identité (a+b)²"],
    apres: "Développer (a−b)² et (a+b)²" },
];

const CLES_SUPPR = GROUPES_SUPPR.flatMap(g => g.variantes).map(cle);
const TOUS_SUPPR = GROUPES_SUPPR.flatMap(g => g.variantes);
FUSIONS.forEach(f => { f._cles = f.sources.map(cle); });

/* Destination : null = supprimer, sinon le nom final. */
function destination(famille) {
  if (!famille) return famille;
  const k = cle(famille);

  /* Les renommages passent en premier : « Factoriser avec a²−b² » ne doit
     pas être happée par la fusion « Factoriser ». */
  for (const r of RENOMMAGES) {
    if (r.avant.some(n => cle(n) === k)) return r.apres;
    if (cle(r.apres) === k) return r.apres;           // déjà renommée
  }
  if (CLES_SUPPR.includes(k)) return null;
  const f = FUSIONS.find(x => x._cles.includes(k));
  if (f) return f.cible;

  /* Second niveau, uniquement pour les libellés SANS symbole : les autres
     se distinguent justement par leurs symboles, une comparaison au jeu de
     mots les confondrait. */
  if (!/[+\-.0-9]/.test(k)) {
    if (TOUS_SUPPR.some(n => !/[+\-.0-9]/.test(cle(n)) && memeEnsemble(n, famille))) return null;
    const g = FUSIONS.find(x => x.sources.some(n => !/[+\-.0-9]/.test(cle(n)) && memeEnsemble(n, famille)));
    if (g) return g.cible;
  }
  return famille;
}

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  const { rows } = await pool.query(
    `SELECT id, title, chapitre, famille FROM exercises
      WHERE chapitre ILIKE '%litt%' ORDER BY id`);
  if (!rows.length) {
    console.log("Aucun exercice dans le chapitre « Calcul littéral ».");
    await pool.end(); return;
  }
  console.log(`${rows.length} exercice(s) dans le chapitre.\n`);

  const avant = {};
  rows.forEach(r => { const f = r.famille || "(sans famille)"; avant[f] = (avant[f] || 0) + 1; });
  console.log("Familles avant :");
  console.table(Object.entries(avant).sort((a, b) => b[1] - a[1]).map(([famille, n]) => ({ famille, n })));

  const presents = [...new Set(rows.map(r => r.famille).filter(Boolean))];
  const attendus = GROUPES_SUPPR.map(g => ({ nom: g.nom, variantes: g.variantes }))
    .concat(FUSIONS.flatMap(f => f.sources.map(n => ({ nom: n, variantes: [n] }))))
    .concat(RENOMMAGES.map(r => ({ nom: r.avant[0], variantes: r.avant })));
  const introuvables = attendus.filter(g =>
    !presents.some(n => g.variantes.some(v => cle(v) === cle(n))));
  if (introuvables.length) {
    console.log("\n⚠ Familles demandées mais absentes du chapitre :");
    introuvables.forEach(g => {
      console.log("   · " + g.nom);
      presents.map(n => ({ n, p: proximite(g.nom, n) }))
        .filter(x => x.p >= 0.4).sort((a, b) => b.p - a.p).slice(0, 2)
        .forEach(x => console.log("       ressemble à « " + x.n + " » (" +
          Math.round(x.p * 100) + " %) — dites-le-moi si c'est la bonne"));
    });
  }

  if (process.argv.includes("--libelles")) {
    console.log("\nLibellés exacts présents en base :");
    presents.sort().forEach(n => console.log("   " + JSON.stringify(n)));
  }

  const cibles     = rows.filter(r => destination(r.famille) === null);
  const aDeplacer  = rows.filter(r => { const d = destination(r.famille);
    return d !== null && d !== r.famille; });

  console.log(`\n→ à supprimer : ${cibles.length} exercice(s)`);
  const pf = {}; cibles.forEach(r => { pf[r.famille] = (pf[r.famille] || 0) + 1; });
  Object.entries(pf).forEach(([f, n]) => console.log(`   · ${f} : ${n}`));

  console.log(`\n→ regroupements et renommages : ${aDeplacer.length} exercice(s)`);
  const pd = {};
  aDeplacer.forEach(r => { const k = r.famille + " ⇒ " + destination(r.famille);
    pd[k] = (pd[k] || 0) + 1; });
  Object.entries(pd).sort().forEach(([k, n]) => console.log(`   · ${k} : ${n}`));

  const apres = {};
  rows.forEach(r => {
    const d = destination(r.famille);
    if (d === null) return;
    const f = d || "(sans famille)";
    apres[f] = (apres[f] || 0) + 1;
  });
  console.log("\nFamilles après :");
  console.table(Object.entries(apres).sort((a, b) => b[1] - a[1]).map(([famille, n]) => ({ famille, n })));

  if (!EXECUTE) {
    console.log(`\n(simulation — ${cibles.length} suppression(s) et ${aDeplacer.length} déplacement(s) ; relancez avec --execute)`);
    await pool.end(); return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const nom = `calcul-litteral-avant-reorganisation-${stamp}.json`;
  fs.writeFileSync(nom, JSON.stringify(rows, null, 2), "utf8");
  console.log(`\nSauvegarde : ${nom}`);

  if (cibles.length) {
    const r = await pool.query("DELETE FROM exercises WHERE id = ANY($1)", [cibles.map(x => x.id)]);
    console.log(`${r.rowCount} exercice(s) supprimé(s)`);
  }

  /* Un seul UPDATE par destination finale. */
  const parCible = new Map();
  aDeplacer.forEach(r => { const d = destination(r.famille);
    if (!parCible.has(d)) parCible.set(d, []); parCible.get(d).push(r.id); });
  for (const [d, ids] of parCible) {
    const q = await pool.query("UPDATE exercises SET famille = $1 WHERE id = ANY($2)", [d, ids]);
    console.log(`${q.rowCount} exercice(s) → « ${d} »`);
  }

  const { rows: bilan } = await pool.query(
    `SELECT COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS n
       FROM exercises WHERE chapitre ILIKE '%litt%' GROUP BY 1 ORDER BY n DESC, famille`);
  console.log("\nFamilles après (base) :");
  console.table(bilan);
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
