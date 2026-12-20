/* ═══════════════════════════════════════════════════════════════════════
   ANNALES : l'énoncé de la question découpé dans le PDF officiel
   public/annales-zones/<id>.json donne, pour chaque sujet, la position des
   exercices et des questions dans le PDF (page, haut, bas, en points PDF).
     · exercice à questions indépendantes (QCM, automatismes…) : on montre
       la question seule ;
     · exercice dont les questions s'enchaînent : on montre l'exercice entier
       (énoncé commun, figures, questions précédentes), la question à traiter
       surlignée, et on fait défiler jusqu'à elle.
   Le rendu se fait dans le navigateur avec pdf.js, depuis le PDF déjà en
   ligne : aucune image à stocker.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";
  const ZONES = {};      /* id → données de zones (ou null) */
  const DOCS = {};       /* url → promesse du document pdf.js */
  const PAGES = {};      /* url|page → promesse d'un canvas de la page rendue */
  const ECHELLE = 2.2;   /* résolution de rendu (≈ 160 dpi) */

  async function charger(a) {
    if (!a || a.test || !a.id) return null;
    const id = Number(a.id);
    if (id in ZONES) return ZONES[id];
    let z = null;
    try {
      const m = String(a.image_url || "").match(/annales-pdf\/((?:pc|svt|techno|fr|hg)-[\w-]+)\.pdf$/i);
      const r = await fetch("/annales-zones/" + (m ? m[1] : id) + ".json");
      if (r.ok) z = await r.json();
    } catch (e) { z = null; }
    /* le fichier doit correspondre au PDF actuellement publié */
    if (z && a.image_url && z.pdf !== String(a.image_url).replace(/^\//, "")) z = null;
    ZONES[id] = z;
    return z;
  }

  function doc(url) {
    if (!DOCS[url]) DOCS[url] = pdfjsLib.getDocument({ url, isEvalSupported: false }).promise;
    return DOCS[url];
  }
  function page(url, n) {
    const k = url + "|" + n;
    if (!PAGES[k]) PAGES[k] = doc(url).then(d => d.getPage(n + 1)).then(async pg => {
      const vp = pg.getViewport({ scale: ECHELLE });
      const c = document.createElement("canvas");
      c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      return c;
    });
    return PAGES[k];
  }

  /* zone affichable pour la question n° zi : { morceaux, surligne, seule }
     mode de l'exercice (décidé à l'analyse du sujet) :
       q : questions indépendantes → consigne de l'exercice + la question ;
       p : parties indépendantes   → introduction + la partie de la question ;
       e : questions liées         → l'exercice entier. */
  /* morceaux qui se chevauchent (une figure partagée) : un seul morceau */
  function reunir(ms) {
    const out = [];
    ms.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(m => {
      const d = out[out.length - 1];
      const memeLargeur = d && (d.length >= 5) === (m.length >= 5) && (m.length < 5 || (d[3] === m[3] && d[4] === m[4]));
      if (d && d[0] === m[0] && memeLargeur && m[1] <= d[2] + 6) d[2] = Math.max(d[2], m[2]); else out.push(m.slice());
    });
    return out;
  }
  const hauteur = m => m.reduce((t, x) => t + x[2] - x[1], 0);
  function cible(z, zi) {
    const q = z && z.q && z.q[zi];
    if (!q || !z.ex[q.e]) return null;
    const ex = z.ex[q.e];
    const intro = ex.intro || [];
    /* question à sous-parties (5. a., 5. b.) : toute la question (énoncé
       commun, figure), la sous-question demandée surlignée */
    if (ex.mode === "q" && q.z && q.g) return { morceaux: reunir(intro.concat(q.g)), surligne: q.z, seule: true };
    if (ex.mode === "q" && q.z) {
      const i = intro;   /* consigne et documents communs, même longs */
      return { morceaux: reunir(i.concat(q.z)), surligne: i.length ? q.z : null, seule: true };
    }
    /* questions liées : l'énoncé de l'exercice, puis seulement la question
       demandée (ou son groupe : tout le « 2. » pour la question 2. b.) */
    if (q.v) return { morceaux: q.v, surligne: q.z, seule: false, vue: true };
    if (q.g && q.gk === "b") return { morceaux: q.g, surligne: q.z, seule: false };   /* bloc (problème rattaché à l'exercice) */
    if (ex.mode === "p" && q.g) {
      return { morceaux: intro.concat(q.g), surligne: q.z, seule: false, partie: true };
    }
    if (q.g) return { morceaux: q.g, surligne: q.z, seule: false };   /* bloc de l'exercice (problème rattaché) */
    return { morceaux: ex.z, surligne: q.z, seule: false };
  }

  function utilisable(z, zi) { return !!(window.pdfjsLib && cible(z, zi)); }

  /* Dessine la zone dans `hote` (un élément vide). */
  async function dessiner(hote, z, zi) {
    const c = cible(z, zi);
    if (!c || !hote) return false;
    const url = "/" + z.pdf.replace(/^\//, "");
    hote.innerHTML = `<div class="az-charge">Chargement de l'énoncé…</div>`;
    try {
      /* un morceau peut préciser sa largeur ([page, haut, bas, gauche, droite]) :
         question placée à côté de la figure d'une autre question */
      const bornesX = m => m.length >= 5 ? [m[3], m[4]] : z.x[String(m[0])];
      /* repère horizontal commun : un morceau étroit garde sa place sur la page */
      const X0 = Math.min.apply(null, c.morceaux.map(m => bornesX(m)[0]));
      const W = Math.max.apply(null, c.morceaux.map(m => bornesX(m)[1])) - X0;
      const toiles = [];
      for (const m of c.morceaux) {
        const [p, y0, y1] = m;
        const [x0, x1] = bornesX(m);
        const src = await page(url, p);
        const cv = document.createElement("canvas");
        cv.width = Math.round(W * ECHELLE);
        cv.height = Math.max(1, Math.round((y1 - y0) * ECHELLE));
        const g = cv.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
        g.drawImage(src, x0 * ECHELLE, y0 * ECHELLE, (x1 - x0) * ECHELLE, (y1 - y0) * ECHELLE,
          (x0 - X0) * ECHELLE, 0, (x1 - x0) * ECHELLE, (y1 - y0) * ECHELLE);
        /* la question à traiter, surlignée */
        let premier = null;
        (c.surligne || []).forEach(([sp, sy0, sy1]) => {
          if (sp !== p) return;
          const a = Math.max(y0, sy0), b = Math.min(y1, sy1);
          if (b <= a) return;
          const ya = (a - y0) * ECHELLE, h = (b - a) * ECHELLE;
          g.fillStyle = "rgba(214, 178, 72, 0.16)"; g.fillRect(0, ya, cv.width, h);
          g.fillStyle = "rgba(196, 150, 30, 0.95)"; g.fillRect(0, ya, 7, h);
          if (premier === null) premier = ya;
        });
        cv.className = "az-morceau";
        cv.dataset.cible = premier === null ? "" : String(premier / cv.height);
        toiles.push(cv);
      }
      hote.innerHTML = "";
      const cadre = document.createElement("div");
      cadre.className = "az-cadre" + (c.seule || c.vue ? " seule" : "");
      if (c.vue) {   /* note au-dessus, pas de défilement interne */
        const note = document.createElement("div");
        note.className = "az-note";
        note.textContent = "Énoncé de l'exercice, puis la question à traiter (surlignée).";
        hote.appendChild(note);
      }
      toiles.forEach(t => cadre.appendChild(t));
      hote.appendChild(cadre);
      if (!c.seule && !c.vue) {
        const note = document.createElement("div");
        note.className = "az-note";
        note.textContent = c.vue
          ? "Énoncé de l'exercice, puis la question à traiter (surlignée)."
          : c.partie
          ? "Les parties de cet exercice sont indépendantes : seule la partie de la question est affichée, la question à traiter est surlignée."
          : c.surligne
          ? "Les questions de cet exercice s'enchaînent : l'exercice entier est affiché, la question à traiter est surlignée."
          : "L'exercice entier est affiché.";
        hote.insertBefore(note, cadre);
        /* défile jusqu'à la question surlignée */
        requestAnimationFrame(() => {
          const t = toiles.find(x => x.dataset.cible !== "");
          if (!t) return;
          const y = t.offsetTop + parseFloat(t.dataset.cible) * t.clientHeight - 40;
          cadre.scrollTop = Math.max(0, y);
        });
      }
      return true;
    } catch (e) {
      console.error(e);
      hote.innerHTML = `<div class="az-charge">L'énoncé n'a pas pu être découpé : ouvre le sujet complet ci-dessous.</div>`;
      return false;
    }
  }

  /* ── Sujets à documents (sciences, français, histoire-géo) ──
     docs : blocs non-questions (documents, textes, énoncés, annexes) ;
     q[i].zp : la question seule ; q[i].choix : sujets au choix. */
  function aDocs(z, zi) {
    const q = z && z.q && z.q[zi];
    return !!(window.pdfjsLib && z && Array.isArray(z.docs) && q && Array.isArray(q.zp) && q.zp.length);
  }
  /* Dessine une liste de morceaux [page, haut, bas], empilés, sans surlignage. */
  async function peindre(hote, z, morceaux, message) {
    if (!hote) return false;
    if (!morceaux || !morceaux.length) { hote.innerHTML = ""; return false; }
    const url = "/" + z.pdf.replace(/^\//, "");
    const jeton = (hote._jeton = (hote._jeton || 0) + 1);
    hote.innerHTML = `<div class="az-charge">${message || "Chargement…"}</div>`;
    try {
      /* un morceau peut préciser sa largeur ([page, haut, bas, gauche, droite]) :
         mise en page sur deux colonnes */
      const bornesX = m => m.length >= 5 ? [m[3], m[4]] : (z.x[String(m[0])] || [20, 575]);
      const largeur = m => { const x = bornesX(m); return x[1] - x[0]; };
      const W = Math.max.apply(null, morceaux.map(largeur));
      const toiles = [];
      for (const m of morceaux) {
        const [p, y0, y1] = m;
        const [x0, x1] = bornesX(m);
        const src = await page(url, p);
        const cv = document.createElement("canvas");
        cv.width = Math.round(W * ECHELLE);
        cv.height = Math.max(1, Math.round((y1 - y0) * ECHELLE));
        const g = cv.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
        g.drawImage(src, x0 * ECHELLE, y0 * ECHELLE, (x1 - x0) * ECHELLE, (y1 - y0) * ECHELLE,
          0, 0, (x1 - x0) * ECHELLE, (y1 - y0) * ECHELLE);
        cv.className = "az-morceau";
        toiles.push(cv);
      }
      if (jeton !== hote._jeton) return false;      /* un autre dessin a pris la place */
      hote.innerHTML = "";
      const cadre = document.createElement("div");
      cadre.className = "az-cadre seule";
      toiles.forEach(t => cadre.appendChild(t));
      hote.appendChild(cadre);
      return true;
    } catch (e) {
      console.error(e);
      if (jeton === hote._jeton) hote.innerHTML = `<div class="az-charge">Ce passage n'a pas pu être affiché : ouvre le sujet complet.</div>`;
      return false;
    }
  }

  /* page rendue, pour les widgets qui dessinent eux-mêmes (annoter.js) */
  function toile(url, n) { return page(url, n).then(c => ({ canvas: c, echelle: ECHELLE })); }

  window.MB_ZONES = { charger, utilisable, dessiner, aDocs, peindre, toile };
})();
