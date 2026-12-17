/* Polymathes — audit-baremes.js
   Le barème des sujets est-il lisible, et la note sur 20 est-elle fiable ?

   ── CE QU'ON MESURE ──────────────────────────────────────────────────────
   La note d'un examen est calculée à partir du barème écrit dans le sujet
   (« Exercice 3 (5 points) »). Trois situations, très inégales :

     · COMPLET  — toutes les questions portent un barème. La note est exacte,
                  et le total devrait avoisiner celui de l'épreuve (100 au
                  brevet).
     · ABSENT   — aucune question n'en porte. Chacune vaut 4 : la pondération
                  est uniforme. Ce n'est pas le vrai barème, mais c'est
                  neutre, donc honnête.
     · PARTIEL  — le cas délicat. Les barèmes manquants sont estimés par la
                  moyenne des barèmes lus. Plus la part estimée est grande,
                  plus la note s'éloigne du réel.

   Le script mesure ces trois parts, et signale les sujets dont le total
   s'écarte de ce qu'on attend d'une épreuve — signe d'une extraction
   défaillante plutôt que d'un sujet inhabituel.

   Aucune écriture : ce script ne fait que lire et compter.

   ── USAGE ────────────────────────────────────────────────────────────────
     $env:DATABASE_URL = "postgresql://..."
     node audit-baremes.js
     node audit-baremes.js --exemples     # + énoncés où le barème est lu ou manque
     node audit-baremes.js --sujets 40
*/

"use strict";
const { Pool } = require("pg");

const ARGS = process.argv.slice(2);
const EXEMPLES = ARGS.includes("--exemples");
const iS = ARGS.indexOf("--sujets");
const NB = iS >= 0 && ARGS[iS + 1] ? Number(ARGS[iS + 1]) : 25;

if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

