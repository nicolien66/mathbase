/* POLYMATHES — generer-exercices-physique-chimie.js

   Insère une banque d'exercices d'EXEMPLE en physique-chimie : trois par
   chapitre (un facile, un moyen, un difficile), pour les 23 chapitres des
   quatre thèmes du cycle 4. Soit 69 exercices.

   L'intention n'est pas de remplir la base, mais de poser un exercice
   représentatif de chaque type de question posée sur le chapitre — de quoi
   faire vivre les filtres, les séances et la correction, et de quoi servir
   de modèle si vous en générez d'autres ensuite.

   ── Ce que le script écrit ────────────────────────────────────────────
   Chaque ligne insérée porte matiere = 'physique-chimie'. C'est ce qui
   cloisonne le contenu : sans cette colonne, l'API /exercises sert les
   mathématiques par défaut et les exercices resteraient invisibles.

   Les chapitres correspondent exactement à ceux de contenu-physique-chimie.js,
   donc aux cartes de cours.html et aux branches de l'arbre.

   ── Sûreté ───────────────────────────────────────────────────────────
   · simulation par défaut : rien n'est écrit sans --execute ;
   · anti-doublon : un exercice déjà présent (même chapitre, même titre)
     est ignoré, le script peut donc être relancé sans risque ;
   · --apercu n'ouvre aucune connexion : utile pour relire les énoncés.

   ── USAGE ─────────────────────────────────────────────────────────────
     node generer-exercices-physique-chimie.js --apercu
     node generer-exercices-physique-chimie.js --apercu "Loi d'Ohm"
     $env:DATABASE_URL = "postgresql://..."
     node generer-exercices-physique-chimie.js              # simulation
     node generer-exercices-physique-chimie.js --execute
   Options : --theme "Énergie"  ·  --chapitre "Vitesse"
*/

"use strict";

const ARGS    = process.argv.slice(2);
const EXECUTE = ARGS.includes("--execute");
const APERCU  = ARGS.includes("--apercu");
const val = n => { const i = ARGS.indexOf(n); return i >= 0 && ARGS[i + 1] && !ARGS[i + 1].startsWith("--") ? ARGS[i + 1] : null; };
/* Après --apercu, un mot libre filtre sur le chapitre : plus court à taper. */
const libre = (() => { const i = ARGS.indexOf("--apercu"); return i >= 0 && ARGS[i + 1] && !ARGS[i + 1].startsWith("--") ? ARGS[i + 1] : null; })();
const F_THEME    = val("--theme");
const F_CHAPITRE = val("--chapitre") || libre;

const MATIERE = "physique-chimie";
const NIVEAU  = "college";

const sansAccent = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const correspond = (a, b) => sansAccent(a).includes(sansAccent(b));

/* ════════════════════════════════════════════════════════════════════════
   LA BANQUE

   Un bloc par chapitre : le thème sert de `subject` (comme « Géométrie »
   côté mathématiques), la classe indique le niveau habituel, et `famille`
   regroupe les exercices d'un même type — c'est la clé utilisée par les
   filtres de l'interface d'administration.
   ════════════════════════════════════════════════════════════════════════ */
