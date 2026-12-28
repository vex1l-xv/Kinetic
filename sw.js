/* Bump VERSION whenever you change any app file. */
const VERSION = 'v1';
const SHELL = `kinetic-shell-${VERSION}`;
const RUNTIME = 'kinetic-runtime';
const IMAGES = 'kinetic-images';
const FILES = ['./', './index.html', './styles.css', './manifest.webmanifest',
  './js/app.js', './js/config.js', './js/db.js', './js/feeds.js', './js/store.js',
  './js/auth.js', './js/explain.js', './js/motion.js', './js/ui.js',
  './icons/favicon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('kinetic-shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function cacheFirst(request, name, limit) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') {
    await cache.put(request, res.clone());
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map(k => cache.delete(k)));
  }
  return res;
}

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);

  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      try { return await fetch(request); }
      catch { return request.mode === 'navigate' ? cache.match('./index.html') : Response.error(); }
    })());
  } else if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname) || url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(cacheFirst(request, RUNTIME, 40));
  } else if (request.destination === 'image') {
    e.respondWith(cacheFirst(request, IMAGES, 80).catch(() => Response.error()));
  }
  // Feeds and API calls go straight to the network; feeds are cached in IndexedDB.
});
