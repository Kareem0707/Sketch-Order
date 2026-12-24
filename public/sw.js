/* Sketch Order service worker (Task C — PWA).
 *
 * Strategy, deliberately conservative so a deploy can never strand a
 * customer on a stale store or a cached API answer:
 *  - NETWORK-ONLY (never intercepted, never cached): /api/*, Supabase
 *    (*.supabase.co), Google (accounts.google.com / *.google.com /
 *    *.googleapis.com / *.gstatic.com — GSI + fonts), every non-GET,
 *    and every other cross-origin request (product images etc.).
 *  - NETWORK-FIRST: public HTML navigations / documents. The cached
 *    shell is only an offline fallback, refreshed on every
 *    successful load.
 *  - NETWORK-ONLY navigations (STEP 3 veto): sensitive routes
 *    (admin/portal/partner/track/studio + legacy admin query
 *    params) are never cached and never answered with the cached
 *    shell offline — the precached /offline.html answers instead,
 *    so a shared device can never replay an authenticated surface
 *    from cache.
 *  - CACHE-FIRST: same-origin hashed /assets/* bundles only (Vite
 *    content-hashed filenames are immutable by construction).
 *  - STALE-WHILE-REVALIDATE (PWA-02): every UNHASHED same-origin
 *    asset — /brand/* mascot/seal, /assets/features/* images, icons
 *    — so replacing the file under the same name reaches returning
 *    visitors on the next visit instead of being cache-first forever.
 *  - /sw.js and /site.webmanifest are network-first so updates are
 *    picked up promptly.
 *
 * SW_VERSION is stamped at build time (vite.config.ts
 * stampServiceWorkerVersion): a hash of the emitted asset filenames
 * + this file, so every deploy that changes any bundle gets fresh
 * versioned caches with no manual bump to forget. The placeholder
 * below only survives in dev, where the worker never registers.
 */
const SW_VERSION = '__BUILD_VERSION__';
const STATIC_CACHE = `sketch-order-static-${SW_VERSION}`;
const SHELL_CACHE = `sketch-order-shell-${SW_VERSION}`;
const CURRENT_CACHES = [STATIC_CACHE, SHELL_CACHE];

// Minimal precache: the shell + install icons. Bundles under /assets
// are hashed and cached cache-first as they are fetched, so they are
// not listed here (their names change every build).
const PRECACHE_URLS = [
  '/',
  '/offline.html',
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
      // PWA-02: per-URL allSettled precache. cache.addAll is atomic —
      // one 404 icon discarded the WHOLE precache (shell included)
      // and the catch swallowed it, so offline silently never worked.
      .then(async (cache) => {
        await Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)));
        // FIX4+5 offline: first-visit entry JS/CSS load BEFORE this
        // worker controls the page, so cache-first never sees them
        // and an offline reload served shell HTML with dead script
        // tags (blank). Parse the precached shell for its hashed
        // /assets/* entry files and precache those too.
        try {
          const shell = await cache.match('/');
          const html = shell ? await shell.text() : '';
          const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)]
            .map((m) => m[1]);
          await Promise.allSettled(assets.map((url) => cache.add(url)));
        } catch { /* shell precache already settled above */ }
      })
      .catch(() => undefined) // precache must not block install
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

// Sensitive surfaces: authenticated/personal routes whose shell
// must never be cached or replayed offline (STEP 3). Hash twins
// never reach the SW (fragments are not sent), clean paths do.
const SENSITIVE_PATHS = [
  '/secret-admin',
  '/admin',
  '/admin-vault',
  '/portal',
  '/partner',
  '/track',
  '/studio',
];

function isSensitiveNavigation(url) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (
    SENSITIVE_PATHS.some(
      (base) => path === base || path.startsWith(`${base}/`),
    )
  ) {
    return true;
  }
  // Legacy query-param entries to the same surfaces.
  return (
    url.searchParams.has('portal') ||
    url.searchParams.has('admin_key') ||
    url.searchParams.get('admin') === 'secret'
  );
}

async function sensitiveNavigation(request) {
  try {
    // Network-only: never cache.put, never shell fallback.
    return await fetch(request);
  } catch (err) {
    const offline = await caches.match('/offline.html');
    if (offline) return offline;
    throw err;
  }
}

function isCacheFirst(url) {
  // PWA-02: only content-hashed bundle files. /assets/features/*
  // images and /brand/* artwork keep stable names across deploys, so
  // they go through staleWhileRevalidate below, never cache-first.
  return (
    url.pathname.startsWith('/assets/') &&
    !url.pathname.startsWith('/assets/features/')
  );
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
    if (request.mode === 'navigate') {
      const offline = await caches.match('/offline.html');
      if (offline) return offline;
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  // FIX4+5: ignoreVary — assets ship `Vary: Origin`; precache
  // (cache.add, no Origin) vs module-script requests (Origin)
  // otherwise miss and offline reload blanks.
  // PWA-01: match across ALL caches first — an old tab's hashed
  // chunk lives in the previous generation's static cache (kept on
  // activate), not the current one. Hashed names are immutable, so
  // a hit in any generation is byte-correct.
  const cached =
    (await caches.match(request, { ignoreVary: true })) ||
    (await cache.match(request, { ignoreVary: true }));
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(STATIC_CACHE);
  // Match across generations too (previous build kept on activate),
  // then refresh into the CURRENT cache in the background.
  const cached =
    (await caches.match(request, { ignoreVary: true })) ||
    (await cache.match(request, { ignoreVary: true }));
  // cache:'no-cache' forces HTTP revalidation — unhashed assets sit
  // behind long max-age/immutable headers (vercel.json), and a plain
  // fetch would happily re-cache the stale HTTP copy forever.
  const network = fetch(request, { cache: 'no-cache' })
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
    if (request.mode === 'navigate' && isSensitiveNavigation(url)) {
      event.respondWith(sensitiveNavigation(request));
      return;
    }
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

// FIX4+5 offline: the page posts the /assets/* URLs it already
// loaded (entry + route chunks fetched before this worker took
// control) so the visited route reloads offline. Precaching all
// ~770 chunks at install would be ~10MB; this caches only what
// the visitor actually used, into the versioned static cache.
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;
  const urls = data.urls.filter(
    (u) => typeof u === 'string' && u.startsWith(self.location.origin + '/assets/'),
  );
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => Promise.allSettled(urls.map((url) => cache.add(url))))
      .catch(() => undefined),
  );
});
