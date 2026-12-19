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
/* ── GRILLES DE PHYSIQUE-CHIMIE (brevet) ───────────────────────────────
   Même principe qu'en maths : chaque question du découpage porte un type
   « pc_… », le correcteur juge les critères, le serveur compte. Les
   pourcentages s'appliquent aux points de la question indiqués dans le sujet.
   Le type « pc_schema » (schéma de circuit, force à représenter) n'est pas
   faisable au clavier : il est mis de côté comme la construction en maths. */
const GRILLES_PC = {
  pc_reponse: {
    nom: "Réponse courte",
    criteres: [
      { id: "valeur", libelle: "Réponse juste (bon choix, bon nom, bon élément)", pct: 100, valeur: true, part: true,
        aide: "toute formulation qui désigne clairement la bonne réponse est acceptée. Si l'énoncé demande plusieurs éléments (« citer deux… », « nommer m et g et leur unité »), obtenu = part des éléments justes (1 = tous, 2 sur 3 = 0.67, 0 = aucun)." },
    ],
    regles: [
      "Aucune justification n'est exigée, sauf si l'énoncé en demande une.",
      "QCM : plusieurs réponses données quand une seule est demandée, obtenu 0. Si l'énoncé demande d'identifier TOUTES les propositions exactes, obtenu 1 seulement si la liste est exacte, 0.5 s'il manque ou s'ajoute une seule proposition.",
    ],
    plafonds: {},
  },
  pc_lecture: {
    nom: "Lecture d'un document",
    criteres: [
      { id: "source", libelle: "Bonne source : bonne courbe, bonne ligne ou bonne colonne, bon document", pct: 30 },
      { id: "valeur", libelle: "Valeur ou information juste, à une demi-graduation près", pct: 50, valeur: true },
      { id: "unite",  libelle: "Unité présente et juste", pct: 20,
        aide: "sans_objet si l'information lue n'a pas d'unité (un nom, un gaz, un domaine)." },
    ],
    regles: [
      "Une valeur prise dans la mauvaise source vaut 0 sur « source » et sur « valeur ».",
      "Si la question demande en plus un petit calcul (écart, comparaison), il compte dans « valeur ».",
    ],
    plafonds: {},
  },
  pc_calcul: {
    nom: "Calcul avec une relation",
    criteres: [
      { id: "relation",    libelle: "Relation adaptée, écrite en lettres ou visible dans le calcul", pct: 30,
        aide: "v = d/t, P = m × g, ρ = m/V, E = P × t, Ec = ½ m v²… Une relation inversée (t = v/d) : 0." },
      { id: "grandeurs",   libelle: "Grandeurs bien identifiées et converties", pct: 20,
        aide: "min en h ou en s, g en kg, km en m, kWh, ms en s… sans_objet si aucune conversion n'est nécessaire." },
      { id: "application", libelle: "Application numérique juste", pct: 25 },
      { id: "resultat",    libelle: "Résultat avec son unité, et phrase de réponse si elle est demandée", pct: 25, valeur: true,
        aide: "toute unité juste est acceptée (km/h, m/s, kWh, Wh, J). Un arrondi raisonnable suffit : les chiffres significatifs ne sont pas exigés au collège." },
    ],
    regles: [
      "Erreur reportée : une conversion fausse reprise correctement ensuite n'est pénalisée qu'une fois, dans « grandeurs ».",
      "Un calcul juste dont la relation est visible dans l'application numérique n'est pas pénalisé pour l'absence de la forme littérale.",
    ],
    plafonds: {
      relation_fausse: { pct: 25, libelle: "Relation fausse ou inversée" },
      sans_calcul:     { pct: 30, libelle: "Résultat donné sans aucun calcul alors que la question demande un calcul" },
    },
  },
  pc_qualitatif: {
    nom: "Justification qualitative",
    criteres: [
      { id: "reponse",  libelle: "Réponse juste (physique ou chimique, acide ou basique, série ou dérivation…)", pct: 40, valeur: true },
      { id: "argument", libelle: "Argument scientifique : critère du cours ou donnée du document", pct: 60,
        aide: "par exemple l'apparition d'une nouvelle espèce chimique, un pH comparé à 7, une fréquence comparée aux limites d'audition. Un argument qui reformule la question ne compte pas. Changement de couleur, d'aspect ou de température seul : pas une preuve de transformation chimique." },
    ],
    regles: [
      "Si la question ne demande qu'une explication (« expliquer pourquoi… », « montrer que… »), « reponse » juge la conclusion et « argument » l'explication.",
    ],
    plafonds: {
      sans_argument:     { pct: 40, libelle: "Réponse juste sans argument alors qu'une justification est demandée" },
      conclusion_fausse: { pct: 25, libelle: "Argument juste mais conclusion fausse" },
    },
  },
  pc_chimie: {
    nom: "Atomes, molécules, ions, équations",
    criteres: [
      { id: "ecriture",  libelle: "Écriture exacte : symboles (bonne casse), indices, charges", pct: 50, valeur: true,
        aide: "Co n'est pas CO ; Cu²⁺ et non Cu ou Cu+. Sans_objet si aucune formule n'est à écrire : la note porte alors sur les deux autres critères." },
      { id: "comptage",  libelle: "Nombre d'atomes, de protons, d'électrons exact, ou conservation dans l'équation", pct: 30,
        aide: "un atome est neutre : autant d'électrons que de protons ; un ion a gagné ou perdu des électrons. Sans_objet si rien n'est à compter." },
      { id: "vocabulaire", libelle: "Vocabulaire juste : atome, molécule, ion, réactif, produit, élément", pct: 20,
        aide: "sans_objet s'il n'est pas demandé." },
    ],
    regles: [
      "Confusion entre indice et coefficient : faute sur « comptage ».",
      "Quand l'énoncé demande de justifier, la justification compte dans le critère qu'elle soutient.",
    ],
    plafonds: {},
  },
  pc_mouvement: {
    nom: "Description d'un mouvement",
    criteres: [
      { id: "trajectoire",   libelle: "Trajectoire nommée : rectiligne, circulaire, curviligne", pct: 35 },
      { id: "vitesse",       libelle: "Évolution de la vitesse : uniforme, accéléré, ralenti", pct: 35, valeur: true,
        aide: "« rapide » ou « lent » ne remplace pas « accéléré » ou « ralenti »." },
      { id: "justification", libelle: "Justification par le document : écarts entre positions, durées égales, forme de la trajectoire", pct: 30,
        aide: "sans_objet si l'énoncé précise qu'aucune justification n'est attendue." },
    ],
    regles: [
      "Confondre trajectoire et vitesse (« mouvement accéléré » pour décrire la forme) coûte les deux critères concernés.",
    ],
    plafonds: {},
  },
  pc_energie: {
    nom: "Énergie et conversions",
    criteres: [
      { id: "formes",     libelle: "Formes d'énergie justes : électrique, thermique, cinétique, potentielle, lumineuse, chimique…", pct: 50, valeur: true },
      { id: "chaine",     libelle: "Chaîne cohérente : convertisseur, énergie reçue, utile, perdue, dans le bon sens", pct: 30,
        aide: "sans_objet si la question ne porte que sur le nom d'une forme d'énergie." },
      { id: "vocabulaire", libelle: "Vocabulaire précis : énergie et puissance, convertir et non créer", pct: 20 },
    ],
    regles: [
      "Un calcul d'énergie ou de rendement relève de « Calcul avec une relation » ; s'il fait partie de la question, il compte dans « formes ».",
    ],
    plafonds: {},
  },
  pc_experience: {
    nom: "Démarche expérimentale",
    criteres: [
      { id: "grandeurs",  libelle: "Grandeur étudiée et grandeur mesurée identifiées", pct: 25 },
      { id: "variable",   libelle: "Un seul paramètre change, les autres restent identiques", pct: 30,
        aide: "sans_objet pour un test d'identification (ion, gaz) ou une mesure simple." },
      { id: "protocole",  libelle: "Matériel, étapes et mesures cohérents avec l'objectif", pct: 25,
        aide: "l'élève ne peut pas dessiner : un protocole décrit par écrit vaut un schéma légendé." },
      { id: "conclusion", libelle: "Observation ou conclusion attendue, justifiée par les résultats sans les dépasser", pct: 20 },
    ],
    regles: [
      "Les aspects de sécurité ne sont exigés que si l'énoncé les demande.",
    ],
    plafonds: {},
  },
  pc_ouverte: {
    nom: "Question ouverte",
    criteres: [
      { id: "niveau", libelle: "Niveau de maîtrise de la démarche", pct: 100, valeur: true, quarts: true,
        aide: "0 = rien d'exploitable ; 0.25 = insuffisant (une donnée utile repérée) ; 0.5 = fragile (démarche amorcée, non aboutie) ; 0.75 = satisfaisant (démarche complète, une erreur ou une conclusion manquante) ; 1 = très satisfaisant (démarche complète et juste, calculs justes, conclusion rédigée qui répond à la question)." },
    ],
    regles: [
      "Évalue ensemble : problème compris et données utiles triées, stratégie pertinente (plusieurs méthodes valides possibles), calculs justes, conclusion avec le vocabulaire scientifique. Dans le commentaire, dis ce qui a été réussi et ce qui manque pour le niveau suivant.",
      "Toute démarche, même partielle, est prise en compte : une recherche juste mais inachevée vaut au moins 0.5.",
    ],
    plafonds: {},
  },
};
Object.assign(GRILLES, GRILLES_PC);

