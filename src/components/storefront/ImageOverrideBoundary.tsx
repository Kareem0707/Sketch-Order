import React, { useLayoutEffect, useRef } from 'react';
import { imageOverrideKey } from '../../../config/image-overrides';

// Replaces every visible image whose original src matches an
// override key (query-insensitive): <img> src/srcset and inline
// background-image. Originals remembered so clearing restores.
export const ImageOverrideBoundary: React.FC<{
  overrides?: Record<string, string> | null;
  heroImage?: string;
  heroDefault?: string;
  children: React.ReactNode;
}> = ({ overrides, heroImage, heroDefault, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const tracked = useRef(new WeakMap<Element, { src?: string; srcset?: string | null; bg?: string }>());
  useLayoutEffect(() => {
    const root = rootRef.current; if (!root) return;
    const map: Record<string, string> = { ...(overrides ?? {}) };
    if (heroImage && heroDefault) map[imageOverrideKey(heroDefault)] = heroImage;
    const has = Object.keys(map).length > 0;
    let observer: MutationObserver | null = null;
    let timer: number | undefined;
    const apply = () => {
      observer?.disconnect();
      root.querySelectorAll('img').forEach((img) => {
        if (img.closest('[data-copy-locked]')) return;
        let t = tracked.current.get(img);
        const cur = img.getAttribute('src') ?? '';
        if (!t) { t = { src: cur, srcset: img.getAttribute('srcset') }; tracked.current.set(img, t); }
        else if (cur !== t.src && !Object.values(map).includes(cur)) { t.src = cur; t.srcset = img.getAttribute('srcset'); }
        const rep = has && t.src ? map[imageOverrideKey(t.src)] : undefined;
        if (rep) { if (cur !== rep) img.setAttribute('src', rep); if (img.hasAttribute('srcset')) img.removeAttribute('srcset'); img.dataset.imageOriginal = t.src ?? ''; }
        else if (t.src && cur !== t.src) { img.setAttribute('src', t.src); if (t.srcset) img.setAttribute('srcset', t.srcset); delete img.dataset.imageOriginal; }
      });
      root.querySelectorAll<HTMLElement>('[style*="background"]').forEach((el) => {
        if (el.closest('[data-copy-locked]')) return;
        let t = tracked.current.get(el);
        const bg = el.style.backgroundImage;
        if (!t) { t = { bg }; tracked.current.set(el, t); }
        const m = t.bg?.match(/url\(["']?([^"')]+)["']?\)/);
        if (!m) return;
        const rep = has ? map[imageOverrideKey(m[1])] : undefined;
        const next = rep ? `url("${rep}")` : t.bg!;
        if (bg !== next) el.style.backgroundImage = next;
        if (rep) el.dataset.imageOriginal = m[1]; else delete el.dataset.imageOriginal;
      });
      observer?.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style'] });
    };
    observer = new MutationObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(apply, 60); });
    apply();
    return () => { observer?.disconnect(); window.clearTimeout(timer); };
  }, [overrides, heroImage, heroDefault]);
  return <div ref={rootRef} style={{ display: 'contents' }}>{children}</div>;
};