const BANQUE = [

/* ── THÈME 1 : MATIÈRE ────────────────────────────────────────────── */
{
  theme: "Matière", chapitre: "États et changements d'état", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Reconnaître un état",
      titre: "Identifier un état à partir de ses propriétés",
      enonce: "Un corps prend la forme du récipient qui le contient, mais son volume ne change pas. On ne parvient pas à le comprimer.\n\n1. Dans quel état se trouve-t-il ?\n2. Décris l'arrangement de ses particules.",
      solution: "1. Il est à l'état LIQUIDE : pas de forme propre, mais un volume propre, et incompressible.\n2. Ses particules sont serrées les unes contre les autres (d'où le volume propre et l'incompressibilité), mais désordonnées et libres de glisser les unes sur les autres (d'où l'absence de forme propre)." },
    { d: "Moyen", famille: "Courbe de changement d'état",
      titre: "Interpréter un palier de température",
      enonce: "On chauffe régulièrement un bécher contenant de la glace. La température monte de −15 °C à 0 °C, puis reste bloquée à 0 °C pendant 6 minutes, avant de remonter.\n\n1. Que se passe-t-il pendant ces 6 minutes ?\n2. Le bécher continue pourtant d'être chauffé : à quoi sert l'énergie reçue ?\n3. Que contient le bécher à la 3ᵉ minute du palier ?",
      solution: "1. La glace fond : c'est la FUSION de l'eau, qui se produit à 0 °C pour l'eau pure.\n2. L'énergie reçue ne sert pas à élever la température, mais à faire changer l'état des particules : elle défait l'arrangement ordonné du solide.\n3. Le bécher contient un MÉLANGE de glace et d'eau liquide : tant que les deux coexistent, la température reste bloquée à 0 °C." },
    { d: "Difficile", famille: "Conservation de la masse",
      titre: "L'eau qui gèle : masse et volume",
      enonce: "On place 250 g d'eau liquide, occupant 250 mL, dans un congélateur. Après congélation complète, on mesure un volume de 273 mL.\n\n1. Quelle est la masse de la glace obtenue ? Justifie.\n2. Calcule la masse volumique de la glace, en g/cm³.\n3. Explique pourquoi un glaçon flotte sur l'eau.",
      solution: "1. La masse vaut toujours 250 g : un changement d'état conserve la masse, car ce sont les mêmes molécules d'eau.\n2. ρ = m / V = 250 / 273 ≈ 0,92 g/cm³.\n3. La masse volumique de la glace (0,92 g/cm³) est inférieure à celle de l'eau liquide (1,0 g/cm³) : le glaçon flotte. L'eau est un cas rare, car la plupart des corps se contractent en se solidifiant." },
  ]
},
{
  theme: "Matière", chapitre: "Masse, volume et masse volumique", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Mesurer un volume",
      titre: "Volume d'un caillou par déplacement d'eau",
      enonce: "Une éprouvette graduée contient 45 mL d'eau. On y plonge entièrement un caillou : le niveau monte à 63 mL.\n\n1. Quel est le volume du caillou ?\n2. Exprime ce volume en cm³.",
      solution: "1. V = V₂ − V₁ = 63 − 45 = 18 mL.\n2. 1 mL = 1 cm³, donc le caillou occupe 18 cm³." },
    { d: "Moyen", famille: "Calculer une masse volumique",
      titre: "Identifier un métal",
      enonce: "Un bloc métallique a une masse de 216 g et un volume de 80 cm³.\n\n1. Calcule sa masse volumique.\n2. À l'aide des valeurs suivantes, identifie le métal : aluminium 2,7 g/cm³ · fer 7,8 g/cm³ · cuivre 8,9 g/cm³.",
      solution: "1. ρ = m / V = 216 / 80 = 2,7 g/cm³.\n2. Cette valeur est celle de l'ALUMINIUM. La masse volumique identifie un matériau : elle ne dépend ni de la taille ni de la forme de l'échantillon." },
    { d: "Difficile", famille: "Flotter ou couler",
      titre: "Une bille de fer dans l'huile",
      enonce: "On dispose d'une bille de fer de 20 cm³. Masse volumique du fer : 7,8 g/cm³. Masse volumique de l'huile : 0,92 g/cm³.\n\n1. Calcule la masse de la bille.\n2. La bille flotte-t-elle dans l'huile ? Justifie.\n3. Quelle serait la masse d'une bille de bois (0,6 g/cm³) de même volume ?",
      solution: "1. m = ρ × V = 7,8 × 20 = 156 g.\n2. ρ(fer) = 7,8 g/cm³ est très supérieure à ρ(huile) = 0,92 g/cm³ : la bille COULE. La comparaison porte sur les masses volumiques, jamais sur les masses seules.\n3. m = 0,6 × 20 = 12 g. À volume égal, le bois est treize fois plus léger que le fer." },
  ]
},
{
  theme: "Matière", chapitre: "Mélanges et solutions", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Classer un mélange",
      titre: "Homogène ou hétérogène ?",
      enonce: "Pour chacun des mélanges suivants, indique s'il est homogène ou hétérogène, et propose une technique de séparation adaptée :\n\na) eau + sable\nb) eau + sel\nc) eau + huile",
      solution: "a) Hétérogène (on distingue les deux constituants) → filtration, ou décantation puis filtration.\nb) Homogène (un seul liquide visible) → distillation, car le sel est dissous et traverserait un filtre.\nc) Hétérogène (deux phases superposées) → décantation, avec une ampoule à décanter." },
    { d: "Moyen", famille: "Concentration massique",
      titre: "Calculer une concentration",
      enonce: "On dissout 24 g de sel dans de l'eau, de façon à obtenir 400 mL de solution.\n\n1. Convertis le volume en litres.\n2. Calcule la concentration massique de la solution.\n3. Quelle masse de sel contiennent 100 mL de cette solution ?",
      solution: "1. 400 mL = 0,4 L.\n2. C = m / V = 24 / 0,4 = 60 g/L.\n3. m = C × V = 60 × 0,1 = 6 g. Chaque portion de solution a la même concentration : c'est ce que signifie « homogène »." },
    { d: "Difficile", famille: "Dissolution et dilution",
      titre: "Dissoudre, puis diluer",
      enonce: "Un bécher vide pèse 120 g. On y verse 200 g d'eau, puis on dissout entièrement 15 g de sucre.\n\n1. Quelle masse affiche la balance à la fin ? Justifie.\n2. Le volume final de la solution est de 210 mL. Calcule la concentration massique en sucre.\n3. On ajoute ensuite de l'eau jusqu'à obtenir 700 mL. Quelle est la nouvelle concentration ?",
      solution: "1. 120 + 200 + 15 = 335 g. La dissolution conserve la masse : le sucre n'a pas disparu, il est dispersé en particules invisibles.\n2. C = 15 / 0,210 ≈ 71 g/L.\n3. La masse de sucre n'a pas changé : C = 15 / 0,700 ≈ 21 g/L. Diluer, c'est répartir la même masse de soluté dans un volume plus grand." },
  ]
},
{
  theme: "Matière", chapitre: "Transformations chimiques", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Physique ou chimique",
      titre: "Reconnaître une transformation chimique",
      enonce: "Indique, pour chaque situation, s'il s'agit d'une transformation physique ou chimique, et justifie en une phrase :\n\na) un glaçon fond dans un verre\nb) du fer rouille à l'air humide\nc) de l'eau bout dans une casserole\nd) une bougie brûle",
      solution: "a) Physique : les molécules d'eau restent des molécules d'eau, seul leur arrangement change.\nb) Chimique : une nouvelle espèce apparaît, la rouille, avec une couleur différente.\nc) Physique : la vapeur est toujours de l'eau, H₂O.\nd) Chimique : la cire disparaît et se forment du dioxyde de carbone et de l'eau." },
    { d: "Moyen", famille: "Ajuster une équation",
      titre: "Ajuster une équation de réaction",
      enonce: "On écrit la combustion de l'éthane : C₂H₆ + O₂ → CO₂ + H₂O\n\n1. Compte les atomes de chaque élément de part et d'autre de la flèche.\n2. L'équation est-elle ajustée ?\n3. Vérifie que l'équation 2 C₂H₆ + 7 O₂ → 4 CO₂ + 6 H₂O est correctement ajustée.",
      solution: "1. À gauche : 2 C, 6 H, 2 O. À droite : 1 C, 2 H, 3 O.\n2. Non : aucun élément ne tombe juste, il manque des coefficients.\n3. À gauche : C = 2×2 = 4 ; H = 2×6 = 12 ; O = 7×2 = 14. À droite : C = 4 ; H = 6×2 = 12 ; O = 4×2 + 6×1 = 14. Chaque élément est en nombre identique : l'équation est ajustée. On n'a ajouté que des coefficients, sans jamais modifier une formule." },
    { d: "Difficile", famille: "Conservation de la masse",
      titre: "Une masse qui semble diminuer",
      enonce: "On verse 50,0 g d'acide chlorhydrique sur 5,0 g de carbonate de calcium, dans un bécher ouvert posé sur une balance. Une effervescence se produit. À la fin, la balance affiche 52,8 g.\n\n1. Quelle masse totale attendait-on ?\n2. Comment expliquer l'écart ?\n3. Quelle masse de gaz s'est échappée ? Que faudrait-il faire pour vérifier la conservation ?",
      solution: "1. On attendait 50,0 + 5,0 = 55,0 g.\n2. La réaction dégage un gaz, le dioxyde de carbone, qui quitte le bécher ouvert : la balance ne le pèse plus. Aucune matière n'a été détruite.\n3. Masse du gaz : 55,0 − 52,8 = 2,2 g. En refermant le bécher hermétiquement, la balance afficherait bien 55,0 g avant comme après : en système fermé, la masse se conserve." },
  ]
},
{
  theme: "Matière", chapitre: "Atomes, molécules et ions", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Lire une formule",
      titre: "Compter les atomes",
      enonce: "Donne le nombre total d'atomes de chaque élément dans :\n\na) une molécule de H₂SO₄\nb) 3 molécules de CO₂\nc) 2 molécules de C₆H₁₂O₆",
      solution: "a) 2 atomes H, 1 atome S, 4 atomes O — soit 7 atomes en tout.\nb) 3 atomes C et 6 atomes O.\nc) 12 atomes C, 24 atomes H, 12 atomes O.\nRappel : l'indice compte les atomes dans la molécule, le coefficient placé devant multiplie toute la molécule." },
    { d: "Moyen", famille: "Atomes et ions",
      titre: "Neutre, cation ou anion ?",
      enonce: "Complète le raisonnement pour chaque cas :\n\na) Une entité possède 13 protons et 13 électrons.\nb) Une entité possède 13 protons et 10 électrons.\nc) Une entité possède 8 protons et 10 électrons.",
      solution: "a) Autant de charges positives que négatives : l'entité est électriquement NEUTRE, c'est un atome (l'aluminium).\nb) Il manque 3 électrons : il reste 3 charges positives en excès. C'est un CATION, noté Al³⁺.\nc) Il y a 2 électrons de trop : c'est un ANION, noté O²⁻.\nDans tous les cas, le noyau ne change pas : seul le nombre d'électrons varie." },
    { d: "Difficile", famille: "Solutions ioniques",
      titre: "Neutralité d'une solution ionique",
      enonce: "Une solution contient des ions cuivre Cu²⁺ et des ions chlorure Cl⁻.\n\n1. Pourquoi une solution ionique est-elle toujours électriquement neutre ?\n2. Pour 100 ions Cu²⁺, combien d'ions Cl⁻ la solution contient-elle ?\n3. Quel test permet de mettre en évidence chacun de ces deux ions ?",
      solution: "1. Les ions proviennent d'un solide neutre qui s'est dissous : les charges positives et négatives se compensent exactement.\n2. Chaque ion Cu²⁺ apporte 2 charges positives, soit 200 charges. Il faut donc 200 ions Cl⁻, qui portent chacun une charge négative.\n3. Cu²⁺ : ajout de soude, il se forme un précipité BLEU. Cl⁻ : ajout de nitrate d'argent, il se forme un précipité BLANC qui noircit à la lumière." },
  ]
},
{
  theme: "Matière", chapitre: "Combustions", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Conditions et tests",
      titre: "Le triangle du feu",
      enonce: "1. Cite les trois éléments nécessaires à une combustion.\n2. Pour chacune de ces actions, indique quel élément on supprime :\n   a) poser un couvercle sur une casserole en feu\n   b) fermer le robinet de gaz\n   c) arroser un feu de bois",
      solution: "1. Le combustible (ce qui brûle), le comburant (le dioxygène de l'air) et l'énergie d'activation (étincelle, flamme, forte chaleur).\n2. a) le comburant : on étouffe le feu.  b) le combustible : on coupe l'alimentation.  c) l'énergie : on refroidit sous la température d'inflammation.\nSupprimer un seul des trois suffit à éteindre le feu." },
    { d: "Moyen", famille: "Équations de combustion",
      titre: "Combustion du carbone et test du gaz",
      enonce: "On brûle un morceau de fusain dans un flacon de dioxygène. Il rougit vivement. En fin d'expérience, on verse de l'eau de chaux dans le flacon et on agite : elle se trouble.\n\n1. Quel gaz cette observation met-elle en évidence ?\n2. Écris le bilan de la réaction en toutes lettres, puis l'équation avec les formules.\n3. Cette équation est-elle ajustée ? Vérifie-le.",
      solution: "1. Le trouble de l'eau de chaux est le test caractéristique du DIOXYDE DE CARBONE.\n2. carbone + dioxygène → dioxyde de carbone ;  C + O₂ → CO₂.\n3. À gauche : 1 C et 2 O. À droite : 1 C et 2 O. L'équation est déjà ajustée telle quelle." },
    { d: "Difficile", famille: "Bilan de masse",
      titre: "Combustion du méthane et masse d'eau formée",
      enonce: "La combustion complète du méthane s'écrit : CH₄ + 2 O₂ → CO₂ + 2 H₂O\nOn fait brûler 16 g de méthane, qui consomment 64 g de dioxygène. On recueille 44 g de dioxyde de carbone.\n\n1. Quelle masse totale de produits doit-on obtenir ?\n2. En déduis la masse d'eau formée.\n3. Si l'apport d'air est insuffisant, quel gaz dangereux peut se former ? Comment s'en protéger ?",
      solution: "1. La masse se conserve : 16 + 64 = 80 g de produits.\n2. m(eau) = 80 − 44 = 36 g.\n3. Une combustion incomplète produit du MONOXYDE DE CARBONE (CO), incolore, inodore et mortel, ainsi que des suies. Protection : aérer les pièces, faire entretenir chaudières et chauffe-eau, installer un détecteur de CO." },
  ]
},
{
  theme: "Matière", chapitre: "Acides, bases et pH", classe: "3ème",
  exercices: [
    { d: "Facile", famille: "Lire un pH",
      titre: "Classer des solutions",
      enonce: "On mesure le pH de quatre solutions :\njus de citron 2,4 · eau distillée 7,0 · eau savonneuse 9,5 · déboucheur 13,0\n\n1. Classe-les en acides, neutres et basiques.\n2. Laquelle est la plus acide ? La plus corrosive ?",
      solution: "1. Acides : jus de citron (2,4). Neutre : eau distillée (7,0). Basiques : eau savonneuse (9,5) et déboucheur (13,0).\n2. La plus acide est le jus de citron, car son pH est le plus bas. La plus corrosive est le déboucheur : les solutions dangereuses se trouvent aux DEUX extrémités de l'échelle, pas seulement du côté acide." },
    { d: "Moyen", famille: "Dilution et pH",
      titre: "Effet d'une dilution",
      enonce: "Une solution d'acide chlorhydrique a un pH de 2. On y ajoute une grande quantité d'eau.\n\n1. Le pH augmente-t-il ou diminue-t-il ? Vers quelle valeur tend-il ?\n2. Explique le résultat en raisonnant sur les ions H⁺.\n3. Que se passerait-il en diluant une solution de pH 12 ?",
      solution: "1. Le pH AUGMENTE et se rapproche de 7 sans jamais l'atteindre : la solution devient moins acide.\n2. Le nombre d'ions H⁺ n'a pas changé, mais ils sont maintenant répartis dans un volume d'eau bien plus grand : leur concentration diminue.\n3. Le pH DIMINUERAIT, se rapprochant lui aussi de 7. Diluer rapproche toujours le pH de la neutralité." },
    { d: "Difficile", famille: "Action d'un acide",
      titre: "Un acide attaque le fer",
      enonce: "On introduit de la paille de fer dans un tube contenant de l'acide chlorhydrique. Une effervescence apparaît. On recueille le gaz et on en approche une flamme : une petite détonation se produit.\n\n1. Identifie le gaz formé et nomme le test réalisé.\n2. Que devient le fer au cours de la réaction ?\n3. Cite deux règles de sécurité à respecter lors de cette expérience.",
      solution: "1. Le gaz est le DIHYDROGÈNE (H₂). Le test est celui de la détonation à l'approche d'une flamme, souvent appelé « aboiement ».\n2. Le fer se dissout : il passe en solution sous forme d'ions fer II (Fe²⁺), que l'on peut mettre en évidence par un précipité vert à la soude.\n3. Port de lunettes, de gants et d'une blouse ; ne jamais verser l'eau dans l'acide mais toujours l'acide dans l'eau ; travailler sous hotte ou en pièce aérée, loin de toute flamme puisqu'il se forme du dihydrogène." },
  ]
},