/* ── GRILLES DE SVT (brevet) ──────────────────────────────────────────
   Presque toutes les questions s'appuient sur des documents : le correcteur
   reçoit leurs pages et vérifie que chaque information citée y figure. */
const GRILLES_SVT = {
  svt_reponse: {
    nom: "Réponse courte ou QCM",
    criteres: [
      { id: "valeur", libelle: "Réponse juste (bonne proposition, bon nom, bonne association)", pct: 100, valeur: true, part: true,
        aide: "plusieurs éléments demandés (QCM de l'annexe, associations, « les deux réponses correctes », « nommer… et… ») : obtenu = part des éléments justes (1 = tous, 2 sur 3 = 0.67, 0 = aucun)." },
    ],
    regles: [
      "Aucune justification n'est exigée, sauf si l'énoncé en demande une.",
      "Pour un item de QCM, plusieurs cases cochées quand une seule est attendue : cet item est faux. Plus de propositions recopiées que demandé : seules les justes comptent, et chaque proposition fausse annule une proposition juste.",
    ],
    plafonds: {},
  },
  svt_choix_justifie: {
    nom: "Choix justifié",
    criteres: [
      { id: "choix", libelle: "Bon choix (proposition, schéma, courbe, hypothèse, période)", pct: 40, valeur: true },
      { id: "informations", libelle: "Informations prélevées dans le document, chiffrées si le document l'est", pct: 35,
        aide: "s'il en faut deux, chacune compte pour moitié. Une information qui ne figure pas dans le document ne compte pas. Sans_objet si l'énoncé ne demande aucune justification." },
      { id: "lien", libelle: "Lien explicite entre ces informations et le choix", pct: 25,
        aide: "sans_objet si l'énoncé ne demande aucune justification." },
    ],
    regles: [
      "Un mauvais choix vaut 0 sur toute la question : une justification ne rattrape pas une conclusion fausse.",
    ],
    plafonds: {
      sans_justification: { pct: 40, libelle: "Bon choix sans justification alors qu'elle est demandée" },
    },
  },
  svt_extraction: {
    nom: "Relevé d'informations",
    criteres: [
      { id: "information", libelle: "Bonne information, prise au bon endroit du document", pct: 50, valeur: true,
        aide: "plusieurs informations demandées (« pour chacune des pratiques ») : obtenu = part des justes." },
      { id: "chiffres",    libelle: "Valeurs chiffrées exactes, avec leur unité", pct: 30,
        aide: "lecture à une demi-graduation près. Sans_objet si l'énoncé ne demande pas de chiffres et que le document n'en donne pas." },
      { id: "reponse",     libelle: "Phrase qui répond à la question posée", pct: 20 },
    ],
    regles: [
      "Une information prise dans le mauvais document ou sur la mauvaise courbe ne compte pas : toute la question vaut alors 0.",
    ],
    plafonds: {},
  },
  svt_comparaison: {
    nom: "Comparaison",
    criteres: [
      { id: "situations", libelle: "Les deux situations sont décrites", pct: 30 },
      { id: "chiffres",   libelle: "Données chiffrées du document, avec leur unité", pct: 30,
        aide: "sans_objet si le document ne donne aucune valeur." },
      { id: "comparaison", libelle: "Comparaison explicite : « plus que », « moins que », « 3 fois plus », écart calculé", pct: 40, valeur: true,
        aide: "si l'énoncé demande aussi d'en tirer une conséquence (« afin d'indiquer les effets… »), elle compte ici pour moitié." },
    ],
    regles: [],
    plafonds: {
      juxtaposition: { pct: 50, libelle: "Deux descriptions côte à côte, sans mot de comparaison" },
    },
  },
  svt_explication: {
    nom: "Explication à partir de documents",
    criteres: [
      { id: "informations", libelle: "Informations utiles prélevées dans le ou les documents cités", pct: 30,
        aide: "chaque document cité par l'énoncé doit être exploité ; un document oublié : obtenu 0.5 au plus." },
      { id: "connaissances", libelle: "Connaissances du cours mobilisées", pct: 20,
        aide: "sans_objet si l'énoncé ne demande pas les connaissances." },
      { id: "raisonnement", libelle: "Enchaînement des causes et des conséquences (« donc », « ce qui entraîne »)", pct: 40, valeur: true },
      { id: "conclusion",  libelle: "Conclusion qui répond à la question posée", pct: 10 },
    ],
    regles: [
      "Une information recopiée mot pour mot sans être interprétée compte dans « informations », pas dans « raisonnement ».",
    ],
    plafonds: {
      paraphrase:     { pct: 40, libelle: "Documents paraphrasés sans aucun lien logique" },
      sans_documents: { pct: 40, libelle: "Réponse de cours seule, sans exploiter les documents demandés" },
    },
  },
  svt_synthese: {
    nom: "Synthèse de l'ensemble des documents",
    criteres: [
      { id: "niveau", libelle: "Niveau de maîtrise de la synthèse", pct: 100, valeur: true, quarts: true,
        aide: "0 = rien d'exploitable ; 0.25 = insuffisant (quelques informations relevées, sans lien) ; 0.5 = fragile (une partie des documents exploitée, explication amorcée) ; 0.75 = satisfaisant (presque tous les documents exploités, enchaînement logique, un manque ou une imprécision) ; 1 = très satisfaisant (tous les documents utiles exploités, connaissances ajoutées si demandées, enchaînement complet, conclusion qui répond au problème)." },
    ],
    regles: [
      "Un document utile oublié interdit le niveau 1. Une information qui ne figure pas dans les documents ni dans le cours ne compte pas.",
      "Dans le commentaire, dis quels documents ont été bien exploités et ce qui manque pour le niveau suivant.",
      "Toute démarche juste, même incomplète, vaut au moins 0.5.",
    ],
    plafonds: {},
  },
  svt_demarche: {
    nom: "Démarche expérimentale",
    criteres: [
      { id: "facteur",   libelle: "Facteur testé bien identifié", pct: 30 },
      { id: "variable",  libelle: "Un seul facteur varie, avec un témoin ; répétition des mesures si demandée", pct: 30,
        aide: "l'intérêt de plusieurs individus ou lots : limiter l'effet des variations individuelles, rendre le résultat fiable." },
      { id: "choix",     libelle: "Bonne expérience choisie ou protocole cohérent", pct: 20, valeur: true },
      { id: "resultat",  libelle: "Résultat attendu si l'hypothèse est juste", pct: 20,
        aide: "sans_objet si l'énoncé ne le demande pas." },
    ],
    regles: [],
    plafonds: {},
  },
  svt_argumentation: {
    nom: "Argumentation, propositions",
    criteres: [
      { id: "propositions",   libelle: "Propositions ou position pertinentes", pct: 40, valeur: true,
        aide: "s'il en faut plusieurs, chacune compte pour une part." },
      { id: "justifications", libelle: "Chacune justifiée par un document ou une connaissance", pct: 40 },
      { id: "aspects",        libelle: "Tous les aspects demandés traités (avantages et inconvénients, « à la fois… et… »)", pct: 20,
        aide: "si l'énoncé ne demande qu'un aspect, ce critère juge la clarté de la conclusion." },
    ],
    regles: [],
    plafonds: {
      sans_justification: { pct: 40, libelle: "Propositions sans aucune justification" },
    },
  },
};
Object.assign(GRILLES, GRILLES_SVT);
/* ── GRILLES DE TECHNOLOGIE (brevet) ──────────────────────────────── */
const GRILLES_TECHNO = {
  techno_reponse: {
    nom: "Réponse courte ou association",
    criteres: [
      { id: "valeur", libelle: "Réponse juste (bonne association, bonne valeur, bon élément)", pct: 100, valeur: true, part: true,
        aide: "plusieurs éléments demandés (associations, « l'autonomie puis les mesures de sécurité ») : obtenu = part des éléments justes." },
    ],
    regles: ["Aucune justification n'est exigée, sauf si l'énoncé en demande une."],
    plafonds: {},
  },
  techno_fonctionnel: {
    nom: "Analyse fonctionnelle",
    criteres: [
      { id: "elements", libelle: "Éléments justes : besoin, fonctions, solutions techniques, blocs, flux", pct: 70, valeur: true, quarts: true,
        aide: "obtenu = part des cases bien remplies, au quart près. Le besoin dit à qui le produit rend service, sur quoi il agit et dans quel but ; un besoin qui décrit le produit (« c'est un robot ») ne compte pas." },
      { id: "vocabulaire", libelle: "Vocabulaire juste : fonction = verbe à l'infinitif, solution technique = composant", pct: 30,
        aide: "« capter la luminosité » est une fonction, « capteur de luminosité » une solution. Inverser les deux coûte ce critère." },
    ],
    regles: [],
    plafonds: {},
  },
  techno_chaine: {
    nom: "Chaîne d'énergie ou d'information",
    criteres: [
      { id: "fonctions",  libelle: "Fonctions des blocs : alimenter, distribuer, convertir, transmettre / acquérir, traiter, communiquer", pct: 40 },
      { id: "composants", libelle: "Composants à la bonne place dans la chaîne", pct: 40, valeur: true },
      { id: "flux",       libelle: "Formes d'énergie ou flux justes (électrique, mécanique, lumineuse ; ordre, information)", pct: 20,
        aide: "sans_objet si la question ne les demande pas." },
    ],
    regles: ["Confondre chaîne d'énergie et chaîne d'information coûte le critère concerné. Obtenu de chaque critère = part des éléments justes."],
    plafonds: {},
  },
  techno_calcul: {
    nom: "Calcul et vérification d'une exigence",
    criteres: [
      { id: "relation",    libelle: "Relation adaptée (E = P × t, capacité = I × t, Wh = Ah × V, t = d / v…)", pct: 25 },
      { id: "conversions", libelle: "Conversions (min en h, mAh en Ah, Wh et Ah…)", pct: 20,
        aide: "sans_objet si aucune conversion n'est utile." },
      { id: "application", libelle: "Application numérique juste", pct: 25 },
      { id: "resultat",    libelle: "Résultat avec son unité", pct: 15, valeur: true },
      { id: "conclusion",  libelle: "Conclusion par rapport à l'exigence ou au choix demandé", pct: 15,
        aide: "« la batterie B suffit », « l'autonomie de 12 h est respectée ». Sans_objet si l'énoncé ne demande qu'une valeur." },
    ],
    regles: ["Erreur reportée : une erreur n'est pénalisée qu'une fois ; une conclusion cohérente avec un calcul faux est créditée."],
    plafonds: {
      relation_fausse: { pct: 25, libelle: "Relation fausse ou inversée" },
      sans_calcul:     { pct: 30, libelle: "Résultat ou choix donné sans aucun calcul alors qu'un calcul est demandé" },
    },
  },
  techno_programme: {
    nom: "Programme à compléter",
    criteres: [
      { id: "elements",  libelle: "Éléments attendus justes (blocs, conditions, valeurs)", pct: 70, valeur: true, quarts: true,
        aide: "obtenu = part des éléments justes, au quart près : 4 sur 5 = 0.75, 3 sur 5 = 0.5. Un bloc équivalent (même effet) est accepté." },
      { id: "coherence", libelle: "Programme cohérent avec le fonctionnement décrit (ordre, boucle, temps, seuils)", pct: 30,
        aide: "si la question demande aussi un calcul (une durée à mettre dans le programme), il compte ici." },
    ],
    regles: ["Un programme différent du corrigé qui produit le même fonctionnement est juste."],
    plafonds: {},
  },
  techno_erreur: {
    nom: "Erreur de programme à corriger",
    criteres: [
      { id: "repere",     libelle: "Erreur repérée (bon bloc, bonne ligne)", pct: 50 },
      { id: "correction", libelle: "Correction juste, qui donne le fonctionnement attendu", pct: 50, valeur: true },
    ],
    regles: [],
    plafonds: {},
  },
  techno_choix_justifie: {
    nom: "Choix justifié",
    criteres: [
      { id: "choix",    libelle: "Bon choix (matériau, matériels, solution)", pct: 40, valeur: true,
        aide: "plusieurs éléments à choisir (« trois matériels ») : obtenu = part des bons choix." },
      { id: "criteres", libelle: "Critères tirés du document, chiffrés s'il y a des valeurs", pct: 40,
        aide: "masse, résistance, coût, portée… Une caractéristique absente du document ne compte pas. S'il faut « trois caractéristiques », chacune compte pour un tiers." },
      { id: "lien",     libelle: "Lien entre ces critères et le besoin ou le cahier des charges", pct: 20 },
    ],
    regles: [],
    plafonds: {
      sans_justification: { pct: 40, libelle: "Bon choix sans justification" },
    },
  },
  techno_codage: {
    nom: "Codage numérique",
    criteres: [
      { id: "valeur",  libelle: "Valeur juste (binaire ou décimale)", pct: 60, valeur: true,
        aide: "plusieurs valeurs demandées : obtenu = part des justes. Si l'énoncé demande aussi d'en déduire une conclusion (une alerte est-elle donnée ?), elle compte comme une valeur de plus, et doit être argumentée par la comparaison des valeurs." },
      { id: "methode", libelle: "Méthode visible : poids des bits (128, 64, 32…) ou divisions successives", pct: 40,
        aide: "sans_objet si la valeur se lit directement dans un tableau de correspondance." },
    ],
    regles: [],
    plafonds: {},
  },
  techno_argumentation: {
    nom: "Enjeux, usagers, besoin",
    criteres: [
      { id: "arguments", libelle: "Arguments pertinents, un par enjeu ou par élément demandé", pct: 40, valeur: true },
      { id: "appui",     libelle: "Appui sur le document, chiffré s'il y a des valeurs (calcul de coût compris)", pct: 40 },
      { id: "aspects",   libelle: "Tous les aspects demandés traités (économique et écologique, utilisateur et besoin)", pct: 20 },
    ],
    regles: [],
    plafonds: {
      sans_appui: { pct: 40, libelle: "Arguments sans aucun appui sur le document" },
    },
  },
};
Object.assign(GRILLES, GRILLES_TECHNO);
/* ── GRILLES D'HISTOIRE-GÉOGRAPHIE ET D'EMC (brevet) ──────────────── */
const GRILLES_HG = {
  hg_releve: {
    nom: "Relever, citer, nommer",
    criteres: [
      { id: "valeur", libelle: "Éléments justes (relevés, cités, nommés ou identifiés)", pct: 100, valeur: true, part: true,
        aide: "plusieurs éléments demandés : obtenu = part des éléments justes (1 sur 2 = 0.5). Avec « relevez », l'élément doit venir du document : citation exacte ou reformulation fidèle ; avec « recopiez », le passage exact est exigé." },
    ],
    regles: [
      "Une réponse courte suffit : aucune phrase n'est exigée.",
      "Des éléments en trop qui sont faux annulent autant d'éléments justes.",
    ],
    plafonds: {},
  },
  hg_presentation: {
    nom: "Présentation d'un document",
    criteres: [
      { id: "identification", libelle: "Identification : nature, auteur, date (ou source)", pct: 60, valeur: true,
        aide: "chacun des éléments demandés compte pour une part." },
      { id: "contexte", libelle: "Contexte historique ou géographique en une phrase", pct: 40,
        aide: "« la guerre froide », « l'après-guerre en Europe », « la crise des années 1930 ». Une paraphrase du contenu ne remplace pas le contexte. Sans_objet si l'énoncé ne demande pas le contexte." },
    ],
    regles: [],
    plafonds: {},
  },
  hg_description: {
    nom: "Description d'une image",
    criteres: [
      { id: "elements", libelle: "Éléments visibles décrits : personnages, lieu, objets, texte de l'affiche", pct: 60, valeur: true },
      { id: "sens",     libelle: "Sens du document : message, ce qui est dénoncé, montré ou mis en valeur", pct: 40,
        aide: "sans_objet si la question demande seulement d'identifier ou de décrire." },
    ],
    regles: [],
    plafonds: {
      sans_interpretation: { pct: 60, libelle: "Description sans interprétation alors que la question en demande une" },
    },
  },
  hg_explication: {
    nom: "Expliquer, montrer, justifier",
    criteres: [
      { id: "idee",   libelle: "Idée juste qui répond à la question", pct: 40, valeur: true },
      { id: "appui",  libelle: "Appui sur le document : citation ou information précise", pct: 40,
        aide: "s'il faut deux éléments, chacun compte pour moitié. Une information qui ne figure pas dans le document ne compte pas ici." },
      { id: "connaissance", libelle: "Connaissance du cours ou mise en relation explicite avec la question", pct: 20,
        aide: "notion, date, acteur, valeur. Sans_objet si l'énoncé dit seulement « à partir du document » et que l'appui suffit." },
    ],
    regles: [],
    plafonds: {
      paraphrase:     { pct: 40, libelle: "Document paraphrasé sans explication" },
      sans_document:  { pct: 50, libelle: "Réponse de cours sans le document demandé" },
    },
  },
  hg_synthese: {
    nom: "Synthèse : documents et connaissances",
    criteres: [
      { id: "idees",         libelle: "Idées principales qui répondent à la consigne, tous ses aspects traités", pct: 40, valeur: true },
      { id: "documents",     libelle: "Documents exploités (informations tirées de chacun, sans recopier)", pct: 30 },
      { id: "connaissances", libelle: "Connaissances personnelles : dates, acteurs, exemples, notions absents des documents", pct: 30 },
    ],
    regles: [],
    plafonds: {
      sans_connaissances: { pct: 60, libelle: "Aucune connaissance personnelle" },
      sans_documents:     { pct: 60, libelle: "Les documents ne sont pas utilisés" },
    },
  },
  hg_developpement: {
    nom: "Développement construit",
    criteres: [
      { id: "sujet",         libelle: "Sujet compris et toutes ses parties traitées", pct: 25 },
      { id: "connaissances", libelle: "Connaissances exactes et précises : dates, lieux, acteurs, exemples, notions", pct: 40, valeur: true, quarts: true,
        aide: "une erreur de fait grave (anachronisme, confusion d'acteurs ou de régimes) coûte une part de ce critère." },
      { id: "organisation",  libelle: "Organisation : introduction, paragraphes, connecteurs, conclusion", pct: 25 },
      { id: "redaction",     libelle: "Texte entièrement rédigé, en phrases, à la longueur demandée", pct: 10 },
    ],
    regles: [
      "L'orthographe ne compte que dans « rédaction », et seulement si elle gêne la compréhension.",
    ],
    plafonds: {
      non_redige: { pct: 50, libelle: "Plan, liste ou notes non rédigés" },
      hors_sujet: { pct: 25, libelle: "Développement largement hors sujet" },
    },
  },
  hg_reperes: {
    nom: "Repères sur une frise ou une carte",
    criteres: [
      { id: "reperes", libelle: "Repères justes : dates, périodes, lieux, espaces, éléments de légende", pct: 100, valeur: true, part: true,
        aide: "obtenu = part des repères demandés qui sont justes et bien placés. Un nom propre mal orthographié mais reconnaissable est accepté. Un repère placé sur la carte compte s'il est à peu près au bon endroit." },
    ],
    regles: [],
    plafonds: {},
  },
  emc_valeur: {
    nom: "Valeur ou symbole justifié",
    criteres: [
      { id: "valeur",        libelle: "Valeur ou symbole pertinent", pct: 40, valeur: true },
      { id: "justification", libelle: "Justification appuyée sur le document ou la situation", pct: 60,
        aide: "sans_objet si l'énoncé ne demande aucune justification." },
    ],
    regles: [],
    plafonds: {
      sans_justification: { pct: 40, libelle: "Valeur sans justification alors qu'elle est demandée" },
    },
  },
  emc_redaction: {
    nom: "Production écrite (EMC)",
    criteres: [
      { id: "consigne",     libelle: "Consigne traitée en entier (tous les éléments demandés)", pct: 30 },
      { id: "arguments",    libelle: "Arguments et notions de l'EMC : valeurs, droits, institutions, engagement", pct: 40, valeur: true, quarts: true },
      { id: "forme",        libelle: "Forme demandée respectée : lettre, discours, article, présentation", pct: 15 },
      { id: "organisation", libelle: "Organisation et longueur demandée", pct: 15 },
    ],
    regles: [
      "La production est personnelle : toute idée pertinente est acceptée, même absente du corrigé.",
    ],
    plafonds: {
      hors_sujet: { pct: 25, libelle: "Production sans rapport avec la consigne" },
    },
  },
};
Object.assign(GRILLES, GRILLES_HG);
/* ── GRILLES DE FRANÇAIS (brevet) ──────────────────────────────────
   La dictée (fr_dictee) n'a pas de grille : elle est indisponible pour
   l'instant, ni corrigée ni comptée. */
