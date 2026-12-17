/* ═══════════════════════════════════════════════════════════════
   POLYMATHES — matiere.js : la matière courante, partagée par tout le site.

   Le site était entièrement pensé pour les mathématiques. Plutôt que de
   dupliquer chaque page par matière, ce module introduit une dimension
   « matière » que toutes les pages consultent :

     · MB_MAT.id / .nom / .couleur   → la matière en cours
     · MB_MAT.lien("tree.html")      → un lien qui conserve la matière
     · MB_MAT.contenu()              → { themes, structure, arbre } de la matière
     · MB_MAT.etatVide(hôte, titre)  → panneau « rien ici pour l'instant »

   Les données de chaque matière s'enregistrent dans window.CONTENU_PAR_MATIERE
   (voir contenu.js pour les maths, contenu-physique-chimie.js pour la PC).

   Usage : <script src="matiere.js"></script> AVANT les scripts de la page.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  const DEFAUT = "mathematiques";
  const CLE    = "mb_matiere";

  /* Catalogue unique : matieres.html s'en sert pour ses boutons, et les
     autres pages pour afficher le nom et la couleur de la matière. */
  /* `accueil` : chaque matière ouvre sur sa propre page. Les matières
     scientifiques partagent l'interface sombre (app.html) ; le français
     (francais.html, qui ouvre son atelier), l'histoire (histoire.html) et
     la géographie (geographie.html) ont la leur, sur papier.
     humanites.html reste le gabarit des matières littéraires réduites à
     un sommaire. La SVT ouvre sur la plateforme de cours (medecine.html),
     qui lit le même paramètre ?matiere= et charge college/svt-college.js. */
  const MATIERES = [
    { id:"mathematiques",   nom:"Mathématiques",       icone:"📐", couleur:"#7ac8a0", ouverte:true,
      accueil:"app.html",
      desc:"Arbre des connaissances, cours animés, tutoriels, exercices et annales." },
    { id:"physique-chimie", nom:"Physique-Chimie",     icone:"🧪", couleur:"#7ab4c8", ouverte:true,
      accueil:"app.html",
      desc:"Matière, mouvements, énergie et signaux : cours, exercices et annales." },
    { id:"francais",        nom:"Français",            icone:"📖", couleur:"#a07ac8", ouverte:true,
      accueil:"francais.html",
      desc:"Cours, exercices, dictées corrigées, conjugueur et mémento." },
    { id:"histoire",        nom:"Histoire",            icone:"🏛️", couleur:"#c8a07a", ouverte:true,
      accueil:"histoire.html",
      desc:"Chaque période du programme : frises, fiches de révision et quiz, du collège au lycée." },
    { id:"geographie",      nom:"Géographie",          icone:"🌍", couleur:"#7a9ec8", ouverte:true,
      accueil:"geographie.html",
      desc:"Habiter la Terre, ressources, mondialisation et territoires." },
    { id:"anglais",         nom:"Anglais",             icone:"🗣️", couleur:"#c8b97a", ouverte:false,
      accueil:"app.html",
      desc:"Vocabulaire, grammaire et compréhension orale et écrite." },
    { id:"svt",             nom:"SVT",                 icone:"🧬", couleur:"#c87a9a", ouverte:true,
      accueil:"medecine.html",
      desc:"Tout le programme du collège, de la 6e à la 3e : cours, méthodes du brevet et QCM." },
    /* Technologie : sert aux sujets du brevet (épreuve de sciences) ; pas de
       carte dans la page des matières tant qu'elle n'a pas d'autre contenu. */
    { id:"technologie",     nom:"Technologie",         icone:"⚙️", couleur:"#8a9aae", ouverte:true,
      accueil:"app.html", cachee:true,
      desc:"Sujets de technologie du brevet." },
    { id:"sciences-industrielles", nom:"Sciences industrielles", icone:"⚙️", couleur:"#c8a07a", ouverte:false,
      accueil:"app.html",
      desc:"Analyser, modéliser et concevoir des systèmes techniques : mécanique, énergie, information." },
  ];

  /* Identifiants abandonnés, conservés pour ne casser ni les liens déjà
     partagés ni le choix mémorisé dans le navigateur. « Histoire-Géographie »
     ayant été scindée en deux matières, son ancien identifiant mène à
     l'Histoire — c'est elle qui hérite de la page et de son contenu. */
  const ANCIENS = { "histoire-geo": "histoire" };

  /* Matières qui ont leur propre plateforme (accueil hors app.html) et ne
     doivent pas devenir la matière « mémorisée » des pages app.html, arbre,
     exercices… : on ne les retient que si l'URL les demande explicitement. */
  const HORS_APP = ["svt"];

  /* ── Quelle matière ? l'URL prime, sinon le dernier choix, sinon maths ── */
  function resoudre() {
    let id = null, depuisUrl = false;
    try { id = new URLSearchParams(location.search).get("matiere"); depuisUrl = !!id; } catch (_) {}
    if (!id) { try { id = localStorage.getItem(CLE); } catch (_) {} }
    if (id && ANCIENS[id]) id = ANCIENS[id];
    if (!depuisUrl && HORS_APP.includes(id)) id = null;
    const m = MATIERES.find(x => x.id === id && x.ouverte);
    return m || MATIERES.find(x => x.id === DEFAUT);
  }

  const courante = resoudre();
  try { if (!HORS_APP.includes(courante.id)) localStorage.setItem(CLE, courante.id); } catch (_) {}

  /* ── Liens qui conservent la matière (le hash reste en fin d'URL) ── */
  function lien(href) {
    if (!href || /^(https?:|mailto:|#)/.test(href)) return href;
    if (courante.id === DEFAUT) return href;              // maths : URL propre
    const [base, hash] = String(href).split("#");
    const sep = base.includes("?") ? "&" : "?";
    return base + sep + "matiere=" + encodeURIComponent(courante.id) + (hash ? "#" + hash : "");
  }

  /* ── Contenu de la matière (thèmes, chapitres, arbre) ── */
  function registre() { return window.CONTENU_PAR_MATIERE || {}; }
  function contenu()  { return registre()[courante.id] || {}; }

  /* Les pages existantes lisent THEME_CONTENT et CHAPTER_STRUCTURE comme des
     variables globales. On les branche sur la matière courante via des
     accesseurs : le code appelant n'a pas besoin de changer, et l'ordre de
     chargement des fichiers de contenu n'a plus d'importance. */
  try {
    Object.defineProperty(window, "THEME_CONTENT", {
      configurable: true, get() { return contenu().themes || {}; }
    });
    Object.defineProperty(window, "CHAPTER_STRUCTURE", {
      configurable: true, get() { return contenu().structure || []; }
    });
  } catch (_) { /* propriété déjà définie : sans conséquence */ }

  /* ── Panneau « aucun contenu pour cette matière » ── */
  function etatVide(hote, titre, texte) {
    const el = typeof hote === "string" ? document.querySelector(hote) : hote;
    if (!el) return;
    el.innerHTML =
      `<div style="max-width:560px;margin:4rem auto;padding:2.2rem;text-align:center;
                   background:#111110;border:1px solid rgba(255,255,255,.13);
                   border-top:2px solid ${courante.couleur};border-radius:16px;">
         <div style="font-size:2rem;margin-bottom:.8rem">${courante.icone}</div>
         <div style="font-family:'Playfair Display',Georgia,serif;font-size:1.35rem;margin-bottom:.6rem">
           ${titre || "Rien ici pour l'instant"}
         </div>
         <p style="color:rgba(240,236,224,.55);font-size:.9rem;line-height:1.7">
           ${texte || ("Cette section n'a pas encore de contenu en " + courante.nom +
                       ". La structure est en place : le contenu viendra s'y ajouter.")}
         </p>
         <a href="${lien(courante.accueil || "app.html")}" style="display:inline-block;margin-top:1.4rem;color:${courante.couleur};
            font-size:.86rem;text-decoration:none">← Retour à l'accueil ${courante.nom}</a>
       </div>`;
  }

  window.MB_MAT = {
    id: courante.id, nom: courante.nom, icone: courante.icone,
    couleur: courante.couleur, accueil: courante.accueil || "app.html", defaut: DEFAUT,
    est(id) { return courante.id === id; },
    estMaths() { return courante.id === DEFAUT; },
    liste() { return MATIERES.filter(m => !m.cachee); },
    info(id) { return MATIERES.find(m => m.id === id) || null; },
    lien, contenu, etatVide,
    /* Réécrit tous les liens internes d'une page pour conserver la matière. */
    propager(racine) {
      if (courante.id === DEFAUT) return;
      (racine || document).querySelectorAll('a[href]').forEach(a => {
        const h = a.getAttribute("href");
        if (h && !/^(https?:|mailto:|#|javascript:)/.test(h) && !/matiere=/.test(h)) {
          a.setAttribute("href", lien(h));
        }
      });
    },
  };
})();
