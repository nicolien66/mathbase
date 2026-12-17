/* Polymathes — generer-trigonometrie.js
   Porte à 100 exercices les familles du chapitre « Trigonométrie ».

   ── CHAQUE SITUATION A SA FIGURE ─────────────────────────────────────────
   Tous les exercices portent un triangle rectangle dessiné (widget
   figures.js), avec l'angle droit codé par le petit carré et l'angle de
   travail marqué par son arc. Les longueurs connues sont écrites le long
   des côtés ; celle qu'on cherche porte un point d'interrogation.

   ── L'EXACTITUDE, LE VRAI PROBLÈME DE CE CHAPITRE ────────────────────────
   Contrairement à Pythagore, la trigonométrie tombe rarement juste : un
   cosinus est presque toujours irrationnel. Deux partis pris :
     · pour CALCULER UNE LONGUEUR, on part de triplets pythagoriciens, si
       bien que les trois côtés sont entiers et les rapports exacts — le
       corrigé donne alors une valeur juste, pas un arrondi ;
     · pour CALCULER UN ANGLE, la mesure est arrondie au degré, ce que
       l'énoncé annonce explicitement, et le corrigé montre la touche à
       utiliser sur la calculatrice.
   Le triangle DESSINÉ correspond aux mesures : ses angles sont recalculés
   à partir des côtés, jamais approximés à l'œil.

   · Répartition pour 100 : 20 faciles, 30 moyens, 50 difficiles.

   ── USAGE ────────────────────────────────────────────────────────────────
     node generer-trigonometrie.js --apercu
     node generer-trigonometrie.js --apercu "angle"
     $env:DATABASE_URL = "postgresql://..."
     node generer-trigonometrie.js            # simulation
     node generer-trigonometrie.js --execute
*/

"use strict";
const fs = require("fs");

const ARGS    = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const APERCU  = ARGS.includes("--apercu");
const opt = (n, d) => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] ? +ARGS[i + 1] : d; };
const CIBLE  = opt("--cible", 100);
const GRAINE = opt("--graine", 20260821);
const REPARTITION = { F: 0.20, M: 0.30, D: 0.50 };
const LIBELLE = { F: "Facile", M: "Moyen", D: "Difficile" };
const iCh = ARGS.indexOf("--chapitre");
const FILTRE = (iCh >= 0 && ARGS[iCh + 1] && !ARGS[iCh + 1].startsWith("--"))
  ? "%" + ARGS[iCh + 1] + "%" : "%trigo%";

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

const L = 460, H = 300;
const fr = x => (Number.isInteger(x) ? String(x)
  : String(Math.round(x * 100) / 100).replace(".", ","));
/* Quand l'énoncé donne un angle ARRONDI, le corrigé doit calculer AVEC cet
   angle arrondi — c'est ce que fera l'élève à la calculatrice. Annoncer une
   valeur exacte tirée du triplet donnerait un résultat que personne ne
   retrouve : 168 ÷ sin(59°) vaut 196, pas 195. On arrondit donc au dixième
   et l'on écrit « ≈ ». */
const arr1 = x => Math.round(x * 10) / 10;

function optionsNum(bon, ecarts, suffixe) {
  const vus = new Set([bon]); const out = [bon];
  for (const e of melange(ecarts)) {
    const c = Math.round((bon + e) * 100) / 100;
    if (c > 0 && !vus.has(c)) { vus.add(c); out.push(c); }
    if (out.length === 4) break;
  }
  let k = 1;
  while (out.length < 4) { const c = Math.round((bon + k) * 100) / 100;
    if (c > 0 && !vus.has(c)) { vus.add(c); out.push(c); } k++; }
  return melange(out).map(x => fr(x) + (suffixe || ""));
}

/* ── Triplets pythagoriciens : les trois côtés sont entiers, donc les
      rapports trigonométriques sont exacts. ── */
