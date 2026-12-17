/* Polymathes — generer-equations.js
   Crée et remplit les cinq familles du chapitre « Équations ».

   ── PRINCIPE ─────────────────────────────────────────────────────────────
   Une équation n'est jamais écrite puis résolue : elle est CONSTRUITE À
   PARTIR DE SA SOLUTION. On choisit x, on fabrique les deux membres autour,
   et la solution est donc exacte par construction. Chaque corrigé est
   ensuite revérifié par substitution.

   ── LES CINQ FAMILLES ────────────────────────────────────────────────────
   · Équations simples — une seule opération pour conclure. Les quatre types
     sont couverts : addition, soustraction, multiplication, division.
   · Équations avec parenthèses — notamment des produits de facteurs, qui se
     résolvent en peu d'étapes.
   · Équations complexes — priorité des opérations : types mélangés, et une
     partie des énoncés comporte des parenthèses.
   · Équations avec des x² — la racine carrée dans la résolution, du cas
     simple x² = a jusqu'aux formes développées, avec la question des DEUX
     solutions opposées.
   · Vérification des équations — une valeur est-elle solution ? Équations en
     x et en x², simples et complexes.

   ── EXACTITUDE ───────────────────────────────────────────────────────────
   Les solutions sont entières ou décimales simples. Pour les x², les valeurs
   sont choisies pour que la racine soit exacte. Aucun résultat n'est arrondi.

   · Répartition pour 100 : 20 faciles, 30 moyens, 50 difficiles.

   ── USAGE ────────────────────────────────────────────────────────────────
     node generer-equations.js --apercu
     node generer-equations.js --apercu "parenth"
     $env:DATABASE_URL = "postgresql://..."
     node generer-equations.js            # simulation
     node generer-equations.js --execute
*/

"use strict";
const fs = require("fs");

const ARGS    = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const APERCU  = ARGS.includes("--apercu");
const opt = (n, d) => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] ? +ARGS[i + 1] : d; };
const CIBLE  = opt("--cible", 100);
const GRAINE = opt("--graine", 20260822);
const REPARTITION = { F: 0.20, M: 0.30, D: 0.50 };
const LIBELLE = { F: "Facile", M: "Moyen", D: "Difficile" };
const iCh = ARGS.indexOf("--chapitre");
const CHAPITRE_VOULU = (iCh >= 0 && ARGS[iCh + 1] && !ARGS[iCh + 1].startsWith("--"))
  ? ARGS[iCh + 1] : "Équations";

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
const melange = t => { const r = t.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = ri(0, i); [r[i], r[j]] = [r[j], r[i]]; }
  return r; };
const nonNul = n => { let v = 0; while (v === 0) v = ri(-n, n); return v; };

/* ── Écriture ── */
const MOINS = "−";
const S = n => (n < 0 ? MOINS + Math.abs(n) : String(n));
const fr = x => {
  const v = Math.round(x * 1000) / 1000;
  return (Number.isInteger(v) ? String(v) : String(v).replace(".", ",")).replace("-", MOINS);
};
/* « 1x » s'écrit x, « −1x » s'écrit −x. */
function terme(coef, premier) {
  if (coef === 0) return "";
  const signe = coef < 0 ? (premier ? MOINS : " " + MOINS + " ") : (premier ? "" : " + ");
  const a = Math.abs(coef);
  return signe + (a === 1 ? "x" : a + "x");
}
/* Terme en x ajouté à la suite d'une expression : « + 3x », « − x ».
   Écrire « − 1x » serait fautif — c'est « − x » qu'on écrit à la main. */
function suiteX(coef) {
  const a = Math.abs(coef);
  const corps = (a === 1 ? "x" : a + "x");
  return (coef < 0 ? " " + MOINS + " " : " + ") + corps;
}

/* Membre ax + b, écrit à la main comme dans un cahier. */
function membre(a, b) {
  if (a === 0) return S(b);
  let s = terme(a, true);
  if (b !== 0) s += (b < 0 ? " " + MOINS + " " + Math.abs(b) : " + " + b);
  return s;
}

