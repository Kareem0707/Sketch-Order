// Scroll-reveal (Task 7): elements with the `.reveal` class inside the
// observed root fade/slide in when they enter the viewport (CSS transition
// on opacity/transform, staggered via inline transition-delay). Falls back
// to showing everything when IntersectionObserver is unavailable, so
// content is never stuck hidden.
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
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
