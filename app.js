import { FIREBASE, VAPID_PUBLIC } from "./config.js";
import { bandeau, DEFAUTS, TRAJETS, hh } from "./alertes-commun.js";
import { openStore, COLLS, ESSENTIELLES } from "./store.js";
import { initJeux, vJeux, overlayJeu, actJeu, submitJeu, semerChasse } from "./jeux.js";
import { cadeauVu, montrerCadeau, brancherCadeau, rejouerCadeau, montrerNom } from "./cadeau.js";

/* ---------- Petits outils ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
const eur = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const lei = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " lei";
const num = (s) => { const v = String(s ?? "").replace(/[\s€]/g, "").replace(/lei$/i, ""); if (!/^-?\d+([.,]\d+)?$/.test(v)) return null; const n = parseFloat(v.replace(",", ".")); return Number.isFinite(n) ? n : null; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const byOrdre = (a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.id).localeCompare(String(b.id));
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dateFR = (iso) => { if (!iso) return ""; const s = new Date(iso + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); return s.charAt(0).toUpperCase() + s.slice(1); };
const shortFR = (iso) => { if (!iso) return "?"; const d = new Date(iso + "T12:00"); return d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "").replace(/^./, (c) => c.toUpperCase()) + " " + d.getDate(); };
const dir = (o, d, m) => "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(o) + "&destination=" + encodeURIComponent(d) + "&travelmode=" + (m || "driving");
const mapq = (q) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
const CATS = ["Repas", "Transport", "Visites", "Courses", "Souvenirs", "Autre"];
const MODES = [["driving", "En voiture (Uber, Bolt)"], ["walking", "À pied"], ["transit", "Transports en commun"]];
const ARTS = [["plane", "Avion"], ["parl", "Parlement"], ["green", "Serre"], ["church", "Église en bois"], ["none", "Aucun dessin"]];

/* ---------- Mode vampire (sur ce téléphone seulement) ---------- */
let vamp = localStorage.getItem("bucarest-theme") === "vampire";
const Vt = (normal, vampire) => (vamp ? vampire : normal);
function applyTheme(anim) {
  document.documentElement.classList.toggle("vamp", vamp);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", vamp ? "#1a0509" : "#0a2563");
  // Le service worker lit ce choix pour habiller les notifications des vols.
  if ("caches" in window) caches.open("pref-bucarest").then((c) => c.put("./theme", new Response(vamp ? "vampire" : "normal"))).catch(() => {});
  if (anim && vamp) chauvesSouris();
}
function chauvesSouris() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 9; i++) {
    const b = document.createElement("span");
    b.className = "bat"; b.textContent = "🦇"; b.setAttribute("aria-hidden", "true");
    b.style.top = 8 + Math.random() * 70 + "vh"; b.style.fontSize = 22 + Math.random() * 30 + "px"; b.style.animationDelay = Math.random() * 0.7 + "s";
    document.body.append(b); setTimeout(() => b.remove(), 3600);
  }
}
applyTheme(false);
let rires = [];
const VALISE_VAMP = ["🧄 Une gousse d'ail de moins", "⚰️ Le cercueil se remplit", "🩸 Scellé dans le sang", "🦇 Le Comte approuve"];

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg; document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

/* ---------- État ---------- */
const APP_VERSION = "v29"; // la même que VERSION dans sw.js : affichée dans les Réglages pour savoir si un téléphone est à jour
const S = { reglages: [], jours: [], etapes: [], infos: [], valise: [], depenses: [], jeu: [], chasse: [], alertes: [] };
const loaded = new Set();
let store = null;
let code = "";
let view = localStorage.getItem("bucarest-vue") || "programme";
let edit = localStorage.getItem("bucarest-edit") === "1";
let lastError = "";
let scrolledToday = false;
const R = () => (S.reglages.find((r) => r.id === "general") || {});

/* ---------- Démarrage ---------- */
function readCode() {
  const m = (location.hash + location.search).match(/f=([A-Za-z0-9-]{8,64})/);
  if (m) { const c = m[1].toLowerCase(); localStorage.setItem("bucarest-famille", c); return c; }
  return localStorage.getItem("bucarest-famille") || "";
}

async function start() {
  code = readCode();
  if (!code) return welcome();
  // Le cadeau de Noël passe avant le carnet, tant que ce téléphone ne l'a pas ouvert.
  const cadeau = !cadeauVu();
  if (cadeau) montrerCadeau(); else montrerNom();
  try {
    store = await openStore(FIREBASE, code);
  } catch (e) {
    console.error(e);
    document.body.innerHTML = `<main class="welcome"><div class="box"><h1>${cadeau ? "🎁" : "Bucarest en famille"}</h1>
      <p>L'appli n'a pas pu démarrer. Ouvrez-la une première fois avec du réseau, puis réessayez.</p>
      <button class="btn primary" type="button" onclick="location.reload()">Réessayer</button></div></main>`;
    return;
  }
  if (cadeau) brancherCadeau(store);
  initJeux({ S, store: () => store, esc, toast, uid, openDialog, render, edit: () => edit });
  store.onError = (e) => { console.error(e); lastError = (e && e.code === "permission-denied") ? "Accès refusé : vérifiez le lien famille." : "Problème de synchronisation : " + (e && e.message || e); render(); };
  // Une collection refusée compte quand même comme chargée (liste vide) ; son erreur reste affichée tant qu'elle ne répond pas.
  let errCol = "";
  for (const c of COLLS) store.sub(c,
    (arr) => { S[c] = arr; loaded.add(c); if (lastError && (!errCol || errCol === c)) { lastError = ""; errCol = ""; } scheduleRender(); },
    () => { errCol = c; loaded.add(c); scheduleRender(); });
  trySeed();
  render();
}

// Remplit une famille vide avec le carnet de départ. seed.js n'existe que sur l'ordinateur (jamais en ligne).
async function trySeed() {
  let seed;
  try { seed = (await import("./seed.js")).default; } catch { return; }
  try {
    if (await store.isEmptyOnServer()) { await store.seed(seed); toast("Carnet de départ installé"); }
  } catch (e) { console.warn("Remplissage impossible pour l'instant", e); }
}

function welcome() {
  document.body.innerHTML = `<main class="welcome"><div class="box">
    <h1>${cadeauVu() ? "Bucarest en famille" : "Carnet de famille"}</h1>
    <p>Pour ouvrir le carnet, collez ici le lien ou le code famille qu'on vous a envoyé.</p>
    <input id="w-code" placeholder="Lien ou code famille" autocomplete="off" autocapitalize="off" spellcheck="false">
    <button class="btn primary" id="w-go" type="button">Ouvrir le carnet</button>
    <button class="btn" id="w-new" type="button" hidden>Créer un nouveau carnet</button>
  </div></main>`;
  $("#w-go").onclick = () => {
    const v = $("#w-code").value.trim().toLowerCase().replace(/\s+/g, "");
    const m = v.match(/f=([A-Za-z0-9-]{8,64})/) || v.match(/^([A-Za-z0-9-]{8,64})$/);
    if (!m) return toast("Code introuvable : collez tout le lien");
    localStorage.setItem("bucarest-famille", m[1]);
    location.replace(location.pathname + "#f=" + m[1]); location.reload();
  };
  import("./seed.js").then(() => {
    const b = $("#w-new"); b.hidden = false;
    b.onclick = () => { const c = newCode(); localStorage.setItem("bucarest-famille", c); location.replace(location.pathname + "#f=" + c); location.reload(); };
  }).catch(() => {});
}

function newCode() {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  const r = crypto.getRandomValues(new Uint8Array(16));
  const s = Array.from(r, (x) => a[x % a.length]).join("");
  return s.match(/.{4}/g).join("-");
}

/* ---------- Rendu ---------- */
let pending = false, lastBanner = null, lastOverlay = "";
function scheduleRender() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; render(); });
}

// Ne pas effacer ce que quelqu'un est en train de taper quand une modification arrive d'un autre téléphone.
function typing() {
  const a = document.activeElement;
  return a && $("#app") && $("#app").contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "checkbox";
}
let deferred = false;
document.addEventListener("focusout", () => { if (deferred) setTimeout(() => { if (!typing()) { deferred = false; render(); } }, 0); });

