// Dock overlay signal (Worker F, 2026-12-10).
//
// Tiny CustomEvent-based signal so the floating dock knows when a
// fullscreen modal or mobile sheet is open and can retract cleanly
// instead of colliding with checkout CTAs. There was no global
// "a modal is open" signal in the app, so the modal open/close sites
// dispatch through here and the dock counts them.
//
// Usage at a modal site:
//   useEffect(() => { setDockOverlayOpen(isOpen); }, [isOpen]);
// The dock keeps a count (open = +1, close = -1, clamped at 0), so two
// stacked overlays still retract until the last one closes.

export const DOCK_OVERLAY_EVENT = 'sketch:dock-overlay';

export function setDockOverlayOpen(open: boolean): void {
  try {
    window.dispatchEvent(
      new CustomEvent(DOCK_OVERLAY_EVENT, { detail: { open } }),
    );
  } catch {
    // Ignore — the dock simply stays put if events can't dispatch.
  }
}

// React hook version of the signal (Worker 3, 2026-12-11).
//
// The old call-site pattern was
//   useEffect(() => { setDockOverlayOpen(x); return () => setDockOverlayOpen(false); }, [x]);
// which fires the close signal TWICE on every close (effect cleanup +
// effect re-run with the new value), so with two overlays open the
// dock's count dropped to 0 while one was still open and the dock
// popped back over it. This hook signals exactly once per transition
// (tracked with a ref) and still balances the count if the component
// unmounts or navigates away while open.
import { useEffect, useRef } from 'react';

export function useDockOverlaySignal(open: boolean): void {
  const signalledRef = useRef(false);
  useEffect(() => {
    if (signalledRef.current !== open) {
      signalledRef.current = open;
      setDockOverlayOpen(open);
    }
    return () => {
      if (signalledRef.current) {
        signalledRef.current = false;
        setDockOverlayOpen(false);
      }
    };
  }, [open]);
}
