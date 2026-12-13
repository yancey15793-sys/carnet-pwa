// Essai local du Worker d'alertes (node 20+) : node alertes/essai.mjs  (avec NODE_PATH vers un dossier qui contient http_ece pour la vérification)
// Faux stockage KV, faux ESPN, faux service de notifications : vérifie l'abonnement, les alertes (coup d'envoi, but, fin), le mode sans spoiler,
// le chiffrement (déchiffré par la bibliothèque http_ece, indépendante) et la signature du jeton VAPID.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const W = (await import('./alertes.js')).default, T = globalThis.__carnetAlertes;
let ece = null; try { ece = require('http_ece'); } catch (e) { console.log('(http_ece absent : déchiffrement non vérifié)'); }

const kv = new Map(), env = { ALERTES: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } } };
let ok = 0, ko = 0; const eq = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { ko++; console.log('ÉCHEC', n, JSON.stringify(a), '≠', JSON.stringify(b)); } };

// Faux match : PSG – Marseille, coup d'envoi dans 3 minutes.
const now = Date.now(), G = { st: 'pre', h: 0, a: 0, clock: '', period: 0 };
const ev = () => ({ id: '999', date: new Date(now + 3 * 6e4).toISOString(), competitions: [{ status: { displayClock: G.clock, period: G.period, type: { state: G.st, name: G.st === 'post' ? 'STATUS_FULL_TIME' : 'STATUS_X' } },
  competitors: [{ homeAway: 'home', score: String(G.h), team: { id: '160', shortDisplayName: 'Paris SG' } }, { homeAway: 'away', score: String(G.a), team: { id: '176', shortDisplayName: 'Marseille' } }] }] });
const sent = []; let espn = 0;
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('site.api.espn.com')) { espn++; return new Response(JSON.stringify({ events: u.includes('soccer/fra.1') ? [ev()] : [] }), { status: 200 }); }
  if (u.startsWith('https://web.push.apple.com/')) { sent.push({ u, o }); return new Response('', { status: u.endsWith('/mort') ? 410 : 201 }); }
  throw new Error('réseau interdit : ' + u);
};
const call = (path, body, origin = 'https://yancey15793-sys.github.io') => W.fetch(new Request('https://carnet-alertes.exemple.workers.dev' + path, { method: body ? 'POST' : 'GET', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env);

// Appareil : clés ECDH P-256 et secret d'authentification.
const dev = (name) => { const e = crypto.createECDH('prime256v1'); e.generateKeys(); const auth = crypto.randomBytes(16);
  return { e, auth, sub: { endpoint: 'https://web.push.apple.com/' + name, keys: { p256dh: e.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } } }; };
const A = dev('a'), B = dev('b'), M = dev('mort');
const lgs = { 'fra.1': { p: 'soccer/fra.1', n: 'Ligue 1', sp: 's' } };

eq('origine refusée', (await call('/cle', null, 'https://pirate.example')).status, 403);
const cle = (await (await call('/cle')).json()).cle; eq('clé publique', Buffer.from(cle, 'base64url').length, 65);
eq('clé stable', (await (await call('/cle')).json()).cle, cle);
eq('abonnement refusé (service inconnu)', (await call('/abonner', { sub: { ...A.sub, endpoint: 'https://evil.example/x' }, teams: [] })).status, 400);
eq('abonner A', (await (await call('/abonner', { sub: A.sub, teams: [{ sp: 's', id: '160', n: 'PSG' }], lgs, al: { ko: true, goal: true, end: true }, spoil: false })).json()).ok, true);
eq('abonner B (sans spoiler)', (await (await call('/abonner', { sub: B.sub, teams: [{ sp: 's', id: '176', n: 'OM' }], lgs, al: { ko: true, goal: true, end: true }, spoil: true })).json()).ok, true);
await call('/abonner', { sub: M.sub, teams: [{ sp: 's', id: '160', n: 'PSG' }], lgs, al: {}, spoil: false });
eq('3 abonnés', JSON.parse(kv.get('abos')).length, 3);

const lire = (x, d) => { const body = Buffer.from(x.o.body), h = x.o.headers;
  const [t, k] = h.Authorization.replace('vapid ', '').split(', '), jwt = t.slice(2), [hh, pp, ss] = jwt.split('.');
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: Buffer.from(cle, 'base64url').subarray(1, 33).toString('base64url'), y: Buffer.from(cle, 'base64url').subarray(33).toString('base64url') }, format: 'jwk' });
  const sigOk = crypto.verify('sha256', Buffer.from(hh + '.' + pp), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(ss, 'base64url'));
  const P = JSON.parse(Buffer.from(pp, 'base64url')); let msg = null;
  if (ece) msg = JSON.parse(ece.decrypt(body, { version: 'aes128gcm', privateKey: d.e, dh: undefined, authSecret: d.auth }).toString());
  return { sigOk, aud: P.aud, k: k.slice(2) === cle, enc: h['Content-Encoding'], msg }; };

let r = await T.tour(env); eq('programme : 1 match suivi', JSON.parse(kv.get('plan')).games.length, 1); eq('pas d’alerte avant le match', sent.length, 0);
G.st = 'in'; G.clock = "1'"; G.period = 1; r = await T.tour(env);
eq('coup d’envoi : 3 envois', sent.length, 3);
const a1 = lire(sent[0], A); eq('signature VAPID', a1.sigOk, true); eq('aud', a1.aud, 'https://web.push.apple.com'); eq('k = clé publique', a1.k, true); eq('aes128gcm', a1.enc, 'aes128gcm');
if (ece) { eq('titre KO', a1.msg.title, 'Coup d’envoi · Ligue 1'); eq('corps KO', a1.msg.body, 'PSG – Marseille'); eq('clé du match', a1.msg.key, 'fra.1:999'); eq('B voit son nom', lire(sent[1], B).msg.body, 'Paris SG – OM'); }
eq('abonné mort retiré', JSON.parse(kv.get('abos')).length, 2);
sent.length = 0; G.h = 1; G.clock = "23'"; r = await T.tour(env);
eq('but : A seulement (B sans spoiler)', sent.length, 1); if (ece) { const m = lire(sent[0], A).msg; eq('titre but', m.title, 'But pour PSG · Ligue 1'); eq('corps but', m.body, 'PSG 1–0 Marseille · 23’'); }
sent.length = 0; r = await T.tour(env); eq('rien de neuf', sent.length, 0);
sent.length = 0; G.st = 'post'; r = await T.tour(env); eq('fin : 2 envois', sent.length, 2);
if (ece) { eq('fin A', lire(sent[0], A).msg.body, 'PSG 1–0 Marseille'); eq('fin B masquée', lire(sent[1], B).msg.body, 'Paris SG – OM · score masqué (sans spoiler)'); }
eq('match terminé dans le programme', JSON.parse(kv.get('plan')).games[0].done, true);
const n0 = espn; sent.length = 0; r = await T.tour(env); eq('plus d’appel ESPN après la fin', espn, n0);
sent.length = 0; eq('essai', (await (await call('/essai', { endpoint: A.sub.endpoint })).json()).ok, true); if (ece) eq('essai lu', lire(sent[0], A).msg.title, 'Alertes de match · Carnet');
eq('désabonner', (await (await call('/desabonner', { endpoint: A.sub.endpoint })).json()).ok, true); eq('1 abonné', JSON.parse(kv.get('abos')).length, 1);
console.log(ok + ' vérifications réussies, ' + ko + ' échecs');
process.exit(ko ? 1 : 0);
