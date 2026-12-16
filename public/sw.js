/* Sketch Order service worker (Task C — PWA).
 *
 * Strategy, deliberately conservative so a deploy can never strand a
 * customer on a stale store or a cached API answer:
 *  - NETWORK-ONLY (never intercepted, never cached): /api/*, Supabase
 *    (*.supabase.co), Google (accounts.google.com / *.google.com /
 *    *.googleapis.com / *.gstatic.com — GSI + fonts), every non-GET,
 *    and every other cross-origin request (product images etc.).
 *  - NETWORK-FIRST: HTML navigations / documents. The cached shell is
 *    only an offline fallback, refreshed on every successful load.
 *  - CACHE-FIRST: same-origin /assets/* (Vite hashed bundles +
 *    feature images) and /brand/* (mascot/seal). Filenames under
 *    /assets are content-hashed; /brand is covered by the versioned
 *    cache cleanup below — bump SW_VERSION whenever brand artwork or
 *    this file's strategy changes and old caches are deleted on
 *    activate.
 *  - Everything else same-origin (icons, manifest): stale-while-
 *    revalidate, except /sw.js and /site.webmanifest which are
 *    network-first so updates are picked up promptly.
 */
const SW_VERSION = 'v2-2026-12-16';
const STATIC_CACHE = `sketch-order-static-${SW_VERSION}`;
const SHELL_CACHE = `sketch-order-shell-${SW_VERSION}`;
const CURRENT_CACHES = [STATIC_CACHE, SHELL_CACHE];

// Minimal precache: the shell + install icons. Bundles under /assets
// are hashed and cached cache-first as they are fetched, so they are
// not listed here (their names change every build).
const PRECACHE_URLS = [
  '/',
  '/site.webmanifest',
  '/icon-192.png?v=3',
  '/icon-512.png?v=3',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png?v=3',
  '/brand/support-mascot.png',
  '/brand/sketch-order-mascot-seal.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined) // a missing icon must not block install
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // PWA-01: keep the PREVIOUS generation's caches alongside the
        // current ones. A tab open across this deploy still holds the
        // old HTML's hashed chunk names; purging them here made its
        // next lazy import 404 -> white screen. Keeping one previous
        // generation (cacheFirst below matches across caches) lets
        // that tab finish on the old build; the generation before
        // that is deleted, so storage stays bounded at two builds.
        const generations = [];
        for (const key of keys) {
          const m = /^sketch-order-(?:static|shell)-(.+)$/.exec(key);
          if (m && !generations.includes(m[1])) generations.push(m[1]);
        }
        // Cache keys come back in creation order: the last non-current
        // generation is the immediately previous build.
        const previous = generations.filter((g) => g !== SW_VERSION).pop();
        const keep = new Set(CURRENT_CACHES);
        if (previous) {
          keep.add(`sketch-order-static-${previous}`);
          keep.add(`sketch-order-shell-${previous}`);
        }
        return Promise.all(
          keys.filter((key) => !keep.has(key)).map((key) => caches.delete(key)),
        );
      })
      .then(() => self.clients.claim()),
  );
});

function isNetworkOnly(url) {
  if (url.origin !== self.location.origin) return true; // supabase, google, images…
  if (url.pathname.startsWith('/api/')) return true;
  return false;
}

function isCacheFirst(url) {
  return url.pathname.startsWith('/assets/') || url.pathname.startsWith('/brand/');
}

function isDocument(request, url) {
  return (
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html')
  );
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (err) {
    const cached = (await cache.match(request)) || (await cache.match('/'));
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  // PWA-01: match across ALL caches first — an old tab's hashed
  // chunk lives in the previous generation's static cache (kept on
  // activate), not the current one. Hashed names are immutable, so
  // a hit in any generation is byte-correct.
  const cached = (await caches.match(request)) || (await cache.match(request));
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })
    .catch(() => undefined);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const response = await network;
  if (response) return response;
  throw new Error('offline and not cached');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // network-only
  if (request.headers.has('range')) return; // media ranges: network-only

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (isNetworkOnly(url)) return; // /api, supabase, google, cross-origin

  if (isDocument(request, url)) {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }
  if (url.pathname === '/sw.js' || url.pathname === '/site.webmanifest') {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }
  if (isCacheFirst(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request, event));
});
