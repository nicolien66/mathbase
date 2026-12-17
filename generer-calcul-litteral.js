/* Polymathes — generer-calcul-litteral.js
   Porte chaque famille du chapitre « Calcul littéral » à 100 exercices.

   ── PRINCIPE ─────────────────────────────────────────────────────────────
   Le calcul littéral ne pardonne pas l'à-peu-près : un développement faux
   passerait inaperçu à la relecture. Les énoncés ne sont donc jamais écrits
   « à la main » — ils sont produits à partir de POLYNÔMES représentés par
   leurs coefficients entiers, et le résultat est CALCULÉ par le moteur
   (produit, somme, différence). L'énoncé et le corrigé viennent du même
   objet : ils ne peuvent pas diverger.

   Un polynôme est un tableau de coefficients, terme constant en tête :
       [4, -5, 6]  ↔  6x² − 5x + 4

   · Répartition pour 100 : 20 faciles, 30 moyens, 50 difficiles.
   · La difficulté fait grandir les coefficients et le nombre de termes.
   · Tirage déterministe, déduplication sur l'énoncé complet.

   ── USAGE ────────────────────────────────────────────────────────────────
     node generer-calcul-litteral.js --apercu
     node generer-calcul-litteral.js --apercu "Distributivité"
     $env:DATABASE_URL = "postgresql://..."
     node generer-calcul-litteral.js            # simulation
     node generer-calcul-litteral.js --execute
*/

"use strict";
const fs = require("fs");

const ARGS    = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const APERCU  = ARGS.includes("--apercu");
const opt = (n, d) => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] ? +ARGS[i + 1] : d; };
const CIBLE  = opt("--cible", 100);
const GRAINE = opt("--graine", 20260815);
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
const nonNul = n => { let v = 0; while (v === 0) v = ri(-n, n); return v; };
const positif = n => ri(1, n);

/* ═══════════════ MOTEUR DE POLYNÔMES ═══════════════ */
const MOINS = "−";
function mul(p, q) {
  const r = new Array(p.length + q.length - 1).fill(0);
  for (let i = 0; i < p.length; i++)
    for (let j = 0; j < q.length; j++) r[i + j] += p[i] * q[j];
  return net(r);
}
function add(p, q) {
  const r = new Array(Math.max(p.length, q.length)).fill(0);
  for (let i = 0; i < r.length; i++) r[i] = (p[i] || 0) + (q[i] || 0);
  return net(r);
}
const opp = p => p.map(c => -c);
const sub = (p, q) => add(p, opp(q));
/* Retire les zéros de tête (degré réel). */
function net(p) {
  const r = p.slice();
  while (r.length > 1 && r[r.length - 1] === 0) r.pop();
  return r;
}
const evalue = (p, x) => p.reduce((s, c, i) => s + c * Math.pow(x, i), 0);

/* ── Écriture d'un monôme puis d'un polynôme ──
   On respecte les usages : 1x s'écrit x, −1x s'écrit −x, x¹ s'écrit x. */
const EXP = ["", "", "²", "³", "⁴"];
function monome(c, deg, premier) {
  if (c === 0) return "";
  const signe = c < 0 ? (premier ? MOINS : " " + MOINS + " ") : (premier ? "" : " + ");
  const a = Math.abs(c);
  let corps;
  if (deg === 0) corps = String(a);
  else corps = (a === 1 ? "" : String(a)) + "x" + EXP[deg];
  return signe + corps;
}
function fmt(p) {
  const q = net(p);
  let s = "", premier = true;
  for (let d = q.length - 1; d >= 0; d--) {
    if (q[d] === 0) continue;
    s += monome(q[d], d, premier);
    premier = false;
  }
  return s === "" ? "0" : s;
}
/* Un facteur entre parenthèses : (2x + 3). Inutile si un seul terme. */
function facteur(p) {
  const q = net(p);
  const termes = q.filter(c => c !== 0).length;
  return termes > 1 ? "(" + fmt(q) + ")" : fmt(q);
}
/* Enchaîne plusieurs polynômes en une seule expression, sans jamais produire
   « + − » : chaque terme porte son propre signe, comme on l'écrit à la main.
   [3x+5] puis [−2x+4] donne « 3x + 5 − 2x + 4 ». */
