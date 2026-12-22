// Le cadeau de Noël : avant le carnet, un paquet fermé par 4 rubans, un par personne.
// Chacun tire le sien sur son téléphone ; tout le monde le voit en direct (document jeu/cadeau). Pas d'ouverture forcée : il faut les 4.
// Au 4e ruban, le paquet s'ouvre sur tous les téléphones : « On part à Bucarest ! ».
// Ce téléphone ne le revoit plus ensuite (localStorage), sauf par « Revoir le cadeau » dans les Réglages.

const FAMILLE = [
  { id: "damien", prenom: "Damien", c: "#f2c14e", d: "#b8862a" },
  { id: "caroline", prenom: "Caroline", c: "#ff7eb6", d: "#c4467f" },
  { id: "charlie", prenom: "Charlie", c: "#5fd0ff", d: "#2a8fc0" },
  { id: "thalie", prenom: "Thalie", c: "#b58cff", d: "#7a4fd0" },
];
const VU_KEY = "bucarest-cadeau";
const MOI_KEY = "bucarest-cadeau-moi";
const TITRE_CARNET = "Bucarest en famille";
const DOC = "cadeau";
const REGLE = "Il faut être 4 pour l'ouvrir : chacun tire son ruban.";

export const cadeauVu = () => localStorage.getItem(VU_KEY) === "vu";

// Avant l'ouverture, rien ne doit dire « Bucarest » : le manifeste ferait apparaître « Installer Bucarest en famille » dans Chrome.
export function montrerNom() {
  document.title = TITRE_CARNET;
  if (document.querySelector('link[rel="manifest"]')) return;
  const m = document.createElement("meta"); m.name = "apple-mobile-web-app-title"; m.content = "Bucarest";
  const l = document.createElement("link"); l.rel = "manifest"; l.href = "manifest.webmanifest";
  document.head.append(m, l);
}

// L'écran reste allumé pendant qu'on attend les autres (le téléphone libère le verrou tout seul quand la page est cachée).
let veille = null;
async function garderAllume() {
  if (veille || !root || !navigator.wakeLock) return;
  try {
    const v = await navigator.wakeLock.request("screen");
    if (!root || veille) { v.release().catch(() => {}); return; }
    veille = v; v.addEventListener("release", () => { if (veille === v) veille = null; });
  } catch {}
}
// Page cachée : la musique se tait. De retour : elle reprend, et l'écran reste de nouveau allumé.
let reprendre = false;
document.addEventListener("visibilitychange", () => {
  if (!root) return;
  if (document.visibilityState === "hidden") { reprendre = boiteJoue; couperMusique(); if (ac) ac.suspend().catch(() => {}); }
  else { if (ac && !muet) ac.resume().catch(() => {}); if (reprendre) boiteAMusique(); reprendre = false; garderAllume(); }
});

let store = null, doc = null, premier = true, ouvertConnu = false, connus = new Set(), fini = false, enFinale = false, rejouer = false, ancien = false;
let root = null, desabo = null, moi = localStorage.getItem(MOI_KEY) || "";
const $ = (s) => root && root.querySelector(s);
const nomDe = (id) => (FAMILLE.find((f) => f.id === id) || {}).prenom || "?";
const tires = () => FAMILLE.filter((f) => doc && doc.rubans && doc.rubans[f.id]).map((f) => f.id);
const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const vibrer = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

/* ---------- Sons (fabriqués sur place, rien à télécharger) ---------- */
let ac = null, maitre = null, muet = localStorage.getItem("bucarest-cadeau-muet") === "1", boiteTimer = null, boiteJoue = false;
function audio() {
  if (muet || document.hidden) return null;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== "running") ac.resume().catch(() => {}); } catch { ac = null; }
  return ac;
}
function sortie(musique) {
  if (!musique) return ac.destination;
  if (!maitre) { maitre = ac.createGain(); maitre.connect(ac.destination); }
  return maitre;
}
function note(f, t, dur, vol = 0.12, type = "sine", musique = false) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), at = a.currentTime + t;
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(sortie(musique)); o.start(at); o.stop(at + dur + 0.05);
}
function bruit(t, dur, vol, de, a2) {
  const a = audio(); if (!a) return;
  const n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), at = a.currentTime + t;
  s.buffer = b; f.type = "lowpass"; f.frequency.setValueAtTime(de, at); f.frequency.exponentialRampToValueAtTime(a2, at + dur);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(a.destination); s.start(at);
}
// Vive le vent (air traditionnel, domaine public), en boîte à musique.
const E = 1318.5, G = 1568, C = 1046.5, D = 1174.7, F = 1396.9;
const AIR = [[E,1],[E,1],[E,2],[E,1],[E,1],[E,2],[E,1],[G,1],[C,1.5],[D,.5],[E,4],[F,1],[F,1],[F,1.5],[F,.5],[F,1],[E,1],[E,1],[E,.5],[E,.5],[E,1],[D,1],[D,1],[E,1],[D,2],[G,2],
  [E,1],[E,1],[E,2],[E,1],[E,1],[E,2],[E,1],[G,1],[C,1.5],[D,.5],[E,4],[F,1],[F,1],[F,1.5],[F,.5],[F,1],[E,1],[E,1],[E,.5],[E,.5],[G,1],[G,1],[F,1],[D,1],[C,4]];