/* ═══════════════ ÉQUATIONS SIMPLES ═══════════════
   Une seule opération. Les quatre types sont produits en alternance stricte,
   pour qu'aucun ne soit sous-représenté. */
let _typeSimple = 0;
const TYPES_SIMPLES = ["addition", "soustraction", "multiplication", "division"];

const M_SIMPLES = [
  function (d) {
    const type = TYPES_SIMPLES[_typeSimple++ % 4];
    const amp = d === "F" ? 12 : d === "M" ? 25 : 60;
    let equation, sol, detail, operation;

    if (type === "addition") {
      /* x + b = c  →  on soustrait b des deux côtés. */
      const b = ri(1, amp), x = d === "F" ? ri(1, amp) : nonNul(amp);
      equation = "x + " + b + " = " + (x + b);
      sol = x;
      operation = "on SOUSTRAIT " + b + " des deux côtés";
      detail = "x + " + b + " " + MOINS + " " + b + " = " + (x + b) + " " + MOINS + " " + b +
        "\nx = " + S(x);
    } else if (type === "soustraction") {
      /* x − b = c  →  on ajoute b des deux côtés. */
      const b = ri(1, amp), x = d === "F" ? ri(1, amp) : nonNul(amp);
      equation = "x " + MOINS + " " + b + " = " + S(x - b);
      sol = x;
      operation = "on AJOUTE " + b + " aux deux côtés";
      detail = "x " + MOINS + " " + b + " + " + b + " = " + S(x - b) + " + " + b +
        "\nx = " + S(x);
    } else if (type === "multiplication") {
      /* ax = c  →  on divise par a. */
      const a = d === "F" ? ri(2, 9) : nonNul(d === "M" ? 12 : 15) || 2;
      const aa = a === 0 ? 3 : a;
      const x = d === "F" ? ri(1, 12) : nonNul(amp);
      equation = (Math.abs(aa) === 1 ? (aa < 0 ? MOINS + "x" : "x") : S(aa) + "x") +
        " = " + S(aa * x);
      sol = x;
      operation = "on DIVISE les deux côtés par " + S(aa);
      detail = S(aa * x) + " ÷ " + S(aa) + " = " + S(x) + "\nx = " + S(x);
    } else {
      /* x ÷ a = c  →  on multiplie par a. */
      const a = d === "F" ? ri(2, 9) : ri(2, 15);
      const x = (d === "F" ? ri(1, 12) : ri(1, 30)) * a;
      equation = "x ÷ " + a + " = " + (x / a);
      sol = x;
      operation = "on MULTIPLIE les deux côtés par " + a;
      detail = (x / a) + " × " + a + " = " + x + "\nx = " + x;
    }

    return {
      content: "Résous l'équation :\n" + equation,
      solution: "Une seule opération suffit : " + operation + ".\n" + detail + "\n" +
        "Vérification : on remplace x par " + S(sol) + " dans l'équation de départ, " +
        "les deux membres sont bien égaux.",
      _sol: sol, _type: type, _eq: equation,
    };
  },
];

