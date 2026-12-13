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
//
// Nested-scroll audit (Module 2, 2026-12-13): the observer is rooted at
// the actual scroll container (Studio phone frame / modal body) when one
// exists, with amount 'some' (threshold [0, 0.05], no shrunk rootMargin).
// The old viewport-root observer at threshold 0.12 / -8% could never
// fire for a tall section (e.g. the whole product grid) clipped inside
// the frame — its visible ratio stayed under 12% — leaving a void. A
// 550ms failsafe also forces anything intersecting the scroller visible.
import { useEffect, type RefObject } from 'react';

function findRevealScroller(root: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = root;
  while (node && node !== document.body) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight + 4) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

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
    const scroller = findRevealScroller(root);
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { root: scroller, threshold: [0, 0.05], rootMargin: '0px' },
    );
    const intersects = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return false;
      const box = scroller
        ? scroller.getBoundingClientRect()
        : { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth };
      return r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right;
    };
    root.querySelectorAll('.reveal').forEach((el) => io.observe(el));
    // Already in view at mount (hero on load): reveal immediately —
    // never leave above-the-fold content invisible waiting on the
    // observer threshold/rootMargin or the safety timer.
    root.querySelectorAll('.reveal').forEach((el) => {
      if (intersects(el)) {
        el.classList.add('is-visible');
        io.unobserve(el);
      }
    });
    // Hard failsafe: anything intersecting the scroller viewport that
    // still has not revealed after 550ms is forced visible.
    const failsafeTimer = window.setTimeout(() => {
      root.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => {
        if (intersects(el)) {
          el.classList.add('is-visible');
          io.unobserve(el);
        }
      });
    }, 550);
    const safetyTimer = window.setTimeout(revealAll, 1200);
    return () => {
      io.disconnect();
      window.clearTimeout(failsafeTimer);
      window.clearTimeout(safetyTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