function boiteAMusique() {
  clearTimeout(boiteTimer);
  if (muet || fini || enFinale || !root) { boiteJoue = false; return; }
  boiteJoue = true;
  const temps = 0.24; let t = 0.05;
  for (const [f, b] of AIR) { note(f, t, 0.9, 0.05, "sine", true); note(f * 2, t, 0.35, 0.012, "sine", true); t += b * temps; }
  boiteTimer = setTimeout(boiteAMusique, (t + 4) * 1000);
}
const sonRuban = () => { note(880, 0, 0.12, 0.12, "triangle"); note(1318.5, 0.08, 0.25, 0.1, "triangle"); bruit(0, 0.15, 0.2, 4000, 800); };
function sonBoum() {
  bruit(0, 1.4, 0.9, 1800, 60);
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), at = a.currentTime;
  o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(35, at + 0.8);
  g.gain.setValueAtTime(0.7, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
  o.connect(g).connect(a.destination); o.start(at); o.stop(at + 1);
}
const sonAvion = () => bruit(0, 2.4, 0.18, 300, 2500);
function fanfare() {
  [[523.3,0],[659.3,.12],[784,.24],[1046.5,.36]].forEach(([f, t]) => { note(f, t, 0.5, 0.14, "triangle"); note(f / 2, t, 0.5, 0.05, "sawtooth"); });
  [523.3, 659.3, 784, 1046.5].forEach((f) => { note(f, 0.6, 2.2, 0.08, "triangle"); note(f * 2, 0.6, 1.6, 0.02); });
}
// Les notes de l'air sont déjà programmées : on coupe leur volume maître, et on en refait un neuf pour la suite.
function couperMusique() {
  clearTimeout(boiteTimer); boiteJoue = false;
  if (maitre && ac) { try { maitre.gain.setValueAtTime(0, ac.currentTime); maitre.disconnect(); } catch {} }
  maitre = null;
}

/* ---------- Neige, confettis, feux d'artifice (un seul canevas) ---------- */
let cv = null, cx = null, parts = [], raf = 0, taille = null;
function ciel() {
  cv = $(".cad-ciel"); cx = cv.getContext("2d");
  taille = () => { const r = devicePixelRatio || 1; cv.width = innerWidth * r; cv.height = innerHeight * r; cx.setTransform(r, 0, 0, r, 0, 0); };
  taille(); addEventListener("resize", taille);
  for (let i = 0; i < (calme() ? 25 : 70); i++) parts.push(flocon(true));
  // Toujours 60 pas par seconde, même sur un écran à 120 Hz (sinon neige et confettis vont deux fois trop vite).
  const PAS = 1000 / 60; let avant = performance.now(), reste = 0;
  const pas = () => {
    parts = parts.filter((p) => p.vie > 0);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= p.fr; p.vy *= p.fr === 1 ? 1 : 0.985; p.vie--; p.r += p.vr || 0;
      if (p.k === "f") { p.x += Math.sin((p.y + p.ph) / 40) * 0.4; if (p.y > innerHeight + 10) Object.assign(p, flocon(false)); }
    }
  };
  const tour = (t) => {
    if (!root) return;
    reste += Math.max(0, Math.min(100, t - avant)); avant = t;
    while (reste > PAS / 2) { pas(); reste -= PAS; }
    cx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      cx.globalAlpha = Math.max(0, Math.min(1, p.vie / 40)) * (p.a || 1);
      cx.fillStyle = p.c;
      if (p.k === "c") { cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); cx.restore(); }
      else { cx.beginPath(); cx.arc(p.x, p.y, p.s, 0, 6.283); cx.fill(); }
    }
    cx.globalAlpha = 1;
    raf = requestAnimationFrame(tour);
  };
  raf = requestAnimationFrame(tour);
}
const flocon = (partout) => ({ k: "f", x: Math.random() * innerWidth, y: partout ? Math.random() * innerHeight : -10, vx: 0, vy: 0.4 + Math.random() * 0.9, g: 0, fr: 1, s: 1 + Math.random() * 2.4, c: "#fff", a: 0.35 + Math.random() * 0.5, vie: 1e9, ph: Math.random() * 300 });
const COULEURS = ["#f2c14e", "#ff7eb6", "#5fd0ff", "#b58cff", "#ffffff", "#e0233a", "#7dffa0"];
function confettis(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = 4 + Math.random() * 11;
    parts.push({ k: "c", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, g: 0.22, fr: 0.98, s: 6 + Math.random() * 7, c: COULEURS[i % COULEURS.length], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, vie: 120 + Math.random() * 80 });
  }
}
function fusee(x, y) {
  const c = COULEURS[Math.floor(Math.random() * COULEURS.length)];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * 6.283, v = 2.5 + Math.random() * 3.5;
    parts.push({ k: "e", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.05, fr: 0.97, s: 1.8 + Math.random() * 1.4, c, vie: 60 + Math.random() * 40 });
  }
  note(200 + Math.random() * 120, 0, 0.25, 0.08, "triangle"); bruit(0, 0.6, 0.25, 2500, 200);
}

