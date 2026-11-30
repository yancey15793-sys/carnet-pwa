/* Carnet — Feed Resolver : découverte, récupération, validation, normalisation et suivi des flux RSS/Atom publics.
   Couche invisible : l'interface appelle FeedResolver.resolveFeed(url) et reçoit un résultat normalisé.
   Ne contourne ni authentification, ni paywall, ni restriction explicite ; privilégie les flux publiquement exposés.
   Diagnostics développeur : localStorage['ce-resolver-debug'] = '1'  ou  FeedResolver.debug('exemple.fr') dans la console. */
(function (root) {
  'use strict';
  if (root.FeedResolver) return;

  const now = () => Date.now();
  const delay = (ms) => new Promise(r => setTimeout(r, Math.max(0, ms)));
  const hash = (s) => { let h = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const E = (kind, message, extra) => Object.assign(new Error(message || kind), { kind }, extra || {});
  const safeUrl = (u) => { try { const x = new URL(u); return x.origin + x.pathname; } catch (e) { return ''; } };
  const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (e) { return ''; } };
  const lowerKeys = (o) => { const r = {}; Object.keys(o || {}).forEach(k => { r[k.toLowerCase()] = o[k]; }); return r; };
  const ACCEPT_FEED = 'application/rss+xml, application/atom+xml, application/rdf+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5';

  // ── Configuration (tout est surchargeable par resolveFeed(url, options) ou FeedResolver.configure) ──
  const DEFAULTS = {
    requestTimeout: 8000,          // par requête
    totalTimeout: 30000,           // budget total d'une résolution
    maxRedirects: 5,
    maxCandidates: 6,              // liens <link rel="alternate"> / <a> évalués au maximum
    maxConventional: 12,
    retries: 2,                    // tentatives supplémentaires sur erreur temporaire (timeout, réseau, 429, 5xx)
    backoffBase: 400, backoffMax: 5000,
    userAgent: 'auto',             // profil transmis au relais serveur : 'auto' (Briefeed puis navigateur) | 'rss' | 'browser'
    enableHtmlDiscovery: true, enableAnchorDiscovery: true, enableConventionalDiscovery: true,
    respectRobots: true, robotsAgents: ['briefeed', 'carnet'],
    enableDiagnostics: false,
    conventionalPaths: ['/feed', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/atom', '/index.xml', '/news/rss', '/news/feed', '/articles/rss', '/?feed=rss2'],
    weights: { validFeed: 40, htmlLink: 20, direct: 20, anchor: 5, contentType: 15, urlHint: 10, manyItems: 10, title: 5, sameSite: 3, html: -30, interstitial: -50, empty: -50, httpError: -100, comments: -25, malformed: -10 },
    rate: { perDomain: 12, perDomainWindow: 15000, global: 80, globalWindow: 60000, concurrency: 4 },
    rateLimit: true,               // false pour désactiver, objet {perDomain,…} pour un limiteur dédié
    transport: null,               // injection (tests) : async (url, {headers, timeout}) → {status, headers, text, url}
    store: null, sleep: null
  };
  let CONFIG = JSON.parse(JSON.stringify(Object.assign({}, DEFAULTS, { transport: undefined, store: undefined, sleep: undefined })));
  function opts(o) {
    o = o || {};
    const x = Object.assign({}, CONFIG, o);
    x.weights = Object.assign({}, CONFIG.weights, o.weights || {});
    x.rate = Object.assign({}, CONFIG.rate, o.rate || {});
    x.sleep = o.sleep || delay;
    return x;
  }

  // ── Stockage (localStorage par défaut, injectable) ──
  const lsStore = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* quota */ } }
  };
  const memStore = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), set: (k, v) => m.set(k, v) }; };

  // ── Observabilité : événements techniques, sans données personnelles (URL sans paramètres) ──
  const EV = [], LIS = new Set();
  const debugOn = () => { try { return CONFIG.enableDiagnostics || localStorage.getItem('ce-resolver-debug') === '1'; } catch (e) { return !!CONFIG.enableDiagnostics; } };
  function emit(name, data) {
    const e = Object.assign({ name, at: now() }, data || {});
    EV.push(e); if (EV.length > 300) EV.shift();
    LIS.forEach(f => { try { f(e); } catch (x) {} });
    if (debugOn()) console.debug('[FeedResolver]', name, data || '');
  }

  // ═══ SÉCURITÉ — garde SSRF (le contrôle DNS réel est fait côté serveur, voir worker-feed-resolver.js) ═══
  const PORTS = ['', '80', '443', '8080', '8443'];
  const BAD_NAMES = /^(localhost|metadata|metadata\.google\.internal|metadata\.azure\.internal|instance-data|kubernetes|kubernetes\.default)$|\.(localhost|local|internal|intranet|lan|home|corp|home\.arpa)$/i;
  function v4blocked(ip) {
    const p = ip.split('.').map(Number);
    if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = p;
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100)
      || (a === 203 && b === 0 && c === 113) || a >= 224;
  }
  function v6blocked(h) {
    h = h.replace(/^\[|\]$/g, '').toLowerCase();
    if (h === '::' || h === '::1') return true;
    let m = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); if (m) return v4blocked(m[1]);
    m = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (m) { const x = parseInt(m[1], 16), y = parseInt(m[2], 16); return v4blocked([x >> 8, x & 255, y >> 8, y & 255].join('.')); }
    return /^(fc|fd)/.test(h) || /^fe[89ab]/.test(h) || /^ff/.test(h) || /^64:ff9b:/.test(h) || /^::/.test(h) || /^2001:0?db8:/.test(h);
  }
  function hostBlocked(host) {
    host = String(host || '').toLowerCase().replace(/\.$/, '');
    if (!host) return 'empty_host';
    if (host[0] === '[') return v6blocked(host) ? 'private_ipv6' : null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return v4blocked(host) ? 'private_ipv4' : null;
    if (/^[\d.]+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return 'numeric_host';
    if (BAD_NAMES.test(host)) return 'internal_name';
    if (!host.includes('.')) return 'single_label_host';
    return null;
  }
  function checkUrl(url) {
    let u; try { u = new URL(url); } catch (e) { return { ok: false, reason: 'invalid_url' }; }
    if (!/^https?:$/.test(u.protocol)) return { ok: false, reason: 'scheme_not_allowed' };
    if (u.username || u.password) return { ok: false, reason: 'credentials_in_url' };
    if (!PORTS.includes(u.port)) return { ok: false, reason: 'port_not_allowed' };
    const r = hostBlocked(u.hostname);
    return r ? { ok: false, reason: r } : { ok: true, url: u.href };
  }
  function normalizeInput(input) {
    let s = String(input || '').trim().replace(/\s+/g, '');
    if (!s) return null;
    s = s.replace(/^feed:(\/\/)?(?=https?:)/i, '').replace(/^feed:\/\//i, 'https://');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
    try { return new URL(s).href; } catch (e) { return null; }
  }

  // ═══ RATE LIMITING — par domaine, global, et requêtes simultanées ═══
  function makeLimiter(cfg) {
    cfg = Object.assign({}, DEFAULTS.rate, cfg || {});
    const dom = new Map(), glob = []; let active = 0;
    const prune = (arr, w, t) => { while (arr.length && t - arr[0] > w) arr.shift(); };
    return {
      async acquire(domain, deadline) {
        for (;;) {
          const t = now(), d = dom.get(domain) || [];
          prune(d, cfg.perDomainWindow, t); prune(glob, cfg.globalWindow, t);
          if (active < cfg.concurrency && d.length < cfg.perDomain && glob.length < cfg.global) {
            d.push(t); dom.set(domain, d); glob.push(t); active++;
            let done = false; return () => { if (!done) { done = true; active--; } };
          }
          if (t + 60 > deadline) throw E('rate_limited', 'Limite de requêtes atteinte pour ' + domain);
          await delay(Math.min(250, deadline - t));
        }
      },
      stats: () => ({ active, global: glob.length, domains: dom.size })
    };
  }
  const GLOBAL_LIMITER = makeLimiter(CONFIG.rate);

  // ═══ HTTP FETCHER — transports (relais serveur > direct > relais publics), timeouts, redirections, retry ═══
  const proxySetting = () => { try { return (root.CarnetEngine && root.CarnetEngine.getProxy && root.CarnetEngine.getProxy()) || ''; } catch (e) { return ''; } };
  const isFlare = (p) => /\/v1\/?$/.test(p);
  const headersObj = (r) => { const o = {}; try { r.headers.forEach((v, k) => { o[k.toLowerCase()] = v; }); } catch (e) {} return o; };
  const race = (p, T) => Promise.race([p, delay(T).then(() => { throw E('timeout', 'Délai dépassé (' + T + ' ms)'); })]);
  async function fetchT(url, init, T) {
    const ctl = new AbortController(), id = setTimeout(() => ctl.abort(), T);
    try { return await fetch(url, Object.assign({}, init, { signal: ctl.signal })); }
    catch (e) { throw e && e.name === 'AbortError' ? E('timeout', 'Délai dépassé (' + T + ' ms)') : E('network', (e && e.message) || 'Erreur réseau'); }
    finally { clearTimeout(id); }
  }
  const TRANSPORTS = {
    // Relais personnel (worker-feed-resolver.js) : expose statut, URL finale, ETag, Last-Modified ; applique User-Agent et SSRF serveur
    async worker(url, h, T) {
      const P = proxySetting();
      const target = P.includes('{url}') ? P.replace('{url}', encodeURIComponent(url)) : P + encodeURIComponent(url);
      const r = await fetchT(target, { headers: h }, T + 3000);
      const H = headersObj(r);
      if (H['x-carnet-error'] && !H['x-carnet-status']) throw E(H['x-carnet-error'], 'Relais : ' + H['x-carnet-error'], { status: r.status, retryAfter: H['retry-after'] });
      return { status: +(H['x-carnet-status'] || r.status), headers: H, text: r.status === 304 ? '' : await r.text(), url: H['x-carnet-final-url'] || url, redirects: +(H['x-carnet-redirects'] || 0), via: 'worker' };
    },
    async flaresolverr(url, h, T) {
      const P = proxySetting(), mt = Math.max(15000, T);
      const r = await fetchT(P, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: 'request.get', url, maxTimeout: mt }) }, mt + 5000);
      const j = await r.json(), s = j && j.solution;
      if (!s) throw E('network', (j && j.message) || 'FlareSolverr sans réponse');
      return { status: s.status || 200, headers: lowerKeys(s.headers), text: s.response || '', url: s.url || url, via: 'flaresolverr' };
    },
    async direct(url, h, T) {
      const r = await fetchT(url, { headers: { Accept: h.Accept }, redirect: 'follow', credentials: 'omit' }, Math.min(T, 5000));
      return { status: r.status, headers: headersObj(r), text: await r.text(), url: r.url || url, redirected: r.redirected, via: 'direct' };
    },
    // Relais public qui renvoie le statut et le contenu tels quels (seul relais gratuit fiable au 2 nov. 2026)
    async corsdev(url, h, T) {
      const r = await fetchT('https://proxy.cors.dev/?url=' + encodeURIComponent(url), {}, T);
      if (r.status === 429) throw E('network', 'cors.dev 429');
      return { status: r.status, headers: headersObj(r), text: await r.text(), url, via: 'corsdev' };
    },
    async allorigins(url, h, T) {
      const r = await fetchT('https://api.allorigins.win/get?url=' + encodeURIComponent(url), {}, T);
      if (!r.ok) throw E('network', 'allorigins ' + r.status);
      const j = await r.json(), st = (j && j.status) || {};
      if (!st.http_code && !(j && j.contents)) throw E('network', 'allorigins : aucune réponse');
      return { status: st.http_code || 200, headers: { 'content-type': st.content_type || '' }, text: (j && j.contents) || '', url: st.url || url, via: 'allorigins' };
    },
    async corsproxy(url, h, T) {
      const r = await fetchT('https://corsproxy.io/?url=' + encodeURIComponent(url), {}, T);
      return { status: r.status, headers: headersObj(r), text: await r.text(), url, via: 'corsproxy' };
    },
    // Dernier recours : cascade existante du moteur Carnet (statut inconnu, contenu seulement)
    async engine(url, h, T) {
      const CE = root.CarnetEngine; if (!CE || !CE.fetchText) throw E('network', 'Aucun relais disponible');
      const t = await race(CE.fetchText(url, { direct: false, timeout: Math.min(T, 7000), accept: (x) => !!x && x.length > 0 }), T * 2);
      return { status: 200, headers: {}, text: t, url, via: 'relay', statusUnknown: true };
    }
  };
  const WINS = lsStore.get('ce-rsv-wins', {});
  function chainFor(url, o2) {
    const P = proxySetting(), list = [];
    if (o2.only === 'worker') return P && !isFlare(P) ? ['worker'] : [];
    if (P) list.push(isFlare(P) ? 'flaresolverr' : 'worker');
    list.push('direct', 'corsdev', 'allorigins');
    if (o2.primary) list.push('engine');
    const w = WINS[hostOf(url)];
    return w && list.includes(w) ? [w, ...list.filter(x => x !== w)] : list;
  }
  async function send(ctx, url, o2) {
    const o = ctx.o, left = ctx.deadline - now();
    if (left <= 50) throw E('timeout', 'Budget de résolution épuisé');
    const T = Math.min(o.requestTimeout, left);
    const release = ctx.limiter ? await ctx.limiter.acquire(hostOf(url), ctx.deadline) : () => {};
    try {
      const h = Object.assign({ Accept: o2.accept || ACCEPT_FEED, 'X-Carnet-UA-Profile': o.userAgent }, o2.headers || {});
      if (o.transport) { const r = await race(Promise.resolve(o.transport(url, { headers: h, timeout: T })), T); return Object.assign({ via: 'custom' }, r, { headers: lowerKeys(r.headers) }); }
      const chain = chainFor(url, o2); let last = null, refused = null;
      for (let i = 0; i < chain.length; i++) {
        if (ctx.deadline - now() <= 50) break;
        try {
          const r = await TRANSPORTS[chain[i]](url, h, Math.min(T, ctx.deadline - now()));
          // Refus explicite (403/406) : on tente le transport suivant, qui présente un autre client
          if ((r.status === 403 || r.status === 406) && i < chain.length - 1) { refused = refused || r; continue; }
          if (r.status < 500) { WINS[hostOf(url)] = chain[i]; lsStore.set('ce-rsv-wins', WINS); }
          return r;
        } catch (e) { last = e; if (e.kind === 'ssrf') throw E('blocked', 'Adresse refusée par le relais'); }
      }
      if (refused) return refused;
      throw last || E('network', 'Aucun transport disponible');
    } finally { release(); }
  }
  async function follow(ctx, url, o2) {
    let cur = url, hops = 0; const seen = new Set([url]);
    for (;;) {
      const r = await send(ctx, cur, o2);
      const loc = r.headers && r.headers.location;
      if (r.status >= 300 && r.status < 400 && r.status !== 304 && loc) {
        if (++hops > ctx.o.maxRedirects) throw E('too_many_redirects', 'Plus de ' + ctx.o.maxRedirects + ' redirections');
        let next; try { next = new URL(loc, cur).href; } catch (e) { throw E('bad_redirect', 'Redirection invalide'); }
        if (seen.has(next)) throw E('redirect_loop', 'Boucle de redirection');
        const g = checkUrl(next); if (!g.ok) throw E('blocked', 'Redirection vers une adresse interne refusée (' + g.reason + ')');
        seen.add(next); cur = next; continue;
      }
      r.finalUrl = r.url || cur; r.redirects = hops + (r.redirects || 0);
      r.redirected = !!(r.redirected || r.redirects > 0 || r.finalUrl !== url);
      return r;
    }
  }
  const RETRYABLE = new Set(['timeout', 'network', 'rate_limited']);
  async function request(ctx, url, o2) {
    const max = o2.retries == null ? ctx.o.retries : o2.retries; let n = 0;
    for (;;) {
      let r = null, err = null;
      try { r = await follow(ctx, url, o2); } catch (e) { err = e; }
      const retry = n < max && ctx.deadline - now() > 300 && (err ? RETRYABLE.has(err.kind) : (r.status === 429 || r.status >= 500));
      if (!retry) { if (err) throw err; return r; }
      const ra = parseFloat((r && r.headers && r.headers['retry-after']) || (err && err.retryAfter));
      const ms = !isNaN(ra) ? Math.min(ra * 1000, ctx.o.backoffMax) : Math.min(ctx.o.backoffBase * Math.pow(3, n), ctx.o.backoffMax) * (0.75 + Math.random() * 0.5);
      emit('feed_fetch_retry', { url: safeUrl(url), attempt: n + 2, reason: err ? err.kind : 'http_' + r.status });
      await ctx.o.sleep(Math.min(ms, Math.max(0, ctx.deadline - now() - 200)));
      n++;
    }
  }
  const errorKind = (status) => status === 429 ? 'http_429' : status >= 500 ? 'http_5xx' : status >= 400 ? 'http_4xx' : null;

  // ═══ VALIDATOR — RSS 2.0, RSS 1.0/RDF, Atom ; détection CMP / anti-adblock / challenge ═══
  const CMP_VENDORS = /\b(onetrust|optanon|didomi|quantcast|usercentrics|cookiebot|consentmanager|sourcepoint|trustarc|axeptio|sirdata|iubenda|cookieyes|complianz|termly|__tcfapi)\b/i;
  const VENDOR_NAME = { optanon: 'OneTrust', onetrust: 'OneTrust', didomi: 'Didomi', quantcast: 'Quantcast', usercentrics: 'Usercentrics', cookiebot: 'Cookiebot', consentmanager: 'consentmanager', sourcepoint: 'Sourcepoint', trustarc: 'TrustArc', axeptio: 'Axeptio', sirdata: 'Sirdata', iubenda: 'iubenda', cookieyes: 'CookieYes', complianz: 'Complianz', termly: 'Termly', __tcfapi: 'TCF (CMP générique)' };
  const CMP_GENERIC = /cookie[\s_-]?consent|consent[\s_-]?management|gdpr[\s_-]?consent|\bcmp\b/i;
  const CMP_WALL = /(accepter (et fermer|et continuer|tout|les cookies)|tout accepter|continuer sans accepter|we value your privacy|nous (respectons|nous soucions de) votre vie privée|gérer (mes|vos) (choix|préférences|cookies)|paramétrer (les )?cookies|accept all cookies|before you continue|avant de continuer)/i;
  const ADB_WALL = /(adblock|ad[\s-]?blocker|bloqueurs? de pub(licités?)?|désactive[rz]? (votre|ton|le) bloqueur|disable your ad ?blocker|turn off your ad ?blocker|whitelist (our|this) (site|website)|ajoutez[- ]nous à (votre )?liste blanche)/i;
  const CHALLENGE = /requires javascript|enable javascript|just a moment|cf-chl|challenge-platform|checking your browser|ddos-guard|captcha/i;
  function classifyHtml(text) {
    const s = String(text || '').slice(0, 400000);
    const visible = s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const vm = s.match(CMP_VENDORS);
    const cmp = !!vm || CMP_GENERIC.test(s) || CMP_WALL.test(visible);
    const challenge = CHALLENGE.test(s.slice(0, 8000));
    const adb = ADB_WALL.test(visible);
    return {
      kind: challenge || adb ? 'HTML_INTERSTITIAL' : cmp ? 'CONSENT_PAGE' : 'HTML',
      cmpDetected: cmp, cmpVendor: vm ? (VENDOR_NAME[vm[1].toLowerCase()] || vm[1]) : null,
      antiAdblockDetected: adb, challengeDetected: challenge,
      interstitialType: challenge ? 'challenge' : adb ? 'anti_adblock' : null, textLength: visible.length
    };
  }
  function rootName(t) {
    const s = t.slice(0, 8000).replace(/^\uFEFF/, '').replace(/^\s*(?:(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>)\s*)*/i, '');
    const m = s.match(/^<([A-Za-z_][\w:.-]*)/);
    return m ? m[1].toLowerCase() : null;
  }
  const decodeEnt = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
  const textOf = (m) => m ? decodeEnt(String(m[1]).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  const count = (t, re) => (t.match(re) || []).length;
  function validateFeed(resp) {
    resp = resp || {};
    const H = lowerKeys(resp.headers || {}), ct = String(H['content-type'] || resp.contentType || '').toLowerCase();
    const v = { valid: false, kind: 'UNKNOWN', format: null, version: null, title: '', description: '', language: '', itemCount: 0, contentType: ct,
      contentTypeOk: /(rss|atom|rdf)\+xml|[/+]xml\b/.test(ct), warnings: [], cmpDetected: false, cmpVendor: null, antiAdblockDetected: false, challengeDetected: false };
    if (resp.status >= 400) { v.kind = 'HTTP_ERROR'; return v; }
    const t = String(resp.text || '').replace(/^\uFEFF/, '').trim();
    if (t.length < 20) { v.kind = 'EMPTY'; return v; }
    const head = t.slice(0, 8000), rn = rootName(head);
    if (rn === 'html' || (!rn && /<html[\s>]|<!doctype html/i.test(head))) { Object.assign(v, classifyHtml(t)); delete v.textLength; return v; }
    if (!rn) { v.kind = 'NOT_XML'; return v; }
    if (rn === 'rss' || /:rss$/.test(rn)) {
      v.format = 'rss'; v.version = (head.match(/<rss[^>]*\bversion\s*=\s*["']([^"']+)/i) || [])[1] || null;
      if (!/<channel[\s>]/i.test(t)) { v.kind = 'INVALID_FEED'; v.warnings.push('NO_CHANNEL'); return v; }
      v.itemCount = count(t, /<item[\s>]/gi);
    } else if (rn === 'rdf:rdf' || /(^|:)rdf$/.test(rn)) {
      v.format = 'rdf'; v.version = '1.0'; v.itemCount = count(t, /<(?:\w+:)?item[\s>]/gi);
    } else if (rn === 'feed' || /:feed$/.test(rn)) {
      v.format = 'atom';
      v.version = /xmlns(?::\w+)?\s*=\s*["']http:\/\/www\.w3\.org\/2005\/Atom/i.test(head) ? '1.0' : /purl\.org\/atom\/ns#/i.test(head) ? '0.3' : null;
      if (!v.version) v.warnings.push('ATOM_NAMESPACE_MISSING');
      v.itemCount = count(t, /<(?:\w+:)?entry[\s>]/gi);
    } else { v.kind = 'XML_OTHER'; v.rootElement = rn; return v; }
    const cut = t.search(v.format === 'atom' ? /<(?:\w+:)?entry[\s>]/i : /<(?:\w+:)?item[\s>]/i);
    const hs = cut > 0 ? t.slice(0, cut) : t.slice(0, 20000);
    v.title = textOf(hs.match(/<(?:\w+:)?title\b[^>]*>([\s\S]*?)<\/(?:\w+:)?title>/i));
    v.description = textOf(hs.match(v.format === 'atom' ? /<(?:\w+:)?subtitle\b[^>]*>([\s\S]*?)<\/(?:\w+:)?subtitle>/i : /<(?:\w+:)?description\b[^>]*>([\s\S]*?)<\/(?:\w+:)?description>/i));
    v.language = textOf(hs.match(/<(?:dc:)?language\b[^>]*>([\s\S]*?)<\/(?:dc:)?language>/i)) || (head.match(/xml:lang\s*=\s*["']([^"']+)/i) || [])[1] || '';
    let wellFormed = null;
    if (typeof DOMParser !== 'undefined') { try { wellFormed = !new DOMParser().parseFromString(t, 'text/xml').getElementsByTagName('parsererror').length; } catch (e) {} }
    const closed = /<\/(?:\w+:)?(rss|feed|rdf)\s*>\s*$/i.test(t.slice(-300));
    if (wellFormed === false) { if (closed && v.itemCount > 0) v.warnings.push('XML_MALFORMED'); else { v.kind = 'INVALID_XML'; return v; } }
    else if (wellFormed === null && !closed) { v.kind = 'INVALID_XML'; return v; }
    if (!v.itemCount) v.warnings.push('NO_ITEMS');
    if (!v.itemCount && !v.title) { v.kind = 'INVALID_FEED'; return v; }
    if (!v.contentTypeOk) v.warnings.push('CONTENT_TYPE_' + ((ct.split(';')[0] || 'missing').toUpperCase()));
    v.valid = true; v.kind = 'FEED';
    return v;
  }

  // ═══ DISCOVERY — <link rel="alternate">, liens <a> explicites, URL conventionnelles ═══
  const attrsOf = (tag) => { const a = {}; tag.replace(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g, (m, k, _, d, s, u) => { a[k.toLowerCase()] = d != null ? d : s != null ? s : u; return m; }); return a; };
  function baseOf(html, pageUrl) {
    const m = String(html).slice(0, 60000).match(/<base\b[^>]*>/i), b = m && attrsOf(m[0]).href;
    try { return b ? new URL(decodeEnt(b), pageUrl).href : pageUrl; } catch (e) { return pageUrl; }
  }
  function discoverLinks(html, pageUrl) {
    const s = String(html || '').slice(0, 500000), base = baseOf(s, pageUrl), out = [], seen = new Set();
    const re = /<link\b[^>]*>/gi; let m;
    while ((m = re.exec(s))) {
      const a = attrsOf(m[0]), rel = String(a.rel || '').toLowerCase().split(/\s+/), type = String(a.type || '').toLowerCase().trim();
      if (!a.href || !(rel.includes('alternate') || rel.includes('feed'))) continue;
      if (/json/.test(type)) continue;                       // JSON Feed : non géré par le parseur actuel
      const fmt = /atom/.test(type) ? 'atom' : /rdf/.test(type) ? 'rdf' : /rss/.test(type) ? 'rss' : (rel.includes('feed') || (!type && /(rss|atom|feed)/i.test(a.href))) ? 'unknown' : null;
      if (!fmt) continue;
      let url; try { url = new URL(decodeEnt(a.href).trim(), base).href; } catch (e) { continue; }
      if (!/^https?:/.test(url) || seen.has(url)) continue;
      seen.add(url); out.push({ url, href: a.href, type, format: fmt, title: decodeEnt(a.title || '').trim() });
    }
    return out;
  }
  const rootDomain = (h) => h.replace(/^www\./, '').split('.').slice(-2).join('.');
  function discoverAnchors(html, pageUrl, max) {
    const s = String(html || '').slice(0, 600000), base = baseOf(s, pageUrl), out = [], seen = new Set(), rd = rootDomain(hostOf(pageUrl));
    const re = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi; let m;
    while ((m = re.exec(s)) && out.length < (max || 8)) {
      const href = decodeEnt(m[1]).trim();
      if (!/(\/|\.|-|_)(rss|feeds?|atom)\b|\.rss(\?|$)|\/rss\/[^/]+\.xml/i.test(href) || /sitemap|comments?|wp-json|\.(css|js|png|jpe?g|svg)(\?|$)|^mailto:|^javascript:/i.test(href)) continue;
      let url; try { url = new URL(href, base).href; } catch (e) { continue; }
      const h = hostOf(url);
      if (!/^https?:/.test(url) || seen.has(url) || (rootDomain(h) !== rd && !/^feeds?\./.test(h) && !/feedburner|feedpress|substack/.test(h))) continue;
      seen.add(url); out.push(url);
    }
    return out;
  }
  function conventionalCandidates(src, o) {
    const u = new URL(src), out = [], path = u.pathname.replace(/\/+$/, '');
    if (path && !/\.[a-z0-9]{2,5}$/i.test(path)) o.conventionalPaths.slice(0, 4).forEach(p => out.push(u.origin + path + p));
    o.conventionalPaths.forEach(p => out.push(u.origin + p));
    return [...new Set(out)];
  }

  // ── robots.txt (appliqué aux sondages d'URL conventionnelles ; les flux annoncés par le site sont publics par définition) ──
  function robotsAllows(txt, path, agents) {
    agents = agents || DEFAULTS.robotsAgents;
    const groups = []; let cur = null, lastUA = false;
    String(txt || '').split(/\r?\n/).forEach(line => {
      line = line.replace(/#.*/, '').trim(); const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i); if (!m) return;
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'user-agent') { if (!cur || !lastUA) { cur = { ua: [], rules: [] }; groups.push(cur); } cur.ua.push(v.toLowerCase()); lastUA = true; }
      else { lastUA = false; if (cur && (k === 'allow' || k === 'disallow')) cur.rules.push({ allow: k === 'allow', p: v }); }
    });
    let g = groups.filter(x => x.ua.some(u => u !== '*' && agents.some(a => a.includes(u) || u.includes(a))));
    if (!g.length) g = groups.filter(x => x.ua.includes('*'));
    let best = null;
    [].concat(...g.map(x => x.rules)).forEach(r => {
      if (!r.p) return;
      const re = new RegExp('^' + r.p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
      if (re.test(path) && (!best || r.p.length > best.p.length || (r.p.length === best.p.length && r.allow))) best = r;
    });
    return !best || best.allow;
  }
  const ROBOTS = new Map();
  async function robotsOk(ctx, url) {
    if (!ctx.o.respectRobots) return true;
    const u = new URL(url), key = u.origin;
    let txt = ROBOTS.get(key);
    if (txt === undefined) {
      const st = ctx.store.get('ce-robots', {}), c = st[hash(key)];
      if (c && now() - c.at < 864e5) txt = c.txt;
      else {
        const r = await get(ctx, key + '/robots.txt', { accept: 'text/plain, */*;q=0.5', retries: 0 });
        txt = r && !r.error && r.status === 200 && !/<html/i.test(String(r.text).slice(0, 400)) ? String(r.text).slice(0, 50000) : '';
        st[hash(key)] = { at: now(), txt }; ctx.store.set('ce-robots', st);
      }
      ROBOTS.set(key, txt);
    }
    return robotsAllows(txt, u.pathname + u.search, ctx.o.robotsAgents);
  }

  // ═══ SCORING ═══
  function scoreCandidate(c, W) {
    W = Object.assign({}, DEFAULTS.weights, W || {});
    const v = c.v || {};
    if (c.error || !c.status || c.status >= 400) return W.httpError;
    if (v.kind === 'EMPTY') return W.empty;
    let s = 0;
    if (v.valid) s += W.validFeed;
    if (c.method === 'html_link') s += W.htmlLink; else if (c.method === 'direct' && v.valid) s += W.direct; else if (c.method === 'html_anchor') s += W.anchor;
    if (v.valid && v.contentTypeOk) s += W.contentType;
    if (/(\/|\.|-|_|=)(rss2?|feeds?|atom)\b|\.xml(\?|$)/i.test(c.url)) s += W.urlHint;
    if (v.itemCount >= 2) s += W.manyItems;
    if (v.valid && v.title) s += W.title;
    if (v.kind === 'HTML') s += W.html;
    if (v.kind === 'CONSENT_PAGE' || v.kind === 'HTML_INTERSTITIAL') s += W.interstitial;
    if (v.valid && /\bcomment/i.test(String(v.title) + ' ' + c.url)) s += W.comments;
    if ((v.warnings || []).includes('XML_MALFORMED')) s += W.malformed;
    if (c.sourceUrl && v.valid && rootDomain(hostOf(c.url)) === rootDomain(hostOf(c.sourceUrl))) s += W.sameSite;
    return Math.max(-100, Math.min(100, s));
  }

  // ═══ RÉSOLUTION ═══
  function makeCtx(o) {
    return { o, deadline: now() + o.totalTimeout, memo: new Map(), store: o.store || lsStore,
      limiter: o.rateLimit === false ? null : typeof o.rateLimit === 'object' ? makeLimiter(o.rateLimit) : GLOBAL_LIMITER,
      D: { input: '', attemptedUrls: [], httpErrors: [], candidates: [], htmlLinks: [], skipped: [], page: null }, flags: {}, warnings: [] };
  }
  function get(ctx, url, o2) {
    const key = url + '|' + ((o2 && o2.accept) || '');
    if (ctx.memo.has(key)) return ctx.memo.get(key);
    const p = (async () => {
      const g = checkUrl(url);
      if (!g.ok) { ctx.D.httpErrors.push({ url: safeUrl(url), error: 'blocked', reason: g.reason }); return { url, error: { kind: 'blocked', reason: g.reason } }; }
      ctx.D.attemptedUrls.push(url);
      emit('feed_fetch_started', { url: safeUrl(url) });
      try {
        const r = await request(ctx, url, o2 || {});
        const ek = errorKind(r.status);
        if (ek) ctx.D.httpErrors.push({ url: safeUrl(url), status: r.status, error: ek });
        emit(ek ? 'feed_fetch_failed' : 'feed_fetch_success', { url: safeUrl(url), status: r.status, via: r.via, redirected: r.redirected });
        return r;
      } catch (e) {
        const err = { kind: e.kind || 'network', message: e.message };
        ctx.D.httpErrors.push({ url: safeUrl(url), error: err.kind });
        emit('feed_fetch_failed', { url: safeUrl(url), error: err.kind });
        return { url, error: err };
      }
    })();
    ctx.memo.set(key, p);
    return p;
  }
  async function evaluate(ctx, url, method, extra) {
    if (method !== 'direct') emit('feed_candidate_found', { url: safeUrl(url), method });
    const r = await get(ctx, url, { accept: ACCEPT_FEED, retries: method === 'direct' ? ctx.o.retries : method === 'conventional' ? 0 : Math.min(1, ctx.o.retries), primary: method === 'direct' });
    const v = r.error ? null : validateFeed(r);
    const c = { url, method, status: r.status || 0, finalUrl: r.finalUrl || url, contentType: (r.headers && r.headers['content-type']) || '', via: r.via || null,
      redirected: !!r.redirected, error: r.error ? r.error.kind : null, kind: v ? v.kind : 'FETCH_ERROR', format: v ? v.format : null,
      itemCount: v ? v.itemCount : 0, title: (v && v.title) || (extra && extra.title) || '', warnings: v ? v.warnings : [] };
    c.score = scoreCandidate(Object.assign({ v, sourceUrl: ctx.D.sourceUrl }, c), ctx.o.weights);
    if (v) { if (v.cmpDetected) ctx.flags.cmp = v.cmpVendor || true; if (v.antiAdblockDetected) ctx.flags.adb = true; if (v.challengeDetected) ctx.flags.challenge = true; }
    if (r.redirected) ctx.flags.redirected = true;
    emit(v && v.valid ? 'feed_validation_success' : 'feed_validation_failed', { url: safeUrl(url), method, kind: c.kind, score: c.score });
    ctx.D.candidates.push(c);
    return { c, v, r };
  }
  async function pool(items, n, fn) {
    const out = new Array(items.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
    return out;
  }
  const FMT = { rss: 'RSS', rdf: 'RSS', atom: 'Atom' };
  const REASONS = {
    INVALID_URL: 'Adresse invalide.',
    BLOCKED_URL: 'Adresse refusée (réseau interne ou schéma non autorisé).',
    NO_FEED_FOUND: 'Aucun flux public détecté',
    SOURCE_UNREACHABLE: 'Le site ne répond pas ou bloque la lecture.',
    TIMEOUT: 'Délai dépassé pendant la recherche du flux.'
  };
  async function resolveFeed(input, options) {
    const o = opts(options), t0 = now(), ctx = makeCtx(o);
    ctx.D.input = String(input || '');
    const src = normalizeInput(input);
    ctx.D.sourceUrl = src;
    emit('feed_discovery_started', { url: safeUrl(src || '') });
    const finish = (res) => {
      res.diagnostics = Object.assign(res.diagnostics || {}, {
        redirected: !!ctx.flags.redirected, cmpDetected: !!ctx.flags.cmp, cmpVendor: typeof ctx.flags.cmp === 'string' ? ctx.flags.cmp : null,
        antiAdblockDetected: !!ctx.flags.adb, challengeDetected: !!ctx.flags.challenge,
        attemptedUrls: ctx.D.attemptedUrls, httpErrors: ctx.D.httpErrors, candidates: ctx.D.candidates, htmlLinks: ctx.D.htmlLinks,
        skipped: ctx.D.skipped, page: ctx.D.page, durationMs: now() - t0
      });
      emit(res.success ? 'feed_selected' : 'feed_resolution_failed', res.success ? { url: safeUrl(res.feedUrl), score: res.score, method: res.discoveryMethod } : { url: safeUrl(src || ''), reason: res.reason });
      if (o.enableDiagnostics || debugOn()) { try { console.groupCollapsed('[FeedResolver] ' + (res.success ? '✓ ' + res.feedUrl : '✗ ' + res.reason)); console.log(formatDiagnostics(res)); console.log(res); console.groupEnd(); } catch (e) {} }
      return res;
    };
    const fail = (reason, detail) => finish({ success: false, sourceUrl: src || String(input || ''), reason, message: REASONS[reason] || reason, detail: detail || null, warnings: ctx.warnings });
    if (!src) return fail('INVALID_URL');
    const guard = checkUrl(src); if (!guard.ok) return fail('BLOCKED_URL', guard.reason);

    const valid = [];
    const first = await evaluate(ctx, src, 'direct');
    if (first.v && first.v.valid) valid.push(first);
    else {
      const fr = first.r, okPage = !fr.error && fr.status < 400, html = okPage ? String(fr.text || '') : '';
      if (!okPage) ctx.warnings.push('SOURCE_' + (fr.error ? fr.error.kind : 'http_' + fr.status).toUpperCase());
      if (first.v) ctx.D.page = { status: fr.status, kind: first.v.kind, cmpVendor: first.v.cmpVendor, antiAdblock: first.v.antiAdblockDetected, challenge: first.v.challengeDetected };
      let cands = [];
      if (html && o.enableHtmlDiscovery) {
        ctx.D.htmlLinks = discoverLinks(html, fr.finalUrl || src);
        cands = ctx.D.htmlLinks.map(l => ({ url: l.url, method: 'html_link', title: l.title }));
      }
      if (html && o.enableAnchorDiscovery && !cands.length) cands = discoverAnchors(html, fr.finalUrl || src).map(url => ({ url, method: 'html_anchor' }));
      const seen = new Set([src]);
      cands = cands.filter(c => !seen.has(c.url) && seen.add(c.url)).slice(0, o.maxCandidates);
      (await pool(cands, 3, (c) => evaluate(ctx, c.url, c.method, c))).forEach(x => { if (x.v && x.v.valid) valid.push(x); });
      if (!valid.length && o.enableConventionalDiscovery) {
        const conv = conventionalCandidates(src, o).filter(u => !seen.has(u)).slice(0, o.maxConventional);
        for (let i = 0; i < conv.length && !valid.length; i += 2) {
          if (ctx.deadline - now() < 300) { ctx.warnings.push('BUDGET_EXHAUSTED'); break; }
          const batch = [];
          for (const u of conv.slice(i, i + 2)) { if (await robotsOk(ctx, u)) batch.push(u); else ctx.D.skipped.push({ url: u, reason: 'robots.txt' }); }
          (await Promise.all(batch.map(u => evaluate(ctx, u, 'conventional')))).forEach(x => { if (x.v && x.v.valid) valid.push(x); });
        }
      }
    }
    if (!valid.length) {
      const allFailed = ctx.D.candidates.length && ctx.D.candidates.every(c => c.error);
      const timedOut = ctx.D.candidates.some(c => c.error === 'timeout') || ctx.warnings.includes('BUDGET_EXHAUSTED');
      return fail(allFailed ? (timedOut ? 'TIMEOUT' : 'SOURCE_UNREACHABLE') : 'NO_FEED_FOUND');
    }
    const best = valid.slice().sort((a, b) => b.c.score - a.c.score)[0], v = best.v, c = best.c;
    const res = {
      success: true, sourceUrl: src, feedUrl: c.url, finalUrl: c.finalUrl, format: v.format, version: v.version,
      title: v.title, description: v.description, language: v.language, score: c.score, discoveryMethod: c.method,
      responseStatus: c.status, contentType: c.contentType, itemCount: v.itemCount, warnings: ctx.warnings.concat(v.warnings),
      message: 'Flux ' + FMT[v.format] + ' trouvé',
      alternatives: valid.filter(x => x !== best).map(x => ({ url: x.c.url, title: x.c.title, score: x.c.score, format: x.c.format })),
      diagnostics: { via: c.via }
    };
    Object.defineProperty(res, 'text', { value: best.r.text, enumerable: false });
    return finish(res);
  }

  // ═══ CACHE — ETag / Last-Modified / empreinte du contenu, requêtes conditionnelles ═══
  const MKEY = 'ce-rsv-meta';
  function metaGet(st, url) { return (st.get(MKEY, {}) || {})[hash(url)] || {}; }
  function metaPut(st, url, patch) {
    const all = st.get(MKEY, {}) || {}, k = hash(url);
    all[k] = Object.assign({}, all[k] || {}, patch, { url: safeUrl(url) });
    const keys = Object.keys(all);
    if (keys.length > 500) keys.sort((a, b) => (all[a].lastFetch || 0) - (all[b].lastFetch || 0)).slice(0, keys.length - 500).forEach(x => delete all[x]);
    st.set(MKEY, all);
    return all[k];
  }
  function contentHash(txt) {
    let t = String(txt || '').replace(/^\s*<\?xml[^>]*>/, '').replace(/<lastBuildDate>[\s\S]*?<\/lastBuildDate>/gi, '').replace(/<(?:sy:)?updateBase>[\s\S]*?<\/(?:sy:)?updateBase>/gi, '');
    const i = t.search(/<(?:\w+:)?entry[\s>]/i);
    if (i > 0) t = t.slice(0, i).replace(/<updated>[\s\S]*?<\/updated>/i, '') + t.slice(i);
    return hash(t) + ':' + t.length;
  }
  // Requête conditionnelle : uniquement via un relais serveur (seul capable d'envoyer If-None-Match et de lire ETag)
  async function fetchConditional(url, o) {
    o = o || {};
    const P = proxySetting();
    if (!o.transport && (!P || isFlare(P))) return null;
    if (!checkUrl(url).ok) return null;
    const x = opts(Object.assign({ totalTimeout: 20000 }, o)), ctx = makeCtx(x), st = ctx.store, m = metaGet(st, url), headers = {};
    if (o.hasCache !== false) { if (m.etag) headers['If-None-Match'] = m.etag; if (m.lastModified) headers['If-Modified-Since'] = m.lastModified; }
    let r;
    try { r = await request(ctx, url, { headers, retries: 1, only: 'worker' }); }
    catch (e) { metaPut(st, url, { lastFetch: now(), lastFailure: now(), lastError: e.kind || 'network' }); emit('feed_fetch_failed', { url: safeUrl(url), error: e.kind }); return null; }
    const patch = { lastFetch: now(), status: r.status };
    if (r.status === 304) { metaPut(st, url, Object.assign(patch, { lastSuccess: now() })); emit('feed_fetch_success', { url: safeUrl(url), status: 304, cached: true }); return { notModified: true, status: 304 }; }
    if (r.status >= 400) { metaPut(st, url, Object.assign(patch, { lastFailure: now(), lastError: errorKind(r.status) })); return null; }
    const H = r.headers || {};
    if (H.etag) patch.etag = H.etag;
    if (H['last-modified']) patch.lastModified = H['last-modified'];
    metaPut(st, url, patch);
    return validateFeed(r).valid ? { status: r.status, text: r.text, etag: patch.etag || null, lastModified: patch.lastModified || null } : null;
  }
  const sameContent = (url, txt, st) => { const m = metaGet(st || lsStore, url); return !!m.hash && m.hash === contentHash(txt); };
  const noteSuccess = (url, txt, st) => metaPut(st || lsStore, url, { hash: contentHash(txt), lastFetch: now(), lastSuccess: now(), status: 200 });
  const noteFailure = (url, err, st) => metaPut(st || lsStore, url, { lastFetch: now(), lastFailure: now(), lastError: (err && (err.kind || err.message)) || 'error' });

  // ═══ NORMALIZER ═══
  const TRACK = /^(utm_\w+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|xtor|xtref|at_\w+|ref|ref_src|cmp|origin|from|share|smid|ns_\w+|_ga|yclid|igshid|s_cid|campaign|partner|feed_id|rss)$/i;
  function canonicalUrl(link, base) {
    if (!link) return '';
    let u; try { u = new URL(String(link).trim(), base || undefined); } catch (e) { return ''; }
    if (!/^https?:$/.test(u.protocol)) return '';
    const host = u.hostname.toLowerCase().replace(/^(www|m|amp)\./, '');
    [...u.searchParams.keys()].forEach(k => { if (TRACK.test(k)) u.searchParams.delete(k); });
    u.searchParams.sort();
    const p = u.pathname.replace(/\/amp\/?$/, '/').replace(/\/index\.html?$/, '/').replace(/\/+$/, '') || '/';
    const q = u.searchParams.toString();
    return host + p + (q ? '?' + q : '');
  }
  // Ajoute aux articles du moteur les données d'origine (guid, date brute…) sans changer leurs identifiants
  function enrichItems(items, txt, feedUrl, o) {
    const full = !!(o && o.full);
    if (!items || !items.length || typeof DOMParser === 'undefined') return items;
    const CE = root.CarnetEngine; if (!CE || !CE.hash || !CE.strip) return items;
    let doc; try { doc = new DOMParser().parseFromString(txt, 'text/xml'); } catch (e) { return items; }
    if (doc.getElementsByTagName('parsererror').length) return items;
    const q = (el, s) => { try { return el.querySelector(s); } catch (e) { return null; } };
    const ex = {};
    doc.querySelectorAll('item, entry').forEach(el => {
      const g = (n) => { const e = q(el, n); return e ? e.textContent.trim() : ''; };
      let link = g('link'); if (!link) { const l = q(el, 'link[rel="alternate"]') || q(el, 'link'); link = l ? (l.getAttribute('href') || '') : ''; }
      const t = CE.strip(g('title')); if (!t) return;
      const guid = (g('guid') || g('id') || el.getAttribute('rdf:about') || '').slice(0, 300);
      const upd = Date.parse(g('updated') || '');
      const x = { guid: guid || null, rawPubDate: (g('pubDate') || g('published') || g('dc\\:date') || '').slice(0, 80) || null };
      if (!isNaN(upd)) x.updatedAt = upd;
      if (full) Object.assign(x, { originalUrl: link || null, canonicalUrl: canonicalUrl(link, feedUrl) || null, feedUrl, rawContent: (g('content\\:encoded') || g('encoded') || g('content') || g('description') || g('summary')).slice(0, 20000) || null });
      ex['a' + CE.hash(link || t)] = x;
    });
    return items.map(it => ex[it.id] ? Object.assign({}, it, ex[it.id]) : it);
  }
  function normalizeFeed(txt, feedUrl, source) {
    const CE = root.CarnetEngine; if (!CE || !CE.parse) return null;
    const p = CE.parse(txt, feedUrl); if (!p) return null;
    const items = enrichItems(p.items, txt, feedUrl, { full: true });
    return {
      feed: { title: p.title, description: p.desc, image: p.image || null, feedUrl },
      items: items.map(it => ({
        id: it.id, guid: it.guid || null, title: it.t, url: it.link, canonicalUrl: it.canonicalUrl || canonicalUrl(it.link, feedUrl) || null,
        description: it.d, content: it.body, publishedAt: it.date, updatedAt: it.updatedAt || null, author: it.author, categories: it.cats,
        image: it.img, audio: it.audio || null, source: source || null, feedUrl,
        raw: { guid: it.guid || null, originalUrl: it.originalUrl || it.link || null, rawPubDate: it.rawPubDate || null, rawContent: it.rawContent || null }
      }))
    };
  }

  // ═══ DEDUPLICATOR — GUID, URL canonique, titre + date, similarité ; conserve le lien article → sources ═══
  function createDedupIndex(o) {
    o = Object.assign({ window: 36 * 3600e3, minTitle: 24, fuzzy: true, fuzzyThreshold: 0.85 }, o || {});
    const G = new Map(), U = new Map(), T = new Map(), W = new Map();
    const tnorm = (s) => fold(s).replace(/^\s*(en direct|direct|video|info|infos|alerte|breaking|live|exclusif)\s*[:\-–—|•]\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const toks = (s) => new Set(s.split(' ').filter(w => w.length >= 3));
    const byLen = (set) => [...set].sort((a, b) => b.length - a.length);
    const keys = (it) => { const t = tnorm(it.t || it.title || ''); return { g: it.guid && String(it.guid).trim().length >= 8 ? String(it.guid).trim() : null, u: it.canonicalUrl || canonicalUrl(it.link || it.url) || null, t: t.length >= o.minTitle ? t : null, d: +(it.date || it.publishedAt) || 0 }; };
    const near = (a, b) => !a || !b || Math.abs(a - b) <= o.window;
    return {
      keys,
      match(it) {
        const k = keys(it);
        if (k.g && G.has(k.g)) return G.get(k.g);
        if (k.u && U.has(k.u)) return U.get(k.u);
        if (k.t) {
          for (const e of T.get(k.t) || []) if (near(e.d, k.d)) return e.id;
          if (o.fuzzy) {
            const ts = toks(k.t);
            if (ts.size >= 5) for (const e of W.get(byLen(ts)[0]) || []) {
              if (!near(e.d, k.d)) continue;
              let n = 0; ts.forEach(w => { if (e.ts.has(w)) n++; });
              if (n / (ts.size + e.ts.size - n) >= o.fuzzyThreshold) return e.id;
            }
          }
        }
        return null;
      },
      add(it, id) {
        const k = keys(it); id = id || it.id;
        if (k.g && !G.has(k.g)) G.set(k.g, id);
        if (k.u && !U.has(k.u)) U.set(k.u, id);
        if (k.t) {
          const e = { id, d: k.d, ts: toks(k.t) };
          if (!T.has(k.t)) T.set(k.t, []); T.get(k.t).push(e);
          if (o.fuzzy && e.ts.size >= 5) byLen(e.ts).slice(0, 3).forEach(w => { if (!W.has(w)) W.set(w, []); W.get(w).push(e); });
        }
        return id;
      }
    };
  }

  // ═══ DIAGNOSTICS (développement uniquement — jamais affichés dans l'interface) ═══
  function formatDiagnostics(res) {
    const d = res.diagnostics || {}, L = ['Feed Resolver Diagnostics', '', 'Input', '  ' + res.sourceUrl];
    L.push('', 'HTML discovery');
    if (d.page) L.push('  page : ' + d.page.status + ' · ' + d.page.kind + (d.page.cmpVendor ? ' (' + d.page.cmpVendor + ')' : '') + (d.page.antiAdblock ? ' · anti-adblock' : ''));
    if (d.htmlLinks && d.htmlLinks.length) d.htmlLinks.forEach(l => L.push('  ✓ ' + (l.format || '?').toUpperCase() + ' ' + l.url + (l.title ? ' — ' + l.title : '')));
    else L.push('  ✗ aucun <link rel="alternate">');
    L.push('', 'Candidates');
    (d.candidates || []).forEach(c => L.push('  ' + (c.kind === 'FEED' ? '✓' : '✗') + ' ' + c.url + '  [' + c.method + ' · ' + (c.error || c.status) + ' · ' + c.kind + ' · score ' + c.score + (c.via ? ' · ' + c.via : '') + ']'));
    (d.skipped || []).forEach(s => L.push('  – ' + s.url + '  [ignoré : ' + s.reason + ']'));
    if (res.success) {
      const vn = res.format === 'atom' ? 'Atom ' + (res.version || '') : res.format === 'rdf' ? 'RSS 1.0 (RDF)' : 'RSS ' + (res.version || '');
      L.push('', 'HTTP', '  ' + res.responseStatus + (d.redirected ? ' (redirigé → ' + res.finalUrl + ')' : ''), '', 'Content-Type', '  ' + (res.contentType || '—'),
        '', 'Validation', '  ✓ ' + vn.trim(), '', 'Items', '  ' + res.itemCount, '', 'Selected', '  ' + res.feedUrl, '', 'Score', '  ' + res.score);
      if (res.alternatives && res.alternatives.length) L.push('', 'Alternatives', ...res.alternatives.map(a => '  ' + a.url + ' (score ' + a.score + ')'));
    } else L.push('', 'Échec', '  ' + res.reason + (res.detail ? ' · ' + res.detail : ''));
    if (d.cmpDetected || d.antiAdblockDetected || d.challengeDetected) L.push('', 'Interstitiels', '  CMP : ' + (d.cmpVendor || (d.cmpDetected ? 'oui' : 'non')) + ' · anti-adblock : ' + (d.antiAdblockDetected ? 'oui' : 'non') + ' · challenge : ' + (d.challengeDetected ? 'oui' : 'non'));
    if (res.warnings && res.warnings.length) L.push('', 'Warnings', '  ' + res.warnings.join(', '));
    L.push('', 'Durée', '  ' + d.durationMs + ' ms');
    return L.join('\n');
  }

  root.FeedResolver = {
    resolveFeed, validateFeed, classifyHtml, discoverLinks, discoverAnchors, conventionalCandidates, scoreCandidate,
    checkUrl, hostBlocked, normalizeInput, robotsAllows,
    fetchConditional, sameContent, noteSuccess, noteFailure, contentHash, meta: (url) => metaGet(lsStore, url),
    enrichItems, normalizeFeed, canonicalUrl, createDedupIndex,
    formatDiagnostics, makeLimiter, memStore,
    on(fn) { LIS.add(fn); return () => LIS.delete(fn); }, events: () => EV.slice(),
    configure(p) { CONFIG = Object.assign({}, CONFIG, p || {}); return Object.assign({}, CONFIG); }, defaults: () => JSON.parse(JSON.stringify(Object.assign({}, DEFAULTS, { transport: undefined, store: undefined, sleep: undefined }))),
    async debug(url, o) { const r = await resolveFeed(url, Object.assign({}, o, { enableDiagnostics: false })); console.log(formatDiagnostics(r)); return r; },
    version: '1.0.0'
  };
})(typeof window !== 'undefined' ? window : globalThis);
