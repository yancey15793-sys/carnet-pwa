/* CarnetTraduction — traduit dans la langue par défaut (LS carnet-tr-lang, sinon langue du navigateur, sinon français) les titres, chapôs et textes des flux en langue étrangère.
   S'accroche à CarnetEngine (loadFeed, cached, readArticle). Cache LS carnet-tr-v2 (clé = langue cible + texte), réglage LS carnet-tr-on.
   Détection : tout ce qui n'est pas SÛREMENT dans la langue cible part à la traduction (Google dit ensuite la vraie langue ; « déjà dans la bonne langue » est mis en cache).
   Moteur : Google (gtx, lots joints par \n ; mis de côté 10 min après 2 échecs réseau) → IA par lot aussitôt (window.claude / Groq) → MyMemory.
   loadFeed attend jusqu'à 2,5 s que les titres soient traduits : chaque écran qui charge un flux reçoit des titres déjà dans la bonne langue. Événements window « carnet-traduit », « carnet-traduit-article ». */
(function () {
  if (window.CarnetTraduction) return;
  const KC = 'carnet-tr-v2', KO = 'carnet-tr-on', KL = 'carnet-tr-lang', KA = 'carnet-tr-art-v2', MAX = 2400;
  const LSG = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const LSS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  try { localStorage.removeItem('carnet-tr-v1'); localStorage.removeItem('carnet-tr-art-v1'); } catch (e) {}
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

  const NAME = { fr: 'français', en: 'anglais', es: 'espagnol', it: 'italien', de: 'allemand', pt: 'portugais' };
  const NAV = (() => { try { const l = String((navigator.languages && navigator.languages[0]) || navigator.language || 'fr').slice(0, 2).toLowerCase(); return NAME[l] ? l : 'fr'; } catch (e) { return 'fr'; } })();
  const norm = (l) => { l = String(l || '').slice(0, 2).toLowerCase(); return NAME[l] ? l : NAV; };
  let TL = norm(LSG(KL, '') || NAV);
  let C = LSG(KC, { v: {}, o: [] }); if (!C.v || !C.o) C = { v: {}, o: [] };
  let ON = LSG(KO, true) !== false;
  const RV = new Map();

  /* Mots-outils par langue (sans doublons ambigus). */
  const W = {
    fr: 'le les des du un une et est pour dans sur avec par qui au aux ce cette ces son sa ses pas plus ne nous vous elle ils elles été être après avant mais où très comme leur leurs sont ont fait entre sans contre chez tout tous quand dont selon déjà encore aussi peut doit va face cinq deux trois quoi pourquoi comment faut veut',
    en: 'the of and to is for with at by from that this are was be as it its an has have will after over how why what who says said into about their his her you your we they not but than up out can just first new were been would could more most in on off vs amid against back gets set top best why make makes',
    es: 'el los las del y por con para una es al su sus más pero lo este esta sobre tras ya hay fue ha han muy sin también desde cuando según cómo qué',
    it: 'il gli della delle dei per che è non nel nella sono degli anche alla alle dopo come più questo questa',
    de: 'der die das und ist mit für auf dem von ein eine nicht zu im sich auch nach bei wird werden über wie gegen',
    pt: 'os do da dos das em com um não no na é uma pelo pela ao mais são foi também'
  };
  const SETS = {}; Object.keys(W).forEach(l => SETS[l] = new Set(W[l].split(' ')));
  const NONLAT = /[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
  /* guess : langue la plus probable + certitude. */
  function guess(txt) {
    const s = String(txt || '').toLowerCase(); if (s.replace(/[^a-zà-ÿœæßñ\u0370-\uD7AF]/g, '').length < 8) return null;
    if (NONLAT.test(s)) return { l: 'x', sure: true };
    const sc = { fr: 0, en: 0, es: 0, it: 0, de: 0, pt: 0 };
    s.replace(/[’']/g, "'").split(/[^a-zà-ÿœæßñ']+/).filter(Boolean).forEach(w => {
      if (/^(l|d|qu|n|s|j|c)'[a-zà-ÿ]/.test(w)) { sc.fr++; w = w.replace(/^[a-z]+'/, ''); }
      else if (/'s$|n't$|'re$|'ll$/.test(w)) { sc.en++; return; }
      Object.keys(SETS).forEach(l => { if (SETS[l].has(w)) sc[l]++; });
    });
    sc.fr += Math.min(2, (s.match(/[èêàçùûœë]/g) || []).length); sc.es += 2 * Math.min(1, (s.match(/[ñ¿¡]/g) || []).length);
    sc.pt += 2 * Math.min(1, (s.match(/[ãõ]/g) || []).length); sc.de += 2 * Math.min(1, (s.match(/[ßäöü]/g) || []).length);
    const ks = Object.keys(sc).sort((a, b) => sc[b] - sc[a]), top = ks[0], gap = sc[top] - sc[ks[1]];
    if (!sc[top]) return { l: '?', sure: false };
    return { l: top, sure: gap >= 1 && sc[top] >= 1 };
  }
  /* detect : TL (sûrement déjà dans la langue cible), 'x' (étranger ou doute → à traduire), null (trop court). */
  function detect(txt) { const g = guess(txt); if (!g) return null; return g.l === TL && g.sure ? TL : 'x'; }
  const sureForeign = (t) => { const g = guess(t); return !!g && g.sure && g.l !== TL; };

  const key = (t, tl) => hash((tl || TL) + '\u0001' + t);
  const get = (t) => C.v[key(t)] || null;
  function put(t, tr, l, tl) {
    const h = key(t, tl); if (!C.v[h]) C.o.push(h); C.v[h] = [tr, l || ''];
    while (C.o.length > MAX) delete C.v[C.o.shift()];
    if (tr && tr !== t && (tl || TL) === TL) RV.set(tr, t);
  }
  let saveT = 0; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => LSS(KC, C), 500); };
  let evT = 0; const ping = () => { if (evT) return; evT = setTimeout(() => { evT = 0; try { window.dispatchEvent(new CustomEvent('carnet-traduit')); } catch (e) {} }, 500); };

  /* Google injoignable (bloqueur, réseau, iPad…) : après 2 échecs d'affilée, mis de côté 10 min — les lots partent directement à l'IA. */
  let gFail = 0, gRetry = 0;
  const gOk = () => gFail < 2 || Date.now() > gRetry;
  const gDown = () => { if (++gFail >= 2) gRetry = Date.now() + 10 * 60e3; };
  const same = (a, b) => String(a).toLowerCase().replace(/\s+/g, ' ').trim() === String(b).toLowerCase().replace(/\s+/g, ' ').trim();
  async function gtxRaw(q, tl) {
    if (!gOk()) throw new Error('gtx off');
    let r; try { r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' + tl + '&dt=t', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: 'q=' + encodeURIComponent(q), signal: AbortSignal.timeout(8000) }); } catch (e) { gDown(); throw e; }
    if (!r.ok) { gDown(); throw new Error('gtx ' + r.status); }
    const j = await r.json(); gFail = 0; return { t: (j[0] || []).map(x => x && x[0] || '').join(''), l: String(j[2] || '').slice(0, 2) };
  }
  /* Lot joint par \n : Google ne détecte qu'UNE langue pour tout le lot. Une ligne est refaite seule si elle revient identique alors qu'elle semble étrangère,
     ou si le lot a été pris pour la langue cible alors que la ligne a changé (pour connaître sa vraie langue). */
  async function gtxBatch(xs, tl) {
    const clean = xs.map(t => String(t).replace(/\s*\n+\s*/g, ' ').trim());
    let out = clean.map(() => null), lang = '';
    try { const r = await gtxRaw(clean.join('\n'), tl), ls = r.t.split('\n').map(x => x.trim()); lang = r.l; if (ls.length === clean.length) out = ls.map(t => ({ t, l: lang })); } catch (e) { return out; }
    await Promise.all(clean.map(async (t, i) => {
      const o = out[i];
      if (o) { const unchanged = same(o.t, t); if (lang !== tl && !unchanged) return; if (unchanged && !(lang !== tl || sureForeign(t))) return; }
      if (!gOk()) return; try { const r = await gtxRaw(t, tl); out[i] = { t: r.t.trim(), l: r.l }; } catch (e) {}
    }));
    return out;
  }
  const packs = (xs, maxC, maxN) => { const out = []; let cur = [], n = 0; xs.forEach(x => { const L = String(x.t || x).length; if (cur.length && (n + L > maxC || cur.length >= maxN)) { out.push(cur); cur = []; n = 0; } cur.push(x); n += L + 1; }); if (cur.length) out.push(cur); return out; };
  const canAI = () => { try { const L = localStorage; return !!((window.claude && window.claude.complete) || L.getItem('carnet.groqProxy') || L.getItem('carnet.groqKey')); } catch (e) { return false; } };
  async function callAI(prompt) {
    const L = localStorage, proxy = L.getItem('carnet.groqProxy'), key = L.getItem('carnet.groqKey');
    if (!proxy && !key) return window.claude.complete(prompt);
    const r = await fetch(proxy || 'https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(proxy ? {} : { Authorization: 'Bearer ' + key }) },
      body: JSON.stringify({ ...(m => ({ model: m, ...(/^openai\/gpt-oss/.test(m) ? { reasoning_effort: 'low' } : {}) }))(L.getItem('carnet.groqModel') || 'openai/gpt-oss-120b'), temperature: 0.1, messages: [{ role: 'user', content: prompt }] }) });
    if (!r.ok) throw new Error('Groq ' + r.status); const j = await r.json(); return (j.choices && j.choices[0] && j.choices[0].message.content) || '';
  }
  async function aiBatch(xs, tl) {
    const p = 'Traduis en ' + NAME[tl] + ' chaque texte de ce tableau JSON (titres et chapôs d’articles de presse, quelle que soit leur langue d’origine). Garde les noms propres, le ton journalistique et la ponctuation de la langue cible. '
      + 'Si un texte est déjà en ' + NAME[tl] + ', recopie-le tel quel. Réponds UNIQUEMENT par un tableau JSON d’objets {"t": traduction, "l": code langue d’origine sur 2 lettres}, même ordre, même longueur.\n' + JSON.stringify(xs);
    const raw = await callAI(p), m = String(raw || '').replace(/```(json)?/g, '').match(/\[[\s\S]*\]/); const arr = m ? JSON.parse(m[0]) : null;
    if (!Array.isArray(arr) || arr.length !== xs.length) throw new Error('IA : réponse illisible');
    return arr.map(o => typeof o === 'string' ? { t: o, l: '' } : { t: String(o.t || ''), l: String(o.l || '').slice(0, 2) });
  }
  async function mym(t, tl) {
    const g = guess(t), src = g && NAME[g.l] && g.l !== tl ? g.l : (tl === 'en' ? 'fr' : 'en');
    const r = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(t.slice(0, 480)) + '&langpair=' + src + '|' + tl, { signal: AbortSignal.timeout(8000) });
    const j = await r.json(); const s = j && j.responseData && j.responseData.translatedText; if (!s || /MYMEMORY WARNING/i.test(s)) throw new Error('mymemory'); return { t: s, l: src };
  }
  /* Rangement d'un résultat : identique = déjà dans la bonne langue (ou noms propres) ; différent = traduction, même si Google a pris le lot pour la langue cible. */
  const store = (t, r, tl) => { if (same(r.t, t)) put(t, t, r.l || tl, tl); else put(t, r.t, r.l && r.l !== tl ? r.l : '?', tl); };

  let QT = [], QD = [], QS = new Set(), busy = false;
  function queue(t, pri) { if (!t || QS.has(t) || get(t)) return; QS.add(t); (pri ? QD : QT).push(t); if (!busy) setTimeout(flush, 120); }
  const take = () => { const q = QT.length ? QT : QD; if (!q.length) return null; const xs = []; let n = 0; while (q.length && xs.length < 25 && n + q[0].length < 3000) { const t = q.shift(); xs.push(t); n += t.length + 1; } if (!xs.length) xs.push(q.shift()); return xs; };
  async function flush() {
    if (busy || !(QT.length || QD.length)) return; busy = true;
    const tl = TL, fail = [];
    /* Chaque lot : Google → sinon IA tout de suite (pas après toute la file) → sinon MyMemory en fin de passe. */
    const worker = async () => { let xs; while (tl === TL && (xs = take())) {
      let res = null; if (gOk()) { try { res = await gtxBatch(xs, tl); } catch (e) {} }
      xs.forEach((t, i) => { const r = res && res[i]; if (r && r.t) { store(t, r, tl); QS.delete(t); } });
      const left = xs.filter(t => QS.has(t));
      if (left.length && canAI() && tl === TL) { try { const out = await aiBatch(left, tl); left.forEach((t, j) => { if (out[j] && out[j].t) { store(t, out[j], tl); QS.delete(t); } }); } catch (e) {} }
      xs.forEach(t => { if (QS.has(t)) fail.push(t); });
      save(); ping(); } };
    await Promise.all([worker(), worker(), worker()]);
    for (const t of fail.filter(t => QS.has(t) && t.length < 300).slice(0, 30)) { if (tl !== TL) break; try { store(t, await mym(t, tl), tl); save(); ping(); } catch (e) {} }
    fail.forEach(t => QS.delete(t));
    busy = false; if (QT.length || QD.length) flush();
  }

  function apply(o) {
    if (!o || !o.t) return false;
    const revert = () => { if (o.t0 == null) return false; o.t = o.t0; if (o.d0 != null) o.d = o.d0; delete o.t0; delete o.d0; delete o.lg; return true; };
    if (!ON) return revert();
    const t = o.t0 != null ? o.t0 : o.t, d = o.d0 != null ? o.d0 : (o.d || '');
    const e = get(t);
    if (!e) { const ch = revert(); if (detect(t + ' ' + String(d).slice(0, 220)) === 'x') { queue(t, 0); if (d) queue(d, 1); } return ch; }
    if (e[0] === t || e[1] === TL) { const ch = revert(); if (d && e[0] === t && !get(d) && sureForeign(d)) queue(d, 1); return ch; }
    let ch = false;
    if (o.t !== e[0]) { o.t0 = t; o.t = e[0]; ch = true; }
    o.lg = e[1] || o.lg || '?';
    if (d) { const ed = get(d); if (ed && ed[0] !== d) { if (o.d !== ed[0]) { o.d0 = d; o.d = ed[0]; ch = true; } } else if (!ed) queue(d, 1); }
    return ch;
  }
  const applyAll = (items) => { (items || []).forEach(apply); return items; };

  /* Texte complet : rendu tout de suite en version originale, traduit en arrière-plan, puis « carnet-traduit-article » {url, r}. Cache LS carnet-tr-art-v2 (20 articles, par langue cible). */
  const AJ = new Map();
  const ak = (url) => hash(TL + '\u0001' + url);
  const artGet = (url) => { const m = LSG(KA, {}); return m[ak(url)] || null; };
  const artPut = (url, x) => { const m = LSG(KA, {}), k = ak(url); m[k] = Object.assign({ at: Date.now() }, x); const ks = Object.keys(m).sort((a, b) => m[a].at - m[b].at); while (ks.length > 20) delete m[ks.shift()]; LSS(KA, m); };
  const merge = (r, c) => Object.assign({}, r, { blocks: r.blocks.map((b, k) => c.tx[k] != null && b.k !== 'img' ? Object.assign({}, b, { t: c.tx[k] }) : b), blocks0: r.blocks, lg: c.lg || '?' });
  function trBlocks(r, url) {
    if (!ON || !r || !r.blocks || r.blocks0) return r;
    const c = artGet(url); if (c && c.n === r.blocks.length) return merge(r, c);
    const sample = r.blocks.filter(b => b.k === 'p').slice(0, 4).map(b => b.t).join(' ');
    if (detect(sample) !== 'x' || AJ.has(url + TL)) return r;
    const tl = TL;
    AJ.set(url + tl, (async () => {
      const idx = r.blocks.map((b, k) => b.k === 'img' || !b.t ? -1 : k).filter(k => k >= 0), tx = r.blocks.map(() => null); let lang = '', ok = 0, chg = 0;
      const ps = packs(idx.map(k => ({ k, t: r.blocks[k].t })), 4500, 60);
      await Promise.all(ps.map(async p => { try { const res = await gtxBatch(p.map(x => x.t), tl); p.forEach((x, i) => { if (res[i] && res[i].t) { tx[x.k] = res[i].t; if (res[i].l && res[i].l !== tl) lang = lang || res[i].l; ok++; if (!same(res[i].t, x.t)) chg++; } }); } catch (e) {} }));
      if (ok < idx.length * 0.6 && canAI()) {
        try { for (const p of packs(idx.filter(k => tx[k] == null).map(k => ({ k, t: r.blocks[k].t })), 2500, 12)) { const res = await aiBatch(p.map(x => x.t), tl); p.forEach((x, i) => { if (res[i].t) { tx[x.k] = res[i].t; lang = lang || res[i].l; ok++; if (!same(res[i].t, x.t)) chg++; } }); } } catch (e) {}
      }
      AJ.delete(url + tl);
      if (tl !== TL || ok < idx.length * 0.6 || chg < Math.max(1, idx.length * 0.3)) return;
      const cc = { n: r.blocks.length, tx, lg: lang || '?' }; artPut(url, cc);
      try { window.dispatchEvent(new CustomEvent('carnet-traduit-article', { detail: { url, r: merge(r, cc) } })); } catch (e) {}
    })());
    return r;
  }
  const busyArt = (url) => AJ.has(url + TL);

  /* ready : attend que les titres de ces articles soient traduits (ou abandonnés), au plus ms. */
  function ready(items, ms) {
    if (!ON) return Promise.resolve();
    const need = () => (items || []).some(o => { const t = o && (o.t0 != null ? o.t0 : o.t); return t && QS.has(t) && !get(t); });
    if (!need()) return Promise.resolve();
    return new Promise(res => { const t0 = Date.now(), iv = setInterval(() => { if (!need() || Date.now() - t0 > ms) { clearInterval(iv); res(); } }, 120); });
  }
  function hook() {
    const E = window.CarnetEngine; if (!E || E._tr) return !!E;
    E._tr = true;
    const lf = E.loadFeed, ca = E.cached, ra = E.readArticle;
    E.loadFeed = async function (url, opt) { const r = await lf.call(E, url, opt); if (r && r.items) { applyAll(r.items); await ready(r.items, 2500); applyAll(r.items); } return r; };
    E.cached = function (url) { const r = ca.call(E, url); if (r && r.items) applyAll(r.items); return r; };
    E.readArticle = async function (url, title) { const r = await ra.call(E, url, RV.get(title) || title); return trBlocks(r, url); };
    return true;
  }
  if (!hook()) { let n = 0; const iv = setInterval(() => { if (hook() || ++n > 100) clearInterval(iv); }, 50); }

  const LANG = { en: 'l’anglais', es: 'l’espagnol', it: 'l’italien', de: 'l’allemand', pt: 'le portugais', fr: 'le français', nl: 'le néerlandais', ca: 'le catalan', ar: 'l’arabe', ja: 'le japonais', zh: 'le chinois', ko: 'le coréen', ru: 'le russe', uk: 'l’ukrainien', pl: 'le polonais', sv: 'le suédois', da: 'le danois', no: 'le norvégien', tr: 'le turc', el: 'le grec', he: 'l’hébreu', hi: 'l’hindi' };
  window.CarnetTraduction = {
    apply, applyAll, detect, on: () => ON,
    set(v) { v = !!v; if (v === ON) return false; ON = v; LSS(KO, v); ping(); return true; },
    lang: () => TL, navLang: () => NAV,
    /* setLang('auto' | 'fr' | 'en' | …) : change la langue cible ; les articles repartent de leur original au prochain apply. */
    setLang(l) { const n = !l || l === 'auto' ? NAV : norm(l); LSS(KL, !l || l === 'auto' ? '' : n); if (n === TL) return false; TL = n; RV.clear(); QT = []; QD = []; QS = new Set(); ping(); return true; },
    label: (l) => 'Traduit de ' + (LANG[String(l || '').slice(0, 2)] || 'une autre langue'),
    original: (t) => RV.get(t) || null,
    pending: () => QT.length + QD.length + (busy ? 1 : 0), busyArt, ready,
    google: () => gOk()
  };
})();