/* ---------- Dessin du paquet ---------- */
const ANGLES = [-160, -115, -65, -20];
function boucles() {
  return FAMILLE.map((f, i) => {
    const a = ANGLES[i], r = (a * Math.PI) / 180, x = 100 + Math.cos(r) * 27, y = 74 + Math.sin(r) * 27;
    return `<g class="cad-boucle" data-p="${f.id}" style="--rot:${a < -90 ? -1 : 1}"><ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="29" ry="12.5" transform="rotate(${a} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${f.c}" stroke="${f.d}" stroke-width="3"/></g>`;
  }).join("");
}
const PAQUET = () => `<svg viewBox="0 0 200 215" aria-hidden="true">
  <defs>
    <linearGradient id="cad-r" x1="0" x2="1"><stop offset="0" stop-color="#e11d3a"/><stop offset="1" stop-color="#8e0b20"/></linearGradient>
    <linearGradient id="cad-c" x1="0" x2="1"><stop offset="0" stop-color="#f03050"/><stop offset="1" stop-color="#a50f27"/></linearGradient>
    <pattern id="cad-pois" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2.2" fill="rgba(255,255,255,.16)"/><circle cx="14" cy="14" r="1.4" fill="rgba(255,230,150,.22)"/></pattern>
  </defs>
  <ellipse cx="100" cy="207" rx="78" ry="7" fill="rgba(0,0,0,.35)"/>
  <g class="cad-corps">
    <rect x="30" y="100" width="140" height="104" rx="6" fill="url(#cad-r)"/>
    <rect x="30" y="100" width="140" height="104" rx="6" fill="url(#cad-pois)"/>
    <rect x="92" y="100" width="16" height="104" fill="#f2c14e"/><rect x="30" y="142" width="140" height="14" fill="#f2c14e"/>
  </g>
  <g class="cad-couvercle">
    <rect x="22" y="76" width="156" height="30" rx="5" fill="url(#cad-c)"/>
    <rect x="22" y="76" width="156" height="30" rx="5" fill="url(#cad-pois)"/>
    <rect x="92" y="76" width="16" height="30" fill="#f2c14e"/>
    ${boucles()}
    <circle cx="100" cy="76" r="9" fill="#f2c14e" stroke="#b8862a" stroke-width="3"/>
  </g>
</svg>`;

const VOYAGE = `<svg viewBox="0 0 320 150" class="cad-carte" aria-hidden="true">
  <path class="cad-trace" d="M40 112 Q150 -10 255 92" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="3" stroke-dasharray="7 8" stroke-linecap="round"/>
  <g transform="translate(40 112)"><circle r="7" fill="#5fd0ff"/><text y="28" text-anchor="middle">Chez nous</text></g>
  <g class="cad-arrivee" transform="translate(255 92)"><circle r="9" fill="#f2c14e"/><circle class="cad-pouls" r="9" fill="none" stroke="#f2c14e" stroke-width="3"/><text y="32" text-anchor="middle">?</text></g>
</svg>`;

