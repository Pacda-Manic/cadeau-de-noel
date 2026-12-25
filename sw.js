// Service worker : garde l'appli dans le téléphone pour qu'elle s'ouvre sans réseau.
// Changer VERSION à chaque mise en ligne pour que les téléphones prennent la nouvelle version.
const VERSION = "v30"; // mettre la même dans APP_VERSION (app.js)
const CACHE = "bucarest-" + VERSION;
const FONTS = "bucarest-polices";
const FILES = [
  "./", "./index.html", "./style.css", "./app.js", "./store.js", "./config.js", "./alertes-commun.js", "./jeux.js", "./quiz.js", "./cadeau.js",
  "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "./icons/badge.png",
  "./vendor/firebase-app.js", "./vendor/firebase-firestore.js",
];

// Notifications envoyées par alertes/envoyer.mjs (GitHub) : { title, body, tag }.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  // En mode vampire (choisi sur ce téléphone), le titre prend l'accent du Comte ; le texte reste clair.
  e.waitUntil(caches.open("pref-bucarest").then((c) => c.match("./theme")).then((r) => (r ? r.text() : "")).catch(() => "").then((theme) => {
    let title = d.title || "Bucarest en famille";
    if (theme === "vampire") title = title.replace(/^🛫 Vol (aller|retour) à/u, "🦇 Le Comte s'envole ($1) à").replace(/^✈️|^⚠️/u, "🦇");
    return self.registration.showNotification(title, {
      body: d.body || "", tag: d.tag || "bucarest", renotify: true,
      icon: "icons/icon-192.png", badge: "icons/badge.png", data: { url: "./" },
    });
  }));
});

// Toucher la notification ouvre (ou remet devant) le carnet.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if ("focus" in c) { c.postMessage("notif"); return c.focus(); }
    return self.clients.openWindow("./");
  }));
});

self.addEventListener("install", (e) => {
  // Juste après une mise en ligne, GitHub peut encore donner d'anciens fichiers : « ?v= » les contourne, et si app.js n'est
  // pas de cette version, l'installation échoue (le téléphone garde l'ancienne et réessaie plus tard) au lieu de mélanger les deux.
  e.waitUntil((async () => {
    const recus = await Promise.all(FILES.map(async (f) => {
      const res = await fetch(`${f}?v=${VERSION}`, { cache: "reload" });
      if (!res.ok) throw new Error(`${f} : ${res.status}`);
      if (f === "./app.js" && !(await res.clone().text()).includes(`APP_VERSION = "${VERSION}"`)) throw new Error("app.js d'une autre version");
      return [f, res];
    }));
    const c = await caches.open(CACHE);
    await Promise.all(recus.map(([f, res]) => c.put(f, res)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("bucarest-") && k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Polices Google : gardées après le premier chargement.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONTS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === "opaque") c.put(req, res.clone());
      return res;
    }).catch(() => caches.match(req)));
    return;
  }

  if (url.origin !== location.origin) return; // Firebase et Google Maps : jamais touchés.

  // Pages : le réseau d'abord (pour avoir la dernière version), le cache si pas de réseau ou s'il met plus de 4 s à répondre.
  if (req.mode === "navigate") {
    const garde = () => caches.match("./index.html", { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok && res.type === "basic") { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put("./index.html", copy))); } return res; });
    e.waitUntil(net.catch(() => {}));
    const lent = new Promise((ok) => setTimeout(ok, 4000)).then(garde).then((hit) => hit || net);
    e.respondWith(Promise.race([net, lent]).catch(garde));
    return;
  }

  // Fichiers de l'appli : ceux de cette version (tous pris ensemble à l'installation, pour ne pas mélanger deux versions).
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok) c.put(req, res.clone());
    return res;
  }));
});
