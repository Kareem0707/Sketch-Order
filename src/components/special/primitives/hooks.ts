// Scroll/motion hooks for Special Templates (Phase 2).
// Passive listeners + rAF throttle; state updates only when the
// rounded value changes, so scroll never re-renders per pixel.
import { useEffect, useRef, useState, type RefObject } from 'react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** 0..1 progress of an element travelling through the viewport
 *  (0 = top edge enters bottom, 1 = bottom edge leaves top).
 *  Without a ref, whole-document scroll progress. */
export function useScrollProgress<T extends HTMLElement>(
  ref?: RefObject<T | null>,
): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      let p: number;
      const el = ref?.current;
      if (el) {
        const r = el.getBoundingClientRect();
        p = (window.innerHeight - r.top) / (window.innerHeight + r.height);
      } else {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        p = max > 0 ? window.scrollY / max : 0;
      }
      const rounded = Math.round(Math.min(1, Math.max(0, p)) * 200) / 200;
      setProgress((prev) => (prev === rounded ? prev : rounded));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [ref]);
  return progress;
}

/** Smoothed scroll velocity in px/frame, decaying to 0 at rest.
 *  Drives velocity marquees / tilt. Returns a ref (no re-render);
 *  read it inside rAF loops. */
export function useScrollVelocity(): RefObject<number> {
  const velocity = useRef(0);
  useEffect(() => {
    let lastY = window.scrollY;
    let raf = 0;
    const tick = () => {
      const y = window.scrollY;
      velocity.current = velocity.current * 0.82 + (y - lastY) * 0.18;
      if (Math.abs(velocity.current) < 0.01) velocity.current = 0;
      lastY = y;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return velocity;
}