/* ---------- Écran ---------- */
export function montrerCadeau(opts = {}) {
  if (root) return;
  rejouer = !!opts.rejouer; fini = false; enFinale = false; premier = true; ouvertConnu = false; ancien = false; connus = new Set(); parts = [];
  if (!rejouer) document.title = "🎁 Un cadeau pour vous";
  root = document.createElement("div");
  root.className = "cad"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Un cadeau de Noël");
  root.innerHTML = `<style>${CSS}</style>
    <canvas class="cad-ciel" aria-hidden="true"></canvas>
    <div class="cad-rayons" aria-hidden="true"></div>
    <div class="cad-flash" aria-hidden="true"></div>
    <button class="cad-son" type="button" aria-label="Son">${muet ? "🔇" : "🔊"}</button>
    <div class="cad-scene">
      <div class="cad-haut">
        <p class="cad-sur">Joyeux Noël !</p>
        <h1>Un cadeau pour la famille</h1>
        <p class="cad-regle">${REGLE}</p>
      </div>
      <button class="cad-paquet" type="button" aria-label="Le paquet">${PAQUET()}</button>
      <p class="cad-nouvelle" aria-live="polite"></p>
      <div class="cad-bas"></div>
      <div class="cad-voyage" hidden>${VOYAGE}<span class="cad-avion" aria-hidden="true">✈️</span></div>
      <div class="cad-titre" hidden>
        <p class="cad-on">On part à</p>
        <h2 class="cad-ville" aria-label="Bucarest !">${[..."BUCAREST"].map((l, i) => `<span style="--i:${i}">${l}</span>`).join("")}<span style="--i:8">&nbsp;!</span></h2>
        <p class="cad-dates">19 → 22 avril 2027</p>
        <p class="cad-pays">Au pays de Dracula 🧛 et de Wednesday Addams 🖤</p>
        <button class="cad-go" type="button" hidden>${rejouer ? "Fermer" : "Ouvrir le carnet de voyage ✈️"}</button>
      </div>
    </div>`;
  document.body.append(root);
  document.documentElement.classList.add("cad-ouvert");
  root.addEventListener("pointerdown", () => { audio(); garderAllume(); }, { passive: true });
  garderAllume();
  if (rejouer) audio();
  ciel();
  $(".cad-son").onclick = () => {
    muet = !muet; localStorage.setItem("bucarest-cadeau-muet", muet ? "1" : "0"); $(".cad-son").textContent = muet ? "🔇" : "🔊";
    if (muet) couperMusique(); else if (!enFinale) boiteAMusique();
  };
  $(".cad-go").onclick = fermer;
  brancherPaquet();
  if (rejouer) { $(".cad-regle").textContent = "Le voici, encore une fois…"; dessiner(); setTimeout(finale, 900); }
  else dessiner();
}

export function brancherCadeau(s) {
  store = s;
  if (!root || rejouer || desabo) return;
  desabo = store.sub("jeu", (arr) => { doc = arr.find((d) => d.id === DOC) || null; recu(); },
    () => annonce("Le cadeau n'arrive pas à se connecter : vérifiez le réseau, puis rechargez la page."));
}

export function rejouerCadeau() { montrerCadeau({ rejouer: true }); }

function recu() {
  if (!root || fini) return;
  const t = tires();
  const nouveaux = premier ? [] : t.filter((id) => !connus.has(id));
  connus = new Set(t);
  const ouvert = !!(doc && doc.ouvert);
  if (!ouvert) { // cadeau remis à zéro après un essai
    if (ancien) $(".cad-regle").textContent = REGLE;
    ouvertConnu = ancien = false;
  }
  for (const id of nouveaux) {
    annonce(id === moi ? "Tu as tiré ton ruban ! 🎀" : `${nomDe(id)} a tiré son ruban ! 🎀`);
    sonRuban(); vibrer(id === moi ? [30, 30, 60] : 40);
  }
  if (ouvert && !ouvertConnu && !enFinale) {
    ouvertConnu = true;
    // Ouvert il y a moins de 10 min (téléphone rechargé pendant le grand moment) : on joue la finale tout de suite.
    const recent = Date.now() - Number(doc.ouvert) < 10 * 60 * 1000;
    if (premier && !recent) { premier = false; ancien = true; dessiner(); $(".cad-regle").textContent = "Le paquet a déjà été ouvert… Touche-le pour voir !"; return; }
    premier = false; dessiner(); plus(nouveaux.length ? 900 : 300, finale); return;
  }
  premier = false;
  dessiner();
}

// Paquet ouvert depuis longtemps (appli réinstallée, nouveau téléphone) : on peut aller droit au carnet.
function dejaOuvert() {
  const b = document.createElement("button");
  b.type = "button"; b.className = "cad-direct"; b.textContent = "Aller directement au carnet"; b.onclick = fermer;
  $(".cad-bas").append(b);
}

function annonce(txt) {
  const n = $(".cad-nouvelle"); if (!n) return;
  n.textContent = txt; n.classList.remove("pop"); void n.offsetWidth; n.classList.add("pop");
}

