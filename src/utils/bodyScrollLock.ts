// Reference-counted body scroll lock for modals.
//
// Several modals can be open at once (e.g. the order modal + its Google
// sign-in modal); the page must stay locked until the LAST one closes,
// so the lock is counted instead of blindly restored on unmount.
//
// HARDENING (Worker 3, 2026-12-11 — Kareem's intermittent stuck scroll):
// the old code restored the saved overflow values whenever the count hit
// zero. A saved value of 'hidden' is only possible when a lock was
// acquired while the page was ALREADY locked (e.g. two lock mechanisms
// overlapping, or a lock/unlock pair running out of order across a
// branch swap), and restoring it re-imposes a dead lock: no modal is
// open, the count is 0, but the page stays unscrollable. Headless
// reproduction (research/.../worker3-scroll, sequence A) showed exactly
// that: body overflow 'hidden' with count 0 and scrollY frozen at 0.
// So the final unlock NEVER restores 'hidden' (it clears to '' instead),
// and an unlock when the count is already 0 is a no-op that must not
// touch the DOM with stale saved values.
import { useEffect } from 'react';

let lockCount = 0;
let previousOverflow = '';
let previousHtmlOverflow = '';

function applyLock(): void {
  document.body.style.overflow = 'hidden';
  // iOS Safari scrolls the <html> element, not <body>: locking the body
  // alone does not stop the page behind a modal from moving.
  document.documentElement.style.overflow = 'hidden';
}

function applyUnlock(): void {
  // Never restore 'hidden': see the header note. A saved 'hidden' can
  // only come from another lock that has already released.
  document.body.style.overflow =
    previousOverflow === 'hidden' ? '' : previousOverflow;
  document.documentElement.style.overflow =
    previousHtmlOverflow === 'hidden' ? '' : previousHtmlOverflow;
}

function lock(): void {
  if (typeof document === 'undefined') return;
  if (lockCount === 0) {
    previousOverflow = document.body.style.overflow;
    previousHtmlOverflow = document.documentElement.style.overflow;
    applyLock();
  }
  lockCount += 1;
}

function unlock(): void {
  if (typeof document === 'undefined') return;
  if (lockCount === 0) return;
  lockCount -= 1;
  if (lockCount === 0) {
    applyUnlock();
  }
}

/** Lock body scrolling while `active` is true; safe with nested modals. */
export function useBodyScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    lock();
    return () => unlock();
  }, [active]);
}
