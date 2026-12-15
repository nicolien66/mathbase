/* Copie des PDF ajoutés depuis l'administration dans Object Storage (Scaleway).
   Le disque du conteneur est effacé à chaque arrêt : le bucket fait foi.
   Sans les variables S3_*, ce module ne fait rien (ordinateur local, Railway). */
const fs = require("fs");
const path = require("path");
const { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");

const { S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY } = process.env;
const actif = !!(S3_BUCKET && S3_ACCESS_KEY && S3_SECRET_KEY);
const PREFIXE = "annales-pdf/";
const DOSSIER = path.join(__dirname, "public", "annales-pdf");
const NOM_VALIDE = /^[A-Za-z0-9._-]+\.pdf$/i;

const s3 = actif && new S3Client({
  region: process.env.S3_REGION || "fr-par",
  endpoint: process.env.S3_ENDPOINT || "https://s3.fr-par.scw.cloud",
  forcePathStyle: true,
  credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_KEY },
});

async function envoyer(nom, buffer) {
  if (!actif) return;
  await s3.send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: PREFIXE + nom, Body: buffer, ContentType: "application/pdf" }));
}

/* Réécrit sur le disque un PDF absent, s'il existe dans le bucket. */
async function recuperer(nom) {
  if (!actif || !NOM_VALIDE.test(nom)) return false;
  const cible = path.join(DOSSIER, nom);
  if (fs.existsSync(cible)) return true;
  try {
    const r = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: PREFIXE + nom }));
    const contenu = Buffer.from(await r.Body.transformToByteArray());
    fs.mkdirSync(DOSSIER, { recursive: true });
    fs.writeFileSync(cible, contenu);
    return true;
  } catch (e) {
    if (e.name !== "NoSuchKey") console.error("[stockage] lecture " + nom + " :", e.message);
    return false;
  }
}

/* Au démarrage : on restaure tous les PDF du bucket absents du disque. */
async function restaurerTout() {
  if (!actif) return console.log("[stockage] Object Storage non configuré.");
  try {
    let suite, n = 0;
    do {
      const r = await s3.send(new ListObjectsV2Command({ Bucket: S3_BUCKET, Prefix: PREFIXE, ContinuationToken: suite }));
      for (const o of r.Contents || []) if (await recuperer(o.Key.slice(PREFIXE.length))) n++;
      suite = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (suite);
    console.log("[stockage] Object Storage actif : " + n + " PDF disponibles.");
  } catch (e) { console.error("[stockage] restauration :", e.message); }
}

/* Demande d'un PDF pas encore sur le disque : on va le chercher avant de le servir. */
async function middleware(req, res, next) {
  const m = req.path.match(/^\/annales-pdf\/([A-Za-z0-9._-]+\.pdf)$/i);
  if (m) await recuperer(m[1]);
  next();
}

module.exports = { actif, envoyer, recuperer, restaurerTout, middleware };