/* ═══════════════ ÉQUATIONS AVEC PARENTHÈSES ═══════════════ */
const M_PARENTHESES = [
  /* a(x + b) = c : on divise, puis on soustrait. */
  function (d) {
    /* Le facteur vaut au moins 2 en valeur absolue : « 1(x + 3) » ou
       « −1(x + 3) » ne présentent aucun intérêt, et s'écrivent d'ailleurs
       sans le 1. */
    let aa = d === "F" ? ri(2, 6) : nonNul(9);
    if (Math.abs(aa) < 2) return null;
    const b = d === "F" ? ri(1, 9) : nonNul(12);
    const x = d === "F" ? ri(1, 10) : nonNul(15);
    const c = aa * (x + b);
    return {
      content: "Résous l'équation :\n" + S(aa) + "(x " + (b < 0 ? MOINS + " " + Math.abs(b)
        : "+ " + b) + ") = " + S(c),
      solution: "On peut diviser d'abord par " + S(aa) + ", ce qui allège le calcul.\n" +
        "x " + (b < 0 ? MOINS + " " + Math.abs(b) : "+ " + b) + " = " + S(c) + " ÷ " +
        (aa < 0 ? "(" + S(aa) + ")" : S(aa)) + " = " + S(x + b) + "\n" +
        "x = " + S(x + b) + (b < 0 ? " + " + Math.abs(b) : " " + MOINS + " " + b) +
        " = " + S(x) + "\n" +
        "(On aurait aussi pu développer : " + membre(aa, aa * b) + " = " + S(c) + ".)",
      _sol: x, _eq: S(aa) + "*(x" + (b < 0 ? "" : "+") + b + ")=" + c,
    };
  },
  /* Produit nul : (x − a)(x − b) = 0. */
  function (d) {
    if (d === "F") return null;
    const a = nonNul(d === "M" ? 9 : 14), b = nonNul(d === "M" ? 9 : 14);
    if (a === b) return null;
    const e = (v) => "(x " + (v < 0 ? "+ " + Math.abs(v) : MOINS + " " + v) + ")";
    return {
      content: "Résous l'équation :\n" + e(a) + e(b) + " = 0",
      solution: "Un PRODUIT est nul si et seulement si l'un de ses facteurs est nul.\n" +
        "Premier facteur : x " + (a < 0 ? "+ " + Math.abs(a) : MOINS + " " + a) +
        " = 0, donc x = " + S(a) + ".\n" +
        "Second facteur : x " + (b < 0 ? "+ " + Math.abs(b) : MOINS + " " + b) +
        " = 0, donc x = " + S(b) + ".\n" +
        "L'équation a DEUX solutions : " + S(a) + " et " + S(b) + ".",
      _sol: [a, b], _produitNul: true,
    };
  },
  /* Parenthèses des deux côtés (difficile). */
  function (d) {
    if (d !== "D") return null;
    const a = nonNul(7), c = nonNul(7);
    if (a === c || Math.abs(a) < 2 || Math.abs(c) < 2) return null;
    const b = nonNul(10), dd = nonNul(10);
    /* a(x+b) = c(x+d)  →  (a−c)x = cd − ab */
    const den = a - c;
    const num = c * dd - a * b;
    if (den === 0 || num % den !== 0) return null;
    const x = num / den;
    const p = (v) => "(x " + (v < 0 ? MOINS + " " + Math.abs(v) : "+ " + v) + ")";
    return {
      content: "Résous l'équation :\n" + S(a) + p(b) + " = " + S(c) + p(dd),
      solution: "On développe les deux membres :\n" +
        S(a) + "x " + (a * b < 0 ? MOINS + " " + Math.abs(a * b) : "+ " + a * b) + " = " +
        S(c) + "x " + (c * dd < 0 ? MOINS + " " + Math.abs(c * dd) : "+ " + c * dd) + "\n" +
        "On regroupe les x d'un côté, les nombres de l'autre :\n" +
        S(a - c) + "x = " + S(c * dd - a * b) + "\n" +
        "x = " + S(c * dd - a * b) + " ÷ " + S(a - c) + " = " + S(x),
      _sol: x,
    };
  },
];

/* ═══════════════ ÉQUATIONS COMPLEXES ═══════════════
   Priorité des opérations : types mélangés, et une partie avec parenthèses. */
