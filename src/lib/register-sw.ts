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
