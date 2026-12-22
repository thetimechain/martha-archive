// Service worker for the phone app at /m/.
// src/routes/mobile-sw.tsx replaces __CACHE_VERSION__ with a hash of the precached files.
const VERSION = '__CACHE_VERSION__';
const SHELL_CACHE = `${VERSION}-shell`;
// These outlive a new shell: the episodes are fetched again whenever there is a network,
// and a photograph never changes under its name.
const DATA_CACHE = 'martha-data';
const IMAGE_CACHE = 'martha-images';
const IMAGE_LIMIT = 200;
const KEEP = [SHELL_CACHE, DATA_CACHE, IMAGE_CACHE];

const SHELL_URLS = ['/m/', '/static/m/style.css', '/static/m/app.js', '/static/favicon.svg'];
const DATA_URL = '/api/episodes/compact';

self.addEventListener('install', e => {
  // cache: 'reload' skips the HTTP cache, which may still hold the previous release.
  const fresh = SHELL_URLS.map(url => new Request(url, { cache: 'reload' }));
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('martha-') && !KEEP.includes(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const { origin, pathname } = new URL(e.request.url);
  if (e.request.method !== 'GET' || origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(async () => (await caches.match('/m/')) || offline()));
  else if (pathname === DATA_URL) e.respondWith(networkFirst(e.request, DATA_CACHE));
  else if (pathname.startsWith('/static/episode-images/')) e.respondWith(cacheFirst(e.request, IMAGE_CACHE, IMAGE_LIMIT));
  else if (pathname.startsWith('/static/')) e.respondWith(cacheFirst(e.request, SHELL_CACHE));
});

async function save(req, res, cacheName, limit = Infinity) {
  if (!res.ok) return res;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(req, res.clone());
    const keys = await cache.keys(); // oldest first
    await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map(k => cache.delete(k)));
  } catch {
    // The device is out of storage. The answer itself is still good.
  }
  return res;
}

const offline = () => new Response('Offline', { status: 503 });

async function cacheFirst(req, cacheName, limit) {
  const cached = await caches.match(req);
  if (cached) return cached;
  return fetch(req).then(res => save(req, res, cacheName, limit), offline);
}

async function networkFirst(req, cacheName) {
  return fetch(req).then(
    res => save(req, res, cacheName),
    async () => (await caches.match(req)) || offline()
  );
}