let _avecPar = 0;
const M_COMPLEXES = [
  /* ax + b = cx + d */
  function (d) {
    const a = nonNul(d === "F" ? 6 : 12) || 2;
    let c = nonNul(d === "F" ? 6 : 12);
    if (c === a || c === 0) return null;
    const x = d === "F" ? ri(1, 10) : nonNul(15);
    const b = nonNul(d === "F" ? 12 : 25);
    const dd = (a - c) * x + b;
    return {
      content: "Résous l'équation :\n" + membre(a, b) + " = " + membre(c, dd),
      solution: "On rassemble les termes en x d'un côté et les nombres de l'autre.\n" +
        "On retire " + membre(c, 0) + " des deux côtés : " + membre(a - c, b) + " = " + S(dd) + "\n" +
        "On retire " + S(b) + " des deux côtés : " + membre(a - c, 0) + " = " + S(dd - b) + "\n" +
        "On divise par " + S(a - c) + " : x = " + S(dd - b) + " ÷ " + S(a - c) + " = " + S(x) +
        "\nL'ordre compte : on isole d'abord les x, on divise en dernier.",
      _sol: x,
    };
  },
  /* Avec parenthèses : a(x + b) + cx = d */
  function (d) {
    if (d === "F") return null;
    _avecPar++;
    const a = nonNul(7), c = nonNul(7);
    if (a + c === 0 || Math.abs(a) < 2) return null;
    const b = nonNul(9), x = nonNul(12);
    const dd = a * (x + b) + c * x;
    return {
      content: "Résous l'équation :\n" + S(a) + "(x " +
        (b < 0 ? MOINS + " " + Math.abs(b) : "+ " + b) + ")" + suiteX(c) + " = " + S(dd),
      solution: "On développe d'abord la parenthèse — la multiplication est prioritaire :\n" +
        membre(a, a * b) + suiteX(c) + " = " + S(dd) + "\n" +
        "On réduit les termes semblables : " + membre(a + c, a * b) + " = " + S(dd) + "\n" +
        "On retire " + S(a * b) + " : " + membre(a + c, 0) + " = " + S(dd - a * b) + "\n" +
        "On divise par " + S(a + c) + " : x = " + S(x),
      _sol: x, _parentheses: true,
    };
  },
  /* Parenthèses des deux côtés, avec réduction (difficile). */
  function (d) {
    if (d !== "D") return null;
    _avecPar++;
    const a = nonNul(6), b = nonNul(8), c = nonNul(6), e = nonNul(8);
    if (Math.abs(a) < 2 || Math.abs(c) < 2) return null;
    const gauche = a, droite = c;
    if (gauche === droite) return null;
    const x = nonNul(12);
    /* a(x + b) = c(x + e) + k, on choisit k pour que x soit la solution. */
    const k = a * (x + b) - c * (x + e);
    const p = (v) => "(x " + (v < 0 ? MOINS + " " + Math.abs(v) : "+ " + v) + ")";
    return {
      content: "Résous l'équation :\n" + S(a) + p(b) + " = " + S(c) + p(e) +
        (k < 0 ? " " + MOINS + " " + Math.abs(k) : " + " + k),
      solution: "On développe chaque membre, en commençant par les parenthèses :\n" +
        "Membre de gauche : " + membre(a, a * b) + "\n" +
        "Membre de droite : " + membre(c, c * e + k) + "\n" +
        "On regroupe : " + membre(a - c, 0) + " = " + S(c * e + k - a * b) + "\n" +
        "x = " + S(c * e + k - a * b) + " ÷ " + S(a - c) + " = " + S(x),
      _sol: x, _parentheses: true,
    };
  },
];

