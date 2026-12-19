/* ── GRILLES D'ÉVALUATION PAR TYPE DE QUESTION (maths, brevet) ─────────────
   Chaque question découpée d'une annale porte un type (public/annales-decoupage).
   Pour les cinq types ci-dessous, le correcteur ne donne plus une note globale :
   il juge chaque critère de la grille, et c'est le serveur qui calcule la note.
   Ainsi la note est la même pour deux copies jugées de la même façon, et l'élève
   voit d'où vient chaque point.

   Le type « construction » se divise selon la nature de la question (champ
   `nature` du découpage) : lecture graphique et tracé dans un repère ont leur
   grille ; la construction géométrique n'est pas encore proposée sur
   ordinateur. Le type « programme » se divise de même : la plupart de ses
   questions (associer, trouver ce qu'affiche un programme, compléter un
   script, écrire une formule de tableur) se corrigent en réponse seule ; seules
   celles qui demandent d'écrire, de modifier ou d'expliquer un script, ou de
   justifier, prennent la grille « Programme ».

   Prise d'initiative : une question marquée « initiative » garde la grille de
   son type, ramenée à 75 % des points ; les 25 % restants récompensent la
   démarche (voir INITIATIVE), même quand la réponse n'est pas trouvée. */

const GRILLES = {
  reponse: {
    nom: "Réponse seule",
    criteres: [
      { id: "valeur", libelle: "Valeur juste, sous une forme équivalente acceptée", pct: 80, valeur: true },
      { id: "forme",  libelle: "Forme ou précision imposée respectée", pct: 10,
        aide: "fraction irréductible, arrondi demandé, écriture scientifique. Troncature à la place de l'arrondi = non. Sans_objet si l'énoncé n'impose aucune forme." },
      { id: "unite",  libelle: "Unité présente et juste", pct: 10,
        aide: "cm au lieu de cm² = non. Sans_objet si la grandeur n'a pas d'unité." },
    ],
    regles: [
      "Une valeur fausse vaut 0 : il n'y a pas de démarche à valoriser.",
      "QCM et automatismes : tout ou rien (forme et unité sont alors sans_objet).",
    ],
    plafonds: {},
  },
  calcul: {
    nom: "Calcul visible",
    criteres: [
      { id: "methode",  libelle: "Méthode adaptée (bonne règle, bonne stratégie)", pct: 30 },
      { id: "etapes",   libelle: "Étapes justes (signes, priorités, distributivité)", pct: 40,
        aide: "chaque ligne équivalente à la précédente. Une erreur isolée : obtenu 0.5. La première ligne fausse est l'erreur d'origine." },
      { id: "resultat", libelle: "Résultat final juste, sous la forme demandée", pct: 20, valeur: true,
        aide: "forme développée, factorisée, simplifiée selon la consigne." },
      { id: "notation", libelle: "Notations correctes", pct: 10,
        aide: "l'égalité enchaînée abusive (3 + 4 = 7 × 2 = 14) est une faute ici, pas dans « étapes »." },
    ],
    regles: [
      "Erreur reportée : la suite d'un calcul, cohérente avec une erreur antérieure, est créditée. L'erreur n'est pénalisée qu'une fois, dans « étapes ».",
    ],
    plafonds: {
      sans_calcul: { pct: 30, libelle: "Résultat donné sans aucun calcul" },
    },
  },
  justification: {
    nom: "Justification ou démonstration",
    criteres: [
      { id: "donnees",    libelle: "Données utiles de l'énoncé citées", pct: 15 },
      { id: "propriete",  libelle: "Propriété nommée et adaptée (directe ou réciproque)", pct: 30,
        aide: "Pythagore ou sa réciproque, Thalès ou sa réciproque : la confusion est fréquente." },
      { id: "hypotheses", libelle: "Hypothèses de la propriété vérifiées", pct: 15,
        aide: "le triangle est-il bien rectangle ? les droites bien parallèles ? les points alignés dans le même ordre ?" },
      { id: "calcul",     libelle: "Substitution et calcul justes", pct: 20,
        aide: "sans_objet si la démonstration ne demande aucun calcul." },
      { id: "conclusion", libelle: "Conclusion qui répond à la question, dans le bon sens logique", pct: 20, valeur: true,
        aide: "pour une réciproque : « donc le triangle est rectangle », pas « donc Pythagore est vrai »." },
    ],
    regles: [
      "Une valeur fausse réutilisée correctement n'est pénalisée qu'une fois.",
    ],
    plafonds: {
      mesure:      { pct: 10, libelle: "Mesure à la règle au lieu d'une démonstration" },
      reciproque:  { pct: 40, libelle: "Propriété directe à la place de la réciproque (ou l'inverse)" },
      circulaire:  { pct: 25, libelle: "Raisonnement circulaire : l'élève part du résultat à démontrer" },
      contradiction: { pct: 50, libelle: "Conclusion qui contredit le calcul" },
    },
  },
  verification: {
    nom: "Vérification",
    criteres: [
      { id: "calcul",      libelle: "Calcul explicite, avec la valeur substituée", pct: 50,
        aide: "si un côté est une valeur donnée par l'énoncé, ne calculer que l'autre côté suffit." },
      { id: "comparaison", libelle: "Comparaison correcte des deux résultats", pct: 30 },
      { id: "conclusion",  libelle: "Phrase de conclusion", pct: 20, valeur: true },
    ],
    regles: [
      "Affirmer que c'est vrai sans calculer vaut 0.",
    ],
    plafonds: {},
  },
  interpretation: {
    nom: "Interprétation dans un contexte",
    criteres: [
      { id: "reponse",  libelle: "Réponse à la question posée, avec la bonne valeur", pct: 40, valeur: true,
        aide: "répond à la question, pas à une étape intermédiaire." },
      { id: "contexte", libelle: "Phrase qui relie la valeur à la situation", pct: 30 },
      { id: "unite",    libelle: "Unité", pct: 15, aide: "sans_objet si la grandeur n'a pas d'unité." },
      { id: "arrondi",  libelle: "Arrondi cohérent avec le contexte", pct: 15,
        aide: "on arrondit au supérieur un nombre de bus. Sans_objet si aucun arrondi n'est en jeu." },
    ],
    regles: [
      "Une interprétation juste d'une valeur fausse (erreur reportée) garde les critères qui ne portent pas sur la valeur.",
    ],
    plafonds: {},
  },
  /* Type 6, construction — deux natures notées ici. */
  lecture: {
    nom: "Lecture graphique",
    criteres: [
      { id: "valeur", libelle: "Valeur lue dans la tolérance (une demi-graduation)", pct: 60, valeur: true,
        aide: "lis toi-même le graphique sur l'image. Une valeur à une demi-graduation près de la tienne est juste : une lecture graphique est approchée." },
      { id: "sens",   libelle: "Image et antécédent bien distingués (bon sens de lecture)", pct: 20,
        aide: "l'élève part du bon axe : abscisse donnée → on lit l'ordonnée, et inversement. Sans_objet si la lecture ne porte ni sur une fonction ni sur deux grandeurs liées." },
      { id: "unite",  libelle: "Unité, et lecture expliquée si l'énoncé demande les tracés", pct: 20,
        aide: "sur ordinateur, l'élève ne peut pas tracer les pointillés : une phrase qui décrit sa lecture (« je pars de 3 sur l'axe horizontal… ») les remplace. Sans_objet s'il n'y a ni unité ni tracé demandés." },
    ],
    regles: [
      "S'il y a plusieurs valeurs à lire (toutes les heures où…), chacune compte : une valeur sur deux = obtenu 0.5 sur « valeur ».",
      "Ne reproche jamais l'absence de pointillés sur la copie : l'élève répond sur ordinateur.",
    ],
    plafonds: {},
  },
  repere: {
    nom: "Tracé dans un repère",
    criteres: [
      { id: "placement", libelle: "Points ou tracé aux bonnes coordonnées", pct: 50, valeur: true,
        aide: "l'élève ne peut pas dessiner ici : il donne les coordonnées des points placés, les points qui définissent sa droite ou sa courbe, ou les valeurs de son diagramme. Vérifie-les par le calcul." },
      { id: "methode",   libelle: "Méthode de tracé justifiée", pct: 30,
        aide: "tableau de valeurs ou images calculées pour une fonction ; deux points pour une droite (l'origine compte pour une fonction linéaire) ; unités et échelle de l'énoncé respectées quand il les impose. Sans_objet s'il s'agit seulement de placer des points donnés." },
      { id: "complet",   libelle: "Tracé complet, éléments nommés", pct: 20,
        aide: "tous les points, droites ou barres demandés ; noms des points et des droites ((d1), A…) ; titre ou légende d'un diagramme s'il en faut." },
    ],
    regles: [
      "Une description vague (« j'ai tracé la droite ») sans coordonnées ni points vaut 0 sur « placement » : on ne peut rien vérifier.",
      "Ne reproche jamais l'absence de dessin : l'élève répond sur ordinateur, sa description EST son tracé.",
    ],
    plafonds: {},
  },
  /* Type 7, programme — compléter un script ou écrire une formule de tableur :
     une réponse seule, avec ses équivalences propres. */
  completer: {
    nom: "Réponse seule — script ou tableur",
    criteres: [
      { id: "valeur",   libelle: "Valeurs ou formule justes, sous une forme équivalente acceptée", pct: 80, valeur: true,
        aide: "chaque trou à compléter compte : deux sur trois justes = obtenu 0.5. Formules équivalentes : =3*B2 vaut =B2*3, =B2/C2 vaut =B2*(1/C2), SOMME(B2:B5) vaut B2+B3+B4+B5. Une formule qui donne le bon résultat dans chaque cellule où on l'étire est juste." },
      { id: "ecriture", libelle: "Écriture valide (signe =, références de cellules, bonne ligne du script)", pct: 20,
        aide: "formule de tableur : commence par =, références correctes (B2 et pas 2B), sans valeur numérique écrite à la place d'une cellule quand la formule doit être étirée. Script : chaque valeur associée à la bonne ligne, au bon bloc ou à la bonne lettre. Sans_objet si la question ne demande que des nombres." },
    ],
    regles: [
      "Une valeur ou une formule fausse vaut 0 : il n'y a pas de démarche à valoriser.",
      "Aucune justification n'est attendue : ne la réclame jamais.",
    ],
    plafonds: {},
  },
  /* Type 7, programme — écrire, modifier ou expliquer un script, ou justifier
     ce qu'il produit. */
  programme: {
    nom: "Programme ou tableur",
    criteres: [
      { id: "sortie",   libelle: "Résultat juste : sortie du programme, ou rôle du script bien décrit", pct: 40, valeur: true,
        aide: "exécute toi-même le programme pas à pas sur l'entrée donnée et compare. Pour un script à écrire : il produit bien ce qui est demandé." },
      { id: "logique",  libelle: "Logique juste (conditions, boucles, initialisation) ou trace d'exécution correcte", pct: 35,
        aide: "une boucle d'un tour de trop ou de moins, > à la place de ≥, une variable non initialisée : obtenu 0.5. Pour une justification : les étapes de l'exécution sont données." },
      { id: "ecriture", libelle: "Écriture valide (blocs Scratch, formule de tableur, références de cellules)", pct: 25,
        aide: "les noms de blocs n'ont pas à être exacts au mot près s'ils sont sans ambiguïté. Sans_objet si la question ne demande rien à écrire." },
    ],
    regles: [
      "Une formule ou un script équivalent est accepté : =3*B2 vaut =B2*3, deux scripts différents qui produisent le même dessin sont justes.",
    ],
    plafonds: {},
  },
};