const TRIPLETS = [
  [3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29],
  [9, 40, 41], [12, 35, 37], [28, 45, 53], [11, 60, 61], [33, 56, 65],
];
function triplet(d) {
  /* Le niveau facile n'utilisait que 4 triplets × 3 multiples, soit 12 figures
     distinctes — insuffisant pour 20 exercices. On élargit sans alourdir les
     nombres : les triplets faciles restent les plus simples à manipuler. */
  const base = d === "F" ? pick(TRIPLETS.slice(0, 5)) : pick(TRIPLETS);
  const k = d === "F" ? pick([1, 2, 3, 4, 5, 6]) : d === "M" ? pick([1, 2, 3, 4])
          : pick([1, 2, 3, 4, 5]);
  return base.map(x => x * k);
}

/* ── Figure : triangle rectangle en A, angle marqué en B ──
      Les côtés sont dessinés à l'échelle, l'angle est donc réel. */
function figureTriangle(o) {
  /* o = { adj, opp, hyp, angleEn, etiq:{AB,AC,BC}, marqueAngle } */
  const ech = Math.min((L - 170) / Math.max(o.adj, o.opp), (H - 120) / Math.max(o.adj, o.opp));
  const A = [100, H - 70];                       // sommet de l'angle droit
  const B = [A[0] + o.adj * ech, A[1]];          // le long du côté adjacent
  const C = [A[0], A[1] - o.opp * ech];
  const el = [
    { t: "polygone", pts: [A, B, C] },
    { t: "angledroit", s: A, a: B, b: C },
    { t: "point", x: A[0], y: A[1], nom: "A", pos: "bas" },
    { t: "point", x: B[0], y: B[1], nom: "B", pos: "bas" },
    { t: "point", x: C[0], y: C[1], nom: "C", pos: "haut" },
  ];
  /* Arc marquant l'angle de travail. */
  if (o.marqueAngle) {
    const S = o.marqueAngle === "B" ? B : C;
    const P1 = o.marqueAngle === "B" ? A : A;
    const P2 = o.marqueAngle === "B" ? C : B;
    const dir = (p, q) => { const dx = q[0] - p[0], dy = q[1] - p[1];
      const n = Math.hypot(dx, dy) || 1; return [dx / n, dy / n]; };
    const u = dir(S, P1), v = dir(S, P2);
    const bis = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
    const nb = Math.hypot(bis[0], bis[1]) || 1;
    const a = Math.atan2(-bis[1] / nb, bis[0] / nb) * 180 / Math.PI;
    el.push({ t: "arc", c: S, r: 30, de: a - 20, a: a + 20 });
    el.push({ t: "texte", x: S[0] + bis[0] / nb * 48, y: S[1] + bis[1] / nb * 48 + 4,
              s: o.mesureAngle ? o.mesureAngle : "?" });
  }
  /* Étiquettes des côtés, poussées vers l'extérieur. */
  const cx = (A[0] + B[0] + C[0]) / 3, cy = (A[1] + B[1] + C[1]) / 3;
  [[A, B, o.etiq.AB], [A, C, o.etiq.AC], [B, C, o.etiq.BC]].forEach(([p, q, s]) => {
    if (!s) return;
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    const dx = mx - cx, dy = my - cy, n = Math.hypot(dx, dy) || 1;
    el.push({ t: "texte", x: mx + dx / n * 26, y: my + dy / n * 26 + 4, s: s });
  });
  return el;
}

/* Les trois rapports, du point de vue de l'angle en B du triangle
   rectangle en A : adjacent = AB, opposé = AC, hypoténuse = BC. */
const RAPPORTS = [
  { nom: "cosinus", court: "cos", num: "adjacent", den: "hypoténuse",
    formule: "cos = adjacent / hypoténuse" },
  { nom: "sinus", court: "sin", num: "opposé", den: "hypoténuse",
    formule: "sin = opposé / hypoténuse" },
  { nom: "tangente", court: "tan", num: "opposé", den: "adjacent",
    formule: "tan = opposé / adjacent" },
];

/* ═══════════════ FABRIQUES DE MODÈLES ═══════════════
   Les familles de ce chapitre sont propres à CHAQUE rapport : « Calculer un
   angle avec le cosinus » ne doit pas produire d'exercice de tangente. Les
   modèles sont donc fabriqués à partir du rapport voulu, plutôt que de le
   tirer au hasard. */