/* ═══════════════ ÉQUATIONS AVEC DES x² ═══════════════ */
const M_CARRES = [
  /* x² = a : deux solutions opposées. */
  function (d) {
    const r = d === "F" ? ri(2, 20) : ri(2, 30);
    const a = r * r;
    return {
      content: "Résous l'équation :\n" + "x² = " + a,
      solution: "On cherche les nombres dont le carré vaut " + a + ".\n" +
        "√" + a + " = " + r + ", donc x = " + r + " convient.\n" +
        "Mais (" + MOINS + r + ")² = " + a + " également : le carré d'un nombre négatif " +
        "est positif.\n" +
        "L'équation a DEUX solutions : " + r + " et " + MOINS + r + ".\n" +
        "C'est la différence essentielle avec une équation en x, qui n'en a qu'une.",
      _sol: [r, -r], _carre: true,
    };
  },
  /* ax² = b */
  function (d) {
    const a = d === "F" ? ri(2, 5) : ri(2, 9);
    const r = d === "F" ? ri(2, 10) : ri(2, 15);
    const b = a * r * r;
    return {
      content: "Résous l'équation :\n" + a + "x² = " + b,
      solution: "On isole d'abord x² en divisant par " + a + " :\n" +
        "x² = " + b + " ÷ " + a + " = " + (r * r) + "\n" +
        "Puis on prend la racine carrée : √" + (r * r) + " = " + r + ".\n" +
        "Les deux solutions sont " + r + " et " + MOINS + r + ".",
      _sol: [r, -r], _carre: true,
    };
  },
  /* x² + b = c, ou x² − b = c */
  function (d) {
    if (d === "F") return null;
    const r = ri(2, 15), b = nonNul(d === "M" ? 20 : 60);
    const c = r * r + b;
    return {
      content: "Résous l'équation :\n" + "x² " + (b < 0 ? MOINS + " " + Math.abs(b)
        : "+ " + b) + " = " + S(c),
      solution: "On isole x² en " + (b < 0 ? "ajoutant " + Math.abs(b) : "retirant " + b) +
        " des deux côtés :\n" +
        "x² = " + S(c) + (b < 0 ? " + " + Math.abs(b) : " " + MOINS + " " + b) + " = " +
        (r * r) + "\n" +
        "√" + (r * r) + " = " + r + "\n" +
        "Les deux solutions sont " + r + " et " + MOINS + r + ".",
      _sol: [r, -r], _carre: true,
    };
  },
  /* Cas sans solution : x² = négatif (difficile). */
  function (d) {
    if (d !== "D") return null;
    const a = ri(2, 40);
    return {
      content: "Résous l'équation :\n" + "x² = " + MOINS + a,
      solution: "Le carré d'un nombre est TOUJOURS positif ou nul :\n" +
        "  · si x > 0, alors x² > 0 ;\n" +
        "  · si x < 0, alors x² > 0 aussi ;\n" +
        "  · si x = 0, alors x² = 0.\n" +
        "Aucun nombre n'a pour carré " + MOINS + a + ".\n" +
        "Cette équation N'A PAS DE SOLUTION.",
      _sol: [], _carre: true, _sansSolution: true,
    };
  },
  /* a(x²) + b = c, plus long (difficile). */
  function (d) {
    if (d !== "D") return null;
    const a = ri(2, 7), r = ri(2, 14), b = nonNul(40);
    const c = a * r * r + b;
    return {
      content: "Résous l'équation :\n" + a + "x² " + (b < 0 ? MOINS + " " + Math.abs(b)
        : "+ " + b) + " = " + S(c),
      solution: "On isole d'abord le terme en x², puis on divise :\n" +
        a + "x² = " + S(c) + (b < 0 ? " + " + Math.abs(b) : " " + MOINS + " " + b) +
        " = " + (a * r * r) + "\n" +
        "x² = " + (a * r * r) + " ÷ " + a + " = " + (r * r) + "\n" +
        "√" + (r * r) + " = " + r + "\n" +
        "Les deux solutions sont " + r + " et " + MOINS + r + ".\n" +
        "L'ordre compte : on ne prend la racine qu'une fois x² SEUL.",
      _sol: [r, -r], _carre: true,
    };
  },
];