/* ── THÈME 2 : MOUVEMENTS ET INTERACTIONS ─────────────────────────── */
{
  theme: "Mouvements et interactions", chapitre: "Décrire un mouvement", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Choisir un référentiel",
      titre: "Immobile ou en mouvement ?",
      enonce: "Un passager est assis dans un train qui roule à vitesse constante.\n\n1. Est-il en mouvement par rapport au wagon ? Par rapport au quai ?\n2. Que faut-il toujours préciser pour décrire un mouvement ?",
      solution: "1. Par rapport au wagon, il est IMMOBILE : sa position n'y change pas. Par rapport au quai, il est EN MOUVEMENT.\n2. Il faut toujours préciser le RÉFÉRENTIEL, c'est-à-dire l'objet par rapport auquel on décrit le mouvement. Sans lui, la question « est-il en mouvement ? » n'a pas de réponse." },
    { d: "Moyen", famille: "Lire une chronophotographie",
      titre: "Nature du mouvement",
      enonce: "Une chronophotographie enregistre les positions d'un mobile toutes les 0,1 s, en ligne droite. Les distances successives entre deux positions valent : 2 cm ; 4 cm ; 6 cm ; 8 cm.\n\n1. Que peut-on dire de la vitesse du mobile ?\n2. Nomme précisément son mouvement.\n3. Quelles distances observerait-on pour un mouvement rectiligne uniforme ?",
      solution: "1. Les distances parcourues pendant des durées égales augmentent : la vitesse AUGMENTE, le mouvement est accéléré.\n2. Il est RECTILIGNE ACCÉLÉRÉ : rectiligne pour la trajectoire, accéléré pour l'évolution de la vitesse.\n3. Des distances toutes égales entre elles, par exemple 5 cm ; 5 cm ; 5 cm ; 5 cm." },
    { d: "Difficile", famille: "Relativité du mouvement",
      titre: "La valve d'une roue de vélo",
      enonce: "Un cycliste roule en ligne droite. On s'intéresse à la valve de sa roue avant.\n\n1. Quelle est la trajectoire de la valve dans le référentiel du cadre du vélo ?\n2. Et dans le référentiel du trottoir ?\n3. Que peut-on en conclure sur la notion de trajectoire ?",
      solution: "1. Dans le référentiel du cadre, la valve décrit un CERCLE autour de l'axe de la roue.\n2. Dans le référentiel du trottoir, elle décrit une courbe compliquée qui avance en faisant des boucles aplaties : une trajectoire CURVILIGNE.\n3. La trajectoire n'est pas une propriété de l'objet : elle dépend du référentiel choisi. Deux observateurs peuvent décrire correctement des trajectoires différentes pour un même point." },
  ]
},
{
  theme: "Mouvements et interactions", chapitre: "Vitesse", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Calculer une vitesse",
      titre: "Vitesse d'un coureur",
      enonce: "Un coureur parcourt 1 500 m en 300 s.\n\n1. Calcule sa vitesse en m/s.\n2. Convertis cette vitesse en km/h.",
      solution: "1. v = d / t = 1500 / 300 = 5 m/s.\n2. On multiplie par 3,6 : v = 5 × 3,6 = 18 km/h." },
    { d: "Moyen", famille: "Conversions",
      titre: "Comparer deux vitesses",
      enonce: "Un cycliste roule à 27 km/h. Un rameur avance à 6 m/s.\n\n1. Convertis les deux vitesses dans la même unité.\n2. Lequel va le plus vite ?\n3. Quelle distance le plus rapide parcourt-il en 2 minutes ?",
      solution: "1. Le cycliste : 27 ÷ 3,6 = 7,5 m/s. Le rameur : 6 m/s. (Ou bien, en km/h : 6 × 3,6 = 21,6 km/h.)\n2. Le CYCLISTE va plus vite : 7,5 m/s contre 6 m/s.\n3. 2 min = 120 s, donc d = v × t = 7,5 × 120 = 900 m." },
    { d: "Difficile", famille: "Vitesse moyenne",
      titre: "Un trajet avec une pause",
      enonce: "Une famille parcourt 180 km en 2 h, s'arrête 30 min, puis parcourt encore 120 km en 1 h 30.\n\n1. Quelle est la distance totale ? La durée totale ?\n2. Calcule la vitesse moyenne sur l'ensemble du trajet.\n3. Cette vitesse a-t-elle été atteinte à un moment précis du voyage ? Explique.",
      solution: "1. Distance : 180 + 120 = 300 km. Durée : 2 h + 0,5 h + 1,5 h = 4 h.\n2. v = 300 / 4 = 75 km/h.\n3. Pas nécessairement. La vitesse moyenne est un résumé du trajet entier : pendant la pause elle était nulle, et sur autoroute bien supérieure à 75 km/h. Elle ne dit rien de la vitesse à un instant donné, qui est la vitesse instantanée." },
  ]
},
{
  theme: "Mouvements et interactions", chapitre: "Forces et interactions", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Identifier des interactions",
      titre: "Contact ou distance ?",
      enonce: "Pour chaque situation, nomme les deux objets en interaction et précise si l'interaction se fait par contact ou à distance :\n\na) un aimant attire un trombone\nb) une main pousse une porte\nc) la Terre fait tomber une pomme",
      solution: "a) Aimant et trombone, interaction À DISTANCE.\nb) Main et porte, interaction PAR CONTACT.\nc) Terre et pomme, interaction À DISTANCE (la gravitation).\nDans les trois cas, l'interaction est réciproque : le trombone attire aussi l'aimant, et la pomme attire aussi la Terre." },
    { d: "Moyen", famille: "Représenter une force",
      titre: "Représenter une force à l'échelle",
      enonce: "Une caisse posée au sol est tirée horizontalement vers la droite par une corde. Le dynamomètre indique 30 N. On adopte l'échelle : 1 cm pour 10 N.\n\n1. Donne les quatre caractéristiques de cette force.\n2. Quelle longueur doit avoir la flèche qui la représente ?",
      solution: "1. Point d'application : le point où la corde est attachée à la caisse. Direction : horizontale. Sens : vers la droite. Valeur : 30 N.\n2. 30 N ÷ 10 N/cm = 3 cm. La flèche mesurera 3 cm, tracée à partir du point d'attache et dirigée vers la droite." },
    { d: "Difficile", famille: "Forces compensées",
      titre: "Le parachutiste",
      enonce: "Un parachutiste, parachute ouvert, descend en ligne droite à vitesse constante. Son poids vaut 800 N.\n\n1. Que peut-on dire des forces qui s'exercent sur lui ?\n2. Quelle est la valeur de la force de frottement de l'air ? Donne ses caractéristiques.\n3. Juste après l'ouverture du parachute, sa vitesse diminuait. Que pouvait-on dire des forces à cet instant ?",
      solution: "1. Sa vitesse ne change pas et sa trajectoire est rectiligne : les forces se COMPENSENT.\n2. La force de frottement de l'air vaut 800 N, comme le poids. Direction : verticale. Sens : vers le haut, donc opposé au poids. Point d'application : le parachutiste (son centre de gravité).\n3. La vitesse diminuait, donc les forces ne se compensaient PAS : la force de frottement, brusquement augmentée par l'ouverture de la voile, dépassait alors le poids." },
  ]
},
{
  theme: "Mouvements et interactions", chapitre: "Poids et masse", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Calculer un poids",
      titre: "Du kilogramme au newton",
      enonce: "Un sac a une masse de 8 kg. On prendra g = 9,8 N/kg sur Terre.\n\n1. Calcule son poids.\n2. Quelle est l'unité du poids ? Avec quel appareil le mesure-t-on ?",
      solution: "1. P = m × g = 8 × 9,8 = 78,4 N.\n2. Le poids est une force : il s'exprime en NEWTONS (N) et se mesure avec un dynamomètre. La masse, elle, s'exprime en kilogrammes et se mesure avec une balance." },
    { d: "Moyen", famille: "Poids et lieu",
      titre: "Sur la Lune et sur Mars",
      enonce: "Un robot d'exploration a une masse de 150 kg.\nIntensités de pesanteur : Terre 9,8 N/kg · Lune 1,6 N/kg · Mars 3,7 N/kg.\n\n1. Calcule son poids sur chacun de ces trois astres.\n2. Sa masse change-t-elle d'un astre à l'autre ?",
      solution: "1. Terre : P = 150 × 9,8 = 1 470 N. Lune : P = 150 × 1,6 = 240 N. Mars : P = 150 × 3,7 = 555 N.\n2. Non : la masse vaut 150 kg partout, car c'est la même quantité de matière. Seul le poids change, parce que g dépend de l'astre." },
    { d: "Difficile", famille: "Retrouver une masse",
      titre: "Lire un dynamomètre",
      enonce: "Sur la Lune, un astronaute suspend un objet à un dynamomètre : il lit 12 N. On donne g(Lune) = 1,6 N/kg et g(Terre) = 9,8 N/kg.\n\n1. Calcule la masse de l'objet.\n2. Quel poids aurait-il sur Terre ?\n3. Une balance à plateaux, transportée sur la Lune, donnerait-elle la bonne masse ? Explique.",
      solution: "1. m = P / g = 12 / 1,6 = 7,5 kg.\n2. P = 7,5 × 9,8 = 73,5 N, soit environ six fois plus.\n3. Oui. Une balance à plateaux compare l'objet à des masses marquées : les deux sont affectées de la même façon par g, l'équilibre est donc inchangé. Un pèse-personne à ressort, lui, mesure en réalité un poids et afficherait une valeur six fois trop faible." },
  ]
},
{
  theme: "Mouvements et interactions", chapitre: "Gravitation", classe: "3ème",
  exercices: [
    { d: "Facile", famille: "L'attraction universelle",
      titre: "De quoi dépend l'attraction ?",
      enonce: "1. Deux corps qui possèdent une masse s'attirent-ils toujours, ou peuvent-ils se repousser ?\n2. Cite les deux facteurs dont dépend la valeur de cette force.\n3. Pourquoi ne sent-on pas l'attraction exercée par une personne assise à côté de nous ?",
      solution: "1. L'attraction gravitationnelle est TOUJOURS attractive : il n'existe pas de gravitation répulsive.\n2. Elle augmente avec les masses des deux corps et diminue quand la distance qui les sépare augmente.\n3. Parce que les masses en jeu sont minuscules à l'échelle astronomique : la force existe bel et bien, mais elle est trop faible pour être perçue." },
    { d: "Moyen", famille: "Comparer des attractions",
      titre: "Comparer deux situations",
      enonce: "Compare, en justifiant, la force d'attraction gravitationnelle dans chacun de ces couples de situations :\n\na) la Terre et un satellite à 400 km / le même satellite à 36 000 km\nb) le Soleil et la Terre / le Soleil et une petite comète, à la même distance",
      solution: "a) La force est plus GRANDE à 400 km. La distance est bien plus petite, or la force diminue lorsque la distance augmente.\nb) La force est plus grande entre le Soleil et la TERRE : à distance égale, plus les masses sont importantes, plus la force est grande, et la Terre est infiniment plus massive qu'une comète." },
    { d: "Difficile", famille: "Orbites et satellites",
      titre: "Pourquoi un satellite ne tombe-t-il pas ?",
      enonce: "La Station spatiale internationale tourne autour de la Terre à environ 400 km d'altitude, à 28 000 km/h.\n\n1. Une force s'exerce-t-elle sur elle ? Laquelle, et dans quelle direction ?\n2. Pourquoi ne s'écrase-t-elle pas sur la Terre ?\n3. Les astronautes semblent flotter : cela signifie-t-il qu'il n'y a plus de gravité à cette altitude ?",
      solution: "1. Oui : la Terre l'attire par gravitation. Cette force est dirigée vers le CENTRE de la Terre.\n2. Parce qu'elle avance très vite perpendiculairement à cette force : elle tombe en permanence, mais sa vitesse la porte assez loin en avant pour qu'elle « manque » la Terre à chaque instant. Le résultat est une orbite fermée.\n3. Non. À 400 km, l'attraction terrestre reste presque aussi forte qu'au sol. Les astronautes flottent parce qu'ils tombent EN MÊME TEMPS que la station, et non parce que la gravité aurait disparu." },
  ]
},