const PAR_NOM = {};
RAPPORTS.forEach(r => { PAR_NOM[r.court] = r; });

/* Étiquettes et corrigé pour un calcul de LONGUEUR avec le rapport donné. */
function longueurAvec(court) {
  const r = PAR_NOM[court];
  return [
    function (d) {
      const [adj, opp, hyp] = triplet(d);
      const angle = Math.round(Math.atan2(opp, adj) * 180 / Math.PI);
      const rad = angle * Math.PI / 180;
      let etiq, detail, connu, cherche, valeur;
      if (court === "cos") {
        valeur = arr1(hyp * Math.cos(rad));
        etiq = { AB: "?", BC: hyp + " cm", AC: "" };
        connu = "BC = " + hyp + " cm"; cherche = "AB";
        detail = "cos(B) = AB / BC, donc AB = BC × cos(B) = " + hyp + " × cos(" +
          angle + "°) ≈ " + fr(valeur) + " cm.";
      } else if (court === "sin") {
        valeur = arr1(hyp * Math.sin(rad));
        etiq = { AC: "?", BC: hyp + " cm", AB: "" };
        connu = "BC = " + hyp + " cm"; cherche = "AC";
        detail = "sin(B) = AC / BC, donc AC = BC × sin(B) = " + hyp + " × sin(" +
          angle + "°) ≈ " + fr(valeur) + " cm.";
      } else {
        valeur = arr1(adj * Math.tan(rad));
        etiq = { AC: "?", AB: adj + " cm", BC: "" };
        connu = "AB = " + adj + " cm"; cherche = "AC";
        detail = "tan(B) = AC / AB, donc AC = AB × tan(B) = " + adj + " × tan(" +
          angle + "°) ≈ " + fr(valeur) + " cm.";
      }
      const el = figureTriangle({ adj, opp, hyp, etiq, marqueAngle: "B",
        mesureAngle: angle + "°" });
      return {
        content: "Le triangle ABC est rectangle en A. L'angle en B mesure environ " +
          angle + "°, et " + connu + ".\nCalcule " + cherche + " en utilisant le " +
          r.nom + ". Arrondis au dixième.",
        solution: "Par rapport à l'angle en B : [AB] est l'adjacent, [AC] l'opposé, " +
          "[BC] l'hypoténuse.\n" + r.formule + "\n" + detail + "\n" +
          "L'angle donné étant lui-même arrondi au degré, le résultat l'est aussi : " +
          "on écrit ≈ et non =.",
        interactif: {
          widget: "figure",
          figure: { largeur: L, hauteur: H, elements: el },
          description: "un triangle rectangle en A, angle et une longueur donnés",
        },
      };
    },
    /* En situation concrète (moyen et difficile). */
    function (d) {
      if (d === "F") return null;
      const [adj, opp, hyp] = triplet(d);
      const angle = Math.round(Math.atan2(opp, adj) * 180 / Math.PI);
      const rd = angle * Math.PI / 180;
      const scenes = {
        cos: { t: "Une échelle appuyée contre un mur forme un angle de " + angle +
                 "° avec le sol, et mesure " + hyp + " m.",
               q: "À quelle distance du mur son pied est-il posé ? (arrondis au dixième)",
               d: "cos(" + angle + "°) = distance / longueur, donc distance = " + hyp +
                  " × cos(" + angle + "°) ≈ " + fr(arr1(hyp * Math.cos(rd))) + " m.",
               etiq: { AB: "?", BC: hyp + " m", AC: "" } },
        sin: { t: "Un câble tendu depuis le sol fait un angle de " + angle +
                 "° avec l'horizontale et mesure " + hyp + " m.",
               q: "À quelle hauteur est-il accroché ? (arrondis au dixième)",
               d: "sin(" + angle + "°) = hauteur / câble, donc hauteur = " + hyp +
                  " × sin(" + angle + "°) ≈ " + fr(arr1(hyp * Math.sin(rd))) + " m.",
               etiq: { AC: "?", BC: hyp + " m", AB: "" } },
        tan: { t: "Un toit forme un angle de " + angle + "° avec l'horizontale, " +
                 "et sa base horizontale mesure " + adj + " m.",
               q: "Quelle est la hauteur du toit ? (arrondis au dixième)",
               d: "tan(" + angle + "°) = hauteur / base, donc hauteur = " + adj +
                  " × tan(" + angle + "°) ≈ " + fr(arr1(adj * Math.tan(rd))) + " m.",
               etiq: { AC: "?", AB: adj + " m", BC: "" } },
      };
      const sc = scenes[court];
      const el = figureTriangle({ adj, opp, hyp, etiq: sc.etiq, marqueAngle: "B",
        mesureAngle: angle + "°" });
      return {
        content: sc.t + "\n" + sc.q,
        solution: "La situation forme un triangle rectangle dont l'angle connu vaut " +
          angle + "°.\nOn connaît " + (court === "tan" ? "l'adjacent" : "l'hypoténuse") +
          " et l'on cherche " + (court === "cos" ? "l'adjacent" : "l'opposé") +
          " : c'est le " + r.nom + ".\n" + sc.d + "\n" +
          "L'angle donné est arrondi au degré : le résultat l'est aussi.",
        interactif: {
          widget: "figure",
          figure: { largeur: L, hauteur: H, elements: el },
          description: "un triangle rectangle représentant la situation",
        },
      };
    },
  ];
}

