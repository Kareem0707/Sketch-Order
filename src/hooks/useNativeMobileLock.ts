import { useEffect } from 'react';

/**
 * Native mobile lock (Module 4 — Kareem's explicit spec).
 *
 * iOS Safari ignores `user-scalable=no` / `maximum-scale=1` for pinch
 * zoom (it re-enabled zoom for accessibility), so the viewport meta in
 * index.html alone cannot stop a two-finger pinch from zooming — and
 * once zoomed, the page pans sideways and feels unstable on the phone,
 * which is the exact complaint this module fixes. Safari's proprietary
 * `gesturestart` / `gesturechange` / `gestureend` events are the only
 * hook into that pinch; preventing their default stops the zoom.
 * They must be registered with `{ passive: false }` or Safari treats
 * the listener as passive and ignores preventDefault().
 *
 * The accessibility tradeoff (pinch zoom disabled) is intentional and
 * per Kareem's spec — do not "fix" it back without his word.
 *
 * Gated to touch devices so desktop Safari keeps trackpad pinch-zoom:
 * `gesturestart` also fires for trackpad pinches there, and the lock is
 * a mobile behaviour. Double-tap zoom is handled in CSS
 * (`touch-action: manipulation` on buttons/links, `pan-y` on html).
 */
export function useNativeMobileLock(): void {
  useEffect(() => {
    const isTouchDevice =
      window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window;
    if (!isTouchDevice) return;

    const preventGestureZoom = (event: Event) => {
      event.preventDefault();
    };

    const gestureEvents = ['gesturestart', 'gesturechange', 'gestureend'];
    for (const type of gestureEvents) {
      document.addEventListener(type, preventGestureZoom, {
        passive: false,
      });
    }
    return () => {
      for (const type of gestureEvents) {
        document.removeEventListener(type, preventGestureZoom);
      }
    };
  }, []);
}