const GRILLES_FR = {
  fr_reperage: {
    nom: "Repérer, identifier, relever",
    criteres: [
      { id: "valeur", libelle: "Éléments justes (titres, mots relevés, personnages, lieux, réponses identifiées)", pct: 100, valeur: true, part: true,
        aide: "obtenu = part des éléments attendus qui sont justes (3 titres justes sur 4 = 0.75). Quand le sujet donne les points de chaque sous-question, pondère par ces points. Un titre ou une reformulation juste, même formulé autrement que le corrigé, est accepté." },
    ],
    regles: [
      "Toute formulation qui montre la bonne compréhension est acceptée : le corrigé n'est pas la seule réponse possible.",
      "Une citation demandée doit être exacte et venir du passage indiqué (lignes).",
    ],
    plafonds: {},
  },
  fr_justification: {
    nom: "Réponse justifiée par le texte",
    criteres: [
      { id: "reponse",   libelle: "Réponse juste à la question posée", pct: 50,
        aide: "plusieurs éléments demandés : 1 si tous sont justes, 0.5 si une partie." },
      { id: "citations", libelle: "Citations ou références au texte qui justifient la réponse", pct: 50, part: true,
        aide: "obtenu = part des citations demandées qui sont exactes ET pertinentes (1 sur 2 = 0.5). Une citation doit être recopiée entre guillemets ou désignée précisément (lignes) ; une paraphrase vague ne compte pas." },
    ],
    regles: [
      "Si la réponse est fausse, les citations ne rapportent rien.",
      "Une citation qui ne prouve pas la réponse (hors sujet, mal choisie) ne compte pas.",
    ],
    plafonds: {
      sans_citation: { pct: 50, libelle: "Aucune citation alors que la consigne en demande" },
    },
  },
  fr_procede: {
    nom: "Procédé d'écriture",
    criteres: [
      { id: "identification", libelle: "Procédé nommé avec le terme exact (comparaison, métaphore, énumération, gradation, répétition, anaphore, champ lexical, ponctuation expressive, discours direct, point de vue…)", pct: 35 },
      { id: "citation",       libelle: "Citation qui illustre précisément ce procédé", pct: 30 },
      { id: "effet",          libelle: "Effet produit expliqué et relié à la question", pct: 35,
        aide: "1 si l'effet est précis et relié au sens (« la gradation montre que la peur grandit ») ; 0.5 si l'effet est vague (« ça rend le texte vivant »)." },
    ],
    regles: [
      "Plusieurs procédés demandés : juge chaque critère sur l'ensemble (2 procédés sur 2 nommés = 1, 1 sur 2 = 0.5).",
      "Un procédé mal nommé mais dont l'élève décrit correctement le fonctionnement : identification 0.5.",
    ],
    plafonds: {
      sans_effet: { pct: 60, libelle: "Procédé nommé et cité, mais aucun effet expliqué" },
    },
  },
  fr_interpretation: {
    nom: "Interprétation développée",
    criteres: [
      { id: "idees",       libelle: "Idées pertinentes qui répondent à la question", pct: 40, valeur: true, quarts: true,
        aide: "au plus près de la part des éléments attendus présents (2 éléments sur 2 = 1 ; 1 sur 2 = 0.5). Toute interprétation juste et défendable est acceptée, même absente du corrigé." },
      { id: "appui",       libelle: "Appui précis sur le texte : citations, lignes, procédés", pct: 40,
        aide: "1 si chaque idée est appuyée sur le texte ; 0.5 si une partie seulement." },
      { id: "redaction",   libelle: "Réponse rédigée et organisée (phrases complètes, liens logiques)", pct: 20 },
    ],
    regles: [
      "Une réponse personnelle (« selon vous ») est acceptée dès qu'elle est justifiée par le texte.",
    ],
    plafonds: {
      paraphrase:  { pct: 40, libelle: "Réponse qui raconte ou recopie le texte sans l'interpréter" },
      sans_appui:  { pct: 50, libelle: "Aucun appui sur le texte" },
    },
  },
  fr_texte_image: {
    nom: "Texte et image",
    criteres: [
      { id: "image", libelle: "Analyse précise de l'image : éléments visibles, composition, cadrage, couleurs, lumière, personnages, expressions", pct: 40 },
      { id: "lien",  libelle: "Lien explicite avec le texte : ressemblances ou différences, appuyées sur le texte", pct: 40, valeur: true,
        aide: "plusieurs éléments de comparaison demandés : 1 si tous, 0.5 si une partie." },
      { id: "justification", libelle: "Réponse justifiée et rédigée (avis argumenté quand la question le demande)", pct: 20 },
    ],
    regles: [
      "L'image est jointe : vérifie que chaque élément que l'élève y voit y figure vraiment.",
      "Un avis (« bonne illustration ou non ») est libre : seule sa justification est notée.",
    ],
    plafonds: {
      sans_lien:   { pct: 50, libelle: "Image décrite sans lien avec le texte" },
      sans_image:  { pct: 50, libelle: "Réponse qui ne s'appuie pas sur l'image" },
    },
  },
  fr_grammaire: {
    nom: "Grammaire",
    criteres: [
      { id: "valeur", libelle: "Réponses grammaticales justes (classe, fonction, temps, mode, valeur, propositions, accord, manipulation)", pct: 100, valeur: true, part: true,
        aide: "obtenu = part des éléments attendus qui sont justes, pondérée par les points de chaque sous-question quand le sujet les donne (a) 1 point juste et b) 2 points faux sur 3 = 0.33). Une justification ou une manipulation demandée est un élément à part entière." },
    ],
    regles: [
      "Le vocabulaire grammatical doit être exact. Les équivalents usuels sont acceptés : « nature » pour « classe », « COD » pour « complément d'objet direct », « CC de temps » pour « complément circonstanciel de temps ».",
      "Une identification juste avec une justification fausse : seule l'identification compte.",
      "Recopier une phrase ou un passage demandé : une faute de copie qui change la grammaire fait perdre l'élément concerné.",
    ],
    plafonds: {},
  },
  fr_lexique: {
    nom: "Lexique : formation, sens, famille de mots",
    criteres: [
      { id: "valeur", libelle: "Éléments justes : préfixe, radical, suffixe, sens en contexte, mots de la même famille, synonyme", pct: 100, valeur: true, part: true,
        aide: "obtenu = part des éléments attendus qui sont justes, pondérée par les points de chaque sous-question quand le sujet les donne. Un sens juste formulé autrement que le corrigé est accepté ; un mot de la même famille doit partager le radical (pas un synonyme)." },
    ],
    regles: [
      "Le sens demandé est celui du mot dans le texte : un sens juste dans l'absolu mais faux dans le contexte ne compte pas.",
    ],
    plafonds: {},
  },
  fr_reecriture: {
    nom: "Réécriture",
    criteres: [
      { id: "transformations", libelle: "Transformations attendues réussies (pronoms, verbes, accords, déterminants)", pct: 85, valeur: true, part: true,
        aide: "compte une à une les transformations listées dans le corrigé : obtenu = part de celles qui sont justes et bien orthographiées (9 sur 12 = 0.75)." },
      { id: "copie", libelle: "Reste du passage recopié sans erreur", pct: 15,
        aide: "1 sans erreur nouvelle ; 0.5 pour une ou deux erreurs de copie (mot oublié, faute d'orthographe sur un mot inchangé) ; 0 au-delà." },
    ],
    regles: [
      "Une transformation en trop qui est fausse (mot qui ne devait pas changer et qui a changé) annule une transformation juste.",
      "Un passage incomplet : les transformations du morceau manquant comptent fausses.",
    ],
    plafonds: {},
  },
  fr_redaction: {
    nom: "Rédaction (sujet au choix)",
    criteres: [
      { id: "consigne", libelle: "Sujet choisi traité et respecté : forme imposée, point de vue, éléments demandés, question posée", pct: 20,
        aide: "identifie d'abord le sujet choisi (imagination ou réflexion) et juge-le seul. 1 si toutes les contraintes sont respectées, 0.5 si une manque." },
      { id: "contenu", libelle: "Contenu : richesse du récit (imagination) ou qualité des arguments (réflexion)", pct: 30, quarts: true,
        aide: "quatre points vérifiables, 0.25 chacun, à prouver par une citation de la copie dans le commentaire (sans citation, le point n'est pas accordé). IMAGINATION : 1) cadre installé (qui, où, quand) et cohérent avec le texte étudié ; 2) une histoire qui avance (départ, événement ou tension, péripétie, vraie fin) ; 3) un récit développé : au moins deux parmi description avec sensations, sentiments ou pensées du personnage, dialogue ou paroles rapportées ; 4) une écriture travaillée : vocabulaire précis et varié et au moins un effet (comparaison, gradation, suspense, procédé du texte étudié). RÉFLEXION : 1) un argument clair qui répond à la question ; 2) un deuxième argument distinct ; 3) des exemples précis, dont au moins une référence à une lecture, une œuvre ou un fait ; 4) une réflexion nuancée (autre point de vue, limite) ou une prise de position justifiée." },
      { id: "organisation", libelle: "Organisation et cohérence : paragraphes, enchaînements, introduction et conclusion (réflexion), progression claire (récit)", pct: 15 },
      { id: "langue", libelle: "Maîtrise de la langue", pct: 35, quarts: true,
        aide: "quatre points, 0.25 chacun : 1) phrases correctement construites ; 2) orthographe grammaticale (accords, conjugaison) ; 3) orthographe lexicale et vocabulaire juste ; 4) ponctuation et temps du récit ou du discours maîtrisés. Un point est acquis si les erreurs sont rares (au plus une environ toutes les cinquante mots) ; il ne l'est pas si elles sont fréquentes." },
    ],
    regles: [
      "La rédaction est personnelle : la copie modèle n'en est qu'une possibilité. Ne pénalise ni l'originalité ni un choix d'histoire ou d'arguments différent.",
      "Un même défaut n'est pénalisé qu'une fois : la forme imposée relève de « consigne », les fautes de « langue », la richesse de « contenu ».",
      "Longueur : 35 lignes manuscrites demandées représentent environ 300 mots au clavier.",
    ],
    plafonds: {
      hors_sujet:      { pct: 25, libelle: "Texte sans rapport avec les deux sujets proposés" },
      trop_court:      { pct: 50, libelle: "Texte de moins de la moitié de la longueur demandée (moins d'environ 150 mots)" },
      un_seul_argument:{ pct: 60, libelle: "Sujet de réflexion traité avec un seul argument" },
    },
  },
};
Object.assign(GRILLES, GRILLES_FR);
const PROPRE_MATIERE = id => !!(GRILLES_PC[id] || GRILLES_SVT[id] || GRILLES_TECHNO[id] || GRILLES_HG[id] || GRILLES_FR[id] || id === "fr_dictee");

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
  return !!(exercise && ((exercise.type === "construction" && exercise.nature === "geo") || exercise.type === "pc_schema" || exercise.type === "fr_dictee"));
}