/* Type 6 : la nature de la question choisit la grille. */
const GRILLE_CONSTRUCTION = { lecture: "lecture", repere: "repere" };
/* Type 7 : même principe ; sans nature connue, la grille « Programme ». */
const GRILLE_PROGRAMME = { reponse: "reponse", completer: "completer", script: "programme" };

/* Prise d'initiative : 25 % des points, en plus de la grille du type. */
const PART_INITIATIVE = 25;
const INITIATIVE = [
  { id: "init_demarche", libelle: "Démarche pertinente engagée (toute méthode correcte acceptée)", pct: 10,
    aide: "il n'y a pas de corrigé unique. Valorise les essais, les pistes et les étapes intermédiaires, même si la réponse finale n'est pas trouvée." },
  { id: "init_modele", libelle: "Problème modélisé, bons outils mobilisés", pct: 8,
    aide: "la situation est traduite en mathématiques (schéma, calcul, équation, tableau, propriété) avec des outils adaptés." },
  { id: "init_communication", libelle: "Démarche communiquée clairement jusqu'à une conclusion", pct: 7,
    aide: "on peut suivre le raisonnement. Une démarche inachevée mais expliquée : obtenu 0.5." },
];

/* La grille d'une question d'initiative : celle de son type à 75 %, puis les
   critères d'initiative. Les règles « tout ou rien » du type ne s'y appliquent
   pas : une recherche juste mais inachevée doit rapporter des points. */