// Garde ce qui est en cours de saisie dans les formulaires de la page quand elle se redessine.
function saveForms() {
  const out = {};
  document.querySelectorAll("#app form[data-form]").forEach((f) => {
    const v = {};
    for (const el of f.elements) {
      if (!el.name || el.type === "submit") continue;
      // Une liste laissée sur son choix de départ n'est pas gardée (le jour proposé doit suivre la date) ; un choix fait à la main, oui.
      if (el.tagName === "SELECT") { const d = [...el.options].find((o) => o.defaultSelected) || el.options[0]; if (!d || d.value === el.value) continue; }
      v[el.name] = el.type === "checkbox" ? el.checked : el.value;
    }
    out[f.dataset.form] = v;
  });
  return out;
}
function restoreForms(saved) {
  for (const [k, v] of Object.entries(saved)) {
    const f = document.querySelector(`#app form[data-form="${k}"]`);
    if (!f) continue;
    for (const [n, val] of Object.entries(v)) { const el = f.elements[n]; if (el && el.type === "checkbox") { if (k === "killer-start" || k === "quiz-start") el.checked = val; } else if (el && (val !== "" || el.tagName === "SELECT")) el.value = val; }
    if (v.devise) { f.querySelectorAll("[data-devise]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.devise === v.devise)); conv(f); }
  }
}

function render() {
  if (!store) return; // écran d'accueil ou erreur de démarrage : rien à redessiner
  if (typing()) { deferred = true; return; }
  const saved = saveForms();
  let app = $("#app");
  if (!app) { document.body.innerHTML = '<div id="banner"></div><div id="app"></div>'; app = $("#app"); lastBanner = null; }
  const ready = ESSENTIELLES.every((c) => loaded.has(c));
  const jeuxPrets = loaded.has("jeu") && loaded.has("chasse");
  const al = bandeau(R());
  const cri = al && vamp ? `<b>${/Vol/.test(al.stopKey) ? "🦇 Le Comte s'envole bientôt !" : "🦇 Le Comte doit signer le registre !"}</b> ` : "";
  const alerte = al ? `<div class="banner alerte"><span>${cri}${esc(al.texte)}</span> <button class="btn small" type="button" data-act="alerte-stop" data-k="${al.stopKey}">${esc(al.bouton)}</button></div>` : "";
  const banner = alerte + (lastError ? `<div class="banner err">${esc(lastError)}</div>` : (!navigator.onLine ? `<div class="banner">Hors ligne : tout marche, vos changements partiront dès que le réseau revient.</div>` : ""));
  if (banner !== lastBanner) { lastBanner = banner; $("#banner").innerHTML = banner; }
  // L'écran de la morsure a sa place à lui : on ne le redessine que s'il change (sinon l'animation repartirait).
  const oh = jeuxPrets ? overlayJeu() : "";
  let ov = $("#overlay"); if (!ov) { ov = document.createElement("div"); ov.id = "overlay"; document.body.append(ov); lastOverlay = ""; }
  if (oh !== lastOverlay) { lastOverlay = oh; ov.innerHTML = oh; }
  if (view === "jeux" && !vamp) view = "programme";
  if (view === "jeux" && jeuxPrets) semerChasse();
  const V = { programme: vProgramme, valise: vValise, depenses: vDepenses, infos: vInfos, reglages: vReglages, jeux: vJeux }[view] || vProgramme;
  app.innerHTML = vMessage() + (ready && (view !== "jeux" || jeuxPrets) ? V() : `<section class="band"><div class="wrap"><p class="empty">Chargement du carnet…</p></div></section>`) + nav();
  restoreForms(saved);
  if (view === "programme" && ready && !scrolledToday) {
    scrolledToday = true;
    const t = S.jours.find((j) => j.date === todayISO());
    if (t && !vMessage()) setTimeout(() => document.getElementById("j-" + t.id)?.scrollIntoView(), 50);
  }
}

function nav() {
  const b = (id, i, l) => `<button type="button" data-view="${id}" ${view === id ? 'aria-current="page"' : ""}><span class="i" aria-hidden="true">${i}</span>${l}</button>`;
  const canEdit = view !== "reglages" && view !== "depenses";
  const items = vamp
    ? b("programme", "🦇", "Itinéraire") + b("valise", "⚰️", "Cercueil") + b("depenses", "🩸", "Tribut") + b("infos", "📜", "Grimoire") + b("jeux", "🧛", "Jeux") + b("reglages", "🕯️", "Crypte")
    : b("programme", "🗺️", "Programme") + b("valise", "🧳", "Valise") + b("depenses", "💶", "Dépenses") + b("infos", "💡", "Infos") + b("reglages", "⚙️", "Réglages");
  return `<nav class="bottom" aria-label="Menu">${items}</nav>` +
    (canEdit ? `<button type="button" class="btn fab" data-act="toggle-edit" aria-pressed="${edit}">${edit ? "✓ Terminer" : "✏️ Modifier"}</button>` : "");
}

/* ---------- Messages reçus ---------- */
// Les messages d'avant le voyage déjà envoyés, du plus récent au plus ancien : toucher la notification la fait disparaître, ici on la retrouve.
const messages = () => S.alertes.filter((a) => a.id.startsWith("annonce-") && a.titre && a.envoye).sort((a, b) => b.envoye.localeCompare(a.envoye));
const jourMsg = (m) => new Date(m.envoye).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
// Le dernier message reste en haut de l'écran jusqu'à « J'ai lu » (sur ce téléphone), deux semaines au plus.
function vMessage() {
  const m = messages()[0];
  if (!m || m.envoye <= (localStorage.getItem("bucarest-msg-lu") || "") || Date.now() - Date.parse(m.envoye) > 14 * 86400000) return "";
  return `<section class="message"><div class="wrap"><h2>${esc(m.titre)}</h2>${m.texte ? `<p>${rich(m.texte)}</p>` : ""}<button class="btn small" type="button" data-act="msg-lu" data-id="${esc(m.envoye)}">J'ai lu</button></div></section>`;
}

/* ---------- Programme ---------- */
function etapesDu(jid) { return S.etapes.filter((e) => e.jour === jid).sort(byOrdre); }
function joursTries() { return [...S.jours].sort((a, b) => (a.date || "").localeCompare(b.date || "") || byOrdre(a, b)); }
function sumCost(list, type) { return list.filter((e) => e.type === type && !e.option && typeof e.cout === "number").reduce((s, e) => s + e.cout, 0); }

function vProgramme() {
  const r = R();
  const jours = joursTries();
  const first = jours[0]?.date, last = jours[jours.length - 1]?.date;
  const today = todayISO();
  const jourMs = 86400000, d = (iso) => new Date(iso + "T12:00").getTime();
  const nuits = first && last ? Math.round((d(last) - d(first)) / jourMs) : 0;
  // Compte à rebours avant le départ, puis « jour 2 sur 4 » pendant le voyage.
  let decompte = null;
  if (first) {
    const avant = Math.round((d(first) - d(today)) / jourMs);
    if (avant > 1) decompte = Vt([`J-${avant}`, "avant le départ"], [`${avant} nuits`, "avant le réveil du Comte"]);
    else if (avant === 1) decompte = Vt(["Demain !", "on part demain"], ["Ce soir", "on sort du cercueil"]);
    else if (today <= last) { const n = Math.round((d(today) - d(first)) / jourMs) + 1; decompte = Vt([`Jour ${n}`, `sur ${jours.length}, profitez !`], [`Nuit ${n}`, `sur ${jours.length}, la chasse est ouverte`]); }
    else decompte = Vt(["Souvenirs", "le voyage est fini"], ["Souvenirs", "le Comte retourne dormir"]);
  }
  const keys = [];
  if (decompte) keys.push(decompte);
  keys.push([`${nuits} nuit${nuits > 1 ? "s" : ""}`, first ? `du ${dateFR(first).toLowerCase()} au ${dateFR(last).toLowerCase()}` : "à remplir"]);
  const envie1 = r.envie1 ?? "🧛 Dracula", envie1Txt = r.envie1Txt ?? "sa vraie cour, en pleine vieille ville";
  const envie2 = r.envie2 ?? "360 maisons", envie2Txt = r.envie2Txt ?? "de village à visiter en plein air";
  if (envie1) keys.push([envie1, envie1Txt]);
  if (envie2) keys.push([envie2, envie2Txt]);
  return `<header class="band hero"><div class="wrap">
      <h1>${esc(r.titre || "Bucarest en famille")}</h1>
      ${r.intro ? `<p>${rich(r.intro)}</p>` : ""}
      <ul class="keys">${keys.map(([b, s]) => `<li><b>${esc(b)}</b><span>${esc(s)}</span></li>`).join("")}</ul>
      ${edit ? `<button class="btn" type="button" data-act="edit-hero">✏️ Titre, texte, cases du haut</button>` : ""}
    </div>${SKY}</header>
    <nav class="tabs" aria-label="Jours"><div class="wrap">${jours.map((j) => `<a href="#j-${esc(j.id)}" class="${j.date === today ? "today" : ""}">${esc(shortFR(j.date))}</a>`).join("")}</div></nav>
    <main>${jours.map(vJour).join("") || `<section class="band"><div class="wrap"><p class="empty">Aucun jour pour l'instant.</p></div></section>`}
    ${edit ? `<section class="band"><div class="wrap"><button class="btn primary" type="button" data-act="add-day">+ Ajouter un jour</button></div></section>` : ""}</main>`;
}

function vJour(j) {
  const list = etapesDu(j.id);
  const t = sumCost(list, "move"), e = sumCost(list, "stop");
  const isToday = j.date === todayISO();
  return `<section class="band day" id="j-${esc(j.id)}"><div class="wrap dgrid"><div class="dhead">
      ${ART[j.art] || ""}
      <div><p class="date">${esc(dateFR(j.date))}${isToday ? '<span class="today-tag">aujourd\'hui</span>' : ""}</p><h2>${esc(j.titre)}</h2>${j.resume ? `<p class="sum">${rich(j.resume)}</p>` : ""}</div>
      <ul class="stats"><li><span>Trajets</span><b>${eur(t)}</b></li><li><span>Entrées</span><b>${eur(e)}</b></li></ul>
      ${edit ? `<div class="edit-row"><button class="btn small" type="button" data-act="edit-day" data-id="${esc(j.id)}">✏️ Modifier le jour</button></div>` : ""}
    </div>
    <div><ol class="tl">${list.map((x, i) => vEtape(x, i, list.length)).join("") || `<li class="empty">Rien de prévu ce jour-là.</li>`}</ol>
    ${edit ? `<div class="add-row"><button class="btn small primary" type="button" data-act="add-stop" data-jour="${esc(j.id)}">+ Étape</button><button class="btn small" type="button" data-act="add-move" data-jour="${esc(j.id)}">+ Trajet</button></div>` : ""}</div>
  </div></section>`;
}

function editRow(x, i, n) {
  return `<div class="edit-row"><button class="btn small" type="button" data-act="edit-etape" data-id="${esc(x.id)}">✏️ Modifier</button>
    <button class="btn small" type="button" data-act="up" data-id="${esc(x.id)}" ${i === 0 ? "disabled" : ""} aria-label="Monter">↑</button>
    <button class="btn small" type="button" data-act="down" data-id="${esc(x.id)}" ${i === n - 1 ? "disabled" : ""} aria-label="Descendre">↓</button></div>`;
}

function vEtape(x, i, n) {
  if (x.type === "move") {
    return `<li class="move"><span class="t">${esc(x.heure)}</span><div class="m"><b>${esc(x.transport)}</b><span>${esc(x.duree)}</span>${typeof x.cout === "number" ? `<span class="chip cost">≈ ${eur(x.cout)}</span>` : ""}${x.depart && x.arrivee ? `<a class="btn" href="${esc(dir(x.depart, x.arrivee, x.mode))}" target="_blank" rel="noopener">Itinéraire</a>` : ""}</div>${edit ? editRow(x, i, n) : ""}</li>`;
  }
  const cost = typeof x.cout === "number" ? `<span class="chip cost">${eur(x.cout)}${x.coutNote ? " " + esc(x.coutNote) : ""}</span>` : "";
  return `<li class="stop${x.fait ? " done" : ""}"><span class="t">${esc(x.heure)}</span><div>
    <h3>${esc(x.nom)}${x.option ? '<span class="opt">option</span>' : ""}</h3>
    ${x.desc ? `<p>${rich(x.desc)}</p>` : ""}${x.astuce ? `<p class="tip">${rich(x.astuce)}</p>` : ""}
    <div class="row">${x.dureeVisite ? `<span class="chip">⏱ ${esc(x.dureeVisite)}</span>` : ""}${cost}${x.details ? `<button class="btn primary" type="button" data-act="details" data-id="${esc(x.id)}">Détails</button>` : ""}${x.lieu ? `<a class="btn" href="${esc(mapq(x.lieu))}" target="_blank" rel="noopener">Voir sur la carte</a>` : ""}
      <button class="btn" type="button" data-act="fait" data-id="${esc(x.id)}" aria-pressed="${!!x.fait}">${x.fait ? "Fait ✓" : "Marquer comme fait"}</button></div>
    ${edit ? editRow(x, i, n) : ""}</div></li>`;
}

/* ---------- Valise ---------- */
function vValise() {
  const items = [...S.valise].sort(byOrdre);
  const groupes = [...new Set(items.map((v) => v.groupe || "Divers"))];
  const ok = items.filter((v) => v.fait).length;
  const pct = items.length ? Math.round((ok / items.length) * 100) : 0;
  return `<section class="band sec"><div class="wrap">
    <h2>${Vt("Valise et choses à faire", "Le cercueil à préparer")}</h2>
    <p class="lead">${ok} sur ${items.length} prêts. Chacun coche ce qu'il a fait : tout le monde le voit.</p>
    <div class="progress"><i style="width:${pct}%"></i></div>
    ${vamp ? `<h3 class="g">Contre les vampires</h3><ul class="check"><li class="${localStorage.getItem("bucarest-ail") ? "done" : ""}"><input type="checkbox" data-act="ail" ${localStorage.getItem("bucarest-ail") ? "checked" : ""} aria-label="Ail"><span class="txt">Ail (pour se défendre)</span><span class="qui">sur ce téléphone</span></li></ul>` : ""}
    ${groupes.map((g) => `<h3 class="g">${esc(g)}</h3><ul class="check">${items.filter((v) => (v.groupe || "Divers") === g).map((v) => `
      <li class="${v.fait ? "done" : ""}"><input type="checkbox" data-act="valise-fait" data-id="${esc(v.id)}" ${v.fait ? "checked" : ""} aria-label="${esc(v.texte)}">
      <span class="txt">${rich(v.texte)}</span>${v.qui ? `<span class="qui">${esc(v.qui)}</span>` : ""}
      ${edit ? `<button class="btn small" type="button" data-act="edit-valise" data-id="${esc(v.id)}" aria-label="Modifier">✏️</button>` : ""}</li>`).join("")}</ul>`).join("")}
    <h3 class="g">Ajouter</h3>
    <form class="inline" data-form="add-valise">
      <label class="f"><span>Quoi ?</span><input name="texte" required placeholder="Ex. : brosse à dents"></label>
      <div class="f2"><label class="f"><span>Rubrique</span><input name="groupe" list="dl-groupes" placeholder="Ex. : Vêtements"></label>
      <label class="f"><span>Pour qui ? (facultatif)</span><input name="qui" placeholder="Ex. : la petite"></label></div>
      <datalist id="dl-groupes">${groupes.map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
      <button class="btn primary" type="submit">Ajouter</button>
    </form>
    ${ok ? `<p style="margin-top:18px"><button class="btn" type="button" data-act="valise-reset">Tout décocher (pour refaire la valise du retour)</button></p>` : ""}
  </div></section>`;
}

/* ---------- Dépenses ---------- */
function depEur(d) { return typeof d.eur === "number" ? d.eur : (d.devise === "RON" ? (d.montant || 0) / (R().taux || 5) : (d.montant || 0)); }

function vDepenses() {
  const r = R();

  const jours = joursTries();
  const deps = [...S.depenses].sort((a, b) => (b.cree || 0) - (a.cree || 0));
  const total = deps.reduce((s, d) => s + depEur(d), 0);
  const budget = r.budget || 0;
  const defJour = (jours.find((j) => j.date === todayISO()) || {}).id || "";
  const byCat = CATS.map((c) => [c, deps.filter((d) => (d.categorie || "Autre") === c).reduce((s, d) => s + depEur(d), 0)]).filter(([, v]) => v > 0);
  const groups = [...jours.map((j) => [j.id, dateFR(j.date)]), ["", "Hors programme"]];
  const trajets = sumCost(S.etapes, "move"), entrees = sumCost(S.etapes, "stop");
  const budgetCard = `<div class="card"><h3>${Vt("Budget sur place", "🩸 La poche de sang (budget)")}</h3>${budget > 0 ? `
      <p><b>${eur(total)}</b> dépensés sur ${eur(budget)}. ${total <= budget ? `Il reste <b>${eur(budget - total)}</b>.` : `Dépassement de <b>${eur(total - budget)}</b>.`}</p>
      <div class="progress${total > budget ? " over" : ""}"><i style="width:${Math.min(100, Math.round((total / budget) * 100))}%"></i></div>`
      : `<p>${eur(total)} dépensés.</p>`}
      <p class="hint" style="margin-top:8px">Prévu par le programme : ≈ ${eur(trajets)} de trajets et ${eur(entrees)} d'entrées.${r.dejaPaye ? ` Déjà payé avant de partir : ${eur(r.dejaPaye)} (${esc(r.dejaPayeNote || "hôtel et vols")}).` : ""}</p></div>`;
  return `<section class="band sec"><div class="wrap">
    <h2>${Vt("Dépenses", "Le tribut du Comte")}</h2>
    <div class="cards" style="margin-bottom:18px">${budgetCard}
      <div class="card"><h3>Total : ${eur(total)}</h3>${byCat.length ? `<table>${byCat.map(([c, v]) => `<tr><td>${c}</td><td class="n">${eur(v)}</td></tr>`).join("")}</table>` : `<p>Aucune dépense pour l'instant.</p>`}</div>
    </div>
    <form class="inline" data-form="add-dep">
      <label class="f"><span>Quoi ?</span><input name="libelle" required placeholder="Ex. : déjeuner chez Manuc"></label>
      <div class="f2"><label class="f"><span>Montant</span><input name="montant" required inputmode="decimal" placeholder="0"></label>
      <div class="f"><span>Monnaie</span><div class="seg" role="group"><button type="button" data-devise="RON" aria-pressed="true">lei</button><button type="button" data-devise="EUR" aria-pressed="false">€</button></div><input type="hidden" name="devise" value="RON"></div></div>
      <p class="hint" data-conv></p>
      <div class="f2"><label class="f"><span>Catégorie</span><select name="categorie">${CATS.map((c) => `<option>${c}</option>`).join("")}</select></label>
      <label class="f"><span>Jour</span><select name="jour">${groups.map(([id, l]) => `<option value="${esc(id)}" ${id === defJour ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div>
      <button class="btn primary" type="submit">Ajouter la dépense</button>
    </form>
    ${groups.map(([id, l]) => { const ds = deps.filter((d) => (d.jour || "") === id && (id === "" || jours.some((j) => j.id === id))); const orphan = id === "" ? deps.filter((d) => d.jour && !jours.some((j) => j.id === d.jour)) : []; const all = [...ds, ...orphan]; return all.length ? `<h3 class="g">${esc(l)} · ${eur(all.reduce((s, d) => s + depEur(d), 0))}</h3><table>${all.map((d) => `<tr class="click" data-act="edit-dep" data-id="${esc(d.id)}"><td>${esc(d.libelle)}<span class="sub">${esc(d.categorie || "Autre")}</span></td><td class="n">${eur(depEur(d))}${d.devise === "RON" ? `<span class="sub">${lei(d.montant)}</span>` : ""}</td></tr>`).join("")}</table>` : ""; }).join("")}
    <p class="hint" style="margin-top:16px">Taux utilisé : 1 € = ${String(r.taux || 5).replace(".", ",")} lei. Touchez une dépense pour la modifier.</p>
  </div></section>`;
}

/* ---------- Infos ---------- */
function vInfos() {
  const list = [...S.infos].sort(byOrdre);
  const block = (type, titre) => `<h2 style="margin-top:8px">${titre}</h2><div class="cards" style="margin-bottom:28px">${list.filter((c) => c.type === type).map((c) => `<div class="card"><h3>${esc(c.titre)}</h3><p>${rich(c.texte)}</p>${edit ? `<div class="edit-row"><button class="btn small" type="button" data-act="edit-info" data-id="${esc(c.id)}">✏️ Modifier</button></div>` : ""}</div>`).join("")}</div>
    ${edit ? `<p style="margin:-12px 0 28px"><button class="btn small primary" type="button" data-act="add-info" data-type="${type}">+ Ajouter</button></p>` : ""}`;
  // Petit guide de roumain : une fiche par phrase (titre = en français, ro = en roumain, pr = prononciation).
  const phrases = list.filter((c) => c.type === "roumain");
  const guide = `<h2 style="margin-top:8px">${Vt("🗣️ Petit guide de survie en roumain", "🗣️ Parler comme le Comte")}</h2>
    <p class="hint">Ce qui change de la lecture française : <b>ă</b> se dit « eu », <b>ș</b> « ch », <b>ț</b> « ts », <b>ce / ci</b> « tché / tchi », <b>che / chi</b> « ké / ki », et le <b>e</b> à la fin se prononce « é ».</p>
    <p class="hint" style="margin-top:6px">🔊 pour écouter la phrase, 🐢 pour l'écouter mot par mot et répéter.</p>
    <div class="card phrases">${phrases.map((c) => `<div class="phrase"><div class="mots"><span class="fr">${esc(c.titre)}</span><b class="ro" lang="ro">${esc(c.ro || "")}</b>${c.pr ? `<span class="pr">${esc(c.pr)}</span>` : ""}</div>
      <div class="sons"><button class="btn small" type="button" data-act="parler" data-id="${esc(c.id)}" aria-label="Écouter">🔊</button><button class="btn small" type="button" data-act="parler" data-lent="1" data-id="${esc(c.id)}" aria-label="Écouter mot par mot">🐢</button>${edit ? `<button class="btn small" type="button" data-act="edit-info" data-id="${esc(c.id)}" aria-label="Modifier">✏️</button>` : ""}</div></div>`).join("") || `<p class="empty">Aucune phrase pour l'instant.</p>`}</div>
    ${edit ? `<p style="margin:12px 0 28px"><button class="btn small primary" type="button" data-act="add-info" data-type="roumain">+ Ajouter une phrase</button></p>` : ""}`;
  return `<section class="band sec"><div class="wrap">${block("info", Vt("À savoir avant de partir", "Le grimoire : à savoir"))}${block("astuce", Vt("Astuces", "Les secrets du Comte"))}${guide}</div></section>`;
}

/* ---------- Réglages ---------- */
const cv = { eur: "", lei: "" }; // le convertisseur : ce qui est écrit dans les deux cases (rien n'est enregistré)
document.addEventListener("input", (e) => {
  const k = e.target.dataset?.cv; if (!k) return;
  const autre = k === "eur" ? "lei" : "eur", taux = R().taux || 5, m = num(e.target.value.replace(/[.,]$/, ""));
  cv[k] = e.target.value;
  cv[autre] = m === null ? "" : (k === "eur" ? m * taux : m / taux).toFixed(2).replace(".", ",");
  e.target.closest("[data-convertisseur]").querySelector(`[data-cv="${autre}"]`).value = cv[autre];
});

// « 2027-04-19T16:25 » -> « lundi 19 avril à 16h25 »
const quandVol = (v) => esc(`${dateFR(v.slice(0, 10)).toLowerCase()} à ${hh(v)}`);

function vReglages() {
  const r = R();
  const link = location.origin + location.pathname + "#f=" + code;
  const online = store.mode === "cloud";
  return `<section class="band sec"><div class="wrap" style="max-width:720px">
    <h2>${Vt("Réglages", "La crypte (réglages)")}</h2>
    <div class="card vamp-card" style="margin-bottom:18px"><h3>🦇 Mode vampire</h3>
      <div class="row"><button class="btn ${vamp ? "" : "primary"}" type="button" data-act="theme">${vamp ? "Revenir au mode normal" : "Passer en mode vampire"}</button></div></div>
    <div class="card" data-convertisseur style="margin-bottom:18px"><h3>${Vt("💶 Convertisseur", "🩸 Le change du Comte")}</h3>
      <div class="f2"><label class="f"><span>Euros (€)</span><input data-cv="eur" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(cv.eur)}"></label>
      <label class="f"><span>Lei</span><input data-cv="lei" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(cv.lei)}"></label></div>
      <p class="hint">Écrivez dans une case, l'autre se remplit. 1 € = ${String(r.taux || 5).replace(".", ",")} lei.</p></div>
    <h3 class="g">Alertes des vols</h3>
    <p class="hint">Rappels sur les téléphones pour l'enregistrement (à l'ouverture, toutes les 30 min pendant 2 h, puis 1 h avant qu'il ferme) et pour le vol (2 h 30, 2 h, 1 h 30, 1 h et 30 min avant). Aller en heure de France, retour en heure de Bucarest.</p>
    <div class="card" data-vols>${TRAJETS.map((t) => `<p><b>Vol ${t.nom}</b> : décollage ${quandVol(r["vol" + t.cle] || DEFAUTS["vol" + t.cle])}<br><span class="hint">Enregistrement ouvert ${quandVol(r["enreg" + t.cle] || DEFAUTS["enreg" + t.cle])} (${t.ville})</span></p>`).join("")}</div>
    ${TRAJETS.map((t) => [[t.stopEnreg, "Enregistrement"], [t.stopVol, "Vol"]].map(([k, lib]) => `<p class="row">${lib} ${t.nom} : <b style="color:${r[k] ? "var(--red)" : "inherit"}">${r[k] ? "rappels arrêtés" : "rappels actifs"}</b> <button class="btn small" type="button" data-act="alerte" data-k="${k}">${r[k] ? "Réactiver" : "Arrêter"}</button></p>`).join("")).join("")}
    <div class="card" style="margin-top:10px"><h3>Notifications sur ce téléphone</h3>
      <p data-notif-etat>${notifEtat()}</p>
      <div class="row"><button class="btn primary" type="button" data-act="notif-on">Activer les notifications</button></div>
      <p class="hint" style="margin-top:8px">À faire sur chaque téléphone. Sur iPhone, ça ne marche que dans l'appli installée sur l'écran d'accueil (iOS 16.4 ou plus).</p></div>
    ${messages().length ? `<h3 class="g">Messages reçus</h3>${messages().map((m) => `<div class="card" style="margin-bottom:10px"><h3>${esc(m.titre)}</h3><p>${rich(m.texte || "")}</p><p class="hint">${jourMsg(m)}</p></div>`).join("")}` : ""}
    <h3 class="g">Le lien de la famille</h3>
    <p class="hint">Toute personne qui a ce lien peut voir et modifier le carnet. Ne l'envoyez qu'à vous quatre.</p>
    <div class="row"><button class="btn primary" type="button" data-act="share">Envoyer le lien</button><button class="btn" type="button" data-act="copy">Copier le lien</button></div>
    <p class="hint" style="margin-top:8px;word-break:break-all">Code famille : <b>${esc(code)}</b></p>
    <p style="margin-top:12px"><button class="btn" type="button" data-act="revoir-cadeau">🎁 Revoir le cadeau</button></p>
    <p class="hint" style="margin-top:8px">Version de l'appli : <b>${APP_VERSION}</b></p>
    <h3 class="g">Installer l'appli sur le téléphone</h3>
    <div class="cards">
      <div class="card"><h3>iPhone</h3><p>Ouvrez le lien dans <b>Safari</b>, touchez le bouton Partager (carré avec une flèche), puis <b>« Sur l'écran d'accueil »</b>. Si l'appli demande le code famille au premier lancement, collez le lien.</p></div>
      <div class="card"><h3>Android</h3><p>Ouvrez le lien dans <b>Chrome</b>, touchez les trois points en haut à droite, puis <b>« Installer l'application »</b> ou <b>« Ajouter à l'écran d'accueil »</b>.</p></div>
    </div>
    <p class="hint" style="margin-top:14px">Ouvrez l'appli une fois avec du réseau avant de partir : ensuite elle marche aussi sans réseau.</p>
    <h3 class="g">État</h3>
    <p class="hint">${online ? "Carnet partagé entre vos téléphones." : "Mode essai : le carnet reste sur cet appareil (pas de projet Firebase configuré)."} ${navigator.onLine ? "Connecté." : "Hors ligne pour l'instant."}</p>
  </div></section>`;
}

/* ---------- Fenêtres de modification ---------- */
const dlg = document.createElement("dialog");
document.addEventListener("DOMContentLoaded", () => document.body.append(dlg));

const fld = (label, name, value = "", type = "text", extra = "") =>
  type === "textarea" ? `<label class="f"><span>${label}</span><textarea name="${name}" ${extra}>${esc(value)}</textarea></label>`
  : `<label class="f"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const sel = (label, name, opts, value) => `<label class="f"><span>${label}</span><select name="${name}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
const money = (v) => (typeof v === "number" ? String(v).replace(".", ",") : "");

function openDialog(title, body, onSave, onDelete) {
  if (!dlg.isConnected) document.body.append(dlg);
  dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${body}
    <div class="actions">${onDelete ? `<button class="btn danger left" type="button" data-d="del">Supprimer</button>` : ""}
    <button class="btn" type="button" data-d="cancel">Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`;
  const form = dlg.querySelector("form");
  form.onsubmit = (e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(form)); form.querySelectorAll("input[type=checkbox]").forEach((c) => (fd[c.name] = c.checked)); if (onSave(fd) === false) return; dlg.close(); };
  form.querySelector('[data-d="cancel"]').onclick = () => dlg.close();
  if (onDelete) form.querySelector('[data-d="del"]').onclick = () => { if (confirm("Supprimer pour tout le monde ?")) { onDelete(); dlg.close(); } };
  dlg.showModal();
}

// Fiche « Détails » d'une étape : lecture seule, avec le bouton carte.
function showDetails(x) {
  if (!x) return;
  if (!dlg.isConnected) document.body.append(dlg);
  const paras = String(x.details || "").split(/\n+/).filter(Boolean).map((p) => `<p>${rich(p)}</p>`).join("");
  dlg.innerHTML = `<div class="fiche"><p class="date">${esc(x.heure)}${x.dureeVisite ? " · ⏱ " + esc(x.dureeVisite) : ""}</p><h2>${esc(x.nom)}</h2>
    ${x.desc ? `<p class="sum">${rich(x.desc)}</p>` : ""}${paras}
    ${x.astuce ? `<p class="tip">${rich(x.astuce)}</p>` : ""}
    <div class="actions">${x.lieu ? `<a class="btn left" href="${esc(mapq(x.lieu))}" target="_blank" rel="noopener">Voir sur la carte</a>` : ""}<button class="btn primary" type="button" data-d="close">Fermer</button></div></div>`;
  dlg.querySelector('[data-d="close"]').onclick = () => dlg.close();
  dlg.showModal();
  dlg.querySelector(".fiche").scrollTop = 0;
}

const joursOpts = () => joursTries().map((j) => [j.id, dateFR(j.date) + " — " + j.titre]);
const nextOrdre = (jid) => Math.max(-10, ...etapesDu(jid).map((e) => e.ordre ?? 0)) + 10;

function editEtape(x, jourId, type) {
  const isNew = !x;
  x = x || { type, jour: jourId, ordre: nextOrdre(jourId), fait: false };
  // Nouvelle étape : on écrit tout. Étape existante : seulement les champs du formulaire,
  // pour ne pas écraser « Fait » ou l'ordre changés entre-temps sur un autre téléphone.
  const save = (fd, fields) => {
    if (fd.cout.trim() && num(fd.cout) === null) { toast("Prix illisible : écrivez par exemple 12,50"); return false; }
    const data = { ...fields, jour: fd.jour, heure: fd.heure.trim(), cout: num(fd.cout) };
    if (fd.jour !== x.jour) data.ordre = nextOrdre(fd.jour);
    if (isNew) { const { id, ...base } = x; store.put("etapes", uid(), { ...base, ...data }); }
    else store.patch("etapes", x.id, data);
  };
  if (x.type === "move") {
    openDialog(isNew ? "Nouveau trajet" : "Modifier le trajet",
      sel("Jour", "jour", joursOpts(), x.jour) +
      `<div class="f2">${fld("Heure", "heure", x.heure, "text", 'placeholder="Ex. : 9h00"')}${fld("Coût estimé (€)", "cout", money(x.cout), "text", 'inputmode="decimal"')}</div>` +
      fld("Moyen", "transport", x.transport || "Uber ou Bolt", "text", 'list="dl-tr"') + `<datalist id="dl-tr"><option value="Uber ou Bolt"><option value="À pied"><option value="Métro"><option value="Bus"><option value="Train"></datalist>` +
      fld("Durée", "duree", x.duree, "text", 'placeholder="Ex. : environ 15 min"') +
      fld("Départ (adresse ou lieu)", "depart", x.depart) + fld("Arrivée (adresse ou lieu)", "arrivee", x.arrivee) +
      sel("Itinéraire Google Maps", "mode", MODES, x.mode || "driving"),
      (fd) => save(fd, { transport: fd.transport.trim(), duree: fd.duree.trim(), depart: fd.depart.trim(), arrivee: fd.arrivee.trim(), mode: fd.mode, coutNote: "" }),
      isNew ? null : () => store.del("etapes", x.id));
  } else {
    openDialog(isNew ? "Nouvelle étape" : "Modifier l'étape",
      sel("Jour", "jour", joursOpts(), x.jour) +
      `<div class="f2">${fld("Heure", "heure", x.heure, "text", 'placeholder="Ex. : 14h30"')}${fld("Nom", "nom", x.nom, "text", "required")}</div>` +
      fld("Description", "desc", x.desc, "textarea") +
      fld("Astuce (mettre **entre deux étoiles** pour du gras)", "astuce", x.astuce, "textarea") +
      `<div class="f2">${fld("Entrée pour la famille (€)", "cout", money(x.cout), "text", 'inputmode="decimal" placeholder="Vide si gratuit"')}${fld("Note du prix", "coutNote", x.coutNote, "text", 'placeholder="Ex. : pour 4"')}</div>` +
      fld("Lieu pour le bouton carte (adresse ou nom)", "lieu", x.lieu) +
      fld("Durée sur place", "dureeVisite", x.dureeVisite, "text", 'placeholder="Ex. : 45 min à 1 h"') +
      fld("Fiche détaillée (bouton Détails ; **À voir :** en début de ligne pour un titre)", "details", x.details, "textarea", 'style="min-height:200px"') +
      `<label class="check-line"><input type="checkbox" name="option" ${x.option ? "checked" : ""}> En option (pas compté dans le budget prévu)</label>`,
      (fd) => save(fd, { nom: fd.nom.trim(), desc: fd.desc.trim(), astuce: fd.astuce.trim(), coutNote: fd.coutNote.trim(), lieu: fd.lieu.trim(), option: !!fd.option, dureeVisite: fd.dureeVisite.trim(), details: fd.details.trim() }),
      isNew ? null : () => store.del("etapes", x.id));
  }
}

function editJour(j) {
  const isNew = !j;
  if (isNew) {
    const last = joursTries().pop();
    const d = last && last.date ? new Date(last.date + "T12:00") : new Date();
    if (last && last.date) d.setDate(d.getDate() + 1);
    j = { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, titre: "", resume: "", art: "none", ordre: (last?.ordre ?? 0) + 10 };
  }
  openDialog(isNew ? "Nouveau jour" : "Modifier le jour",
    fld("Date", "date", j.date, "date", "required") + fld("Titre", "titre", j.titre, "text", "required") + fld("Résumé", "resume", j.resume, "textarea") + sel("Dessin", "art", ARTS, j.art),
    (fd) => store.put("jours", j.id || uid(), { date: fd.date, titre: fd.titre.trim(), resume: fd.resume.trim(), art: fd.art, ordre: j.ordre ?? 0 }),
    isNew ? null : () => { etapesDu(j.id).forEach((e) => store.del("etapes", e.id)); store.del("jours", j.id); });
}

function editHero() {
  const r = R();
  openDialog("Titre et en-tête",
    fld("Titre", "titre", r.titre) + fld("Texte d'introduction", "intro", r.intro, "textarea") +
    `<p class="hint">Le compte à rebours et le nombre de nuits se calculent tout seuls. Les deux autres cases sont à vous (laisser vide pour les enlever).</p>` +
    `<div class="f2">${fld("Case 1 : en gros", "envie1", r.envie1 ?? "🧛 Dracula")}${fld("Case 1 : en petit", "envie1Txt", r.envie1Txt ?? "sa vraie cour, en pleine vieille ville")}</div>` +
    `<div class="f2">${fld("Case 2 : en gros", "envie2", r.envie2 ?? "360 maisons")}${fld("Case 2 : en petit", "envie2Txt", r.envie2Txt ?? "de village à visiter en plein air")}</div>`,
    (fd) => store.patch("reglages", "general", { titre: fd.titre.trim(), intro: fd.intro.trim(), envie1: fd.envie1.trim(), envie1Txt: fd.envie1Txt.trim(), envie2: fd.envie2.trim(), envie2Txt: fd.envie2Txt.trim() }));
}

// Lire une phrase en roumain avec la voix du téléphone (sans internet si une voix roumaine est installée).
const voixRo = () => ("speechSynthesis" in window ? speechSynthesis.getVoices().find((v) => /^ro([-_]|$)/i.test(v.lang)) : null);
if ("speechSynthesis" in window) { speechSynthesis.getVoices(); speechSynthesis.addEventListener?.("voiceschanged", () => speechSynthesis.getVoices()); }
let avertiVoix = false;
let lecture = 0; // numéro de la lecture en cours : toucher un autre bouton arrête la précédente
function parler(texte, lent) {
  if (!("speechSynthesis" in window)) { toast("Ce téléphone ne sait pas lire à voix haute"); return; }
  const v = voixRo(), n = ++lecture;
  // Dit un bout de texte, puis lance « apres » quand c'est fini (ou au bout d'un temps estimé si le téléphone ne prévient pas).
  const dire = (t, apres) => {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "ro-RO"; if (v) u.voice = v; u.rate = lent ? 0.75 : 0.9;
    let fini = false;
    const suite = () => { if (fini) return; fini = true; if (apres && n === lecture) apres(); };
    u.onend = suite; u.onerror = suite;
    if (apres) setTimeout(suite, 1500 + t.length * 200);
    try { speechSynthesis.resume(); } catch {}
    speechSynthesis.speak(u);
  };
  // Lent (🐢) : un mot à la fois, avec un vrai silence entre deux mots (beaucoup de voix ignorent le débit demandé).
  const mots = texte.split(/[\s/]+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean);
  let i = 0;
  const motSuivant = () => { if (n !== lecture || i >= mots.length) return; dire(mots[i++], () => setTimeout(motSuivant, 700)); };
  const lancer = () => { if (n !== lecture) return; if (lent) motSuivant(); else dire(texte.replace(/…/g, ""), null); };
  // Android et iPhone ignorent parfois une lecture lancée juste après cancel() : petite pause dans ce cas.
  if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(lancer, 120); } else lancer();
  if (!v && !avertiVoix && speechSynthesis.getVoices().length) { avertiVoix = true; toast("Pas de voix roumaine sur ce téléphone : l'accent sera approximatif"); }
}


function editInfo(c, type) {
  const isNew = !c;
  c = c || { type, ordre: Math.max(-10, ...S.infos.map((i) => i.ordre ?? 0)) + 10 };
  if (c.type === "roumain") {
    openDialog(isNew ? "Nouvelle phrase" : "Modifier la phrase",
      fld("En français", "titre", c.titre, "text", "required") + fld("En roumain", "ro", c.ro, "text", "required") + fld("Prononciation", "pr", c.pr),
      (fd) => store.put("infos", c.id || uid(), { type: "roumain", titre: fd.titre.trim(), ro: fd.ro.trim(), pr: (fd.pr || "").trim(), ordre: c.ordre ?? 0 }),
      isNew ? null : () => store.del("infos", c.id));
    return;
  }
  openDialog(isNew ? "Nouvelle fiche" : "Modifier la fiche",
    sel("Rubrique", "type", [["info", "À savoir avant de partir"], ["astuce", "Astuces"]], c.type) + fld("Titre", "titre", c.titre, "text", "required") + fld("Texte (**gras** possible)", "texte", c.texte, "textarea"),
    (fd) => store.put("infos", c.id || uid(), { type: fd.type, titre: fd.titre.trim(), texte: fd.texte.trim(), ordre: c.ordre ?? 0 }),
    isNew ? null : () => store.del("infos", c.id));
}

function editValise(v) {
  openDialog("Modifier",
    fld("Quoi ?", "texte", v.texte, "text", "required") + `<div class="f2">${fld("Rubrique", "groupe", v.groupe)}${fld("Pour qui ?", "qui", v.qui)}</div>`,
    (fd) => store.patch("valise", v.id, { texte: fd.texte.trim(), groupe: fd.groupe.trim(), qui: fd.qui.trim() }),
    () => store.del("valise", v.id));
}

function editDep(d) {
  const taux = R().taux || 5;
  openDialog("Modifier la dépense",
    fld("Quoi ?", "libelle", d.libelle, "text", "required") +
    `<div class="f2">${fld("Montant", "montant", money(d.montant), "text", 'inputmode="decimal" required')}${sel("Monnaie", "devise", [["RON", "lei"], ["EUR", "€"]], d.devise)}</div>` +
    `<div class="f2">${sel("Catégorie", "categorie", CATS.map((c) => [c, c]), d.categorie)}${sel("Jour", "jour", [...joursOpts(), ["", "Hors programme"]], d.jour || "")}</div>`,
    (fd) => { const m = num(fd.montant); if (m === null) { toast("Montant illisible : écrivez par exemple 12,50"); return false; } store.patch("depenses", d.id, { libelle: fd.libelle.trim(), montant: m, devise: fd.devise, eur: fd.devise === "RON" ? m / taux : m, categorie: fd.categorie, jour: fd.jour }); },
    () => store.del("depenses", d.id));
}

/* ---------- Clics et formulaires ---------- */
function swap(id, dirn) {
  const x = S.etapes.find((e) => e.id === id); if (!x) return;
  const list = etapesDu(x.jour); const i = list.findIndex((e) => e.id === id); const y = list[i + dirn]; if (!y) return;
  // Renumérote la journée pour éviter les égalités, puis échange les deux.
  list.forEach((e, k) => { const o = k * 10; if (e.ordre !== o) { e.ordre = o; store.patch("etapes", e.id, { ordre: o }); } });
  const a = x.ordre, b = y.ordre; store.patch("etapes", x.id, { ordre: b }); store.patch("etapes", y.id, { ordre: a });
}

async function shareLink() {
  const link = location.origin + location.pathname + "#f=" + code;
  // Tant que le cadeau n'est pas ouvert, le message ne dit rien du voyage.
  const ouvert = S.jeu.some((d) => d.id === "cadeau" && d.ouvert);
  const msg = ouvert ? { title: "Bucarest en famille", text: "Notre carnet de voyage, à installer sur le téléphone :" } : { title: "🎁 Un cadeau pour vous", text: "🎁 Un cadeau pour vous :" };
  if (navigator.share) { try { await navigator.share({ ...msg, url: link }); return; } catch (e) { if (e.name === "AbortError") return; } }
  copyLink();
}
async function copyLink() {
  const link = location.origin + location.pathname + "#f=" + code;
  try { await navigator.clipboard.writeText(link); toast("Lien copié"); } catch { prompt("Copiez ce lien :", link); }
}

document.addEventListener("click", (e) => {
  const v = e.target.closest("[data-view]");
  if (v) { view = v.dataset.view; localStorage.setItem("bucarest-vue", view); render(); scrollTo(0, 0); return; }
  const dv = e.target.closest("[data-devise]");
  if (dv) { const f = dv.closest("form"); f.querySelectorAll("[data-devise]").forEach((b) => b.setAttribute("aria-pressed", b === dv)); f.devise.value = dv.dataset.devise; conv(f); return; }
  // Mode vampire : toucher 3 fois le titre fait rire le Comte.
  if (vamp && e.target.closest(".hero h1")) {
    const t = Date.now(); rires = [...rires.filter((x) => t - x < 1500), t];
    if (rires.length >= 3) { rires = []; toast("🧛 Mwahahaha !"); chauvesSouris(); }
  }
  const a = e.target.closest("[data-act]"); if (!a) return;
  const id = a.dataset.id, act = a.dataset.act;
  if (actJeu(act, a)) return;
  if (act === "msg-lu") { localStorage.setItem("bucarest-msg-lu", id); render(); return; }
  if (act === "revoir-cadeau") { rejouerCadeau(); return; }
  if (act === "theme") {
    vamp = !vamp; localStorage.setItem("bucarest-theme", vamp ? "vampire" : "normal");
    applyTheme(true); toast(vamp ? "🦇 Bienvenue dans la nuit…" : "☀️ Retour au grand jour"); render();
  }
  else if (act === "ail") { if (a.checked) localStorage.setItem("bucarest-ail", "1"); else localStorage.removeItem("bucarest-ail"); if (a.checked) toast("🧄 Te voilà protégé(e)"); render(); }
  else if (act === "toggle-edit") { edit = !edit; localStorage.setItem("bucarest-edit", edit ? "1" : "0"); render(); }
  else if (act === "fait") { const x = S.etapes.find((s) => s.id === id); if (x) store.patch("etapes", id, { fait: !x.fait }); }
  else if (act === "edit-etape") editEtape(S.etapes.find((s) => s.id === id));
  else if (act === "details") showDetails(S.etapes.find((s) => s.id === id));
  else if (act === "add-stop") editEtape(null, a.dataset.jour, "stop");
  else if (act === "add-move") editEtape(null, a.dataset.jour, "move");
  else if (act === "up") swap(id, -1);
  else if (act === "down") swap(id, 1);
  else if (act === "edit-day") editJour(S.jours.find((j) => j.id === id));
  else if (act === "add-day") editJour(null);
  else if (act === "edit-hero") editHero();
  else if (act === "edit-info") editInfo(S.infos.find((c) => c.id === id));
  else if (act === "parler") { const c = S.infos.find((x) => x.id === id); if (c && c.ro) parler(c.ro, !!a.dataset.lent); }
  else if (act === "add-info") editInfo(null, a.dataset.type);
  else if (act === "valise-fait") { const x = S.valise.find((s) => s.id === id); if (x) { store.patch("valise", id, { fait: a.checked }); if (vamp && a.checked) toast(VALISE_VAMP[Math.floor(Math.random() * VALISE_VAMP.length)]); } }
  else if (act === "edit-valise") editValise(S.valise.find((s) => s.id === id));
  else if (act === "valise-reset") { if (confirm("Décocher toute la valise pour tout le monde ?")) S.valise.filter((v) => v.fait).forEach((v) => store.patch("valise", v.id, { fait: false })); }
  else if (act === "edit-dep") editDep(S.depenses.find((d) => d.id === id));
  else if (act === "alerte") { const k = a.dataset.k; store.patch("reglages", "general", { [k]: !R()[k] }); }
  else if (act === "notif-on") activerNotifs();
  else if (act === "alerte-stop") { store.patch("reglages", "general", { [a.dataset.k]: true }); toast("Alertes arrêtées pour tout le monde"); }
  else if (act === "share") shareLink();
  else if (act === "copy") copyLink();
});

function conv(f) {
  const p = f.querySelector("[data-conv]"); if (!p) return;
  const m = num(f.montant.value), taux = R().taux || 5;
  p.textContent = m === null ? "" : f.devise.value === "RON" ? `≈ ${eur(m / taux)}` : `≈ ${lei(m * taux)}`;
}
document.addEventListener("input", (e) => { const f = e.target.closest('form[data-form="add-dep"]'); if (f) conv(f); });

document.addEventListener("submit", (e) => {
  const f = e.target.closest("form[data-form]"); if (!f) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(f));
  const kind = f.dataset.form;
  if (submitJeu(kind, fd, f)) { deferred = false; document.activeElement?.blur(); setTimeout(render, 0); return; }
  if (kind === "add-valise") {
    store.put("valise", uid(), { texte: fd.texte.trim(), groupe: fd.groupe.trim() || "Divers", qui: fd.qui.trim(), fait: false, ordre: Math.max(-10, ...S.valise.map((v) => v.ordre ?? 0)) + 10 });
    f.reset(); toast(Vt("Ajouté", "⚰️ Ajouté au cercueil"));
  } else if (kind === "add-dep") {
    const m = num(fd.montant); if (m === null) return toast("Montant illisible");
    const taux = R().taux || 5;
    store.put("depenses", uid(), { libelle: fd.libelle.trim(), montant: m, devise: fd.devise, eur: fd.devise === "RON" ? m / taux : m, categorie: fd.categorie, jour: fd.jour, cree: Date.now() });
    f.libelle.value = ""; f.montant.value = ""; conv(f); f.libelle.blur(); f.montant.blur(); toast(Vt("Dépense ajoutée", "🩸 Tribut versé"));
  }
  deferred = false; setTimeout(render, 0);
});