/* Calcul d'un ANGLE avec le rapport donné. */
function angleAvec(court) {
  const r = PAR_NOM[court];
  return [
    function (d) {
      const [adj, opp, hyp] = triplet(d);
      const angle = Math.round(Math.atan2(opp, adj) * 180 / Math.PI);
      const rapport = court === "cos" ? adj + "/" + hyp
                    : court === "sin" ? opp + "/" + hyp : opp + "/" + adj;
      const etiq = court === "cos" ? { AB: adj + " cm", BC: hyp + " cm", AC: "" }
                 : court === "sin" ? { AC: opp + " cm", BC: hyp + " cm", AB: "" }
                 : { AC: opp + " cm", AB: adj + " cm", BC: "" };
      const donnees = court === "cos" ? "AB = " + adj + " cm et BC = " + hyp + " cm"
                    : court === "sin" ? "AC = " + opp + " cm et BC = " + hyp + " cm"
                    : "AC = " + opp + " cm et AB = " + adj + " cm";
      const el = figureTriangle({ adj, opp, hyp, etiq, marqueAngle: "B" });
      return {
        content: "Le triangle ABC est rectangle en A, avec " + donnees + ".\n" +
          "Calcule la mesure de l'angle en B avec le " + r.nom + ", arrondie au degré.",
        solution: "Par rapport à l'angle en B, on connaît " +
          (court === "cos" ? "l'adjacent et l'hypoténuse"
           : court === "sin" ? "l'opposé et l'hypoténuse" : "l'opposé et l'adjacent") +
          " : c'est bien le " + r.nom + ".\n" +
          court + "(B) = " + rapport + "\n" +
          "On emploie la touche " + court + "⁻¹ de la calculatrice (parfois notée « arc" +
          court + " ») :\nB = " + court + "⁻¹(" + rapport + ") ≈ " + angle + "°.\n" +
          "L'arrondi est nécessaire : la mesure exacte n'est pas un nombre entier de degrés.",
        interactif: {
          widget: "figure",
          figure: { largeur: L, hauteur: H, elements: el },
          description: "un triangle rectangle en A, deux longueurs données",
        },
      };
    },
    /* Le second angle aigu, par complémentarité (moyen et difficile). */
    function (d) {
      if (d === "F") return null;
      const [adj, opp, hyp] = triplet(d);
      const B = Math.round(Math.atan2(opp, adj) * 180 / Math.PI);
      const C = 90 - B;
      const rapport = court === "cos" ? adj + "/" + hyp
                    : court === "sin" ? opp + "/" + hyp : opp + "/" + adj;
      const el = figureTriangle({ adj, opp, hyp, marqueAngle: "B",
        etiq: { AB: adj + " cm", AC: opp + " cm", BC: hyp + " cm" } });
      return {
        content: "Le triangle ABC est rectangle en A, avec AB = " + adj + " cm, AC = " +
          opp + " cm et BC = " + hyp + " cm.\nCalcule l'angle en B avec le " + r.nom +
          ", puis déduis-en l'angle en C. Arrondis au degré.",
        solution: court + "(B) = " + rapport + ", donc B = " + court + "⁻¹(" + rapport +
          ") ≈ " + B + "°.\n" +
          "Les deux angles aigus d'un triangle rectangle sont COMPLÉMENTAIRES :\n" +
          "C = 90° − " + B + "° = " + C + "°.\n" +
          "Vérification : 90° + " + B + "° + " + C + "° = 180°.",
        interactif: {
          widget: "figure",
          figure: { largeur: L, hauteur: H, elements: el },
          description: "un triangle rectangle en A, les trois longueurs données",
        },
      };
    },
  ];
}

