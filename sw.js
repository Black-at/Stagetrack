/* StageTrack — service worker : fonctionne hors ligne.
   Stratégie « réseau d'abord » (3 s max) puis cache : les mises à jour arrivent seules,
   et l'appli s'ouvre quand même sans connexion. Change VERSION pour forcer un nouveau cache. */
const VERSION = 'stagetrack-v5';
const SHELL = ['./', 'index.html', 'style.css', 'noel.css', 'decor.css', 'script.js', 'noel.js', 'decor.js', 'icons.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const net = await Promise.race([fetch(r), new Promise((_, no) => setTimeout(no, 3000))]);
      if (net && net.ok) cache.put(r, net.clone());
      return net;
    } catch (err) {
      return (await cache.match(r, { ignoreSearch: true })) || (await cache.match('index.html')) || Response.error();
    }
  })());
});