/* ── THÈME 3 : ÉNERGIE ────────────────────────────────────────────── */
{
  theme: "Énergie", chapitre: "Formes et sources d'énergie", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Reconnaître une forme d'énergie",
      titre: "Quelle forme d'énergie ?",
      enonce: "Indique la forme d'énergie principale mise en jeu :\n\na) une voiture lancée à 90 km/h\nb) un morceau de bois avant qu'on le brûle\nc) un radiateur allumé\nd) une pierre au bord d'une falaise",
      solution: "a) Énergie CINÉTIQUE (liée au mouvement).\nb) Énergie CHIMIQUE (stockée dans la matière).\nc) Énergie THERMIQUE (liée à l'agitation des particules).\nd) Énergie DE POSITION (liée à la hauteur)." },
    { d: "Moyen", famille: "Sources d'énergie",
      titre: "Renouvelable ou non ?",
      enonce: "Classe les sources suivantes en renouvelables et non renouvelables, puis réponds à la question 3 :\ncharbon · vent · uranium · soleil · gaz naturel · eau des barrages\n\n3. Une source renouvelable est-elle forcément disponible en permanence ?",
      solution: "Renouvelables : vent, soleil, eau des barrages. Non renouvelables : charbon, uranium, gaz naturel.\n3. Non. Le vent tombe, le soleil se couche : une source renouvelable se reconstitue à l'échelle humaine, mais elle n'est pas nécessairement disponible à tout instant. C'est pourquoi le stockage de l'énergie est un enjeu majeur." },
    { d: "Difficile", famille: "Énergie cinétique",
      titre: "Vitesse et énergie cinétique",
      enonce: "L'énergie cinétique d'un véhicule dépend de sa masse et du CARRÉ de sa vitesse.\n\n1. Une voiture passe de 50 km/h à 100 km/h. Par combien son énergie cinétique est-elle multipliée ?\n2. Deux véhicules roulent à la même vitesse, l'un de 1 000 kg, l'autre de 2 000 kg. Compare leurs énergies cinétiques.\n3. Quelle conséquence pour la sécurité routière ?",
      solution: "1. La vitesse est multipliée par 2, donc l'énergie cinétique par 2² = 4.\n2. À vitesse égale, l'énergie cinétique est proportionnelle à la masse : le véhicule de 2 000 kg en possède DEUX fois plus.\n3. Toute cette énergie doit être dissipée par les freins pour s'arrêter, ou lors d'un choc. C'est pourquoi la distance de freinage augmente bien plus vite que la vitesse, et pourquoi un choc à 100 km/h est quatre fois plus violent qu'à 50 km/h." },
  ]
},
{
  theme: "Énergie", chapitre: "Conversions et conservation", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Chaîne énergétique",
      titre: "Construire une chaîne énergétique",
      enonce: "Une lampe de poche fonctionne avec une pile.\n\n1. Identifie le réservoir d'énergie et le convertisseur.\n2. Écris la chaîne énergétique en indiquant les formes d'énergie sur les flèches.",
      solution: "1. Le réservoir est la PILE, le convertisseur est la LAMPE.\n2. PILE --énergie chimique--> LAMPE --énergie lumineuse (et thermique)--> pièce éclairée.\nDans les cases, on écrit les objets ; sur les flèches, les formes d'énergie." },
    { d: "Moyen", famille: "Rendement",
      titre: "Calculer un rendement",
      enonce: "Un moteur électrique reçoit 500 J d'énergie électrique et fournit 450 J d'énergie mécanique.\n\n1. Quelle énergie a été perdue ? Sous quelle forme ?\n2. Calcule le rendement du moteur, en pourcentage.\n3. Le rendement pourrait-il atteindre 100 % ?",
      solution: "1. 500 − 450 = 50 J perdus, essentiellement sous forme de chaleur (frottements et échauffement des fils).\n2. η = 450 / 500 = 0,9, soit 90 %.\n3. Non : il y a toujours des pertes thermiques. Un rendement est toujours strictement inférieur à 100 %. Aucune énergie n'est détruite pour autant : elle est simplement dispersée." },
    { d: "Difficile", famille: "Comparer des convertisseurs",
      titre: "Ampoule à filament ou LED ?",
      enonce: "Une ampoule à filament de 60 W ne convertit que 5 % de l'énergie reçue en lumière. Une LED de 8 W en convertit 40 %.\n\n1. Calcule la puissance lumineuse fournie par chaque ampoule.\n2. Laquelle éclaire le plus ?\n3. Quelle puissance chaque ampoule dissipe-t-elle en chaleur ? Commente.",
      solution: "1. Filament : 60 × 0,05 = 3 W de lumière. LED : 8 × 0,40 = 3,2 W de lumière.\n2. La LED éclaire un peu PLUS, tout en consommant 7,5 fois moins.\n3. Filament : 60 − 3 = 57 W en chaleur. LED : 8 − 3,2 = 4,8 W. L'ampoule à filament est en réalité un petit radiateur qui éclaire un peu — d'où le fait qu'elle brûle les doigts." },
  ]
},
{
  theme: "Énergie", chapitre: "Circuits électriques", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Le circuit fermé",
      titre: "Pourquoi la lampe ne s'allume-t-elle pas ?",
      enonce: "Un élève réalise un circuit avec une pile, une lampe et un interrupteur. La lampe ne s'allume pas.\n\n1. Cite trois causes possibles.\n2. Quelle condition doit impérativement être remplie pour qu'un courant circule ?",
      solution: "1. Par exemple : l'interrupteur est ouvert ; un fil est mal connecté ; la lampe est grillée (son filament est coupé) ; la pile est usée.\n2. Le circuit doit être FERMÉ : il faut une boucle continue reliant les deux bornes du générateur, sans aucune coupure." },
    { d: "Moyen", famille: "Série et dérivation",
      titre: "Deux montages, deux comportements",
      enonce: "Deux lampes identiques sont branchées à une même pile, une fois en série, une fois en dérivation.\n\n1. Dans quel montage brillent-elles le plus ? Pourquoi ?\n2. On dévisse une lampe. Que se passe-t-il dans chaque montage ?\n3. Quel montage est utilisé dans une habitation ? Justifie.",
      solution: "1. En DÉRIVATION : chaque lampe reçoit la tension entière de la pile, alors qu'en série cette tension se partage entre les deux.\n2. En série, le circuit est coupé : les deux lampes s'éteignent. En dérivation, l'autre branche reste fermée : la seconde lampe continue de briller.\n3. La DÉRIVATION : chaque appareil reçoit 230 V et fonctionne indépendamment des autres — éteindre une lampe ne plonge pas la maison dans le noir." },
    { d: "Difficile", famille: "Court-circuit",
      titre: "Analyser un court-circuit",
      enonce: "Dans un circuit série comportant une pile et une lampe, un élève relie par mégarde les deux bornes de la lampe avec un fil de connexion.\n\n1. La lampe brille-t-elle encore ? Explique.\n2. Que devient l'intensité du courant dans le circuit ?\n3. Quels sont les risques, et quel dispositif protège d'un tel incident dans une installation domestique ?",
      solution: "1. Non : le courant emprunte le fil, qui n'oppose presque aucune résistance, plutôt que de traverser la lampe. Elle s'éteint.\n2. La résistance du circuit s'effondre : l'intensité devient très grande.\n3. Les fils et la pile s'échauffent fortement — risque de brûlure, de destruction du générateur, voire d'incendie. Dans une habitation, un FUSIBLE ou un DISJONCTEUR coupe le circuit dès que l'intensité dépasse le calibre prévu." },
  ]
},
{
  theme: "Énergie", chapitre: "Tension et intensité", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Brancher les appareils",
      titre: "Ampèremètre ou voltmètre ?",
      enonce: "1. Comment branche-t-on un ampèremètre ? Que mesure-t-il, et dans quelle unité ?\n2. Même question pour un voltmètre.\n3. Que risque-t-on en branchant un ampèremètre directement aux bornes d'une pile ?",
      solution: "1. L'ampèremètre se branche EN SÉRIE dans le circuit : le courant doit le traverser. Il mesure l'intensité I, en ampères (A).\n2. Le voltmètre se branche EN DÉRIVATION, aux bornes du dipôle étudié, sans ouvrir le circuit. Il mesure la tension U, en volts (V).\n3. On réalise un court-circuit à travers l'appareil : l'intensité devient énorme et l'ampèremètre peut être détruit." },
    { d: "Moyen", famille: "Loi des nœuds",
      titre: "Appliquer la loi des nœuds",
      enonce: "Dans un circuit en dérivation, le courant principal se sépare en deux branches. On mesure I = 0,45 A dans la branche principale et I₁ = 0,28 A dans la première branche.\n\n1. Énonce la loi des nœuds.\n2. Calcule l'intensité I₂ dans la seconde branche.\n3. Que vaudrait I si l'on ajoutait une troisième branche parcourue par 0,10 A ?",
      solution: "1. La somme des intensités qui arrivent à un nœud est égale à la somme de celles qui en repartent.\n2. I₂ = I − I₁ = 0,45 − 0,28 = 0,17 A.\n3. Le courant principal deviendrait la somme des trois branches : I = 0,28 + 0,17 + 0,10 = 0,55 A. Ajouter un appareil en dérivation augmente l'intensité totale — c'est le principe de la surcharge." },
    { d: "Difficile", famille: "Additivité des tensions",
      titre: "Répartition des tensions en série",
      enonce: "Trois dipôles D₁, D₂ et D₃ sont branchés en série aux bornes d'un générateur de 12 V. On mesure U₁ = 5 V et U₃ = 3 V.\n\n1. Calcule U₂.\n2. Que peut-on dire de l'intensité dans chacun des trois dipôles ?\n3. On remplace D₂ par un fil de connexion. Que devient la tension aux bornes de ce fil, et que valent alors U₁ + U₃ ?",
      solution: "1. Loi d'additivité : U = U₁ + U₂ + U₃, donc U₂ = 12 − 5 − 3 = 4 V.\n2. En série, l'intensité est la MÊME dans tout le circuit : un seul chemin, donc un seul courant.\n3. Un fil de connexion a une résistance quasi nulle : la tension à ses bornes est pratiquement nulle. Il reste alors U₁ + U₃ = 12 V, les deux dipôles restants se partageant toute la tension du générateur." },
  ]
},
{
  theme: "Énergie", chapitre: "Loi d'Ohm", classe: "3ème",
  exercices: [
    { d: "Facile", famille: "Appliquer la loi d'Ohm",
      titre: "Calculer une tension",
      enonce: "Une résistance de 220 Ω est traversée par un courant d'intensité 0,05 A.\n\n1. Énonce la loi d'Ohm.\n2. Calcule la tension à ses bornes.",
      solution: "1. La tension aux bornes d'une résistance est égale au produit de sa valeur par l'intensité qui la traverse : U = R × I.\n2. U = 220 × 0,05 = 11 V." },
    { d: "Moyen", famille: "Attention aux unités",
      titre: "Un piège d'unités",
      enonce: "Une résistance de 150 Ω est soumise à une tension de 9 V.\n\n1. Calcule l'intensité qui la traverse, en ampères.\n2. Exprime ce résultat en milliampères.\n3. Un élève trouve 0,06 A en écrivant I = 9 / 150 puis annonce « 0,06 mA ». Où est l'erreur ?",
      solution: "1. I = U / R = 9 / 150 = 0,06 A.\n2. 0,06 A = 60 mA (on multiplie par 1 000).\n3. Le calcul est juste, mais l'unité est fausse : la loi d'Ohm donne un résultat en AMPÈRES. Annoncer 0,06 mA revient à se tromper d'un facteur mille." },
    { d: "Difficile", famille: "Caractéristique et protection",
      titre: "Déterminer R et protéger une DEL",
      enonce: "On relève la caractéristique d'un dipôle ohmique : pour I = 0,02 A on mesure U = 6 V ; pour I = 0,04 A on mesure U = 12 V.\n\n1. Ces mesures sont-elles compatibles avec la loi d'Ohm ? Détermine R.\n2. À quoi ressemble la représentation graphique de U en fonction de I ?\n3. On veut alimenter une DEL sous 2 V et 20 mA à partir d'une pile de 9 V. Quelle tension doit absorber la résistance de protection, et quelle doit être sa valeur ?",
      solution: "1. Oui : 6 / 0,02 = 300 et 12 / 0,04 = 300. Le rapport U/I est constant, donc R = 300 Ω.\n2. Une DROITE passant par l'origine : U est proportionnelle à I. Le coefficient directeur de cette droite vaut R.\n3. Les tensions s'additionnent en série : la résistance doit absorber 9 − 2 = 7 V. Elle est traversée par le même courant que la DEL, soit 0,020 A. Donc R = U / I = 7 / 0,020 = 350 Ω." },
  ]
},
{
  theme: "Énergie", chapitre: "Puissance et énergie électrique", classe: "3ème",
  exercices: [
    { d: "Facile", famille: "Calculer une puissance",
      titre: "Puissance d'un appareil",
      enonce: "Un sèche-cheveux branché sur le secteur (230 V) est parcouru par un courant d'intensité 6,5 A.\n\n1. Calcule sa puissance.\n2. Dans quelle unité s'exprime-t-elle ?",
      solution: "1. P = U × I = 230 × 6,5 = 1 495 W, soit environ 1,5 kW.\n2. La puissance s'exprime en WATTS (W). 1 kW = 1 000 W." },
    { d: "Moyen", famille: "Énergie et facture",
      titre: "Coût d'une utilisation",
      enonce: "Un four de 2 000 W fonctionne 45 minutes. Le kilowattheure est facturé 0,20 €.\n\n1. Exprime la puissance en kW et la durée en heures.\n2. Calcule l'énergie consommée, en kWh.\n3. Quel est le coût de cette cuisson ?",
      solution: "1. P = 2 kW et t = 45 min = 0,75 h.\n2. E = P × t = 2 × 0,75 = 1,5 kWh.\n3. Coût = 1,5 × 0,20 = 0,30 €.\nAttention : les kW vont avec les heures pour donner des kWh ; les watts vont avec les secondes pour donner des joules." },
    { d: "Difficile", famille: "Comparer des consommations",
      titre: "Le four ou le réfrigérateur ?",
      enonce: "Un four de 2 000 W fonctionne 30 minutes par jour. Un réfrigérateur de 100 W fonctionne en moyenne 8 heures par jour (son moteur s'arrête par intermittence).\n\n1. Calcule l'énergie consommée par chacun sur une journée, en kWh.\n2. Lequel consomme le plus sur une année ?\n3. Que faut-il en conclure sur la lecture d'une étiquette de puissance ?",
      solution: "1. Four : 2 × 0,5 = 1 kWh/jour. Réfrigérateur : 0,1 × 8 = 0,8 kWh/jour.\n2. Sur un an : four 365 kWh, réfrigérateur 292 kWh. Le four consomme un peu plus, mais les deux sont du même ordre alors que leurs puissances diffèrent d'un facteur vingt.\n3. La puissance seule ne dit rien de la dépense : c'est le PRODUIT puissance × durée qui compte. Un appareil peu puissant mais allumé en permanence pèse autant qu'un appareil puissant utilisé brièvement." },
  ]
},
{
  theme: "Énergie", chapitre: "Sécurité électrique", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Reconnaître un danger",
      titre: "Vrai ou faux ?",
      enonce: "Réponds par vrai ou faux, en justifiant :\n\na) L'eau rend le corps humain plus dangereux à traverser par le courant.\nb) Un courant de 30 mA est sans danger car il est faible.\nc) On peut toucher une victime d'électrisation avant d'avoir coupé le courant.",
      solution: "a) VRAI : mouillé, le corps conduit bien mieux le courant, l'intensité qui le traverse augmente donc fortement.\nb) FAUX : 30 mA est justement le seuil de danger, pouvant provoquer une paralysie respiratoire. Une intensité faible en apparence peut être mortelle.\nc) FAUX, et c'est la règle la plus importante : il faut d'abord COUPER le courant au disjoncteur, sans quoi le secouriste est électrisé à son tour. Ensuite seulement, alerter les secours (15, 18 ou 112)." },
    { d: "Moyen", famille: "Surcharge",
      titre: "Trop d'appareils sur une multiprise",
      enonce: "Sur une multiprise reliée à une prise protégée par un fusible de 16 A, on branche (secteur 230 V) : un radiateur de 2 000 W, un fer à repasser de 1 500 W et un aspirateur de 1 200 W.\n\n1. Calcule l'intensité appelée par chaque appareil.\n2. Quelle est l'intensité totale dans la multiprise ?\n3. Que va-t-il se passer ? Pourquoi les intensités s'additionnent-elles ?",
      solution: "1. I = P / U. Radiateur : 2000/230 ≈ 8,7 A. Fer : 1500/230 ≈ 6,5 A. Aspirateur : 1200/230 ≈ 5,2 A.\n2. Total ≈ 8,7 + 6,5 + 5,2 = 20,4 A.\n3. C'est bien au-delà de 16 A : le fusible fond (ou le disjoncteur coupe). Les appareils d'une multiprise sont branchés en DÉRIVATION, donc les intensités s'additionnent dans le fil unique qui alimente la prise — d'où l'échauffement et le risque d'incendie si rien ne coupait." },
    { d: "Difficile", famille: "Dispositifs de protection",
      titre: "Qui protège quoi ?",
      enonce: "Une installation domestique comporte un disjoncteur, une prise de terre et un interrupteur différentiel 30 mA.\n\n1. Un défaut d'isolement met la carcasse métallique d'un lave-linge sous tension. Explique le rôle de la prise de terre.\n2. Quel dispositif détecte cette fuite de courant, et comment ?\n3. Quel dispositif protège l'installation contre une surcharge ? Protège-t-il les personnes ?",
      solution: "1. La prise de terre relie la carcasse au sol : le courant de défaut s'écoule vers la terre au lieu de traverser la personne qui toucherait l'appareil.\n2. L'INTERRUPTEUR DIFFÉRENTIEL. Il compare le courant qui entre dans l'installation et celui qui en ressort : si la différence dépasse 30 mA, c'est qu'une partie fuit vers la terre, et il coupe en quelques dizaines de millisecondes.\n3. Le DISJONCTEUR (ou le fusible) protège contre les surintensités et les courts-circuits. Il protège les FILS de l'installation contre l'échauffement, mais pas les personnes : c'est le rôle du différentiel et de la terre." },
  ]
},

