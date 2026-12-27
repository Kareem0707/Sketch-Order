// L4 (Stage 2): shared mobile support-orb / panel positioning for the
// light SupportLauncher shell and the full SupportChatWidget, so the
// geometry never jumps when the widget chunk takes over.
//
// With the FloatingBottomNav thumb dock on the route, the 48x48 orb
// sits above it: bottom = calc(env(safe-area-inset-bottom) + 84px)
// (dock = 62px bar + 12px margin + safe-area, centre FAB rises 10px
// above the bar, so 84px leaves a 10px gap over the bar itself and
// the orb's bounding box never intersects the dock). On routes
// without the dock the orb drops to the corner:
// bottom = calc(env(safe-area-inset-bottom) + 18px).
// Inline-end offset is 14px in both cases (end-[14px] at call sites).
import { useEffect, useState } from 'react';

/** Footer/CTA -> support chat: the light launcher mounts the widget
 *  on this event; the mounted widget re-opens its panel on it. */
export const OPEN_SUPPORT_EVENT = 'sketch:open-support';
export function openSupportChat(): void {
  window.dispatchEvent(new Event(OPEN_SUPPORT_EVENT));
}

export const SUPPORT_ORB_BOTTOM_WITH_NAV =
  'calc(env(safe-area-inset-bottom, 0px) + 84px)';
export const SUPPORT_ORB_BOTTOM_WITHOUT_NAV =
  'calc(env(safe-area-inset-bottom, 0px) + 18px)';
// Chat panel floats 10px above the 48px orb.
export const SUPPORT_PANEL_BOTTOM_WITH_NAV =
  'calc(env(safe-area-inset-bottom, 0px) + 142px)';
export const SUPPORT_PANEL_BOTTOM_WITHOUT_NAV =
  'calc(env(safe-area-inset-bottom, 0px) + 76px)';
export const SUPPORT_PANEL_MAX_HEIGHT_WITH_NAV =
  'calc(100dvh - env(safe-area-inset-bottom, 0px) - 154px)';
export const SUPPORT_PANEL_MAX_HEIGHT_WITHOUT_NAV =
  'calc(100dvh - env(safe-area-inset-bottom, 0px) - 88px)';

const hasBottomNav = (): boolean =>
  typeof document !== 'undefined' &&
  Boolean(document.querySelector('nav.dock .dock-mobile'));

/**
 * True while a FloatingBottomNav is mounted on the current route.
 * The dock and the launcher are both lazy, so re-check when a dock
 * subtree mounts/unmounts (route change) instead of assuming the
 * first-paint DOM is final.
 */
export function useHasBottomNav(): boolean {
  const [present, setPresent] = useState<boolean>(hasBottomNav);
  useEffect(() => {
    const check = () => setPresent(hasBottomNav());
    check();
    const touchesDock = (nodes: NodeList) =>
      [...nodes].some(
        (node) =>
          node instanceof Element &&
          (node.matches('nav.dock') ||
            Boolean(node.querySelector('nav.dock'))),
      );
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          (r) => touchesDock(r.addedNodes) || touchesDock(r.removedNodes),
        )
      ) {
        check();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return present;
}
