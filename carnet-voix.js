/* Carnet — lecture à voix haute avec les voix de l'appareil (Web Speech API, gratuite, hors ligne).

   CarnetVoix.play({ id, kind, title, segs: [{ t, key }], from }) lit une liste de segments (paragraphes,
   points du résumé, sujets du brief). Chaque segment est découpé en morceaux courts (phrases) : Chrome coupe
   les énoncés trop longs, et iOS reprend mal après pause(). La pause annule donc la synthèse et la reprise
   relit le morceau en cours.

   Limites connues sur iPhone (app installée) : la lecture doit démarrer d'un geste de l'utilisateur, et elle
   s'arrête quand l'écran se verrouille ou que l'app passe en arrière-plan. Elle se met alors en pause.

   Préférences (voix, vitesse) : clé localStorage `carnet-tts-v1`, propre à chaque appareil. */
(() => {
  // Le moteur de la page exécute les scripts du <helmet> deux fois : garder la première instance,
  // sinon les abonnés de l'interface resteraient attachés à un lecteur que plus personne ne pilote.
  if (window.CarnetVoix) return;
  const SS = window.speechSynthesis, U = window.SpeechSynthesisUtterance, KEY = 'carnet-tts-v1';
  const OK = !!(SS && U);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch (e) {} };
  const pref = Object.assign({ voice: '', rate: 1, engine: 'ios' }, load());
  /* Moteur : 'ios' = voix de l'appareil (speechSynthesis) ; 'kokoro' = audio calculé par CarnetKokoro et lu par un
     <audio> (il passe en mode silencieux et continue écran verrouillé). Kokoro n'est utilisé qu'une fois son
     modèle téléchargé ; sinon on retombe sur la voix de l'appareil. */
  const KK = () => window.CarnetKokoro;
  const useK = () => pref.engine === 'kokoro' && !!KK() && KK().usable();
  let A = null, SILENT = null;
  function aud() {
    if (!A) { A = new Audio(); A.preload = 'auto'; A.setAttribute('playsinline', ''); }
    return A;
  }
  // iOS n'autorise play() que dans le geste de l'utilisateur : un silence joué tout de suite « déverrouille »
  // l'élément, qui pourra ensuite lire l'audio préparé plus tard.
  function unlockA() {
    const a = aud();
    if (!SILENT) { const n = 1200, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      SILENT = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); }
    try { a.onended = null; a._key = null; a.src = SILENT; a.play().catch(() => {}); } catch (e) {}
  }

  let Q = null, playing = false, gen = 0, utt = null, tmr = 0;
  const subs = new Set();
  const MS = navigator.mediaSession;
  const emit = () => {
    if (MS) { try { MS.playbackState = Q ? (playing ? 'playing' : 'paused') : 'none'; } catch (e) {} }
    subs.forEach(f => { try { f(); } catch (e) {} });
  };

  /* ---------- Langue : mots outils les plus fréquents ---------- */
  const SW = {
    fr: 'le la les des une est et que qui dans pour pas sur avec par au aux du ce cette sont il elle ils nous vous mais ou plus été leur',
    en: 'the and of to in is that for it was on are with as be at this by from have has not but they which an were their will',
    es: 'el la los las de que y en un una es por con para del se no al lo como más pero sus fue ha han este esta',
    de: 'der die das und ist nicht ein eine zu den von mit sich des auf für im dem auch als es an wird sind wurde aus',
    it: 'il la di che è e un una per non con del della sono si gli le da nel alla anche come più ma ha questo',
    pt: 'o a os as de que e do da em um uma para com não por se na no mais dos das como mas foi ao ele ela são'
  };
  const SWS = Object.fromEntries(Object.entries(SW).map(([l, s]) => [l, new Set(s.split(' '))]));
  function guess(txt) {
    const w = String(txt || '').toLowerCase().match(/[a-zà-ÿßœæ]+/g) || [];
    let best = null, top = 0;
    for (const l in SWS) { let n = 0; for (const x of w) if (SWS[l].has(x)) n++; if (n > top) { top = n; best = l; } }
    return top >= 3 ? best : null;
  }

  /* ---------- Découpage en morceaux courts ---------- */
  const MAX = 220;
  function chunks(txt) {
    const s = String(txt || '').replace(/\s+/g, ' ').trim(); if (!s) return [];
    const sent = s.match(/[^.!?…]+(?:[.!?…]+["»”’)\]]*|$)\s*/g) || [s];
    const out = []; let cur = '';
    const push = (x) => { x = x.trim(); if (x) out.push(x); };
    for (let p of sent) {
      while (p.length > MAX) { // phrase trop longue : coupe à la dernière virgule ou espace avant MAX
        const cut = Math.max(p.lastIndexOf(', ', MAX), p.lastIndexOf('; ', MAX), p.lastIndexOf(' ', MAX));
        const k = cut > 40 ? cut + 1 : MAX; push(cur); cur = ''; push(p.slice(0, k)); p = p.slice(k);
      }
      if ((cur + p).length > MAX) { push(cur); cur = p; } else cur += p;
    }
    push(cur);
    return out;
  }

  /* ---------- Voix ---------- */
  const all = () => (OK ? SS.getVoices() : []) || [];
  const NOVELTY = /eloquence|speech\.synthesis\.voice|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Grand-mère|Grand-père|Mamie|Papi/i;
  function score(v, l) {
    const id = (v.voiceURI || '') + ' ' + (v.name || '');
    let s = 0;
    if (/premium/i.test(id)) s += 4; else if (/enhanced|amélior/i.test(id)) s += 3;
    if (/neural|natural|online|google/i.test(id)) s += 2;
    if (NOVELTY.test(id)) s -= 6;
    const lg = String(v.lang || '').replace('_', '-');
    if (l === 'fr' && /^fr-FR/i.test(lg)) s += 1;
    if (l === 'en' && /^en-(US|GB)/i.test(lg)) s += 0.5;
    if (v.default) s += 0.2;
    return s;
  }
  const ofLang = (l) => all().filter(v => String(v.lang || '').toLowerCase().replace('_', '-').startsWith(l));
  function pick(l) {
    const vs = ofLang(l); if (!vs.length) return null;
    if (pref.voice) { const m = vs.find(v => v.voiceURI === pref.voice); if (m) return m; }
    return vs.slice().sort((a, b) => score(b, l) - score(a, l))[0];
  }
  const REG = { FR: 'France', CA: 'Canada', BE: 'Belgique', CH: 'Suisse', LU: 'Luxembourg' };
  function voiceList(l = 'fr') {
    return ofLang(l).sort((a, b) => score(b, l) - score(a, l) || a.name.localeCompare(b.name)).map(v => {
      const id = (v.voiceURI || '') + ' ' + v.name, r = String(v.lang || '').replace('_', '-').split('-')[1] || '';
      const q = /premium/i.test(id) ? 'premium' : /enhanced|amélior/i.test(id) ? 'améliorée' : '';
      const name = v.name.replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, ' ').replace(/\s+/g, ' ').trim() || v.name;
      return { uri: v.voiceURI, label: [name, REG[r.toUpperCase()] || r, q].filter(Boolean).join(' · '), q };
    });
  }

  /* ---------- Lecture ---------- */
  function chunksOf(i) { const s = Q.segs[i]; if (!s._c) s._c = chunks(s.t); return s._c; }
  const curKey = () => Q ? Q.id + '|' + Q.kind + '|' + Q.i + '|' + Q.j : '';
  function restTexts() { // morceaux restants, dans l'ordre, à partir de la position courante
    const out = []; if (!Q) return out;
    for (let i = Q.i; i < Q.segs.length; i++) { const c = chunksOf(i); for (let j = i === Q.i ? Q.j : 0; j < c.length; j++) out.push(c[j]); }
    return out;
  }
  /* Kokoro : lit le morceau courant avec la voix Kokoro s'il est déjà préparé. Sinon, le relais Piper le calcule en
     quelques secondes et le lit tout de suite, en préparant aussi le suivant ; Kokoro saute alors ces deux morceaux
     pour prendre de l'avance sur la suite. Sans relais disponible, on attend Kokoro (« préparation de la voix… »). */
  function kPlay(txt) {
    const g = ++gen, k = curKey(), a = aud(), K = KK(), rest = restTexts();
    const ready = K.has(txt), relay = !ready && !!(K.quickOk && K.quickOk());
    K.prepare(relay ? rest.slice(2) : rest, 0);
    const prep = !ready && !relay; if (prep !== !!Q.prep) { Q.prep = prep; emit(); }
    const viaK = () => { if (!Q.prep && g === gen) { Q.prep = true; emit(); } return K.when(txt).then((b) => ({ b, p: false })); };
    const src = relay ? K.quick(txt).then((b) => (b ? { b, p: true } : viaK())) : K.when(txt).then((b) => ({ b, p: false }));
    const baked = K.speed ? K.speed() : 1; // vitesse à laquelle le morceau est calculé
    src.then(({ b: blob, p }) => {
      if (g !== gen || !Q || curKey() !== k) return;
      if (!blob) { advance(); return; } // calcul impossible pour ce morceau : on passe au suivant
      if (Q.prep || !!Q.relay !== p) { Q.prep = false; Q.relay = p; emit(); }
      if (a._url) URL.revokeObjectURL(a._url);
      a._url = URL.createObjectURL(blob); a._key = k; a._rate = baked; a.src = a._url;
      a.defaultPlaybackRate = a.playbackRate = (pref.rate || 1) / baked; a.preservesPitch = true;
      a.onended = () => { if (g === gen) advance(); };
      if (playing) a.play().catch(() => { if (g === gen) { playing = false; emit(); } }); // refusé : ▶ relance
      const nx = rest[1]; if (nx && !K.has(nx) && K.quickOk && K.quickOk()) K.quick(nx); // le suivant, d'avance
    });
  }
  function speakCur() {
    if (!Q) return;
    while (Q.i < Q.segs.length && !chunksOf(Q.i).length) Q.i++;
    if (Q.i >= Q.segs.length) { if (Q.hold) { Q.i = Q.segs.length; Q.j = 0; if (!Q.wait) { Q.wait = true; emit(); } return; } finish(); return; }
    Q.wait = false;
    const seg = Q.segs[Q.i], c = chunksOf(Q.i), txt = c[Math.min(Q.j, c.length - 1)];
    if (Q.eng === 'k') { kPlay(txt); return; }
    const l = seg.lang || (seg._l === undefined ? (seg._l = seg.t.length > 120 ? guess(seg.t) : null) : seg._l) || Q.lang || 'fr';
    const g = ++gen, u = new U(txt), v = pick(l);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = l;
    u.rate = pref.rate || 1;
    u.onend = () => { if (g === gen) advance(); };
    u.onerror = (e) => { if (g !== gen) return; if (e && (e.error === 'interrupted' || e.error === 'canceled')) return; advance(); };
    utt = u; // garde une référence : Safari peut perdre l'énoncé (et son onend) au ramasse-miettes
    clearTimeout(tmr);
    if (SS.speaking || SS.pending) { SS.cancel(); tmr = setTimeout(() => { if (g === gen) SS.speak(u); }, 60); }
    else SS.speak(u); // synchrone : sur iOS, le premier speak() doit rester dans le geste de l'utilisateur
  }
  function advance() {
    if (!Q) return;
    const segBefore = Q.i;
    Q.j++; if (Q.j >= chunksOf(Q.i).length) { Q.i++; Q.j = 0; }
    if (Q.i >= Q.segs.length && !Q.hold) { finish(); return; }
    if (Q.i !== segBefore && Q.i < Q.segs.length) emit();
    speakCur();
  }
  function hush() { gen++; clearTimeout(tmr); if (OK && (SS.speaking || SS.pending)) SS.cancel(); if (A) { A.onended = null; try { A.pause(); } catch (e) {} } }
  function finish() { hush(); playing = false; Q = null; emit(); }

  function play(q) {
    const k = useK();
    if ((!OK && !k) || !q || !q.segs || !q.segs.length) return false;
    hush();
    if (k) unlockA(); // dans le geste de l'utilisateur
    const segs = q.segs.map(s => ({ t: String(s.t || ''), key: s.key, lang: s.lang || null }));
    Q = { id: q.id, kind: q.kind || '', title: q.title || '', lang: q.lang || guess(segs.map(s => s.t).join(' ')) || 'fr', segs, i: Math.max(0, Math.min(q.from || 0, segs.length - 1)), j: 0, hold: !!q.hold, wait: false, eng: k ? 'k' : 's', prep: false, relay: false };
    playing = true; msMeta(); speakCur(); emit(); return true;
  }
  function pause() {
    if (!Q || !playing) return;
    if (Q.eng === 'k') { if (A) A.pause(); playing = false; emit(); return; } // l'audio reprendra où il s'est arrêté
    hush(); playing = false; emit();
  }
  function resume() {
    if (!Q || playing) return;
    playing = true;
    if (Q.eng === 'k' && A && A._key === curKey() && A.src && !A.ended) { A.play().catch(() => { playing = false; emit(); }); emit(); return; }
    if (Q.eng === 'k') unlockA();
    speakCur(); emit();
  }
  function msMeta() {
    if (!MS || !Q || !window.MediaMetadata) return;
    try { MS.metadata = new MediaMetadata({ title: Q.title || 'Carnet', artist: 'Carnet', album: ({ art: 'Article', sum: 'Résumé', bf: 'Brief du jour' })[Q.kind] || 'Lecture', artwork: [{ src: new URL('./icons/icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }] }); } catch (e) {}
  }
  function toggle() { if (playing) pause(); else resume(); }
  function go(i) {
    if (!Q) return; if (i < 0) i = 0;
    if (i >= Q.segs.length && !Q.hold) { finish(); return; }
    Q.i = Math.min(i, Q.segs.length); Q.j = 0; if (playing) { hush(); speakCur(); } emit();
  }
  /* Ajoute des segments à la lecture en cours (texte arrivé après le premier appui). done : plus rien n'arrivera. */
  function extend(id, kind, more, done) {
    if (!Q || Q.id !== id || Q.kind !== kind) return false;
    (more || []).forEach(s => Q.segs.push({ t: String(s.t || ''), key: s.key, lang: s.lang || null }));
    if (done) Q.hold = false;
    if (Q.wait) { Q.wait = false; if (playing) speakCur(); }
    emit(); return true;
  }
  const next = () => Q && go(Q.i + 1);
  const prev = () => Q && go(Q.j > 1 ? Q.i : Q.i - 1); // en cours de paragraphe : le reprend au début
  function stop() { if (!Q) return; finish(); }
  function setRate(r) {
    pref.rate = Math.max(0.5, Math.min(2, +r || 1)); save();
    if (Q && Q.eng === 'k') { if (A) A.defaultPlaybackRate = A.playbackRate = pref.rate / (A._rate || 1); } // les morceaux suivants seront calculés à la nouvelle vitesse
    else if (Q && playing) { hush(); speakCur(); }
    emit();
  }
  function setEngine(e) { pref.engine = e === 'kokoro' ? 'kokoro' : 'ios'; save(); emit(); }
  function setVoice(uri) { pref.voice = uri || ''; save(); if (Q && playing) { hush(); speakCur(); } emit(); }
  function state() {
    if (!Q) return { on: false, playing: false };
    const s = Q.segs[Q.i] || {};
    return { on: true, playing, id: Q.id, kind: Q.kind, title: Q.title, i: Math.min(Q.i, Q.segs.length - 1), n: Q.segs.length, key: s.key, waiting: !!Q.wait || (Q.hold && Q.i >= Q.segs.length), preparing: !!Q.prep, relay: !!Q.relay, engine: Q.eng === 'k' ? 'kokoro' : 'ios' };
  }

  if (OK) { if (SS.addEventListener) SS.addEventListener('voiceschanged', emit); else SS.onvoiceschanged = emit; }
  // Voix de l'appareil : sur iPhone elle s'arrête quand l'app passe en arrière-plan, on se met donc en pause.
  // Kokoro lit un vrai fichier audio : il continue écran verrouillé.
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing && Q && Q.eng !== 'k' && navigator.maxTouchPoints > 0) pause(); });
  window.addEventListener('pagehide', () => { if (playing && Q && Q.eng !== 'k') pause(); });
  if (MS) { // commandes de l'écran verrouillé et du centre de contrôle
    const h = (a, f) => { try { MS.setActionHandler(a, f); } catch (e) {} };
    h('play', () => resume()); h('pause', () => pause()); h('stop', () => stop());
    h('previoustrack', () => prev()); h('nexttrack', () => next());
  }

  window.CarnetVoix = {
    ok: () => OK || !!KK(), play, extend, pause, resume, toggle, next, prev, go, stop, state, setRate, setVoice, setEngine,
    engine: () => (useK() ? 'kokoro' : 'ios'), engineChoice: () => pref.engine,
    rate: () => pref.rate || 1, voice: () => pref.voice || '', voices: voiceList, guess, chunks,
    sub(f) { subs.add(f); return () => subs.delete(f); }
  };
})();
