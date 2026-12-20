/* ═══════════════════════════════════════════════════════════════════════════
   POLYMATHES — examen-widgets.js

   Installe un widget dans l'espace de réponse de la page EXAMEN (annales).

   Pourquoi ce fichier : le mécanisme `interactif` existait déjà, mais
   uniquement pour la banque d'exercices, sur la page de séance. La page
   Examen, elle, n'offrait qu'un textarea — un exercice demandant de compléter
   un tableau ou de placer des points n'avait aucun moyen d'être traité.

   Le contrat est celui des autres widgets : une question porte un champ
   `interactif` = { widget, …params, reponse }. S'il est absent, la page se
   comporte exactement comme avant. Le widget ne remplace jamais le brouillon
   sans raison : pour un tableau ou un axe, l'énoncé demande presque toujours
   aussi une justification rédigée.

   Usage : <script src="examen-widgets.js"></script> AVANT script.js.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  "use strict";

  /* Chaque widget : le module global qui le porte, l'installateur, et si le
     brouillon écrit reste utile à côté. */
  const WIDGETS = {
    tableau:     { mod: "MB_TABLEAU",     brouillon: true,
                   label: "Complète le tableau, puis rédige ta réponse",
                   seul: "Complète le tableau ci-dessus" },
    axe:         { mod: "MB_AXE",         brouillon: true,
                   label: "Place les points, puis rédige ta réponse",
                   seul: "Place les points ci-dessus" },
    diagramme:   { mod: "MB_DIAGRAMME",   brouillon: true,
                   label: "Construis le diagramme, puis rédige ta réponse",
                   seul: "Construis le diagramme ci-dessus" },
    quadrillage: { mod: "MB_QUADRILLAGE", brouillon: false,
                   label: "Construis la figure" },
    solide:      { mod: "MB_SOLIDES",     brouillon: true,
                   label: "Observe le solide, puis rédige ta réponse" },
    figure:      { mod: "MB_FIGURE",      brouillon: true,
                   label: "Observe la figure, puis rédige ta réponse" },
    annoter:     { mod: "MB_ANNOTER",     brouillon: true,
                   label: "Complète sur le document ci-dessus, puis rédige ici ce que la question demande en plus",
                   seul: "Complète directement sur le document ci-dessus" },
  };

  /* Sur un document à compléter (tableau, axe, diagramme, annexe), la réponse
     s'écrit SUR le document : le cadre de rédaction en dessous ne sert à rien
     et trouble l'élève. On ne le garde que si la question demande aussi un
     calcul, une justification ou une explication, ou si la consigne renvoie
     explicitement à la zone de réponse. `texte: true/false` dans le plateau
     force le choix. */
  const DEMANDE_TEXTE = /\b(justifi|expliqu|calcul|d[ée]montr|montr(?:er|ez)\b|argument|r[ée]dig|d[ée]taill|pourquoi|d[ée]cri[vr])/i;
  function cadreUtile(q, params, def) {
    if (!def.brouillon) return false;
    if (!def.seul) return true;                     /* figure, solide : on observe puis on rédige */
    if (typeof params.texte === "boolean") return params.texte;
    if (/zone de r[ée]ponse/i.test(params.consigne || "")) return true;
    const question = [params.enonce, q && q.question_texte, q && q._label].filter(Boolean).join(" ");
    return DEMANDE_TEXTE.test(question);
  }

  const BOITE = "mb-exam-widget";
  let courant = null;          // { nom, plateau, params }

  function lireParams(q) {
    let p = q && q.interactif;
    if (!p) return null;
    if (typeof p === "string") { try { p = JSON.parse(p); } catch (e) { return null; } }
    if (!p || !p.widget) return null;
    const def = WIDGETS[p.widget];
    /* Un widget déclaré mais non chargé ne doit pas faire disparaître la
       question : on retombe silencieusement sur le textarea. */
    if (!def || !global[def.mod]) return null;
    return p;
  }

  /* Monte le widget au-dessus du brouillon. Renvoie true si un widget a été
     installé, false si la question reste en réponse rédigée. */
  function monter(q, opts) {
    demonter();
    const params = lireParams(q);
    if (!params) return false;

    const def = WIDGETS[params.widget];
    const zone = document.getElementById("exam-answer-zone")
              || (document.getElementById("exam-answer") || {}).parentNode;
    const ta = document.getElementById("exam-answer");
    if (!zone) return false;

    const boite = document.createElement("div");
    boite.id = BOITE;
    boite.style.marginBottom = "1rem";
    zone.insertBefore(boite, ta || zone.firstChild);

    /* Une réponse déjà rédigée reste visible, même si le cadre est inutile. */
    const avecCadre = cadreUtile(q, params, def) || !!(ta && ta.value.trim());
    if (ta) ta.style.display = avecCadre ? "" : "none";
    const lab = document.getElementById("exam-answer-label");
    if (lab) lab.textContent = avecCadre || !def.seul ? def.label : def.seul;

    const plateau = global[def.mod].installer(params, boite, { papier: false });
    courant = { nom: params.widget, plateau, params, avecCadre };

    /* Le bouton « Valider » interne ferait double emploi avec celui de
       l'examen, qui enregistre la réponse et fait avancer l'épreuve. */
    const v = boite.querySelector('[data-a="valider"]');
    if (v) v.style.display = "none";

    /* Réponse déjà donnée sur le plateau : on la remet en place. */
    if (opts && opts.etat && plateau && plateau.instance) {
      const ins = plateau.instance();
      if (typeof ins.restaurer === "function") { try { ins.restaurer(opts.etat.etat || opts.etat); } catch (e) {} }
      if (opts.corrige && typeof ins.figer === "function") { try { ins.figer(); } catch (e) {} }
    }
    /* Question déjà corrigée : on rejoue la correction et on fige. */
    if (opts && opts.corrige && params.reponse && plateau && plateau.instance) {
      try { plateau.instance().corriger(params.reponse); } catch (e) {}
    }
    return true;
  }

  function demonter() {
    const b = document.getElementById(BOITE);
    if (b) b.remove();
    const ta = document.getElementById("exam-answer");
    if (ta) ta.style.display = "";
    courant = null;
  }

  /* true si la question se fait entièrement sur le document : la page ne
     doit alors pas réafficher le cadre de rédaction. */
  function sansCadre() { return !!(courant && !courant.avecCadre); }

  /* État du plateau, à joindre à la réponse envoyée au correcteur. */
  function lire() {
    if (!courant || !courant.plateau || !courant.plateau.instance) return null;
    try {
      const ins = courant.plateau.instance();
      if (typeof ins.vide === "function" && ins.vide()) return null;   /* rien de rempli */
      return { widget: courant.nom, etat: ins.lire() };
    }
    catch (e) { return null; }
  }

  /* Correction locale quand le widget sait vérifier lui-même. Renvoie null
     si la correction doit rester à la charge du correcteur habituel. */
  function corriger() {
    if (!courant || !courant.params.reponse) return null;
    const def = WIDGETS[courant.nom];
    const mod = global[def.mod];
    if (!mod || typeof mod.verifier !== "function") return null;
    const inst = courant.plateau.instance();
    const r = mod.verifier(inst.lire(), courant.params.reponse);
    inst.corriger(courant.params.reponse);
    return r;
  }

  /* Résumé lisible du plateau, pour que le correcteur IA sache ce que l'élève
     a construit quand le widget ne se vérifie pas seul. */
  function resume() {
    const l = lire();
    if (!l) return "";
    try {
      if (l.widget === "annoter") {
        const e = l.etat, out = ["[Question traitée directement sur un document du sujet à compléter (annexe, tableau, schéma, programme ou carte)]"];
        if (e.consigne) out.push("Consigne complète de la question : " + e.consigne);
        if (e.texte_document) out.push("Texte imprimé sur le document à compléter (vierge) : " + e.texte_document);
        out.push("Ce que l'élève a écrit ou coché — recopié MOT POUR MOT de sa copie. L'image jointe montre le document VIERGE : "
          + "ne prête à l'élève aucune valeur qui ne figure pas ci-dessous, et compte faux ce qui est absent ou ne veut rien dire.");
        (e.zones_remplies || []).forEach(x => out.push("- " + x));
        if ((e.cases_cochees || []).length) out.push("QCM — une ligne par item ; juge chaque item séparément (une seule bonne réponse par item, sauf si la consigne dit « la ou les ») :");
        (e.cases_cochees || []).forEach(x => out.push("- " + x));
        (e.reperes || []).forEach(r => out.push("- repère " + r.n + " « " + (r.nom || "sans nom") + " » placé " + r.position + " (sur la carte de l'image jointe : vérifie que ce point correspond bien au lieu nommé, à quelques pour cent près)"));
        if (!(e.zones_remplies || []).length && !(e.cases_cochees || []).length && !(e.reperes || []).length) out.push("(rien)");
        return out.join("\n");
      }
      return "[" + l.widget + "] " + JSON.stringify(l.etat);
    }
    catch (e) { return ""; }
  }

  global.MB_EXAM_WIDGET = { monter, demonter, lire, corriger, resume, lireParams, sansCadre };
})(typeof globalThis !== "undefined" ? globalThis : this);
