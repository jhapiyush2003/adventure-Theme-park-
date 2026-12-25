/* Adventure World service worker.
   - Never touches /api (bookings and payments must always be live).
   - Hashed build assets and icons: cache-first. Photos: network-first.
   - Page navigations: network-first, falling back to the offline page. */
const VERSION = 'aw-v2';
const SHELL = ['/offline.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon.svg'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/images/') || url.pathname.startsWith('/icons/')) {
    const fresh = fetch(req).then((res) => {
      if (res.ok && !(res.headers.get('content-type') || '').startsWith('text/html')) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    });
    // Build files are hashed and never change. Photos can be replaced, so ask the network first.
    e.respondWith(url.pathname.startsWith('/images/')
      ? fresh.catch(() => caches.match(req))
      : caches.match(req).then((hit) => hit || fresh));
  }
});
