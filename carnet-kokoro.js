/* Carnet — gestionnaire de la voix Kokoro : modèle, file de calcul, audio gardé sur l'appareil.

   Le calcul (carnet-kokoro-worker.js) va à environ 0,5× la vitesse de lecture sur iPhone : on prépare donc
   l'audio à l'avance, morceau par morceau (mêmes morceaux que CarnetVoix.chunks), et on le garde dans
   IndexedDB (base `carnet-voix`, ≈ 300 Mo au plus, les plus anciens effacés d'abord).

   CarnetKokoro.prepare(textes, prio) met des morceaux en file. Priorités : 0 = en cours d'écoute,
   1 = article ou résumé ouvert, 2 = brief du jour, 3 = « À lire plus tard ». À priorité égale, la demande la
   plus récente passe d'abord, et les morceaux d'une même demande restent dans l'ordre.

   Préférence : localStorage `carnet-kokoro-v1` = { dl: true } une fois le modèle téléchargé (il reste ensuite
   dans le cache `transformers-cache` du navigateur). */
(() => {
  // Le moteur de la page exécute deux fois les scripts du <helmet> : garder la première instance.
  if (window.CarnetKokoro) return;
  const OK = !!(window.Worker && window.indexedDB && window.Blob);
  const PK = 'carnet-kokoro-v1', DBN = 'carnet-voix', CAP = 300 * 1048576, VTAG = 'k1|ff_siwis|';
  const load = () => { try { return JSON.parse(localStorage.getItem(PK) || 'null') || {}; } catch (e) { return {}; } };
  const pref = Object.assign({ dl: false }, load());
  const save = () => { try { localStorage.setItem(PK, JSON.stringify(pref)); } catch (e) {} };

  let worker = null, status = 'absent', pct = 0, err = '', ver = 0;
  let running = null, seq = 0;
  const jobs = new Map();          // clé → { key, text, prio, at, ord }
  const waiters = new Map();       // clé → [fonctions]
  const failed = new Set();
  const meta = new Map();          // clé → { size, dur, at }
  let used = 0;
  const subs = new Set();
  const emit = () => { ver++; subs.forEach(f => { try { f(); } catch (e) {} }); };

  /* ---------- Clés ---------- */
  function hash(s) { // FNV-1a sur 2 × 32 bits, assez pour distinguer des morceaux de texte
    let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  const keyOf = (t) => VTAG + hash(String(t)) + ':' + String(t).length;

  /* ---------- IndexedDB ---------- */
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('clips')) d.createObjectStore('clips'); if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const ready0 = OK ? (async () => {
    try {
      const d = await db(), tx = d.transaction('meta', 'readonly'), st = tx.objectStore('meta');
      const [ks, vs] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
      ks.forEach((k, i) => { meta.set(k, vs[i]); used += vs[i].size || 0; });
      emit();
    } catch (e) {}
  })() : Promise.resolve();

  async function put(key, blob, dur) {
    const m = { size: blob.size, dur, at: Date.now() };
    try {
      const d = await db(), tx = d.transaction(['clips', 'meta'], 'readwrite');
      tx.objectStore('clips').put(blob, key); tx.objectStore('meta').put(m, key);
      await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
      if (meta.has(key)) used -= meta.get(key).size || 0;
      meta.set(key, m); used += m.size;
      if (used > CAP) await trim();
    } catch (e) { mem.set(key, blob); meta.set(key, m); } // stockage plein ou refusé : garde en mémoire pour la session
  }
  const mem = new Map();
  async function trim() {
    const old = [...meta.entries()].sort((x, y) => x[1].at - y[1].at);
    const d = await db(), tx = d.transaction(['clips', 'meta'], 'readwrite');
    for (const [k, m] of old) {
      if (used <= CAP * 0.85) break;
      if (jobs.has(k)) continue;
      tx.objectStore('clips').delete(k); tx.objectStore('meta').delete(k); meta.delete(k); used -= m.size || 0;
    }
  }
  async function get(text) {
    const key = keyOf(text);
    if (mem.has(key)) return mem.get(key);
    if (!meta.has(key)) return null;
    try {
      const d = await db(), blob = await req(d.transaction('clips', 'readonly').objectStore('clips').get(key));
      if (!blob) { meta.delete(key); return null; }
      const m = meta.get(key); if (m && Date.now() - m.at > 6e4) { m.at = Date.now(); try { (await db()).transaction('meta', 'readwrite').objectStore('meta').put(m, key); } catch (e) {} }
      return blob;
    } catch (e) { return null; }
  }

  /* ---------- Worker ---------- */
  function start() {
    if (!OK || worker) return;
    status = 'loading'; pct = 0; err = ''; emit();
    try { worker = new Worker(new URL('./carnet-kokoro-worker.js', document.baseURI), { type: 'module' }); }
    catch (e) { status = 'error'; err = 'Calcul impossible sur cet appareil'; worker = null; emit(); return; }
    worker.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'progress') { const p = m.total ? m.loaded / m.total : 0; if (Math.round(p * 100) !== Math.round(pct * 100)) { pct = p; emit(); } }
      else if (m.type === 'ready') { status = 'ready'; pct = 1; if (!pref.dl) { pref.dl = true; save(); } emit(); pump(); }
      else if (m.type === 'done') done(m.key, m.blob, m.dur);
      else if (m.type === 'error') {
        if (m.key) { failed.add(m.key); jobs.delete(m.key); running = null; wake(m.key, null); emit(); pump(); }
        else { status = 'error'; err = m.message || 'erreur'; worker.terminate(); worker = null; running = null; emit(); }
      }
    };
    worker.onerror = (e) => { status = 'error'; err = (e && e.message) || 'Le calcul s’est arrêté'; try { worker.terminate(); } catch (x) {} worker = null; running = null; emit(); };
    worker.postMessage({ type: 'init' });
  }
  async function done(key, blob, dur) {
    const j = jobs.get(key); jobs.delete(key); running = null;
    await put(key, blob, dur);
    wake(key, blob); emit(); pump();
    void j;
  }
  function wake(key, blob) { const ws = waiters.get(key); if (!ws) return; waiters.delete(key); ws.forEach(f => { try { f(blob); } catch (e) {} }); }
  function pick() {
    let best = null;
    for (const j of jobs.values()) {
      if (!best || j.prio < best.prio || (j.prio === best.prio && (j.at > best.at || (j.at === best.at && j.ord < best.ord)))) best = j;
    }
    return best;
  }
  function pump() {
    if (running || !jobs.size) return;
    if (status !== 'ready') { if (status === 'absent' && pref.dl) start(); return; }
    const j = pick(); if (!j) return;
    running = j.key; worker.postMessage({ type: 'synth', key: j.key, text: j.text });
  }

  /* ---------- API ---------- */
  function prepare(texts, prio = 3) {
    if (!OK) return;
    const at = ++seq; let i = 0, added = false;
    for (const t0 of texts || []) {
      const t = String(t0 || '').trim(); if (!t) continue;
      const key = keyOf(t);
      if (meta.has(key) || mem.has(key) || failed.has(key)) continue;
      const j = jobs.get(key);
      if (j) { if (prio <= j.prio) { j.prio = prio; j.at = at; j.ord = i; } }
      else { jobs.set(key, { key, text: t, prio, at, ord: i }); added = true; }
      i++;
    }
    if (added) emit();
    pump();
  }
  /* Attend un morceau (le met en tête de file) ; renvoie le WAV, ou null si le calcul a échoué. */
  function when(text) {
    const key = keyOf(text);
    return ready0.then(() => get(text)).then((b) => {
      if (b) return b;
      if (failed.has(key)) return null;
      return new Promise((res) => { const ws = waiters.get(key) || []; ws.push(res); waiters.set(key, ws); prepare([text], 0); });
    });
  }
  const has = (text) => { const k = keyOf(String(text || '').trim()); return meta.has(k) || mem.has(k); };
  function frac(texts) { let n = 0, r = 0; for (const t of texts || []) { if (!String(t || '').trim()) continue; n++; if (has(t)) r++; } return n ? r / n : 0; }
  async function clearAudio() {
    jobs.clear(); failed.clear(); mem.clear();
    try { const d = await db(), tx = d.transaction(['clips', 'meta'], 'readwrite'); tx.objectStore('clips').clear(); tx.objectStore('meta').clear(); } catch (e) {}
    meta.clear(); used = 0; emit();
  }
  async function removeModel() {
    if (worker) { worker.terminate(); worker = null; }
    running = null; jobs.clear(); status = 'absent'; pct = 0; pref.dl = false; save();
    try { await caches.delete('transformers-cache'); } catch (e) {}
    emit();
  }

  // Modèle déjà téléchargé : on le recharge en mémoire peu après l'ouverture, pour préparer le brief.
  if (OK && pref.dl) setTimeout(() => { if (!worker) start(); }, 6000);

  window.CarnetKokoro = {
    ok: () => OK, status: () => status, progress: () => pct, error: () => err, downloaded: () => !!pref.dl,
    usable: () => OK && (pref.dl || status === 'ready'), version: () => ver,
    download: start, prepare, when, has, frac, keyOf,
    pending: () => jobs.size, busy: () => !!running, used: () => used, clips: () => meta.size,
    clearAudio, removeModel,
    sub(f) { subs.add(f); return () => subs.delete(f); }
  };
})();
