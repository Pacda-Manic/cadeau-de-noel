// Envoie les notifications aux téléphones inscrits : les messages avant le voyage (collection annonces, heure de France)
// et les alertes des vols (aller et retour). Lancé par GitHub : toutes les heures de décembre à avril, toutes les 10 min mi-avril.
// Secrets : FAMILLE_CODE (le code famille) et VAPID_PRIVATE (clé privée des notifications).
// Options : --essai (notification d'essai à tous), --simuler=2027-04-22T14:15:00Z (calcule sans rien envoyer).
import webpush from "web-push";
import { plan, duree, aHeure } from "../alertes-commun.js";

const PROJET = "bucarest-famille-w3hpl";
const API_KEY = "AIzaSyAovGR0H7tYzky5yE1Z1863ZQMmlIoTATA";
const VAPID_PUBLIC = "BCWyEX79kdWJyFaIbwSwrvl4lWWdpz0wjwMEdGfJdeeJnLfLcYzUil1UYwu7wNYWiiSTZoUXGNg_wGo4ak9Ese4";
const CODE = (process.env.FAMILLE_CODE || "").trim();
const essai = process.argv.includes("--essai");
const sim = (process.argv.find((a) => a.startsWith("--simuler=")) || "").split("=")[1];
if (!CODE) { console.error("FAMILLE_CODE manquant"); process.exit(1); }

const base = `https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents/familles/${CODE}`;
const val = (v) => v == null ? null : "stringValue" in v ? v.stringValue : "booleanValue" in v ? v.booleanValue
  : "integerValue" in v ? Number(v.integerValue) : "doubleValue" in v ? v.doubleValue : "nullValue" in v ? null : undefined;
const fields = (doc) => Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, val(v)]));

async function get(path) {
  const r = await fetch(`${base}/${path}?key=${API_KEY}`, { signal: AbortSignal.timeout(15000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${path} : ${r.status} ${await r.text()}`);
  return r.json();
}
async function list(coll) {
  const out = []; let token = "";
  do {
    const r = await fetch(`${base}/${coll}?key=${API_KEY}&pageSize=100${token ? "&pageToken=" + token : ""}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`${coll} : ${r.status} ${await r.text()}`);
    const j = await r.json();
    for (const d of j.documents || []) out.push({ id: d.name.split("/").pop(), ...fields(d) });
    token = j.nextPageToken || "";
  } while (token);
  return out;
}
async function put(path, obj) {
  const f = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === "number" ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) }]));
  const r = await fetch(`${base}/${path}?key=${API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: f }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${path} : ${r.status} ${await r.text()}`);
}
async function del(path) { try { await fetch(`${base}/${path}?key=${API_KEY}`, { method: "DELETE", signal: AbortSignal.timeout(15000) }); } catch (e) { console.log("suppression impossible", path, e.message); } }

async function envoyer(abonnes, msg) {
  let ok = 0;
  for (const a of abonnes) {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify(msg), { TTL: 1800, urgency: "high", timeout: 15000 });
      ok++;
    } catch (e) {
      console.log(`échec ${a.appareil || ""} ${a.id} : ${e.statusCode || e.message}`);
      if (e.statusCode === 404 || e.statusCode === 410) await del(`abonnes/${a.id}`); // téléphone désinscrit
    }
  }
  console.log(`« ${msg.title} » envoyée à ${ok}/${abonnes.length} téléphone(s)`);
  return ok;
}

const now = sim ? new Date(sim) : new Date();
const reglages = fields((await get("reglages/general")) || {});
const abonnes = await list("abonnes");
console.log(`${now.toISOString()} — ${abonnes.length} téléphone(s) inscrit(s)`);

if (!sim) webpush.setVapidDetails("https://github.com/Pacda-Manic/cadeau-de-noel", VAPID_PUBLIC, (process.env.VAPID_PRIVATE || "").trim());

if (essai) {
  await envoyer(abonnes, { title: "Bucarest en famille", body: "Essai : les alertes des vols arriveront bien sur ce téléphone.", tag: "essai" });
  process.exit(0);
}

// GitHub lance souvent la tâche en retard (parfois 30 à 60 min) : on rattrape jusqu'à 55 min,
// mais pour une même série (enregistrement aller, vol retour…) on n'envoie que la plus récente ; les plus anciennes sont juste notées.
const RATTRAPAGE = 55 * 60000;
const dues = plan(reglages).filter((a) => now - a.at >= 0 && now - a.at <= RATTRAPAGE
  && !(a.vol && now >= a.vol - (a.volRestant ? 0 : 180 * 60000))); // trop tard : avion parti, ou enregistrement fermé
const derniere = {};
for (const a of dues) derniere[a.stopKey] = a; // plan() est trié par heure : la dernière gagne
for (const a of dues) {
  try {
    const retard = now - a.at;
    if (reglages[a.stopKey]) { console.log(`${a.id} : arrêtée par la famille`); continue; }
    const sid = a.id.replace(/[^A-Za-z0-9-]/g, "_");
    if (await get(`alertes/${sid}`)) continue; // déjà envoyée
    if (derniere[a.stopKey] !== a) { // une plus récente de la même série part à sa place
      if (sim) { console.log(`[simulation] remplacée : ${a.title}`); continue; }
      await put(`alertes/${sid}`, { envoye: now.toISOString(), titre: "remplacée par la suivante" });
      continue;
    }
    let title = a.title;
    if (a.volRestant && a.vol && retard > 3 * 60000) { // le titre dit le vrai temps restant
      title = title.replace(/dans .*$/, `dans ${duree(Math.max(0, Math.round((a.vol - now) / 60000)))}`);
    }
    if (sim) { console.log(`[simulation] enverrait : ${title}`); continue; }
    const ok = await envoyer(abonnes, { title, body: a.body, tag: a.stopKey });
    if (ok > 0) { // sinon on réessaie au passage suivant
      try { await put(`alertes/${sid}`, { envoye: now.toISOString(), titre: title }); }
      catch (e) { console.error(`::error::${a.id} envoyée mais pas notée (risque de doublon) : ${e.message}`); }
    }
  } catch (e) { console.error(`::error::${a.id} : ${e.message}`); }
}

// Messages avant le voyage : envoyés une fois, jusqu'à 3 h après l'heure prévue (GitHub saute parfois un passage).
let annonces = [];
try { annonces = await list("annonces"); } catch (e) { console.error(`::error::annonces illisibles : ${e.message}`); }
for (const a of annonces) {
  try {
    const at = aHeure(`${a.date}T${a.heure || "10:00"}`, "Europe/Paris");
    if (!at || !a.titre) continue;
    const retard = now - at;
    if (retard < 0 || retard > 3 * 3600000) continue;
    const sid = `annonce-${a.id}-${a.date}-${a.heure || ""}`.replace(/[^A-Za-z0-9-]/g, "_");
    if (await get(`alertes/${sid}`)) continue; // déjà envoyé
    if (sim) { console.log(`[simulation] enverrait : ${a.titre}`); continue; }
    const ok = await envoyer(abonnes, { title: a.titre, body: a.texte || "", tag: `annonce-${a.id}` });
    if (ok > 0) {
      try { await put(`alertes/${sid}`, { envoye: now.toISOString(), titre: a.titre, texte: a.texte || "" }); }
      catch (e) { console.error(`::error::${sid} envoyé mais pas noté (risque de doublon) : ${e.message}`); }
    }
  } catch (e) { console.error(`::error::${a.id} : ${e.message}`); }
}