/* ── THÈME 4 : SIGNAUX ────────────────────────────────────────────── */
{
  theme: "Signaux", chapitre: "Lumière et vision", classe: "5ème",
  exercices: [
    { d: "Facile", famille: "Sources et diffusion",
      titre: "Source primaire ou objet diffusant ?",
      enonce: "Classe les objets suivants en sources primaires et objets diffusants :\nle Soleil · la Lune · une bougie allumée · un miroir · un écran de téléphone allumé · une feuille de papier blanc",
      solution: "Sources primaires (elles produisent leur lumière) : le Soleil, la bougie allumée, l'écran de téléphone allumé.\nObjets diffusants (ils renvoient la lumière reçue) : la Lune, le miroir, la feuille de papier.\nLa Lune est le cas le plus trompeur : elle brille dans le ciel, mais ne fait que renvoyer la lumière du Soleil." },
    { d: "Moyen", famille: "Propagation et ombres",
      titre: "Taille d'une ombre portée",
      enonce: "Une petite lampe éclaire une balle opaque placée à 30 cm d'elle. Un écran est placé à 90 cm de la lampe. Le diamètre de la balle est de 4 cm.\n\n1. Quelle propriété de la lumière permet d'expliquer la formation de l'ombre ?\n2. L'ombre portée sur l'écran est-elle plus grande ou plus petite que la balle ? De combien ?\n3. Que se passe-t-il si on rapproche l'écran de la balle ?",
      solution: "1. La PROPAGATION RECTILIGNE de la lumière dans un milieu transparent et homogène : les rayons arrêtés par la balle délimitent un cône d'ombre.\n2. Plus grande. L'écran est trois fois plus loin de la lampe que la balle (90 = 3 × 30) : l'ombre a un diamètre trois fois plus grand, soit 12 cm.\n3. L'ombre portée devient plus petite, et tend vers la taille de la balle quand l'écran vient la toucher." },
    { d: "Difficile", famille: "Vitesse de la lumière",
      titre: "Voir loin, c'est voir dans le passé",
      enonce: "La lumière se propage à 300 000 km/s dans le vide. Le Soleil est à 150 millions de kilomètres de la Terre.\n\n1. Calcule la durée du trajet de la lumière du Soleil jusqu'à nous, en secondes puis en minutes.\n2. Que verrions-nous si le Soleil s'éteignait à l'instant ?\n3. L'étoile Proxima du Centaure est à 4,2 années-lumière. Explique ce que signifie cette unité.",
      solution: "1. t = d / v = 150 000 000 / 300 000 = 500 s, soit 500 / 60 ≈ 8,3 min, c'est-à-dire environ 8 min 20 s.\n2. Rien pendant 8 min 20 s : nous continuerions de voir le Soleil tel qu'il était avant son extinction, le temps que sa dernière lumière nous parvienne.\n3. L'année-lumière est une DISTANCE, et non une durée : c'est la distance parcourue par la lumière en un an, soit environ 9 460 milliards de km. La lumière de Proxima que nous recevons ce soir est partie il y a 4,2 ans." },
  ]
},
{
  theme: "Signaux", chapitre: "Signaux lumineux", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Synthèse additive",
      titre: "Superposer des lumières colorées",
      enonce: "On superpose des faisceaux de lumière colorée sur un écran blanc.\n\n1. Quelle couleur obtient-on avec rouge + vert ?\n2. Et avec rouge + vert + bleu ?\n3. Comment un écran de télévision produit-il toutes les couleurs ?",
      solution: "1. Du JAUNE.\n2. Du BLANC : les trois lumières primaires réunies redonnent la lumière blanche.\n3. Chaque pixel est composé de trois sous-pixels rouge, vert et bleu, allumés avec des intensités variables. En les dosant, on reconstitue n'importe quelle couleur — c'est la synthèse additive." },
    { d: "Moyen", famille: "Couleur d'un objet",
      titre: "Un objet rouge en lumière bleue",
      enonce: "Un objet paraît rouge lorsqu'il est éclairé en lumière blanche.\n\n1. Explique pourquoi, en utilisant les mots « diffuse » et « absorbe ».\n2. De quelle couleur apparaît-il si on l'éclaire avec une lumière bleue uniquement ? Justifie.\n3. Peut-on dire qu'un objet « possède » une couleur ?",
      solution: "1. Il DIFFUSE la lumière rouge contenue dans la lumière blanche et ABSORBE toutes les autres couleurs. Seul le rouge parvient à notre œil.\n2. Il apparaît NOIR : la lumière bleue est absorbée, et il n'y a pas de rouge à diffuser. L'objet ne renvoie donc aucune lumière.\n3. Non, pas au sens strict : sa couleur apparente dépend à la fois de ce qu'il absorbe et de la lumière qu'il reçoit." },
    { d: "Difficile", famille: "Mesure par la lumière",
      titre: "Télémètre laser",
      enonce: "Un télémètre laser envoie une impulsion vers un mur et détecte son retour 400 nanosecondes plus tard (1 ns = 10⁻⁹ s). La lumière se propage à 3,0 × 10⁸ m/s.\n\n1. Quelle distance la lumière a-t-elle parcourue au total ?\n2. En déduis la distance entre le télémètre et le mur.\n3. Pourquoi ne peut-on pas employer le même principe avec un signal sonore pour une mesure aussi précise ?",
      solution: "1. d(totale) = v × t = 3,0 × 10⁸ × 400 × 10⁻⁹ = 120 m.\n2. La lumière a fait l'aller-retour : la distance au mur vaut 120 / 2 = 60 m.\n3. On le peut (c'est le principe du sonar et de l'écholocalisation), mais le son est un million de fois plus lent et sa vitesse dépend fortement de la température et du milieu : la mesure serait moins précise, et impossible dans le vide." },
  ]
},
{
  theme: "Signaux", chapitre: "Signaux sonores", classe: "4ème",
  exercices: [
    { d: "Facile", famille: "Propagation du son",
      titre: "Le son a-t-il besoin de matière ?",
      enonce: "On place un réveil qui sonne sous une cloche à vide, puis on aspire progressivement l'air.\n\n1. Qu'entend-on à mesure que l'air est retiré ?\n2. Que peut-on en conclure ?\n3. Voit-on toujours le réveil ? Que montre cette différence ?",
      solution: "1. Le son faiblit peu à peu, jusqu'à devenir inaudible.\n2. Le son a besoin d'un MILIEU MATÉRIEL pour se propager : il ne se propage pas dans le vide.\n3. Oui, on continue de le voir : la lumière, elle, se propage dans le vide. C'est une différence fondamentale entre signal sonore et signal lumineux." },
    { d: "Moyen", famille: "Vitesse du son",
      titre: "L'éclair et le tonnerre",
      enonce: "Lors d'un orage, on voit un éclair puis on entend le tonnerre 6 secondes plus tard. La vitesse du son dans l'air vaut 340 m/s.\n\n1. Calcule la distance à laquelle est tombée la foudre.\n2. Pourquoi néglige-t-on la durée du trajet de la lumière ?",
      solution: "1. d = v × t = 340 × 6 = 2 040 m, soit environ 2 km.\n2. La lumière va à 300 000 km/s : elle parcourt 2 km en environ 0,000007 s, une durée totalement négligeable devant les 6 s du son. On considère donc que l'éclair est vu à l'instant même où il se produit." },
    { d: "Difficile", famille: "Oscillogramme",
      titre: "Lire deux oscillogrammes",
      enonce: "Deux sons purs sont enregistrés. Le son A a une période de 4 ms, le son B une période de 2 ms. Leurs amplitudes sont identiques.\n\n1. Calcule la fréquence de chaque son. (1 ms = 0,001 s)\n2. Lequel est le plus aigu ? Justifie.\n3. Lequel est le plus fort ? Justifie.",
      solution: "1. f = 1 / T. Son A : f = 1 / 0,004 = 250 Hz. Son B : f = 1 / 0,002 = 500 Hz.\n2. Le son B est le plus AIGU : sa fréquence est la plus élevée, et la hauteur d'un son est déterminée par sa fréquence.\n3. Aucun : leurs amplitudes sont identiques, donc ils ont la même intensité sonore. La hauteur et l'intensité sont deux caractéristiques indépendantes — l'une se lit sur la période, l'autre sur l'amplitude." },
  ]
},
{
  theme: "Signaux", chapitre: "Signaux et communication", classe: "3ème",
  exercices: [
    { d: "Facile", famille: "Chaîne de transmission",
      titre: "Identifier les maillons",
      enonce: "Deux personnes se parlent au téléphone.\n\n1. Identifie l'émetteur, le canal et le récepteur pour la partie « voix vers le micro ».\n2. Cite les trois natures de signaux étudiées et précise laquelle exige un milieu matériel.",
      solution: "1. Émetteur : les cordes vocales de la personne qui parle. Canal : l'air entre sa bouche et le micro. Récepteur : le microphone du téléphone.\n2. Signaux sonores, lumineux et électriques. Seul le signal SONORE exige un milieu matériel : les deux autres peuvent traverser le vide ou un conducteur." },
    { d: "Moyen", famille: "Analogique et numérique",
      titre: "Deux familles de signaux",
      enonce: "1. Quelle est la différence essentielle entre un signal analogique et un signal numérique ?\n2. Un signal numérique parcourt 6 000 km de fibre optique et arrive déformé. Pourquoi peut-on le restituer à l'identique ?\n3. Un enregistrement analogique recopié dix fois de suite se dégrade. Pourquoi ?",
      solution: "1. Un signal analogique varie de façon CONTINUE et peut prendre toutes les valeurs ; un signal numérique ne prend que DEUX valeurs, codées 0 et 1.\n2. Le récepteur n'a qu'une décision à prendre pour chaque bit : est-ce plutôt 0, ou plutôt 1 ? Tant que la déformation ne suffit pas à confondre les deux, le signal est régénéré exactement, sans trace du bruit accumulé.\n3. Chaque copie ajoute son propre bruit au signal continu, et rien ne permet de distinguer ce bruit du signal utile : les défauts s'accumulent copie après copie." },
    { d: "Difficile", famille: "Transmission d'information",
      titre: "Durée de transmission par fibre",
      enonce: "Un message est envoyé de Paris à New York par un câble sous-marin de 6 000 km. La lumière s'y propage à environ 200 000 km/s.\n\n1. Calcule la durée du trajet du signal.\n2. Le même message envoyé par satellite géostationnaire parcourt environ 72 000 km dans le vide, à 300 000 km/s. Calcule cette durée.\n3. Quel trajet est le plus rapide ? Pourquoi les câbles sous-marins restent-ils préférés malgré une vitesse de propagation plus faible ?",
      solution: "1. t = d / v = 6 000 / 200 000 = 0,03 s, soit 30 ms.\n2. t = 72 000 / 300 000 = 0,24 s, soit 240 ms.\n3. La FIBRE est huit fois plus rapide : la vitesse y est plus faible que dans le vide, mais le trajet est bien plus court qu'un aller-retour vers l'orbite géostationnaire. S'ajoutent un débit très supérieur et une bien moindre sensibilité aux perturbations — d'où le fait que l'essentiel du trafic Internet passe par des câbles sous-marins." },
  ]
},

];

