/* ═══════════════════════════════════════════════════════════════════════
   RUBRIQUE COMPÉTITIONS — vrais sujets du Kangourou et du championnat FFJM
     ① un bouton par concours ;
     ② la liste de ses sujets, rangés par classe ;
     ③ l'épreuve, question par question, sans correction en cours de route ;
     ④ à la fin : vérification, nombre de bonnes réponses et note selon le
        barème officiel du concours.
   Les sujets et leurs réponses sont dans competitions/sujets.js, les images
   des questions dans competitions/<id>/<n>.webp.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  const SUJETS = () => window.MB_COMPETITIONS || [];
  const CLASSES = [
    { id: "6e5e", titre: "6e · 5e" },
    { id: "4e3e", titre: "4e · 3e" },
    { id: "2nde1ere", titre: "Seconde · 1ère" },
    { id: "terminale", titre: "Terminale" },
  ];
  const CONCOURS = {
    kangourou: {
      matiere: "mathematiques",
      nom: "Kangourou des mathématiques",
      court: "Kangourou",
      desc: "24 questions à choix multiples en 50 minutes, de plus en plus difficiles, et 2 questions subsidiaires.",
      bareme: "3, 4 ou 5 points par bonne réponse selon le tiers du questionnaire, un quart de la valeur retiré par réponse fausse, 0 sans réponse ; 24 points de départ, soit une note sur 120.",
    },
    ffjm: {
      matiere: "mathematiques",
      nom: "Championnat des jeux mathématiques et logiques (FFJM)",
      court: "FFJM",
      desc: "Des énigmes à réponse précise, de difficulté croissante. Chaque catégorie s'arrête à un problème différent.",
      bareme: "Un problème complètement résolu rapporte 1 point plus son coefficient (son numéro) en millièmes : 1,001 pour le problème 1… 1,018 pour le 18. À partir du problème 9, il faut aussi donner le nombre de solutions, et deux solutions s'il y en a plusieurs.",
    },
    ipho: {
      matiere: "physique-chimie",
      nom: "Présélection des Olympiades internationales de physique (IPhO)",
      court: "IPhO",
      desc: "Le test national de Terminale, en quatre parties indépendantes : un QCM (1 h), deux exercices (30 min chacun) et un problème (1 h).",
      bareme: "QCM : 1 point par bonne réponse, aucune pénalité pour une réponse fausse (consigne du sujet). Exercices et problème : chaque question est comparée au corrigé officiel et vaut 1 point si elle est juste, ½ point si elle l'est en partie. Le sujet ne publie pas de barème : la note est ramenée sur 20.",
    },
  };
  const IPHO_ORDRE = { qcm: 0, ex1: 1, ex2: 2, pb: 3 };

  const esc = t => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const stock = {
    lire(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } },
    ecrire(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
    effacer(k) { try { localStorage.removeItem(k); } catch (e) { /* idem */ } },
  };

  let HOTE = null;
  let ETAT = { vue: "accueil", concours: null };
  let EP = null;          /* épreuve en cours */
  let chrono = null;

  /* ── ① accueil : un bouton par concours ── */
  function afficher(hote) {
    HOTE = hote || HOTE;
    if (!HOTE) return;
    if (ETAT.vue === "liste") return dessinerListe();
    if (ETAT.vue === "epreuve" && EP) return dessinerQuestion();
    if (ETAT.vue === "resultat" && EP) return dessinerResultat();
    ETAT = { vue: "accueil", concours: null };
    const n = c => SUJETS().filter(s => s.concours === c).length;
    /* les concours de la matière ouverte */
    const mat = window.MB_MAT ? MB_MAT.id : "mathematiques";
    const ids = Object.keys(CONCOURS).filter(c => (CONCOURS[c].matiere || "mathematiques") === mat && n(c));
    if (!ids.length) {
      HOTE.innerHTML = `<div class="chap-placeholder">Pas encore de sujets de compétition dans cette matière — pour l'instant !</div>`;
      return;
    }
    HOTE.innerHTML = `<div class="cpx-accueil">` + ids.map(c => `
      <button type="button" class="cpx-concours" data-c="${c}">
        <span class="cpx-concours-nom">${esc(CONCOURS[c].nom)}</span>
        <span class="cpx-concours-desc">${esc(CONCOURS[c].desc)}</span>
        <span class="cpx-concours-nb">${n(c)} ${c === "ipho" ? "épreuves · 2021 à 2026" : "sujets · " + (c === "kangourou" ? "2022 à 2025" : "2022 à 2026")} →</span>
      </button>`).join("") + `</div>`;
    HOTE.querySelectorAll(".cpx-concours").forEach(b => b.onclick = () => { ETAT = { vue: "liste", concours: b.dataset.c }; dessinerListe(); haut(); });
  }

  /* ── ② les sujets d'un concours, par classe ── */
  function libellePlage(s, cl) {
    if (s.concours === "kangourou" || s.concours === "ipho") return s.sous;
    const c = s.cats[cl];
    return `Catégorie ${c.cat} · problèmes 1 à ${c.fin}`;
  }
  function dessinerListe() {
    const c = ETAT.concours, C = CONCOURS[c];
    const sujets = SUJETS().filter(s => s.concours === c).sort((a, b) => b.annee - a.annee ||
      (c === "ipho" ? IPHO_ORDRE[a.partie] - IPHO_ORDRE[b.partie] : a.id.localeCompare(b.id)));
    HOTE.innerHTML = `
      <div class="cpx-barre"><button type="button" class="cpx-retour">← Toutes les compétitions</button></div>
      <h3 class="cpx-titre">${esc(C.nom)}</h3>
      <p class="cpx-bareme"><strong>Barème :</strong> ${esc(C.bareme)}</p>` +
      CLASSES.map(cl => {
        const liste = sujets.filter(s => s.classes.includes(cl.id));
        if (!liste.length) return "";
        return `<section class="cpx-classe"><h4 class="cpx-classe-titre">${esc(cl.titre)}</h4><div class="cpx-grille">` +
          liste.map(s => {
            const sauve = stock.lire(cle(s.id, cl.id));
            const etat = sauve && sauve.fini ? `<span class="cpx-etat fait">Terminé · ${esc(sauve.resume || "")}</span>`
              : sauve ? `<span class="cpx-etat encours">En cours</span>` : "";
            return `<button type="button" class="cpx-sujet" data-id="${esc(s.id)}" data-cl="${cl.id}">
              <span class="cpx-sujet-an">${s.annee}</span>
              <span class="cpx-sujet-nom">${esc(s.titre.replace(/^.*? — /, ""))}</span>
              <span class="cpx-sujet-plage">${esc(libellePlage(s, cl.id))}</span>
              <span class="cpx-sujet-duree">${s.duree ? "Durée : " + dureeTxt(s.duree * 60) : "Sans limite de temps"}</span>
              ${etat}</button>`;
          }).join("") + `</div></section>`;
      }).join("") +
      `<p class="cpx-note">Les réponses viennent des corrigés officiels (${c === "kangourou" ? "mathkang.org" : c === "ipho" ? "Sciences à l'École, sciencesalecole.org — seules les parties dont le corrigé est publié sont proposées" : "archives de la fédération suisse, fsjm.ch"}).</p>`;
    HOTE.querySelector(".cpx-retour").onclick = () => { ETAT = { vue: "accueil" }; afficher(); haut(); };
    HOTE.querySelectorAll(".cpx-sujet").forEach(b => b.onclick = () => ouvrir(b.dataset.id, b.dataset.cl));
  }

  /* ── ③ l'épreuve ── */
  const cle = (id, cl) => "mb_comp_" + id + "_" + cl;
  function nbQuestions(s, cl) { return s.concours === "kangourou" ? 26 : s.concours === "ipho" ? s.nq : s.cats[cl].fin; }

  function ouvrir(id, cl) {
    const s = SUJETS().find(x => x.id === id);
    if (!s) return;
    const n = nbQuestions(s, cl);
    const sauve = stock.lire(cle(id, cl));
    EP = sauve && !sauve.fini && Array.isArray(sauve.rep) && sauve.rep.length === n
      ? Object.assign({ s, cl }, sauve, { debut: Date.now() - (sauve.temps || 0) * 1000 })
      : { s, cl, i: 0, rep: Array(n).fill(null), temps: 0, debut: Date.now(), auto: {} };
    EP.s = s; EP.cl = cl;
    ETAT.vue = "epreuve";
    demarrerChrono();
    dessinerQuestion();
    haut();
  }
  function demarrerChrono() {
    clearInterval(chrono);
    chrono = setInterval(() => {
      const el = document.getElementById("cpx-chrono");
      if (!el || !EP || ETAT.vue !== "epreuve") { clearInterval(chrono); return; }
      const sec = Math.floor((Date.now() - EP.debut) / 1000);
      el.textContent = dureeTxt(sec, true);
      el.classList.toggle("depasse", !!(EP.s.duree && sec > EP.s.duree * 60));
    }, 1000);
  }
  function sauver() {
    if (!EP) return;
    EP.temps = Math.floor((Date.now() - EP.debut) / 1000);
    stock.ecrire(cle(EP.s.id, EP.cl), { i: EP.i, rep: EP.rep, temps: EP.temps, auto: EP.auto || {} });
  }
  const vide = r => r == null || (typeof r === "string" && !r.trim()) ||
    (typeof r === "object" && !String(r.n || "").trim() && !String(r.a || "").trim() && !String(r.b || "").trim());

  function dessinerQuestion() {
    const s = EP.s, n = EP.rep.length, i = EP.i, q = i + 1;
    const kang = s.concours === "kangourou";
    const subsidiaire = kang && q > 24;
    const pastilles = EP.rep.map((r, k) =>
      `<button type="button" class="cpx-pastille${vide(r) ? "" : " faite"}${k === i ? " ici" : ""}${kang && k >= 24 ? " sub" : ""}" data-k="${k}" title="Question ${k + 1}">${k + 1}</button>`).join("");
    const ipho = s.concours === "ipho", qcm = ipho && s.partie === "qcm";
    let saisie;
    if (qcm) {
      saisie = `<div class="cpx-qcm">` + ["a", "b", "c", "d"].map(l =>
        `<button type="button" class="cpx-lettre${EP.rep[i] === l ? " on" : ""}" data-l="${l}">(${l})</button>`).join("") +
        `<button type="button" class="cpx-lettre aucune${!EP.rep[i] ? " on" : ""}" data-l="">Pas de réponse</button></div>
        <p class="cpx-aide">Une seule réponse juste par question ; une réponse fausse ne fait pas perdre de point.</p>`;
    } else if (ipho) {
      saisie = `<label class="cpx-label">Ta réponse (rédige comme sur la copie : tu la compareras au corrigé à la fin)
        <textarea class="cpx-champ cpx-zone" id="cpx-r" rows="6" autocomplete="off">${esc(EP.rep[i] || "")}</textarea></label>`;
    } else if (kang && !subsidiaire) {
      saisie = `<div class="cpx-qcm">` + ["A", "B", "C", "D", "E"].map(l =>
        `<button type="button" class="cpx-lettre${EP.rep[i] === l ? " on" : ""}" data-l="${l}">${l}</button>`).join("") +
        `<button type="button" class="cpx-lettre aucune${!EP.rep[i] ? " on" : ""}" data-l="">Pas de réponse</button></div>
        <p class="cpx-aide">Une réponse fausse coûte un quart des points de la question : en cas de doute, tu peux ne pas répondre.</p>`;
    } else if (subsidiaire) {
      saisie = `<label class="cpx-label">Ta réponse (question subsidiaire, elle ne compte pas dans la note)
        <input type="text" class="cpx-champ" id="cpx-r" inputmode="decimal" autocomplete="off" value="${esc(EP.rep[i] || "")}"></label>`;
    } else if (q <= 8) {
      saisie = `<label class="cpx-label">Ta réponse
        <input type="text" class="cpx-champ" id="cpx-r" autocomplete="off" value="${esc(EP.rep[i] || "")}" placeholder="Écris ta réponse"></label>`;
    } else {
      const r = EP.rep[i] || {};
      saisie = `<div class="cpx-multi">
        <label class="cpx-label court">Nombre de solutions
          <input type="text" class="cpx-champ" id="cpx-n" inputmode="numeric" autocomplete="off" value="${esc(r.n || "")}"></label>
        <label class="cpx-label">Solution
          <input type="text" class="cpx-champ" id="cpx-a" autocomplete="off" value="${esc(r.a || "")}"></label>
        <label class="cpx-label">Deuxième solution (s'il y en a plusieurs)
          <input type="text" class="cpx-champ" id="cpx-b" autocomplete="off" value="${esc(r.b || "")}"></label>
        </div><p class="cpx-aide">Comme sur le bulletin officiel : le nombre de solutions, puis la solution s'il n'y en a qu'une, ou deux solutions s'il y en a plusieurs.</p>`;
    }
    const titre = s.titre + (kang || ipho ? "" : " — " + libellePlage(s, EP.cl));
    const enonce = ipho && s.intro ? `<details class="cpx-intro"${i === 0 ? " open" : ""}><summary>Énoncé de l'${s.partie === "pb" ? "problème" : "exercice"} (introduction et documents)</summary>
        <img class="cpx-img" src="competitions/${esc(s.id)}/intro.webp" alt="Énoncé commun"></details>` : "";
    const aideIpho = ipho && !qcm && i > 0 ? `<p class="cpx-aide">En grisé : la question précédente, pour le contexte. La question à traiter est marquée en doré.</p>` : "";
    HOTE.innerHTML = `
      <div class="cpx-barre">
        <button type="button" class="cpx-retour">← Sujets ${esc(CONCOURS[s.concours].court)}</button>
        <span class="cpx-chrono" id="cpx-chrono">${dureeTxt(Math.floor((Date.now() - EP.debut) / 1000), true)}</span>
        ${s.duree ? `<span class="cpx-duree">/ ${dureeTxt(s.duree * 60)}</span>` : ""}
      </div>
      <h3 class="cpx-titre petit">${esc(titre)}</h3>
      <div class="cpx-pastilles">${pastilles}</div>
      <div class="cpx-question">
        <div class="cpx-qnum">${subsidiaire ? "Question subsidiaire " : kang || ipho ? "Question " : "Problème "}${q}<span> / ${n}</span></div>
        ${enonce}${aideIpho}
        <img class="cpx-img" src="competitions/${esc(s.id)}/${q}.webp" alt="Énoncé de la question ${q}">
        ${saisie}
      </div>
      <div class="cpx-nav">
        <button type="button" class="cpx-btn" id="cpx-prec"${i === 0 ? " disabled" : ""}>← Précédente</button>
        ${i < n - 1 ? `<button type="button" class="cpx-btn primaire" id="cpx-suiv">Suivante →</button>` : ""}
        <button type="button" class="cpx-btn${i === n - 1 ? " primaire" : ""}" id="cpx-fin">Terminer et vérifier</button>
      </div>`;
    HOTE.querySelector(".cpx-retour").onclick = () => { lire(); sauver(); clearInterval(chrono); ETAT.vue = "liste"; EP = null; dessinerListe(); haut(); };
    HOTE.querySelectorAll(".cpx-pastille").forEach(b => b.onclick = () => aller(+b.dataset.k));
    HOTE.querySelectorAll(".cpx-lettre").forEach(b => b.onclick = () => {
      EP.rep[i] = b.dataset.l || null; sauver();
      if (b.dataset.l && i < n - 1) aller(i + 1); else dessinerQuestion();
    });
    const prec = document.getElementById("cpx-prec"), suiv = document.getElementById("cpx-suiv");
    if (prec) prec.onclick = () => aller(i - 1);
    if (suiv) suiv.onclick = () => aller(i + 1);
    document.getElementById("cpx-fin").onclick = terminer;
    HOTE.querySelectorAll(".cpx-champ").forEach(c => {
      c.addEventListener("input", () => { lire(); sauver(); });
      c.addEventListener("keydown", e => { if (e.key === "Enter" && c.tagName !== "TEXTAREA" && i < n - 1) aller(i + 1); });
    });
    const premier = HOTE.querySelector(".cpx-champ");
    if (premier && !("ontouchstart" in window)) premier.focus({ preventScroll: true });
  }
  /* récupère ce qui est saisi dans les champs de la question affichée */
  function lire() {
    if (!EP || ETAT.vue !== "epreuve") return;
    const i = EP.i, r = document.getElementById("cpx-r"), a = document.getElementById("cpx-a");
    if (r) EP.rep[i] = r.value;
    else if (a) EP.rep[i] = { n: document.getElementById("cpx-n").value, a: a.value, b: document.getElementById("cpx-b").value };
  }
  function aller(k) {
    lire();
    EP.i = Math.max(0, Math.min(EP.rep.length - 1, k));
    sauver();
    dessinerQuestion();
    const z = HOTE.querySelector(".cpx-question");
    if (z && z.getBoundingClientRect().top < 0) z.scrollIntoView({ block: "start" });
  }
  function terminer() {
    lire();
    const kang = EP.s.concours === "kangourou";
    const manquent = EP.rep.filter((r, k) => vide(r) && !(kang && k >= 24)).length;
    if (manquent && !confirm(`${manquent} question${manquent > 1 ? "s" : ""} sans réponse. Terminer quand même et vérifier ?`)) return;
    EP.temps = Math.floor((Date.now() - EP.debut) / 1000);
    clearInterval(chrono);
    EP.auto = EP.auto || {};
    ETAT.vue = "resultat";
    dessinerResultat();
    haut();
  }

  /* ── ④ vérification ── */
  const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
  const VIDES = new Set(["et", "ou", "sol", "sols", "solution", "solutions", "reponse", "reponses", "le", "la", "les", "l", "de", "du", "des", "d",
    "a", "au", "aux", "un", "une", "est", "vaut", "il", "y", "en", "piece", "pieces", "lettre", "carte", "numero", "no", "n", "chiffre", "chiffres", "pairs", "impairs", "et", "x"]);
  function jetons(t) {
    let s = String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    MOIS.forEach((m, k) => { s = s.replace(new RegExp("\\b" + m + "\\b", "g"), " " + (k + 1) + " "); });
    /* dates : 30/11/2025, 30.11.2025, 30-11-2025 → trois nombres */
    s = s.replace(/\b(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{2,4})\b/g, " $1 $2 $3 ");
    s = s.replace(/\b(?:k|h|da|d|c|m)?m\s*[23²³]/g, " ").replace(/[²³]/g, " ");
    for (let k = 0; k < 3; k++) s = s.replace(/(\d)[\s  '’](?=\d{3}(?!\d))/g, "$1");
    s = s.replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)\s*\/\s*(\d)/g, "$1/$2");
    const out = s.match(/\d+(?:\.\d+)?(?:\/\d+)?|[a-z]+/g) || [];
    return out.map(x => /^\d/.test(x) ? x.replace(/^(\d+)\.(\d*?)0+$/, (m0, a, b) => b ? a + "." + b : a).replace(/^0+(?=\d)/, "") : x)
      .filter(x => x.length === 1 || !VIDES.has(x));   /* une lettre seule peut être une réponse (pièce D…) */
  }
  const estNombre = x => /^\d/.test(x);
  /* une réponse d'élève correspond-elle à une solution officielle ? */
  function correspond(saisie, sol, ordonne, extras) {
    const st = jetons(saisie), kt = jetons(sol);
    const kn = kt.filter(estNombre), kw = kt.filter(x => !estNombre(x));
    let sn = st.filter(estNombre);
    const sw = st.filter(x => !estNombre(x));
    if (!kn.length && !kw.length) return false;
    if (kn.length) {
      sn = sn.filter(x => kn.includes(x) || !(extras || []).includes(x));
      if (ordonne) { if (sn.join("|") !== kn.join("|")) return false; }
      else if (sn.slice().sort().join("|") !== kn.slice().sort().join("|")) return false;
    }
    if (kw.length) {
      const lettres = kw.every(w => w.length === 1);
      if (lettres) {
        const sl = sw.filter(w => w.length === 1);
        if (ordonne ? sl.join("") !== kw.join("") : sl.slice().sort().join("") !== kw.slice().sort().join("")) return false;
      } else {
        const collees = sw.filter(w => w.length === 1).join("");
        if (!kw.every(w => sw.includes(w) || collees === w)) return false;
      }
    }
    return true;
  }
  function correspondUne(saisie, q) {
    const sols = (q.s || []).concat(q.alt || []);
    return sols.findIndex(sol => correspond(saisie, sol, q.o, q.x)) ;
  }
  /* verdict d'un problème FFJM : true, false, ou null (à évaluer soi-même) */
  function verdictFfjm(q, num, rep) {
    if (!q.s) return null;
    if (vide(rep)) return false;
    if (num <= 8 || typeof rep === "string") {
      const txt = typeof rep === "string" ? rep : [rep.a, rep.b].join(" ; ");
      return correspondUne(txt, q) >= 0;
    }
    const n = q.s.length;
    const nb = String(rep.n || "").trim();
    const a = String(rep.a || "").trim(), b = String(rep.b || "").trim();
    if (n === 1) {
      if (nb && jetons(nb)[0] !== "1") return false;
      if (b && correspondUne(b, q) < 0) return false;
      return correspondUne(a, q) >= 0;
    }
    if (jetons(nb)[0] !== String(n)) return false;
    const ia = correspondUne(a, q), ib = correspondUne(b, q);
    return ia >= 0 && ib >= 0 && ia !== ib;
  }
  function repTexte(r) {
    if (vide(r)) return "—";
    if (typeof r === "string") return r;
    const parts = [];
    if (String(r.n || "").trim()) parts.push(r.n + " solution" + (+r.n > 1 ? "s" : ""));
    if (String(r.a || "").trim()) parts.push(r.a);
    if (String(r.b || "").trim()) parts.push(r.b);
    return parts.join(" ; ");
  }
  function officielle(q) {
    if (!q.s) return q.r || "Voir le corrigé officiel";
    if (q.r) return q.r;
    const n = q.s.length;
    return n > 1 ? n + " solutions : " + q.s.join(" ; ") : q.s[0];
  }
  const virgule = x => String(x).replace(".", ",");

  function dessinerResultat() {
    const s = EP.s, kang = s.concours === "kangourou";
    let lignes = "", tete = "", resume = "";
    if (s.concours === "ipho") {
      ({ lignes, tete, resume } = resultatIpho(s));
    } else if (kang) {
      let points = 24, bonnes = 0, fausses = 0, prudent = 0, enCours = true;
      EP.rep.slice(0, 24).forEach((r, k) => {
        const val = k < 8 ? 3 : k < 16 ? 4 : 5, bon = s.k[k];
        let v, pts;
        if (!r) { v = "vide"; pts = 0; enCours = false; }
        else if (r === bon) { v = "juste"; pts = val; bonnes++; if (enCours) prudent++; }
        else { v = "faux"; pts = -val / 4; fausses++; enCours = false; }
        points += pts;
        lignes += ligne(k + 1, r || "—", bon, v, (pts > 0 ? "+" : "") + virgule(pts));
      });
      [24, 25].forEach(k => {
        const r = EP.rep[k], ok = !vide(r) && jetons(r)[0] === String(s.sub[k - 24]);
        lignes += ligne(k + 1, vide(r) ? "—" : r, s.sub[k - 24], vide(r) ? "vide" : ok ? "juste" : "faux", "subsidiaire");
      });
      resume = `${bonnes}/24 · ${virgule(points)}/120`;
      tete = `
        <div class="cpx-score"><span class="cpx-score-n">${virgule(points)}</span><span class="cpx-score-sur">/ 120</span></div>
        <div class="cpx-chiffres">
          <span><strong>${bonnes}</strong> bonne${bonnes > 1 ? "s" : ""} réponse${bonnes > 1 ? "s" : ""} sur 24</span>
          <span><strong>${fausses}</strong> fausse${fausses > 1 ? "s" : ""}</span>
          <span><strong>${24 - bonnes - fausses}</strong> sans réponse</span>
          <span>Score « prudent » : <strong>${prudent}</strong></span>
        </div>
        <p class="cpx-bareme">${esc(CONCOURS.kangourou.bareme)} Le score « prudent » compte les bonnes réponses depuis la question 1 jusqu'à la première erreur ou absence de réponse.</p>`;
    } else {
      let resolus = 0, coef = 0, aEvaluer = 0;
      const n = EP.rep.length;
      EP.rep.forEach((r, k) => {
        const q = s.q[k], num = k + 1;
        let v = verdictFfjm(q, num, r);
        const autoEval = v === null;
        if (autoEval) {
          v = EP.auto[k] === true ? true : EP.auto[k] === false ? false : null;
          if (vide(r)) v = false;
          if (v === null) aEvaluer++;
        }
        if (v === true) { resolus++; coef += num; }
        lignes += ligne(num, repTexte(r), officielle(q), v === true ? "juste" : v === false ? (vide(r) ? "vide" : "faux") : "aeval",
          v === true ? "+1," + String(num).padStart(3, "0") : "0", autoEval && !vide(r) ? k : null);
      });
      const score = resolus + coef / 1000;
      resume = `${resolus}/${n} · ${score.toFixed(3).replace(".", ",")}`;
      tete = `
        <div class="cpx-score"><span class="cpx-score-n">${score.toFixed(3).replace(".", ",")}</span><span class="cpx-score-sur">points</span></div>
        <div class="cpx-chiffres">
          <span><strong>${resolus}</strong> problème${resolus > 1 ? "s" : ""} résolu${resolus > 1 ? "s" : ""} sur ${n}</span>
          <span>Somme des coefficients : <strong>${coef}</strong></span>
          ${aEvaluer ? `<span class="cpx-attention"><strong>${aEvaluer}</strong> réponse${aEvaluer > 1 ? "s" : ""} à évaluer toi-même ci-dessous</span>` : ""}
        </div>
        <p class="cpx-bareme">${esc(CONCOURS.ffjm.bareme)}</p>
        ${s.sansCorrige ? `<p class="cpx-attention-bloc">Le corrigé officiel de cette épreuve n'a pas pu être lu automatiquement : compare tes réponses au <a href="${esc(s.src)}" target="_blank" rel="noopener">corrigé officiel</a> et indique pour chacune si elle est juste.</p>` : ""}`;
    }
    stock.ecrire(cle(s.id, EP.cl), { fini: true, resume, rep: EP.rep, auto: EP.auto, temps: EP.temps });
    HOTE.innerHTML = `
      <div class="cpx-barre"><button type="button" class="cpx-retour">← Sujets ${esc(CONCOURS[s.concours].court)}</button></div>
      <h3 class="cpx-titre petit">${esc(s.titre)}${kang || s.concours === "ipho" ? "" : " — " + esc(libellePlage(s, EP.cl))}</h3>
      <p class="cpx-temps">Temps passé : ${dureeTxt(EP.temps, true)}${s.duree ? " (durée officielle : " + dureeTxt(s.duree * 60) + ")" : ""}</p>
      ${tete}
      <div class="cpx-table-cadre"><table class="cpx-table">
        <thead><tr><th>N°</th><th>Ta réponse</th><th>Réponse officielle</th><th>Résultat</th><th>Points</th></tr></thead>
        <tbody>${lignes}</tbody></table></div>
      <p class="cpx-note">Corrigé officiel : <a href="${esc(s.src)}" target="_blank" rel="noopener">${esc(s.src.replace(/^https?:\/\//, ""))}</a></p>
      <div class="cpx-nav">
        <button type="button" class="cpx-btn" id="cpx-revoir">Revoir les questions</button>
        <button type="button" class="cpx-btn" id="cpx-refaire">Recommencer ce sujet</button>
        <button type="button" class="cpx-btn primaire" id="cpx-liste">Autres sujets →</button>
      </div>`;
    const versListe = () => { ETAT.vue = "liste"; EP = null; dessinerListe(); haut(); };
    HOTE.querySelector(".cpx-retour").onclick = versListe;
    document.getElementById("cpx-liste").onclick = versListe;
    document.getElementById("cpx-refaire").onclick = () => {
      const id = s.id, cl = EP.cl; stock.effacer(cle(id, cl)); EP = null; ouvrir(id, cl);
    };
    document.getElementById("cpx-revoir").onclick = () => {
      ETAT.vue = "epreuve"; EP.i = 0; EP.debut = Date.now() - EP.temps * 1000; demarrerChrono(); dessinerQuestion(); haut();
    };
    HOTE.querySelectorAll(".cpx-voir").forEach(b => b.onclick = () => {
      const l = HOTE.querySelector(`.cpx-corr-ligne[data-c="${b.dataset.c}"]`);
      if (l) { l.hidden = !l.hidden; b.classList.toggle("on", !l.hidden); }
    });
    HOTE.querySelectorAll("[data-auto]").forEach(b => b.onclick = () => {
      const v = b.dataset.auto;
      EP.auto[+b.dataset.k] = v === "1" ? true : v === "0" ? false : 0.5; dessinerResultat();
    });
  }
  /* IPhO : QCM corrigé automatiquement ; questions rédigées comparées au corrigé officiel. */
  function resultatIpho(s) {
    let lignes = "", tete = "", resume = "";
    const n = EP.rep.length;
    if (s.partie === "qcm") {
      let bonnes = 0, fausses = 0;
      EP.rep.forEach((r, k) => {
        const bon = s.k[k];
        const v = !r ? "vide" : r === bon ? "juste" : "faux";
        if (v === "juste") bonnes++; else if (v === "faux") fausses++;
        lignes += ligne(k + 1, r ? "(" + r + ")" : "—", "(" + bon + ")", v, v === "juste" ? "+1" : "0", null,
          `competitions/${s.id}/c${k + 1}.webp`);
      });
      const note = 20 * bonnes / n;
      resume = `${bonnes}/${n} · ${virgule(Math.round(note * 10) / 10)}/20`;
      tete = `
        <div class="cpx-score"><span class="cpx-score-n">${bonnes}</span><span class="cpx-score-sur">/ ${n}</span></div>
        <div class="cpx-chiffres">
          <span>Note : <strong>${virgule(Math.round(note * 10) / 10)} / 20</strong></span>
          <span><strong>${fausses}</strong> fausse${fausses > 1 ? "s" : ""}</span>
          <span><strong>${n - bonnes - fausses}</strong> sans réponse</span>
        </div>
        <p class="cpx-bareme">${esc(CONCOURS.ipho.bareme)}</p>`;
    } else {
      let pts = 0, aEvaluer = 0;
      EP.rep.forEach((r, k) => {
        let v = EP.auto[k];
        if (vide(r) && v == null) v = false;
        if (v == null) aEvaluer++;
        const p = v === true ? 1 : v === 0.5 ? 0.5 : 0;
        pts += p;
        const corr = s.corr === "scan" ? `competitions/${s.id}/corrige.webp` : `competitions/${s.id}/c${k + 1}.webp`;
        lignes += ligne(k + 1, vide(r) ? "—" : r, "Voir le corrigé", v === true ? "juste" : v === 0.5 ? "partiel" : v === false ? (vide(r) ? "vide" : "faux") : "aeval",
          v == null ? "?" : virgule(p), vide(r) ? null : k, corr, true);
      });
      const note = 20 * pts / n;
      resume = `${virgule(pts)}/${n}` + (aEvaluer ? "" : ` · ${virgule(Math.round(note * 10) / 10)}/20`);
      tete = `
        <div class="cpx-score"><span class="cpx-score-n">${virgule(pts)}</span><span class="cpx-score-sur">/ ${n}</span></div>
        <div class="cpx-chiffres">
          ${aEvaluer ? `<span class="cpx-attention"><strong>${aEvaluer}</strong> réponse${aEvaluer > 1 ? "s" : ""} à comparer au corrigé ci-dessous</span>`
            : `<span>Note : <strong>${virgule(Math.round(note * 10) / 10)} / 20</strong></span>`}
        </div>
        <p class="cpx-bareme">${esc(CONCOURS.ipho.bareme)}</p>
        <p class="cpx-attention-bloc">Pour chaque question, ouvre le corrigé officiel, compare-le à ta rédaction et indique si ta réponse était juste, juste en partie ou fausse.</p>`;
    }
    return { lignes, tete, resume };
  }

  function ligne(num, rep, off, v, pts, autoK, corrige, partiel) {
    const lib = { juste: "✓ Juste", faux: "✗ Faux", vide: "— Sans réponse", aeval: "À évaluer", partiel: "◐ En partie" }[v];
    const boutons = autoK != null ? `<div class="cpx-auto">
        <button type="button" data-auto="1" data-k="${autoK}" class="${EP.auto[autoK] === true ? "on" : ""}">J'avais juste</button>
        ${partiel ? `<button type="button" data-auto="h" data-k="${autoK}" class="${EP.auto[autoK] === 0.5 ? "on" : ""}">En partie</button>` : ""}
        <button type="button" data-auto="0" data-k="${autoK}" class="${EP.auto[autoK] === false ? "on" : ""}">J'avais faux</button></div>` : "";
    const repHtml = esc(rep).replace(/\n/g, "<br>");
    if (!corrige) return `<tr class="cpx-${v}"><td>${num}</td><td class="cpx-rep">${repHtml}</td><td>${esc(off)}</td><td>${lib}${boutons}</td><td>${esc(pts)}</td></tr>`;
    /* corrigé officiel en image : une ligne pleine largeur, repliée, sous la question */
    return `<tr class="cpx-${v}"><td>${num}</td><td class="cpx-rep">${repHtml}</td>
        <td><button type="button" class="cpx-voir" data-c="${num}">${esc(off)}</button></td><td>${lib}${boutons}</td><td>${esc(pts)}</td></tr>
      <tr class="cpx-corr-ligne" data-c="${num}" hidden><td colspan="5"><img src="${esc(corrige)}" alt="Corrigé officiel de la question ${num}" loading="lazy"></td></tr>`;
  }

  function dureeTxt(sec, chronoFmt) {
    sec = Math.max(0, sec | 0);
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    if (chronoFmt) return (h ? h + ":" + String(m).padStart(2, "0") : String(m).padStart(2, "0")) + ":" + String(s).padStart(2, "0");
    return h ? h + " h" + (m ? " " + String(m).padStart(2, "0") : "") : m + " min";
  }
  function haut() {
    if (!HOTE) return;
    const y = HOTE.getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > y) window.scrollTo(0, Math.max(0, y));
  }

  window.MB_COMP = { afficher, _jetons: jetons, _correspond: correspond, _verdictFfjm: verdictFfjm };
})();
