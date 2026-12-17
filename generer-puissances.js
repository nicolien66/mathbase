/* Polymathes — generer-puissances.js
   Porte chaque famille du chapitre « Puissances » à 100 exercices.

   ── PRINCIPE ─────────────────────────────────────────────────────────────
   Les énoncés sont produits à partir de modèles paramétrés, et chaque
   corrigé est CALCULÉ, jamais recopié. Toutes les puissances sont évaluées
   en BigInt : 2^30 ou 7^12 sont exacts, sans aucune approximation. Les
   fractions sont réduites par le PGCD.

   · Répartition pour 100 : 20 faciles, 30 moyens, 50 difficiles.
   · « Exposant négatif » : la réponse est TOUJOURS demandée sous forme
     fractionnaire, et le corrigé donne la fraction réduite.
   · « Produit et quotient de puissances » : les bases ne sont pas seulement
     10 — 2, 3, 5, 7, 11, ainsi que des lettres (a, b, x) — et le résultat
     est systématiquement rendu SOUS FORME DE PUISSANCE.
   · Le script compte ce qui existe par difficulté et ne complète que le
     manque : les exercices écrits à la main sont conservés.
   · Tirage déterministe et déduplication : rejouable sans doublon.

   ── USAGE ────────────────────────────────────────────────────────────────
     node generer-puissances.js --apercu              # hors base
     node generer-puissances.js --apercu "Exposant"   # échantillon commenté
     $env:DATABASE_URL = "postgresql://..."
     node generer-puissances.js                       # simulation
     node generer-puissances.js --execute             # applique
   Options : --cible N (défaut 100) · --graine N
*/

"use strict";
const fs = require("fs");

const ARGS    = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const APERCU  = ARGS.includes("--apercu");
const opt = (n, d) => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] ? +ARGS[i + 1] : d; };
const CIBLE  = opt("--cible", 100);
const GRAINE = opt("--graine", 20260812);
const REPARTITION = { F: 0.20, M: 0.30, D: 0.50 };
const LIBELLE = { F: "Facile", M: "Moyen", D: "Difficile" };

/* ═══════════════ TIRAGE DÉTERMINISTE ═══════════════ */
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
const relNonNul = n => { let v = 0; while (v === 0) v = ri(-n, n); return v; };

/* ═══════════════ ÉCRITURE ═══════════════ */
const MOINS = "−";
const S = n => (n < 0 ? MOINS + Math.abs(n) : String(n));
const par = n => (n < 0 ? "(" + S(n) + ")" : String(n));

/* Exposants en caractères Unicode : 10⁻³ se lit mieux que 10^-3. */
const EXP = { "0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","-":"⁻" };
const exposant = n => String(n).replace("-", "-").split("").map(c => EXP[c] || c).join("");
/* Écriture d'une puissance : base et exposant, parenthèses si base négative. */
const puis = (b, n) => (typeof b === "number" && b < 0 ? "(" + S(b) + ")" : String(b)) + exposant(n);

/* Puissances exactes, en BigInt : aucune approximation possible. */
function pow(b, n) { let r = 1n; const B = BigInt(b); for (let i = 0; i < n; i++) r *= B; return r; }
/* Séparateur de milliers, à la française. */
function fmt(x) {
  const s = (x < 0n ? -x : x).toString();
  const g = s.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return (x < 0n ? MOINS : "") + g;
}

/* Fractions réduites. */
function pgcd(a, b) { a = a < 0n ? -a : a; b = b < 0n ? -b : b;
  while (b) { const t = a % b; a = b; b = t; } return a; }
