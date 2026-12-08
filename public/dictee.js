/* ═══════════ DICTÉE DU BREVET ═══════════
   Le texte officiel (celui que lit le surveillant) est lu par la voix du
   navigateur, comme à l'examen : lecture préalable, dictée groupe de mots par
   groupe de mots en précisant la ponctuation, puis relecture. L'élève écrit
   dans la zone de réponse ; à la validation, sa copie est comparée au texte,
   mot à mot, et notée sur 10 sans passer par le correcteur.
   Le texte n'est jamais affiché avant la validation. */
(function () {
  "use strict";
  const synth = window.speechSynthesis || null;
  let jeton = 0;               /* change à chaque arrêt : les lectures en cours s'interrompent */
  let etat = null;             /* { groupes, i, pause, mode } */
  let voix = null;

  function choisirVoix() {
    if (!synth) return null;
    const v = synth.getVoices().filter(x => /^fr/i.test(x.lang));
    return v.find(x => /fr[-_]FR/i.test(x.lang) && /google|amélie|amelie|thomas|audrey|marie|hortense|denise/i.test(x.name))
      || v.find(x => /fr[-_]FR/i.test(x.lang)) || v[0] || null;
  }
  if (synth) { voix = choisirVoix(); synth.onvoiceschanged = () => { voix = choisirVoix(); }; }

  function dire(texte, vitesse, t) {
    return new Promise(res => {
      if (!synth || t !== jeton) return res();
      const u = new SpeechSynthesisUtterance(texte);
      u.lang = "fr-FR"; if (voix) u.voice = voix;
      u.rate = vitesse;
      u.onend = u.onerror = () => res();
      synth.speak(u);
    });
  }
  const attendre = (ms, t) => new Promise(res => {
    const fin = Date.now() + ms;
    (function boucle() {
      if (t !== jeton || Date.now() >= fin) return res();
      setTimeout(boucle, 100);
    })();
  });

  /* ── Découpage du texte ── */
  const NOMS = { ",": "virgule", ";": "point-virgule", ":": "deux-points", ".": "point", "!": "point d'exclamation",
                 "?": "point d'interrogation", "…": "points de suspension", "«": "ouvrez les guillemets",
                 "»": "fermez les guillemets", "(": "ouvrez la parenthèse", ")": "fermez la parenthèse" };
  function normaliser(t) {
    return String(t || "").replace(/\.\.\./g, "…").replace(/\s+/g, " ").trim();
  }
  /* Groupes de souffle : coupés à la ponctuation, puis en paquets de 4 à 7 mots. */
  function groupes(texte) {
    const out = [];
    const re = /([^,;:.!?…«»()]+)([,;:.!?…«»()]*)/g;
    let m;
    while ((m = re.exec(normaliser(texte)))) {
      if (!m[0].trim()) continue;
      const mots = m[1].trim().split(/\s+/).filter(Boolean);
      const ponct = m[2].replace(/\s/g, "").split("").filter(c => NOMS[c]);
      if (!mots.length) { if (out.length) out[out.length - 1].ponct.push(...ponct); else out.push({ mots: [], ponct }); continue; }
      const n = Math.ceil(mots.length / 6);
      const taille = Math.ceil(mots.length / n);
      for (let k = 0; k < mots.length; k += taille) {
        const fin = k + taille >= mots.length;
        out.push({ mots: mots.slice(k, k + taille), ponct: fin ? ponct : [] });
      }
    }
    /* guillemets ouvrants : annoncés avant le groupe qui suit */
    return out;
  }
  function phrases(texte) {
    return normaliser(texte).match(/[^.!?…]+[.!?…]+["»]?\s*|[^.!?…]+$/g) || [texte];
  }

  /* ── Interface ── */
  function html(q) {
    const d = q.dictee || {};
    const mots = (d.mots || []).length
      ? `<div class="dic-tableau"><span>Au tableau :</span> ${d.mots.map(m => `<strong>${escapeHtml(m)}</strong>`).join(" · ")}</div>` : "";
    const src = d.source ? `<div class="dic-source">${escapeHtml(d.source)}</div>` : "";
    const sansVoix = synth ? "" : `<div class="exam-notice">⚠ Ton navigateur ne sait pas lire le texte à voix haute. Essaie avec Chrome, Edge ou Safari, ou demande à quelqu'un de te dicter le texte (le corrigé s'affiche à la validation).</div>`;
    return `<div class="dic-boite">
      <div class="dic-titre">✍️ Dictée <span>(10 points · 20 minutes environ)</span></div>
      <div class="dic-aide">Comme à l'examen : écoute d'abord une <strong>lecture</strong> du texte, puis écris pendant la
        <strong>dictée</strong> (la ponctuation est indiquée, saute une ligne entre chaque ligne si tu écris sur papier),
        enfin relis-toi pendant la <strong>relecture</strong>.</div>
      ${mots}${src}${sansVoix}
      <div class="dic-boutons">
        <button type="button" class="annale-btn" data-dic="lecture">① Lecture préalable</button>
        <button type="button" class="annale-btn primary" data-dic="dictee">② Dictée</button>
        <button type="button" class="annale-btn" data-dic="relecture">③ Relecture</button>
      </div>
      <div class="dic-boutons dic-secondaires">
        <button type="button" class="annale-btn" data-dic="pause" disabled>⏸ Pause</button>
        <button type="button" class="annale-btn" data-dic="repeter" disabled>⟲ Répéter le groupe</button>
        <button type="button" class="annale-btn" data-dic="stop" disabled>■ Arrêter</button>
        <label class="dic-rythme">Rythme
          <select data-dic="rythme"><option value="1.4">lent</option><option value="1" selected>normal</option><option value="0.7">rapide</option></select></label>
      </div>
      <div class="dic-etat" id="dic-etat">Prêt.</div>
    </div>`;
  }

  function maj(texte) { const e = document.getElementById("dic-etat"); if (e) e.textContent = texte; }
  function boutons(actif) {
    document.querySelectorAll("[data-dic=pause],[data-dic=stop]").forEach(b => { b.disabled = !actif; });
    const r = document.querySelector("[data-dic=repeter]");
    if (r) r.disabled = !(actif && etat && etat.mode === "dictee");
    const p = document.querySelector("[data-dic=pause]");
    if (p) p.textContent = etat && etat.pause ? "▶ Reprendre" : "⏸ Pause";
  }
  function arreter() {
    jeton++;
    if (synth) synth.cancel();
    etat = null; boutons(false);
  }
  function rythme() {
    const s = document.querySelector("[data-dic=rythme]");
    return Number(s && s.value) || 1;
  }

  async function lireTout(q, mode) {
    arreter();
    const t = jeton;
    etat = { mode, pause: false };
    boutons(true);
    const ps = phrases(q.dictee.texte);
    for (let k = 0; k < ps.length; k++) {
      if (t !== jeton) return;
      while (etat && etat.pause && t === jeton) await attendre(200, t);
      maj((mode === "lecture" ? "Lecture préalable" : "Relecture") + " — phrase " + (k + 1) + " / " + ps.length);
      await dire(ps[k], mode === "lecture" ? 0.9 : 0.85, t);
    }
    if (t !== jeton) return;
    maj(mode === "lecture" ? "Lecture terminée. Lance la dictée quand tu es prêt(e)." : "Relecture terminée. Corrige ta copie puis valide.");
    etat = null; boutons(false);
  }

  async function dicter(q, depuis) {
    arreter();
    const t = jeton;
    const gs = groupes(q.dictee.texte);
    etat = { mode: "dictee", pause: false, i: depuis || 0, gs };
    boutons(true);
    while (etat && etat.i < gs.length && t === jeton) {
      while (etat && etat.pause && t === jeton) await attendre(200, t);
      if (t !== jeton) return;
      const g = gs[etat.i];
      maj("Dictée — groupe " + (etat.i + 1) + " / " + gs.length);
      const ouvrants = g.ponct.filter(c => c === "«" || c === "(");
      const autres = g.ponct.filter(c => c !== "«" && c !== "(");
      if (g.mots.length) await dire(g.mots.join(" "), 0.75, t);
      for (const c of autres) await dire(NOMS[c], 0.9, t);
      for (const c of ouvrants) await dire(NOMS[c], 0.9, t);
      /* le temps d'écrire : environ une seconde par mot */
      await attendre((900 + 750 * g.mots.length) * rythme(), t);
      if (g.mots.length && t === jeton && !(etat && etat.pause)) {
        /* on redit le groupe une fois, comme le surveillant */
        await dire(g.mots.join(" "), 0.75, t);
        await attendre((500 + 350 * g.mots.length) * rythme(), t);
      }
      /* groupe interrompu par une pause : on le redira à la reprise */
      if (etat && t === jeton) { if (etat.coupe) etat.coupe = false; else etat.i++; }
    }
    if (t !== jeton) return;
    maj("Dictée terminée. Écoute la relecture pour vérifier ta copie.");
    etat = null; boutons(false);
  }

  function monter(q) {
    arreter();
    document.querySelectorAll("[data-dic]").forEach(b => {
      if (b.tagName === "SELECT") return;
      b.onclick = () => {
        const a = b.dataset.dic;
        if (a === "lecture" || a === "relecture") lireTout(q, a);
        else if (a === "dictee") dicter(q, 0);
        else if (a === "stop") { arreter(); maj("Arrêté."); }
        else if (a === "pause" && etat) {
          etat.pause = !etat.pause;
          if (etat.pause) { etat.coupe = true; if (synth) synth.cancel(); }
          boutons(true);
          maj(etat.pause ? "En pause." : "Reprise…");
        } else if (a === "repeter" && etat && etat.mode === "dictee") {
          const i = Math.max(0, etat.i);
          dicter(q, i);
        }
      };
    });
  }

  /* ── Correction : alignement mot à mot ── */
  function mots(t) {
    return normaliser(t).replace(/[’`]/g, "'").replace(/[«»"“”()\[\],;:.!?…—–]/g, " ")
      .replace(/'/g, "' ").split(/\s+/).map(x => x.replace(/^-+|-+$/g, "")).filter(Boolean);
  }
  function aligner(a, b) {
    /* distance d'édition mot à mot : un mot mal écrit coûte autant qu'un mot oublié */
    const n = a.length, m = b.length;
    const C = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
    const cout = (x, y) => x === y ? 0 : x.toLowerCase() === y.toLowerCase() ? 0.25 : 1;
    for (let i = n; i >= 0; i--)
      for (let j = m; j >= 0; j--) {
        if (i === n) C[i][j] = m - j;
        else if (j === m) C[i][j] = n - i;
        else C[i][j] = Math.min(C[i + 1][j + 1] + cout(a[i], b[j]), C[i + 1][j] + 1, C[i][j + 1] + 1);
      }
    const ops = [];
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && C[i][j] === C[i + 1][j + 1] + cout(a[i], b[j])) {
        const c = cout(a[i], b[j]);
        ops.push({ t: c === 0 ? "=" : c < 1 ? "M" : "x", a: a[i], b: b[j] }); i++; j++;
      } else if (i < n && C[i][j] === C[i + 1][j] + 1) { ops.push({ t: "-", a: a[i] }); i++; }
      else { ops.push({ t: "+", b: b[j] }); j++; }
    }
    return ops;
  }
  function noter(d, copie) {
    const ops = aligner(mots(d.texte), mots(copie));
    let pts = 0;
    const lignes = [];
    for (const o of ops) {
      if (o.t === "=") continue;
      if (o.t === "M") { pts += 0.25; lignes.push(`• majuscule : « ${o.b} » au lieu de « ${o.a} » (−0,25)`); }
      else if (o.t === "x") { pts += 0.5; lignes.push(`• « ${o.b} » au lieu de « ${o.a} » (−0,5)`); }
      else if (o.t === "-") { pts += 0.5; lignes.push(`• mot oublié : « ${o.a} » (−0,5)`); }
      else { pts += 0.5; lignes.push(`• mot en trop : « ${o.b} » (−0,5)`); }
    }
    const note = Math.max(0, Math.round((10 - pts) * 4) / 4);
    const nb = ops.filter(o => o.t !== "=").length;
    const analyse = (nb ? nb + " erreur" + (nb > 1 ? "s" : "") + " relevée" + (nb > 1 ? "s" : "")
        + " en comparant ta copie au texte, mot à mot (barème indicatif : −0,5 par mot mal écrit, oublié ou en trop, −0,25 par majuscule) :\n"
        + lignes.slice(0, 60).join("\n") + (lignes.length > 60 ? "\n• …" : "")
      : "Aucune erreur de mot : bravo !")
      + "\n\nLa ponctuation n'est pas comptée ici : compare-la toi-même au texte ci-dessous.";
    return {
      verdict: note >= 8 ? "correct" : note >= 4 ? "partial" : "incorrect",
      note, bareme: 10, bareme_du_sujet: true, analyse,
      solution: d.texte + (d.source ? "\n\n" + d.source : ""),
    };
  }

  window.MB_DICTEE = { html, monter, arreter, noter, _groupes: groupes, _aligner: aligner };
})();
