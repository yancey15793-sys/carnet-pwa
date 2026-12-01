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
  const pref = Object.assign({ voice: '', rate: 1 }, load());

  let Q = null, playing = false, gen = 0, utt = null, tmr = 0;
  const subs = new Set();
  const emit = () => subs.forEach(f => { try { f(); } catch (e) {} });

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
  function speakCur() {
    if (!Q) return;
    while (Q.i < Q.segs.length && !chunksOf(Q.i).length) Q.i++;
    if (Q.i >= Q.segs.length) { if (Q.hold) { Q.i = Q.segs.length; Q.j = 0; if (!Q.wait) { Q.wait = true; emit(); } return; } finish(); return; }
    Q.wait = false;
    const seg = Q.segs[Q.i], c = chunksOf(Q.i), txt = c[Math.min(Q.j, c.length - 1)];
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
  function hush() { gen++; clearTimeout(tmr); if (OK && (SS.speaking || SS.pending)) SS.cancel(); }
  function finish() { hush(); playing = false; Q = null; emit(); }

  function play(q) {
    if (!OK || !q || !q.segs || !q.segs.length) return false;
    hush();
    const segs = q.segs.map(s => ({ t: String(s.t || ''), key: s.key, lang: s.lang || null }));
    Q = { id: q.id, kind: q.kind || '', title: q.title || '', lang: q.lang || guess(segs.map(s => s.t).join(' ')) || 'fr', segs, i: Math.max(0, Math.min(q.from || 0, segs.length - 1)), j: 0, hold: !!q.hold, wait: false };
    playing = true; speakCur(); emit(); return true;
  }
  function pause() { if (!Q || !playing) return; hush(); playing = false; emit(); }
  function resume() { if (!Q || playing) return; playing = true; speakCur(); emit(); }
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
  function setRate(r) { pref.rate = Math.max(0.5, Math.min(2, +r || 1)); save(); if (Q && playing) { hush(); speakCur(); } emit(); }
  function setVoice(uri) { pref.voice = uri || ''; save(); if (Q && playing) { hush(); speakCur(); } emit(); }
  function state() {
    if (!Q) return { on: false, playing: false };
    const s = Q.segs[Q.i] || {};
    return { on: true, playing, id: Q.id, kind: Q.kind, title: Q.title, i: Math.min(Q.i, Q.segs.length - 1), n: Q.segs.length, key: s.key, waiting: !!Q.wait || (Q.hold && Q.i >= Q.segs.length) };
  }

  if (OK) {
    if (SS.addEventListener) SS.addEventListener('voiceschanged', emit); else SS.onvoiceschanged = emit;
    // Sur iPhone, la synthèse s'arrête quand l'app passe en arrière-plan : on se met en pause pour pouvoir reprendre.
    document.addEventListener('visibilitychange', () => { if (document.hidden && playing && navigator.maxTouchPoints > 0) pause(); });
    window.addEventListener('pagehide', () => { if (playing) pause(); });
  }

  window.CarnetVoix = {
    ok: () => OK, play, extend, pause, resume, toggle, next, prev, go, stop, state, setRate, setVoice,
    rate: () => pref.rate || 1, voice: () => pref.voice || '', voices: voiceList, guess, chunks,
    sub(f) { subs.add(f); return () => subs.delete(f); }
  };
})();
