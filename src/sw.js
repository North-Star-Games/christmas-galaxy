// Service worker: makes Bauble rescue installable and playable offline.
// The build replaces __BUILD_ID__ with a hash of the game, so every deploy gets a
// fresh cache and old ones are dropped.
const BUILD = '__BUILD_ID__';
const CACHE = `bauble-${BUILD}`;
const FONTS = 'bauble-fonts';
const SHELL = [
  './',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// the page: network first so a new deploy shows up at once, the cached copy when offline
async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) cache.put('./', fresh.clone());
    return fresh;
  } catch {
    return (await cache.match('./')) || Response.error();
  }
}

// icons, manifest and anything else of ours: cache first
async function asset(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

// Google Fonts: serve the cached copy at once and refresh it in the background
async function font(request, event) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(request);
  const update = fetch(request)
    .then((r) => {
      if (r.ok || r.type === 'opaque') cache.put(request, r.clone());
      return r;
    })
    .catch(() => hit || Response.error());
  if (hit) {
    event.waitUntil(update.then(() => undefined));
    return hit;
  }
  return update;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (url.origin === self.location.origin) event.respondWith(asset(request));
  else if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) event.respondWith(font(request, event));
});
