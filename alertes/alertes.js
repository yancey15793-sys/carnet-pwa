/* Carnet · alertes de match quand l'app est fermée (Worker Cloudflare, offre gratuite).
   Coup d'envoi, buts (pas en NBA) et fin du match des équipes suivies, envoyés en notifications Web Push (iPhone : app installée
   sur l'écran d'accueil, iOS 16.4 ou plus).
   - Aucune clé à fournir : la paire de clés VAPID est créée au premier appel et gardée dans le stockage KV « ALERTES » du Worker.
   - Ne répond qu'à Carnet (origine de l'app ou aperçu local).
   - Toutes les minutes (déclencheur « cron »), lit les scores d'ESPN seulement autour des matchs des équipes suivies ;
     le programme des matchs est relu toutes les heures.
   - Le contenu des notifications est chiffré pour l'appareil (RFC 8291) : le service de notifications d'Apple ou de Google ne le lit pas.
   Offre gratuite Cloudflare : 100 000 requêtes et 1 000 écritures KV par jour ; Carnet en utilise quelques dizaines.
   Installation : voir LISEZMOI.md (copier-coller dans le tableau de bord, sans wrangler). */

const ORIGINES = [
  'https://yancey15793-sys.github.io',
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
const CONTACT = 'https://yancey15793-sys.github.io/carnet-pwa/'; // « sub » du jeton VAPID (Apple exige une adresse)
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
const SERVICES = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const MAX_ABOS = 20;

const autorisee = (o) => !!o && ORIGINES.some((x) => (typeof x === 'string' ? x === o : x.test(o)));
const cors = (o) => ({ 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' });
const json = (x, s, o) => new Response(JSON.stringify(x), { status: s || 200, headers: { ...(o ? cors(o) : {}), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

// ---------- Outils binaires ----------
const enc = new TextEncoder();
const b64u = (u8) => { let s = ''; u8 = new Uint8Array(u8); for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const cat = (...a) => { const n = a.reduce((x, y) => x + y.length, 0), o = new Uint8Array(n); let i = 0; a.forEach((x) => { o.set(x, i); i += x.length; }); return o; };
async function hmac(key, data) { const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, data)); }

// ---------- VAPID (clés créées une fois, gardées dans KV) ----------
async function vapid(env) {
  let v = await env.ALERTES.get('vapid', 'json');
  if (v && v.jwk && v.pub) return v;
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  v = { jwk: await crypto.subtle.exportKey('jwk', k.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', k.publicKey)) };
  await env.ALERTES.put('vapid', JSON.stringify(v));
  return v;
}
async function jeton(v, endpoint) {
  const aud = new URL(endpoint).origin, h = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const p = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT })));
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(h + '.' + p)));
  return h + '.' + p + '.' + b64u(sig);
}

// ---------- Chiffrement du message (RFC 8291, aes128gcm) ----------
async function chiffre(sub, texte) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const prkKey = await hmac(auth, ecdh);
  const ikm = await hmac(prkKey, cat(enc.encode('WebPush: info\0'), ua, as, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16)), prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, cat(enc.encode(texte), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([as.length]), as, ct); // rs = 4096
}
async function envoie(env, v, sub, msg) {
  const body = await chiffre(sub, JSON.stringify(msg));
  const r = await fetch(sub.endpoint, { method: 'POST', body, headers: { Authorization: 'vapid t=' + (await jeton(v, sub.endpoint)) + ', k=' + v.pub,
    'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '1800', Urgency: 'high' } });
  return r.status;
}

// ---------- Abonnements (une seule clé KV « abos », écrite seulement quand elle change) ----------
const valide = (s) => { try { const u = new URL(s.endpoint); return u.protocol === 'https:' && SERVICES.test(u.hostname) && s.keys && unb64u(s.keys.p256dh).length === 65 && unb64u(s.keys.auth).length === 16; } catch (e) { return false; } };
const propre = (x) => {
  const teams = (Array.isArray(x.teams) ? x.teams : []).slice(0, 40).map((t) => ({ sp: String(t.sp || '').slice(0, 2), id: String(t.id || '').slice(0, 12), n: String(t.n || '').slice(0, 40) })).filter((t) => t.sp && t.id);
  const lgs = {}; Object.entries(x.lgs && typeof x.lgs === 'object' ? x.lgs : {}).slice(0, 30).forEach(([k, l]) => { if (l && /^[a-z]+\/[a-z0-9._]+$/i.test(l.p || '')) lgs[String(k).slice(0, 30)] = { p: l.p, n: String(l.n || k).slice(0, 40), sp: String(l.sp || '').slice(0, 2) }; });
  const al = x.al || {};
  return { endpoint: x.sub.endpoint, keys: { p256dh: x.sub.keys.p256dh, auth: x.sub.keys.auth }, teams, lgs, ko: al.ko !== false, goal: al.goal !== false, end: al.end !== false, spoil: !!x.spoil, at: Date.now() };
};

export default {
  async fetch(req, env) {
    const o = req.headers.get('Origin') || '', url = new URL(req.url);
    if (!env.ALERTES) return json({ erreur: 'Stockage KV « ALERTES » non relié au Worker (voir LISEZMOI).' }, 500, autorisee(o) ? o : null);
    if (!autorisee(o)) return json({ erreur: 'origine refusée' }, 403);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(o) });
    try {
      if (url.pathname === '/cle' && req.method === 'GET') return json({ cle: (await vapid(env)).pub, v: 1 }, 200, o);
      if (req.method !== 'POST') return json({ erreur: 'méthode' }, 405, o);
      const x = await req.json().catch(() => ({}));
      const abos = (await env.ALERTES.get('abos', 'json')) || [];
      if (url.pathname === '/abonner') {
        if (!x.sub || !valide(x.sub)) return json({ erreur: 'abonnement invalide' }, 400, o);
        const a = propre(x), L = abos.filter((s) => s.endpoint !== a.endpoint); L.push(a);
        await env.ALERTES.put('abos', JSON.stringify(L.slice(-MAX_ABOS)));
        await env.ALERTES.delete('plan'); // le programme sera relu à la prochaine minute
        return json({ ok: true, n: a.teams.length }, 200, o);
      }
      if (url.pathname === '/desabonner') {
        const L = abos.filter((s) => s.endpoint !== x.endpoint); if (L.length !== abos.length) await env.ALERTES.put('abos', JSON.stringify(L));
        return json({ ok: true }, 200, o);
      }
      if (url.pathname === '/essai') {
        const s = abos.find((y) => y.endpoint === x.endpoint); if (!s) return json({ erreur: 'appareil inconnu : réactivez les alertes' }, 404, o);
        const st = await envoie(env, await vapid(env), s, { title: 'Alertes de match · Carnet', body: 'Les alertes arriveront ici, même app fermée.', tag: 'carnet-sp-essai', key: '' });
        return json({ ok: st >= 200 && st < 300, statut: st }, 200, o);
      }
      return json({ erreur: 'adresse inconnue' }, 404, o);
    } catch (e) { return json({ erreur: String((e && e.message) || e) }, 500, o); }
  },
  async scheduled(ev, env, ctx) { ctx.waitUntil(tour(env).catch((e) => console.log('alertes', e && e.stack || e))); },
};

// ---------- Matchs ----------
const nyDate = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t)).replace(/-/g, '');
const US = { b: 1, h: 1, f: 1 };
function lit(ev, lg, L) {
  const c = (ev.competitions || [])[0] || {}, s = c.status || ev.status || {}, ty = s.type || {}, cs = c.competitors || [];
  const side = (x) => { const t = (x && x.team) || {}; return { id: String(t.id || ''), n: t.shortDisplayName || t.displayName || '', score: x && x.score != null && x.score !== '' ? +x.score || 0 : 0 }; };
  const h = side(cs.find((x) => x.homeAway === 'home') || cs[0]), a = side(cs.find((x) => x.homeAway === 'away') || cs[1]);
  const st = /POSTPONED|CANCELED|SUSPENDED/.test(ty.name || '') ? 'off' : ty.state === 'in' ? 'in' : ty.state === 'post' ? 'post' : 'pre';
  const clock = String(s.displayClock || '').replace(/'/g, '’'), per = s.period | 0;
  const txt = st !== 'in' ? '' : L.sp === 's' ? clock : /HALFTIME/.test(ty.name || '') ? 'Mi-temps' : (L.sp === 'h' ? 'P' : L.sp === 'b' || L.sp === 'f' ? 'QT' : 'MT') + per + (clock ? ' · ' + clock : '');
  return { key: lg + ':' + ev.id, lg, lgN: L.n, sp: L.sp, t: +new Date(ev.date), st, h, a, txt };
}
async function tableau(lg, L, d) {
  const r = await fetch(ESPN + L.p + '/scoreboard?dates=' + d, { headers: { Accept: 'application/json' }, cf: { cacheTtl: 15 } });
  if (!r.ok) throw new Error('ESPN ' + r.status);
  const j = await r.json(); return (j.events || []).map((e) => { try { return lit(e, lg, L); } catch (er) { return null; } }).filter(Boolean);
}

// Programme : matchs des équipes suivies aujourd'hui et demain (heure de New York, comme ESPN), relu toutes les heures.
async function programme(env, abos, now) {
  const lgs = {}, ids = new Set(); abos.forEach((s) => { Object.assign(lgs, s.lgs); s.teams.forEach((t) => ids.add(t.sp + ':' + t.id)); });
  const jours = [nyDate(now - 864e5), nyDate(now), nyDate(now + 864e5)], games = [], etat = (await env.ALERTES.get('etat', 'json')) || {};
  let n = 0;
  for (const [lg, L] of Object.entries(lgs)) for (const d of jours) {
    if (++n > 40) break; // limite des sous-requêtes d'un Worker gratuit (50)
    try { (await tableau(lg, L, d)).forEach((g) => { if (!ids.has(g.sp + ':' + g.h.id) && !ids.has(g.sp + ':' + g.a.id)) return; if (games.some((x) => x.key === g.key)) return;
      games.push({ key: g.key, lg, d, t: g.t, done: g.st === 'post' || g.st === 'off' }); if (!etat[g.key]) etat[g.key] = { st: g.st, h: g.h.score, a: g.a.score, at: now }; }); } catch (e) { console.log('programme', lg, d, e.message); }
  }
  Object.keys(etat).forEach((k) => { if (now - (etat[k].at || 0) > 3 * 864e5) delete etat[k]; });
  const plan = { at: now, sig: Object.keys(lgs).sort().join(',') + '|' + [...ids].sort().join(','), games };
  await env.ALERTES.put('plan', JSON.stringify(plan)); await env.ALERTES.put('etat', JSON.stringify(etat));
  return plan;
}

async function tour(env) {
  const abos = (await env.ALERTES.get('abos', 'json')) || []; if (!abos.length) return { abos: 0 };
  const now = Date.now(); let plan = await env.ALERTES.get('plan', 'json');
  if (!plan || now - plan.at > 60 * 6e4) plan = await programme(env, abos, now);
  const actifs = plan.games.filter((g) => !g.done && now >= g.t - 6 * 6e4 && now <= g.t + 6 * 36e5); if (!actifs.length) return { abos: abos.length, actifs: 0 };
  const lgs = {}; abos.forEach((s) => Object.assign(lgs, s.lgs));
  const etat = (await env.ALERTES.get('etat', 'json')) || {}, ev = []; let change = false, planChange = false;
  const lots = {}; actifs.forEach((g) => { (lots[g.lg + '|' + g.d] = lots[g.lg + '|' + g.d] || []).push(g); });
  for (const k of Object.keys(lots)) {
    const [lg, d] = k.split('|'), L = lgs[lg]; if (!L) continue; let list;
    try { list = await tableau(lg, L, d); } catch (e) { console.log('tableau', lg, e.message); continue; }
    lots[k].forEach((p) => {
      const g = list.find((x) => x.key === p.key); if (!g) return; const o = etat[p.key];
      const cur = { st: g.st, h: g.h.score, a: g.a.score, at: now };
      if (o && (o.st !== cur.st || o.h !== cur.h || o.a !== cur.a)) {
        if (o.st === 'pre' && g.st === 'in') ev.push({ g, k: 'ko' });
        if (g.st === 'in' && o.st === 'in' && g.sp !== 'b' && (cur.h > o.h || cur.a > o.a)) ev.push({ g, k: 'goal', who: cur.h > o.h ? g.h : g.a });
        if (o.st !== 'post' && g.st === 'post') ev.push({ g, k: 'end' });
      }
      if (!o || o.st !== cur.st || o.h !== cur.h || o.a !== cur.a) { etat[p.key] = cur; change = true; }
      if (g.st === 'post' || g.st === 'off') { p.done = true; planChange = true; }
      if (g.t !== p.t) { p.t = g.t; planChange = true; }
    });
  }
  if (change) await env.ALERTES.put('etat', JSON.stringify(etat));
  if (planChange) await env.ALERTES.put('plan', JSON.stringify(plan));
  if (!ev.length) return { abos: abos.length, actifs: actifs.length, alertes: 0 };
  const v = await vapid(env), morts = new Set(); let envoyees = 0;
  for (const s of abos) {
    const mine = new Set(s.teams.map((t) => t.sp + ':' + t.id)), nom = {}; s.teams.forEach((t) => { if (t.n) nom[t.sp + ':' + t.id] = t.n; });
    for (const e of ev) {
      const g = e.g; if (!mine.has(g.sp + ':' + g.h.id) && !mine.has(g.sp + ':' + g.a.id)) continue;
      if (!s[e.k] || (e.k === 'goal' && s.spoil)) continue;
      const nm = (t) => nom[g.sp + ':' + t.id] || t.n, [A, B] = US[g.sp] ? [g.a, g.h] : [g.h, g.a], sc = A.score + '–' + B.score;
      const m = e.k === 'ko' ? { title: 'Coup d’envoi · ' + g.lgN, body: nm(A) + ' – ' + nm(B) }
        : e.k === 'goal' ? { title: (g.sp === 's' || g.sp === 'h' ? 'But' : 'Points') + ' pour ' + nm(e.who) + ' · ' + g.lgN, body: nm(A) + ' ' + sc + ' ' + nm(B) + (g.txt ? ' · ' + g.txt : '') }
        : { title: 'Fin du match · ' + g.lgN, body: s.spoil ? nm(A) + ' – ' + nm(B) + ' · score masqué (sans spoiler)' : nm(A) + ' ' + sc + ' ' + nm(B) };
      try { const st = await envoie(env, v, s, { ...m, key: g.key, tag: g.key + ':' + e.k + ':' + sc }); if (st === 404 || st === 410) morts.add(s.endpoint); else if (st < 300) envoyees++; else console.log('push', st); }
      catch (er) { console.log('push', er.message); }
    }
  }
  if (morts.size) await env.ALERTES.put('abos', JSON.stringify(abos.filter((s) => !morts.has(s.endpoint))));
  return { abos: abos.length, actifs: actifs.length, alertes: ev.length, envoyees };
}

globalThis.__carnetAlertes = { chiffre, jeton, lit, tour, programme }; // pour les tests (alertes/essai.mjs)