function grilleInitiative(id) {
  const base = id ? GRILLES[id] : null;
  const k = base ? (100 - PART_INITIATIVE) / 100 : 0;
  const echelle = base ? 1 : 100 / PART_INITIATIVE;
  return {
    nom: (base ? base.nom : "Problème") + " · prise d'initiative",
    initiative: true,
    criteres: (base ? base.criteres.map(c => Object.assign({}, c, { pct: Math.round(c.pct * k * 100) / 100 })) : [])
      .concat(INITIATIVE.map(c => Object.assign({}, c, { pct: c.pct * echelle, initiative: true }))),
    regles: (base ? base.regles.filter(r => !/vaut 0|ne vaut aucun/i.test(r)) : []).concat([
      `Question de prise d'initiative : les ${PART_INITIATIVE} % des critères « init_ » récompensent la recherche, même si le résultat n'est pas trouvé. Une démarche juste mais inachevée vaut plus qu'un résultat isolé.`,
    ]),
    plafonds: Object.assign({}, base ? base.plafonds : {}, {
      resultat_seul: { pct: 50, libelle: "Résultat donné sans aucune démarche" },
    }),
  };
}

/* La construction géométrique (règle, compas) n'est pas encore possible sur
   ordinateur : ces questions sont mises de côté, ni corrigées ni comptées. */