function suite(pols) {
  let s = "", premier = true;
  pols.forEach(p => {
    const q = net(p);
    for (let deg = q.length - 1; deg >= 0; deg--) {
      if (q[deg] === 0) continue;
      s += monome(q[deg], deg, premier);
      premier = false;
    }
  });
  return s === "" ? "0" : s;
}

/* Écriture d'un entier avec le signe typographique. */
const ent = n => (n < 0 ? MOINS + Math.abs(n) : String(n));

/* ═══════════════ DISTRIBUTIVITÉ ═══════════════ */
const M_DISTRIB = [
  /* Simple : k(ax + b) */
  function (d) {
    const amp = d === "F" ? 6 : d === "M" ? 9 : 12;
    const k = nonNul(amp);
    const p = [nonNul(amp), nonNul(amp)];          // b + ax
    const r = mul([k], p);
    return {
      content: "Développe et réduis :\n" + (k < 0 ? "(" + ent(k) + ")" : ent(k)) +
        facteur(p) + " = …",
      solution: "On multiplie chaque terme de la parenthèse par " + ent(k) + ".\n" +
        ent(k) + " × " + fmt([0, p[1]]) + " = " + fmt([0, k * p[1]]) + "\n" +
        ent(k) + " × " + ent(p[0]) + " = " + ent(k * p[0]) + "\n" +
        "Résultat : " + fmt(r),
      _v: { facteurs: [[k], p], produit: r },
    };
  },
  /* Simple avec x en facteur : ax(bx + c) */
  function (d) {
    if (d === "F") return null;
    const amp = d === "M" ? 7 : 11;
    const a = nonNul(amp);
    const p = [nonNul(amp), nonNul(amp)];
    const f = [0, a];                               // ax
    const r = mul(f, p);
    return {
      content: "Développe et réduis :\n" + fmt(f) + facteur(p) + " = …",
      solution: "On multiplie chaque terme de la parenthèse par " + fmt(f) + ".\n" +
        fmt(f) + " × " + fmt([0, p[1]]) + " = " + fmt([0, 0, a * p[1]]) + "\n" +
        fmt(f) + " × " + ent(p[0]) + " = " + fmt([0, a * p[0]]) + "\n" +
        "Résultat : " + fmt(r),
      _v: { facteurs: [f, p], produit: r },
    };
  },
  /* Double distributivité : (ax + b)(cx + d) */
  function (d) {
    if (d === "F") return null;
    const amp = d === "M" ? 6 : 10;
    const p = [nonNul(amp), nonNul(amp)];
    const q = [nonNul(amp), nonNul(amp)];
    const r = mul(p, q);
    return {
      content: "Développe et réduis :\n" + facteur(p) + facteur(q) + " = …",
      solution: "Double distributivité : chaque terme du premier facteur multiplie " +
        "chaque terme du second.\n" +
        fmt([0, p[1]]) + " × " + fmt([0, q[1]]) + " = " + fmt([0, 0, p[1] * q[1]]) + "\n" +
        fmt([0, p[1]]) + " × " + ent(q[0]) + " = " + fmt([0, p[1] * q[0]]) + "\n" +
        ent(p[0]) + " × " + fmt([0, q[1]]) + " = " + fmt([0, p[0] * q[1]]) + "\n" +
        ent(p[0]) + " × " + ent(q[0]) + " = " + ent(p[0] * q[0]) + "\n" +
        "On additionne, puis on réduit les termes en x :\n" +
        "Résultat : " + fmt(r),
      _v: { facteurs: [p, q], produit: r },
    };
  },
  /* Développer puis réduire une somme de deux produits (difficile). */
  function (d) {
    if (d !== "D") return null;
    const p = [nonNul(8), nonNul(8)], q = [nonNul(8), nonNul(8)];
    const k = nonNul(7), m = [nonNul(8), nonNul(8)];
    const r = add(mul(p, q), mul([k], m));
    return {
      content: "Développe et réduis :\n" + facteur(p) + facteur(q) + " + " +
        (k < 0 ? "(" + ent(k) + ")" : ent(k)) + facteur(m) + " = …",
      solution: "Premier produit : " + facteur(p) + facteur(q) + " = " + fmt(mul(p, q)) + "\n" +
        "Second produit : " + ent(k) + facteur(m) + " = " + fmt(mul([k], m)) + "\n" +
        "Somme, après réduction des termes semblables :\n" +
        "Résultat : " + fmt(r),
      _v: { somme: [mul(p, q), mul([k], m)], produit: r },
    };
  },
];

