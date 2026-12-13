// Zero-delay mount (Worker D M1, 2026-12-13): hero + first 4 product
// images are eager / decoding sync / fetchPriority high from first
// paint. The interactive mini renderer (templateCardComposition, not
// this worker's file) hardcodes loading="lazy" on product thumbs, so
// the owned shells (preview modal, demo route, tenant store) promote
// the first row in a layout effect — before the browser commits to a
// lazy fetch for above-the-fold images.
import { useLayoutEffect } from 'react';

export function promoteFirstRowImages(root: ParentNode = document): number {
  const hero = root.querySelector<HTMLImageElement>(
    '[data-smart-hero] img, .store-hero img, [data-fx-hero] img',
  );
  const products = root.querySelectorAll<HTMLImageElement>(
    '[data-demo-products] img, .store-products img',
  );
  const targets = [hero, ...Array.from(products).slice(0, 4)].filter(
    (img): img is HTMLImageElement => !!img,
  );
  for (const img of targets) {
    img.loading = 'eager';
    img.decoding = 'sync';
    img.fetchPriority = 'high';
    img.dataset.zeroDelay = 'eager';
  }
  return targets.length;
}

export function useZeroDelayFirstRow(deps: unknown[] = []): void {
  useLayoutEffect(() => {
    promoteFirstRowImages();
    // Product grid may mount a tick after the shell (filter state);
    // one rAF retry covers it without an observer's lifetime cost.
    const raf = requestAnimationFrame(() => promoteFirstRowImages());
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