function dessiner() {
  if (!root || enFinale) return;
  const t = rejouer ? FAMILLE.map((f) => f.id) : tires();
  const ouvert = rejouer || !!(doc && doc.ouvert);
  root.querySelectorAll(".cad-boucle").forEach((b) => b.classList.toggle("tiree", t.includes(b.dataset.p) || ouvert));
  const p = $(".cad-paquet");
  p.classList.remove("n1", "n2", "n3", "n4"); if (t.length) p.classList.add("n" + Math.min(4, ouvert ? 4 : t.length));
  const bas = $(".cad-bas");
  if (rejouer) { bas.innerHTML = ""; return; }
  if (ouvert && ancien) { bas.innerHTML = ""; dejaOuvert(); return; }
  const restent = FAMILLE.filter((f) => !t.includes(f.id));
  let aide;
  if (ouvert) aide = "";
  else if (!store) aide = `<p class="cad-aide">Connexion…</p>`;
  else if (!moi) aide = `<p class="cad-aide">Qui es-tu ?</p>`;
  else if (t.includes(moi)) aide = restent.length ? `<p class="cad-aide">Ton ruban est tiré ! On attend ${liste(restent.map((f) => f.prenom))}…</p>` : "";
  else aide = `<p class="cad-aide"><b>${nomDe(moi)}</b>, touche le paquet pour tirer ton ruban !</p>`;
  bas.innerHTML = `${aide}<div class="cad-noms">${FAMILLE.map((f) => {
    const fait = t.includes(f.id) || ouvert;
    return `<button type="button" class="cad-nom${f.id === moi ? " moi" : ""}${fait ? " fait" : ""}" data-p="${f.id}" style="--c:${f.c}" aria-pressed="${f.id === moi}">${fait ? "✅" : "🎀"} ${f.prenom}</button>`;
  }).join("")}</div>${moi && !ouvert && !t.includes(moi) ? `<p class="cad-petit">Pas toi ? Touche ton prénom.</p>` : ""}`;
  bas.querySelectorAll(".cad-nom").forEach((b) => (b.onclick = () => choisir(b.dataset.p)));
}
const liste = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " et " + a[a.length - 1]);

function choisir(id) {
  if (enFinale || (doc && doc.ouvert)) return;
  moi = id; localStorage.setItem(MOI_KEY, id);
  vibrer(15); note(1046.5, 0, 0.2, 0.08, "triangle");
  if (!boiteJoue) boiteAMusique();
  dessiner();
}

/* ---------- Toucher le paquet ---------- */
let envoi = false;
function brancherPaquet() {
  const p = $(".cad-paquet");
  p.addEventListener("contextmenu", (e) => e.preventDefault());
  p.addEventListener("click", toucher);
}

function toucher() {
  if (enFinale) return;
  audio();
  if (!boiteJoue && !fini) boiteAMusique();
  const p = $(".cad-paquet");
  p.classList.remove("hop"); void p.offsetWidth; p.classList.add("hop");
  if (rejouer) return;
  if (doc && doc.ouvert) return finale();
  if (!store) return annonce("Connexion… réessaie dans un instant");
  if (!moi) return annonce("D'abord, touche ton prénom 👇");
  if (tires().includes(moi)) return annonce(`Ton ruban est déjà tiré, ${nomDe(moi)} 😉`);
  tirer();
}

async function tirer() {
  if (envoi) return; envoi = true;
  const m = moi;
  try {
    await enTemps(store.update("jeu", DOC, (cur) => {
      const r = { ...((cur && cur.rubans) || {}) };
      if (cur && cur.ouvert) return null;
      if (r[m]) return null;
      r[m] = Date.now();
      const patch = { type: "cadeau", rubans: r };
      if (FAMILLE.every((f) => r[f.id])) patch.ouvert = Date.now();
      return patch;
    }));
  } catch (e) {
    console.warn(e); annonce("Pas de réseau… réessaie !");
  } finally { envoi = false; }
}
const enTemps = (pr) => Promise.race([pr, new Promise((_, ko) => setTimeout(() => ko(new Error("délai")), 9000))]);

/* ---------- Le grand moment ---------- */
function finale() {
  if (!root || enFinale) return;
  enFinale = true; couperMusique();
  const p = $(".cad-paquet"), box = p.getBoundingClientRect();
  root.querySelectorAll(".cad-boucle").forEach((b) => b.classList.add("tiree"));
  $(".cad-bas").innerHTML = ""; $(".cad-nouvelle").textContent = "";
  p.classList.add("tremble");
  vibrer([60, 40, 60, 40, 60]);
  const sx = box.left + box.width / 2, sy = box.top + box.height * 0.4;
  plus(700, () => {
    root.classList.add("boum"); p.classList.remove("tremble"); p.classList.add("ouvre");
    sonBoum(); vibrer([200, 60, 300]);
    confettis(sx, sy, calme() ? 60 : 220);
    if (!calme()) chauves(sx, sy);
  });
  plus(2500, () => {
    $(".cad-haut").classList.add("part"); p.classList.add("part");
    const v = $(".cad-voyage"); v.hidden = false; sonAvion(); vol();
  });
  plus(5200, () => {
    $(".cad-voyage").classList.add("monte");
    const t = $(".cad-titre"); t.hidden = false; fanfare(); vibrer([40, 30, 40, 30, 120]);
    const w = innerWidth, h = innerHeight;
    for (let i = 0; i < 7; i++) plus(400 + i * 420, () => fusee(w * (0.15 + Math.random() * 0.7), h * (0.12 + Math.random() * 0.35)));
    plus(250, () => confettis(w / 2, h * 0.35, calme() ? 40 : 160));
  });
  plus(8200, () => { const g = $(".cad-go"); if (g) { g.hidden = false; g.focus({ preventScroll: true }); } });
}
const plus = (ms, fn) => setTimeout(() => { if (root) fn(); }, ms);