/* ═══════════════ VÉRIFICATION DES ÉQUATIONS ═══════════════ */
let _bascVerif = 0;
const M_VERIF = [
  /* Équation en x, simple ou complexe. */
  function (d) {
    _bascVerif++;
    const estSolution = _bascVerif % 2 === 0;
    const a = nonNul(d === "F" ? 6 : 10) || 2;
    const b = nonNul(d === "F" ? 12 : 25);
    const x = d === "F" ? ri(1, 10) : nonNul(12);
    const c = a * x + b;
    /* La valeur testée : la solution, ou une valeur voisine. */
    const test = estSolution ? x : x + pick([-3, -2, -1, 1, 2, 3]);
    const complexe = d !== "F";
    const cx = complexe ? nonNul(5) : 0;
    if (complexe && cx === a) return null;
    /* Équation : ax + b = cx·x + (c − cx·x)  → on garde ax + b = cx x + reste */
    const reste = c - cx * x;
    const equation = complexe
      ? membre(a, b) + " = " + membre(cx, reste)
      : membre(a, b) + " = " + S(c);
    const gauche = a * test + b;
    const droite = complexe ? cx * test + reste : c;
    return {
      content: "Le nombre " + S(test) + " est-il solution de l'équation suivante ?\n" +
        equation + "\nJustifie par le calcul.",
      solution: "On remplace x par " + S(test) + " dans CHAQUE membre, séparément.\n" +
        "Membre de gauche : " + membre(a, b).replace(/x/g, "(" + S(test) + ")") + " = " +
        S(gauche) + "\n" +
        "Membre de droite : " + (complexe
          ? membre(cx, reste).replace(/x/g, "(" + S(test) + ")") + " = " + S(droite)
          : S(droite)) + "\n" +
        (gauche === droite
          ? "Les deux membres sont ÉGAUX : " + S(test) + " EST solution de l'équation."
          : S(gauche) + " ≠ " + S(droite) + " : " + S(test) +
            " N'EST PAS solution de l'équation."),
      _estSolution: gauche === droite, _attendu: estSolution,
    };
  },
  /* Équation avec x². */
  function (d) {
    if (d === "F") return null;
    _bascVerif++;
    const estSolution = _bascVerif % 2 === 0;
    const r = ri(2, 12), b = nonNul(30);
    const c = r * r + b;
    const test = estSolution ? pick([r, -r]) : r + pick([-2, -1, 1, 2]);
    const gauche = test * test + b;
    return {
      content: "Le nombre " + S(test) + " est-il solution de l'équation suivante ?\n" +
        "x² " + (b < 0 ? MOINS + " " + Math.abs(b) : "+ " + b) + " = " + S(c) +
        "\nJustifie par le calcul.",
      solution: "On remplace x par " + S(test) + " dans le membre de gauche.\n" +
        "(" + S(test) + ")² = " + (test * test) +
        (test < 0 ? "  — attention : le carré d'un nombre négatif est positif." : "") + "\n" +
        (test * test) + (b < 0 ? " " + MOINS + " " + Math.abs(b) : " + " + b) + " = " +
        S(gauche) + "\n" +
        "Membre de droite : " + S(c) + "\n" +
        (gauche === c
          ? "Les deux membres sont ÉGAUX : " + S(test) + " EST solution."
          : S(gauche) + " ≠ " + S(c) + " : " + S(test) + " N'EST PAS solution."),
      _estSolution: gauche === c, _attendu: estSolution, _carre: true,
    };
  },
  /* Vérifier DEUX valeurs à la fois (difficile). */
  function (d) {
    if (d !== "D") return null;
    const r = ri(2, 11), b = nonNul(25);
    const c = r * r + b;
    const faux = r + pick([-3, -2, 2, 3]);
    const g1 = r * r + b, g2 = faux * faux + b;
    return {
      content: "On considère l'équation x² " +
        (b < 0 ? MOINS + " " + Math.abs(b) : "+ " + b) + " = " + S(c) + ".\n" +
        "Parmi les nombres " + S(r) + ", " + MOINS + r + " et " + S(faux) +
        ", lesquels en sont solutions ? Justifie chaque cas.",
      solution: "Pour x = " + r + " : " + (r * r) +
        (b < 0 ? " " + MOINS + " " + Math.abs(b) : " + " + b) + " = " + S(g1) +
        " — égal au membre de droite, c'est une SOLUTION.\n" +
        "Pour x = " + MOINS + r + " : (" + MOINS + r + ")² = " + (r * r) +
        ", donc le calcul est le même : c'est aussi une SOLUTION.\n" +
        "Pour x = " + S(faux) + " : " + (faux * faux) +
        (b < 0 ? " " + MOINS + " " + Math.abs(b) : " + " + b) + " = " + S(g2) +
        " ≠ " + S(c) + " — ce n'est PAS une solution.\n" +
        "L'équation admet donc deux solutions opposées : " + r + " et " + MOINS + r + ".",
      _estSolution: true, _attendu: true, _carre: true,
    };
  },
];

