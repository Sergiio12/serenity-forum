/*
 * Serenity's small, public-only service worker.
 *
 * It intentionally does not cache requests with an Authorization header. A
 * shared browser must never replay one member's notifications, messages or
 * settings to another member after logout. Anonymous public reads are safe to
 * keep and are enough to make forums already visited readable on a train or
 * during a short network outage.
 */
const VERSION = "2.141.17";
const SHELL_CACHE = `serenity-shell-${VERSION}`;
const API_CACHE = `serenity-public-api-${VERSION}`;
const OFFLINE_URL = '/index.html';

const PRECACHE = [
  '/',
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/brand/mark.svg',
  '/assets/fonts/instrument-sans.woff2',
  '/assets/fonts/fraunces.woff2',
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

/**
 * Browsers can rotate an endpoint or its keys without an explicit settings
 * action. While a Serenity tab is open, forward the new public subscription to
 * the authenticated Angular client; the client still performs the API write.
 */
self.addEventListener('pushsubscriptionchange', (event) => {
  const subscription = event.newSubscription;
  if (!subscription) {
    return;
  }
  const details = serializePushSubscription(subscription);
  if (!details) {
    return;
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => client.postMessage({
        type: 'PUSH_SUBSCRIPTION_CHANGED',
        subscription: details,
      }));
    }),
  );
});

function serializePushSubscription(subscription) {
  const p256dh = subscription.getKey('p256dh');
  const auth = subscription.getKey('auth');
  if (!p256dh || !auth) {
    return null;
  }
  return {
    endpoint: subscription.endpoint,
    keys: {
      p256dh: base64Url(new Uint8Array(p256dh)),
      auth: base64Url(new Uint8Array(auth)),
    },
  };
}

function base64Url(bytes) {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Push payloads contain no member data beyond the short notification text and
 * a same-origin navigation target. The service worker owns the permissioned
 * surface, so this also works when every Serenity tab is closed.
 */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = { body: event.data?.text() ?? '' };
  }
  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'Serenity';
  const body = typeof payload.body === 'string' && payload.body
    ? payload.body
    : 'Tienes una notificación nueva.';
  const rawUrl = typeof payload.url === 'string' ? payload.url : '/notificaciones';
  const url = rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/notificaciones';
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/assets/icons/icon-192.png',
    badge: '/assets/icons/icon-192.png',
    tag: typeof payload.tag === 'string' ? payload.tag : 'serenity-notification',
    renotify: true,
    data: { url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requested = event.notification.data?.url;
  const path = typeof requested === 'string' && requested.startsWith('/') && !requested.startsWith('//')
    ? requested : '/notificaciones';
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const existing = clients.find((client) => 'focus' in client);
      if (existing) {
        await existing.focus();
        if ('navigate' in existing && existing.url !== target) {
          await existing.navigate(target);
        }
        return;
      }
      await self.clients.openWindow(target);
    }),
  );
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
  // Do not cache arbitrary search terms or member lookups: unlike a visited
  // thread, they can create an unbounded number of entries and are cheap to
  // repeat when the network returns. Pagination of a known public page remains
  // cacheable, so an offline reader can continue through what they visited.
  if (url.search && (url.pathname === '/api/tags/search' || url.pathname === '/api/members'
      || url.pathname === '/api/search' || url.pathname === '/api/search/quick')) {
    return false;
  }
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