function chauves(x, y) {
  for (let i = 0; i < 16; i++) {
    const b = document.createElement("span");
    b.className = "cad-bat"; b.textContent = "🦇";
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, d = 260 + Math.random() * 380;
    b.style.left = x + (Math.random() - 0.5) * 120 + "px"; b.style.top = y + (Math.random() - 0.5) * 60 + "px";
    b.style.setProperty("--dx", Math.cos(a) * d + "px"); b.style.setProperty("--dy", Math.sin(a) * d - 120 + "px");
    b.style.fontSize = 22 + Math.random() * 26 + "px"; b.style.animationDelay = Math.random() * 0.35 + "s";
    root.append(b); setTimeout(() => b.remove(), 2600);
  }
}

// L'avion suit la courbe « chez nous » → point mystère, puis le point devient Bucarest.
function vol() {
  const svg = $(".cad-carte"), avion = $(".cad-avion"), trace = $(".cad-trace");
  const L = trace.getTotalLength(); trace.style.strokeDashoffset = "0";
  const debut = performance.now(), duree = 2400;
  const pas = (now) => {
    if (!root) return;
    const k = Math.min(1, (now - debut) / duree), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const pt = trace.getPointAtLength(L * e), pt2 = trace.getPointAtLength(Math.min(L, L * e + 1));
    const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, sc = r.width / vb.width;
    const ang = (Math.atan2(pt2.y - pt.y, pt2.x - pt.x) * 180) / Math.PI;
    avion.style.transform = `translate(${r.left - svg.parentElement.getBoundingClientRect().left + pt.x * sc}px, ${r.top - svg.parentElement.getBoundingClientRect().top + pt.y * sc}px) translate(-50%,-50%) rotate(${ang + 45}deg)`;
    if (k < 1) requestAnimationFrame(pas);
    else { const t = svg.querySelector(".cad-arrivee text"); t.textContent = "Bucarest"; svg.querySelector(".cad-arrivee").classList.add("la"); confettis(r.left + 255 * sc, r.top + 92 * sc, 40); note(1568, 0, 0.4, 0.1, "triangle"); }
  };
  requestAnimationFrame(pas);
}

function fermer() {
  if (!root) return;
  if (!rejouer) { localStorage.setItem(VU_KEY, "vu"); fini = true; }
  couperMusique();
  if (desabo) { try { desabo(); } catch {} desabo = null; }
  cancelAnimationFrame(raf);
  if (taille) { removeEventListener("resize", taille); taille = null; }
  if (ac) { try { ac.close(); } catch {} ac = null; maitre = null; }
  document.documentElement.classList.remove("cad-ouvert");
  montrerNom();
  if (veille) { veille.release().catch(() => {}); veille = null; }
  const r = root; root = null; parts = [];
  r.classList.add("sort"); setTimeout(() => r.remove(), 600);
  scrollTo(0, 0);
}

