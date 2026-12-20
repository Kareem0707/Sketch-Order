// Shared cover observers (child C perf, 2026-12-20).
//
// Every mounted template cover used to construct its own
// ResizeObserver (ScaledFirstFoldStage — two per mobile card) and
// its own IntersectionObserver for lazy mount. With a windowed
// gallery that is still ~12-24 observer objects churning on every
// scroll/filter, each callback doing its own layout read. These
// helpers keep ONE ResizeObserver and one IntersectionObserver
// per rootMargin for the whole page, dispatch by element, and
// batch resize callbacks into a single animation frame so a
// viewport resize/rotation re-scales covers in one pass instead
// of N interleaved read/write cycles.

type ResizeCallback = (width: number, height: number) => void;
type IntersectCallback = (isIntersecting: boolean) => void;

let sharedResizeObserver: ResizeObserver | null = null;
const resizeCallbacks = new WeakMap<Element, ResizeCallback>();
const pendingResizes = new Map<Element, { width: number; height: number }>();
let resizeRaf = 0;

function flushResizes(): void {
  resizeRaf = 0;
  const entries = [...pendingResizes.entries()];
  pendingResizes.clear();
  for (const [el, size] of entries) {
    resizeCallbacks.get(el)?.(size.width, size.height);
  }
}

/** Observe an element's size via the page-wide ResizeObserver.
 *  Returns an unsubscribe function. No-ops (never calls back)
 *  where ResizeObserver is unavailable — callers measure once
 *  synchronously themselves. */
export function observeCoverResize(
  el: Element,
  cb: ResizeCallback,
): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  if (!sharedResizeObserver) {
    sharedResizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        pendingResizes.set(entry.target, {
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
      if (!resizeRaf) resizeRaf = requestAnimationFrame(flushResizes);
    });
  }
  resizeCallbacks.set(el, cb);
  sharedResizeObserver.observe(el);
  return () => {
    resizeCallbacks.delete(el);
    pendingResizes.delete(el);
    sharedResizeObserver?.unobserve(el);
  };
}

const intersectObservers = new Map<
  string,
  { observer: IntersectionObserver; callbacks: WeakMap<Element, IntersectCallback> }
>();

/** Observe intersection via a shared IntersectionObserver keyed by
 *  rootMargin/threshold. Without IO support the callback fires
 *  immediately with `true` (mount/visible fallback). */
export function observeCoverIntersection(
  el: Element,
  cb: IntersectCallback,
  rootMargin = '0px',
  threshold = 0,
): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    cb(true);
    return () => undefined;
  }
  const key = `${rootMargin}|${threshold}`;
  let entry = intersectObservers.get(key);
  if (!entry) {
    const callbacks = new WeakMap<Element, IntersectCallback>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting);
      },
      { rootMargin, threshold },
    );
    entry = { observer, callbacks };
    intersectObservers.set(key, entry);
  }
  entry.callbacks.set(el, cb);
  entry.observer.observe(el);
  return () => {
    entry.callbacks.delete(el);
    entry.observer.unobserve(el);
  };
}