/* La même règle qu'à l'écran : « (5 points) », « ( 4,5 points ) », « (1 point) ». */
function baremeDe(q) {
  const txt = (q.enonce_correction || "") + " " + (q.enonce || "");
  const m = txt.match(/\((\s*\d+(?:[.,]\d+)?)\s*points?\s*\)/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= 20 ? n : null;
}

/* ── Les deux parties d'un sujet ──
   Quand aucun barème n'est lisible, on découpe le sujet en « questions » et
   « problèmes », chaque partie valant 10 points sur 20. Encore faut-il que
   les deux soient reconnaissables : c'est ce que mesure l'audit. */
function partieDe(q) {
  const txt = ((q.enonce || "") + " " + (q.enonce_correction || "")).slice(0, 400)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const tete = txt.replace(/^[\s\u2014\-:.]+/, "").slice(0, 60);
  return /^(partie\s*[a-z0-9]*\s*[:\-\u2014]?\s*)?probleme\b/.test(tete) ? "probleme" : "question";
}

/* Un total d'épreuve plausible : le brevet est sur 100, mais certains sujets
   ne couvrent qu'une partie, ou sont d'autres examens. On signale seulement
   les écarts francs. */
function jugerTotal(total, complet) {
  if (!complet) return "";
  if (total >= 90 && total <= 110) return "≈ 100, cohérent";
  if (total < 40) return "total faible — extraction douteuse";
  if (total > 130) return "total élevé — barèmes en double ?";
  return "inhabituel";
}

(async () => {
  console.log("=== AUDIT DES BARÈMES ===");
  console.log("    Le barème conditionne la note d'examen. On mesure ce qui est lisible.\n");

  const { rows } = await pool.query(
    "SELECT id, title, classe, questions FROM annales ORDER BY id");

  let sujets = 0, questions = 0, avecBareme = 0;
  const parEtat = { complet: 0, partiel: 0, absent: 0 };
  /* Parmi les sujets SANS barème, combien se découpent en deux parties ? */
  let absentAvecParties = 0, absentSansParties = 0;
  const exemplesParties = [];
  const detail = [], exLus = [], exManquants = [];
  let totalPointsLus = 0;

  rows.forEach(a => {
    let qs = a.questions;
    if (typeof qs === "string") { try { qs = JSON.parse(qs); } catch { qs = null; } }
    if (!Array.isArray(qs) || !qs.length) return;
    sujets++; questions += qs.length;

    const bars = qs.map(baremeDe);
    const lus = bars.filter(b => b !== null);
    avecBareme += lus.length;
    totalPointsLus += lus.reduce((x, y) => x + y, 0);

    const etat = lus.length === 0 ? "absent"
               : lus.length === qs.length ? "complet" : "partiel";
    parEtat[etat]++;

    /* Ce que vaudrait le total, tel que le calcule le bilan d'examen. */
    const defaut = lus.length
      ? Math.round(lus.reduce((x, y) => x + y, 0) / lus.length * 2) / 2 : 4;
    const total = bars.reduce((s2, b) => s2 + (b === null ? defaut : b), 0);
    const partEstimee = qs.length ? Math.round((qs.length - lus.length) / qs.length * 100) : 0;

    detail.push({ id: a.id, titre: a.title, classe: a.classe, questions: qs.length,
      lus: lus.length, etat, total: Math.round(total * 10) / 10,
      part_estimee: partEstimee, remarque: jugerTotal(total, etat === "complet") });

    if (etat === "absent") {
      const parts = qs.map(partieDe);
      const nbProb = parts.filter(x => x === "probleme").length;
      if (nbProb && nbProb < qs.length) {
        absentAvecParties++;
        if (exemplesParties.length < 10)
          exemplesParties.push({ id: a.id, sujet: a.title.slice(0, 40),
            questions: qs.length - nbProb, problemes: nbProb,
            poids_question: Math.round(10 / (qs.length - nbProb) * 100) / 100,
            poids_probleme: Math.round(10 / nbProb * 100) / 100 });
      } else absentSansParties++;
    }

    if (EXEMPLES) {
      qs.forEach((q, i) => {
        const t = String(q.enonce_correction || q.enonce || "").replace(/\s+/g, " ");
        if (bars[i] !== null && exLus.length < 12)
          exLus.push(bars[i] + " pts — " + t.slice(0, 74));
        if (bars[i] === null && exManquants.length < 12)
          exManquants.push(t.slice(0, 82));
      });
    }
  });

  console.log("Base analysée");
  console.table([{ sujets, questions,
    questions_avec_bareme: avecBareme + " (" + Math.round(avecBareme / (questions || 1) * 100) + " %)" }]);

  console.log("État des sujets");
  console.table([
    { etat: "COMPLET — note exacte", sujets: parEtat.complet,
      part: Math.round(parEtat.complet / (sujets || 1) * 100) + " %" },
    { etat: "PARTIEL — note approchée", sujets: parEtat.partiel,
      part: Math.round(parEtat.partiel / (sujets || 1) * 100) + " %" },
    { etat: "ABSENT — pondération uniforme", sujets: parEtat.absent,
      part: Math.round(parEtat.absent / (sujets || 1) * 100) + " %" },
  ]);

  /* Les sujets partiels sont les seuls où la note peut vraiment dériver. */
  const partiels = detail.filter(d => d.etat === "partiel").sort((a, b) => b.part_estimee - a.part_estimee);
  if (partiels.length) {
    console.log(`Sujets PARTIELS, du plus incertain au moins (${Math.min(NB, partiels.length)} sur ${partiels.length})`);
    console.table(partiels.slice(0, NB).map(d => ({
      id: d.id, sujet: d.titre.slice(0, 42), questions: d.questions,
      bareme_lu: d.lus + " / " + d.questions,
      part_estimee: d.part_estimee + " %", total: d.total })));
    const moy = Math.round(partiels.reduce((s2, d) => s2 + d.part_estimee, 0) / partiels.length);
    console.log(`Part moyenne estimée dans ces sujets : ${moy} %\n`);
  }

  const suspects = detail.filter(d => d.remarque && d.remarque !== "≈ 100, cohérent");
  if (suspects.length) {
    console.log("Sujets COMPLETS au total inhabituel (extraction peut-être fautive)");
    console.table(suspects.slice(0, 15).map(d => ({
      id: d.id, sujet: d.titre.slice(0, 44), total: d.total, remarque: d.remarque })));
  }

  if (EXEMPLES) {
    console.log("\nBarèmes correctement lus (échantillon)");
    exLus.forEach(x => console.log("   ✓ " + x));
    console.log("\nQuestions SANS barème lisible (échantillon)");
    exManquants.forEach(x => console.log("   · " + x));
  }

  if (parEtat.absent) {
    console.log("Sujets SANS barème : le découpage en deux parties est-il possible ?");
    console.table([
      { cas: "questions ET problèmes reconnus — 10 + 10 points",
        sujets: absentAvecParties,
        part: Math.round(absentAvecParties / parEtat.absent * 100) + " %" },
      { cas: "une seule partie — pondération uniforme",
        sujets: absentSansParties,
        part: Math.round(absentSansParties / parEtat.absent * 100) + " %" },
    ]);
    if (exemplesParties.length) {
      console.log("Exemples de découpage (poids de chaque question, sur 20)");
      console.table(exemplesParties);
    }
  }

  console.log("\n── Ce qu'il faut en retenir ──");
  const fiables = parEtat.complet + parEtat.absent;
  console.log(`${fiables} sujet(s) sur ${sujets} donnent une note fiable :`);
  console.log(`   · ${parEtat.complet} avec le vrai barème du sujet ;`);
  console.log(`   · ${parEtat.absent} avec une pondération uniforme, faute de barème — c'est`);
  console.log("     approximatif, mais aucun exercice n'y est sur- ou sous-pesé.");
  if (parEtat.partiel)
    console.log(`${parEtat.partiel} sujet(s) sont PARTIELS : leur note dépend de barèmes estimés.`);
  console.log("\nLe barème est cherché dans le TEXTE extrait du PDF. Une mention");
  console.log("figurant seulement sur l'image, ou écrite autrement (« sur 5 points »,");
  console.log("barème en marge), échappe à la lecture : le compte est un minorant.");

  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
