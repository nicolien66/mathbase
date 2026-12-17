/* Polymathes — audit-constructions.js
   Combien de sujets demandent réellement une CONSTRUCTION à l'élève ?

   ── LA QUESTION POSÉE ────────────────────────────────────────────────────
   On veut mesurer l'effort avant de décider d'outiller. Sont EXCLUES les
   transformations — symétrie, translation, rotation, homothétie — qui se
   traitent déjà avec le quadrillage existant. Reste ce qui demanderait un
   vrai instrument : médiatrice, bissectrice, cercle au compas, triangle à
   construire, patron, perpendiculaire, tracé dans un repère, diagramme.

   ── CE QU'IL FAUT SAVOIR SUR LA MESURE ───────────────────────────────────
   Le classement se fait sur le TEXTE des énoncés, extrait des PDF. Cette
   extraction est imparfaite : certaines consignes sont tronquées, d'autres
   figurent uniquement sur l'image. Le compte est donc un ORDRE DE GRANDEUR,
   plutôt un minorant qu'un chiffre exact. Le script le dit plutôt que de
   laisser croire à une précision qu'il n'a pas.

   Aucune écriture : ce script ne fait que lire et compter.

   ── USAGE ────────────────────────────────────────────────────────────────
     $env:DATABASE_URL = "postgresql://..."
     node audit-constructions.js
     node audit-constructions.js --exemples      # + énoncés repérés
     node audit-constructions.js --sujets 40     # + longue liste de sujets
*/

"use strict";
const { Pool } = require("pg");

const ARGS = process.argv.slice(2);
const EXEMPLES = ARGS.includes("--exemples");
const iS = ARGS.indexOf("--sujets");
const NB_SUJETS = iS >= 0 && ARGS[iS + 1] ? Number(ARGS[iS + 1]) : 25;

if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant."); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/\s+/g, " ");

/* ── Verbes qui appellent un geste ── */
const VERBES = /\b(construi|trace|tracer|dessine|dessiner|place|placer|reporte|reporter|complete|completer|represente|representer|marque|marquer|prolonge|prolonger|hachure|hachurer)/;

