/* ═══════════ COMPLÉTER SUR LE DOCUMENT ═══════════
   Widget des annales « à documents » : la partie du sujet à compléter (annexe,
   tableau, schéma, programme, carte) est affichée telle quelle, depuis le PDF,
   et l'élève écrit directement dans les pointillés, les cellules et les cadres
   vides, coche les cases, et — sur une carte ou une frise — place des repères.

   params = { widget: "annoter", pdf, morceaux: [[page, haut, bas, gauche, droite]],
              champs: [{ p, b: [x0, y0, x1, y1], t: "texte" | "case", g?, c? }],
              marqueurs: bool, consigne }
   (coordonnées en points PDF, pages comptées à partir de 0) */
(function () {
  "use strict";
  const ECH = 2;           /* résolution du rendu */
  const PAGES = {};

  function toile(url, n) {
    if (window.MB_ZONES && MB_ZONES.toile) return MB_ZONES.toile(url, n);
    const k = url + "|" + n;
    if (!PAGES[k]) PAGES[k] = pdfjsLib.getDocument({ url, isEvalSupported: false }).promise.then(d => d.getPage(n + 1)).then(async pg => {
      const vp = pg.getViewport({ scale: ECH });
      const c = document.createElement("canvas");
      c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      return { canvas: c, echelle: ECH };
    });
    return PAGES[k];
  }
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function installer(params, hote) {
    const url = "/" + String(params.pdf || "").replace(/^\//, "");
    const champs = params.champs || [];
    const valeurs = champs.map(() => "");
    let reperes = [];            /* { m: morceau, x, y (fractions), texte } */
    let mode = null;             /* "repere" : le prochain clic pose un repère */
    let fige = false;

    hote.innerHTML = `<div class="ann-boite">
      <div class="ann-consigne">${esc(params.consigne || "Complète directement sur le document.")}</div>
      ${params.marqueurs ? `<div class="ann-outils"><button type="button" class="annale-btn" data-ann="repere">➕ Ajouter un repère</button>
        <span class="ann-aide" id="ann-aide"></span></div>` : ""}
      <div class="ann-feuilles"></div>
      ${params.marqueurs ? `<div class="ann-liste" id="ann-liste"></div>` : ""}
    </div>`;
    const feuilles = hote.querySelector(".ann-feuilles");
    const blocs = [];

    params.morceaux.forEach((m, mi) => {
      const [p, a, b, x0, x1] = m;
      const f = document.createElement("div");
      f.className = "ann-feuille";
      f.style.aspectRatio = (x1 - x0) + " / " + (b - a);
      f.innerHTML = `<canvas></canvas><div class="ann-calque"></div>`;
      feuilles.appendChild(f);
      blocs.push({ f, m });
      toile(url, p).then(t => {
        const src = t.canvas || t, e = t.echelle || ECH;
        const cv = f.querySelector("canvas");
        cv.width = Math.round((x1 - x0) * e); cv.height = Math.round((b - a) * e);
        const g = cv.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
        g.drawImage(src, x0 * e, a * e, (x1 - x0) * e, (b - a) * e, 0, 0, cv.width, cv.height);
        /* taille de la page, pour situer les repères sur la page entière que voit le correcteur */
        blocs[mi].pw = src.width / e; blocs[mi].ph = src.height / e;
      }).catch(() => { f.innerHTML = `<div class="az-charge">Le document n'a pas pu être affiché.</div>`; });
      const calque = f.querySelector(".ann-calque");
      champs.forEach((c, i) => {
        if (c.p !== p) return;
        const [cx0, cy0, cx1, cy1] = c.b;
        if (cy1 < a - 1 || cy0 > b + 1) return;
        const pos = `left:${(cx0 - x0) / (x1 - x0) * 100}%;top:${(cy0 - a) / (b - a) * 100}%;`
          + `width:${(cx1 - cx0) / (x1 - x0) * 100}%;height:${(cy1 - cy0) / (b - a) * 100}%`;
        let el;
        if (c.t === "case") {
          el = document.createElement("button");
          el.type = "button"; el.className = "ann-case"; el.title = c.c || "";
          el.onclick = () => {
            if (fige) return;
            const coche = !valeurs[i];
            if (coche && c.g != null) champs.forEach((d, j) => { if (j !== i && d.g === c.g && d.t === "case") valeurs[j] = ""; });
            valeurs[i] = coche ? "x" : "";
            majCases();
          };
        } else {
          const haut = cy1 - cy0;
          el = document.createElement(haut > 30 ? "textarea" : "input");
          if (el.tagName === "INPUT") el.type = "text";
          el.className = "ann-champ"; el.spellcheck = true;
          el.placeholder = "";
          el.setAttribute("aria-label", c.c || "zone à compléter");
          el.dataset.h = String(Math.min(haut, 16));
          el.oninput = () => { valeurs[i] = el.value; };
        }
        el.dataset.i = String(i);
        el.style.cssText = pos;
        calque.appendChild(el);
      });
      /* repères (cartes, frises) */
      if (params.marqueurs) {
        f.addEventListener("click", ev => {
          if (mode !== "repere" || fige || ev.target.closest(".ann-champ,.ann-case,.ann-pin")) return;
          const r = f.getBoundingClientRect();
          reperes.push({ m: mi, x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height, texte: "" });
          mode = null; majOutils(); dessinerReperes();
          const ins = hote.querySelectorAll(".ann-liste input");
          if (ins.length) ins[ins.length - 1].focus();
        });
      }
    });

    /* taille du texte proportionnelle à l'affichage */
    function ajuster() {
      blocs.forEach(({ f, m }) => {
        const k = f.clientWidth / (m[4] - m[3]);
        f.querySelectorAll(".ann-champ").forEach(el => { el.style.fontSize = Math.max(10, Number(el.dataset.h) * k * 0.78) + "px"; });
        f.querySelectorAll(".ann-case").forEach(el => { el.style.fontSize = Math.max(11, el.clientHeight * 0.9) + "px"; });
      });
    }
    if (window.ResizeObserver) new ResizeObserver(ajuster).observe(feuilles);
    setTimeout(ajuster, 50);

    function majCases() {
      hote.querySelectorAll(".ann-case").forEach(el => {
        const v = valeurs[Number(el.dataset.i)];
        el.classList.toggle("coche", !!v); el.textContent = v ? "✗" : "";
      });
    }
    function majOutils() {
      const b = hote.querySelector('[data-ann="repere"]');
      if (b) b.classList.toggle("primary", mode === "repere");
      const a = hote.querySelector("#ann-aide");
      if (a) a.textContent = mode === "repere" ? "Clique sur la carte à l'endroit du repère." : "";
      blocs.forEach(({ f }) => f.classList.toggle("ann-vise", mode === "repere"));
    }
    function dessinerReperes() {
      blocs.forEach(({ f }) => f.querySelectorAll(".ann-pin").forEach(x => x.remove()));
      reperes.forEach((r, k) => {
        const f = blocs[r.m] && blocs[r.m].f;
        if (!f) return;
        const pin = document.createElement("div");
        pin.className = "ann-pin"; pin.textContent = String(k + 1);
        pin.style.left = (r.x * 100) + "%"; pin.style.top = (r.y * 100) + "%";
        pin.title = r.texte || "Repère " + (k + 1);
        /* déplacer un repère en le faisant glisser */
        pin.onpointerdown = ev => {
          if (fige) return;
          ev.preventDefault(); pin.setPointerCapture(ev.pointerId);
          const bouge = e2 => {
            const rc = f.getBoundingClientRect();
            r.x = Math.min(1, Math.max(0, (e2.clientX - rc.left) / rc.width));
            r.y = Math.min(1, Math.max(0, (e2.clientY - rc.top) / rc.height));
            pin.style.left = (r.x * 100) + "%"; pin.style.top = (r.y * 100) + "%";
          };
          pin.onpointermove = bouge;
          pin.onpointerup = () => { pin.onpointermove = null; };
        };
        f.appendChild(pin);
      });
      const liste = hote.querySelector("#ann-liste");
      if (liste) {
        liste.innerHTML = reperes.length
          ? reperes.map((r, k) => `<div class="ann-ligne"><span class="ann-num">${k + 1}</span>`
            + `<input type="text" data-r="${k}" value="${esc(r.texte)}" placeholder="Nom du repère (ville, fleuve, date…)"${fige ? " readonly" : ""}>`
            + (fige ? "" : `<button type="button" class="ann-suppr" data-s="${k}" aria-label="Supprimer">✕</button>`) + `</div>`).join("")
          : `<div class="ann-vide">Aucun repère placé pour l'instant.</div>`;
        liste.querySelectorAll("[data-r]").forEach(inp => { inp.oninput = () => { reperes[Number(inp.dataset.r)].texte = inp.value; }; });
        liste.querySelectorAll("[data-s]").forEach(b => { b.onclick = () => { reperes.splice(Number(b.dataset.s), 1); dessinerReperes(); }; });
      }
    }
    const br = hote.querySelector('[data-ann="repere"]');
    if (br) br.onclick = () => { mode = mode === "repere" ? null : "repere"; majOutils(); };
    if (params.marqueurs) dessinerReperes();

    const inst = {
      /* état lisible : sert aussi de résumé pour le correcteur */
      lire() {
        const reponses = [], cochees = [];
        champs.forEach((c, i) => {
          const v = (valeurs[i] || "").trim();
          if (!v || c.t === "case") return;
          reponses.push((c.c ? c.c + " → " : "zone " + (i + 1) + " → ") + v);
        });
        /* QCM : une ligne par item, avec toutes ses propositions et celle(s) cochée(s) */
        const items = [];
        champs.forEach((c, i) => {
          if (c.t !== "case") return;
          const g = c.g != null ? c.g : "c" + i;
          let it = items.find(x => x.g === g);
          if (!it) { it = { g, enonce: "", props: [], cochees: [] }; items.push(it); }
          const parts = String(c.c || "").split(" → ");
          const prop = (parts.length > 1 ? parts.slice(1).join(" → ") : parts[0]) || "proposition " + (it.props.length + 1);
          if (parts.length > 1 && !it.enonce) it.enonce = parts[0];
          it.props.push(prop);
          if ((valeurs[i] || "").trim()) it.cochees.push(prop);
        });
        items.forEach((it, k) => {
          cochees.push("item " + (k + 1) + (it.enonce ? " « " + it.enonce + " »" : "") + " : "
            + (it.cochees.length ? "l'élève a coché « " + it.cochees.join(" » et « ") + " »" : "AUCUNE case cochée")
            + " — propositions de l'item : " + it.props.map(p => "« " + p + " »").join(" ; "));
        });
        const out = { consigne: params.enonce || "", texte_document: params.texte_doc || "",
          zones_remplies: reponses, cases_cochees: cochees };
        /* Le correcteur voit la page entière du sujet : la position du repère
           y est donnée en pourcentage de la page (et non du cadre affiché). */
        if (params.marqueurs) out.reperes = reperes.map((r, k) => {
          const bl = blocs[r.m] || {}, m = bl.m || [];
          const [p, a, b, x0, x1] = m;
          if (bl.pw && bl.ph && m.length >= 5) {
            const px = (x0 + r.x * (x1 - x0)) / bl.pw, py = (a + r.y * (b - a)) / bl.ph;
            return { n: k + 1, nom: r.texte, position: "page " + p + " du sujet, à " + Math.round(px * 100) + " % de la largeur depuis la gauche et " + Math.round(py * 100) + " % de la hauteur depuis le haut de la page" };
          }
          return { n: k + 1, nom: r.texte, position: Math.round(r.x * 100) + " % depuis la gauche, " + Math.round(r.y * 100) + " % depuis le haut du document à compléter" };
        });
        out._valeurs = valeurs.slice();
        out._reperes = reperes.map(r => Object.assign({}, r));
        return out;
      },
      vide() { return !valeurs.some(v => v && v.trim()) && !reperes.length; },
      restaurer(e) {
        if (!e) return;
        (e._valeurs || []).forEach((v, i) => { if (i < valeurs.length) valeurs[i] = v || ""; });
        reperes = (e._reperes || []).map(r => Object.assign({}, r));
        hote.querySelectorAll(".ann-champ").forEach(el => { el.value = valeurs[Number(el.dataset.i)] || ""; });
        majCases(); dessinerReperes();
      },
      figer() {
        fige = true; mode = null; majOutils();
        hote.querySelectorAll(".ann-champ").forEach(el => { el.readOnly = true; });
        const b = hote.querySelector('[data-ann="repere"]'); if (b) b.disabled = true;
        dessinerReperes();
      },
      corriger() { this.figer(); return null; },
    };
    return { instance: () => inst };
  }

  window.MB_ANNOTER = { installer };
})();