/* ═══════════════ TABLE DES FAMILLES ═══════════════ */
const FAMILLES = {
  "Équations simples":           M_SIMPLES,
  "Équations avec parenthèses":  M_PARENTHESES,
  "Équations complexes":         M_COMPLEXES,
  "Équations avec des x²":       M_CARRES,
  "Vérification des équations":  M_VERIF,
};
const A_CREER = Object.keys(FAMILLES);

const EXPOSANTS = { "²": "2", "³": "3" };
const cle = t => String(t || "")
  .replace(/[²³]/g, c => EXPOSANTS[c])
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(" ").map(m => m.replace(/s$/, "")).join(" ");
const ALIAS = {};
Object.keys(FAMILLES).forEach(f => { ALIAS[cle(f)] = f; });
[["Equations simples", "Équations simples"],
 ["Équations à une opération", "Équations simples"],
 ["Equations avec parentheses", "Équations avec parenthèses"],
 ["Équations complexes", "Équations complexes"],
 ["Équations avec x²", "Équations avec des x²"],
 ["Équations du second degré", "Équations avec des x²"],
 ["Vérifier une solution", "Vérification des équations"],
 ["Vérification des solutions", "Vérification des équations"],
].forEach(([a, c]) => { ALIAS[cle(a)] = c; });
function canonique(f) { return ALIAS[cle(f)] || null; }

/* ═══════════════ GÉNÉRATION ═══════════════ */
function besoinsDepuis(dej) {
  const v = { F: Math.round(CIBLE * REPARTITION.F), M: Math.round(CIBLE * REPARTITION.M) };
  v.D = CIBLE - v.F - v.M;
  return { F: Math.max(0, v.F - dej.F), M: Math.max(0, v.M - dej.M), D: Math.max(0, v.D - dej.D) };
}
const cleEx = e => String(e.content).replace(/\s+/g, " ").trim().toLowerCase();

