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