const CSS = `
html.cad-ouvert,html.cad-ouvert body{overflow:hidden}
.cad{position:fixed;inset:0;z-index:100;color:#fff;overflow:hidden;font-family:"Work Sans",system-ui,sans-serif;
  background:radial-gradient(ellipse at 50% 30%,#1d3a8a 0%,#0b1640 55%,#050a1f 100%);-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.cad.sort{transition:opacity .55s;opacity:0}
.cad-ciel{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}
.cad-son{position:absolute;top:calc(10px + env(safe-area-inset-top));right:10px;z-index:6;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);border-radius:999px;width:44px;height:44px;font-size:20px;color:#fff}
.cad-scene{position:relative;z-index:2;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:calc(20px + env(safe-area-inset-top)) 18px calc(20px + env(safe-area-inset-bottom));text-align:center}
.cad-haut{transition:opacity .6s,transform .6s}
.cad-haut.part{opacity:0;transform:translateY(-40px)}
.cad-sur{margin:0;font:600 15px/1 "Work Sans",sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#f2c14e}
.cad h1{font:800 clamp(28px,8vw,44px)/1.05 Fraunces,Georgia,serif;margin:8px 0 6px;letter-spacing:-.02em;text-shadow:0 2px 18px rgba(0,0,0,.5)}
.cad-regle{margin:0;color:#cfdaff;font-size:16px}
.cad-paquet{background:none;border:0;padding:0;flex:none;width:min(68vw,290px,max(110px,(100vh - 430px)*.93));width:min(68vw,290px,max(110px,(100dvh - 430px)*.93));aspect-ratio:200/215;cursor:pointer;touch-action:manipulation;filter:drop-shadow(0 0 28px rgba(242,193,78,.25));transition:transform .6s,opacity .6s}
.cad-paquet svg{width:100%;height:100%;overflow:visible;display:block}
.cad-paquet:focus-visible{outline:3px solid #f2c14e;outline-offset:6px;border-radius:16px}
.cad-paquet.hop{animation:cad-hop .35s ease-out}
.cad-paquet.n1 svg{animation:cad-tr 3s ease-in-out infinite}
.cad-paquet.n2 svg{animation:cad-tr 1.8s ease-in-out infinite}
.cad-paquet.n3 svg{animation:cad-tr2 1s ease-in-out infinite}
.cad-paquet.n4 svg,.cad-paquet.tremble svg{animation:cad-tr2 .45s ease-in-out infinite}
.cad-paquet.tremble{filter:drop-shadow(0 0 40px rgba(255,220,120,.8))}
@keyframes cad-hop{40%{transform:scale(.92)}70%{transform:scale(1.06)}}
@keyframes cad-tr{0%,70%,100%{transform:rotate(0)}76%{transform:rotate(-3deg)}82%{transform:rotate(3deg)}88%{transform:rotate(-2deg)}94%{transform:rotate(1deg)}}
@keyframes cad-tr2{0%,100%{transform:rotate(0) translateY(0)}20%{transform:rotate(-5deg) translateY(-3px)}40%{transform:rotate(5deg)}60%{transform:rotate(-4deg) translateY(-4px)}80%{transform:rotate(3deg)}}
.cad-boucle{transform-box:fill-box;transform-origin:center;transition:transform 1.1s cubic-bezier(.3,-.3,.7,1),opacity 1.1s}
.cad-boucle.tiree{transform:translate(calc(var(--rot) * 70px),190px) rotate(calc(var(--rot) * 200deg));opacity:0}
.cad-couvercle{transform-box:fill-box;transform-origin:center bottom}
.cad-paquet.ouvre .cad-couvercle{animation:cad-couv 1.3s cubic-bezier(.2,.8,.4,1) forwards}
.cad-paquet.ouvre .cad-corps{animation:cad-corps .5s ease-out}
@keyframes cad-couv{0%{transform:translateY(0)}100%{transform:translate(60px,-520px) rotate(220deg);opacity:0}}
@keyframes cad-corps{30%{transform:scale(1.12,.9)}}
.cad-paquet.part{opacity:0;transform:translateY(60px) scale(.7)}
.cad-nouvelle{min-height:28px;margin:4px 0 0;font:700 19px/1.3 Fraunces,Georgia,serif;color:#f2c14e}
.cad-nouvelle.pop{animation:cad-pop .5s cubic-bezier(.3,1.6,.6,1)}
@keyframes cad-pop{0%{transform:scale(.4);opacity:0}100%{transform:scale(1);opacity:1}}
.cad-bas{display:grid;gap:10px;justify-items:center;width:min(92vw,420px)}
.cad-aide{margin:0;font-size:17px;color:#fff}
.cad-noms{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%}
.cad-nom{min-height:48px;border-radius:14px;border:2px solid var(--c);background:rgba(255,255,255,.06);color:#fff;font-weight:600;font-size:16px}
.cad-nom.moi{background:var(--c);color:#13203f}
.cad-nom.fait{opacity:.75}
.cad-petit{margin:0;font-size:13px;color:#9fb0e0}
.cad-direct{background:none;border:0;color:#cfdaff;font:600 16px "Work Sans",sans-serif;text-decoration:underline;min-height:44px;padding:0 12px}
.cad-flash{position:absolute;inset:0;z-index:4;background:#fff;opacity:0;pointer-events:none}
.cad.boum .cad-flash{animation:cad-flash .9s ease-out}
@keyframes cad-flash{0%{opacity:.95}100%{opacity:0}}
.cad-rayons{position:absolute;left:50%;top:42%;width:170vmax;height:170vmax;margin:-85vmax 0 0 -85vmax;z-index:1;opacity:0;pointer-events:none;
  background:repeating-conic-gradient(from 0deg,rgba(242,193,78,.16) 0 9deg,transparent 9deg 22deg);border-radius:50%;
  -webkit-mask:radial-gradient(circle,#000 0,transparent 62%);mask:radial-gradient(circle,#000 0,transparent 62%)}
.cad.boum .cad-rayons{opacity:1;transition:opacity 1s;animation:cad-tourne 18s linear infinite}
@keyframes cad-tourne{to{transform:rotate(360deg)}}
.cad.boum{background:radial-gradient(ellipse at 50% 35%,#5a2a8a 0%,#1a1250 50%,#060820 100%);transition:background 1.5s}
.cad-bat{position:fixed;z-index:5;pointer-events:none;animation:cad-bat 2.2s cubic-bezier(.2,.7,.4,1) forwards;filter:brightness(.25)}
@keyframes cad-bat{0%{transform:translate(-50%,-50%) scale(.2);opacity:0}25%{opacity:1}100%{transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) scale(1.2);opacity:0}}
.cad-voyage{position:absolute;left:50%;top:50%;width:min(92vw,520px);transform:translate(-50%,-50%);animation:cad-entre .6s ease-out;transition:transform .8s cubic-bezier(.5,0,.3,1),opacity .8s}
.cad-voyage.monte{transform:translate(-50%,-50%) translateY(-34vh) scale(.62);opacity:.85}
@keyframes cad-entre{from{opacity:0;transform:translate(-50%,-50%) scale(.8)}}
.cad-carte{width:100%;overflow:visible;display:block}
.cad-carte text{fill:#fff;font:600 15px "Work Sans",sans-serif}
.cad-trace{stroke-dashoffset:0}
.cad-arrivee.la text{fill:#f2c14e;font:800 22px Fraunces,Georgia,serif}
.cad-pouls{transform-box:fill-box;transform-origin:center;animation:cad-pouls 1.2s ease-out infinite}
@keyframes cad-pouls{from{transform:scale(1);opacity:1}to{transform:scale(3);opacity:0}}
.cad-avion{position:absolute;left:0;top:0;font-size:38px;line-height:1;pointer-events:none;filter:drop-shadow(0 4px 8px rgba(0,0,0,.5))}
.cad-titre{position:absolute;left:0;right:0;top:44%;padding:0 16px;display:grid;justify-items:center;gap:6px}
.cad-on{margin:0;font:700 clamp(24px,7vw,36px)/1 Fraunces,Georgia,serif;animation:cad-pop .6s cubic-bezier(.3,1.6,.6,1) both}
.cad-ville{margin:0;font:400 clamp(58px,19vw,120px)/1 "Pirata One",Fraunces,Georgia,serif;letter-spacing:.02em;color:#f2c14e;text-shadow:0 0 24px rgba(242,193,78,.75),0 4px 0 #8e0b20;white-space:nowrap}
.cad-ville span{display:inline-block;animation:cad-lettre .55s cubic-bezier(.3,1.8,.5,1) both;animation-delay:calc(.35s + var(--i) * .09s)}
@keyframes cad-lettre{0%{transform:translateY(-60px) scale(.3) rotate(-25deg);opacity:0}100%{transform:none;opacity:1}}
.cad-dates{margin:6px 0 0;font:800 clamp(22px,6.5vw,32px)/1.1 Fraunces,Georgia,serif;animation:cad-pop .6s 1.4s both}
.cad-pays{margin:0;font-size:17px;text-wrap:balance;color:#e8dcff;animation:cad-pop .6s 2.1s both}
.cad-go{margin-top:18px;min-height:56px;padding:0 26px;border-radius:999px;border:0;background:#f2c14e;color:#13203f;font:800 18px/1 "Work Sans",sans-serif;box-shadow:0 8px 30px rgba(242,193,78,.45);animation:cad-pop .6s both,cad-respire 2s 1s ease-in-out infinite}
@keyframes cad-respire{50%{transform:scale(1.05)}}
/* Écrans courts (petit iPhone, barres du navigateur) : tout doit tenir, surtout les 4 prénoms. */
@media (max-height:740px){.cad-scene{gap:6px;padding-top:calc(12px + env(safe-area-inset-top));padding-bottom:calc(12px + env(safe-area-inset-bottom))}.cad-sur{font-size:12px}.cad h1{font-size:clamp(20px,6.4vw,30px);margin:4px 0}.cad-regle{font-size:14px}.cad-nouvelle{font-size:17px;min-height:24px;margin:0}.cad-aide{font-size:15px}.cad-bas{gap:6px}.cad-nom{min-height:44px}
.cad-paquet{width:min(68vw,290px,max(110px,(100vh - 340px)*.93));width:min(68vw,290px,max(110px,(100dvh - 340px)*.93))}}
/* Téléphone couché : on peut faire défiler. */
@media (max-height:480px){.cad-scene{overflow-y:auto;justify-content:flex-start;justify-content:safe center}}
@media (prefers-reduced-motion: reduce){.cad-rayons{animation:none!important}.cad-paquet svg{animation:none!important}}
`;
