/* POLYMATHES — supprimer-annales-non-couvertes.js

   Supprime les annales contenant au moins un exercice qui exige une
   CONSTRUCTION GÉOMÉTRIQUE LIBRE — reproduire une figure, tracer un cercle et
   ses diamètres, construire un patron — c'est-à-dire une production qu'aucun
   widget de la banque ne permet une fois trace.js écarté.

   Les tracés dans un repère (grapheur.js, diagrammes.js) et sur quadrillage
   (quadrillage.js) restent couverts : les sujets qui n'exigent que cela sont
   CONSERVÉS.

   ── SÉCURITÉ ──────────────────────────────────────────────────────────────
   Par défaut le script ne supprime RIEN : il liste. La suppression exige
   --supprimer, et elle est précédée d'un export JSON complet des sujets visés
   dans sauvegarde-annales-<date>.json, qui permet de les réimporter.

   ── USAGE (PowerShell) ────────────────────────────────────────────────────
     node supprimer-annales-non-couvertes.js              # liste seulement
     node supprimer-annales-non-couvertes.js --supprimer  # supprime
*/

"use strict";
const fs = require("fs");
const { Pool } = require("pg");

const SUPPRIMER = process.argv.includes("--supprimer");

/* Chaque entrée : le PDF, puis la consigne qui a motivé le classement.
   Elle est affichée avant toute suppression pour que la décision reste
   vérifiable plutôt que d'être prise sur un simple nom de fichier. */
