/* Polymathes — generer-pourcentages.js
   Porte chaque famille du chapitre « Pourcentages » à 100 exercices.

   ── PARTICULARITÉ DE CE CHAPITRE ─────────────────────────────────────────
   « Pourcentage d'une proportion » puise dans une vingtaine de SITUATIONS
   DIFFÉRENTES — sondage, stock, élection, forêt, hôpital, transport, sport,
   budget, recyclage, etc. — et non le seul cas de la classe. Chaque énoncé
   tire son contexte, ses deux grandeurs et son unité.

   Tous les nombres sont construits pour tomber juste : la part est un
   multiple du total et du taux, si bien qu'aucun corrigé n'est arrondi.

   · Répartition pour 100 : 20 faciles, 30 moyens, 50 difficiles.
   · Tirage déterministe, déduplication sur l'énoncé complet.

   ── USAGE ────────────────────────────────────────────────────────────────
     node generer-pourcentages.js --apercu
     node generer-pourcentages.js --apercu "proportion"
     $env:DATABASE_URL = "postgresql://..."
     node generer-pourcentages.js            # simulation
     node generer-pourcentages.js --execute
*/

"use strict";
const fs = require("fs");

const ARGS    = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const APERCU  = ARGS.includes("--apercu");
const opt = (n, d) => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] ? +ARGS[i + 1] : d; };
const CIBLE  = opt("--cible", 100);
const GRAINE = opt("--graine", 20260814);
const REPARTITION = { F: 0.20, M: 0.30, D: 0.50 };
const LIBELLE = { F: "Facile", M: "Moyen", D: "Difficile" };

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
let alea = mulberry32(GRAINE);
const ri   = (a, b) => a + Math.floor(alea() * (b - a + 1));
const pick = t => t[Math.floor(alea() * t.length)];

const arr2 = x => Math.round(x * 100) / 100;
/* Certains coefficients ont trois décimales : la TVA à 5,5 % donne 1,055.
   Les arrondir à deux décimales rendrait le corrigé faux (1,06 ne redonne
   pas le prix HT). D'où ce second formateur, réservé aux coefficients. */
const arr3 = x => Math.round(x * 1000) / 1000;
const fr3 = x => {
  const v = arr3(x);
  return (Number.isInteger(v) ? String(v) : String(v).replace(".", ",")).replace("-", "−");
};
const fr = x => {
  const v = arr2(x);
  return (Number.isInteger(v) ? String(v) : String(v).replace(".", ",")).replace("-", "−");
};

/* ═══════════════ SITUATIONS ═══════════════
   Chaque situation décrit un ensemble et la partie qu'on en extrait.
   `phrase(total, part, p)` rédige l'énoncé, `sujet` nomme la partie. */
const SITUATIONS = [
  /* `dire` énonce le tout ET la partie (pour trouver le pourcentage).
     `poser` n'énonce que le tout (pour appliquer un pourcentage connu).
     Deux rédactions distinctes plutôt qu'une seule que l'on découperait :
     une phrase amputée par une expression régulière donne vite du charabia. */
  { sujet: "les demi-pensionnaires", unite: "élèves", ens: "élèves",
    dire: (t, p) => "Un collège compte " + t + " élèves, dont " + p + " demi-pensionnaires.",
    poser: t => "Un collège compte " + t + " élèves." },
  { sujet: "les personnes favorables au projet", unite: "personnes", ens: "personnes interrogées",
    dire: (t, p) => "Lors d'un sondage, " + t + " personnes ont été interrogées et " + p +
      " se sont déclarées favorables au projet.",
    poser: t => "Lors d'un sondage, " + t + " personnes ont été interrogées." },
  { sujet: "les articles défectueux", unite: "articles", ens: "articles contrôlés",
    dire: (t, p) => "Sur " + t + " articles contrôlés, " + p + " présentent un défaut.",
    poser: t => "Un lot de " + t + " articles est contrôlé." },
  { sujet: "les voix d'un candidat", unite: "voix", ens: "votants",
    dire: (t, p) => "À une élection, " + t + " personnes ont voté et un candidat a recueilli " + p + " voix.",
    poser: t => "À une élection, " + t + " personnes ont voté." },
  { sujet: "les chênes", unite: "arbres", ens: "arbres",
    dire: (t, p) => "Une forêt compte " + t + " arbres, dont " + p + " chênes.",
    poser: t => "Une forêt compte " + t + " arbres." },
  { sujet: "les places occupées", unite: "places", ens: "places",
    dire: (t, p) => "Une salle de cinéma dispose de " + t + " places, dont " + p + " sont occupées.",
    poser: t => "Une salle de cinéma dispose de " + t + " places." },
  { sujet: "les habitants de moins de 20 ans", unite: "habitants", ens: "habitants",
    dire: (t, p) => "Une commune compte " + t + " habitants, dont " + p + " ont moins de 20 ans.",
    poser: t => "Une commune compte " + t + " habitants." },
  { sujet: "les trajets en retard", unite: "trajets", ens: "trajets",
    dire: (t, p) => "Sur " + t + " trajets effectués, " + p + " sont arrivés en retard.",
    poser: t => "Une ligne de bus effectue " + t + " trajets par mois." },
  { sujet: "les déchets recyclés", unite: "kg", ens: "kilogrammes collectés",
    dire: (t, p) => "Sur " + t + " kg de déchets collectés, " + p + " kg ont été recyclés.",
    poser: t => "Une commune collecte " + t + " kg de déchets." },
  { sujet: "les tirs réussis", unite: "paniers", ens: "tirs",
    dire: (t, p) => "Un basketteur a tenté " + t + " tirs et en a réussi " + p + ".",
    poser: t => "Un basketteur a tenté " + t + " tirs cette saison." },
  { sujet: "les romans", unite: "livres", ens: "livres",
    dire: (t, p) => "Une bibliothèque possède " + t + " livres, dont " + p + " romans.",
    poser: t => "Une bibliothèque possède " + t + " livres." },
  { sujet: "les patients guéris", unite: "patients", ens: "patients",
    dire: (t, p) => "Sur " + t + " patients suivis, " + p + " sont guéris au bout d'un mois.",
    poser: t => "Un service hospitalier suit " + t + " patients." },
  { sujet: "le logement", unite: "€", ens: "euros du budget",
    dire: (t, p) => "Un budget mensuel s'élève à " + t + " €, dont " + p + " € pour le logement.",
    poser: t => "Un budget mensuel s'élève à " + t + " €." },
  { sujet: "les spectateurs debout", unite: "spectateurs", ens: "spectateurs",
    dire: (t, p) => "Un concert a réuni " + t + " spectateurs, dont " + p + " placés debout.",
    poser: t => "Un concert a réuni " + t + " spectateurs." },
  { sujet: "les véhicules électriques", unite: "véhicules", ens: "véhicules",
    dire: (t, p) => "Un parking accueille " + t + " véhicules, dont " + p + " électriques.",
    poser: t => "Un parking accueille " + t + " véhicules." },
  { sujet: "la surface bâtie", unite: "m²", ens: "mètres carrés",
    dire: (t, p) => "Un terrain de " + t + " m² comporte " + p + " m² de surface bâtie.",
    poser: t => "Un terrain mesure " + t + " m²." },
  { sujet: "les candidats admis", unite: "candidats", ens: "candidats",
    dire: (t, p) => "Sur " + t + " candidats présentés à un examen, " + p + " ont été admis.",
    poser: t => "Un examen réunit " + t + " candidats." },
  { sujet: "les abonnés mineurs", unite: "abonnés", ens: "abonnés",
    dire: (t, p) => "Un club sportif compte " + t + " abonnés, dont " + p + " mineurs.",
    poser: t => "Un club sportif compte " + t + " abonnés." },
  { sujet: "les courriels indésirables", unite: "courriels", ens: "courriels",
    dire: (t, p) => "Sur " + t + " courriels reçus, " + p + " sont indésirables.",
    poser: t => "Une boîte de messagerie reçoit " + t + " courriels par mois." },
  { sujet: "les pièces conformes", unite: "pièces", ens: "pièces",
    dire: (t, p) => "Un atelier a produit " + t + " pièces, dont " + p + " conformes.",
    poser: t => "Un atelier a produit " + t + " pièces." },
];