/* L'identifiant de la grille qui s'applique, ou null (correction globale). */
function idGrille(exercise) {
  if (!exercise) return null;
  const mat = String(exercise.matiere || "mathematiques");
  if (mat === "physique-chimie") return GRILLES_PC[exercise.type] ? exercise.type : null;
  if (mat === "svt") return GRILLES_SVT[exercise.type] ? exercise.type : null;
  if (mat === "technologie") return GRILLES_TECHNO[exercise.type] ? exercise.type : null;
  if (mat === "histoire" || mat === "geographie") return GRILLES_HG[exercise.type] ? exercise.type : null;
  if (mat === "francais") return GRILLES_FR[exercise.type] ? exercise.type : null;
  if (mat !== "mathematiques" && mat !== "maths") return null;
  if (PROPRE_MATIERE(exercise.type)) return null;
  const id = exercise.type === "construction" ? GRILLE_CONSTRUCTION[exercise.nature]
    : exercise.type === "programme" ? (GRILLE_PROGRAMME[exercise.nature] || "programme")
    : exercise.type;
  return id && GRILLES[id] ? id : null;
}

/* La grille qui s'applique à une question, ou null (correction globale). */
function grillePour(exercise) {
  const id = idGrille(exercise);
  if (exercise && exercise.initiative && !PROPRE_MATIERE(exercise.type)) {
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
  "sans_objet" = le critère ne s'applique pas à cette question (il est alors compté comme acquis).${g.criteres.some(c => c.quarts) ? "\n  Pour " + g.criteres.filter(c => c.quarts).map(c => "« " + c.id + " »").join(" et ") + ", utilise l'échelle 0, 0.25, 0.5, 0.75, 1 (au plus près de la part réussie)." : ""}
${g.regles.map(r => "· " + r).join("\n")}${plaf ? `
Plafonds (au plus UN, le plus sévère qui s'applique ; null sinon) :
${plaf}` : ""}
Une réponse vide, hors sujet ou recopiée de l'énoncé : tous les critères à 0.`;
}

/* Le fragment de format JSON à ajouter à la réponse attendue. */
function formatGrille(g) {
  return `  "criteres": [${g.criteres.map(c => `{"id": "${c.id}", "obtenu": ${c.part ? "part des éléments justes, de 0 à 1 (2 sur 3 = 0.67)" : c.quarts ? "1 | 0.75 | 0.5 | 0.25 | 0" : '1 | 0.5 | 0 | "sans_objet"'}, "commentaire": "une phrase courte, adressée à l'élève"}`).join(", ")}],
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
    /* « part » : part exacte des éléments justes (2 sur 3 = 0.67) ; « quarts » : au quart près ; sinon au demi. */
    obtenu = Math.max(0, Math.min(1, c.part ? Math.round(obtenu * 100) / 100 : c.quarts ? Math.round(obtenu * 4) / 4 : Math.round(obtenu * 2) / 2));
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

  /* Lecture de document : une valeur prise dans la mauvaise source ne vaut rien. */
  if ((typeId === "pc_lecture" || typeId === "svt_extraction") && lignes[0].obtenu === 0 && !vides) {
    lignes.forEach(l => { if (!l.sans_objet) { l.obtenu = 0; l.statut = "non"; } l.points = 0; });
    pct = 0;
    regle = "Information prise dans la mauvaise source : elle ne compte pas.";
  }
  /* Réponse justifiée (français) : des citations n'appuient pas une réponse fausse. */
  if (typeId === "fr_justification" && lignes[0].obtenu === 0 && !vides) {
    lignes.forEach(l => { if (!l.sans_objet) { l.obtenu = 0; l.statut = "non"; } l.points = 0; });
    pct = 0;
    regle = "Réponse fausse : les citations ne peuvent pas la justifier.";
  }
  /* Choix justifié : un mauvais choix ne se rattrape pas par la justification. */
  if (typeId === "svt_choix_justifie" && lignes[0].obtenu === 0 && !vides) {
    lignes.forEach(l => { if (!l.sans_objet) { l.obtenu = 0; l.statut = "non"; } l.points = 0; });
    pct = 0;
    regle = "Mauvais choix : la justification ne peut pas le rattraper.";
  }

  /* Plafond éventuel. */
  let plafond = null;
  const p = parsed.plafond && g.plafonds[parsed.plafond];
  if (p && pct > p.pct) { plafond = { id: parsed.plafond, libelle: p.libelle, pct: p.pct }; pct = p.pct; }

  let brute = bareme * pct / 100;
  /* Calcul de physique-chimie sur 1 point ou moins : deux blocs, la démarche
     (relation, grandeurs, calcul) puis le résultat avec son unité. */
  if (typeId === "pc_calcul" && bareme <= 1 && !plafond) {
    const dem = (lignes[0].obtenu * 30 + lignes[1].obtenu * 20 + lignes[2].obtenu * 25) / 75;
    brute = bareme * ((dem >= 0.75 ? 0.5 : 0) + (lignes[3].obtenu >= 1 ? 0.5 : 0));
  }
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

module.exports = { GRILLES, GRILLES_PC, GRILLES_SVT, GRILLES_TECHNO, GRILLES_HG, GRILLES_FR, grillePour, idGrille, constructionBloquee, consigneGrille, formatGrille, appliquerGrille };
