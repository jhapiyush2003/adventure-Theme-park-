/* Adventure World service worker.
   - Caches only the static app shell (HTML, CSS, JS, fonts, icons) so the app opens offline.
   - NEVER caches /api/ requests, cookies, bookings, tickets or any customer data.
   - Only same-origin GET requests are handled. */
const VERSION = 'aw-shell-v2';
const SHELL = ['./', 'index.html', 'offline.html', 'css/site.css', 'css/premium.css', 'css/app.css', 'js/core.js', 'js/content.js', 'js/pages.js', 'js/booking.js', 'js/discover.js', 'js/app.js',
  'vendor/fa/css/all.min.css', 'vendor/qrcode.min.js', 'vendor/jspdf.umd.min.js', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;   // private data: always the network
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('index.html').then(r => r || caches.match('offline.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(res => { if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; }).catch(() => hit);
    return hit || net;   // cache first, refreshed in the background
  }));
});
