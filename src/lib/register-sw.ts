// Service worker registration (Task C — PWA).
//
// Registers /sw.js (public/sw.js: network-only /api + Supabase +
// Google, network-first HTML, cache-first /assets + /brand) after the
// page has loaded, production builds only. A customer landing directly
// on a store/demo route does not register it — their store stays a
// plain page with no platform caching layer; platform visitors get the
// installable PWA. Registration failures are silent by design: the
// site must work exactly the same without a service worker.
export const registerServiceWorker = (): void => {
  try {
    if (!import.meta.env.PROD) return;
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const hash = window.location.hash.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    if (
      hash.startsWith('#/store/') ||
      hash.startsWith('#/demo/') ||
      path.startsWith('/store/') ||
      path.startsWith('/demo/')
    ) {
      return;
    }

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((registration) => {
          // Check for a newer worker on each platform visit; the
          // worker itself skipWaiting()s + cleans old versioned
          // caches on activate.
          registration.update().catch(() => undefined);
          // FIX4+5 offline: hand the worker the asset URLs this
          // page already loaded (route chunks fetched before it
          // took control) so an offline reload of the visited
          // route boots instead of erroring on a missing chunk.
          navigator.serviceWorker.ready
            .then((ready) => {
              const sent = new Set<string>();
              const post = () => {
                const urls = performance
                  .getEntriesByType('resource')
                  .map((e) => e.name)
                  .filter(
                    (u) =>
                      u.startsWith(window.location.origin + '/assets/') &&
                      !sent.has(u),
                  );
                urls.forEach((u) => sent.add(u));
                if (urls.length) {
                  ready.active?.postMessage({ type: 'CACHE_URLS', urls });
                }
              };
              post();
              // Below-fold lazy chunks land after the first snapshot;
              // keep handing new asset URLs to the worker (debounced)
              // so the whole visited route is offline-capable.
              let timer = 0;
              try {
                const observer = new PerformanceObserver(() => {
                  window.clearTimeout(timer);
                  timer = window.setTimeout(post, 800);
                });
                observer.observe({ type: 'resource', buffered: true });
              } catch {
                window.setTimeout(post, 3000);
                window.setTimeout(post, 8000);
              }
            })
            .catch(() => undefined);
        })
        .catch(() => undefined);
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }
  } catch {
    // PWA is an enhancement, never a boot dependency.
  }
};
