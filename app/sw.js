// Offline shell. Your items live in IndexedDB, so everything except the AI
// calls works with no signal — on a bus, in a storage unit, wherever.

const CACHE = 'sundry-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/main.js',
  './js/ui.js',
  './js/store.js',
  './js/photos.js',
  './js/platforms.js',
  './js/ai.js',
  './js/market.js',
  './js/badges.js',
  './js/views/home.js',
  './js/views/capture.js',
  './js/views/item.js',
  './js/views/closet.js',
  './js/views/triage.js',
  './js/views/radar.js',
  './js/views/money.js',
  './js/views/settings.js',
  './icons/icon.svg',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(SHELL.map(u => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET') return;
  // Never cache Anthropic traffic.
  if (new URL(request.url).origin !== location.origin) return;

  // Network-first so a redeploy is picked up, cache as the fallback.
  e.respondWith(
    fetch(request)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(request).then(hit => hit || caches.match('./index.html')))
  );
});