/* Taux dont la part tombe toujours sur un entier avec les totaux choisis. */
const TAUX = [4, 5, 8, 10, 12, 15, 16, 20, 24, 25, 30, 32, 35, 40, 45, 50, 55, 60, 64, 70, 75, 80, 85, 90];
const TOTAUX = [20, 25, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 800, 1000, 1200, 2000];

/* Couple (total, taux) donnant une part entière — vérifié, jamais supposé. */
function couple(d) {
  for (let essai = 0; essai < 60; essai++) {
    const t = d === "F" ? pick([20, 50, 100, 200, 400]) : pick(TOTAUX);
    const p = d === "F" ? pick([10, 20, 25, 50, 75]) : pick(TAUX);
    if ((t * p) % 100 === 0) return { total: t, taux: p, part: t * p / 100 };
  }
  return null;
}

/* ═══════════════ POURCENTAGE D'UNE PROPORTION ═══════════════
   Trouver le taux à partir d'une partie et d'un tout. */
const M_PROPORTION = [
  function (d) {
    const c = couple(d); if (!c) return null;
    const s = pick(SITUATIONS);
    return {
      content: s.dire(c.total, c.part) + "\nQuel pourcentage cela représente-t-il ?",
      solution: "On calcule la proportion, puis on la ramène sur 100.\n" +
        c.part + " ÷ " + c.total + " = " + fr(c.part / c.total) + "\n" +
        fr(c.part / c.total) + " × 100 = " + c.taux + "\n" +
        "Cela représente " + c.taux + " % des " + s.ens + ".",
    };
  },
  function (d) {
    if (d === "F") return null;
    /* Comparer deux proportions : le plus grand nombre n'est pas le plus fort taux. */
    const a = couple(d), b = couple(d);
    if (!a || !b || a.taux === b.taux) return null;
    const s1 = pick(SITUATIONS);
    let s2 = pick(SITUATIONS); if (s2 === s1) return null;
    return {
      content: s1.dire(a.total, a.part) + "\n" + s2.dire(b.total, b.part) + "\n" +
        "Dans quel cas la proportion est-elle la plus forte ?",
      solution: "Premier cas : " + a.part + " ÷ " + a.total + " × 100 = " + a.taux + " %\n" +
        "Second cas : " + b.part + " ÷ " + b.total + " × 100 = " + b.taux + " %\n" +
        "La proportion est plus forte dans le " + (a.taux > b.taux ? "premier" : "second") +
        " cas (" + Math.max(a.taux, b.taux) + " % contre " + Math.min(a.taux, b.taux) + " %).\n" +
        "Comparer les effectifs bruts ne suffit pas : c'est le rapport à l'ensemble qui compte.",
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Proportion du complémentaire. */
    const c = couple(d); if (!c || c.taux >= 100) return null;
    const s = pick(SITUATIONS);
    return {
      content: s.dire(c.total, c.part) + "\nQuel pourcentage cela représente-t-il ? " +
        "Et quel pourcentage représente le reste ?",
      solution: c.part + " ÷ " + c.total + " × 100 = " + c.taux + " %\n" +
        "Le reste : " + (c.total - c.part) + " ÷ " + c.total + " × 100 = " + (100 - c.taux) + " %\n" +
        "Vérification : " + c.taux + " + " + (100 - c.taux) + " = 100 %.",
    };
  },
];

/* ═══════════════ APPLIQUER UN POURCENTAGE ═══════════════ */
const M_APPLIQUER = [
  function (d) {
    const c = couple(d); if (!c) return null;
    const s = pick(SITUATIONS);
    return {
      content: "Calcule " + c.taux + " % de " + c.total + ".",
      solution: "Prendre " + c.taux + " % revient à multiplier par " + fr(c.taux / 100) + ".\n" +
        c.total + " × " + c.taux + " ÷ 100 = " + c.part + "\nRésultat : " + c.part + ".",
    };
  },
  function (d) {
    if (d === "F") return null;
    const c = couple(d); if (!c) return null;
    const s = pick(SITUATIONS);
    return {
      content: s.poser(c.total) + "\n" +
        "On sait que " + c.taux + " % concernent " + s.sujet + ".\n" +
        "Combien cela fait-il ?",
      solution: "On prend " + c.taux + " % du total.\n" +
        c.total + " × " + c.taux + " ÷ 100 = " + c.part + "\n" +
        "Cela fait " + c.part + " " + s.unite + ".",
    };
  },
];

/* ═══════════════ AUGMENTATION ET RÉDUCTION ═══════════════ */
const M_EVOLUTION = [
  function (d) {
    const c = couple(d); if (!c) return null;
    const hausse = alea() < 0.5;
    const apres = hausse ? c.total + c.part : c.total - c.part;
    if (apres <= 0) return null;
    return {
      content: "Un article coûte " + c.total + " €. Son prix " +
        (hausse ? "augmente" : "baisse") + " de " + c.taux + " %.\nQuel est le nouveau prix ?",
      solution: "Variation : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " €\n" +
        "Nouveau prix : " + c.total + (hausse ? " + " : " − ") + c.part + " = " + apres + " €\n" +
        "Plus rapidement : × " + fr(hausse ? 1 + c.taux / 100 : 1 - c.taux / 100) + ".",
    };
  },
  function (d) {
    if (d === "F") return null;
    const c = couple(d); if (!c || c.taux >= 100) return null;
    const apres = c.total - c.part;
    return {
      content: "Après une remise de " + c.taux + " %, un article est vendu " + apres + " €.\n" +
        "Quel était son prix initial ?",
      solution: "Après remise, le prix vaut " + (100 - c.taux) + " % du prix initial, " +
        "soit × " + fr((100 - c.taux) / 100) + ".\n" +
        apres + " ÷ " + fr((100 - c.taux) / 100) + " = " + c.total + "\n" +
        "Le prix initial était de " + c.total + " €.",
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Évolutions successives : les pourcentages ne s'additionnent pas. */
    const t1 = pick([10, 20, 25, 50]), t2 = pick([10, 20, 25, 50]);
    const base = pick([200, 400, 800, 1000, 2000]);
    const apres1 = arr2(base * (1 + t1 / 100));
    const apres2 = arr2(apres1 * (1 - t2 / 100));
    const global = arr2((apres2 / base - 1) * 100);
    return {
      content: "Un prix de " + base + " € augmente de " + t1 + " %, puis baisse de " + t2 + " %.\n" +
        "Quel est le prix final ? L'évolution globale est-elle une hausse ou une baisse ?",
      solution: "Après la hausse : " + base + " × " + fr(1 + t1 / 100) + " = " + fr(apres1) + " €\n" +
        "Après la baisse : " + fr(apres1) + " × " + fr(1 - t2 / 100) + " = " + fr(apres2) + " €\n" +
        "Coefficient global : " + fr(1 + t1 / 100) + " × " + fr(1 - t2 / 100) + " = " +
        fr((1 + t1 / 100) * (1 - t2 / 100)) + "\n" +
        "L'évolution globale est une " + (global >= 0 ? "hausse" : "baisse") + " de " +
        fr(Math.abs(global)) + " %.\n" +
        "Les pourcentages ne s'additionnent pas : +" + t1 + " % puis −" + t2 +
        " % ne donne pas " + fr(t1 - t2) + " %.",
    };
  },
];

/* ═══════════════ RETROUVER LE POURCENTAGE D'ÉVOLUTION ═══════════════ */
const M_TAUX = [
  function (d) {
    const c = couple(d); if (!c) return null;
    const hausse = alea() < 0.5;
    const apres = hausse ? c.total + c.part : c.total - c.part;
    if (apres <= 0) return null;
    return {
      content: "Un prix passe de " + c.total + " € à " + apres + " €.\n" +
        "Quel est le pourcentage " + (hausse ? "d'augmentation" : "de baisse") + " ?",
      solution: "Variation : " + apres + " − " + c.total + " = " + (hausse ? "" : "−") + c.part + " €\n" +
        "Pourcentage : " + c.part + " ÷ " + c.total + " × 100 = " + c.taux + " %\n" +
        "C'est une " + (hausse ? "hausse" : "baisse") + " de " + c.taux + " %.",
    };
  },
  function (d) {
    if (d !== "D") return null;
    const c = couple(d); if (!c || c.taux >= 100) return null;
    return {
      content: "Une quantité augmente de " + c.taux + " %, puis revient à sa valeur de départ.\n" +
        "De quel pourcentage a-t-elle baissé ensuite ? (arrondis au dixième)",
      solution: "Partons de 100. Après la hausse : 100 × " + fr(1 + c.taux / 100) + " = " +
        fr(100 + c.taux) + ".\n" +
        "Pour revenir à 100, il faut retirer " + c.taux + " de " + fr(100 + c.taux) + " :\n" +
        c.taux + " ÷ " + fr(100 + c.taux) + " × 100 ≈ " +
        (c.taux / (100 + c.taux) * 100).toFixed(1).replace(".", ",") + " %\n" +
        "La baisse est d'environ " + (c.taux / (100 + c.taux) * 100).toFixed(1).replace(".", ",") +
        " %, et non " + c.taux + " % : les taux ne se compensent pas.",
    };
  },
];

/* ═══════════════ COEFFICIENT MULTIPLICATEUR ═══════════════ */
const M_COEFF = [
  function (d) {
    const t = d === "F" ? pick([5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80]) : pick(TAUX);
    const hausse = alea() < 0.5;
    const k = arr2(hausse ? 1 + t / 100 : 1 - t / 100);
    return {
      content: "Quel coefficient multiplicateur correspond à une " +
        (hausse ? "hausse" : "baisse") + " de " + t + " % ?",
      solution: (hausse
        ? "Une hausse de " + t + " % donne 100 % + " + t + " % = " + (100 + t) + " %."
        : "Une baisse de " + t + " % laisse 100 % − " + t + " % = " + (100 - t) + " %.") +
        "\nCoefficient : " + (hausse ? 100 + t : 100 - t) + " ÷ 100 = " + fr(k) +
        "\nRésultat : × " + fr(k) + ".",
    };
  },
  function (d) {
    if (d === "F") return null;
    const t = pick(TAUX);
    const hausse = alea() < 0.5;
    const k = arr2(hausse ? 1 + t / 100 : 1 - t / 100);
    return {
      content: "Une quantité est multipliée par " + fr(k) + ".\n" +
        "À quelle évolution en pourcentage cela correspond-il ?",
      solution: fr(k) + " × 100 = " + fr(k * 100) + " %\n" +
        fr(k * 100) + " − 100 = " + (hausse ? "+" : "−") + t + "\n" +
        "C'est une " + (hausse ? "hausse" : "baisse") + " de " + t + " %.",
    };
  },
  function (d) {
    if (d !== "D") return null;
    const t1 = pick([10, 20, 25, 40, 50]), t2 = pick([10, 20, 25, 40, 50]);
    const k = arr2((1 + t1 / 100) * (1 - t2 / 100));
    return {
      content: "Une hausse de " + t1 + " % est suivie d'une baisse de " + t2 + " %.\n" +
        "Quel est le coefficient multiplicateur global ? Quelle évolution globale cela représente-t-il ?",
      solution: "Coefficients : × " + fr(1 + t1 / 100) + " puis × " + fr(1 - t2 / 100) + "\n" +
        "Coefficient global : " + fr(1 + t1 / 100) + " × " + fr(1 - t2 / 100) + " = " + fr(k) + "\n" +
        fr(k) + " × 100 − 100 = " + fr(k * 100 - 100) + "\n" +
        "C'est une " + (k >= 1 ? "hausse" : "baisse") + " globale de " +
        fr(Math.abs(k * 100 - 100)) + " %.",
    };
  },
];


/* ═══════════════ EXPRIMER EN POURCENTAGE ═══════════════
   Proche de « Pourcentage d'une proportion », mais centrée sur la conversion
   d'une écriture (fraction, décimal) en pourcentage. */
const M_EXPRIMER = [
  function (d) {
    const c = couple(d); if (!c) return null;
    return {
      content: "Exprime la fraction " + c.part + "/" + c.total + " en pourcentage.",
      solution: "On ramène la fraction sur 100.\n" +
        c.part + " ÷ " + c.total + " = " + fr(c.part / c.total) + "\n" +
        fr(c.part / c.total) + " × 100 = " + c.taux + "\n" +
        "Résultat : " + c.taux + " %.",
    };
  },
  function (d) {
    const t = d === "F" ? pick([10, 20, 25, 50, 75]) : pick(TAUX);
    const dec = arr2(t / 100);
    return {
      content: "Exprime " + fr(dec) + " en pourcentage.",
      solution: "Un pourcentage est une proportion sur 100.\n" +
        fr(dec) + " × 100 = " + t + "\nRésultat : " + t + " %.",
    };
  },
  function (d) {
    if (d === "F") return null;
    const c = couple(d); if (!c || c.taux >= 100) return null;
    const s = pick(SITUATIONS);
    return {
      content: s.dire(c.total, c.part) + "\nExprime cette proportion en pourcentage, " +
        "puis sous forme décimale.",
      solution: c.part + " ÷ " + c.total + " = " + fr(c.part / c.total) + "\n" +
        "En pourcentage : " + fr(c.part / c.total) + " × 100 = " + c.taux + " %\n" +
        "Sous forme décimale : " + fr(c.taux / 100) + ".",
    };
  },
];

/* ═══════════════ CALCULER UNE REMISE ═══════════════ */
const M_REMISE = [
  function (d) {
    const c = couple(d); if (!c || c.taux >= 100) return null;
    return {
      content: "Un article coûte " + c.total + " €. Le magasin accorde une remise de " +
        c.taux + " %.\nQuel est le montant de la remise ?",
      solution: "Montant de la remise : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " €\n" +
        "La remise s'élève à " + c.part + " €.",
    };
  },
  function (d) {
    if (d === "F") return null;
    const c = couple(d); if (!c || c.taux >= 100) return null;
    return {
      content: "Un article affiché à " + c.total + " € bénéficie d'une remise de " + c.taux + " %.\n" +
        "Quel est le montant de la remise, et quel est le prix à payer ?",
      solution: "Remise : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " €\n" +
        "Prix à payer : " + c.total + " − " + c.part + " = " + (c.total - c.part) + " €\n" +
        "(Ou directement : " + c.total + " × " + fr(1 - c.taux / 100) + " = " + (c.total - c.part) + " €.)",
    };
  },
  function (d) {
    if (d !== "D") return null;
    const c = couple(d); if (!c || c.taux >= 100) return null;
    return {
      content: "Un article coûte " + c.total + " €. Après remise, il est vendu " +
        (c.total - c.part) + " €.\nQuel est le pourcentage de remise ?",
      solution: "Montant de la remise : " + c.total + " − " + (c.total - c.part) + " = " + c.part + " €\n" +
        "Pourcentage : " + c.part + " ÷ " + c.total + " × 100 = " + c.taux + "\n" +
        "La remise est de " + c.taux + " %.",
    };
  },
];

/* ═══════════════ CALCULER UNE AUGMENTATION ═══════════════ */
const M_AUGMENTATION = [
  function (d) {
    const c = couple(d); if (!c) return null;
    return {
      content: "Un loyer de " + c.total + " € augmente de " + c.taux + " %.\n" +
        "Quel est le montant de l'augmentation ?",
      solution: "Augmentation : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " €\n" +
        "Le loyer augmente de " + c.part + " €.",
    };
  },
  function (d) {
    if (d === "F") return null;
    const c = couple(d); if (!c) return null;
    const quoi = pick(["un salaire", "un abonnement", "un loyer", "un tarif", "une cotisation"]);
    return {
      content: "Après une augmentation de " + c.taux + " %, " + quoi + " de " + c.total +
        " € passe à combien ?",
      solution: "Augmentation : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " €\n" +
        "Nouveau montant : " + c.total + " + " + c.part + " = " + (c.total + c.part) + " €\n" +
        "(Ou directement : " + c.total + " × " + fr(1 + c.taux / 100) + ".)",
    };
  },
  function (d) {
    if (d !== "D") return null;
    const c = couple(d); if (!c) return null;
    return {
      content: "Un montant passe de " + c.total + " € à " + (c.total + c.part) + " €.\n" +
        "Quel est le montant de l'augmentation, et à quel pourcentage correspond-elle ?",
      solution: "Augmentation : " + (c.total + c.part) + " − " + c.total + " = " + c.part + " €\n" +
        "Pourcentage : " + c.part + " ÷ " + c.total + " × 100 = " + c.taux + "\n" +
        "C'est une hausse de " + c.taux + " %.",
    };
  },
];

/* ═══════════════ APPLIQUER UNE BAISSE ═══════════════ */
const M_BAISSE = [
  function (d) {
    const c = couple(d); if (!c || c.taux >= 100) return null;
    const quoi = pick(["Un prix", "Un effectif", "Une consommation", "Une production", "Un stock"]);
    return {
      content: quoi + " de " + c.total + " baisse de " + c.taux + " %.\n" +
        "Quelle est la nouvelle valeur ?",
      solution: "Baisse : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + "\n" +
        "Nouvelle valeur : " + c.total + " − " + c.part + " = " + (c.total - c.part) + "\n" +
        "(Ou directement : " + c.total + " × " + fr(1 - c.taux / 100) + ".)",
    };
  },
  function (d) {
    if (d === "F") return null;
    const c = couple(d); if (!c || c.taux >= 100) return null;
    return {
      content: "La consommation d'eau d'une commune était de " + c.total +
        " m³. Elle a baissé de " + c.taux + " %.\n" +
        "Quelle est la consommation actuelle ? Quelle quantité a été économisée ?",
      solution: "Économie : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " m³\n" +
        "Consommation actuelle : " + c.total + " − " + c.part + " = " + (c.total - c.part) + " m³",
    };
  },
  function (d) {
    if (d !== "D") return null;
    const c = couple(d); if (!c || c.taux >= 100) return null;
    return {
      content: "Après une baisse de " + c.taux + " %, une valeur vaut " + (c.total - c.part) + ".\n" +
        "Quelle était la valeur de départ ?",
      solution: "Après la baisse, il reste " + (100 - c.taux) + " % de la valeur de départ, " +
        "soit × " + fr(1 - c.taux / 100) + ".\n" +
        (c.total - c.part) + " ÷ " + fr(1 - c.taux / 100) + " = " + c.total + "\n" +
        "La valeur de départ était " + c.total + ".",
    };
  },
];

/* ═══════════════ CALCULER UN TAUX D'ÉVOLUTION ═══════════════ */
const M_TAUXEVOL = [
  function (d) {
    const c = couple(d); if (!c) return null;
    const hausse = alea() < 0.5;
    const apres = hausse ? c.total + c.part : c.total - c.part;
    if (apres <= 0) return null;
    return {
      content: "Une valeur passe de " + c.total + " à " + apres + ".\n" +
        "Calcule le taux d'évolution, en pourcentage.",
      solution: "Variation : " + apres + " − " + c.total + " = " + (hausse ? "" : "−") + c.part + "\n" +
        "Taux : " + (hausse ? "" : "−") + c.part + " ÷ " + c.total + " × 100 = " +
        (hausse ? "" : "−") + c.taux + "\n" +
        "Le taux d'évolution est de " + (hausse ? "+" : "−") + c.taux + " %.",
    };
  },
  function (d) {
    if (d === "F") return null;
    const c = couple(d); if (!c) return null;
    const hausse = alea() < 0.5;
    const apres = hausse ? c.total + c.part : c.total - c.part;
    if (apres <= 0) return null;
    const k = arr2(apres / c.total);
    return {
      content: "Une population passe de " + c.total + " à " + apres + " habitants.\n" +
        "Calcule le coefficient multiplicateur, puis le taux d'évolution.",
      solution: "Coefficient : " + apres + " ÷ " + c.total + " = " + fr(k) + "\n" +
        "Taux : " + fr(k) + " × 100 − 100 = " + fr(k * 100 - 100) + "\n" +
        "C'est une " + (hausse ? "hausse" : "baisse") + " de " + c.taux + " %.",
    };
  },
  function (d) {
    if (d !== "D") return null;
    const t1 = pick([10, 20, 25, 50]), t2 = pick([10, 20, 25, 50]);
    const base = pick([200, 400, 800, 1000]);
    const a1 = arr2(base * (1 + t1 / 100));
    const a2 = arr2(a1 * (1 + t2 / 100));
    const k = arr2(a2 / base);
    return {
      content: "Une valeur de " + base + " augmente de " + t1 + " %, puis de nouveau de " + t2 + " %.\n" +
        "Quel est le taux d'évolution global ?",
      solution: "Après la première hausse : " + base + " × " + fr(1 + t1 / 100) + " = " + fr(a1) + "\n" +
        "Après la seconde : " + fr(a1) + " × " + fr(1 + t2 / 100) + " = " + fr(a2) + "\n" +
        "Coefficient global : " + fr(a2) + " ÷ " + base + " = " + fr(k) + "\n" +
        "Taux global : " + fr(k * 100 - 100) + " %\n" +
        "Ce n'est pas " + (t1 + t2) + " % : les taux ne s'additionnent pas.",
    };
  },
];

/* ═══════════════ DU HT AU TTC ═══════════════
   Les taux de TVA français : 20 %, 10 %, 5,5 %. Les montants HT sont choisis
   multiples de 1000 pour que 5,5 % tombe juste au centime. */
const TVA = [20, 10, 5.5];
const M_TVA = [
  function (d) {
    const taux = d === "F" ? pick([20, 10]) : pick(TVA);
    const ht = (d === "F" ? ri(2, 60) * 10 : ri(2, 200) * 10);
    const tva = arr2(ht * taux / 100);
    if (!Number.isInteger(tva * 100)) return null;
    return {
      content: "Un article coûte " + ht + " € hors taxes. La TVA est de " + fr(taux) + " %.\n" +
        "Quel est le montant de la TVA, puis le prix TTC ?",
      solution: "TVA : " + ht + " × " + fr(taux) + " ÷ 100 = " + fr(tva) + " €\n" +
        "Prix TTC : " + ht + " + " + fr(tva) + " = " + fr(ht + tva) + " €\n" +
        "(Ou directement : " + ht + " × " + fr3(1 + taux / 100) + " = " + fr(ht + tva) + " €.)",
    };
  },
  function (d) {
    if (d === "F") return null;
    const taux = pick(TVA);
    const ht = ri(2, 150) * 10;
    const ttc = arr2(ht * (1 + taux / 100));
    if (!Number.isInteger(ttc * 100)) return null;
    return {
      content: "Un article est vendu " + fr(ttc) + " € TTC, avec une TVA de " + fr(taux) + " %.\n" +
        "Quel est son prix hors taxes ?",
      solution: "Le prix TTC vaut " + fr(100 + taux) + " % du prix HT, soit × " +
        fr3(1 + taux / 100) + ".\n" +
        fr(ttc) + " ÷ " + fr3(1 + taux / 100) + " = " + ht + " €\n" +
        "Le prix hors taxes est de " + ht + " €.",
    };
  },
  function (d) {
    if (d !== "D") return null;
    const taux = pick(TVA);
    const ht = ri(5, 300) * 10;
    const ttc = arr2(ht * (1 + taux / 100));
    if (!Number.isInteger(ttc * 100)) return null;
    return {
      content: "Un artisan facture " + fr(ttc) + " € TTC. La TVA appliquée est de " +
        fr(taux) + " %.\nQuel est le montant de la TVA contenu dans cette facture ?",
      solution: "Prix HT : " + fr(ttc) + " ÷ " + fr3(1 + taux / 100) + " = " + ht + " €\n" +
        "Montant de la TVA : " + fr(ttc) + " − " + ht + " = " + fr(ttc - ht) + " €\n" +
        "Attention : la TVA ne se calcule pas en prenant " + fr(taux) + " % du prix TTC.",
    };
  },
];

/* ═══════════════ FAMILLES EN CONTEXTE ═══════════════ */
const M_MAGASIN_SPORT = [
  function (d) {
    const c = couple(d); if (!c || c.taux >= 100) return null;
    const art = pick(["une paire de baskets", "un ballon", "une raquette", "un survêtement",
                      "un vélo", "une paire de skis", "un sac de sport"]);
    if (d === "F") {
      return {
        content: "Dans un magasin de sport, " + art + " à " + c.total + " € est soldée de " +
          c.taux + " %.\nQuel est le prix après remise ?",
        solution: "Remise : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " €\n" +
          "Prix payé : " + c.total + " − " + c.part + " = " + (c.total - c.part) + " €",
      };
    }
    const c2 = couple(d);
    if (!c2 || c2.taux >= 100 || c2.total === c.total) return null;
    if (d === "M") {
      return {
        content: "Dans un magasin de sport, " + art + " coûte " + c.total + " € et bénéficie de " +
          c.taux + " % de remise. Un autre article à " + c2.total + " € est remisé de " +
          c2.taux + " %.\nQuel est le montant total à payer pour les deux ?",
        solution: "Premier article : " + c.total + " × " + fr(1 - c.taux / 100) + " = " +
          (c.total - c.part) + " €\n" +
          "Second article : " + c2.total + " × " + fr(1 - c2.taux / 100) + " = " +
          (c2.total - c2.part) + " €\n" +
          "Total : " + (c.total - c.part) + " + " + (c2.total - c2.part) + " = " +
          (c.total - c.part + c2.total - c2.part) + " €",
      };
    }
    return {
      content: "Un magasin de sport affiche " + art + " à " + c.total + " €. Une première " +
        "démarque retire " + c.taux + " %, puis une seconde retire encore 10 % du prix soldé.\n" +
        "Quel est le prix final ? Quelle est la remise globale en pourcentage ?",
      solution: "Après la première démarque : " + c.total + " × " + fr(1 - c.taux / 100) + " = " +
        (c.total - c.part) + " €\n" +
        "Après la seconde : " + (c.total - c.part) + " × 0,9 = " + fr((c.total - c.part) * 0.9) + " €\n" +
        "Coefficient global : " + fr(1 - c.taux / 100) + " × 0,9 = " + fr((1 - c.taux / 100) * 0.9) + "\n" +
        "Remise globale : 100 − " + fr((1 - c.taux / 100) * 0.9 * 100) + " = " +
        fr(100 - (1 - c.taux / 100) * 0.9 * 100) + " %\n" +
        "Ce n'est pas " + (c.taux + 10) + " % : les remises ne s'additionnent pas.",
    };
  },
];

const M_TICKET = [
  function (d) {
    const c = couple(d); if (!c) return null;
    const quoi = pick(["un ticket de cinéma", "un ticket de bus", "un billet de train",
                       "un ticket d'entrée au musée", "un abonnement de piscine"]);
    if (d === "F") {
      return {
        content: "Le prix " + (quoi.startsWith("un a") ? "d'" : "d'") + quoi.slice(3) +
          " est de " + c.total + " €. Il augmente de " + c.taux + " %.\nQuel est le nouveau prix ?",
        solution: "Hausse : " + c.total + " × " + c.taux + " ÷ 100 = " + c.part + " €\n" +
          "Nouveau prix : " + c.total + " + " + c.part + " = " + (c.total + c.part) + " €",
      };
    }
    if (d === "M") {
      const nb = pick([10, 20, 50, 100]);
      return {
        content: "Le prix d'" + quoi.slice(3) + " passe de " + c.total + " € à " +
          (c.total + c.part) + " €.\nQuel est le pourcentage de hausse ? " +
          "Combien coûteront " + nb + " tickets au nouveau tarif ?",
        solution: "Hausse : " + (c.total + c.part) + " − " + c.total + " = " + c.part + " €\n" +
          "Pourcentage : " + c.part + " ÷ " + c.total + " × 100 = " + c.taux + " %\n" +
          nb + " tickets : " + nb + " × " + (c.total + c.part) + " = " +
          (nb * (c.total + c.part)) + " €",
      };
    }
    const t2 = pick([5, 10, 20]);
    const apres1 = c.total + c.part;
    const apres2 = arr2(apres1 * (1 + t2 / 100));
    return {
      content: "Le prix d'" + quoi.slice(3) + " est de " + c.total + " €. Il augmente de " +
        c.taux + " %, puis de " + t2 + " % l'année suivante.\n" +
        "Quel est le prix final ? Quelle est la hausse globale en pourcentage ?",
      solution: "Après la première hausse : " + c.total + " × " + fr(1 + c.taux / 100) + " = " +
        apres1 + " €\n" +
        "Après la seconde : " + apres1 + " × " + fr(1 + t2 / 100) + " = " + fr(apres2) + " €\n" +
        "Coefficient global : " + fr(1 + c.taux / 100) + " × " + fr(1 + t2 / 100) + " = " +
        fr((1 + c.taux / 100) * (1 + t2 / 100)) + "\n" +
        "Hausse globale : " + fr(((1 + c.taux / 100) * (1 + t2 / 100) - 1) * 100) + " %, " +
        "et non " + (c.taux + t2) + " %.",
    };
  },
];

const M_SOLDES = [
  function (d) {
    /* Comparer deux offres : la meilleure n'est pas toujours celle qui affiche
       le plus gros pourcentage. */
    const prix = pick([40, 50, 60, 80, 100, 120, 200]);
    const t1 = pick([20, 25, 30, 40, 50]);
    const remiseFixe = pick([10, 15, 20, 25, 30]);
    const avecTaux = arr2(prix * (1 - t1 / 100));
    const avecFixe = prix - remiseFixe;
    if (avecFixe <= 0 || avecTaux === avecFixe) return null;
    if (d === "F") {
      const t2 = pick([10, 15, 20, 30, 40].filter(x => x !== t1));
      return {
        content: "Deux magasins soldent le même article à " + prix + " € : le premier applique " +
          t1 + " % de remise, le second " + t2 + " %.\nOù l'article est-il le moins cher ?",
        solution: "Premier magasin : " + prix + " × " + fr(1 - t1 / 100) + " = " + fr(avecTaux) + " €\n" +
          "Second magasin : " + prix + " × " + fr(1 - t2 / 100) + " = " + fr(prix * (1 - t2 / 100)) + " €\n" +
          "L'article est moins cher au " + (t1 > t2 ? "premier" : "second") + " magasin.",
      };
    }
    return {
      content: "Un article coûte " + prix + " €. Le magasin A propose " + t1 +
        " % de remise, le magasin B une réduction de " + remiseFixe + " €.\n" +
        "Quelle offre est la plus avantageuse ?",
      solution: "Magasin A : remise de " + prix + " × " + t1 + " ÷ 100 = " +
        fr(prix * t1 / 100) + " €, soit " + fr(avecTaux) + " € à payer.\n" +
        "Magasin B : " + prix + " − " + remiseFixe + " = " + avecFixe + " € à payer.\n" +
        "L'offre la plus avantageuse est celle du magasin " +
        (avecTaux < avecFixe ? "A" : "B") + " (" + fr(Math.min(avecTaux, avecFixe)) + " €).\n" +
        "Un pourcentage et une somme fixe ne se comparent qu'après calcul.",
    };
  },
];

/* ═══════════════ TABLE DES FAMILLES ═══════════════ */
const FAMILLES = {
  "Pourcentage d'une proportion":  M_PROPORTION,
  "Appliquer un pourcentage":      M_APPLIQUER,
  "Augmentation et réduction":     M_EVOLUTION,
  "Retrouver le pourcentage":      M_TAUX,
  "Coefficient multiplicateur":    M_COEFF,
  "Exprimer en pourcentage":       M_EXPRIMER,
  "Calculer une remise":           M_REMISE,
  "Calculer une augmentation":     M_AUGMENTATION,
  "Appliquer une baisse":          M_BAISSE,
  "Calculer un taux d'évolution":  M_TAUXEVOL,
  "Du HT au TTC":                  M_TVA,
  "La remise du magasin de sport": M_MAGASIN_SPORT,
  "La hausse du ticket":           M_TICKET,
  "Le comparateur de soldes":      M_SOLDES,
};

const cle = t => String(t || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").map(m => m.replace(/s$/, "")).join(" ");
const VIDES = new Set(["le","la","l","un","une","de","du","d","en","et","sur","avec","a","au","aux","pour","par"]);
const mots = t => new Set(cle(t).split(" ").filter(m => m && !VIDES.has(m)));
function memeEnsemble(a, b) {
  const A = mots(a), B = mots(b);
  if (A.size !== B.size) return false;
  for (const m of A) if (!B.has(m)) return false;
  return true;
}
const ALIAS = {};
Object.keys(FAMILLES).forEach(f => { ALIAS[cle(f)] = f; });
[["Pourcentage d'une classe", "Pourcentage d'une proportion"],
 ["Proportion en pourcentage", "Pourcentage d'une proportion"],
 ["Calculer un pourcentage", "Appliquer un pourcentage"],
 ["Prendre un pourcentage", "Appliquer un pourcentage"],
 ["Hausse et baisse", "Augmentation et réduction"],
 ["Augmentation et diminution", "Augmentation et réduction"],
 ["Les soldes", "Augmentation et réduction"],
 ["Taux d'évolution", "Retrouver le pourcentage"],
 ["Retrouver le taux", "Retrouver le pourcentage"],
 ["Le coefficient multiplicateur", "Coefficient multiplicateur"],
].forEach(([a, c]) => { ALIAS[cle(a)] = c; });

function canonique(f) {
  const k = cle(f);
  if (ALIAS[k]) return ALIAS[k];
  return Object.keys(FAMILLES).find(n => memeEnsemble(n, f)) || null;
}

/* ═══════════════ GÉNÉRATION ═══════════════ */
function besoinsDepuis(dej) {
  const v = { F: Math.round(CIBLE * REPARTITION.F), M: Math.round(CIBLE * REPARTITION.M) };
  v.D = CIBLE - v.F - v.M;
  return { F: Math.max(0, v.F - dej.F), M: Math.max(0, v.M - dej.M), D: Math.max(0, v.D - dej.D) };
}
/* Clé de déduplication : l'énoncé complet, espaces et casse uniformisés. */
const cleEnonce = t => String(t).replace(/\s+/g, " ").trim().toLowerCase();

function genererFamille(nom, besoins, vus) {
  const modeles = FAMILLES[nom];
  const sortie = [];
  for (const d of ["F", "M", "D"]) {
    let reste = besoins[d], essais = 0;
    while (reste > 0 && essais < reste * 400 + 4000) {
      essais++;
      const e = pick(modeles)(d);
      if (!e) continue;
      const k = cleEnonce(e.content);
      if (vus.has(k)) continue;
      vus.add(k);
      sortie.push({ d, content: e.content, solution: e.solution });
      reste--;
    }
    if (reste > 0) console.warn(`  ⚠ ${nom} / ${LIBELLE[d]} : ${reste} énoncé(s) non produit(s).`);
  }
  return sortie;
}

/* ═══════════════ APERÇU ═══════════════ */
if (APERCU) {
  const f = ARGS[ARGS.indexOf("--apercu") + 1];
  const cherche = f && !f.startsWith("--") ? cle(f) : null;
  console.log("=== APERÇU (aucune base contactée) ===\n");
  const lignes = [];
  for (const nom of Object.keys(FAMILLES)) {
    if (cherche && !cle(nom).includes(cherche)) continue;
    alea = mulberry32(GRAINE + nom.length * 7919);
    const ex = genererFamille(nom, besoinsDepuis({ F: 0, M: 0, D: 0 }), new Set());
    const n = { F: 0, M: 0, D: 0 }; ex.forEach(e => n[e.d]++);
    lignes.push({ famille: nom, total: ex.length, Facile: n.F, Moyen: n.M, Difficile: n.D });
    if (cherche) {
      for (const d of ["F", "M", "D"]) {
        const e = ex.find(x => x.d === d);
        if (!e) continue;
        console.log("── " + nom + " · " + LIBELLE[d] + " ──");
        console.log(e.content);
        console.log("   → " + e.solution.replace(/\n/g, "\n     ") + "\n");
      }
    }
  }
  console.table(lignes);
  process.exit(0);
}

/* ═══════════════ BASE ═══════════════ */
const { Pool } = require("pg");
if (!process.env.DATABASE_URL) { console.error("✗ DATABASE_URL manquant (ou --apercu)."); process.exit(1); }
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  const { rows: brut } = await pool.query(
    `SELECT id, title, content, solution, level, subject, difficulty, classe, chapitre, type, famille
       FROM exercises WHERE chapitre ILIKE '%pourcentage%' ORDER BY id`);
  if (!brut.length) { console.log("Chapitre « Pourcentages » introuvable."); await pool.end(); return; }

  const maj = (t, ch, def) => { const c = new Map();
    t.forEach(l => { const v = l[ch]; if (v != null && String(v).trim() !== "") c.set(v, (c.get(v) || 0) + 1); });
    return c.size ? [...c.entries()].sort((a, b) => b[1] - a[1])[0][0] : def; };
  const CHAPITRE = maj(brut, "chapitre", "Pourcentages");
  console.log(`Chapitre « ${CHAPITRE} » : ${brut.length} exercice(s) en base.\n`);

  const parFam = new Map();
  brut.forEach(r => { if (!r.famille) return; const k = cle(r.famille);
    if (!parFam.has(k)) parFam.set(k, { nom: r.famille, items: [] }); parFam.get(k).items.push(r); });

  const vus = new Set(brut.map(r => cleEnonce(r.content)));
  const aInserer = [], rapport = [], inconnues = [];

  for (const [, g] of parFam) {
    const canon = canonique(g.nom);
    if (!canon) { inconnues.push(g.nom); continue; }
    const dej = { F: 0, M: 0, D: 0 };
    g.items.forEach(i => { const d = i.difficulty === "Facile" ? "F" : i.difficulty === "Moyen" ? "M"
      : i.difficulty === "Difficile" ? "D" : null; if (d) dej[d]++; });
    alea = mulberry32(GRAINE + canon.length * 7919);
    const neufs = genererFamille(canon, besoinsDepuis(dej), vus);
    const modele = { level: maj(g.items, "level", "college"), subject: maj(g.items, "subject", "Proportionnalité"),
                     classe: maj(g.items, "classe", "4ème"), type: maj(g.items, "type", "exercice") };
    let num = 0; g.items.forEach(i => { const m = String(i.title || "").match(/(\d+)\s*$/); if (m) num = Math.max(num, +m[1]); });
    neufs.forEach(e => { num++; aInserer.push({ title: `${g.nom} ${num}`, content: e.content,
      solution: e.solution, difficulty: LIBELLE[e.d], level: modele.level, subject: modele.subject,
      classe: modele.classe, chapitre: CHAPITRE, type: modele.type, famille: g.nom }); });
    rapport.push({ famille: g.nom, modele: canon, avant: g.items.length,
                   ajoutes: neufs.length, apres: g.items.length + neufs.length });
  }

  console.table(rapport);
  const dd = {}; aInserer.forEach(e => { dd[e.difficulty] = (dd[e.difficulty] || 0) + 1; });
  console.log(`Total à insérer : ${aInserer.length} — Facile ${dd.Facile||0} · Moyen ${dd.Moyen||0} · Difficile ${dd.Difficile||0}`);
  if (inconnues.length) console.log("\n⚠ Familles sans générateur :", inconnues.join(" | "));

  if (!EXECUTE) { console.log("\n(simulation — relancez avec --execute)"); await pool.end(); return; }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  fs.writeFileSync(`pourcentages-avant-generation-${stamp}.json`, JSON.stringify(brut, null, 2), "utf8");
  console.log(`\nSauvegarde : pourcentages-avant-generation-${stamp}.json`);

  const T = 200;
  for (let i = 0; i < aInserer.length; i += T) {
    const lot = aInserer.slice(i, i + T);
    const vals = [], par_ = [];
    lot.forEach((e, j) => { const b = j * 10;
      vals.push(`($${b+1},$${b+2},$${b+3},$${b+4},$${b+5},$${b+6},$${b+7},$${b+8},$${b+9},$${b+10})`);
      par_.push(e.title, e.content, e.level, e.subject, e.difficulty, e.solution, e.classe,
                e.chapitre, e.type, e.famille); });
    await pool.query(`INSERT INTO exercises
      (title, content, level, subject, difficulty, solution, classe, chapitre, type, famille)
      VALUES ${vals.join(",")}`, par_);
    console.log(`  ${Math.min(i + T, aInserer.length)} / ${aInserer.length}`);
  }

  const { rows: apres } = await pool.query(
    `SELECT COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS n
       FROM exercises WHERE chapitre = $1 GROUP BY 1 ORDER BY n DESC, famille`, [CHAPITRE]);
  console.log("\nFamilles après :"); console.table(apres);
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