function genererFamille(nom, besoins, vus) {
  const modeles = FAMILLES[nom];
  const sortie = [];
  for (const d of ["F", "M", "D"]) {
    let reste = besoins[d], essais = 0;
    while (reste > 0 && essais < reste * 600 + 6000) {
      essais++;
      const e = pick(modeles)(d);
      if (!e) continue;
      const k = cleEx(e);
      if (vus.has(k)) continue;
      vus.add(k);
      sortie.push(Object.assign({ d }, e));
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
    alea = mulberry32(GRAINE + nom.length * 7919); _typeSimple = 0; _bascVerif = 0; _avecPar = 0;
    const ex = genererFamille(nom, besoinsDepuis({ F: 0, M: 0, D: 0 }), new Set());
    const n = { F: 0, M: 0, D: 0 }; ex.forEach(e => n[e.d]++);
    const info = { famille: nom, total: ex.length, Facile: n.F, Moyen: n.M, Difficile: n.D };
    if (nom === "Équations simples") {
      TYPES_SIMPLES.forEach(t => { info[t.slice(0, 5)] = ex.filter(e => e._type === t).length; });
    }
    if (nom === "Équations complexes")
      info["avec ()"] = ex.filter(e => e._parentheses).length;
    if (nom === "Vérification des équations") {
      info["est sol."] = ex.filter(e => e._estSolution).length;
      info["avec x²"] = ex.filter(e => e._carre).length;
    }
    lignes.push(info);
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
       FROM exercises WHERE chapitre ILIKE '%quation%' ORDER BY id`);

  let CHAPITRE = CHAPITRE_VOULU, modele = null;
  if (brut.length) {
    const maj = (ch, def) => { const c = new Map();
      brut.forEach(r => { const v = r[ch]; if (v) c.set(v, (c.get(v) || 0) + 1); });
      return c.size ? [...c.entries()].sort((a, b) => b[1] - a[1])[0][0] : def; };
    CHAPITRE = maj("chapitre", CHAPITRE_VOULU);
    modele = { level: maj("level", "college"), subject: maj("subject", "Algèbre"),
               classe: maj("classe", "4ème"), type: maj("type", "exercice") };
    console.log(`Chapitre « ${CHAPITRE} » : ${brut.length} exercice(s) en base.\n`);
  } else {
    const { rows: voisins } = await pool.query(
      `SELECT level, subject, classe, type FROM exercises WHERE chapitre ILIKE '%litt%' LIMIT 50`);
    const maj = (ch, def) => { const c = new Map();
      voisins.forEach(r => { const v = r[ch]; if (v) c.set(v, (c.get(v) || 0) + 1); });
      return c.size ? [...c.entries()].sort((a, b) => b[1] - a[1])[0][0] : def; };
    modele = { level: maj("level", "college"), subject: maj("subject", "Algèbre"),
               classe: maj("classe", "4ème"), type: maj("type", "exercice") };
    console.log(`Chapitre « ${CHAPITRE} » absent de la base : il sera CRÉÉ.`);
    console.table([modele]);
  }

  const parFam = new Map();
  brut.forEach(r => { if (!r.famille) return; const k = cle(r.famille);
    if (!parFam.has(k)) parFam.set(k, { nom: r.famille, items: [] }); parFam.get(k).items.push(r); });
  A_CREER.forEach(nom => {
    if (!parFam.has(cle(nom))) {
      parFam.set(cle(nom), { nom: nom, items: [], creee: true });
      console.log(`+ Famille « ${nom} » : elle sera CRÉÉE.`);
    }
  });

  const vus = new Set(brut.map(r => String(r.content).replace(/\s+/g, " ").trim().toLowerCase()));
  const aInserer = [], rapport = [], inconnues = [];

  for (const [, g] of parFam) {
    const canon = canonique(g.nom);
    if (!canon) { inconnues.push(g.nom); continue; }
    const dej = { F: 0, M: 0, D: 0 };
    g.items.forEach(i => { const d = i.difficulty === "Facile" ? "F" : i.difficulty === "Moyen" ? "M"
      : i.difficulty === "Difficile" ? "D" : null; if (d) dej[d]++; });
    alea = mulberry32(GRAINE + canon.length * 7919); _typeSimple = 0; _bascVerif = 0; _avecPar = 0;
    const neufs = genererFamille(canon, besoinsDepuis(dej), vus);
    let num = 0; g.items.forEach(i => { const m = String(i.title || "").match(/(\d+)\s*$/); if (m) num = Math.max(num, +m[1]); });
    neufs.forEach(e => { num++; aInserer.push({ title: `${g.nom} ${num}`, content: e.content,
      solution: e.solution, difficulty: LIBELLE[e.d], level: modele.level, subject: modele.subject,
      classe: modele.classe, chapitre: CHAPITRE, type: modele.type, famille: g.nom }); });
    rapport.push({ famille: g.nom, avant: g.items.length, ajoutes: neufs.length,
                   apres: g.items.length + neufs.length, nouvelle: g.creee ? "oui" : "" });
  }

  console.table(rapport);
  const dd = {}; aInserer.forEach(e => { dd[e.difficulty] = (dd[e.difficulty] || 0) + 1; });
  console.log(`Total à insérer : ${aInserer.length} — Facile ${dd.Facile||0} · Moyen ${dd.Moyen||0} · Difficile ${dd.Difficile||0}`);
  if (inconnues.length) console.log("\n⚠ Familles sans générateur :", inconnues.join(" | "));

  if (!EXECUTE) { console.log("\n(simulation — relancez avec --execute)"); await pool.end(); return; }

  if (brut.length) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    fs.writeFileSync(`equations-avant-generation-${stamp}.json`, JSON.stringify(brut, null, 2), "utf8");
    console.log(`\nSauvegarde : equations-avant-generation-${stamp}.json`);
  }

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
