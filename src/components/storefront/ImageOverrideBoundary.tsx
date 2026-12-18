import React, { useLayoutEffect, useRef } from 'react';
import { imageOverrideKey } from '../../../config/image-overrides';

// Replaces every visible image whose original src matches an
// override key (query-insensitive): <img> src/srcset, <picture>
// <source>, SVG <image>, video poster, and CSS background-image
// (inline style AND class-driven heroes — the inline-only probe
// is why hero replacement silently failed). Carousel/marquee
// clones share the key, so every clone swaps together. Originals
// remembered so clearing restores; dataset.imageOriginal tags the
// slot for the Studio long-press probe.
export const ImageOverrideBoundary: React.FC<{
  overrides?: Record<string, string> | null;
  heroImage?: string;
  heroDefault?: string;
  children: React.ReactNode;
}> = ({ overrides, heroImage, heroDefault, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const tracked = useRef(new WeakMap<Element, { src?: string; srcset?: string | null; bg?: string; bgInline?: string; poster?: string | null; href?: string | null }>());
  useLayoutEffect(() => {
    const root = rootRef.current; if (!root) return;
    const map: Record<string, string> = { ...(overrides ?? {}) };
    if (heroImage && heroDefault) map[imageOverrideKey(heroDefault)] = heroImage;
    const has = Object.keys(map).length > 0;
    let observer: MutationObserver | null = null;
    let timer: number | undefined;
    const replacementFor = (original: string | undefined | null) =>
      has && original ? map[imageOverrideKey(original)] : undefined;
    const apply = () => {
      observer?.disconnect();
      root.querySelectorAll('img').forEach((img) => {
        if (img.closest('[data-copy-locked]')) return;
        let t = tracked.current.get(img);
        const cur = img.getAttribute('src') ?? '';
        if (!t) {
          const srcsetFirst = (img.getAttribute('srcset') ?? '').split(',')[0]?.trim().split(/\s+/)[0];
          t = { src: cur || srcsetFirst || '', srcset: img.getAttribute('srcset') };
          tracked.current.set(img, t);
        } else if (cur && cur !== t.src && !Object.values(map).includes(cur)) { t.src = cur; t.srcset = img.getAttribute('srcset'); }
        const rep = replacementFor(t.src);
        if (rep) { if (cur !== rep) img.setAttribute('src', rep); if (img.hasAttribute('srcset')) img.removeAttribute('srcset'); img.dataset.imageOriginal = t.src ?? ''; }
        else if (t.src && cur !== t.src) { img.setAttribute('src', t.src); if (t.srcset) img.setAttribute('srcset', t.srcset); delete img.dataset.imageOriginal; }
      });
      root.querySelectorAll('picture source, source[srcset]').forEach((source) => {
        if (source.closest('[data-copy-locked]')) return;
        let t = tracked.current.get(source);
        if (!t) { t = { srcset: source.getAttribute('srcset') }; tracked.current.set(source, t); }
        const first = (t.srcset ?? '').split(',')[0]?.trim().split(/\s+/)[0];
        const rep = replacementFor(first);
        if (rep) { if (source.getAttribute('srcset') !== rep) source.setAttribute('srcset', rep); }
        else if (t.srcset && source.getAttribute('srcset') !== t.srcset) source.setAttribute('srcset', t.srcset);
      });
      root.querySelectorAll('image').forEach((node) => {
        if (node.closest('[data-copy-locked]')) return;
        let t = tracked.current.get(node);
        const cur = node.getAttribute('href') || node.getAttribute('xlink:href');
        if (!t) { t = { href: cur }; tracked.current.set(node, t); }
        const rep = replacementFor(t.href);
        if (rep) { if (cur !== rep) node.setAttribute('href', rep); }
        else if (t.href && cur !== t.href) node.setAttribute('href', t.href);
      });
      root.querySelectorAll('video[poster]').forEach((video) => {
        if (video.closest('[data-copy-locked]')) return;
        let t = tracked.current.get(video);
        if (!t) { t = { poster: video.getAttribute('poster') }; tracked.current.set(video, t); }
        const rep = replacementFor(t.poster);
        if (rep) { if (video.getAttribute('poster') !== rep) video.setAttribute('poster', rep); }
        else if (t.poster && video.getAttribute('poster') !== t.poster) video.setAttribute('poster', t.poster);
      });
      if (has) {
        // Background surfaces: inline style first, then computed
        // style for class-driven heroes. Only real visual surfaces
        // (>=72x48) are probed, and only while overrides exist.
        root.querySelectorAll<HTMLElement>('div,section,header,article,figure,a,span').forEach((el) => {
          if (el.closest('[data-copy-locked]')) return;
          let t = tracked.current.get(el);
          if (!t) {
            if (el.offsetWidth < 72 || el.offsetHeight < 48) return;
            const bg = getComputedStyle(el).backgroundImage || '';
            if (!bg.includes('url(')) return;
            t = { bg, bgInline: el.style.backgroundImage || '' };
            tracked.current.set(el, t);
          }
          const m = t.bg?.match(/url\(["']?([^"')]+)["']?\)/);
          if (!m || m[1].startsWith('data:')) return;
          const rep = replacementFor(m[1]);
          const current = getComputedStyle(el).backgroundImage || '';
          if (rep) {
            // Substitute ONLY the url layer — gradient overlays in
            // the same background stack must survive the swap.
            if (!current.includes(rep.slice(0, 64))) {
              el.style.backgroundImage = (t.bg ?? '').replace(m[0], `url("${rep}")`);
            }
            el.dataset.imageOriginal = m[1];
          } else if (el.dataset.imageOriginal === m[1]) {
            el.style.backgroundImage = t.bgInline ?? '';
            delete el.dataset.imageOriginal;
          }
        });
      }
      observer?.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'style', 'poster', 'href'] });
    };
    observer = new MutationObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(apply, 60); });
    apply();
    return () => { observer?.disconnect(); window.clearTimeout(timer); };
  }, [overrides, heroImage, heroDefault]);
  return <div ref={rootRef} style={{ display: 'contents' }}>{children}</div>;
};