window.addEventListener("online", () => { lastError = ""; render(); });
window.addEventListener("offline", render);
window.addEventListener("hashchange", () => { const c = readCode(); if (c && c !== code) location.reload(); });

/* ---------- Notifications ---------- */
function notifEtat() {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window))
    return "Ce navigateur ne peut pas recevoir de notifications. Sur iPhone : installez d'abord l'appli sur l'écran d'accueil, puis ouvrez-la depuis l'icône.";
  if (Notification.permission === "granted") return localStorage.getItem("bucarest-notif") ? "✅ Notifications activées sur ce téléphone." : "Autorisées, mais pas encore inscrites : touchez le bouton.";
  if (Notification.permission === "denied") return "❌ Notifications refusées. Il faut les autoriser dans les réglages du téléphone (Notifications), puis revenir ici.";
  return "Pas encore activées sur ce téléphone.";
}

function b64ToBytes(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function activerNotifs() {
  try {
    if (!("Notification" in window) || !("PushManager" in window)) return toast("Pas possible ici : installez l'appli sur l'écran d'accueil");
    if (!VAPID_PUBLIC) return toast("Notifications pas encore configurées");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { render(); return toast("Notifications refusées"); }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // Un ancien abonnement (autre clé, ou effacé côté envoi) ne marcherait pas : on le refait.
    const cle = sub && sub.options && sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    const attendue = b64ToBytes(VAPID_PUBLIC);
    if (sub && (!cle || cle.length !== attendue.length || cle.some((b, i) => b !== attendue[i]))) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
    const j = sub.toJSON();
    const id = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(j.endpoint)))).slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
    store.put("abonnes", id, { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, cree: Date.now(), appareil: /iPhone|iPad/.test(navigator.userAgent) ? "iPhone" : /Android/.test(navigator.userAgent) ? "Android" : "Autre" });
    localStorage.setItem("bucarest-notif", id);
    reg.showNotification("Bucarest en famille", { body: "C'est bon : ce téléphone recevra les alertes des vols.", icon: "icons/icon-192.png", badge: "icons/badge.png", tag: "essai" });
    render();
  } catch (e) { console.error(e); toast("Échec : " + (e.message || e)); }
}

