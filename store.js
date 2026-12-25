// Stockage du carnet : Firebase Firestore (partagé entre les téléphones, marche hors ligne)
// ou, si config.js n'a pas de projet Firebase, le téléphone seul (localStorage, pour les essais).

// « annonces » (messages programmés avant le voyage) n'est pas chargée : ce sont des surprises, envoyées par alertes/envoyer.mjs.
export const COLLS = ["reglages", "jours", "etapes", "infos", "valise", "depenses", "jeu", "chasse", "alertes"];
export const ESSENTIELLES = ["reglages", "jours", "etapes", "infos", "valise", "depenses"]; // le carnet s'affiche sans attendre les jeux
// « alertes » est le journal des envois : l'appli y relit les messages déjà reçus. « abonnes » (téléphones à notifier) est écrite, jamais affichée.

export async function openStore(config, code) {
  return config && config.projectId ? openCloud(config, code) : openLocal(code);
}

async function openCloud(config, code) {
  const { initializeApp } = await import("./vendor/firebase-app.js");
  const fs = await import("./vendor/firebase-firestore.js");
  const app = initializeApp(config);
  let db;
  try {
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch (e) {
    console.warn("Cache hors ligne indisponible, mode simple", e);
    db = fs.getFirestore(app);
  }
  const col = (c) => fs.collection(db, "familles", code, c);
  const ref = (c, id) => fs.doc(db, "familles", code, c, id);
  const report = (e) => store.onError && store.onError(e);
  const store = {
    mode: "cloud",
    onError: null,
    sub(c, cb, onErr) {
      return fs.onSnapshot(col(c), { includeMetadataChanges: false },
        (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })), snap.metadata),
        (e) => { report(e); if (onErr) onErr(e); });
    },
    // Les écritures partent tout de suite dans le cache du téléphone ; le serveur suit quand il y a du réseau.
    put(c, id, data) { fs.setDoc(ref(c, id), data).catch(report); },
    patch(c, id, data) { fs.setDoc(ref(c, id), data, { merge: true }).catch(report); },
    del(c, id) { fs.deleteDoc(ref(c, id)).catch(report); },
    // Lire puis écrire d'un seul bloc sur le serveur (jeux à plusieurs téléphones) : fn(données actuelles ou null)
    // renvoie le patch à écrire, ou null pour ne rien faire. Demande du réseau ; renvoie le patch écrit (ou null).
    update(c, id, fn) {
      return fs.runTransaction(db, async (t) => {
        const s = await t.get(ref(c, id));
        const patch = fn(s.exists() ? s.data() : null);
        if (patch) t.set(ref(c, id), patch, { merge: true });
        return patch;
      });
    },
    async isEmptyOnServer() {
      const d = await fs.getDocFromServer(ref("reglages", "general"));
      return !d.exists();
    },
    async seed(data) {
      const b = fs.writeBatch(db);
      for (const c of Object.keys(data)) for (const { id, ...rest } of data[c]) b.set(ref(c, id), rest);
      await b.commit();
    },
  };
  return store;
}

function openLocal(code) {
  const KEY = "bucarest-local-" + code;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  let db = load();
  const subs = {};
  const emit = (c) => (subs[c] || []).forEach((cb) => cb(Object.entries(db[c] || {}).map(([id, v]) => ({ id, ...v })), {}));
  const save = (c) => { localStorage.setItem(KEY, JSON.stringify(db)); emit(c); };
  window.addEventListener("storage", (e) => { if (e.key === KEY) { db = load(); COLLS.forEach(emit); } });
  return {
    mode: "local",
    onError: null,
    sub(c, cb) { (subs[c] = subs[c] || []).push(cb); setTimeout(() => emit(c)); return () => { subs[c] = subs[c].filter((x) => x !== cb); }; },
    put(c, id, data) { (db[c] = db[c] || {})[id] = { ...data }; save(c); },
    patch(c, id, data) { (db[c] = db[c] || {})[id] = { ...(db[c][id] || {}), ...data }; save(c); },
    del(c, id) { if (db[c]) delete db[c][id]; save(c); },
    async update(c, id, fn) { const cur = db[c] && db[c][id]; const patch = fn(cur ? { ...cur } : null); if (patch) { (db[c] = db[c] || {})[id] = { ...(cur || {}), ...patch }; save(c); } return patch; },
    async isEmptyOnServer() { return !(db.reglages && db.reglages.general); },
    async seed(data) { for (const c of Object.keys(data)) for (const { id, ...rest } of data[c]) (db[c] = db[c] || {})[id] = rest; localStorage.setItem(KEY, JSON.stringify(db)); COLLS.forEach(emit); },
  };
}