/* ── EXCLUES : les transformations, déjà couvertes par le quadrillage ── */
const TRANSFORMATIONS = /\b(symetri|translation|rotation|homothetie|image du point|image du triangle|par la symetrie|de centre o l'image)/;

/* ── Les objets à construire, par catégorie ──
   L'ORDRE COMPTE : la première règle qui correspond donne le nom. On va donc
   du plus SPÉCIFIQUE au plus général, sans quoi « tracer la hauteur du
   triangle ABC » serait rangée dans « triangle » — le mot y figure — alors
   qu'elle relève de la hauteur. La figure d'appui est presque toujours citée,
   « triangle » ne doit donc servir que de dernier recours. */
const CATEGORIES = [
  { cle: "médiatrice / bissectrice", re: /\b(mediatrice|bissectrice)\b/ },
  { cle: "hauteur / médiane",        re: /\b(hauteur|mediane)\b/ },
  { cle: "perpendiculaire / parallèle", re: /\b(perpendiculaire|parallele)\b/ },
  { cle: "patron de solide",         re: /\b(patron)\b/ },
  { cle: "repère / courbe",          re: /\b(repere|coordonnees|courbe representative|droite d'equation|abscisse|ordonnee)\b/ },
  { cle: "diagramme / histogramme",  re: /\b(diagramme|histogramme|baton|camembert|secteur|nuage de points|boite a moustaches)\b/ },
  { cle: "cercle au compas",         re: /\b(cercle|arc de cercle)\b/ },
  /* Construction complète d'une figure : le verbe « construire » ou « tracer »
     porte directement sur le polygone, avec ses dimensions. */
  { cle: "figure entière à construire",
    re: /\b(construi|trace|tracer|dessine|dessiner)\w* (le|la|un|une) (triangle|carre|rectangle|losange|parallelogramme|trapeze|quadrilatere|polygone|hexagone|pentagone)\b/ },
  { cle: "point à placer",           re: /\b(place|placer|marque|marquer)\b/ },
  { cle: "segment / droite",         re: /\b(segment|droite|demi-droite)\b/ },
  { cle: "compléter une figure",     re: /\b(complete|completer)\w* (la |le |cette )?(figure|dessin|construction)/ },
  { cle: "autre (figure citée)",     re: /\b(triangle|carre|rectangle|losange|parallelogramme|trapeze|quadrilatere|polygone)\b/ },
];

/* ── Ce qui ressemble à un tracé sans en être un ── */
const FAUX_AMIS = /\b(construire un tableau|completer le tableau|completer la phrase|completer l'egalite|completer les pointilles|completer le programme|tableau de proportionnalite|completer la reponse)/;

const ANNEXE = /\b(annexe|document reponse|a rendre avec la copie)/;

function classer(texte) {
  const t = norm(texte);
  if (!t) return null;
  if (FAUX_AMIS.test(t)) return null;
  if (!VERBES.test(t)) return null;
  if (TRANSFORMATIONS.test(t)) return { exclu: true };
  for (const c of CATEGORIES) if (c.re.test(t))
    return { categorie: c.cle, annexe: ANNEXE.test(t) };
  return null;
}

(async () => {
  console.log("=== AUDIT DES CONSTRUCTIONS À EFFECTUER PAR L'ÉLÈVE ===");
  console.log("    (transformations exclues : symétrie, translation, rotation, homothétie)\n");

  const { rows } = await pool.query(
    "SELECT id, title, classe, image_url, questions FROM annales ORDER BY id");

  let sujetsTotal = 0, questionsTotal = 0;
  let questionsConstruction = 0, questionsExclues = 0, avecAnnexe = 0, sansPage = 0;
  const parCategorie = {}, sujets = [], exemples = [];

  rows.forEach(a => {
    let qs = a.questions;
    if (typeof qs === "string") { try { qs = JSON.parse(qs); } catch { qs = null; } }
    if (!Array.isArray(qs) || !qs.length) return;
    sujetsTotal++; questionsTotal += qs.length;

    let n = 0, nAnnexe = 0, nSansPage = 0;
    const cats = new Set();
    qs.forEach(q => {
      const txt = (q.enonce_correction || "") + " " + (q.enonce || "");
      const r = classer(txt);
      if (!r) return;
      if (r.exclu) { questionsExclues++; return; }
      n++; questionsConstruction++;
      cats.add(r.categorie);
      parCategorie[r.categorie] = (parCategorie[r.categorie] || 0) + 1;
      if (r.annexe) { nAnnexe++; avecAnnexe++; }
      if (!Array.isArray(q.pages) || !q.pages.length) { nSansPage++; sansPage++; }
      if (EXEMPLES && exemples.length < 25)
        exemples.push({ sujet: a.title.slice(0, 34), categorie: r.categorie,
          enonce: String(q.enonce_correction || q.enonce).replace(/\s+/g, " ").slice(0, 78) });
    });
    if (n) sujets.push({ id: a.id, titre: a.title, classe: a.classe, questions: n,
      annexe: nAnnexe, sans_page: nSansPage, types: [...cats].join(", ") });
  });

  const pctSujets = sujetsTotal ? Math.round(sujets.length / sujetsTotal * 100) : 0;
  const pctQ = questionsTotal ? Math.round(questionsConstruction / questionsTotal * 100) : 0;

  console.log("Base analysée");
  console.table([{ sujets: sujetsTotal, questions: questionsTotal }]);

  console.log("Questions demandant une construction (hors transformations)");
  console.table([{
    sujets_concernes: sujets.length + " / " + sujetsTotal + "  (" + pctSujets + " %)",
    questions: questionsConstruction + " / " + questionsTotal + "  (" + pctQ + " %)",
    dont_annexe: avecAnnexe,
    sans_numero_de_page: sansPage
  }]);

  console.log("Répartition par nature");
  console.table(Object.entries(parCategorie).sort((a, b) => b[1] - a[1])
    .map(([nature, n]) => ({ nature, questions: n,
      part: Math.round(n / (questionsConstruction || 1) * 100) + " %" })));

  console.log(`Transformations écartées (déjà couvertes par le quadrillage) : ${questionsExclues} question(s)\n`);

  sujets.sort((a, b) => b.questions - a.questions);
  console.log(`Sujets les plus concernés (${Math.min(NB_SUJETS, sujets.length)} sur ${sujets.length})`);
  console.table(sujets.slice(0, NB_SUJETS).map(s => ({
    id: s.id, sujet: s.titre.slice(0, 44), classe: s.classe,
    questions: s.questions, annexe: s.annexe || "", sans_page: s.sans_page || "",
    natures: s.types.slice(0, 46) })));

  if (EXEMPLES) {
    console.log("\nÉnoncés repérés (échantillon)");
    exemples.forEach(e => console.log("   · [" + e.categorie + "] " + e.enonce));
  }

  console.log("\n── Comment lire ce chiffre ──");
  console.log("Le classement se fait sur le texte extrait des PDF, qui est imparfait :");
  console.log("des consignes tronquées ou présentes seulement sur l'image échappent au");
  console.log("compte. Le nombre réel est donc un peu SUPÉRIEUR à celui affiché.");
  if (sansPage)
    console.log(`\n⚠ ${sansPage} de ces questions n'ont pas de numéro de page : leur annexe`);
  if (sansPage)
    console.log("  ne pourrait pas être affichée à l'élève sans réparation préalable.");

  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