/* ═══════════════ RÉDUCTION ═══════════════ */
const M_REDUCTION = [
  /* Somme de monômes à réduire. */
  function (d) {
    const amp = d === "F" ? 8 : d === "M" ? 12 : 15;
    const n = d === "F" ? 3 : d === "M" ? 4 : 6;
    const termes = [];
    for (let i = 0; i < n; i++) {
      const deg = d === "F" ? ri(0, 1) : ri(0, 2);
      const p = new Array(deg + 1).fill(0);
      p[deg] = nonNul(amp);
      termes.push(p);
    }
    const r = termes.reduce((a, b) => add(a, b), [0]);
    let expr = "";
    termes.forEach((t, i) => {
      const deg = t.length - 1, c = t[deg];
      expr += monome(c, deg, i === 0);
    });
    /* Regroupement par degré, montré dans le corrigé. */
    const parDeg = {};
    termes.forEach(t => { const deg = t.length - 1; parDeg[deg] = (parDeg[deg] || []).concat(t[deg]); });
    const detail = Object.keys(parDeg).sort((a, b) => b - a).map(deg => {
      const cs = parDeg[deg];
      const somme = cs.reduce((a, b) => a + b, 0);
      return "  " + (deg === "0" ? "constantes" : "termes en x" + EXP[deg]) + " : " +
        cs.map(ent).join(" + ").replace(/\+ −/g, "− ") + " = " + ent(somme);
    }).join("\n");
    return {
      content: "Réduis l'expression :\n" + expr + " = …",
      solution: "On regroupe les termes semblables :\n" + detail +
        "\nRésultat : " + fmt(r),
      _v: { somme: termes, produit: r },
    };
  },
  /* Suppression de parenthèses précédées d'un signe. */
  function (d) {
    if (d === "F") return null;
    const amp = d === "M" ? 9 : 14;
    const a = [nonNul(amp), nonNul(amp)];
    const b = [nonNul(amp), nonNul(amp)];
    const moins = alea() < 0.6;
    const r = moins ? sub(a, b) : add(a, b);
    return {
      content: "Supprime les parenthèses, puis réduis :\n" +
        fmt(a) + (moins ? " − " : " + ") + "(" + fmt(b) + ") = …",
      solution: (moins
        ? "Un signe − devant la parenthèse change le signe de CHAQUE terme :\n" +
          "− (" + fmt(b) + ") = " + fmt(opp(b))
        : "Un signe + devant la parenthèse ne change rien :\n" +
          "+ (" + fmt(b) + ") = " + fmt(b)) + "\n" +
        "On obtient : " + suite([a, moins ? opp(b) : b]) + "\n" +
        "Résultat : " + fmt(r),
      _v: { somme: [a, moins ? opp(b) : b], produit: r },
    };
  },
  /* Deux parenthèses, dont une soustraite (difficile). */
  function (d) {
    if (d !== "D") return null;
    const a = [nonNul(10), nonNul(10), nonNul(6)];
    const b = [nonNul(10), nonNul(10), nonNul(6)];
    const r = sub(a, b);
    return {
      content: "Supprime les parenthèses, puis réduis :\n" +
        "(" + fmt(a) + ") − (" + fmt(b) + ") = …",
      solution: "Le signe − change le signe de chaque terme de la seconde parenthèse :\n" +
        "− (" + fmt(b) + ") = " + fmt(opp(b)) + "\n" +
        "On obtient : " + suite([a, opp(b)]) + "\n" +
        "On regroupe ensuite les termes semblables.\n" +
        "Résultat : " + fmt(r),
      _v: { somme: [a, opp(b)], produit: r },
    };
  },
];