// Le bandeau d'alerte apparaît et disparaît tout seul à l'heure.
setInterval(() => { if (store) scheduleRender(); }, 60000);

/* ---------- Hors ligne : service worker ---------- */
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  // Notification touchée alors que l'appli était déjà ouverte : on remonte en haut, là où le message s'affiche.
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data === "notif") window.scrollTo(0, 0); });
  const had = !!navigator.serviceWorker.controller;
  // Une appli laissée ouverte ne cherche pas toute seule la nouvelle version : on vérifie à chaque retour dessus.
  navigator.serviceWorker.register("./sw.js").then((reg) => {
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch((e) => console.warn("SW", e));
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { const saisie = [...document.querySelectorAll("#app form input, #app form textarea")].some((x) => /^(text|number|textarea)$/.test(x.type) && x.value !== x.defaultValue);
    if (had && !reloaded && !dlg.open && !typing() && !saisie) { reloaded = true; location.reload(); } });
}

/* ---------- Dessins (repris du carnet) ---------- */
const SKY = `<svg class="sky" viewBox="0 0 1200 330" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Silhouette dessinée de Bucarest : Arc de Triomphe, Athénée roumain, Palais du Parlement et église en bois du Musée du Village">
<defs><linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a2563"/><stop offset="1" stop-color="#3f62b8"/></linearGradient><linearGradient id="g-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#f7c51e"/></linearGradient>
<pattern id="win" width="16" height="14" patternUnits="userSpaceOnUse"><rect x="4" y="3" width="6" height="8" rx="1" fill="#b9c4dd"/></pattern><pattern id="col" width="10" height="40" patternUnits="userSpaceOnUse"><rect x="3" width="4" height="40" fill="#fff" opacity=".55"/></pattern><pattern id="shingle" width="8" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 Q4 0 8 6" fill="none" stroke="#3b2618" stroke-width="1"/></pattern>
<symbol id="tree" viewBox="0 0 40 60"><rect x="18" y="38" width="4" height="22" fill="#25402a"/><circle cx="20" cy="26" r="18" fill="#2f6b3a"/><circle cx="14" cy="20" r="8" fill="#3d8a4b"/></symbol></defs>
<rect width="1200" height="330" fill="url(#g-sky)"/><circle class="sun" cx="1110" cy="96" r="48" fill="url(#g-sun)"/><path d="M0 250 Q200 205 420 240 T820 230 T1200 225 V330 H0Z" fill="#2c4a96" opacity=".7"/>
<g><rect x="80" y="200" width="110" height="100" fill="#efe6d8"/><rect x="160" y="200" width="30" height="100" fill="#cbbfab"/><rect x="74" y="186" width="122" height="16" fill="#e2d6c3"/><path d="M110 300 V250 Q135 222 160 250 V300Z" fill="#1d3170"/><rect x="80" y="200" width="110" height="3" fill="#fff" opacity=".7"/></g>
<g><rect x="232" y="232" width="118" height="68" fill="#efe6d8"/><rect x="232" y="232" width="118" height="68" fill="url(#col)"/><path d="M226 232 L291 206 L356 232Z" fill="#e2d6c3"/><rect x="250" y="186" width="82" height="22" fill="#e9dfcf"/><path d="M244 188 Q291 112 338 188Z" fill="#6f8fbf"/><path d="M291 120 Q320 140 338 188 H300 Q300 150 291 120Z" fill="#4e6da3"/><rect x="287" y="100" width="8" height="20" fill="#e2d6c3"/></g>
<g><rect x="420" y="214" width="400" height="86" fill="#efe6d8"/><rect x="420" y="214" width="400" height="86" fill="url(#win)"/><rect x="730" y="214" width="90" height="86" fill="#000" opacity=".12"/><rect x="460" y="182" width="320" height="34" fill="#e9dfcf"/><rect x="460" y="182" width="320" height="34" fill="url(#win)"/><rect x="510" y="158" width="220" height="26" fill="#efe6d8"/><rect x="580" y="120" width="80" height="40" fill="#e9dfcf"/><rect x="580" y="120" width="80" height="40" fill="url(#col)"/><rect x="596" y="102" width="48" height="20" fill="#efe6d8"/><rect x="580" y="120" width="80" height="3" fill="#fff"/><rect x="420" y="214" width="400" height="3" fill="#fff" opacity=".8"/><rect x="640" y="120" width="20" height="40" fill="#000" opacity=".12"/></g>
<g><rect x="930" y="238" width="86" height="62" fill="#7a4a2b"/><rect x="990" y="238" width="26" height="62" fill="#5c361f"/><path d="M918 242 L973 196 L1028 242Z" fill="#4a2d1b"/><path d="M918 242 L973 196 L1028 242Z" fill="url(#shingle)" opacity=".6"/><rect x="963" y="168" width="20" height="30" fill="#6b3f24"/><path d="M958 170 L973 70 L988 170Z" fill="#4a2d1b"/><path d="M973 70 L988 170 H973Z" fill="#33200f"/><path d="M973 54 V72 M967 60 H979" stroke="#f7c51e" stroke-width="3"/><rect x="960" y="262" width="22" height="38" rx="10" fill="#2a1a0e"/></g>
<use href="#tree" x="196" y="250" width="34" height="52"/><use href="#tree" x="360" y="246" width="44" height="58"/><use href="#tree" x="828" y="244" width="46" height="60"/><use href="#tree" x="878" y="256" width="34" height="48"/><use href="#tree" x="1030" y="246" width="44" height="58"/><use href="#tree" x="1090" y="254" width="36" height="50"/><use href="#tree" x="24" y="250" width="40" height="54"/>
<rect y="298" width="1200" height="32" fill="#173d2a"/><path d="M0 312 H1200" stroke="#f7c51e" stroke-width="3" stroke-dasharray="14 10" opacity=".8"/><g class="sky-bats" fill="#120206"><path transform="translate(980 150) scale(1.6)" d="M0 4C-4-2-10-4-20-2C-15 0-14 4-16 8C-11 5-7 6-4 9C-2 6 2 6 4 9C7 6 11 5 16 8C14 4 15 0 20-2C10-4 4-2 0 4Z"/> <path transform="translate(1050 190) scale(1.1)" d="M0 4C-4-2-10-4-20-2C-15 0-14 4-16 8C-11 5-7 6-4 9C-2 6 2 6 4 9C7 6 11 5 16 8C14 4 15 0 20-2C10-4 4-2 0 4Z"/> <path transform="translate(900 110) scale(0.9)" d="M0 4C-4-2-10-4-20-2C-15 0-14 4-16 8C-11 5-7 6-4 9C-2 6 2 6 4 9C7 6 11 5 16 8C14 4 15 0 20-2C10-4 4-2 0 4Z"/> <path transform="translate(240 90) scale(1.2)" d="M0 4C-4-2-10-4-20-2C-15 0-14 4-16 8C-11 5-7 6-4 9C-2 6 2 6 4 9C7 6 11 5 16 8C14 4 15 0 20-2C10-4 4-2 0 4Z"/> <path transform="translate(330 60) scale(0.8)" d="M0 4C-4-2-10-4-20-2C-15 0-14 4-16 8C-11 5-7 6-4 9C-2 6 2 6 4 9C7 6 11 5 16 8C14 4 15 0 20-2C10-4 4-2 0 4Z"/> <path transform="translate(700 70) scale(1)" d="M0 4C-4-2-10-4-20-2C-15 0-14 4-16 8C-11 5-7 6-4 9C-2 6 2 6 4 9C7 6 11 5 16 8C14 4 15 0 20-2C10-4 4-2 0 4Z"/></svg>`;