function constructionBloquee(exercise) {
  return !!(exercise && exercise.type === "construction" && exercise.nature === "geo");
}

/* L'identifiant de la grille qui s'applique, ou null (correction globale). */
function idGrille(exercise) {
  if (!exercise) return null;
  const mat = String(exercise.matiere || "mathematiques");
  if (mat !== "mathematiques" && mat !== "maths") return null;
  const id = exercise.type === "construction" ? GRILLE_CONSTRUCTION[exercise.nature]
    : exercise.type === "programme" ? (GRILLE_PROGRAMME[exercise.nature] || "programme")
    : exercise.type;
  return id && GRILLES[id] ? id : null;
}

/* La grille qui s'applique à une question, ou null (correction globale). */
function grillePour(exercise) {
  const id = idGrille(exercise);
  if (exercise && exercise.initiative) {
    const mat = String(exercise.matiere || "mathematiques");
    if (mat !== "mathematiques" && mat !== "maths") return null;
    return grilleInitiative(id);
  }
  return id ? GRILLES[id] : null;
}

/* Le passage de la consigne envoyée au correcteur qui décrit la grille. */
function consigneGrille(g) {
  const lignes = g.criteres.map(c =>
    `  · "${c.id}" — ${c.libelle} (${c.pct} %)${c.aide ? " : " + c.aide : ""}`).join("\n");
  const plaf = Object.entries(g.plafonds).map(([id, p]) =>
    `  · "${id}" — ${p.libelle} : note limitée à ${p.pct} %`).join("\n");
  return `
GRILLE D'ÉVALUATION — type « ${g.nom} ». Tu ne fixes pas la note toi-même : tu juges chaque critère, et la note en est déduite.
Critères (dans cet ordre) :
${lignes}
Pour chaque critère, donne "obtenu" :
  1 = pleinement satisfait ; 0.5 = en partie ; 0 = absent ou faux ;
  "sans_objet" = le critère ne s'applique pas à cette question (il est alors compté comme acquis).
${g.regles.map(r => "· " + r).join("\n")}${plaf ? `
Plafonds (au plus UN, le plus sévère qui s'applique ; null sinon) :
${plaf}` : ""}
Une réponse vide, hors sujet ou recopiée de l'énoncé : tous les critères à 0.`;
}

/* Le fragment de format JSON à ajouter à la réponse attendue. */
function formatGrille(g) {
  return `  "criteres": [${g.criteres.map(c => `{"id": "${c.id}", "obtenu": 1 | 0.5 | 0 | "sans_objet", "commentaire": "une phrase courte, adressée à l'élève"}`).join(", ")}],
  "plafond": ${Object.keys(g.plafonds).length ? Object.keys(g.plafonds).map(k => `"${k}"`).join(" | ") + " | null" : "null"},`;
}

/* Calcule la note à partir des critères jugés. Renvoie l'objet affiché à
   l'élève (une ligne par critère, avec ses points) et la note finale. */
function appliquerGrille(g, parsed, bareme, typeId, opts) {
  const recus = Array.isArray(parsed.criteres) ? parsed.criteres : [];
  /* Automatismes : tout ou rien. Seule la valeur est jugée ; un « en partie »
     sur la valeur ne peut venir que de la formulation (aucune n'est exigée),
     il compte donc comme juste. Forme et unité ne s'appliquent pas. */
  const toutOuRien = !!(opts && opts.toutOuRien) && !g.initiative && (typeId === "reponse" || typeId === "completer");
  if (toutOuRien) {
    const vId = (g.criteres.find(c => c.valeur) || g.criteres[0]).id;
    const rv = recus.find(x => x && x.id === vId);
    const ok = rv && Number(rv.obtenu) >= 0.5;
    g.criteres.forEach(c => {
      const r = recus.find(x => x && x.id === c.id);
      if (c.id === vId) { if (r) r.obtenu = ok ? 1 : 0; }
      else if (r) r.obtenu = ok ? "sans_objet" : 0;
    });
  }
  const lignes = g.criteres.map(c => {
    const r = recus.find(x => x && x.id === c.id) || {};
    const sansObjet = r.obtenu === "sans_objet";
    let obtenu = sansObjet ? 1 : Number(r.obtenu);
    if (!Number.isFinite(obtenu)) obtenu = 0;
    obtenu = Math.max(0, Math.min(1, Math.round(obtenu * 2) / 2));
    const max = bareme * c.pct / 100;
    return {
      id: c.id, libelle: c.libelle, pct: c.pct,
      obtenu, sans_objet: sansObjet,
      points: Math.round(max * obtenu * 100) / 100,
      max: Math.round(max * 100) / 100,
      statut: obtenu >= 1 ? "ok" : obtenu > 0 ? "partiel" : "non",
      commentaire: String(r.commentaire || "").trim(),
      valeur: !!c.valeur,
      initiative: !!c.initiative,
    };
  });

  let pct = lignes.reduce((s, l) => s + l.pct * l.obtenu, 0);
  const valeurJuste = lignes.some(l => l.valeur && l.obtenu >= 1);
  const vides = lignes.every(l => l.obtenu === 0);

  /* Règles « tout ou rien » propres au type. */
  let regle = null;
  if (!g.initiative && (typeId === "reponse" || typeId === "completer") && lignes[0].obtenu === 0) { pct = 0; regle = "Valeur fausse : il n'y a pas de démarche à valoriser."; }
  if (!g.initiative && typeId === "verification" && lignes[0].obtenu === 0) { pct = 0; regle = "Affirmer sans calculer ne vaut aucun point."; }
  if (regle) lignes.forEach(l => { l.points = 0; });
  /* Initiative sur une réponse seule : une valeur fausse annule la partie
     « réponse », mais la recherche garde ses points. */
  if (g.initiative && (typeId === "reponse" || typeId === "completer") && lignes[0].obtenu === 0) {
    lignes.forEach(l => { if (!l.initiative) { l.points = 0; l.obtenu = 0; l.statut = "non"; } });
    pct = lignes.reduce((s, l) => s + l.pct * l.obtenu, 0);
    regle = "Réponse fausse : seule la démarche de recherche rapporte des points.";
  }

  /* Plafond éventuel. */
  let plafond = null;
  const p = parsed.plafond && g.plafonds[parsed.plafond];
  if (p && pct > p.pct) { plafond = { id: parsed.plafond, libelle: p.libelle, pct: p.pct }; pct = p.pct; }

  const brute = bareme * pct / 100;
  let note = Math.max(0, Math.min(bareme, Math.round(brute * 2) / 2));
  /* Une valeur finale juste ne descend jamais à 0. */
  if (note === 0 && valeurJuste && !vides && pct > 0) note = Math.min(0.5, bareme);
  /* Tous les points seulement si tous les critères sont acquis : l'arrondi
     ne doit pas effacer un oubli d'unité ou de conclusion. */
  if (note === bareme && bareme > 0.5 && lignes.some(l => l.obtenu < 1)) note = bareme - 0.5;

  return {
    note,
    grille: {
      type: typeId, nom: g.nom, lignes, plafond, regle,
      total_brut: Math.round(brute * 100) / 100, note, bareme,
    },
  };
}

module.exports = { GRILLES, grillePour, idGrille, constructionBloquee, consigneGrille, formatGrille, appliquerGrille };