/* ═══════════════ FACTORISER (facteur commun) ═══════════════ */
const M_FACTORISER = [
  /* k commun : kax + kb */
  function (d) {
    const k = positif(d === "F" ? 6 : d === "M" ? 9 : 12);
    const p = [nonNul(d === "F" ? 6 : 9), nonNul(d === "F" ? 6 : 9)];
    if (k === 1) return null;
    const dev = mul([k], p);
    return {
      content: "Factorise :\n" + fmt(dev) + " = …",
      solution: "On cherche le facteur commun aux deux termes.\n" +
        fmt([0, dev[1]]) + " = " + k + " × " + fmt([0, p[1]]) + "\n" +
        ent(dev[0]) + " = " + k + " × " + ent(p[0]) + "\n" +
        "Le facteur commun est " + k + ".\n" +
        "Résultat : " + k + facteur(p),
      _v: { facteurs: [[k], p], produit: dev },
    };
  },
  /* x commun : ax² + bx */
  function (d) {
    if (d === "F") return null;
    const a = nonNul(d === "M" ? 8 : 12), b = nonNul(d === "M" ? 8 : 12);
    const dev = [0, b, a];                          // ax² + bx
    return {
      content: "Factorise :\n" + fmt(dev) + " = …",
      solution: "Les deux termes contiennent x.\n" +
        fmt([0, 0, a]) + " = x × " + fmt([0, a]) + "\n" +
        fmt([0, b]) + " = x × " + ent(b) + "\n" +
        "Le facteur commun est x.\n" +
        "Résultat : x" + facteur([b, a]),
      _v: { facteurs: [[0, 1], [b, a]], produit: dev },
    };
  },
  /* Parenthèse commune : (ax+b)(cx+d) + (ax+b)(ex+f) (difficile) */
  function (d) {
    if (d !== "D") return null;
    const commun = [nonNul(7), nonNul(7)];
    const u = [nonNul(7), nonNul(7)], v = [nonNul(7), nonNul(7)];
    const somme = add(u, v);
    if (net(somme).length === 1 && net(somme)[0] === 0) return null;
    return {
      content: "Factorise :\n" + facteur(commun) + facteur(u) + " + " +
        facteur(commun) + facteur(v) + " = …",
      solution: "Le facteur commun est la parenthèse " + facteur(commun) + ".\n" +
        "On la met en facteur : " + facteur(commun) + "[" + facteur(u) + " + " + facteur(v) + "]\n" +
        "On réduit le crochet : " + suite([u, v]) + " = " + fmt(somme) + "\n" +
        "Résultat : " + facteur(commun) + facteur(somme),
      _v: { facteurs: [commun, somme], produit: mul(commun, somme) },
    };
  },
];

