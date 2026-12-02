/* Carnet — service worker.
   - Fichiers de l'app (même origine) : servis depuis le cache, mis à jour en arrière-plan.
   - React / Babel (unpkg) et polices Google : cache d'abord (versions figées).
   - Flux RSS, proxys, images d'articles : réseau direct, jamais interceptés (le moteur gère son propre cache). */
const VERSION = 'carnet-pwa-v15';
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
    await c.addAll(SHELL);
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
    const net = fetch(req).then((res) => {
      if (res.ok) c.put(app ? './index.html' : req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }));
});
