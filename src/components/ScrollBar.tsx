// PageScrollBar (2026-12-11, Kareem: "add on the right side a scroll
// bar to make long scrolling easier, and its look should match the
// website's design").
//
// A slim custom scroll-progress thumb fixed to the RIGHT edge of the
// viewport (physical `right`, so it stays on the right in both RTL and
// LTR). It complements the styled native page scrollbar in index.css:
// the native bar is the no-JS fallback, and while this component is
// mounted it adds `sk-custom-scroll` to <html>, which hides the native
// bar so only one scrollbar is ever visible.
//
// Behaviour:
// - Shows only when the page actually scrolls (hidden on short pages);
//   idle it dims to 45% opacity, full opacity while scrolling / on
//   hover / while dragging.
// - Drag the thumb to scrub the page (Pointer Events + setPointerCapture,
//   `touch-action: none` so the drag never scrolls the page itself).
// - Click (fine pointers only) on the track jumps to that position.
// - Keyboard: the thumb is focusable — arrows / PageUp / PageDown /
//   Home / End scroll the page.
// - Never overlaps the split dock / mobile thumb dock: the track ends
//   100px above the viewport bottom (the dock occupies at most ~86px),
//   and it starts 76px below the top so it never covers the sticky
//   navbar. z-index 30 sits below the navbar (40), the dock (50) and
//   every modal backdrop (50+), so it is always underneath them.
// - While a modal / mobile sheet is open (the `sketch:dock-overlay`
//   signal the dock counts) the thumb hides, like the dock retracts.
// - Zero React re-renders while scrolling: one passive scroll listener
//   + rAF throttle writes geometry straight to the thumb's style, the
//   same pattern FloatingBottomNav uses. transform/opacity only.
// - `prefers-reduced-motion`: transitions snap off and track-click
//   jumps are instant.
// - Mounted at App level (one instance per view branch — App has no
//   single wrapper, so it follows the FloatingBottomNav / OrderModal
//   per-branch pattern). It is a page-level element, never inside the
//   Studio phone preview frame.

import { useEffect, useRef } from 'react';
import { DOCK_OVERLAY_EVENT } from '../lib/dockOverlay';
import { useLanguage } from '../i18n';

const MIN_THUMB_PX = 40;
const IDLE_AFTER_MS = 1600;

// Keyboard support: arrows / PageUp / PageDown / Home / End. Needs no
// refs — it only reads window/document geometry.
function onThumbKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
  const doc = document.documentElement;
  const vh = window.innerHeight;
  const maxScroll = doc.scrollHeight - vh;
  if (maxScroll <= 0) return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let top: number | null = null;
  switch (e.key) {
    case 'ArrowDown':
      top = window.scrollY + 40;
      break;
    case 'ArrowUp':
      top = window.scrollY - 40;
      break;
    case 'PageDown':
      top = window.scrollY + vh * 0.9;
      break;
    case 'PageUp':
      top = window.scrollY - vh * 0.9;
      break;
    case 'Home':
      top = 0;
      break;
    case 'End':
      top = maxScroll;
      break;
    default:
      return;
  }
  e.preventDefault();
  window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
}