/* ═══════════════ L'ANGLE DE LA RAMPE ═══════════════ */
const M_RAMPE = [
  function (d) {
    /* Une rampe est peu pentue : la hauteur est le PETIT côté et l'avancée
       horizontale le grand. Avec l'ordre naturel du triplet, on obtenait des
       pentes de 240 %, ce qu'aucune rampe ne présente. */
    const [petit, grand, hyp] = triplet(d);
    const opp = petit, adj = grand;
    const angle = Math.round(Math.atan2(opp, adj) * 180 / Math.PI);
    const el = figureTriangle({ adj, opp, hyp, marqueAngle: "B",
      etiq: { AB: adj + " m", AC: opp + " m", BC: "" } });
    return {
      content: "Une rampe d'accès s'élève de " + opp + " m sur une longueur horizontale de " +
        adj + " m.\nQuel angle fait-elle avec le sol ? (arrondi au degré)",
      solution: "La rampe forme un triangle rectangle : la hauteur est le côté opposé " +
        "à l'angle cherché, la longueur horizontale son côté adjacent.\n" +
        "On connaît l'opposé et l'adjacent : c'est la TANGENTE.\n" +
        "tan(angle) = " + opp + "/" + adj + "\n" +
        "angle = tan⁻¹(" + opp + "/" + adj + ") ≈ " + angle + "°.",
      interactif: {
        widget: "figure",
        figure: { largeur: L, hauteur: H, elements: el },
        description: "une rampe vue de profil, triangle rectangle",
      },
    };
  },
  /* La réglementation : une rampe accessible ne doit pas dépasser 5 %. */
  function (d) {
    if (d === "F") return null;
    /* Une rampe est peu pentue : la hauteur est le PETIT côté et l'avancée
       horizontale le grand. Avec l'ordre naturel du triplet, on obtenait des
       pentes de 240 %, ce qu'aucune rampe ne présente. */
    const [petit, grand, hyp] = triplet(d);
    const opp = petit, adj = grand;
    const angle = Math.round(Math.atan2(opp, adj) * 180 / Math.PI);
    const pente = Math.round(opp / adj * 1000) / 10;
    const el = figureTriangle({ adj, opp, hyp, marqueAngle: "B",
      etiq: { AB: adj + " m", AC: opp + " m", BC: "" } });
    return {
      content: "Une rampe monte de " + opp + " m sur " + adj + " m d'avancée horizontale.\n" +
        "Calcule son pourcentage de pente, puis l'angle qu'elle fait avec le sol " +
        "(arrondi au degré).",
      solution: "Pourcentage de pente : hauteur ÷ longueur horizontale × 100\n" +
        opp + " ÷ " + adj + " × 100 = " + String(pente).replace(".", ",") + " %\n" +
        "Angle : tan(angle) = " + opp + "/" + adj + ", donc angle = tan⁻¹(" + opp + "/" +
        adj + ") ≈ " + angle + "°.\n" +
        "À retenir : le pourcentage de pente n'est PAS la mesure de l'angle.",
      interactif: {
        widget: "figure",
        figure: { largeur: L, hauteur: H, elements: el },
        description: "une rampe vue de profil, hauteur et avancée données",
      },
    };
  },
  /* La longueur de la rampe elle-même (difficile). */
  function (d) {
    if (d !== "D") return null;
    /* Une rampe est peu pentue : la hauteur est le PETIT côté et l'avancée
       horizontale le grand. Avec l'ordre naturel du triplet, on obtenait des
       pentes de 240 %, ce qu'aucune rampe ne présente. */
    const [petit, grand, hyp] = triplet(d);
    const opp = petit, adj = grand;
    const angle = Math.round(Math.atan2(opp, adj) * 180 / Math.PI);
    const el = figureTriangle({ adj, opp, hyp, marqueAngle: "B", mesureAngle: angle + "°",
      etiq: { AC: opp + " m", BC: "?", AB: "" } });
    return {
      content: "Une rampe doit franchir une hauteur de " + opp + " m en faisant un angle de " +
        angle + "° avec le sol.\nQuelle sera la longueur de la rampe elle-même ? " +
        "(arrondis au dixième)",
      solution: "La rampe est l'HYPOTÉNUSE du triangle rectangle, la hauteur son côté opposé " +
        "à l'angle.\nOn emploie donc le sinus : sin(" + angle + "°) = hauteur / rampe.\n" +
        "rampe = " + opp + " ÷ sin(" + angle + "°) ≈ " +
        fr(arr1(opp / Math.sin(angle * Math.PI / 180))) + " m.\n" +
        "L'angle étant arrondi au degré, la longueur obtenue l'est aussi.",
      interactif: {
        widget: "figure",
        figure: { largeur: L, hauteur: H, elements: el },
        description: "une rampe vue de profil, hauteur et angle donnés",
      },
    };
  },
];