/* ════════════════════════════════════════════════════════════════════════
   MISE À PLAT ET FILTRES
   ════════════════════════════════════════════════════════════════════════ */
const TOUS = [];
BANQUE.forEach(bloc => {
  bloc.exercices.forEach(e => {
    TOUS.push({
      title: e.titre,
      content: e.enonce,
      solution: e.solution,
      difficulty: e.d,
      level: NIVEAU,
      subject: bloc.theme,
      classe: bloc.classe,
      chapitre: bloc.chapitre,
      famille: e.famille,
      type: "exercice",
      matiere: MATIERE,
    });
  });
});

let selection = TOUS;
if (F_THEME)    selection = selection.filter(e => correspond(e.subject, F_THEME));
if (F_CHAPITRE) selection = selection.filter(e => correspond(e.chapitre, F_CHAPITRE));

if ((F_THEME || F_CHAPITRE) && !selection.length) {
  console.error("✗ Aucun exercice ne correspond à ce filtre.\n");
  console.error("Chapitres disponibles :");
  BANQUE.forEach(b => console.error("   · " + b.chapitre));
  process.exit(1);
}

/* ── Aperçu : aucune connexion à la base ── */
if (APERCU) {
  console.log(`APERÇU — ${selection.length} exercice(s)\n`);
  let themeCourant = null;
  selection.forEach(e => {
    if (e.subject !== themeCourant) {
      themeCourant = e.subject;
      console.log("\n" + "═".repeat(72));
      console.log("THÈME : " + themeCourant.toUpperCase());
      console.log("═".repeat(72));
    }
    console.log(`\n── ${e.chapitre}  ·  ${e.difficulty}  ·  ${e.classe}  ·  ${e.famille}`);
    console.log(`   ${e.title}`);
    console.log("\n" + e.content.split("\n").map(l => "   " + l).join("\n"));
    console.log("\n   CORRIGÉ :");
    console.log(e.solution.split("\n").map(l => "   " + l).join("\n"));
  });
  console.log("\n");
  process.exit(0);
}

