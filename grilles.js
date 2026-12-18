/* ── GRILLES D'ÉVALUATION PAR TYPE DE QUESTION (maths, brevet) ─────────────
   Chaque question découpée d'une annale porte un type (public/annales-decoupage).
   Pour les cinq types ci-dessous, le correcteur ne donne plus une note globale :
   il juge chaque critère de la grille, et c'est le serveur qui calcule la note.
   Ainsi la note est la même pour deux copies jugées de la même façon, et l'élève
   voit d'où vient chaque point.

   Le type « construction » se divise selon la nature de la question (champ
   `nature` du découpage) : lecture graphique et tracé dans un repère ont leur
   grille ; la construction géométrique n'est pas encore proposée sur
   ordinateur. Le type « programme » et les questions d'initiative gardent
   pour l'instant la correction globale. */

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
};

/* Type 6 : la nature de la question choisit la grille. */
const GRILLE_CONSTRUCTION = { lecture: "lecture", repere: "repere" };

/* La construction géométrique (règle, compas) n'est pas encore possible sur
   ordinateur : ces questions sont mises de côté, ni corrigées ni comptées. */
function constructionBloquee(exercise) {
  return !!(exercise && exercise.type === "construction" && exercise.nature === "geo");
}

/* L'identifiant de la grille qui s'applique, ou null (correction globale). */
function idGrille(exercise) {
  if (!exercise || exercise.initiative) return null;
  const mat = String(exercise.matiere || "mathematiques");
  if (mat !== "mathematiques" && mat !== "maths") return null;
  const id = exercise.type === "construction"
    ? GRILLE_CONSTRUCTION[exercise.nature] : exercise.type;
  return id && GRILLES[id] ? id : null;
}

/* La grille qui s'applique à une question, ou null (correction globale). */
function grillePour(exercise) {
  const id = idGrille(exercise);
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
function appliquerGrille(g, parsed, bareme, typeId) {
  const recus = Array.isArray(parsed.criteres) ? parsed.criteres : [];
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
    };
  });

  let pct = lignes.reduce((s, l) => s + l.pct * l.obtenu, 0);
  const valeurJuste = lignes.some(l => l.valeur && l.obtenu >= 1);
  const vides = lignes.every(l => l.obtenu === 0);

  /* Règles « tout ou rien » propres au type. */
  let regle = null;
  if (typeId === "reponse" && lignes[0].obtenu === 0) { pct = 0; regle = "Valeur fausse : il n'y a pas de démarche à valoriser."; }
  if (typeId === "verification" && lignes[0].obtenu === 0) { pct = 0; regle = "Affirmer sans calculer ne vaut aucun point."; }
  if (regle) lignes.forEach(l => { l.points = 0; });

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
