// Reference-counted body scroll lock for modals.
//
// Several modals can be open at once (e.g. the order modal + its Google
// sign-in modal); the page must stay locked until the LAST one closes,
// so the lock is counted instead of blindly restored on unmount.
import { useEffect } from 'react';

let lockCount = 0;
let previousOverflow = '';
let previousHtmlOverflow = '';

function lock(): void {
  if (typeof document === 'undefined') return;
  if (lockCount === 0) {
    previousOverflow = document.body.style.overflow;
    previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    // iOS Safari scrolls the <html> element, not <body>: locking the body
    // alone does not stop the page behind a modal from moving.
    document.documentElement.style.overflow = 'hidden';
  }
  lockCount += 1;
}

function unlock(): void {
  if (typeof document === 'undefined') return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = previousOverflow;
    document.documentElement.style.overflow = previousHtmlOverflow;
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
