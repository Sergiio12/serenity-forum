/*
 * Serenity's small, public-only service worker.
 *
 * It intentionally does not cache requests with an Authorization header. A
 * shared browser must never replay one member's notifications, messages or
 * settings to another member after logout. Anonymous public reads are safe to
 * keep and are enough to make forums already visited readable on a train or
 * during a short network outage.
 */
const VERSION = '2.73.0';
const SHELL_CACHE = `serenity-shell-${VERSION}`;
const API_CACHE = `serenity-public-api-${VERSION}`;
const OFFLINE_URL = '/index.html';

const PRECACHE = [
  '/',
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => (key.startsWith('serenity-shell-') && key !== SHELL_CACHE)
          || (key.startsWith('serenity-public-api-') && key !== API_CACHE))
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  // A navigation must always return the SPA shell when the network is down;
  // Angular can then render any public API payload cached below.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL_CACHE, OFFLINE_URL));
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    if (!isPublicCacheableApi(request, url)) {
      return;
    }
    event.respondWith(networkFirst(request, API_CACHE));
    return;
  }

  // Hashed Angular chunks and styles are immutable for a given release. Cache
  // them on first use, while the versioned shell cache removes old releases.
  if (['script', 'style', 'font', 'image'].includes(request.destination)) {
    event.respondWith(cacheFirst(request, SHELL_CACHE));
  }
});

/** Network first keeps public pages fresh, falling back to the last visit. */
async function networkFirst(request, cacheName, fallbackUrl) {
  try {
    const response = await fetchWithTimeout(request, 4000);
    if (response && response.ok) {
      await putIfCacheable(cacheName, request, response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    if (fallbackUrl) {
      const fallback = await (await caches.open(SHELL_CACHE)).match(fallbackUrl);
      if (fallback) {
        return fallback;
      }
    }
    return new Response('Serenity no está disponible sin conexión todavía.', {
      status: 503,
      statusText: 'Offline',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  try {
    const response = await fetchWithTimeout(request, 6000);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

/**
 * Public API allow-list. The first guard is as important as this list: even a
 * nominally public path can contain viewer-specific fields when authenticated.
 */
function isPublicCacheableApi(request, url) {
  if (request.headers.has('authorization')) {
    return false;
  }
  if (url.pathname === '/api/site' || url.pathname === '/api/categories'
      || url.pathname === '/api/prefixes' || url.pathname === '/api/stats') {
    return true;
  }
  // Do not cache arbitrary search terms: unlike a visited thread, a search
  // query can create an unbounded number of cache entries and is cheap to
  // repeat when the network returns.
  return /^\/api\/(categories|threads|members|tags|trophies|feed)(\/|$)/.test(url.pathname);
}

async function putIfCacheable(cacheName, request, response) {
  if (!response || !response.ok || response.type === 'opaque'
      || response.headers.get('cache-control')?.includes('no-store')) {
    return;
  }
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  if (cacheName === API_CACHE) {
    // A member can visit many pages and categories. Keep the offline aid useful
    // without allowing an afternoon of navigation to consume the whole quota.
    const keys = await cache.keys();
    const excess = keys.length - 80;
    if (excess > 0) {
      await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
    }
  }
}

function fetchWithTimeout(request, timeout) {
  return Promise.race([
    fetch(request),
    new Promise((_, reject) => setTimeout(() => reject(new Error('network timeout')), timeout)),
  ]);
}