/* ════════════════════════════════════════════════════════════════════════
   INSERTION
   ════════════════════════════════════════════════════════════════════════ */
let Pool;
try { ({ Pool } = require("pg")); }
catch { console.error("✗ Le module « pg » est introuvable. Lancez ce script depuis le dossier du serveur, ou utilisez --apercu."); process.exit(1); }

if (!process.env.DATABASE_URL) {
  console.error("✗ DATABASE_URL n'est pas défini.");
  console.error('  PowerShell :  $env:DATABASE_URL = "postgresql://..."');
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

(async () => {
  if (!EXECUTE) console.log("=== SIMULATION — ajoutez --execute pour appliquer ===\n");

  /* La colonne matiere conditionne tout : sans elle, les exercices seraient
     servis comme des mathématiques et resteraient invisibles côté PC. */
  const { rows: cols } = await pool.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_name = 'exercises' AND column_name IN ('matiere','famille','type')`);
  const presentes = cols.map(c => c.column_name);
  ["matiere", "famille", "type"].forEach(c => {
    if (!presentes.includes(c)) {
      console.error(`✗ La colonne « ${c} » est absente de la table exercises.`);
      console.error("  Démarrez le serveur une fois : server.js crée les colonnes manquantes au lancement.");
      process.exit(1);
    }
  });

  /* Anti-doublon : on relit ce qui existe déjà en physique-chimie. */
  const { rows: dejaLa } = await pool.query(
    `SELECT chapitre, title FROM exercises WHERE matiere = $1`, [MATIERE]);
  const vus = new Set(dejaLa.map(r => `${r.chapitre}||${r.title}`));
  const aInserer = selection.filter(e => !vus.has(`${e.chapitre}||${e.title}`));
  const ignores  = selection.length - aInserer.length;

  console.log(`Exercices en base pour ${MATIERE} : ${dejaLa.length}`);
  console.log(`Candidats : ${selection.length}   ·   déjà présents : ${ignores}   ·   à insérer : ${aInserer.length}\n`);

  if (!aInserer.length) {
    console.log("Rien à faire : tous ces exercices sont déjà en base.");
    await pool.end();
    return;
  }

  const parTheme = {};
  aInserer.forEach(e => {
    parTheme[e.subject] = parTheme[e.subject] || { theme: e.subject, Facile: 0, Moyen: 0, Difficile: 0, total: 0 };
    parTheme[e.subject][e.difficulty]++;
    parTheme[e.subject].total++;
  });
  console.table(Object.values(parTheme));

  if (!EXECUTE) {
    console.log("\nSimulation terminée. Relancez avec --execute pour insérer.");
    await pool.end();
    return;
  }

  const T = 50;
  for (let i = 0; i < aInserer.length; i += T) {
    const lot = aInserer.slice(i, i + T);
    const vals = [], par = [];
    lot.forEach((e, j) => {
      const b = j * 11;
      vals.push(`($${b+1},$${b+2},$${b+3},$${b+4},$${b+5},$${b+6},$${b+7},$${b+8},$${b+9},$${b+10},$${b+11})`);
      par.push(e.title, e.content, e.level, e.subject, e.difficulty, e.solution,
               e.classe, e.chapitre, e.type, e.famille, e.matiere);
    });
    await pool.query(
      `INSERT INTO exercises
       (title, content, level, subject, difficulty, solution, classe, chapitre, type, famille, matiere)
       VALUES ${vals.join(",")}`, par);
    console.log(`  ${Math.min(i + T, aInserer.length)} / ${aInserer.length}`);
  }

  const { rows: apres } = await pool.query(
    `SELECT chapitre, count(*)::int AS n FROM exercises
      WHERE matiere = $1 GROUP BY chapitre ORDER BY chapitre`, [MATIERE]);
  console.log("\n✓ Insertion terminée. Répartition par chapitre :");
  console.table(apres);
  await pool.end();
})().catch(e => { console.error("Erreur :", e.message); process.exit(1); });
