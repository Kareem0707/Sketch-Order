// M1 (Stage 2, 2026-12-21): preview chrome gate.
//
// The plan-preview switcher / upsell strip / demo toolbar
// (PreviewTopBar + merchant-OS strip in DemoStorefront) is merchant
// sales chrome, not storefront chrome. It must never render on a
// public store or template-demo URL (/store/<slug>, #/store/<slug>,
// /demo/<slug>, #/demo/<slug>) — the shopper sees the store itself
// from y=0. It shows only inside the Studio (its own live-preview
// shell, a separate surface) or when the URL explicitly opts in with
// ?preview=1 — accepted in the search query (?preview=1#/store/x)
// AND in the hash query (#/store/x?preview=1), because shared demo
// links carry both shapes.

/** True when search or hash-query explicitly carries preview=1. */
export function hasExplicitPreviewParam(
  search: string,
  hash: string,
): boolean {
  const isOn = (params: URLSearchParams) => {
    const v = params.get('preview');
    return v === '1' || v === 'true';
  };
  try {
    if (isOn(new URLSearchParams(search ?? ''))) return true;
  } catch {}
  try {
    const qIndex = (hash ?? '').indexOf('?');
    if (qIndex >= 0 && isOn(new URLSearchParams(hash.slice(qIndex + 1)))) {
      return true;
    }
  } catch {}
  return false;
}

/** Preview chrome opt-in for the current URL (browser only). */
export function isPreviewChromeEnabled(): boolean {
  try {
    return hasExplicitPreviewParam(
      window.location.search || '',
      window.location.hash || '',
    );
  } catch {
    return false;
  }
}
