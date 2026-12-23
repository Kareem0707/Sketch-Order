// UX24 P0-4 (2026-12-24): browser/phone Back closes the TOP overlay
// only — never the page under it, never two overlays at once.
//
// Each open overlay pushes one same-URL history entry tagged with
// its id. Back pops that entry: the global popstate handler closes
// exactly the top stack entry and restores the scroll position the
// page had when it opened. Closing programmatically (×, backdrop,
// Escape, success) consumes its own entry via history.back() with
// a suppress counter so the resulting popstate cannot close the
// overlay beneath. Nested overlays (cart -> checkout, order ->
// sign-in) therefore unwind one Back press at a time.
//
// The App router also listens to popstate; a same-URL overlay pop
// must not re-route (demo re-resolve, portal/admin re-probe), so the
// handler stamps `__sketchOverlayPop` on window and App skips a
// popstate that carries a fresh stamp for the current URL.
import { useEffect, useRef } from 'react';

interface OverlayEntry {
  id: number;
  close: () => void;
  scrollY: number;
  poppedByBack: boolean;
}

const stack: OverlayEntry[] = [];
let nextId = 1;
let suppressPops = 0;
let listening = false;

const stateOverlayId = (): number | null => {
  try {
    const id = (window.history.state as { __sketchOverlay?: unknown } | null)
      ?.__sketchOverlay;
    return typeof id === 'number' ? id : null;
  } catch {
    return null;
  }
};

function onPopState(): void {
  if (suppressPops > 0) {
    suppressPops -= 1;
    return;
  }
  const top = stack[stack.length - 1];
  if (!top) return;
  // Forward navigation back INTO this overlay's entry, or a route
  // entry pushed above it: the top overlay is still the current
  // history entry — nothing to close.
  if (stateOverlayId() === top.id) return;
  top.poppedByBack = true;
  stack.pop();
  try {
    (window as unknown as Record<string, unknown>).__sketchOverlayPop = {
      url: window.location.href,
      at: Date.now(),
    };
  } catch { /* stamp is best-effort */ }
  const { scrollY } = top;
  top.close();
  // Scroll preserved: the page behind never moved (scroll lock),
  // but browsers may restore a stale position on popstate — put
  // back exactly where the user was when the overlay opened.
  requestAnimationFrame(() => {
    if (stack.length === 0 && Math.abs(window.scrollY - scrollY) > 1) {
      window.scrollTo({ top: scrollY, behavior: 'instant' as ScrollBehavior });
    }
  });
}

function ensureListener(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', onPopState);
}

/** True when this popstate was an overlay close App must not route. */
export function wasOverlayPop(): boolean {
  try {
    const stamp = (window as unknown as Record<string, unknown>)
      .__sketchOverlayPop as { url?: string; at?: number } | undefined;
    return (
      !!stamp &&
      stamp.url === window.location.href &&
      typeof stamp.at === 'number' &&
      Date.now() - stamp.at < 1000
    );
  } catch {
    return false;
  }
}

/**
 * Register an overlay while `open`. `onClose` must be the same
 * close the ×/backdrop/Escape paths call.
 */
export function useOverlayHistory(
  open: boolean,
  onClose: () => void,
  enabled = true,
): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open || !enabled || typeof window === 'undefined') return;
    ensureListener();
    const entry: OverlayEntry = {
      id: nextId++,
      close: () => closeRef.current(),
      scrollY: window.scrollY,
      poppedByBack: false,
    };
    stack.push(entry);
    try {
      window.history.pushState(
        { ...(window.history.state ?? {}), __sketchOverlay: entry.id },
        '',
      );
    } catch { /* history unavailable: overlay still works, Back routes */ }
    return () => {
      const idx = stack.indexOf(entry);
      if (idx >= 0) stack.splice(idx, 1);
      if (entry.poppedByBack) return;
      // Programmatic close: consume our history entry so the next
      // Back press is not a dead same-URL pop. Only when our entry
      // is still current — if a route/overlay entry sits above it,
      // leaving the stale entry is safer than navigating.
      if (stateOverlayId() === entry.id) {
        suppressPops += 1;
        try {
          window.history.back();
        } catch {
          suppressPops -= 1;
        }
      }
    };
  }, [open, enabled]);
}
