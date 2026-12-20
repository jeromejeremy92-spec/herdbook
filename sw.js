// Service worker: keeps the whole app on the device so it opens with no signal.
// Bump VERSION whenever files change so devices pick up the update.
const VERSION = 'herdbook-v6';
const FILES = [
  './', './index.html', './config.js', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/util.js', './js/model.js', './js/tags.js', './js/vaccines.js', './js/merge.js',
  './js/db.js', './js/store.js', './js/sync.js', './js/ui.js', './js/analysis.js',
  './js/views/count.js', './js/views/headcount.js', './js/views/herd.js', './js/views/vaccines.js', './js/views/reports.js', './js/views/settings.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Only handle our own files; cloud sync requests go straight to the network.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Serve from the device instantly (works with no signal), and quietly refresh the
  // copy in the background when online, so the next launch has the latest version.
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const refresh = fetch(e.request).then(res => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(refresh); return hit; }
    const res = await refresh;
    if (res) return res;
    if (e.request.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
    return Response.error();
  })());
});
