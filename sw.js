// Kairos service worker: the app opens without a connection, and updates when it is back online.
const VERSION = 'kairos-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('kairos-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const save = (req, res) => { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); };

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // ChargeLedger lives in its own folder with its own service worker: leave it alone.
  if (url.origin === self.location.origin && url.pathname.includes('/chargeledger/')) return;

  // The page itself: the newest copy when online, the saved copy when offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req)
      .then(res => { if (res.ok) save('index.html', res); return res; })
      .catch(() => caches.match('index.html')));
    return;
  }

  // Fonts: saved after the first visit.
  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') save(req, res);
      return res;
    })));
    return;
  }

  // The app's own files: the saved copy at once, refreshed in the background.
  if (url.origin === self.location.origin) {
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok) save(req, res); return res; }).catch(() => hit);
      return hit || net;
    }));
  }

  // Everything else (Finnhub prices, TradingView charts) goes straight to the network.
});
