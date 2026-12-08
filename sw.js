/* ============================================================
   Service worker — makes the app open instantly and work offline.
   • App files: network-first (so updates arrive), cache fallback.
   • Everything else cross-origin (login, database) is never touched.
   ============================================================ */
const VERSION = 'mhm-v2.2.0';
const SHELL = [
  './', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './css/app.css',
  './js/app.js', './js/actions.js', './js/store.js', './js/ui.js', './js/charts.js', './js/mortgage.js',
  './js/recurring.js', './js/bankreport.js', './js/cats.js', './js/gestures.js', './js/config.js', './js/backend-firebase.js', './js/vendor/firebase.js',
  './js/pages/dashboard.js', './js/pages/money.js', './js/pages/mortgage.js', './js/pages/property.js', './js/pages/settings.js',
  './fonts/heebo-hebrew-400-normal.woff2', './fonts/heebo-hebrew-500-normal.woff2', './fonts/heebo-hebrew-700-normal.woff2', './fonts/heebo-hebrew-800-normal.woff2',
  './fonts/heebo-latin-400-normal.woff2', './fonts/heebo-latin-500-normal.woff2', './fonts/heebo-latin-700-normal.woff2', './fonts/heebo-latin-800-normal.woff2',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;

  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