const CIBLES = [
  ["Brevet_12_septembre_2022.pdf",
   "construire un carré potager en utilisant des planches en bois et en suivant le montageci-dessous. Le"],
  ["Brevet_16_septembre_2016.pdf",
   "Tracer un cercledecentre O, puis tracer deux dia- mètresperpendiculaires[AB]et[CD]. 2. Placerlemilie"],
  ["Brevet_29_juin_2017.pdf",
   "Traceràmainlevéel’alluredelafigureobte- nuequandonexécutecescript. 4. Onmodifielescriptinitialpourob"],
  ["Brevet_8_9_2025_Polynesie_DV.pdf",
   "tracer la figure représentée ci-dessous sur laquelle la flèche indique l’orientation du lutin au déb"],
  ["Brevet_Aix_Marseille_juin_2002.pdf",
   "reproduire. N M Elle est fournie pour préciser la position des points.L’unitéestlecentimètre. 1. Le "],
  ["Brevet_Amerique_du_Nord_9_juin_2015.pdf",
   "tracer le patron de cette pyramide à l’échelle1/800. a. Calculer les dimensions nécessaires de ce D "],
  ["Brevet_Amerique_du_Nord_juin_2006.pdf",
   "reproduire. "],
  ["Brevet_Amerique_du_Sud_16_novembre_2022.pdf",
   "construire un carré potager en utilisant des planches en bois et en suivant le montageci-dessous. Le"],
  ["Brevet_Amerique_du_Sud_novembre_2006.pdf",
   "hachurer la partie de l’axequineconvientpas). "],
  ["Brevet_Amerique_du_Sud_novembre_2008.pdf",
   "reproduire. LespointsM,OetQsontalignésainsiquelespointsN,OetP. Lessegments[OM]et[OQ]sontdesdiamètres"],
  ["Brevet_Amerique_du_Sud_novembre_2009.pdf",
   "Construire le rectangle OMNE de même aire que le carréOABC, avec M appartenant au segment [OC]. Amér"],
  ["Brevet_AntillesGuyane_juin_2005.pdf",
   "reproduire. ABCestuntriangletelque: E AB=8cm,AC=6,4cmetBC=4,9cm. B LepointEappartientàlademi-droite["],
  ["Brevet_Antilles_Guyane_27_juin_2019.pdf",
   "tracer le motif ci-dessous à l’aide de leur ordinateur. Ils com- mencenttousparlescriptcommunci-dess"],
  ["Brevet_Antilles_Guyane_septembre_2005.pdf",
   "reproduire.Ellen’estpasconformeauxmesuresdonnées. F C Ondonne:AB=18cm;BC=12cm;BE=7,5 B cm;BF=5cm;AE="],
  ["Brevet_Asie_23_juin_2011.pdf",
   "reproduire P G I Y T Lesdroites(TP)et(YG)sontsécantesenI. Ondonneleslongueurs:IP=5cm;IG=7cm;IY=1,4cm"],
  ["Brevet_Asie_25_juin_2018.pdf",
   "construire un garage danslefonddesonjardin. Sur le schéma ci-contre, la partie hachuréereprésente le"],
  ["Brevet_Asie_9_06_2025_JCS_FH2.pdf",
   "tracer un hexagone à partir de 6 triangles équilatérauxcommesurlafigureci-contre. Pourcela,ilcommenc"],
  ["Brevet_Asie_juin_2008.pdf",
   "Tracer en vraie grandeur le triangle SBD et H placerlepointH. 4. CalculerSH. B C 5. Calculerlevolume"],
  ["Brevet_Asie_juin_2014.pdf",
   "Construire un agrandissement de cet hexagone de rapport 10. (aucune justification de la construction"],
  ["Brevet_Asie_secours_21_juin_2021.pdf",
   "TraceràmainlevéeunealluredumotifAdéfiniparlebloc«MotifA». 2. Aprèsavoircliquésurledrapeauvert,l’écra"],
  ["Brevet_Bordeaux_Serie_professionnelle_juin_2002.pdf",
   "construire un ove, figure Dansuneusine,lafabricationdetigesmétal- géométriqueayantlaformed’unœuf. li"],
  ["Brevet_Centres_etrangers_10_juin_2024.pdf",
   "dessiner en grandeurréelle son chapeau,il a besoin de calculer la mesure de l’angle ′ ′ MSMquiestpro"],
  ["Brevet_Centres_etrangers_14_juin_2019.pdf",
   "construire les figures de la partie 1 et préciser alors la figure associée à chacundesscripts. "],
  ["Brevet_Centres_etrangers_17_juin_2017.pdf",
   "construire A· uneétagèreABC : AB 65cm;AC 72cmetBC 97cm B· ·C = = = Ilréfléchit quelques minutes et a"],
  ["Brevet_Centres_etrangers_Nice_juin_2004.pdf",
   "Reproduire la figure en dimen- N M sionsréelles. 2. CalculerleslongueursBUetBO. O 3. Sestunpoint dus"],
  ["Brevet_Grece_1_18_juin_2019.pdf",
   "colorier.Elledécidedepartird’unmotifayantlaformed’unlosange. Al’aided’unlogicieldeprogrammationassis"],
  ["Brevet_Groupe_Est_septembre_2002.pdf",
   "Construire,envraiegrandeur,lafaceABCDetplacerlepointL. 2. a. CalculerBD(ondonneraunevaleurarrondieau"],
  ["Brevet_Groupe_Est_septembre_2002_2.pdf",
   "Construire,envraiegrandeur,lafaceABCDetplacerlepointL. 2. a. CalculerBD(ondonneraunevaleurarrondieau"],
  ["Brevet_Groupe_Ouest_septembre_2003.pdf",
   "Tracer la perpendiculaire à (AB) passant par O. Elle coupe [AB] en P et [DC]enN.Desquestions3aet3bdé"],
  ["Brevet_Groupement_Sud_4_27_juin_2006.pdf",
   "reproduire. A B LespointsA,CetFsontalignés,ainsiquelespoints B,CetG. C Lesdroites(AB)et(GF)sontparal"],
  ["Brevet_Liban_juin_2007.pdf",
   "Tracer(cid:129)laparallèleàla droite(AC)passantparBquicoupeladroite(AO)enD.Calculerlalongueur BD. "],
  ["Brevet_Liban_juin_2009.pdf",
   "construire un muret afin de partager ce terrain en deux parcelles de même aire, soit 1200m2parparcel"],
  ["Brevet_Metropole_Antilles_Guyane_26_juin_2023.pdf",
   "dessiner cet escalier. (1cm danslaréalité est représentépar1pasdansle 2 s’orienterà 90 programme.) R"],
  ["Brevet_Metropole_Antilles_Guyane_septembre_2011.pdf",
   "Construire en vraie grandeur la faceACFD. 2. Calculerlevolumedeceprisme. "],
  ["Brevet_Metropole_La_Reunion_2_20_septembre_2018.pdf",
   "tracer un rectanglecommeci-contre. Ceprogrammecomportedeuxvariables(Longueur)et(Largeur) quireprésen"],
  ["Brevet_Metropole_La_Reunion_AntillesGuyane_16_septembre_2019.pdf",
   "Dessineràmainlevéelafriseobtenueaveccenouveauprogramme. 3. Onutilisemaintenantleblocmotifci-dessous."],
  ["Brevet_Metropole_La_Reunion_Mayotte_29_juin_2010.pdf",
   "Dessiner en vraie grandeur le triangle ABC à partir des deux points B et C donnéssurl’annexe1. 2. Qu"],
  ["Brevet_Metropole_sept_2025_DV.pdf",
   "tracer la vue du dessus de la table? ProgrammeA ProgrammeB ProgrammeC Quand estcliqué Quand estcliqu"],
  ["Brevet_NouvelleCaledonie_6_decembre_2011.pdf",
   "construire desplotsen bétonpourborder destrottoirs.Ces plotssont formésd’uncylindrederévolutionsurmo"],
  ["Brevet_NouvelleCaledonie_mars_2010_2009.pdf",
   "reproduire Unepyramiderégulièredesommet Sapour baselecarréABCDtel queAB=5cmetsahauteur[SH]estde10cm."],
  ["Brevet_Nouvelle_Caledonie_13_decembre_2022.pdf",
   "Dessiner sur la copie le motif correspondant au répéter 4 fois scriptScratchci-contre,lestyloétanten"],
  ["Brevet_Nouvelle_Caledonie_decembre_2002.pdf",
   "Construire uncarréABCD et le triangle équilatéralABE,extérieurà ABCD, ayantle côtécommun[AB]telqueAB"],
  ["Brevet_Polynesie_11_septembre_2023.pdf",
   "tracer. Compléterleslignes2et4deceblocsurl’ANNEXEàrendreaveclacopie. 1 Quand estcliqué 3. Lescriptci"],
  ["Brevet_Polynesie_25_juin_2021.pdf",
   "tracer un carré. Pour cela, indiquerleslettresdesinstructionsàsupprimerouàmodifier,etpréciserlesmodi"],
  ["Brevet_Polynesie_juin_2002.pdf",
   "Construire le patron d’un pyramide régulière SABCD de sommet S. Sa base est un carréABCD.OndonneAC=4"],
  ["Brevet_Polynesie_juin_2009.pdf",
   "reproduire. Dansunverreàpiedayantlaformed’uncônederévolutiondanssapartiesupérieure,onversedu siropde"],
  ["Brevet_Polynesie_septembre_2006.pdf",
   "Construire le cercle (C) circonscrit au triangle ABC en précisant le centre et le rayon. b. Montrerq"],
  ["Brevet_Pondichery_avril_2006.pdf",
   "tracer laparallèleàladroite(AC)passantparE;ellecoupe[BC]enF. 2. CalculerleslongueursFEetBF. 3. Calcu"],
  ["Brevet_Pondichery_mai_2008.pdf",
   "Tracer: lesegmentdeladroite(d )représentantlenombredekilomètreseffectuésparletrain1 1 • de0h00à15h00"],
  ["Brevet_juin_2003_5.pdf",
   "reproduire. 1. CalculerladistanceCD. 2. LespointsFetGappartiennentrespectivementauxsegments[BC]et[AB"],
  ["Brevet_juin_2003_6.pdf",
   "Placer le point M et construireladroite(d)parallèle ladroite(AC)passantpar M.ladroite(d) coupe[AB]au"],
  ["Brevet_juin_2005.pdf",
   "reproduire. ABCestuntriangletelque: AB=8cm,AC=6,4cmet E B BC=4,9cm. A LepointEappartientàlademi-droi"],
  ["Brevet_juin_2008.pdf",
   "reproduire. L’intégrale2008 A.P.M.E.P. M E B A C N F Lesdroites(BC)et(MN)sontparallèles. Ondonne:AB="],
  ["Brevet_septembre_2010.pdf",
   "Dessineràl’échelle letriangleSHIpuisletriangleSABreprésentant 10 unedesfaceslatéralesdelapyramide. b"],
  ["DNB_generale_Sujet_2026_06_15_Asie_DV_v3.pdf",
   "tracer un triangle équilatéral et le bloc carré permet de construireuncarré: Asie 6 15juin2026 Sujet"],
  ["brevet_aix_marseille_juin_2000_dv.pdf",
   "tracer en vraie grandeur le triangle A OHA,rectangle en H.Onlaissera les traitsde (C) O construction"],
  ["brevet_caen_sept_2000_dv.pdf",
   "Dessiner sur la copie le triangleMNO en vraie grandeur. Àpartirdecetriangle,construireunpatronde lap"],
  ["brevet_centres_etrangers_juin_2000_dv.pdf",
   "construire cette figure en vraiegrandeur(laisserlestraitsdeconstructionapparents). 2. Démontrerquele"],
  ["brevet_metropole_sept_2020_dv_2.pdf",
   "dessiner une éolienne avec le logiciel Scratch;elleestforméede3palesquitournentautour d’unaxecentral"],
  ["brevet_polynesie_sept_2020_dv.pdf",
   "Dessineràmainlevéelafigureobtenueaveclescriptprincipal. 4. a. Sansmodifierlescriptprincipal,onaobten"],
  ["brevet_pondichery_juin_2000_dv.pdf",
   "Construire∆etplacerM. (cid:129) 2. PlacersurlecercleunpointC. Démontrerquelademi-droite[CM)estlabiss"],
];

