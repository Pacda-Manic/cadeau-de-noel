// Met à jour le taux euros <-> lei du carnet (réglages et fiche « Monnaie ») avec le cours officiel de la Banque centrale européenne.
// Lancé par GitHub chaque lundi, et tous les jours autour du voyage (.github/workflows/taux.yml).
// Secret : FAMILLE_CODE. Option : --simuler (affiche sans rien écrire).
const CODE = (process.env.FAMILLE_CODE || "").trim();
if (!CODE) { console.error("FAMILLE_CODE manquant"); process.exit(1); }
const simuler = process.argv.includes("--simuler");
const base = `https://firestore.googleapis.com/v1/projects/bucarest-famille-w3hpl/databases/(default)/documents/familles/${CODE}`;
const KEY = "key=AIzaSyAovGR0H7tYzky5yE1Z1863ZQMmlIoTATA";

async function lire(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`réponse ${r.status}`);
  return r.text();
}
async function cours() {
  try {
    const x = await lire("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml");
    const taux = Number((x.match(/currency=['"]RON['"]\s+rate=['"]([\d.]+)['"]/) || [])[1]), date = (x.match(/time=['"]([\d-]+)['"]/) || [])[1];
    if (taux && date) return { taux, date };
    throw new Error("cours introuvable dans la page");
  } catch (e) { console.log(`BCE indisponible (${e.message}), deuxième source`); }
  const j = JSON.parse(await lire("https://api.frankfurter.dev/v1/latest?base=EUR&symbols=RON"));
  return { taux: j.rates.RON, date: j.date };
}
async function modifier(chemin, champ, valeur) {
  if (simuler) return console.log("simulation :", chemin.split("/")[0], champ, JSON.stringify(valeur));
  const r = await fetch(`${base}/${chemin}?updateMask.fieldPaths=${champ}&currentDocument.exists=true&${KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: { [champ]: valeur } }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`écriture ${champ} : ${r.status}`);
}

const { taux, date } = await cours();
const reglages = JSON.parse(await lire(`${base}/reglages/general?${KEY}`));
const v = reglages.fields?.taux || {}, ancien = Number(v.doubleValue ?? v.integerValue ?? 0);
// Un cours absurde (page cassée) ne doit pas fausser l'appli.
if (!(taux > 3 && taux < 9)) { console.error(`::error::taux refusé : ${taux}`); process.exit(1); }
if (taux !== ancien) await modifier("reglages/general", "taux", { doubleValue: taux });

const texte = JSON.parse(await lire(`${base}/infos/info-16?${KEY}`)).fields?.texte?.stringValue || "";
const jour = new Date(date + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const neuf = texte.replace(/1 € = [\d,.]+ lei au [^:]*? :/, `1 € = ${String(taux).replace(".", ",")} lei au ${jour} :`);
if (neuf !== texte) await modifier("infos/info-16", "texte", { stringValue: neuf });
console.log(`Taux du ${date} : 1 € = ${taux} lei (avant : ${ancien})`);