/* ═══════════════ TABLE DES FAMILLES ═══════════════ */
const FAMILLES = {
  "Calculer un angle avec le cosinus":      angleAvec("cos"),
  "Calculer un côté avec le cosinus":       longueurAvec("cos"),
  "Calculer un angle avec le sinus":        angleAvec("sin"),
  "Calculer une longueur avec le sinus":    longueurAvec("sin"),
  "Calculer un angle avec la tangente":     angleAvec("tan"),
  "Calculer une longueur avec la tangente": longueurAvec("tan"),
  "L'angle de la rampe":                    M_RAMPE,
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
[["Calculer une longueur avec le cosinus", "Calculer un côté avec le cosinus"],
 ["Calculer un côté avec le sinus", "Calculer une longueur avec le sinus"],
 ["Calculer un côté avec la tangente", "Calculer une longueur avec la tangente"],
 ["La rampe", "L'angle de la rampe"],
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
const cleEx = e => String(e.content).replace(/\s+/g, " ").trim().toLowerCase() + "|" +
  JSON.stringify(e.interactif.figure.elements);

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
      sortie.push({ d, content: e.content, solution: e.solution, interactif: e.interactif });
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
    lignes.push({ famille: nom, total: ex.length, Facile: n.F, Moyen: n.M, Difficile: n.D,
                  figures: ex.filter(e => e.interactif).length });
    if (cherche) {
      for (const d of ["F", "M", "D"]) {
        const e = ex.find(x => x.d === d);
        if (!e) continue;
        console.log("── " + nom + " · " + LIBELLE[d] + " ──");
        console.log(e.content);
        console.log("   [figure : " + e.interactif.description + "]");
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
       FROM exercises WHERE chapitre ILIKE $1 ORDER BY id`, [FILTRE]);
  if (!brut.length) {
    console.log("Aucun chapitre ne correspond à « " + FILTRE + " ».");
    const { rows: dispo } = await pool.query(
      "SELECT DISTINCT chapitre FROM exercises WHERE chapitre IS NOT NULL ORDER BY 1");
    console.log("Chapitres existants :");
    dispo.forEach(r => console.log("   " + JSON.stringify(r.chapitre)));
    await pool.end(); return;
  }

  const maj = (t, ch, def) => { const c = new Map();
    t.forEach(l => { const v = l[ch]; if (v != null && String(v).trim() !== "") c.set(v, (c.get(v) || 0) + 1); });
    return c.size ? [...c.entries()].sort((a, b) => b[1] - a[1])[0][0] : def; };
  const CHAPITRE = maj(brut, "chapitre", "Trigonométrie");
  console.log(`Chapitre « ${CHAPITRE} » : ${brut.length} exercice(s) en base.\n`);

  const parFam = new Map();
  brut.forEach(r => { if (!r.famille) return; const k = cle(r.famille);
    if (!parFam.has(k)) parFam.set(k, { nom: r.famille, items: [] }); parFam.get(k).items.push(r); });

  const vus = new Set();
  const aInserer = [], rapport = [], inconnues = [];

  for (const [, g] of parFam) {
    const canon = canonique(g.nom);
    if (!canon) { inconnues.push(g.nom); continue; }
    const dej = { F: 0, M: 0, D: 0 };
    g.items.forEach(i => { const d = i.difficulty === "Facile" ? "F" : i.difficulty === "Moyen" ? "M"
      : i.difficulty === "Difficile" ? "D" : null; if (d) dej[d]++; });
    alea = mulberry32(GRAINE + canon.length * 7919);
    const neufs = genererFamille(canon, besoinsDepuis(dej), vus);
    const modele = { level: maj(g.items, "level", "college"), subject: maj(g.items, "subject", "Géométrie"),
                     classe: maj(g.items, "classe", "3ème"), type: maj(g.items, "type", "exercice") };
    let num = 0; g.items.forEach(i => { const m = String(i.title || "").match(/(\d+)\s*$/); if (m) num = Math.max(num, +m[1]); });
    neufs.forEach(e => { num++; aInserer.push({ title: `${g.nom} ${num}`, content: e.content,
      solution: e.solution, difficulty: LIBELLE[e.d], level: modele.level, subject: modele.subject,
      classe: modele.classe, chapitre: g.items[0].chapitre, type: modele.type, famille: g.nom,
      interactif: JSON.stringify(e.interactif) }); });
    rapport.push({ famille: g.nom, modele: canon, avant: g.items.length,
                   ajoutes: neufs.length, apres: g.items.length + neufs.length });
  }

  console.table(rapport);
  const dd = {}; aInserer.forEach(e => { dd[e.difficulty] = (dd[e.difficulty] || 0) + 1; });
  console.log(`Total à insérer : ${aInserer.length} — Facile ${dd.Facile||0} · Moyen ${dd.Moyen||0} · Difficile ${dd.Difficile||0}`);
  if (inconnues.length) console.log("\n⚠ Familles sans générateur :", inconnues.join(" | "));

  if (!EXECUTE) { console.log("\n(simulation — relancez avec --execute)"); await pool.end(); return; }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  fs.writeFileSync(`trigonometrie-avant-generation-${stamp}.json`, JSON.stringify(brut, null, 2), "utf8");
  console.log(`\nSauvegarde : trigonometrie-avant-generation-${stamp}.json`);

  const T = 100;
  for (let i = 0; i < aInserer.length; i += T) {
    const lot = aInserer.slice(i, i + T);
    const vals = [], par_ = [];
    lot.forEach((e, j) => { const b = j * 11;
      vals.push(`($${b+1},$${b+2},$${b+3},$${b+4},$${b+5},$${b+6},$${b+7},$${b+8},$${b+9},$${b+10},$${b+11})`);
      par_.push(e.title, e.content, e.level, e.subject, e.difficulty, e.solution, e.classe,
                e.chapitre, e.type, e.famille, e.interactif); });
    await pool.query(`INSERT INTO exercises
      (title, content, level, subject, difficulty, solution, classe, chapitre, type, famille, interactif)
      VALUES ${vals.join(",")}`, par_);
    console.log(`  ${Math.min(i + T, aInserer.length)} / ${aInserer.length}`);
  }

  const { rows: apres } = await pool.query(
    `SELECT COALESCE(famille,'(sans famille)') AS famille, count(*)::int AS n
       FROM exercises WHERE chapitre = $1 GROUP BY 1 ORDER BY n DESC, famille`, [CHAPITRE]);
  console.log("\nFamilles après :"); console.table(apres);
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
