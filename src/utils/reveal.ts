// Scroll-reveal (Task 7): elements with the `.reveal` class inside the
// observed root fade/slide in when they enter the viewport (CSS transition
// on opacity/transform, staggered via inline transition-delay). Falls back
// to showing everything when IntersectionObserver is unavailable, so
// content is never stuck hidden.
//
// Safety net (2026-12-06): after ~1.2s every `.reveal` descendant is
// revealed even if the observer never fired for it. This matters because
// the observer only watches the nodes present when the effect runs —
// after an edit that swaps in new nodes without the effect re-running
// (e.g. a variant/layout change), those nodes would otherwise sit at
// opacity 0 forever and the preview would look blank until a full page
// refresh. The observer still drives the normal fade-in for nodes that
// enter the viewport before the timer fires.
import { useEffect, type RefObject } from 'react';

export function useRevealOnScroll(
  rootRef: RefObject<HTMLElement | null>,
  deps: unknown[] = [],
): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const revealAll = () => {
      root.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
    };
    if (typeof IntersectionObserver === 'undefined') {
      revealAll();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    );
    root.querySelectorAll('.reveal').forEach((el) => io.observe(el));
    // Already in view at mount (hero on load): reveal immediately —
    // never leave above-the-fold content invisible waiting on the
    // observer threshold/rootMargin or the safety timer.
    root.querySelectorAll('.reveal').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) {
        el.classList.add('is-visible');
        io.unobserve(el);
      }
    });
    const safetyTimer = window.setTimeout(revealAll, 1200);
    return () => {
      io.disconnect();
      window.clearTimeout(safetyTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
