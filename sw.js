// Bump CACHE when a precached file changes so activate drops the previous cache.
const CACHE = 'bill-splitter-v5';

const SHELL = [
  './',
  './index.html',
  './styles.css',
  './theme.css',
  './theme.js',
  './app.js',
  './split.js',
  './logo.svg',
  './favicon.svg',
  './favicon-32.png',
  './assets/glow-band.webp',
  './fonts/inter-latin.woff2',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  event.respondWith(fromNetwork(request));
});

async function fromNetwork(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request)
      || (request.mode === 'navigate' ? await cache.match('./index.html') : undefined)
      || (request.mode === 'navigate' ? await cache.match('./') : undefined);
    if (cached) return cached;
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}
