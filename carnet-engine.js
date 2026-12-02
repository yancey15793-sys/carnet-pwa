/* Carnet — moteur réel : lecture des flux RSS/Atom, images de couverture, logos, annuaire podcasts,
   et « Compagnon » (suivi de lecture local, sujets, habitudes, recommandations).
   Logique de récupération reprise de Briefeed (cascade de proxies CORS, extraction d'image, og:image). */
(function () {
  if (window.CarnetEngine) return;
  if (!AbortSignal.timeout) AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { const t = JSON.stringify(v); for (let i = 0; i < 40; i++) { try { localStorage.setItem(k, t); return true; } catch (e) { if (!evictFeed(k)) return false; } } return false; }
  };
  // Cache des flux : on libère les plus anciens quand la place manque, et on garde un plafond global
  function feedKeys(skip) { const out = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('ce-feed-') === 0 && k !== skip) { const v = localStorage.getItem(k) || ''; let at = 0; const m = v.match(/"at":(\d+)/); if (m) at = +m[1]; out.push({ k, at, n: v.length }); } } return out.sort((a, b) => a.at - b.at); }
  function evictFeed(skip) { try { const ks = feedKeys(skip); if (!ks.length) return false; localStorage.removeItem(ks[0].k); return true; } catch (e) { return false; } }
  function trimFeeds(budget, skip) { try { const ks = feedKeys(skip); let tot = ks.reduce((s, x) => s + x.n, 0); while (tot > budget && ks.length) { const x = ks.shift(); localStorage.removeItem(x.k); tot -= x.n; } } catch (e) {} }
  function freeSpace() { trimFeeds(1.5e6); }
  const hash = (s) => { let h = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const domainOf = (u) => { try { return new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, ''); } catch (e) { return String(u || '').split('/')[0]; } };
  // Logos (vérifiés source par source le 2 nov. 2026) : l'icône Google 128 px est juste pour presque tous les sites ;
  // CARNET_LOGOS (carnet-sources.js) corrige les autres (icône du site, ou « mono » = initiale sur la couleur de la source).
  // Une seule image par logo : deux icônes empilées se voyaient l'une à travers l'autre quand la première était transparente.
  const MONO = {};
  function mono(d) {
    if (MONO[d]) return MONO[d];
    const c = (window.CARNET_CATALOG || []).find(x => x.d === d) || {}, n = String(c.n || d).replace(/^(le |la |les |l’|l')/i, '');
    const ch = (n.match(/[A-Za-z0-9À-ÿ]/) || ['?'])[0].toUpperCase();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="' + (c.c || '#3A3A3C') + '"/><text x="32" y="44" font-family="Helvetica,Arial,sans-serif" font-size="34" font-weight="700" fill="#FFFFFF" text-anchor="middle">' + ch + '</text></svg>';
    return (MONO[d] = 'data:image/svg+xml,' + encodeURIComponent(svg));
  }
  const logo = (d) => { d = String(d || '').replace(/^www\./, ''); const o = (window.CARNET_LOGOS || {})[d]; if (o === 'mono') return mono(d); return o || 'https://www.google.com/s2/favicons?domain=' + d + '&sz=128'; };
  const logoFallback = logo;
  const strip = (h) => String(h || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&rsquo;/g, '’').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();

  // ── Réseau : direct puis proxies (le gagnant est mémorisé par domaine) ──
  // Certains relais renvoient le flux encodé (data:…;base64,…) : on le décode avant lecture
  const undata = (t) => { const x = String(t || ''); if (!/^data:[^,]{0,80};base64,/i.test(x.slice(0, 100))) return t; const k = x.indexOf(','), cs = (x.slice(0, k).match(/charset=([\w-]+)/i) || [])[1] || 'utf-8';
    try { const bin = atob(x.slice(k + 1).trim()), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); try { return new TextDecoder(cs).decode(u8); } catch (e) { return new TextDecoder('utf-8').decode(u8); } } catch (e) { return t; } };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  // Lecteur distant r.jina.ai : 20 requêtes/minute sans clé. File commune (flux, images, articles) : 16 par minute,
  // pause de 40 s après un refus. cap = place maximale occupée (les images n'en prennent que la moitié, pour laisser la lecture passer).
  const JQ = []; let jHold = 0;
  async function jinaSlot(maxWait, cap) {
    const end = Date.now() + (maxWait == null ? 15000 : maxWait); cap = cap || 16;
    for (;;) {
      const now = Date.now(); while (JQ.length && now - JQ[0] > 60000) JQ.shift();
      const wait = now < jHold ? jHold - now : JQ.length < cap ? 0 : 60050 - (now - JQ[JQ.length - cap]);
      if (wait <= 0) { JQ.push(now); return true; }
      if (now + wait > end) return false;
      await sleep(Math.min(wait, 1500));
    }
  }
  async function jfetch(u, headers, T, maxWait, cap) {
    if (!(await jinaSlot(maxWait, cap))) return null;
    const r = await fetch('https://r.jina.ai/' + u, { signal: AbortSignal.timeout(T || 15000), headers: headers || {} });
    if (r.status === 429) { jHold = Date.now() + 40000; return null; }
    return r;
  }
  // Relais publics (test du 2 nov. 2026 sur les 398 flux du catalogue) : proxy.cors.dev lit 331 flux, vite et tels quels.
  // allorigins ne répond plus (gardé au cas où il revient, délai court) ; codetabs a fermé ; corsproxy.io exige une clé.
  const PROXIES = [
    async (u, T) => { const r = await fetch('https://proxy.cors.dev/?url=' + encodeURIComponent(u), { signal: AbortSignal.timeout(Math.max(T, 20000)) }); if (r.status === 429) throw new Error('429'); return r.ok ? r.text() : null; },
    async (u, T) => { const r = await fetch('https://api.allorigins.win/get?url=' + encodeURIComponent(u), { signal: AbortSignal.timeout(Math.min(T, 6000)) }); const d = await r.json(); return d && d.contents; },
    async (u, T) => { const r = await fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent(u), { signal: AbortSignal.timeout(Math.min(T, 6000)) }); return r.ok ? r.text() : null; },
    // Navigateur invisible distant : passe certains tests anti-robot (BleepingComputer, Dezeen, Substack…)
    async (u) => { const r = await jfetch(u, { 'X-Return-Format': 'html', 'X-No-Cache': 'true' }, 20000, 8000); if (!r || !r.ok) return null; const t = await r.text(); const i = t.search(/<\?xml|<rss|<feed|<rdf:RDF/i); return i >= 0 ? t.slice(i).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;(?=[a-z#])/gi, '&') : t; }
  ];
  // Aucune usurpation d'identité de robot : requêtes envoyées sous l'identité du relais.
  const GBOT = {};
  // Proxy personnel (FlareSolverr ou Worker) : prioritaire s'il est configuré
  // Relais de Carnet (Worker Cloudflare gratuit de l'utilisateur, code dans relais/relais.js), utilisé quand aucun autre n'est réglé.
  // Son adresse est publique de toute façon (le site sert ce fichier) ; il ne répond qu'à l'origine de l'app. S'il tombe (quota du jour
  // épuisé, panne), customFetch renvoie null et Carnet repasse par les relais publics.
  const RELAIS = 'https://carnet-relais.yancey15793.workers.dev/?url={url}';
  const getProxy = () => LS.get('ce-custom-proxy', '') || RELAIS;
  const setProxy = (v) => LS.set('ce-custom-proxy', String(v || '').trim());
  async function customFetch(u) {
    const p = getProxy(); if (!p) return null;
    if (/\/v1\/?$/.test(p)) {
      const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: 'request.get', url: u, maxTimeout: 60000 }), signal: AbortSignal.timeout(65000) });
      const j = await r.json(); return j && j.solution ? j.solution.response : null;
    }
    const r = await fetch((p.includes('{url}') ? p.replace('{url}', encodeURIComponent(u)) : p + encodeURIComponent(u)), { signal: AbortSignal.timeout(30000) });
    return r.ok ? r.text() : null;
  }
  const isChallenge = (t) => /requires javascript|enable javascript|just a moment|cf-chl|challenge-platform|checking your browser|ddos-guard/i.test(String(t || '').slice(0, 4000));
  let sawChallenge = false;
  const JINA = PROXIES.length - 1;
  const wins = LS.get('ce-proxy-wins-v3', {});
  // Un relais n'est mis de côté qu'après 3 pannes réseau d'affilée (30 s, puis de plus en plus longtemps s'il reste en panne, 10 min au plus).
  // Une réponse trop lente n'est pas une panne (déc. 2026 : proxy.cors.dev, seul relais encore ouvert, met souvent 6 à 11 s ; sur le réseau
  // mobile, trois délais dépassés le mettaient de côté et tous les flux suivants tombaient d'un coup en « injoignable »).
  const health = {}, pfail = {}, busy = {}, strikes = {};
  const sickP = (i) => health[i] && health[i] > Date.now();
  const markP = (i, bad) => { if (!bad) { pfail[i] = 0; strikes[i] = 0; return; } pfail[i] = (pfail[i] || 0) + 1; if (pfail[i] >= 3) { strikes[i] = (strikes[i] || 0) + 1; health[i] = Date.now() + Math.min(600000, 30000 * Math.pow(2, strikes[i] - 1)); pfail[i] = 0; } };
  // Requêtes simultanées par relais : 6 pour proxy.cors.dev, 4 pour les autres (les relais gratuits coupent au-delà)
  async function viaProxy(i, url, T, ok) {
    while ((busy[i] || 0) >= (i === 0 ? 6 : 4)) await sleep(120);
    busy[i] = (busy[i] || 0) + 1;
    try { const t = undata(await PROXIES[i](url, T)); markP(i, false); return ok(t) ? t : null; }
    catch (e) { markP(i, !(e && (e.name === 'TimeoutError' || e.name === 'AbortError'))); return null; }
    finally { busy[i]--; }
  }
  async function fetchText(url, opt) {
    opt = opt || {}; const T = opt.timeout || 8000, key = domainOf(url), ok0 = opt.accept || ((t) => t && t.length > 200);
    sawChallenge = false;
    const ok = (t) => { if (t && isChallenge(t) && !/<(rss|feed|rdf)/i.test(String(t).slice(0, 2000))) { sawChallenge = true; return false; } return ok0(t); };
    if (getProxy()) { try { const t = undata(await customFetch(url)); if (ok(t)) return t; } catch (e) {} }
    if (opt.direct !== false) { try { const r = await fetch(url, { signal: AbortSignal.timeout(3500) }); if (r.ok) { const t = await r.text(); if (ok(t)) return t; } } catch (e) {} }
    const save = (i, t) => { if (wins[key] !== i) { wins[key] = i; LS.set('ce-proxy-wins-v3', wins); } return t; };
    const w = wins[key];
    if (w != null && PROXIES[w] && w !== JINA && !sickP(w)) { const t = await viaProxy(w, url, T, ok); if (t) return t; }
    // Les autres relais en parallèle : le premier flux valide gagne
    const rest = PROXIES.map((_, i) => i).filter(i => i !== w && i !== JINA && !sickP(i));
    if (rest.length) {
      const t = await new Promise(res => { let left = rest.length; rest.forEach(i => viaProxy(i, url, T, ok).then(t => { if (t) res(save(i, t)); else if (!--left) res(null); })); });
      if (t) return t;
    }
    if (!opt.noJina && !sickP(JINA)) { const t = await viaProxy(JINA, url, 20000, ok); if (t) return save(JINA, t); }
    throw new Error(sawChallenge
      ? 'Le site protège son flux par un test anti-robot (JavaScript). Configurez un proxy personnel (FlareSolverr) dans « Dossiers et sources ».'
      : 'Flux injoignable (le site ne répond pas ou bloque la lecture).');
  }
  const isBlock = (t) => /(<html|<!DOCTYPE html|captcha|cloudflare|access denied|requires javascript|just a moment)/i.test(String(t).slice(0, 600)) && !/<(rss|feed|rdf)/i.test(String(t).slice(0, 1500));

  // ── Images (même cascade que Briefeed) ──
  function looksImg(u, type, medium, strict) {
    if (!u || !/^https?:/i.test(u)) return false;
    type = (type || '').toLowerCase(); medium = (medium || '').toLowerCase();
    if (/^(video|audio)\//.test(type) || medium === 'video' || medium === 'audio') return false;
    if (type.indexOf('image/') === 0 || medium === 'image') return true;
    if (/\.(mp4|webm|mov|m4v|mp3|m4a|aac|ogg|wav|opus|pdf)(\?|#|$)/i.test(u)) return false;
    if (/\.(jpe?g|png|webp|gif|avif)/i.test(u)) return true;
    return !strict;
  }
  const pickSrcset = (ss) => { const c = String(ss || '').split(',').map(s => s.trim().split(/\s+/)[0]).filter(u => /^https?:/.test(u)); return c[c.length - 1] || ''; };
  function scanImgs(raw) {
    const re = /<img\b[^>]*>/gi; let m;
    while ((m = re.exec(raw || ''))) {
      const tag = m[0];
      const c = (tag.match(/\bdata-src=["']([^"']+)["']/i) || [])[1] || (tag.match(/\bdata-lazy-src=["']([^"']+)["']/i) || [])[1] || (tag.match(/\bdata-original=["']([^"']+)["']/i) || [])[1]
        || pickSrcset((tag.match(/\bsrcset=["']([^"']+)["']/i) || [])[1]) || (tag.match(/\bsrc=["']([^"']+)["']/i) || [])[1] || '';
      if (c && /^https?:/.test(c) && !/\b(1x1|spacer|blank|pixel|placeholder)\b/i.test(c)) return c;
    }
    return null;
  }
  function ogImage(html) {
    html = String(html || '');
    let m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    if (m && /^https?:/.test(m[1])) return m[1].replace(/&amp;/g, '&');
    m = html.match(/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i);
    if (m && /^https?:/.test(m[1])) return m[1];
    m = html.match(/"image"\s*:\s*"(https?:\/\/[^"]+)"/i) || html.match(/"image"\s*:\s*\{[^}]*?"url"\s*:\s*"(https?:\/\/[^"]+)"/i);
    return m ? m[1].replace(/\\\//g, '/') : null;
  }

  // Le Monde (img.lemde.fr) sert des vignettes de 664 px : on redemande la même image en 1440 px
  function hiRes(u) {
    if (!u || typeof u !== 'string') return u;
    const m = u.match(/^(https?:\/\/img\.lemde\.fr\/\d{4}\/\d{2}\/\d{2}\/-?\d+\/-?\d+\/(\d+)\/(\d+)\/)(\d+)\/(\d+)\/(.*)$/i);
    if (m) { const ow = +m[4], oh = +m[5]; if (ow && ow < 1440) { const nh = oh ? Math.round(oh * 1440 / ow) : 0; return m[1] + '1440/' + nh + '/' + m[6]; } }
    return u;
  }
  const upImgs = (r) => { if (r && r.items) r.items.forEach(it => { if (it && it.img) it.img = hiRes(it.img); }); return r; };
  // ── Parseur RSS / Atom ──
  // Articles sans date : date de première apparition, mémorisée (sinon ils redeviendraient « nouveaux » à chaque lecture du flux)
  const FSK = 'ce-first-seen'; let FSM = null;
  const XNS = { media: 'http://search.yahoo.com/mrss/', content: 'http://purl.org/rss/1.0/modules/content/', dc: 'http://purl.org/dc/elements/1.1/', atom: 'http://www.w3.org/2005/Atom', itunes: 'http://www.itunes.com/dtds/podcast-1.0.dtd', slash: 'http://purl.org/rss/1.0/modules/slash/', sy: 'http://purl.org/rss/1.0/modules/syndication/', wfw: 'http://wellformedweb.org/CommentAPI/', georss: 'http://www.georss.org/georss' };
  let ENTX = null;
  const ent = (n) => { try { ENTX = ENTX || document.createElement('textarea'); ENTX.innerHTML = '&' + n + ';'; const v = ENTX.value; return v !== '&' + n + ';' ? '&#' + v.codePointAt(0) + ';' : null; } catch (e) { return null; } };
  function repairXml(t) {
    t = String(t).replace(/^\uFEFF/, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    const parts = t.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/);
    for (let i = 0; i < parts.length; i += 2) parts[i] = parts[i]
      .replace(/&(?!(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);)/gi, '&amp;')
      .replace(/&([a-z][a-z0-9]*);/gi, (m, n) => /^(amp|lt|gt|quot|apos)$/i.test(n) ? m : (ent(n) || '&amp;' + n + ';'));
    t = parts.join('');
    const out = parts.filter((p, i) => i % 2 === 0).join(' '), used = new Set();
    (out.match(/<\/?[A-Za-z_][\w.-]*:/g) || []).forEach(m => used.add(m.replace(/[<\/:]/g, '')));
    const miss = [...used].filter(p => p !== 'xml' && p !== 'xmlns' && !new RegExp('xmlns:' + p + '\\s*=').test(t));
    if (miss.length) t = t.replace(/<(rss|feed|rdf:RDF)\b/i, (m) => m + miss.map(p => ' xmlns:' + p + '="' + (XNS[p] || 'urn:x-' + p) + '"').join(''));
    return t;
  }
  const firstSeen = (id, fb) => { if (!FSM) FSM = LS.get(FSK, {}); if (!FSM[id]) { FSM[id] = fb; const ks = Object.keys(FSM); if (ks.length > 4000) ks.slice(0, ks.length - 3000).forEach(k => delete FSM[k]); LS.set(FSK, FSM); } return FSM[id]; };
  // Mention ajoutée par WordPress en fin de chapô : « Cet article … est apparu en premier sur X. » / « The post … appeared first on X. »
  const untail = (s) => String(s || '').replace(/\s*(Cet article|L['’]article|The post)\b[\s\S]{0,400}?(est apparu en premier sur|appeared first on)[^.]{0,80}\.?\s*$/i, '').trim();
  function parse(txt, feedUrl) {
    if (!txt || isBlock(txt)) return null;
    let doc = new DOMParser().parseFromString(txt, 'text/xml');
    // Flux mal formés (L'Équipe : « & » nus ; Les Inrocks : préfixe media: non déclaré…) : on répare puis on relit.
    // S'il reste une erreur, on garde ce qui a pu être lu jusqu'à elle (au moins 3 articles).
    if (doc.querySelector('parsererror')) { doc = new DOMParser().parseFromString(repairXml(txt), 'text/xml'); if (doc.querySelector('parsererror') && doc.querySelectorAll('item, entry').length < 3) return null; }
    const q = (el, s) => { try { return el.querySelector(s); } catch (e) { return null; } };
    const title = ((q(doc, 'channel > title, feed > title') || {}).textContent || '').trim();
    const desc = strip((q(doc, 'channel > description, feed > subtitle') || {}).textContent || '');
    const ci = q(doc, 'channel > itunes\\:image, channel > image > url, feed > logo, feed > icon');
    const chanImg = ci ? (ci.getAttribute('href') || ci.textContent || '').trim() : '';
    const out = [];
    doc.querySelectorAll('item, entry').forEach((el) => {
      const g = (n) => { const e = q(el, n); return e ? e.textContent.trim() : ''; };
      let link = g('link'); if (!link) { const l = q(el, 'link[rel="alternate"]') || q(el, 'link'); link = l ? (l.getAttribute('href') || '') : ''; }
      const t = strip(g('title')); if (!t) return;
      const rawD = g('description') || g('summary'), rawC = g('content\\:encoded') || g('encoded') || g('content');
      const enc = q(el, 'enclosure'), encU = enc ? enc.getAttribute('url') : '', encT = enc ? (enc.getAttribute('type') || '') : '';
      const mc = []; el.querySelectorAll('*').forEach((m) => { const n = m.nodeName.toLowerCase(); if ((n === 'media:content' || n === 'media:thumbnail') && m.getAttribute('url')) mc.push({ url: m.getAttribute('url'), type: m.getAttribute('type') || '', medium: m.getAttribute('medium') || '', thumb: n === 'media:thumbnail' }); });
      const ii = q(el, 'itunes\\:image');
      const audio = encU && (/^audio\//i.test(encT) || /\.(mp3|m4a|aac|ogg|opus)(\?|#|$)/i.test(encU)) ? encU : null;
      let img = null;
      const c1 = mc.find(m => !m.thumb && looksImg(m.url, m.type, m.medium, false)); if (c1) img = c1.url;
      if (!img) { const c2 = mc.find(m => m.thumb); if (c2) img = c2.url; }
      if (!img && encU && looksImg(encU, encT, '', true)) img = encU;
      if (!img && ii) img = ii.getAttribute('href');
      if (!img) img = scanImgs(rawC) || scanImgs(rawD);
      if (!img && audio && chanImg) img = chanImg;
      let date = Date.parse(g('pubDate') || g('published') || g('updated') || g('dc\\:date')), noTime = false;
      if (isNaN(date) || date > Date.now() + 6e4) { noTime = isNaN(date); date = firstSeen('a' + hash(link || t), Date.now() - (out.length + 1) * 6e5); }
      const d = untail(strip(rawD)).slice(0, 420), body = untail(strip(rawC || rawD)).slice(0, 4000);
      const cats = []; el.querySelectorAll('category').forEach(c => { const v = (c.textContent || c.getAttribute('term') || '').trim(); if (v) cats.push(v); });
      out.push({ id: 'a' + hash(link || t), t, d, body, link, date, noTime, img, audio, dur: g('itunes\\:duration') || g('duration') || null, author: strip(g('dc\\:creator') || g('creator') || g('author') || g('itunes\\:author')).replace(/^\S+@\S+\s*\((.+)\)$/, '$1').slice(0, 60) || null, cats: cats.slice(0, 6) });
    });
    return out.length ? { title, desc, image: chanImg, items: out } : null;
  }

  // ── Chargement d'un flux, avec cache ──
  const FCACHE = 'ce-feed-';
  // Adresses déplacées (anciennes adresses encore enregistrées chez l'utilisateur → adresse qui marche)
  const MOVED = { 'http://sports.espn.go.com/espn/rss/nba/news': 'https://www.espn.com/espn/rss/nba/news',
    'https://www.lesechos.fr/rss/rss_monde.xml': 'https://services.lesechos.fr/rss/les-echos-economie.xml', 'https://www.sofoot.com/feed': 'https://www.sofoot.com/rss',
    'https://www.lemidiolympique.fr/rss': 'https://www.midi-olympique.fr/rss.xml', 'https://www.economist.com/rss/the_world_this_week.xml': 'https://www.economist.com/the-world-this-week/rss.xml',
    'https://www.allocine.fr/service/rss/': 'https://www.allocine.fr/rss/news.xml', 'https://theathletic.com/feed/': 'https://www.nytimes.com/athletic/rss/news/',
    'https://www.capital.fr/flux-rss/actualite.xml': 'https://feed.prismamediadigital.com/v1/cap/rss?limit=20', 'https://www.geo.fr/rss': 'https://feed.prismamediadigital.com/v1/geo/rss?limit=20' };
  // Secours : l'index public de Feedly (son robot lit des flux que les relais n'atteignent pas, ex. Les Échos).
  // Très limité : une requête à la fois, 1,2 s d'écart, pause de 20 min au premier refus. Flux sans article depuis 45 jours = flux mort.
  let fdQ = Promise.resolve(), fdHold = LS.get('ce-feedly-hold', 0);
  const fdStop = () => { fdHold = Date.now() + 20 * 60e3; LS.set('ce-feedly-hold', fdHold); };
  function feedly(url, max) {
    const run = async () => {
      if (Date.now() < fdHold) return null;
      try {
        const r = await fetch('https://cloud.feedly.com/v3/streams/contents?streamId=' + encodeURIComponent('feed/' + url) + '&count=' + Math.min(40, max || 30), { signal: AbortSignal.timeout(9000) });
        if (!r.ok) { if (r.status === 429) fdStop(); return null; }
        const j = await r.json(), its = (j && j.items) || [];
        const items = its.map(x => {
          const link = (x.alternate && x.alternate[0] && x.alternate[0].href) || x.canonicalUrl || (/^https?:/.test(x.originId || '') ? x.originId : '');
          const t = strip(x.title); if (!t) return null;
          const rawD = (x.summary && x.summary.content) || '', rawC = (x.content && x.content.content) || rawD, enc = x.enclosure || [];
          const vis = x.visual && /^https?:/.test(x.visual.url || '') ? x.visual.url : (x.thumbnail && x.thumbnail[0] && x.thumbnail[0].url) || (enc.find(e => /^image\//.test(e.type || '')) || {}).href || scanImgs(rawC) || null;
          return { id: 'a' + hash(link || t), t, d: strip(rawD).slice(0, 420), body: strip(rawC).slice(0, 4000), link, date: x.published || x.crawled || Date.now(), noTime: !x.published,
            img: vis, audio: (enc.find(e => /^audio\//.test(e.type || '')) || {}).href || null, dur: null, author: x.author ? strip(x.author).slice(0, 60) : null, cats: (x.keywords || []).slice(0, 6) };
        }).filter(Boolean);
        if (!items.length || Date.now() - Math.max(...items.map(i => i.date)) > 45 * 864e5) return null;
        return { title: (j.title || '').trim(), desc: '', image: '', items, via: 'feedly' };
      } catch (e) { fdStop(); return null; }
      finally { await sleep(1200); }
    };
    const p = fdQ.then(run, run); fdQ = p.catch(() => {}); return p;
  }
  const VIAK = 'ce-feed-via-v1', viaOf = (u) => LS.get(VIAK, {})[u], setVia = (u, v) => { const m = LS.get(VIAK, {}); if (m[u] === v) return; if (v) m[u] = v; else delete m[u]; LS.set(VIAK, m); };
  function cached(url) { return LS.get(FCACHE + hash(url), null); }
  async function loadFeed(url, opt) {
    opt = opt || {};
    const full0 = /^https?:/i.test(url) ? url : 'https://' + url, full = MOVED[full0] || full0;
    const c = cached(full);
    if (c && !opt.force && Date.now() - c.at < (opt.maxAge || 12 * 60e3)) return upImgs(c);
    let res = null, lastErr = null, txt = null;
    // Feed Resolver (carnet-resolver.js) : requête conditionnelle via relais, empreinte du contenu, données d'origine des articles
    const R = window.FeedResolver;
    const keep = () => { const n = Object.assign({}, c, { at: Date.now() }); delete n.unchanged; delete n.stale; LS.set(FCACHE + hash(full), n); return upImgs(Object.assign({}, n, { unchanged: true })); };
    // Flux qui n'a marché que par Feedly la dernière fois : on y va directement (sans user le lecteur distant)
    const viaF = viaOf(full) === 'feedly';
    if (viaF) res = await feedly(full, opt.max);
    if (!res && R && R.fetchConditional) { try { const cr = await R.fetchConditional(full, { hasCache: !!c }); if (cr && cr.notModified && c) return keep(); if (cr && cr.text) txt = cr.text; } catch (e) {} }
    if (!res && !txt) { try { txt = await fetchText(full, { accept: (t) => t && t.length > 150 && /<([\w-]+:)?(rss|feed|rdf|item|entry)[\s>]/i.test(t), noJina: viaF }); } catch (e) { lastErr = e; } }
    if (!res && txt) {
      if (R && c && R.sameContent && R.sameContent(full, txt)) return keep();
      res = parse(txt, full);
      if (res && R) { try { res.items = R.enrichItems(res.items, txt, full); R.noteSuccess(full, txt); } catch (e) {} }
      if (res && viaF) setVia(full, null);
    }
    if (!res && R && R.noteFailure) R.noteFailure(full, lastErr);
    if (!res && !viaF) { res = await feedly(full, opt.max); if (res) setVia(full, 'feedly'); }
    if (!res) {
      try { const r = await fetch('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(full), { signal: AbortSignal.timeout(7000) }); const j = await r.json();
        if (j && j.status === 'ok' && j.items && j.items.length) res = { title: (j.feed && j.feed.title) || '', desc: (j.feed && j.feed.description) || '', image: (j.feed && j.feed.image) || '',
          items: j.items.map(it => ({ id: 'a' + hash(it.link || it.title), t: strip(it.title), d: strip(it.description).slice(0, 420), body: strip(it.content || it.description).slice(0, 4000), link: it.link, date: Date.parse(it.pubDate) || firstSeen('a' + hash(it.link || it.title), Date.now()), noTime: !Date.parse(it.pubDate),
            img: it.thumbnail || (it.enclosure && looksImg(it.enclosure.link, it.enclosure.type, '', true) ? it.enclosure.link : null) || scanImgs(it.content) || null,
            audio: it.enclosure && /^audio\//.test(it.enclosure.type || '') ? it.enclosure.link : null, dur: it.enclosure && it.enclosure.duration ? String(it.enclosure.duration) : null, author: it.author || null, cats: it.categories || [] })) };
      } catch (e) {}
    }
    // Repli : instantané embarqué (carnet-sources.js) quand aucun relais réseau ne répond (ex. artefact publié)
    if (!res) { const S = window.CARNET_SNAPSHOT && (window.CARNET_SNAPSHOT[full] || window.CARNET_SNAPSHOT[full0]); if (S && S.items && S.items.length) res = { title: S.title || '', desc: '', image: '', snapshot: S.at, items: S.items.map(it => ({ id: 'a' + hash(it.link || it.t), t: it.t, d: it.d || '', body: it.d || '', link: it.link, date: it.date, snapshot: true })) }; }
    if (!res) { if (c) return upImgs(Object.assign({}, c, { stale: true })); throw lastErr || new Error('Aucun article lisible dans ce flux.'); }
    const og = LS.get('ce-og', {});
    res.items = res.items.slice(0, opt.max || 40).map(it => (it.img || !og[it.link]) ? it : Object.assign({}, it, { img: og[it.link] }));
    upImgs(res); res.at = Date.now();
    LS.set(FCACHE + hash(full), res); trimFeeds(1.8e6, FCACHE + hash(full));
    return res;
  }
  // Pré-remplit le cache avec un flux déjà récupéré (ex. par le Feed Resolver) pour éviter une seconde requête
  function primeFeed(url, txt) {
    const full = /^https?:/i.test(url) ? url : 'https://' + url, res = parse(txt, full); if (!res) return null;
    const R = window.FeedResolver; if (R) { try { res.items = R.enrichItems(res.items, txt, full); R.noteSuccess(full, txt); } catch (e) {} }
    res.items = res.items.slice(0, 40); upImgs(res); res.at = Date.now(); LS.set(FCACHE + hash(full), res); return res;
  }
  // ── Découverte d'image par services de métadonnées publics ──
  // Certains éditeurs (TechCrunch, ESPN, 01net…) ne mettent aucun média dans leur flux
  // ET refusent les relais CORS sur la page article. Ces services lisent la page depuis
  // leur propre serveur et ne renvoient que les métadonnées : l'og:image passe.
  const META = [
    async (u) => ogImage(await fetchText(u, { timeout: 7000, direct: false, noJina: true, accept: (t) => t && t.length > 500 })),
    async (u) => { const r = await fetch('https://api.microlink.io/?url=' + encodeURIComponent(u) + '&palette=false&audio=false&video=false', { signal: AbortSignal.timeout(9000) }); if (!r.ok) return null; const j = await r.json(); return j && j.data && j.data.image && j.data.image.url; },
    async (u) => { const r = await fetch('https://api.dub.co/metatags?url=' + encodeURIComponent(u), { signal: AbortSignal.timeout(8000) }); if (!r.ok) return null; const j = await r.json(); return j && j.image; },
    async (u) => { const r = await jfetch(u, { 'X-Return-Format': 'html' }, 14000, 0, 8); if (!r || !r.ok) return null; return ogImage(await r.text()); }
  ];
  const metaHealth = {};
  async function discoverImage(link) {
    for (let i = 0; i < META.length; i++) {
      if (metaHealth[i] && metaHealth[i] > Date.now()) continue;
      try {
        let u = await META[i](link);
        if (u && /^\/\//.test(u)) u = 'https:' + u;
        if (u && /^https?:/i.test(u) && !/\.svg(\?|#|$)/i.test(u)) return hiRes(u.replace(/&amp;/g, '&'));
      } catch (e) { metaHealth[i] = Date.now() + 90000; }
    }
    return null;
  }

  // og:image pour les articles sans visuel (3 en parallèle, résultat mémorisé durablement)
  // Le cache des trouvailles (ce-og) ne s'efface pas ; les échecs (ce-og-miss) se réessaient après 6 h.
  const MISS_TTL = 6 * 3600e3;
  const missMap = () => { const m = LS.get('ce-og-miss', {}), now = Date.now(); let dirty = false;
    Object.keys(m).forEach(k => { const t = typeof m[k] === 'number' && m[k] > 1e12 ? m[k] : 0; if (!t || now - t > MISS_TTL) { delete m[k]; dirty = true; } });
    if (dirty) LS.set('ce-og-miss', m); return m; };
  const noteMiss = (link) => { const m = missMap(); m[link] = Date.now(); LS.set('ce-og-miss', m); };
  const noteHit = (link, u) => { const m = LS.get('ce-og', {}); const ks = Object.keys(m);
    if (ks.length > 4000) ks.slice(0, 1200).forEach(k => delete m[k]);
    m[link] = u; LS.set('ce-og', m); const mm = missMap(); if (mm[link]) { delete mm[link]; LS.set('ce-og-miss', mm); } };
  let ogQueue = [], ogRunning = 0;
  function enrichImages(items, onImg) {
    const og = LS.get('ce-og', {}), tried = missMap();
    items.filter(it => !it.img && it.link && /^https?:/.test(it.link) && !tried[it.link] && !og[it.link]).slice(0, 24).forEach(it => ogQueue.push({ it, onImg }));
    const pump = () => {
      while (ogRunning < 3 && ogQueue.length) {
        const { it, onImg: cb } = ogQueue.shift(); ogRunning++;
        discoverImage(it.link).then((u) => {
          if (u) { noteHit(it.link, u); cb && cb(it.id, u); } else noteMiss(it.link);
        }).catch(() => noteMiss(it.link)).finally(() => { ogRunning--; pump(); });
      }
    };
    pump();
  }

  // ── Annuaire Apple Podcasts (iTunes Search, gratuit) ──
  async function itunes(term, limit) {
    const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(term) + '&media=podcast&entity=podcast&country=fr&limit=' + (limit || 24);
    const tries = [() => fetch(url, { signal: AbortSignal.timeout(7000) }), () => fetch('https://corsproxy.io/?' + encodeURIComponent(url), { signal: AbortSignal.timeout(7000) }), () => fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent(url), { signal: AbortSignal.timeout(8000) })];
    for (const t of tries) { try { const r = await t(); if (r && r.ok) { const j = await r.json(); if (j && j.results) return j.results.filter(x => x.feedUrl).map(x => ({ id: 'p' + hash(x.feedUrl), t: x.collectionName || x.trackName, a: x.artistName || '', img: (x.artworkUrl600 || x.artworkUrl100 || '').replace('100x100', '600x600'), feed: x.feedUrl, genre: x.primaryGenreName || '', n: x.trackCount || 0 })); } } catch (e) {} }
    throw new Error('Annuaire Apple Podcasts indisponible pour le moment.');
  }

  // ═══ COMPAGNON — suivi local de la lecture, des sujets et des habitudes ═══
  const STOP = new Set(('les des une pour dans avec sans plus moins mais comme sont être avoir fait font leur leurs cette ces sur par pas que qui quoi dont où est ont aux entre après avant depuis encore '
    + 'tout tous toute toutes très bien vous nous ils elles lui elle son ses sa mes tes nos vos quand alors ainsi selon chez vers faut peut doit veut deux trois quatre cinq nouveau nouvelle nouveaux '
    + 'nouvelles premier première dernier dernière grand grande grands grandes petit petite jour jours année années ans semaine mois fois hier demain aujourd aujourd’hui voici voilà quel quelle quels '
    + 'the and for with from that this what when where which will your about into over after their there more than have has been were they them just how why who new says said can could would '
    + 'should its it’s our out not are but all one two first last year years week day days video vidéo photos direct live podcast épisode article').split(/\s+/));
  const RUBRIC = new Set(['en direct', 'direct', 'video', 'info', 'infos', 'alerte', 'breaking', 'live', 'podcast', 'recit', 'entretien', 'interview', 'tribune', 'temoignage', 'analyse', 'decryptage', 'chronique', 'reportage', 'enquete', 'exclusif', 'replay', 'bon plan', 'test', 'photos', 'carte', 'infographie', 'quiz', 'edito']);
  const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function topicsOf(title, extra) {
    const res = new Map(), add = (label, w, ent) => { const k = fold(label).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); if (!k || k.length < 3 || STOP.has(k) || RUBRIC.has(k)) return; const c = res.get(k); res.set(k, { k, label: c ? c.label : label, w: (c ? c.w : 0) + w, ent: !!(ent || (c && c.ent)) }); };
    const T = String(title || '').replace(/^\s*(en direct|direct|vid[ée]o|info|infos|alerte|breaking|live|podcast|r[ée]cit|entretien|interview|tribune|t[ée]moignage|analyse|d[ée]cryptage|chronique|reportage|enqu[êe]te|exclusif|test|comparatif|bon plan|replay)\s*[:\-–—|•]\s*/i, '').replace(/^\s*(EN DIRECT|DIRECT|VID[ÉE]O|INFO|ALERTE|LIVE)\b\s*/, '');
    const isStop = (l) => { const f = fold(l).replace(/[^a-z0-9 ]+/g, ' ').trim(); return STOP.has(f) || RUBRIC.has(f); };
    // Entités : suites de mots à majuscule (hors premier mot de phrase), sigles
    const words = T.replace(/[«»“”"()\[\]:;!?,.]/g, ' ').split(/\s+/).filter(Boolean);
    let run = [];
    const flush = () => { if (run.length) { const l = run.join(' '); if (l.length > 2 && !isStop(l)) add(l, 2 + run.length * 0.3, true); run = []; } };
    words.forEach((w, i) => { const cap = /^[A-ZÀ-ÖØ-Þ][\wÀ-ÿ’'-]*$/.test(w) || /^[A-Z0-9]{2,6}$/.test(w); if (cap && !(i === 0 && !/^[A-Z0-9]{2,6}$/.test(w) && w.length < 12 && STOP.has(fold(w)))) { if (i === 0 && !/^[A-Z0-9]{2,6}$/.test(w)) { flush(); return; } run.push(w.replace(/[’']s$/, '')); } else flush(); });
    flush();
    // Mots pleins du titre (et catégories du flux)
    words.forEach(w => { const f = fold(w).replace(/[^a-z0-9]/g, ''); if (f.length >= 5 && !STOP.has(f) && !/^\d+$/.test(f)) add(w.toLowerCase(), 1); });
    (extra || []).forEach(c => add(String(c), 1.5));
    return [...res.values()].sort((a, b) => b.w - a.w).slice(0, 6);
  }
  const HL = 12 * 864e5; // demi-vie de l'intérêt : 12 jours
  const decay = (w, last, now) => w * Math.pow(0.5, (now - last) / HL);
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const TKEY = 'ce-companion-v1';
  const blank = () => ({ topics: {}, srcs: {}, folders: {}, names: {}, authors: {}, hours: Array(24).fill(0), wdays: Array(7).fill(0), days: {}, hist: [], unfinished: {}, muted: [], boosted: [], paused: false, listen: 0, firstSeen: Date.now(), lastVisit: 0, prevVisit: 0 });
  let S = Object.assign(blank(), LS.get(TKEY, {}));
  S.names = S.names || {}; S.authors = S.authors || {};
  const authKey = (a) => { const v = String((a && a.author) || '').replace(/^(par|by)\s+/i, '').split(/[,;&]| et | and /)[0].trim(); return v.length > 2 && v.length < 50 && !/@|http/.test(v) ? { k: fold(v), label: v } : null; };
  const save = () => LS.set(TKEY, S);
  const learn = (a, w) => { (a.topics || topicsOf(a.t, a.cats)).forEach(tp => { const inc = w * Math.min(tp.w, 3) / 2; bump(S.topics, tp.k, inc, tp.label); if (tp.ent) bump(S.names, tp.k, inc, tp.label); }); const au = authKey(a); if (au) bump(S.authors, au.k + '|' + (a.s || ''), w, au.label); };
  const bump = (map, k, inc, label) => { if (!k) return; const now = Date.now(), c = map[k] || { w: 0, last: now, n: 0, first: now }; c.w = decay(c.w, c.last, now) + inc; c.last = now; c.n++; if (label) c.label = label; map[k] = c; };
  let cur = null;
  const T = {
    topicsOf,
    visit() { const now = Date.now(); if (now - (S.lastVisit || 0) > 30 * 60e3) { S.prevVisit = S.lastVisit || 0; } S.lastVisit = now; save(); },
    open(a) { if (S.paused || !a) return; cur = { a, start: Date.now(), depth: 0 }; },
    progress(id, depth) { if (cur && cur.a.id === id) cur.depth = Math.max(cur.depth, Math.min(1, depth || 0)); },
    close() {
      if (!cur || S.paused) { cur = null; return; }
      const { a, start } = cur, dur = Math.min(Date.now() - start, 20 * 60e3), depth = cur.depth || (dur > 15000 ? 0.5 : 0.15); cur = null;
      if (dur < 2500) return;
      if (dur < 9000 && depth < 0.15) { learn(a, -0.4); save(); return; } // ouvert puis abandonné aussitôt : léger désintérêt
      const eng = Math.min(dur / 45000, 3) + depth * 1.5 + 0.5; // intérêt réel : temps passé + part lue
      learn(a, eng);
      bump(S.srcs, a.s, eng, a.src); bump(S.folders, a.folder, eng * 0.6, a.folderName);
      const h = new Date(start); S.hours[h.getHours()] += 1; S.wdays[h.getDay()] += 1;
      const dk = dayKey(start); S.days[dk] = (S.days[dk] || 0) + dur / 60000;
      S.hist.unshift({ id: a.id, t: a.t, src: a.src, at: start, dur, depth }); S.hist = S.hist.slice(0, 200);
      if (depth < 0.7 && dur > 12000) S.unfinished[a.id] = { t: a.t, src: a.src, depth, at: start }; else delete S.unfinished[a.id];
      save();
    },
    signal(a, kind) { if (S.paused || !a) return; const w = { save: 2.5, note: 3, later: 1.5, follow: 2, hide: -2 }[kind] || 1; learn(a, w); if (a.s) bump(S.srcs, a.s, w, a.src); save(); },
    listen(meta, sec) { if (S.paused || !meta || sec < 5) return; S.listen += sec; topicsOf(meta.t + ' ' + (meta.pod || ''), meta.genre ? [meta.genre] : []).forEach(tp => bump(S.topics, tp.k, sec / 300, tp.label)); const dk = dayKey(Date.now()); S.days[dk] = (S.days[dk] || 0) + sec / 60; S.hours[new Date().getHours()] += sec / 600; save(); },
    mute(k) { S.muted = S.muted.includes(k) ? S.muted.filter(x => x !== k) : [...S.muted, k]; S.boosted = S.boosted.filter(x => x !== k); save(); },
    boost(k) { S.boosted = S.boosted.includes(k) ? S.boosted.filter(x => x !== k) : [...S.boosted, k]; S.muted = S.muted.filter(x => x !== k); save(); },
    forget(k) { delete S.topics[k]; delete S.names[k]; S.muted = S.muted.filter(x => x !== k); S.boosted = S.boosted.filter(x => x !== k); save(); },
    dropUnfinished(id) { delete S.unfinished[id]; save(); },
    pause(v) { S.paused = !!v; save(); },
    reset() { const keep = { lastVisit: S.lastVisit, prevVisit: S.prevVisit }; S = Object.assign(blank(), keep); save(); },
    state() { return S; },
    // Classement « Pour vous » : fraîcheur × affinité (sujets, source, dossier), diversité des sources
    rank(arts, opt) {
      opt = opt || {}; const now = Date.now(), read = opt.read || {};
      const tw = {}; let tmax = 0; Object.keys(S.topics).forEach(k => { const v = decay(S.topics[k].w, S.topics[k].last, now); tw[k] = v; tmax = Math.max(tmax, v); });
      const sq = (x) => 1 - Math.exp(-x / 3);
      const scored = arts.map(a => {
        const tps = a.topics || topicsOf(a.t, a.cats); let aff = 0, best = null, bestV = 0, muted = false, boosted = false;
        tps.forEach(tp => { const v = (tw[tp.k] || 0) * Math.min(tp.w, 3) / 2; aff += v; if (v > bestV) { bestV = v; best = tp; } if (S.muted.includes(tp.k)) muted = true; if (S.boosted.includes(tp.k)) { boosted = true; if (!best || bestV < 1) { best = tp; bestV = 1; } } });
        const s = S.srcs[a.s], f = S.folders[a.folder];
        const sa = s ? sq(decay(s.w, s.last, now)) : 0, fa = f ? sq(decay(f.w, f.last, now)) : 0;
        let nm = null, nmV = 0; tps.forEach(tp => { const n = tp.ent && S.names[tp.k]; if (n) { const v = decay(n.w, n.last, now); if (v > nmV) { nmV = v; nm = n.label || tp.label; } } });
        const au = authKey(a), an = au && S.authors[au.k + '|' + (a.s || '')], auV = an ? Math.max(0, decay(an.w, an.last, now)) : 0;
        const rec = Math.pow(0.5, a.h / (opt.halfLife || 30));
        let score = rec * (0.3 + 1.1 * sq(Math.max(0, aff)) + 0.7 * sq(nmV) + 0.8 * sq(auV) + 0.45 * sa + 0.25 * fa + (boosted ? 0.8 : 0));
        if (aff < 0) score *= 0.5; if (muted) score *= 0.08; if (read[a.id]) score *= 0.15;
        let why = Object.keys(S.topics).length ? 'Pour élargir vos lectures' : 'Pour commencer · récent dans vos sources';
        if (auV > 1) why = 'Vous lisez souvent ' + an.label;
        else if (nmV > 1) why = 'Vous suivez « ' + nm + ' »';
        else if (best && bestV > 0.4) why = 'Parce que vous lisez « ' + (S.topics[best.k] ? S.topics[best.k].label || best.label : best.label) + ' »';
        else if (sa > 0.35) why = 'Une source que vous lisez souvent';
        else if (fa > 0.35) why = 'Dans un dossier que vous consultez';
        return { a, score, why, top: best };
      }).sort((x, y) => y.score - x.score);
      const per = {}, out = [];
      for (const r of scored) { if (out.length >= (opt.limit || 12)) break; per[r.a.s] = (per[r.a.s] || 0) + 1; if (per[r.a.s] > (opt.perSource || 2)) continue; out.push(r); }
      return out;
    },
    // Messages du compagnon : ton calme, factuel, jamais culpabilisant
    companion(arts) {
      const now = Date.now(), hr = new Date().getHours(), out = [];
      const greet = hr < 5 ? 'Bonne nuit' : hr < 12 ? 'Bonjour' : hr < 18 ? 'Bon après-midi' : 'Bonsoir';
      const tw = Object.keys(S.topics).map(k => ({ k, label: S.topics[k].label || k, v: decay(S.topics[k].w, S.topics[k].last, now) })).filter(x => !S.muted.includes(x.k)).sort((a, b) => b.v - a.v);
      const mine = new Set(tw.slice(0, 8).map(x => x.k));
      // Série de jours de lecture
      let streak = 0; for (let i = 0; i < 365; i++) { const k = dayKey(now - i * 864e5); if (S.days[k] > 0.3) streak++; else if (i > 0) break; }
      const since = S.prevVisit || (now - 24 * 3600e3);
      const fresh = arts.filter(a => a.date > since);
      const freshMine = fresh.filter(a => (a.topics || []).some(t => mine.has(t.k)));
      if (S.prevVisit && fresh.length) out.push({ kind: 'since', text: `Depuis votre dernière visite : ${fresh.length} nouvel${fresh.length > 1 ? 's articles' : ' article'}` + (freshMine.length ? `, dont ${freshMine.length} sur vos sujets.` : '.') });
      // Sujet qui monte (≥3 articles, ≥2 sources, 24 h)
      const buckets = {}; arts.filter(a => a.h < 24).forEach(a => (a.topics || []).forEach(t => { if (t.w < 1.5) return; const b = buckets[t.k] || (buckets[t.k] = { label: t.label, n: 0, src: new Set(), ids: [] }); b.n++; b.src.add(a.s); b.ids.push(a.id); }));
      const rising = Object.keys(buckets).map(k => ({ k, ...buckets[k], mine: mine.has(k) })).filter(b => b.n >= 3 && b.src.size >= 2 && !S.muted.includes(b.k)).sort((a, b) => (b.mine - a.mine) || (b.n - a.n))[0];
      if (rising) out.push({ kind: 'rising', topic: rising.k, text: `« ${rising.label} » revient dans ${rising.n} articles de ${rising.src.size} sources depuis hier.` + (rising.mine ? ' Vous suivez ce sujet.' : '') });
      if (streak >= 2) out.push({ kind: 'streak', text: `${streak} jours de lecture d'affilée.` });
      const totalH = S.hours.reduce((x, y) => x + y, 0);
      if (totalH >= 6) { const peak = S.hours.indexOf(Math.max(...S.hours)); out.push({ kind: 'habit', text: `Vous lisez surtout vers ${peak} h.` + (Math.abs(peak - hr) <= 1 ? ' C’est le moment.' : '') }); }
      const wk = (off) => { let m = 0; for (let i = 0; i < 7; i++) m += S.days[dayKey(now - (i + off) * 864e5)] || 0; return m; };
      const w0 = wk(0), w1 = wk(7);
      const unf = Object.keys(S.unfinished).map(id => ({ id, ...S.unfinished[id] })).sort((a, b) => b.at - a.at);
      return { greet, lines: out, streak, weekMin: Math.round(w0), lastWeekMin: Math.round(w1), topTopics: tw.slice(0, 5), unfinished: unf.slice(0, 3), isNew: !Object.keys(S.topics).length };
    },
    profile() {
      const now = Date.now();
      const tl = Object.keys(S.topics).map(k => ({ k, label: S.topics[k].label || k, v: decay(S.topics[k].w, S.topics[k].last, now), n: S.topics[k].n, first: S.topics[k].first, muted: S.muted.includes(k), boosted: S.boosted.includes(k) })).filter(x => x.v > 0.05 || x.muted || x.boosted).sort((a, b) => b.v - a.v);
      const sl = Object.keys(S.srcs).map(k => ({ k, label: S.srcs[k].label || k, v: decay(S.srcs[k].w, S.srcs[k].last, now), n: S.srcs[k].n })).sort((a, b) => b.v - a.v);
      const days = []; for (let i = 13; i >= 0; i--) { const t = now - i * 864e5, d = new Date(t); days.push({ k: dayKey(t), min: Math.round(S.days[dayKey(t)] || 0), label: ['D', 'L', 'M', 'M', 'J', 'V', 'S'][d.getDay()], today: i === 0 }); }
      const totalMin = Math.round(Object.values(S.days).reduce((x, y) => x + y, 0));
      const nl = Object.keys(S.names).map(k => ({ k, label: S.names[k].label || k, v: decay(S.names[k].w, S.names[k].last, now) })).filter(x => x.v > 0.5 && !S.muted.includes(x.k)).sort((a, b) => b.v - a.v);
      const al = Object.keys(S.authors).map(k => ({ k, label: S.authors[k].label, v: decay(S.authors[k].w, S.authors[k].last, now), n: S.authors[k].n })).filter(x => x.v > 0.5).sort((a, b) => b.v - a.v);
      return { names: nl, authors: al, topics: tl, srcs: sl, hours: S.hours.slice(), days, totalMin, articles: S.hist.length, listenMin: Math.round(S.listen / 60), hist: S.hist.slice(0, 20), paused: S.paused, since: S.firstSeen };
    }
  };

  // ── Lecteur : extraction du texte intégral d'un article ──
  const RDMEM = {};
  const JUNK = /^(lire aussi|lire la suite|à lire aussi|a lire aussi|voir aussi|abonnez|inscrivez|newsletter|partager|publicité|suivez-nous|cet article est réservé|pour lire la suite|déjà abonné|read more|sign up|subscribe|advertisement|related:|photo ?:|crédit|©)/i;
  // Ligne de signature (« Le 02 nov. 2026 à 18:45 par X ») : ce n'est pas du texte d'article
  const BYL = (t) => t.length < 110 && /^(le |publié le |mis à jour le )?\d{1,2}(er)? [a-zéûè]+\.? \d{4}\b/i.test(t);
  function extract(html, base) {
    const doc = new DOMParser().parseFromString(String(html).slice(0, 700000), 'text/html');
    doc.querySelectorAll('script,style,noscript,nav,header,footer,aside,form,iframe,svg,button,[role="navigation"],[aria-hidden="true"],.share,.social,.newsletter,.related,.comments,.advert,.ad,.paywall,[class*="share"],[class*="related"],[class*="newsletter"],[class*="promo"],[class*="comment"]').forEach(e => e.remove());
    const sel = ['[itemprop="articleBody"]', 'article .article__content', '.article__content', '.article-body', '.article__body', '.entry-content', '.post-content', '.story-body', 'article', 'main'];
    let root = null;
    for (const s of sel) { const c = [...doc.querySelectorAll(s)].slice(0, 12); c.forEach(e => { const n = e.getElementsByTagName('p').length; if (n >= 3 && (!root || e.textContent.length > root.textContent.length * 1.2)) root = e; }); if (root) break; }
    if (!root) { const sc = new Map(); let best = 0; doc.querySelectorAll('p').forEach(p => { const d = p.parentElement; if (!d) return; const v = (sc.get(d) || 0) + Math.min(600, p.textContent.length); sc.set(d, v); if (v > best) { best = v; root = d; } }); }
    if (!root) return null;
    const abs = (u) => { try { return new URL(u, base).href; } catch (e) { return ''; } };
    const blocks = [], seen = new Set(); let words = 0;
    root.querySelectorAll('p,h2,h3,blockquote,li,img,figure img').forEach(el => {
      const n = el.nodeName;
      if (n === 'IMG') { const s = abs(el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || pickSrcset(el.getAttribute('srcset') || el.getAttribute('data-srcset')) || el.getAttribute('src') || ''); const w = +el.getAttribute('width') || 999;
        if (s && /^https?:/.test(s) && w > 200 && !/logo|avatar|icon|pixel|sprite|\.svg/i.test(s) && !seen.has(s)) { seen.add(s); blocks.push({ k: 'img', src: s }); } return; }
      if (n === 'P' && el.closest('blockquote,li')) return;
      const t = el.textContent.replace(/\s+/g, ' ').trim();
      if (!t || seen.has(t) || JUNK.test(t) || BYL(t)) return;
      if (n === 'P' && t.length < 30 && !/[.!?»]$/.test(t)) return;
      if (n === 'LI' && (t.length < 20 || el.querySelector('a') && el.textContent.trim() === el.querySelector('a').textContent.trim())) return;
      seen.add(t); words += t.split(' ').length;
      blocks.push({ k: n === 'P' ? 'p' : n === 'BLOCKQUOTE' ? 'q' : n === 'LI' ? 'li' : 'h', t });
    });
    if (words < 120) return null;
    return { blocks: blocks.slice(0, 160), words, min: Math.max(1, Math.round(words / 230)) };
  }
  const STOPH = /^(à voir (aussi|également)|a voir|lire aussi|à lire aussi|sur le même (sujet|thème)|les plus lus|les plus populaires|dans la même rubrique|vous aimerez aussi|nos (dernières|derniers)|newsletter|commentaires?|réagir|contenus? (sponsorisés?|partenaires?)|more from|related|recommended|read next|most (read|popular)|popular|sponsored|you may also like|sur le même thème|dernières (infos|actualités))/i;
  const CONSENT = /cookie|consentement|nos partenaires|\d+ partenaires|données personnelles|traitements? de données|identifiant est reconnu|offre n.est pas expirée|accepter les|politique de confidentialité|publicité personnalisée|sans cookie|déjà abonné|abonnez-vous|réservé aux abonnés|privacy policy|we use cookies|accéder gratuitement|temps de lecture|rejoignez notre communauté|en vous abonnant|créez votre compte|connectez-vous|s'inscrire|télécharger l'application|pour soutenir|de vos avantages|soutenez|faites un don/i;
  const dense = (t) => { const w = t.split(' '); return w.length >= 3 && t.length / w.length < 11; };
  function fromMd(md, title) {
    const ft = title ? fold(String(title)).replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40) : '';
    md = String(md || ''); const i = md.indexOf('Markdown Content:'); if (i >= 0) md = md.slice(i + 17);
    const clean = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]{1,3}([^*_`]+)[*_`]{1,3}/g, '$1').replace(/\s+/g, ' ').trim();
    const blocks = [], seen = new Set(); let words = 0, started = false, stopped = false, cons = 0;
    md.split(/\n\s*\n/).forEach(chunk => {
      const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean);
      lines.forEach(l => {
        if (stopped || /^(=+|-+|\*+)$/.test(l) || /^\|/.test(l)) return;
        const im = l.match(/^!\[[^\]]*\]\((https?:[^)\s]+)/);
        if (im) { if (started && !/logo|avatar|icon|pixel|sprite|\.svg/i.test(im[1]) && !seen.has(im[1])) { seen.add(im[1]); blocks.push({ k: 'img', src: im[1] }); } return; }
        let k = 'p', t = l;
        if (/^#{1,6}\s/.test(l)) { k = 'h'; t = l.replace(/^#+\s*/, ''); }
        else if (/^>\s?/.test(l)) { k = 'q'; t = l.replace(/^>\s?/, ''); }
        else if (/^([-*+]|\d+\.)\s+/.test(l)) { k = 'li'; t = l.replace(/^([-*+]|\d+\.)\s+/, ''); }
        const linkOnly = /^\[[^\]]*\]\([^)]*\)$/.test(t.replace(/^[-*]\s*/, ''));
        t = clean(t);
        if (!t || linkOnly || seen.has(t) || JUNK.test(t) || BYL(t)) return;
        if (k === 'p' && t.length < 40 && !/[.!?»"]$/.test(t)) return;
        if (k === 'li' && t.length < 25) return;
        if (CONSENT.test(t)) { if (started && ++cons >= 2) stopped = true; return; }
        cons = 0;
        if (k === 'h' && started && STOPH.test(t)) { stopped = true; return; }
        if (k === 'h' && ft && fold(t).replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40) === ft) { blocks.length = 0; words = 0; started = true; return; }
        if (k === 'h' && (t.length < 4 || t.length > 160)) return;
        if (k !== 'h' && !dense(t) && t.length > 20) return;
        if (k === 'p' && t.length > 60) started = true;
        if (!started && k !== 'p') return;
        seen.add(t); words += t.split(' ').length; blocks.push({ k, t });
      });
    });
    while (blocks.length && blocks[blocks.length - 1].k !== 'p') blocks.pop();
    if (words < 120) return null;
    return { blocks: blocks.slice(0, 180), words, min: Math.max(1, Math.round(words / 230)) };
  }
  async function readArticle(url, title) {
    if (!url || !/^https?:/.test(url)) throw new Error('Pas de lien vers l’article.');
    const key = 'ce-rd5-' + hash(url);
    if (RDMEM[key]) return RDMEM[key];
    const c = LS.get(key, null); if (c) return (RDMEM[key] = c);
    let r = null;
    let jw = 8000; const jina = async (h) => { try { const res = await jfetch(url, h, 15000, jw); jw = 2500; return res && res.ok ? fromMd(await res.text(), title) : null; } catch (e) { return null; } };
    r = await jina({ 'X-Return-Format': 'markdown', 'X-Remove-Selector': 'header, footer, nav, aside, form, #didomi-host' });
    if (!r) r = await jina(Object.assign({ 'X-Return-Format': 'markdown', 'X-Remove-Selector': 'header, footer, nav, aside, form, #didomi-host, [id*=consent], [class*=consent]' }, GBOT));
    if (!r) r = await jina({ 'X-Return-Format': 'markdown' });
    if (!r) {
      let html = null; try { html = await fetchText(url, { timeout: 9000, accept: (t) => t && t.length > 3000 && /<p[\s>]/i.test(t) }); } catch (e) {}
      if (!html) throw new Error('Le site n’a pas répondu');
      r = extract(html, url);
    }
    if (!r) throw new Error('Texte introuvable sur la page (article payant ou page dynamique).');
    RDMEM[key] = r; LS.set(key, r);
    return r;
  }

  window.CarnetEngine = { freeSpace, hash, domainOf, logo, logoFallback, strip, fetchText, readArticle, loadFeed, primeFeed, cached, enrichImages, discoverImage, itunes, parse, ogImage, hiRes, getProxy, setProxy, companion: T };
})();