const ART = {
  plane: '<svg viewBox="0 0 300 200" role="img" aria-label="Avion au-dessus des collines"><rect width="300" height="200" fill="#0a2563"/><circle cx="230" cy="60" r="28" fill="#f7c51e"/><path d="M0 150 Q80 110 160 140 T300 130 V200 H0Z" fill="#2c4a96"/><path d="M0 170 Q100 140 200 165 T300 160 V200 H0Z" fill="#173d2a"/><g transform="translate(70 70) rotate(-12)"><rect x="0" y="18" width="120" height="16" rx="8" fill="#fff"/><path d="M40 24 L70 -14 L84 -14 L70 24Z" fill="#dbe5ff"/><path d="M48 30 L78 64 L90 64 L74 30Z" fill="#b9c4dd"/><path d="M4 22 L-6 2 L8 2 L18 20Z" fill="#d0172b"/><circle cx="104" cy="26" r="3" fill="#0a2563"/></g></svg>',
  parl: '<svg viewBox="0 0 300 200" role="img" aria-label="Palais du Parlement"><rect width="300" height="200" fill="#3f62b8"/><circle cx="250" cy="44" r="20" fill="#f7c51e"/><rect x="20" y="110" width="260" height="70" fill="#efe6d8"/><rect x="20" y="110" width="260" height="70" fill="url(#win)"/><rect x="220" y="110" width="60" height="70" fill="#000" opacity=".12"/><rect x="50" y="86" width="200" height="26" fill="#e9dfcf"/><rect x="50" y="86" width="200" height="26" fill="url(#win)"/><rect x="90" y="68" width="120" height="20" fill="#efe6d8"/><rect x="125" y="40" width="50" height="30" fill="#e9dfcf"/><rect x="125" y="40" width="50" height="30" fill="url(#col)"/><rect x="135" y="26" width="30" height="16" fill="#efe6d8"/><rect y="180" width="300" height="20" fill="#173d2a"/></svg>',
  green: '<svg viewBox="0 0 300 200" role="img" aria-label="Serre du Jardin botanique"><rect width="300" height="200" fill="#e6f1ff"/><rect y="160" width="300" height="40" fill="#2f6b3a"/><path d="M50 160 V100 Q150 20 250 100 V160Z" fill="#bfe3ee"/><path d="M150 40 Q210 52 250 100 V160 H150Z" fill="#9fcfe0"/><g stroke="#0d3a8c" stroke-width="3" fill="none"><path d="M50 160 V100 Q150 20 250 100 V160"/><path d="M100 160 V72 M150 160 V42 M200 160 V72"/><path d="M50 120 H250"/></g><circle cx="90" cy="148" r="14" fill="#3d8a4b"/><circle cx="208" cy="146" r="16" fill="#3d8a4b"/><path d="M150 160 V120 M150 130 L138 118 M150 138 L164 126" stroke="#2f6b3a" stroke-width="4"/><circle cx="138" cy="116" r="6" fill="#d0172b"/><circle cx="165" cy="124" r="6" fill="#f7c51e"/></svg>',
  church: '<svg viewBox="0 0 300 200" role="img" aria-label="Église en bois du Musée du Village"><rect width="300" height="200" fill="#f7e6a6"/><circle cx="60" cy="50" r="22" fill="#f7c51e"/><rect y="168" width="300" height="32" fill="#2f6b3a"/><rect x="110" y="120" width="90" height="50" fill="#7a4a2b"/><rect x="175" y="120" width="25" height="50" fill="#5c361f"/><path d="M98 124 L155 82 L212 124Z" fill="#4a2d1b"/><path d="M98 124 L155 82 L212 124Z" fill="url(#shingle)" opacity=".6"/><rect x="146" y="60" width="18" height="24" fill="#6b3f24"/><path d="M141 62 L155 8 L169 62Z" fill="#4a2d1b"/><path d="M155 8 L169 62 H155Z" fill="#33200f"/><rect x="144" y="140" width="20" height="30" rx="9" fill="#2a1a0e"/><use href="#tree" x="222" y="110" width="44" height="62"/><use href="#tree" x="40" y="118" width="38" height="54"/></svg>',
  none: "",
};

start();
