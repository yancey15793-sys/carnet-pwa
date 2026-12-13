/* Carnet — service worker.
   - Fichiers de l'app (même origine) : servis depuis le cache, mis à jour en arrière-plan.
   - React / Babel (unpkg) et polices Google : cache d'abord (versions figées).
   - Flux RSS, proxys, images d'articles : réseau direct, jamais interceptés (le moteur gère son propre cache). */
const VERSION = 'carnet-pwa-v61';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './support.js',
  './carnet-catalogue.js',
  './carnet-engine.js',
  './carnet-traduction.js',
  './carnet-voix.js',
  './carnet-kokoro.js',
  './carnet-kokoro-worker.js',
  './carnet-piper-worker.js',
  './carnet-espeak.js',
  './carnet-feed-resolver.js',
  './carnet-tamis.js',
  './carnet-accueil.js',
  './carnet-histoires.js',
  './carnet-sources.js',
  './carnet-mobile-lock.js',
  './carnet-liquid.js',
  './carnet-scores.js',
  './carnet-swipe-back.js',
  './image-slot.js',
  './Carnet - Premiers pas Index.dc.html',
  './Carnet - Premiers pas Proto.dc.html',
  './Intercalaire.dc.html',
  './Podcast.dc.html',
  './Carnet - Flux Index.dc.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];
const CDN = [
  'https://unpkg.com/react@18.3.1/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone@7.29.0/babel.min.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    // cache: 'reload' : GitHub Pages sert tout avec max-age=600 ; sans ça, une version installée moins de 10 min
    // après la précédente garde l'ancien index.html (bug de la v15).
    await c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    await Promise.all(CDN.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Seulement nos anciennes versions : d'autres caches (modèles de voix, etc.) appartiennent à d'autres pages.
    for (const k of await caches.keys()) if (k.startsWith('carnet-pwa-') && k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isFixed = (u) => u.hostname === 'unpkg.com' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  if (isFixed(u)) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }

  if (u.origin !== self.location.origin) return; // flux, proxys, images : réseau direct

  // Même origine : cache d'abord, rafraîchi en arrière-plan. ?v=… ignoré pour retrouver les fichiers.
  // Seule l'app (racine ou index.html) est servie depuis index.html ; les autres pages (essai-voix.html…) gardent leur URL.
  const app = req.mode === 'navigate' && /\/(index\.html)?$/.test(u.pathname);
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const key = app ? './index.html' : req;
    const hit = await c.match(key, { ignoreSearch: true });
    // Rafraîchissement : requête conditionnelle (no-cache) pour ne pas relire le cache HTTP de 10 min.
    const fresh = app ? new Request('./index.html', { cache: 'no-cache' }) : req.mode === 'navigate' ? new Request(u.href, { cache: 'no-cache' }) : new Request(req, { cache: 'no-cache' });
    const net = fetch(fresh).then((res) => {
      if (res.ok) c.put(app ? './index.html' : req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }));
});

// v55 : toucher une alerte de match ouvre Carnet sur la fiche du match (message à la page ouverte, sinon ?sp=clé).
// v59 : alertes de match envoyées par le Worker « carnet-alertes » (app fermée). Contenu chiffré : { title, body, key, tag }.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'Carnet', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Carnet', {
    body: d.body || '', tag: d.tag || d.key || 'carnet-sp', data: { sp: d.key || '' },
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png'
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const key = (e.notification.data && e.notification.data.sp) || '';
  e.waitUntil((async () => {
    const L = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = L.find(x => new URL(x.url).pathname.startsWith(new URL(self.registration.scope).pathname));
    if (c) { try { await c.focus(); } catch (er) {} if (key) c.postMessage({ type: 'carnet-sp-open', key }); return; }
    await self.clients.openWindow(self.registration.scope + (key ? '?sp=' + encodeURIComponent(key) : ''));
  })());
});
