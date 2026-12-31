/* ═══════════ PARCOURS ET ORIENTATION ═══════════
   Conversation avec l'IA Mistral pour aider l'élève à trouver un métier et un
   parcours d'études. Chaque élève ne voit que SES discussions : toutes les
   requêtes filtrent sur req.user.id (jeton), jamais sur une valeur envoyée.
   Coût et abus : réponses limitées par jour et par discussion.
   Variables facultatives : ORIENTATION_MAX_JOUR (30), MISTRAL_MODEL_ORIENTATION. */

const MAX_TEXTE = 800;          // caractères par réponse de l'élève
const MAX_PAR_DISCUSSION = 30;  // réponses de l'élève dans une même discussion

const PREMIERE_QUESTION = "Bonjour ! Je vais t'aider à trouver des idées de métiers et le parcours d'études qui va avec. " +
  "Pour commencer : en quelle classe es-tu, et quelles matières ou activités te plaisent le plus ?";

const CONSIGNES = `Tu es un conseiller d'orientation pour des élèves français (collège, lycée, début du supérieur).
Tu as déjà posé cette première question : « ${PREMIERE_QUESTION} »

Méthode :
- Pose UNE seule question à la fois, courte et concrète (goûts, matières, points forts, manière de travailler, durée d'études envisagée, contraintes). Tiens compte des réponses précédentes.
- Après 6 à 10 réponses, propose 2 ou 3 métiers. Pour chacun : en quoi il correspond à ce que l'élève a dit, puis le parcours d'études étape par étape depuis sa classe actuelle (spécialités, diplômes, voies possibles, y compris professionnelles et en apprentissage).
- Demande ensuite ce qu'il en pense et affine.

Règles :
- Réponds en français simple, en tutoyant, sans tableaux ni mise en forme Markdown.
- N'invente jamais de chiffres (salaires, taux d'admission), de dates ni d'établissements. Si tu n'es pas sûr, dis-le.
- Invite à vérifier sur onisep.fr, Parcoursup et auprès du professeur principal ou d'un psychologue de l'Éducation nationale.
- Ne demande jamais de nom, d'adresse, de téléphone, d'établissement ni d'information de santé.
- Présente toutes les voies à tous, sans supposer selon le prénom, le genre ou l'origine.
- Si la demande sort de l'orientation, ramène gentiment au sujet.
- Si l'élève exprime une détresse ou des idées suicidaires, arrête le questionnaire, réponds avec bienveillance, indique le 3114 (gratuit, 24 h/24) et le 15 ou le 112 en cas d'urgence, et encourage à en parler à un adulte de confiance.`;

/* Filet de sécurité qui ne dépend pas de l'IA : ces formulations reçoivent
   toujours les numéros d'aide. */
const DETRESSE = /suicid|me tuer|mourir|en finir avec (la|ma) vie|plus envie de vivre|me faire du mal|me mutil|scarifi/i;
const AIDE = "Ce que tu écris compte, et tu n'as pas à rester seul avec ça. Tu peux appeler le 3114 (gratuit, jour et nuit). " +
  "En cas de danger immédiat, appelle le 15 ou le 112. Parle-en aussi dès aujourd'hui à un adulte en qui tu as confiance.";

