// Service worker : l'appli s'ouvre hors ligne. Changer VERSION à chaque mise en ligne.
const VERSION = 'assiette-v3';
const SHELL = [
  './', 'index.html', 'app.css', 'manifest.webmanifest',
  'js/app.js', 'js/db.js', 'js/off.js', 'js/ciqual.js', 'data/ciqual.json', 'js/scan.js', 'js/chart.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' : sans ça, le navigateur peut resservir l'ancienne version depuis son
  // cache HTTP (GitHub Pages envoie max-age=600) et la nouvelle VERSION garde l'ancien code.
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Fichiers de l'appli : cache d'abord, mise à jour en arrière-plan.
  if (url.origin === location.origin) {
    e.respondWith(caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const fresh = fetch(request.url, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(request, res.clone());
        return res;
      }).catch(() => cached);
      return cached || fresh;
    }));
    return;
  }

  // Lecteur de code-barres (URL versionnées, donc immuables) : gardé en cache.
  if (url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'fastly.jsdelivr.net') {
    e.respondWith(caches.open(VERSION + '-cdn').then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const res = await fetch(request);
      if (res.ok) cache.put(request, res.clone());
      return res;
    }));
  }
  // Open Food Facts : réseau direct (pas de cache).
});