if (!process.env.DATABASE_URL) { console.error("\u2717 DATABASE_URL manquant."); process.exit(1); }

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

/* Le nom de fichier se retrouve dans image_url, pas dans title : les titres
   ont été réécrits par l'IA au dépôt et ne sont pas fiables pour un DELETE. */
function correspond(annale, fichier) {
  const u = String(annale.image_url || "");
  return u.endsWith("/" + fichier) || u === fichier || u.endsWith(fichier);
}

(async () => {
  const { rows } = await pool.query(
    "SELECT id, title, image_url, exam, year, duration, questions, content FROM annales"
  );
  console.log("Annales en base : " + rows.length);

  const vises = [];
  const introuvables = [];
  for (const [fichier, consigne] of CIBLES) {
    const trouves = rows.filter(a => correspond(a, fichier));
    if (!trouves.length) { introuvables.push(fichier); continue; }
    trouves.forEach(a => vises.push({ a, fichier, consigne }));
  }

  console.log("\nSujets vis\u00e9s : " + vises.length);
  vises.forEach(v => {
    console.log("\n  \u25a4 " + v.a.title + "   (id " + v.a.id + ")");
    console.log("    motif : " + v.consigne);
  });

  if (introuvables.length) {
    console.log("\n\u26a0 " + introuvables.length + " PDF sans annale correspondante en base :");
    introuvables.forEach(f => console.log("    " + f));
    console.log("  (d\u00e9j\u00e0 supprim\u00e9s, ou jamais import\u00e9s \u2014 rien \u00e0 faire)");
  }

  if (!SUPPRIMER) {
    console.log("\n\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500");
    console.log("  Rien n'a \u00e9t\u00e9 supprim\u00e9. Relance avec --supprimer pour agir.");
    console.log("\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500");
    await pool.end();
    return;
  }

  if (!vises.length) { console.log("\nRien \u00e0 supprimer."); await pool.end(); return; }

  /* Sauvegarde AVANT le DELETE : sans elle, une erreur de classement de ma
     part co\u00fbterait le sujet d\u00e9finitivement. */
  const horodatage = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const nom = "sauvegarde-annales-" + horodatage + ".json";
  fs.writeFileSync(nom, JSON.stringify(vises.map(v => v.a), null, 2), "utf8");
  console.log("\n\u2713 Sauvegarde \u00e9crite : " + nom
    + "  (" + Math.round(fs.statSync(nom).size / 1024) + " Ko)");

  const ids = vises.map(v => v.a.id);
  const res = await pool.query("DELETE FROM annales WHERE id = ANY($1::int[])", [ids]);
  console.log("\u2713 " + res.rowCount + " annale(s) supprim\u00e9e(s).");
  console.log("  Restantes : " + (rows.length - res.rowCount));
  console.log("\n  Les PDF restent dans public/annales-pdf : pense \u00e0 les retirer");
  console.log("  du d\u00e9p\u00f4t si tu ne comptes pas r\u00e9importer ces sujets.");

  await pool.end();
})().catch(e => { console.error("\u2717 " + e.message); process.exit(1); });