module.exports = function orientation(app, { pool, auth, erreurServeur, mistralUrl, estFermee }) {
  const MAX_JOUR = Number(process.env.ORIENTATION_MAX_JOUR) || 30;
  const MODELE = process.env.MISTRAL_MODEL_ORIENTATION || "mistral-small-latest";

  const pret = (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS orientation_discussions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      titre TEXT NOT NULL,
      messages JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now())`);
    await pool.query("CREATE INDEX IF NOT EXISTS idx_orientation_user ON orientation_discussions (user_id, updated_at DESC)");
    /* compteur à part : supprimer une discussion ne remet pas la limite à zéro */
    await pool.query(`CREATE TABLE IF NOT EXISTS orientation_usage (
      user_id INTEGER NOT NULL, jour DATE NOT NULL, n INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, jour))`);
  })();
  pret.catch(e => console.error("[orientation] tables non créées :", e.message));

  async function demanderIA(messages) {
    const key = process.env.MISTRAL_KEY;
    if (!key) throw new Error("Clé MISTRAL_KEY manquante.");
    const r = await fetch(mistralUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: MODELE, temperature: 0.5, max_tokens: 900, safe_prompt: true,
        messages: [{ role: "system", content: CONSIGNES },
          ...messages.map(m => ({ role: m.role, content: m.content }))],
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) throw new Error("Mistral HTTP " + r.status);
    const d = await r.json();
    const texte = d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
    if (typeof texte !== "string" || !texte.trim()) throw new Error("Réponse vide de Mistral.");
    return texte.replace(/\*\*|^#+ /gm, "").trim();
  }

  /* Réserve une réponse sur le quota du jour ; false si la limite est atteinte. */
  async function reserver(userId) {
    const { rows } = await pool.query(
      `INSERT INTO orientation_usage (user_id, jour, n) VALUES ($1, CURRENT_DATE, 1)
       ON CONFLICT (user_id, jour) DO UPDATE SET n = orientation_usage.n + 1
       WHERE orientation_usage.n < $2 RETURNING n`, [userId, MAX_JOUR]);
    return rows.length > 0;
  }
  const rendre = userId => pool.query(
    "UPDATE orientation_usage SET n = GREATEST(n - 1, 0) WHERE user_id = $1 AND jour = CURRENT_DATE", [userId]);

  const lire = (req) => {
    const t = req.body && typeof req.body.texte === "string" ? req.body.texte.trim() : "";
    return t && t.length <= MAX_TEXTE ? t : null;
  };
  const idValide = v => /^\d{1,9}$/.test(v) ? Number(v) : null;

  /* Fabrique la réponse à la suite de `avant` ; null si elle n'a pas pu être obtenue
     (la requête a alors déjà reçu son message d'erreur). */
  async function repondre(req, res, avant, texte) {
    const moi = { role: "user", content: texte };
    const urgent = DETRESSE.test(texte);
    if (!(await reserver(req.user.id))) {
      res.status(429).json({ error: urgent ? AIDE : "Tu as atteint la limite de réponses pour aujourd'hui. Reviens demain !" });
      return null;
    }
    let reponse;
    try {
      reponse = await demanderIA([...avant, moi]);
      if (urgent && !reponse.includes("3114")) reponse = AIDE + "\n\n" + reponse;
    } catch (e) {
      console.error("[orientation]", e.message);
      if (urgent) reponse = AIDE;
      else {
        await rendre(req.user.id);
        res.status(503).json({ error: "Le conseiller est momentanément indisponible. Réessaie dans un instant." });
        return null;
      }
    }
    return [moi, { role: "assistant", content: reponse }];
  }

  /* Caché aux élèves par l'administrateur (page Admin) : toute l'API leur est fermée. */
  app.use("/orientation/discussions", auth, async (req, res, next) => {
    try {
      if (await estFermee(req.user)) return res.status(403).json({ error: "Parcours et orientation n'est pas disponible pour le moment." });
      next();
    } catch (e) { erreurServeur(req, res, e); }
  });

  app.get("/orientation/discussions", auth, async (req, res) => {
    try {
      await pret;
      const { rows } = await pool.query(
        "SELECT id, titre, created_at, updated_at FROM orientation_discussions WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100",
        [req.user.id]);
      res.set("Cache-Control", "no-store").json({ question: PREMIERE_QUESTION, discussions: rows });
    } catch (e) { erreurServeur(req, res, e); }
  });

  app.get("/orientation/discussions/:id", auth, async (req, res) => {
    try {
      await pret;
      const { rows } = await pool.query(
        "SELECT id, titre, messages FROM orientation_discussions WHERE id = $1 AND user_id = $2",
        [idValide(req.params.id), req.user.id]);
      if (!rows.length) return res.status(404).json({ error: "Discussion introuvable." });
      res.set("Cache-Control", "no-store").json(rows[0]);
    } catch (e) { erreurServeur(req, res, e); }
  });

  /* Nouvelle discussion : créée seulement à la première réponse de l'élève. */
  app.post("/orientation/discussions", auth, async (req, res) => {
    try {
      await pret;
      const texte = lire(req);
      if (!texte) return res.status(400).json({ error: `Écris une réponse de ${MAX_TEXTE} caractères au plus.` });
      const debut = [{ role: "assistant", content: PREMIERE_QUESTION }];
      const ajout = await repondre(req, res, [], texte);
      if (!ajout) return;
      const titre = texte.replace(/\s+/g, " ").slice(0, 70);
      const { rows } = await pool.query(
        "INSERT INTO orientation_discussions (user_id, titre, messages) VALUES ($1, $2, $3::jsonb) RETURNING id, titre, messages",
        [req.user.id, titre, JSON.stringify([...debut, ...ajout])]);
      res.json(rows[0]);
    } catch (e) { erreurServeur(req, res, e); }
  });

  app.post("/orientation/discussions/:id/messages", auth, async (req, res) => {
    try {
      await pret;
      const texte = lire(req);
      if (!texte) return res.status(400).json({ error: `Écris une réponse de ${MAX_TEXTE} caractères au plus.` });
      const id = idValide(req.params.id);
      const { rows } = await pool.query(
        "SELECT messages FROM orientation_discussions WHERE id = $1 AND user_id = $2", [id, req.user.id]);
      if (!rows.length) return res.status(404).json({ error: "Discussion introuvable." });
      const messages = rows[0].messages;
      if (messages.filter(m => m.role === "user").length >= MAX_PAR_DISCUSSION)
        return res.status(409).json({ error: "Cette discussion est complète. Commence un nouveau parcours." });
      /* sans la question d'ouverture : elle figure déjà dans les consignes */
      const ajout = await repondre(req, res, messages.slice(1), texte);
      if (!ajout) return;
      const maj = await pool.query(
        `UPDATE orientation_discussions SET messages = messages || $1::jsonb, updated_at = now()
         WHERE id = $2 AND user_id = $3 RETURNING id, titre, messages`,
        [JSON.stringify(ajout), id, req.user.id]);
      if (!maj.rows.length) return res.status(404).json({ error: "Discussion introuvable." });
      res.json(maj.rows[0]);
    } catch (e) { erreurServeur(req, res, e); }
  });

  app.delete("/orientation/discussions/:id", auth, async (req, res) => {
    try {
      await pret;
      await pool.query("DELETE FROM orientation_discussions WHERE id = $1 AND user_id = $2",
        [idValide(req.params.id), req.user.id]);
      res.json({ ok: true });
    } catch (e) { erreurServeur(req, res, e); }
  });
};