/* ═══════════════ FACTORISER a² − b² ═══════════════ */
const M_DIFF_CARRES = [
  function (d) {
    /* (ax)² − b² : les carrés doivent être parfaits, donc a et b entiers. */
    const a = positif(d === "F" ? 3 : d === "M" ? 6 : 10);
    const b = positif(d === "F" ? 12 : d === "M" ? 15 : 20);
    const dev = [-(b * b), 0, a * a];               // a²x² − b²
    const f1 = [b, a], f2 = [-b, a];                // (ax + b)(ax − b)
    return {
      content: "Factorise :\n" + fmt(dev) + " = …",
      solution: "On reconnaît une différence de deux carrés : A² − B².\n" +
        "A² = " + fmt([0, 0, a * a]) + " donc A = " + fmt([0, a]) + "\n" +
        "B² = " + (b * b) + " donc B = " + b + "\n" +
        "A² − B² = (A + B)(A − B)\n" +
        "Résultat : " + facteur(f1) + facteur(f2),
      _v: { facteurs: [f1, f2], produit: dev },
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Différence de carrés entre deux parenthèses : (ax+b)² − c² */
    const a = positif(6), b = nonNul(8), c = positif(9);
    const f1 = [b + c, a], f2 = [b - c, a];
    const dev = mul(f1, f2);
    return {
      content: "Factorise :\n" + facteur([b, a]) + "² − " + (c * c) + " = …",
      solution: "C'est une différence de deux carrés, avec A = " + facteur([b, a]) +
        " et B = " + c + ".\n" +
        "A² − B² = (A + B)(A − B)\n" +
        "A + B = " + fmt([b, a]) + " + " + c + " = " + fmt(f1) + "\n" +
        "A − B = " + fmt([b, a]) + " − " + c + " = " + fmt(f2) + "\n" +
        "Résultat : " + facteur(f1) + facteur(f2),
      _v: { facteurs: [f1, f2], produit: dev },
    };
  },
];

/* ═══════════════ DÉVELOPPER (a+b)(a−b) ═══════════════ */
const M_IDENT_PROD = [
  function (d) {
    const a = positif(d === "F" ? 3 : d === "M" ? 7 : 11);
    const b = positif(d === "F" ? 12 : d === "M" ? 14 : 18);
    const f1 = [b, a], f2 = [-b, a];
    const dev = mul(f1, f2);
    return {
      content: "Développe en utilisant une identité remarquable :\n" +
        facteur(f1) + facteur(f2) + " = …",
      solution: "C'est la forme (A + B)(A − B), qui vaut A² − B².\n" +
        "A = " + fmt([0, a]) + " et B = " + b + "\n" +
        "A² = " + fmt([0, 0, a * a]) + "\n" +
        "B² = " + (b * b) + "\n" +
        "Résultat : " + fmt(dev),
      _v: { facteurs: [f1, f2], produit: dev },
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Ordre inversé : (A − B)(A + B), même résultat. */
    const a = positif(9), b = positif(13);
    const f1 = [-b, a], f2 = [b, a];
    const dev = mul(f1, f2);
    return {
      content: "Développe :\n" + facteur(f1) + facteur(f2) + " = …",
      solution: "L'ordre des facteurs ne change rien : c'est encore A² − B².\n" +
        "A = " + fmt([0, a]) + " et B = " + b + "\n" +
        "A² − B² = " + fmt([0, 0, a * a]) + " − " + (b * b) + "\n" +
        "Résultat : " + fmt(dev),
      _v: { facteurs: [f1, f2], produit: dev },
    };
  },
];

/* ═══════════════ DÉVELOPPER (a−b)² ET (a+b)² ═══════════════ */
const M_IDENT_CARRE = [
  function (d) {
    const a = positif(d === "F" ? 3 : d === "M" ? 7 : 11);
    const b = positif(d === "F" ? 12 : d === "M" ? 14 : 18);
    const plus = alea() < 0.5;
    const f = plus ? [b, a] : [-b, a];
    const dev = mul(f, f);
    return {
      content: "Développe en utilisant une identité remarquable :\n" +
        facteur(f) + "² = …",
      solution: "C'est la forme (A " + (plus ? "+" : "−") + " B)², qui vaut A² " +
        (plus ? "+" : "−") + " 2AB + B².\n" +
        "A = " + fmt([0, a]) + " et B = " + b + "\n" +
        "A² = " + fmt([0, 0, a * a]) + "\n" +
        "2AB = 2 × " + fmt([0, a]) + " × " + b + " = " + fmt([0, 2 * a * b]) + "\n" +
        "B² = " + (b * b) + "\n" +
        "Résultat : " + fmt(dev),
      _v: { facteurs: [f, f], produit: dev },
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Comparer les deux identités sur les mêmes nombres. */
    const a = positif(8), b = positif(12);
    const p = [b, a], m = [-b, a];
    return {
      content: "Développe les deux expressions, puis compare-les :\n" +
        facteur(p) + "² et " + facteur(m) + "² = …",
      solution: "(A + B)² = A² + 2AB + B² et (A − B)² = A² − 2AB + B², " +
        "avec A = " + fmt([0, a]) + " et B = " + b + ".\n" +
        facteur(p) + "² = " + fmt(mul(p, p)) + "\n" +
        facteur(m) + "² = " + fmt(mul(m, m)) + "\n" +
        "Seul le terme du milieu change de signe : le double produit vaut " +
        fmt([0, 2 * a * b]) + " dans un cas, son opposé dans l'autre.",
      _v: { facteurs: [p, p], produit: mul(p, p) },
    };
  },
];


/* ═══════════════ LE PROGRAMME DE CALCUL ═══════════════
   On traduit un programme en expression littérale, puis on la réduit.
   L'énoncé et l'expression sont construits ensemble, donc cohérents. */
const M_PROGRAMME = [
  function (d) {
    /* Choisir x, puis une suite d'opérations. */
    const etapes = [];
    let p = [0, 1];                                   // x
    const n = d === "F" ? 2 : d === "M" ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const type = d === "F" ? pick(["ajouter", "multiplier"])
                 : pick(["ajouter", "multiplier", "soustraire", "doubler"]);
      if (type === "ajouter")      { const k = positif(12); etapes.push("ajouter " + k); p = add(p, [k]); }
      else if (type === "soustraire") { const k = positif(12); etapes.push("soustraire " + k); p = sub(p, [k]); }
      else if (type === "doubler") { etapes.push("doubler le résultat"); p = mul([2], p); }
      else                         { const k = positif(6) + 1; etapes.push("multiplier par " + k); p = mul([k], p); }
    }
    const test = ri(2, 9);
    return {
      content: "Voici un programme de calcul :\n• Choisir un nombre\n• " +
        etapes.map(e => e.charAt(0).toUpperCase() + e.slice(1)).join("\n• ") +
        "\nExprime le résultat en fonction de x, puis calcule-le pour x = " + test + ".",
      solution: "On traduit chaque étape :\n" +
        "Départ : x\n" +
        (function () {
          let q = [0, 1]; const l = [];
          etapes.forEach(e => {
            if (e.startsWith("ajouter"))          q = add(q, [+e.split(" ")[1]]);
            else if (e.startsWith("soustraire"))  q = sub(q, [+e.split(" ")[1]]);
            else if (e.startsWith("doubler"))     q = mul([2], q);
            else                                  q = mul([+e.split(" ").pop()], q);
            l.push(e.charAt(0).toUpperCase() + e.slice(1) + " → " + fmt(q));
          });
          return l.join("\n");
        })() +
        "\nExpression réduite : " + fmt(p) + "\n" +
        "Pour x = " + test + " : " + fmt(p) + " = " + evalue(p, test),
      _v: { produit: p },
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Deux programmes qui donnent le même résultat. */
    const k = positif(5) + 1, b = positif(9);
    const p1 = mul([k], add([0, 1], [b]));            // k(x + b)
    const p2 = add(mul([k], [0, 1]), [k * b]);        // kx + kb
    return {
      content: "Programme A : choisir un nombre, ajouter " + b + ", multiplier par " + k + ".\n" +
        "Programme B : choisir un nombre, multiplier par " + k + ", ajouter " + (k * b) + ".\n" +
        "Ces deux programmes donnent-ils toujours le même résultat ? Justifie par le calcul littéral.",
      solution: "Programme A : " + k + "(x + " + b + ") = " + fmt(p1) + "\n" +
        "Programme B : " + fmt([0, k]) + " + " + (k * b) + " = " + fmt(p2) + "\n" +
        "Les deux expressions réduites sont identiques : les programmes donnent " +
        "toujours le même résultat, quel que soit le nombre choisi.",
      _v: { produit: p1 },
    };
  },
];

/* ═══════════════ L'AIRE DU PANNEAU ═══════════════
   Aires et périmètres exprimés littéralement. */
const M_AIRE = [
  function (d) {
    /* Rectangle de dimensions littérales. */
    const a = positif(d === "F" ? 4 : 8), b = positif(d === "F" ? 9 : 14);
    const L = [b, a];                                  // ax + b
    const l = [positif(9), positif(d === "F" ? 3 : 6)];
    const aire = mul(L, l);
    const perim = mul([2], add(L, l));
    if (d === "F") {
      return {
        content: "Un panneau rectangulaire mesure " + fmt(L) + " mètres de longueur et " +
          fmt([l[0]]) + " mètres de largeur.\nExprime son aire en fonction de x, sous forme réduite.",
        solution: "Aire = longueur × largeur\n" +
          facteur(L) + " × " + l[0] + " = " + fmt(mul(L, [l[0]])) + "\n" +
          "Aire : " + fmt(mul(L, [l[0]])) + " m²",
        _v: { facteurs: [L, [l[0]]], produit: mul(L, [l[0]]) },
      };
    }
    if (d === "M") {
      return {
        content: "Un panneau rectangulaire mesure " + fmt(L) + " mètres sur " + fmt(l) + " mètres.\n" +
          "Exprime son périmètre, puis son aire, sous forme réduite.",
        solution: "Périmètre = 2 × (longueur + largeur)\n" +
          fmt(L) + " + " + fmt(l) + " = " + fmt(add(L, l)) + "\n" +
          "Périmètre : 2" + facteur(add(L, l)) + " = " + fmt(perim) + " m\n" +
          "Aire = longueur × largeur\n" +
          facteur(L) + facteur(l) + " = " + fmt(aire) + " m²",
        _v: { facteurs: [L, l], produit: aire },
      };
    }
    /* Panneau amputé d'un carré. */
    const c = positif(5);
    const restant = sub(aire, [c * c]);
    return {
      content: "Un panneau rectangulaire mesure " + fmt(L) + " mètres sur " + fmt(l) + " mètres.\n" +
        "On y découpe un carré de " + c + " mètres de côté.\n" +
        "Exprime l'aire restante en fonction de x, sous forme réduite.",
      solution: "Aire du panneau : " + facteur(L) + facteur(l) + " = " + fmt(aire) + " m²\n" +
        "Aire du carré : " + c + "² = " + (c * c) + " m²\n" +
        "Aire restante : " + fmt(aire) + " − " + (c * c) + " = " + fmt(restant) + " m²",
      _v: { produit: restant },
    };
  },
];

/* ═══════════════ LE CALCUL MALIN ═══════════════
   Les identités remarquables employées pour calculer de tête. */
const M_MALIN = [
  function (d) {
    /* (a+b)² ou (a−b)² avec a rond : 102² = (100+2)². */
    const rond = pick([10, 20, 30, 40, 50, 100, 200]);
    const e = positif(d === "F" ? 3 : d === "M" ? 5 : 9);
    const plus = alea() < 0.5;
    const n = plus ? rond + e : rond - e;
    const r = n * n;
    return {
      content: "Calcule astucieusement, sans poser l'opération :\n" + n + "² = …",
      solution: "On écrit " + n + " = " + rond + (plus ? " + " : " − ") + e +
        ", puis on applique l'identité (a " + (plus ? "+" : "−") + " b)².\n" +
        "(" + rond + (plus ? " + " : " − ") + e + ")² = " + rond + "² " +
        (plus ? "+" : "−") + " 2 × " + rond + " × " + e + " + " + e + "²\n" +
        "= " + (rond * rond) + " " + (plus ? "+" : "−") + " " + (2 * rond * e) + " + " + (e * e) + "\n" +
        "Résultat : " + r,
      _v: { produit: [r] },
    };
  },
  function (d) {
    if (d === "F") return null;
    /* (a+b)(a−b) : 103 × 97 = (100+3)(100−3). */
    const rond = pick([10, 20, 30, 50, 100, 200]);
    const e = positif(d === "M" ? 5 : 9);
    const r = rond * rond - e * e;
    return {
      content: "Calcule astucieusement, sans poser l'opération :\n" +
        (rond + e) + " × " + (rond - e) + " = …",
      solution: "On reconnaît (a + b)(a − b) avec a = " + rond + " et b = " + e + ".\n" +
        "(" + rond + " + " + e + ")(" + rond + " − " + e + ") = " + rond + "² − " + e + "²\n" +
        "= " + (rond * rond) + " − " + (e * e) + "\n" +
        "Résultat : " + r,
      _v: { produit: [r] },
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Facteur commun pour alléger un calcul. */
    const k = pick([7, 11, 13, 17, 19, 23]);
    const a = positif(40) + 10, b = 100 - a;
    return {
      content: "Calcule astucieusement, sans poser l'opération :\n" +
        k + " × " + a + " + " + k + " × " + b + " = …",
      solution: "Les deux produits ont " + k + " en facteur commun.\n" +
        k + " × " + a + " + " + k + " × " + b + " = " + k + " × (" + a + " + " + b + ")\n" +
        "= " + k + " × " + (a + b) + "\n" +
        "Résultat : " + (k * (a + b)),
      _v: { produit: [k * (a + b)] },
    };
  },
];

/* ═══════════════ TABLE DES FAMILLES ═══════════════ */
const FAMILLES = {
  "Distributivité":                 M_DISTRIB,
  "Réduction":                      M_REDUCTION,
  "Factoriser":                     M_FACTORISER,
  "Factoriser a²−b²":               M_DIFF_CARRES,
  "Développer (a+b)(a−b)":          M_IDENT_PROD,
  "Développer (a−b)² et (a+b)²":    M_IDENT_CARRE,
  "Le programme de calcul":         M_PROGRAMME,
  "L'aire du panneau":              M_AIRE,
  "Le calcul malin":                M_MALIN,
};

/* Correspondance : les symboles sont conservés (voir reorganise-calcul-litteral.js
   — sans eux, les deux identités seraient confondues). */
const EXPOSANTS = { "²": "2", "³": "3", "⁴": "4", "¹": "1", "⁰": "0" };
const cle = t => String(t || "")
  .replace(/[²³⁴¹⁰]/g, c => EXPOSANTS[c])
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[−–—]/g, "-")
  .replace(/[^a-z0-9+\-.]+/g, " ")
  .replace(/\s*([+\-])\s*/g, "$1")   // « a² − b² » = « a²-b² »
  .trim().split(/\s+/).map(m => m.replace(/s$/, "")).join(" ");

const ALIAS = {};
Object.keys(FAMILLES).forEach(f => { ALIAS[cle(f)] = f; });
[["La distributivité", "Distributivité"],
 ["Distributivité simple", "Distributivité"],
 ["Double distributivité", "Distributivité"],
 ["Réduire une expression", "Réduction"],
 ["Factoriser avec un facteur commun", "Factoriser"],
 ["Factoriser avec a²-b²", "Factoriser a²−b²"],
 ["Factoriser a2-b2", "Factoriser a²−b²"],
 ["L'identité (a+b)(a-b)", "Développer (a+b)(a−b)"],
 ["Développer (a+b)(a-b)", "Développer (a+b)(a−b)"],
 ["L'identité (a-b)²", "Développer (a−b)² et (a+b)²"],
 ["Développer (a-b)² et (a+b)²", "Développer (a−b)² et (a+b)²"],
].forEach(([a, c]) => { ALIAS[cle(a)] = c; });

function canonique(f) { return ALIAS[cle(f)] || null; }

/* ═══════════════ GÉNÉRATION ═══════════════ */
function besoinsDepuis(dej) {
  const v = { F: Math.round(CIBLE * REPARTITION.F), M: Math.round(CIBLE * REPARTITION.M) };
  v.D = CIBLE - v.F - v.M;
  return { F: Math.max(0, v.F - dej.F), M: Math.max(0, v.M - dej.M), D: Math.max(0, v.D - dej.D) };
}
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
      sortie.push({ d, content: e.content, solution: e.solution, _v: e._v });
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
       FROM exercises WHERE chapitre ILIKE '%litt%' ORDER BY id`);
  if (!brut.length) { console.log("Chapitre « Calcul littéral » introuvable."); await pool.end(); return; }

  const maj = (t, ch, def) => { const c = new Map();
    t.forEach(l => { const v = l[ch]; if (v != null && String(v).trim() !== "") c.set(v, (c.get(v) || 0) + 1); });
    return c.size ? [...c.entries()].sort((a, b) => b[1] - a[1])[0][0] : def; };
  const CHAPITRE = maj(brut, "chapitre", "Calcul littéral");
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
    const modele = { level: maj(g.items, "level", "college"), subject: maj(g.items, "subject", "Algèbre"),
                     classe: maj(g.items, "classe", "3ème"), type: maj(g.items, "type", "exercice") };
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
  fs.writeFileSync(`calcul-litteral-avant-generation-${stamp}.json`, JSON.stringify(brut, null, 2), "utf8");
  console.log(`\nSauvegarde : calcul-litteral-avant-generation-${stamp}.json`);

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