function frac(num, den) {
  let n = BigInt(num), d = BigInt(den);
  if (d < 0n) { n = -n; d = -d; }
  const g = pgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const fmtFrac = f => (f.d === 1n ? fmt(f.n) : fmt(f.n) + "/" + fmt(f.d));

/* Écriture décimale d'une puissance de 10, exacte. */
function dixEnDecimal(n) {
  if (n === 0) return "1";
  if (n > 0) return "1" + "0".repeat(n);
  return "0," + "0".repeat(n === -1 ? 0 : -n - 1) + "1";
}

/* ═══════════════ MODÈLES ═══════════════ */

/* ── Calculer une puissance ── */
const M_CALCULER = [
  function (d) {
    const b = d === "F" ? ri(2, 15) : d === "M" ? ri(2, 20) : ri(2, 25);
    const n = d === "F" ? ri(2, 3) : d === "M" ? ri(2, 5) : ri(3, 8);
    const r = pow(b, n);
    if (r > 10n ** 12n) return null;                 // reste lisible
    return {
      content: "Calcule : " + puis(b, n) + " = …",
      solution: puis(b, n) + " signifie " + Array(n).fill(b).join(" × ") + ".\n" +
        "Résultat : " + fmt(r),
    };
  },
  function (d) {
    if (d === "F") return null;
    const b = ri(2, 9), n = ri(2, 5), m = ri(2, 4);
    const r = pow(b, n) * BigInt(m);
    if (r > 10n ** 12n) return null;
    return {
      content: "Calcule : " + m + " × " + puis(b, n) + " = …",
      solution: "La puissance est prioritaire sur la multiplication.\n" +
        puis(b, n) + " = " + fmt(pow(b, n)) + "\n" +
        m + " × " + fmt(pow(b, n)) + " = " + fmt(r) + "\nRésultat : " + fmt(r),
    };
  },
  function (d) {
    if (d !== "D") return null;
    const b = ri(2, 6), n = ri(2, 4), m = ri(2, 3);
    const r = pow(Number(pow(b, n)), m);
    if (r > 10n ** 14n) return null;
    return {
      content: "Calcule : (" + puis(b, n) + ")" + exposant(m) + " = …",
      solution: "Une puissance de puissance : on multiplie les exposants.\n" +
        "(" + puis(b, n) + ")" + exposant(m) + " = " + puis(b, n * m) +
        "\n" + puis(b, n * m) + " = " + fmt(pow(b, n * m)) + "\nRésultat : " + fmt(r),
    };
  },
];

/* ── Puissances de 10 ── */
const M_DIX = [
  function (d) {
    const n = d === "F" ? ri(1, 15) : d === "M" ? ri(-9, 12) : ri(-15, 18);
    return {
      content: "Donne l'écriture décimale de " + puis(10, n) + ".",
      solution: (n >= 0
        ? puis(10, n) + " s'écrit avec un 1 suivi de " + n + " zéro" + (n > 1 ? "s" : "") + "."
        : puis(10, n) + " = 1 / " + puis(10, -n) + ", soit un 1 à la " + (-n) +
          "ᵉ décimale.") + "\nRésultat : " + dixEnDecimal(n),
    };
  },
  /* Lecture inverse : de l'écriture décimale vers la puissance. Elle double
     le nombre d'énoncés faciles possibles et travaille la notion dans l'autre
     sens, ce qui est utile en soi. */
  function (d) {
    const n = d === "F" ? ri(1, 12) : d === "M" ? ri(-8, 12) : ri(-14, 16);
    const dec = dixEnDecimal(n);
    if (dec.length > 20) return null;
    return {
      content: "Écris " + dec + " sous la forme d'une puissance de 10.",
      solution: (n >= 0
        ? "Il y a " + n + " zéro" + (n > 1 ? "s" : "") + " après le 1."
        : "Le 1 se trouve à la " + (-n) + "ᵉ décimale, l'exposant est donc négatif.") +
        "\nRésultat : " + puis(10, n),
    };
  },
  function (d) {
    if (d === "F") return null;
    const a = ri(-8, 10), b = ri(-8, 10);
    const op = pick(["×", "÷"]);
    const r = op === "×" ? a + b : a - b;
    return {
      content: "Écris sous la forme d'une seule puissance de 10 :\n" +
        puis(10, a) + " " + op + " " + puis(10, b) + " = …",
      solution: (op === "×"
        ? "Pour un produit de même base, on ajoute les exposants.\n" +
          puis(10, a) + " × " + puis(10, b) + " = 10" + exposant(a) + "⁺" + exposant(b).replace("⁻", "⁽⁻⁾")
        : "Pour un quotient de même base, on soustrait les exposants.\n" +
          puis(10, a) + " ÷ " + puis(10, b) + " = 10 exposant (" + a + " − " + par(b) + ")") +
        "\nExposant : " + a + (op === "×" ? " + " : " − ") + par(b) + " = " + r +
        "\nRésultat : " + puis(10, r),
    };
  },
  function (d) {
    if (d !== "D") return null;
    const a = ri(-9, 12), b = ri(-9, 12), c = ri(-6, 8);
    const r = a + b - c;
    return {
      content: "Écris sous la forme d'une seule puissance de 10 :\n" +
        "(" + puis(10, a) + " × " + puis(10, b) + ") ÷ " + puis(10, c) + " = …",
      solution: "Produit : on ajoute les exposants → " + S(a) + " + " + par(b) + " = " + S(a + b) +
        ", soit " + puis(10, a + b) + ".\n" +
        "Quotient : on soustrait l'exposant du diviseur → " + S(a + b) + " − " + par(c) + " = " + S(r) +
        ".\nRésultat : " + puis(10, r),
    };
  },
];

/* ── Exposant négatif ── (réponse TOUJOURS sous forme de fraction) */
const M_EXPOSANT = [
  function (d) {
    const b = d === "F" ? ri(2, 12) : d === "M" ? ri(2, 15) : ri(2, 20);
    const n = d === "F" ? ri(1, 4) : d === "M" ? ri(2, 5) : ri(2, 7);
    const den = pow(b, n);
    if (den > 10n ** 10n) return null;
    return {
      content: "Écris sous forme de fraction : " + puis(b, -n) + " = …",
      solution: "Un exposant négatif donne l'inverse : " + puis(b, -n) + " = 1 / " + puis(b, n) + ".\n" +
        puis(b, n) + " = " + fmt(den) + "\nRésultat : 1/" + fmt(den),
    };
  },
  function (d) {
    if (d === "F") return null;
    /* Fraction élevée à un exposant négatif : (a/b)^-n = (b/a)^n. */
    /* Le résultat doit rester une FRACTION : si a divise b, la fraction se
       réduit à un entier et l'énoncé perdrait son objet. */
    let a = ri(2, 7), b = ri(2, 9);
    let garde = 0;
    while ((b === a || b % a === 0) && garde++ < 50) b = ri(2, 9);
    if (b === a || b % a === 0) return null;
    const n = d === "M" ? ri(2, 3) : ri(2, 4);
    const f = frac(pow(b, n), pow(a, n));
    if (f.d > 10n ** 8n || f.n > 10n ** 8n) return null;
    return {
      content: "Écris sous forme de fraction : (" + a + "/" + b + ")" + exposant(-n) + " = …",
      solution: "Un exposant négatif inverse la fraction : (" + a + "/" + b + ")" + exposant(-n) +
        " = (" + b + "/" + a + ")" + exposant(n) + ".\n" +
        "On élève le numérateur et le dénominateur : " + puis(b, n) + " / " + puis(a, n) +
        " = " + fmt(pow(b, n)) + "/" + fmt(pow(a, n)) +
        "\nRésultat : " + fmtFrac(f),
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Produit mêlant exposants positif et négatif, résultat fractionnaire. */
    const b = ri(2, 7), p = ri(1, 4), q = ri(3, 7);
    const e = p - q;                       // exposant final, négatif par construction
    if (e >= 0) return null;
    const den = pow(b, -e);
    if (den > 10n ** 9n) return null;
    return {
      content: "Écris sous forme de fraction : " + puis(b, p) + " × " + puis(b, -q) + " = …",
      solution: "Même base : on ajoute les exposants.\n" +
        p + " + " + par(-q) + " = " + S(e) + ", soit " + puis(b, e) + ".\n" +
        "L'exposant est négatif : " + puis(b, e) + " = 1 / " + puis(b, -e) + " = 1/" + fmt(den) +
        "\nRésultat : 1/" + fmt(den),
    };
  },
];

/* ── Produit et quotient de puissances ──
   Bases variées (nombres ET lettres), résultat rendu sous forme de puissance. */
const BASES_NOMBRE = [2, 3, 5, 6, 7, 10, 11];
const BASES_LETTRE = ["a", "b", "x", "y"];

const M_PRODQUOT = [
  function (d) {
    const b = d === "F" ? pick([2, 3, 5, 10]) : pick(BASES_NOMBRE);
    const p = d === "F" ? ri(2, 6) : ri(-7, 9);
    const q = d === "F" ? ri(2, 6) : ri(-7, 9);
    const op = pick(["×", "÷"]);
    const e = op === "×" ? p + q : p - q;
    return {
      content: "Écris le résultat sous la forme d'une seule puissance :\n" +
        puis(b, p) + " " + op + " " + puis(b, q) + " = …",
      solution: (op === "×"
        ? "Produit de puissances de même base : on ADDITIONNE les exposants.\n" +
          p + " + " + par(q) + " = " + S(e)
        : "Quotient de puissances de même base : on SOUSTRAIT les exposants.\n" +
          p + " − " + par(q) + " = " + S(e)) +
        "\nRésultat : " + puis(b, e),
    };
  },
  function (d) {
    if (d === "F") return null;
    /* Bases littérales : la règle se voit mieux quand on ne peut pas calculer. */
    const b = pick(BASES_LETTRE);
    const p = ri(-8, 10), q = ri(-8, 10), r = ri(2, 4);
    const forme = pick(["puissance", "triple"]);
    if (forme === "puissance") {
      return {
        content: "Écris sous la forme d'une seule puissance de " + b + " :\n" +
          "(" + puis(b, p) + ")" + exposant(r) + " = …",
        solution: "Puissance d'une puissance : on MULTIPLIE les exposants.\n" +
          S(p) + " × " + r + " = " + S(p * r) + "\nRésultat : " + puis(b, p * r),
      };
    }
    return {
      content: "Écris sous la forme d'une seule puissance de " + b + " :\n" +
        puis(b, p) + " × " + puis(b, q) + " ÷ " + puis(b, r) + " = …",
      solution: "On additionne les exposants du produit, puis on soustrait celui du quotient.\n" +
        S(p) + " + " + par(q) + " − " + par(r) + " = " + S(p + q - r) +
        "\nRésultat : " + puis(b, p + q - r),
    };
  },
  function (d) {
    if (d !== "D") return null;
    /* Chaîne mêlant puissance de puissance, produit et quotient. */
    const b = pick(BASES_NOMBRE.concat(BASES_LETTRE));
    const p = ri(-6, 8), q = ri(2, 4), r = ri(-6, 8), s = ri(-5, 7);
    const e = p * q + r - s;
    return {
      content: "Écris le résultat sous la forme d'une seule puissance :\n" +
        "(" + puis(b, p) + ")" + exposant(q) + " × " + puis(b, r) + " ÷ " + puis(b, s) + " = …",
      solution: "Puissance d'une puissance : " + S(p) + " × " + q + " = " + S(p * q) +
        ", soit " + puis(b, p * q) + ".\n" +
        "Produit : " + S(p * q) + " + " + par(r) + " = " + S(p * q + r) + ".\n" +
        "Quotient : " + S(p * q + r) + " − " + par(s) + " = " + S(e) + ".\n" +
        "Résultat : " + puis(b, e),
    };
  },
];

/* ── Puissances et parenthèses ── */
const M_PARENTHESES = [
  function (d) {
    const a = d === "F" ? ri(2, 20) : ri(2, 14);
    const n = d === "F" ? ri(2, 3) : ri(2, 5);
    const avec = pow(-a, n);          // (−a)^n
    const sans = -pow(a, n);          // −a^n
    if (avec > 10n ** 9n || -sans > 10n ** 9n) return null;
    return {
      content: "Calcule et compare : (" + MOINS + a + ")" + exposant(n) +
        " et " + MOINS + a + exposant(n) + ".",
      solution: "Dans (" + MOINS + a + ")" + exposant(n) + ", la parenthèse indique que le signe " +
        "moins est élevé à la puissance : le résultat est " + (avec > 0n ? "positif" : "négatif") +
        " car l'exposant est " + (n % 2 === 0 ? "pair" : "impair") + ".\n" +
        "(" + MOINS + a + ")" + exposant(n) + " = " + fmt(avec) + "\n" +
        "Dans " + MOINS + a + exposant(n) + ", seul " + a + " est élevé à la puissance, " +
        "le signe moins reste devant.\n" +
        MOINS + a + exposant(n) + " = " + fmt(sans) + "\n" +
        (avec === sans ? "Ici les deux résultats coïncident."
          : "Les deux écritures ne donnent donc pas le même résultat."),
    };
  },
  function (d) {
    if (d === "F") return null;
    const a = ri(2, 9), n = ri(2, 5);
    const r = pow(-a, n);
    if (r > 10n ** 9n || -r > 10n ** 9n) return null;
    return {
      content: "Calcule : (" + MOINS + a + ")" + exposant(n) + " = …",
      solution: "L'exposant " + n + " est " + (n % 2 === 0 ? "pair" : "impair") +
        ", donc le résultat est " + (r > 0n ? "positif" : "négatif") + ".\n" +
        Array(n).fill(a).join(" × ") + " = " + fmt(r < 0n ? -r : r) +
        "\nRésultat : " + fmt(r),
    };
  },
  function (d) {
    if (d !== "D") return null;
    const a = ri(2, 6), n = ri(2, 4), b = ri(2, 5), m = ri(2, 3);
    const g = pow(-a, n), h = -pow(b, m);
    const r = g + h;
    if (g > 10n ** 8n || -g > 10n ** 8n) return null;
    return {
      content: "Calcule : (" + MOINS + a + ")" + exposant(n) + " + (" + MOINS + b +
        exposant(m) + ") = …",
      solution: "(" + MOINS + a + ")" + exposant(n) + " : le signe est dans la parenthèse, " +
        "exposant " + (n % 2 === 0 ? "pair" : "impair") + " → " + fmt(g) + ".\n" +
        MOINS + b + exposant(m) + " : seul " + b + " est élevé à la puissance → " + fmt(h) + ".\n" +
        fmt(g) + " + " + (h < 0n ? "(" + fmt(h) + ")" : fmt(h)) + " = " + fmt(r) +
        "\nRésultat : " + fmt(r),
    };
  },
];

/* ── Problèmes en contexte ── */
const M_BACTERIES = [
  function (d) {
    const dep = d === "F" ? pick([1, 2, 3, 5, 8, 10, 12, 15, 20, 25]) : pick([20, 30, 50, 80, 100, 150, 200, 400, 500]);
    const n = d === "F" ? ri(3, 9) : d === "M" ? ri(6, 14) : ri(10, 22);
    const r = BigInt(dep) * pow(2, n);
    if (r > 10n ** 12n) return null;
    if (d === "D") {
      const h = ri(2, 6);
      const cycles = n;
      return {
        content: "Une culture compte " + dep + " bactéries. Leur nombre double toutes les " + h +
          " heures.\nCombien y en aura-t-il au bout de " + (cycles * h) + " heures ? " +
          "Exprime le résultat à l'aide d'une puissance de 2, puis calcule-le.",
        solution: "En " + (cycles * h) + " heures, il y a " + (cycles * h) + " ÷ " + h + " = " +
          cycles + " doublements.\n" +
          "Nombre de bactéries : " + dep + " × " + puis(2, cycles) + "\n" +
          puis(2, cycles) + " = " + fmt(pow(2, cycles)) + "\n" +
          "Résultat : " + fmt(r) + " bactéries.",
      };
    }
    return {
      content: "Une culture compte " + dep + " bactéries au départ. Leur nombre double à chaque " +
        "heure.\nCombien y en aura-t-il au bout de " + n + " heures ? Utilise une puissance de 2.",
      solution: "Chaque heure multiplie le nombre par 2, donc après " + n + " heures il est " +
        "multiplié par " + puis(2, n) + ".\n" +
        puis(2, n) + " = " + fmt(pow(2, n)) + "\n" +
        dep + " × " + fmt(pow(2, n)) + " = " + fmt(r) + "\nRésultat : " + fmt(r) + " bactéries.",
    };
  },
];

const M_GLOBULES = [
  function (d) {
    const a = ri(2, 9);
    if (d === "F") {
      const k = ri(4, 9);
      return {
        content: "Un millilitre de sang contient environ " + a + " × " + puis(10, k) +
          " globules rouges.\nDonne l'écriture décimale de ce nombre.",
        solution: puis(10, k) + " = " + dixEnDecimal(k) + "\n" +
          a + " × " + dixEnDecimal(k) + " = " + fmt(BigInt(a) * pow(10, k)) +
          "\nRésultat : " + fmt(BigInt(a) * pow(10, k)) + " globules rouges.",
      };
    }
    const litres = ri(3, 8);
    const parMl = a;
    const total = BigInt(parMl) * pow(10, 6) * BigInt(litres * 1000);
    if (d === "M") {
      return {
        content: "Un millilitre de sang contient environ " + parMl + " × " + puis(10, 6) +
          " globules rouges. Un adulte a environ " + litres + " litres de sang.\n" +
          "Combien de globules rouges cela représente-t-il ? Exprime le résultat avec une " +
          "puissance de 10.",
        solution: litres + " litres = " + (litres * 1000) + " millilitres, soit " + litres +
          " × " + puis(10, 3) + " mL.\n" +
          "Total : " + parMl + " × " + puis(10, 6) + " × " + litres + " × " + puis(10, 3) + "\n" +
          "= " + (parMl * litres) + " × " + puis(10, 9) + "\n" +
          "Résultat : environ " + fmt(total) + " globules rouges.",
      };
    }
    /* La durée de vie est choisie parmi des diviseurs de 10 : la division
       tombe juste et le résultat s'écrit proprement sous forme a × 10ⁿ,
       jamais « 0,2 × 10¹² » qui n'est pas une écriture normalisée. */
    const jours = pick([100, 120, 125, 150, 200, 250]);
    const k = ri(12, 14);
    const totalD = BigInt(parMl) * pow(10, k);
    /* parMl × 10^13 ÷ jours : on calcule en BigInt, donc exactement. */
    const parJour = totalD / BigInt(jours);
    if (totalD % BigInt(jours) !== 0n) return null;   // on n'énonce que du calcul exact
    /* Écriture normalisée : mantisse entre 1 et 10. */
    const chiffres = parJour.toString();
    const mantisse = chiffres[0] + (chiffres.length > 1 && chiffres[1] !== "0"
      ? "," + chiffres.slice(1).replace(/0+$/, "") : "");
    const expFinal = chiffres.length - 1;
    return {
      content: "Le corps contient environ " + parMl + " × " + puis(10, k) + " globules rouges, " +
        "et chacun vit environ " + jours + " jours.\nCombien de globules rouges le corps " +
        "renouvelle-t-il chaque jour, en moyenne ? Donne le résultat sous la forme d'un nombre " +
        "multiplié par une puissance de 10.",
      solution: "Nombre total : " + parMl + " × " + puis(10, k) + " = " + fmt(totalD) + ".\n" +
        "Par jour : " + fmt(totalD) + " ÷ " + jours + " = " + fmt(parJour) + ".\n" +
        "En écriture avec une puissance de 10 : " + fmt(parJour) + " = " +
        (mantisse === "1" ? "" : mantisse + " × ") + puis(10, expFinal) + ".\n" +
        "Résultat : environ " + (mantisse === "1" ? "" : mantisse + " × ") +
        puis(10, expFinal) + " globules rouges par jour.",
    };
  },
];

const M_ETOILE = [
  function (d) {
    /* 1 année-lumière ≈ 9,46 × 10^12 km. On garde ce repère dans tous les énoncés. */
    const al = ri(4, d === "F" ? 28 : 60);
    if (d === "F") {
      return {
        content: "Une année-lumière vaut environ 9,46 × " + puis(10, 12) + " km.\n" +
          "Une étoile est à " + al + " années-lumière. Exprime cette distance en kilomètres, " +
          "à l'aide d'une puissance de 10.",
        solution: "Distance : " + al + " × 9,46 × " + puis(10, 12) + " km\n" +
          "= " + (al * 9.46).toFixed(2).replace(".", ",") + " × " + puis(10, 12) + " km\n" +
          "Résultat : environ " + (al * 9.46).toFixed(1).replace(".", ",") + " × " +
          puis(10, 12) + " km.",
      };
    }
    if (d === "M") {
      const v = pick([3, 5, 8, 10]);
      return {
        content: "Une étoile est à " + al + " années-lumière de la Terre. La lumière parcourt " +
          "environ 3 × " + puis(10, 5) + " km par seconde.\n" +
          "Combien de secondes la lumière met-elle pour nous parvenir, sachant qu'une année " +
          "compte environ 3,15 × " + puis(10, 7) + " secondes ?",
        solution: "En " + al + " années : " + al + " × 3,15 × " + puis(10, 7) + " s\n" +
          "= " + (al * 3.15).toFixed(2).replace(".", ",") + " × " + puis(10, 7) + " s\n" +
          "Résultat : environ " + (al * 3.15).toFixed(1).replace(".", ",") + " × " +
          puis(10, 7) + " secondes.",
      };
    }
    const sonde = ri(15, 70);
    return {
      content: "Une étoile est à " + al + " années-lumière, soit environ " +
        (al * 9.46).toFixed(1).replace(".", ",") + " × " + puis(10, 12) + " km.\n" +
        "Une sonde spatiale se déplace à " + sonde + " × " + puis(10, 3) + " km/h.\n" +
        "Combien d'années lui faudrait-il pour l'atteindre ? (une année ≈ 8,77 × " +
        puis(10, 3) + " heures)",
      solution: "Distance : " + (al * 9.46).toFixed(1).replace(".", ",") + " × " + puis(10, 12) + " km.\n" +
        "Distance parcourue en un an : " + sonde + " × " + puis(10, 3) + " × 8,77 × " +
        puis(10, 3) + " = " + (sonde * 8.77).toFixed(1).replace(".", ",") + " × " +
        puis(10, 7) + " km.\n" +
        "Durée : " + (al * 9.46).toFixed(1).replace(".", ",") + " × " + puis(10, 12) + " ÷ (" +
        (sonde * 8.77).toFixed(1).replace(".", ",") + " × " + puis(10, 7) + ")\n" +
        "≈ " + ((al * 9.46) / (sonde * 8.77)).toFixed(2).replace(".", ",") + " × " +
        puis(10, 5) + " ans\n" +
        "Résultat : environ " + Math.round((al * 9.46e12) / (sonde * 8.77e7)).toLocaleString("fr-FR") +
        " ans.",
    };
  },
];

/* ═══════════════ TABLE DES FAMILLES ═══════════════ */
const FAMILLES = {
  "Calculer une puissance":            M_CALCULER,
  "Puissances de 10":                  M_DIX,
  "Exposant négatif":                  M_EXPOSANT,
  "Produit et quotient de puissances": M_PRODQUOT,
  "Puissances et parenthèses":         M_PARENTHESES,
  "Les bactéries qui doublent":        M_BACTERIES,
  "Les globules rouges":               M_GLOBULES,
  "L'étoile à 4 années-lumière":       M_ETOILE,
};

/* Correspondance souple, articles et mots de liaison ignorés (leçon des
   chapitres précédents : « La règle des signes » ou « Puissances de »
   tronquée suffisaient à faire échouer une correspondance stricte). */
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
[["Formules sur les puissances de 10", "Produit et quotient de puissances"],
 ["Produits et quotients de puissances de 10", "Produit et quotient de puissances"],
 ["Le signe d'une puissance", "Puissances et parenthèses"],
 ["Puissances d'un nombre négatif", "Puissances et parenthèses"],
 ["Puissances de", "Puissances de 10"],
 ["Exposants négatifs", "Exposant négatif"],
].forEach(([a, c]) => { ALIAS[cle(a)] = c; });

function canonique(famille) {
  const k = cle(famille);
  if (ALIAS[k]) return ALIAS[k];
  const nom = Object.keys(FAMILLES).find(f => memeEnsemble(f, famille));
  return nom || null;
}

/* ═══════════════ GÉNÉRATION ═══════════════ */
function besoinsDepuis(dej) {
  const vise = { F: Math.round(CIBLE * REPARTITION.F), M: Math.round(CIBLE * REPARTITION.M) };
  vise.D = CIBLE - vise.F - vise.M;
  return { F: Math.max(0, vise.F - dej.F), M: Math.max(0, vise.M - dej.M), D: Math.max(0, vise.D - dej.D) };
}

/* Clé de déduplication des ÉNONCÉS. Elle ne peut pas être celle des noms de
   familles : celle-ci supprime tout caractère non alphanumérique, donc les
   exposants Unicode (2³, 2⁴…) disparaissaient et des énoncés distincts
   étaient pris pour des doublons. Ici on conserve chaque caractère, on
   n'uniformise que les espaces et la casse. */
const cleEnonce = t => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();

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

/* ═══════════════ APERÇU HORS BASE ═══════════════ */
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
       FROM exercises WHERE chapitre ILIKE '%puissance%' ORDER BY id`);
  if (!brut.length) { console.log("Chapitre « Puissances » introuvable."); await pool.end(); return; }

  const maj = (t, ch, def) => { const c = new Map();
    t.forEach(l => { const v = l[ch]; if (v != null && String(v).trim() !== "") c.set(v, (c.get(v) || 0) + 1); });
    return c.size ? [...c.entries()].sort((a, b) => b[1] - a[1])[0][0] : def; };
  const CHAPITRE = maj(brut, "chapitre", "Puissances");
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
    const modele = { level: maj(g.items, "level", "college"), subject: maj(g.items, "subject", "Arithmétique"),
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
  fs.writeFileSync(`puissances-avant-generation-${stamp}.json`, JSON.stringify(brut, null, 2), "utf8");
  console.log(`\nSauvegarde : puissances-avant-generation-${stamp}.json`);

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