export const PageScrollBar: React.FC = () => {
  const { lang } = useLanguage();
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb) return;
    const doc = document.documentElement;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // While mounted, this thumb replaces the native page bar (see
    // index.css: html.sk-custom-scroll). Without JS the styled native
    // bar from the same stylesheet is the fallback.
    doc.classList.add('sk-custom-scroll');

    let overlayCount = 0;
    let idleTimer: number | null = null;
    let dragging = false;
    let dragGrabOffset = 0;
    let rafId = 0;
    let ticking = false;

    // Recompute thumb size/position from the live page geometry.
    // Hides the thumb when the page does not scroll (short page) or
    // while a modal / sheet is open.
    const apply = () => {
      ticking = false;
      const trackH = track.getBoundingClientRect().height;
      const viewportH = window.innerHeight;
      const docH = doc.scrollHeight;
      const maxScroll = docH - viewportH;
      const scrollable = maxScroll > 4 && trackH > 0;
      track.classList.toggle('sk-scroll-hidden', !scrollable || overlayCount > 0);
      if (!scrollable) return;
      const thumbH = Math.max(
        MIN_THUMB_PX,
        Math.min(trackH, (trackH * viewportH) / docH),
      );
      const maxThumbY = Math.max(0, trackH - thumbH);
      const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      thumb.style.height = `${thumbH}px`;
      thumb.style.transform = `translateY(${progress * maxThumbY}px)`;
      thumb.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    };

    const requestApply = () => {
      if (!ticking) {
        ticking = true;
        rafId = requestAnimationFrame(apply);
      }
    };

    const wake = () => {
      track.classList.remove('sk-scroll-idle');
      if (idleTimer != null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (!dragging) track.classList.add('sk-scroll-idle');
      }, IDLE_AFTER_MS);
    };

    const onScroll = () => {
      wake();
      requestApply();
    };
    const onResize = () => {
      wake();
      requestApply();
    };
    const onOverlay = (e: Event) => {
      const open = (e as CustomEvent<{ open: boolean }>).detail?.open === true;
      overlayCount = Math.max(0, overlayCount + (open ? 1 : -1));
      requestApply();
    };

    // Drag the thumb to scrub the page.
    const onThumbPointerDown = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const thumbRect = thumb.getBoundingClientRect();
      dragGrabOffset = e.clientY - thumbRect.top;
      dragging = true;
      track.classList.add('sk-scroll-dragging');
      track.classList.remove('sk-scroll-idle');
      try {
        thumb.setPointerCapture(e.pointerId);
      } catch {
        // Ignore — the pointermove fallback below still works.
      }
    };
    const onThumbPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const trackRect = track.getBoundingClientRect();
      const trackH = trackRect.height;
      const thumbH = thumb.getBoundingClientRect().height;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      if (maxScroll <= 0 || trackH - thumbH <= 0) return;
      const y = Math.min(
        Math.max(0, e.clientY - trackRect.top - dragGrabOffset),
        trackH - thumbH,
      );
      window.scrollTo({ top: (y / (trackH - thumbH)) * maxScroll, behavior: 'auto' });
    };
    const onThumbPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      track.classList.remove('sk-scroll-dragging');
      wake();
    };

    // Click on the empty track jumps so the thumb centres on the click.
    // Fine pointers only (the track has pointer-events: none on touch,
    // so it can never block taps on cards at the page edge).
    const onTrackPointerDown = (e: PointerEvent) => {
      if (e.target !== track) return;
      const trackRect = track.getBoundingClientRect();
      const trackH = trackRect.height;
      const thumbH = thumb.getBoundingClientRect().height;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      if (maxScroll <= 0 || trackH - thumbH <= 0) return;
      const fraction = Math.min(
        Math.max(0, (e.clientY - trackRect.top - thumbH / 2) / (trackH - thumbH)),
        1,
      );
      window.scrollTo({
        top: fraction * maxScroll,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    };

    thumb.addEventListener('pointerdown', onThumbPointerDown);
    thumb.addEventListener('pointermove', onThumbPointerMove);
    thumb.addEventListener('pointerup', onThumbPointerUp);
    thumb.addEventListener('pointercancel', onThumbPointerUp);
    track.addEventListener('pointerdown', onTrackPointerDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener(DOCK_OVERLAY_EVENT, onOverlay);
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => requestApply())
        : null;
    ro?.observe(doc);

    // First paint + idle state.
    track.classList.add('sk-scroll-idle');
    apply();
    wake();

    return () => {
      if (idleTimer != null) window.clearTimeout(idleTimer);
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      thumb.removeEventListener('pointerdown', onThumbPointerDown);
      thumb.removeEventListener('pointermove', onThumbPointerMove);
      thumb.removeEventListener('pointerup', onThumbPointerUp);
      thumb.removeEventListener('pointercancel', onThumbPointerUp);
      track.removeEventListener('pointerdown', onTrackPointerDown);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener(DOCK_OVERLAY_EVENT, onOverlay);
      doc.classList.remove('sk-custom-scroll');
    };
  }, []);

  return (
    <div
      ref={trackRef}
      className="sk-page-scroll"
      // Plain wrapper div (no semantics, no tab stop); the thumb inside
      // is the focusable element with its own scrollbar role + label.
    >
      <div
        ref={thumbRef}
        className="sk-page-scroll-thumb"
        role="scrollbar"
        aria-controls="root"
        aria-orientation="vertical"
        aria-label={lang === 'en' ? 'Scrollbar' : 'شريط التمرير'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        tabIndex={0}
        onKeyDown={onThumbKeyDown}
      />
    </div>
  );
};
