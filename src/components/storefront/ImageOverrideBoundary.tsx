import React, { useLayoutEffect, useRef } from 'react';
import { imageOverrideKey } from '../../../config/image-overrides';
import { nextNicheImageFallbackLite } from '../../lib/brandPreviewLite';
import { getOptimizedImageAttrs } from '../../utils/smart-image';

// Replaces every visible image whose original src matches an
// override key (query-insensitive): <img> src/srcset, <picture>
// <source>, SVG <image>, video poster, and CSS background-image
// on ANY element (inline style AND class-driven heroes — the old
// div/section/… selector mismatch meant the Studio probe could
// open a bg slot on e.g. a <button>/<li>/<main> that replacement
// then never applied to; the >=72x48 gate likewise skipped
// small chips and hidden/collapsed surfaces, which then showed
// the original when revealed). Carousel/marquee clones share
// the key, so every clone swaps together. Originals remembered
// so clearing restores; dataset.imageOriginal tags EVERY slot
// (img/source/svg/video/bg) with its original URL so the Studio
// long-press probe can re-edit the original key even while a
// data-URL replacement is showing. A tracked slot React rewrote
// to a new original (carousel/product/language change) is
// re-captured instead of restoring/replacing the stale original.
interface TrackedImage {
  src?: string;
  srcset?: string | null;
  appliedSrc?: string;
  appliedSrcset?: string | null;
  /** Verified niche-bank replacement after an img error, and the
   *  override value it replaced (a niche switch invalidates it). */
  nicheFallback?: string;
  nicheFallbackFor?: string;
  nicheTried?: string[];
  href?: string | null;
  xlinkHref?: string | null;
  appliedHref?: string;
  poster?: string | null;
  appliedPoster?: string;
  bg?: string;
  bgInline?: string;
  appliedBg?: string;
  appliedBgInline?: string;
  /** class+inline-style signature last probed for a bg (skip
   *  getComputedStyle for unchanged elements on every mutation). */
  checkedSignature?: string;
  checkedClass?: string;
}

const BG_URL = /url\(["']?([^"')]+)["']?\)/;

/** STEP3 (2026-12-24): a replaced (uploaded / brand-adapted) slot
 *  in a Special template must render CLEAN — opacity 1, normal
 *  blend, no fade mask, opaque backing — and decorative layers
 *  sitting over that slot (ghost numerals, Nº plaques, gradient
 *  washes, shutter/sweep pseudos, crosshairs) must not ghost over
 *  the merchant's own photo. The boundary is the only layer that
 *  knows a slot was replaced, so it tags the slot
 *  data-image-overridden and ships the scoped CSS below; Special
 *  templates opt their decorative overlays in with
 *  data-decorative-over-image (direct sibling of the slot),
 *  data-decorative-pseudo (overlay is the slot container's
 *  ::before/::after) or data-decorative-in-scope (ghost type in a
 *  data-image-decor-scope hero). Functional overlays (badges,
 *  price chips, hotspots, headlines) are never marked and stay.
 *  Stacked crossfade slots (Kutla drape) opt out of the opacity
 *  rule only, via data-image-stack — forcing opacity 1 there
 *  would pin every layer of the stack visible at once. */
const OVERRIDDEN_IMAGE_CSS = `
:is([data-special-template],[data-special-tier="special"]) [data-image-overridden]{mix-blend-mode:normal!important;-webkit-mask-image:none!important;mask-image:none!important;background-color:var(--special-surface-tint,#fff)!important}
:is([data-special-template],[data-special-tier="special"]) [data-image-overridden]:not([data-image-stack]){opacity:1!important}
:has(>[data-image-overridden])>[data-decorative-over-image]{display:none!important}
[data-decorative-pseudo]:has(>[data-image-overridden])::before,[data-decorative-pseudo]:has(>[data-image-overridden])::after{content:none!important}
[data-image-decor-scope]:has([data-image-overridden]) [data-decorative-in-scope]{display:none!important}
`;

function markOverridden(el: Element, on: boolean) {
  const dataset = (el as HTMLElement | SVGElement).dataset;
  if (!dataset) return;
  if (on) {
    if (dataset.imageOverridden !== 'true') dataset.imageOverridden = 'true';
  } else if (dataset.imageOverridden) {
    delete dataset.imageOverridden;
  }
}

function tagOriginal(el: Element, original: string | null | undefined) {
  const dataset = (el as HTMLElement | SVGElement).dataset;
  if (!dataset) return;
  if (original && !original.startsWith('data:')) {
    if (dataset.imageOriginal !== original) {
      dataset.imageOriginal = original;
    }
  } else if (dataset.imageOriginal) {
    delete dataset.imageOriginal;
  }
}

function firstSrcsetUrl(srcset: string | null | undefined): string {
  return (srcset ?? '').split(',')[0]?.trim().split(/\s+/)[0] ?? '';
}

/** WebP-optimized replacement attrs (Worker E/H): an override /
 *  niche-adapted photo must ride the same explicit-WebP delivery
 *  as SmartStoreImage, not the raw CDN jpeg with srcset stripped.
 *  Slot inferred from the element's own sizes (100vw = hero). */
function optimizedReplacement(
  url: string,
  sizes?: string | null,
): { src: string; srcset: string | null } {
  const slot = sizes && sizes.includes('100vw') ? 'hero-desktop' : 'product-card';
  const attrs = getOptimizedImageAttrs(url, slot);
  return { src: attrs.src, srcset: attrs.srcSet ?? null };
}

export const ImageOverrideBoundary: React.FC<{
  overrides?: Record<string, string> | null;
  heroImage?: string;
  heroDefault?: string;
  children: React.ReactNode;
}> = ({ overrides, heroImage, heroDefault, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const tracked = useRef(new WeakMap<Element, TrackedImage>());
  const bgSeen = useRef(new Set<HTMLElement>());
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // Keys may arrive as full URLs (brand-preview adaptation) or
    // pre-normalized slot keys (Studio config): normalize all so
    // replacementFor's query-insensitive lookup always hits.
    const map: Record<string, string> = {};
    for (const [k, v] of Object.entries(overrides ?? {})) {
      map[imageOverrideKey(k)] = v;
    }
    if (heroImage && heroDefault) {
      map[imageOverrideKey(heroDefault)] = heroImage;
    }
    const has = Object.keys(map).length > 0;
    const replacementValues = new Set<string>();
    for (const v of Object.values(map)) {
      replacementValues.add(v);
      for (const slot of ['product-card', 'hero-desktop'] as const) {
        const attrs = getOptimizedImageAttrs(v, slot);
        replacementValues.add(attrs.src);
        if (attrs.srcSet) replacementValues.add(attrs.srcSet);
      }
    }
    let observer: MutationObserver | null = null;
    let timer: number | undefined;
    const replacementFor = (original: string | undefined | null) =>
      has && original ? map[imageOverrideKey(original)] : undefined;
    const track = (el: Element): TrackedImage => {
      let t = tracked.current.get(el);
      if (!t) {
        t = {};
        tracked.current.set(el, t);
      }
      return t;
    };
    // React rewrote the slot when current is neither our applied
    // replacement nor the remembered original (and not some other
    // override's replacement value): current IS the new original.
    const isFreshOriginal = (
      current: string | null,
      original: string | null | undefined,
      applied: string | null | undefined,
    ): boolean =>
      current !== null &&
      current !== original &&
      current !== applied &&
      !replacementValues.has(current);

    const apply = () => {
      observer?.disconnect();
      root.querySelectorAll('img').forEach((img) => {
        if (img.closest('[data-copy-locked]')) return;
        const t = track(img);
        const cur = img.getAttribute('src') ?? '';
        const curSrcset = img.getAttribute('srcset');
        if (t.src === undefined) {
          t.src = cur || firstSrcsetUrl(curSrcset);
          t.srcset = curSrcset;
        } else if (
          isFreshOriginal(cur, t.src, t.appliedSrc) &&
          // A component onError fallback (e.g. Inferno local hero)
          // must not adopt as the new original while an override
          // for the tracked original exists — reapply below.
          !replacementFor(t.src)
        ) {
          t.src = cur;
          t.srcset = curSrcset;
          t.appliedSrc = undefined;
          t.appliedSrcset = undefined;
        } else if (
          curSrcset !== null &&
          curSrcset !== t.srcset &&
          curSrcset !== t.appliedSrcset &&
          !replacementValues.has(curSrcset)
        ) {
          // srcset-only rewrite (responsive variant change).
          t.srcset = curSrcset;
          if (!t.src) t.src = firstSrcsetUrl(curSrcset);
        }
        const identity = t.src || firstSrcsetUrl(t.srcset);
        tagOriginal(img, identity);
        const rep = replacementFor(identity);
        if (t.nicheFallback && rep !== t.nicheFallbackFor) {
          t.nicheFallback = undefined;
          t.nicheFallbackFor = undefined;
          t.nicheTried = undefined;
        }
        if (t.nicheFallback && (cur === t.nicheFallback || cur === optimizedReplacement(t.nicheFallback, img.getAttribute('sizes')).src)) {
          // Error-fallback replacement is showing; never reset it
          // back to the failed override value.
          t.appliedSrc = rep;
          t.appliedSrcset = null;
          markOverridden(img, Boolean(rep));
          return;
        }
        markOverridden(img, Boolean(rep));
        if (rep) {
          const opt = optimizedReplacement(rep, img.getAttribute('sizes'));
          if (cur !== opt.src) img.setAttribute('src', opt.src);
          if (opt.srcset) img.setAttribute('srcset', opt.srcset);
          else if (img.hasAttribute('srcset')) img.removeAttribute('srcset');
          t.appliedSrc = opt.src;
          t.appliedSrcset = opt.srcset;
        } else if (t.appliedSrc !== undefined) {
          if (t.src && cur !== t.src) img.setAttribute('src', t.src);
          if (t.srcset) img.setAttribute('srcset', t.srcset);
          else if (img.hasAttribute('srcset')) {
            img.removeAttribute('srcset');
          }
          t.appliedSrc = undefined;
          t.appliedSrcset = undefined;
        }
      });
      root
        .querySelectorAll('picture source, source[srcset]')
        .forEach((source) => {
          if (source.closest('[data-copy-locked]')) return;
          const t = track(source);
          const cur = source.getAttribute('srcset');
          if (t.srcset === undefined) {
            t.srcset = cur;
          } else if (
            cur !== null &&
            cur !== t.srcset &&
            cur !== t.appliedSrcset &&
            !replacementValues.has(cur)
          ) {
            t.srcset = cur;
            t.appliedSrcset = undefined;
          }
          const identity = firstSrcsetUrl(t.srcset);
          tagOriginal(source, identity);
          // The press target is the <img>, never the <source>:
          // tag it too so re-edit resolves the source's key.
          const pictureImg = source
            .closest('picture')
            ?.querySelector('img');
          if (pictureImg && identity) tagOriginal(pictureImg, identity);
          const rep = replacementFor(identity);
          if (pictureImg) markOverridden(pictureImg, Boolean(rep));
          if (rep) {
            const opt = optimizedReplacement(rep, source.getAttribute('sizes'));
            const value = opt.srcset ?? opt.src;
            if (cur !== value) source.setAttribute('srcset', value);
            t.appliedSrcset = value;
          } else if (t.appliedSrcset !== undefined) {
            if (t.srcset && cur !== t.srcset) {
              source.setAttribute('srcset', t.srcset);
            }
            t.appliedSrcset = undefined;
          }
        });
      root.querySelectorAll('image').forEach((node) => {
        if (node.closest('[data-copy-locked]')) return;
        const t = track(node);
        const cur = node.getAttribute('href');
        const curXlink = node.getAttribute('xlink:href');
        if (t.href === undefined && t.xlinkHref === undefined) {
          t.href = cur;
          t.xlinkHref = curXlink;
        } else if (isFreshOriginal(cur, t.href, t.appliedHref)) {
          t.href = cur;
          t.xlinkHref = curXlink;
          t.appliedHref = undefined;
        } else if (
          curXlink !== null &&
          curXlink !== t.xlinkHref &&
          curXlink !== t.appliedHref &&
          !replacementValues.has(curXlink)
        ) {
          t.xlinkHref = curXlink;
          t.appliedHref = undefined;
        }
        const identity = t.href || t.xlinkHref;
        tagOriginal(node, identity);
        const rep = replacementFor(identity);
        markOverridden(node, Boolean(rep));
        if (rep) {
          // ATOM07: same allowlist as <img> (optimizedReplacement
          // blanks javascript:/data:text/html/http: overrides).
          const safeRep = optimizedReplacement(rep).src;
          if (cur !== safeRep) node.setAttribute('href', safeRep);
          t.appliedHref = safeRep;
        } else if (t.appliedHref !== undefined) {
          if (t.href) node.setAttribute('href', t.href);
          else node.removeAttribute('href');
          if (t.xlinkHref) node.setAttribute('xlink:href', t.xlinkHref);
          t.appliedHref = undefined;
        }
      });
      root.querySelectorAll('video[poster]').forEach((video) => {
        if (video.closest('[data-copy-locked]')) return;
        const t = track(video);
        const cur = video.getAttribute('poster');
        if (t.poster === undefined) {
          t.poster = cur;
        } else if (isFreshOriginal(cur, t.poster, t.appliedPoster)) {
          t.poster = cur;
          t.appliedPoster = undefined;
        }
        tagOriginal(video, t.poster);
        const rep = replacementFor(t.poster);
        markOverridden(video, Boolean(rep));
        if (rep) {
          const safeRep = optimizedReplacement(rep).src;
          if (cur !== safeRep) video.setAttribute('poster', safeRep);
          t.appliedPoster = safeRep;
        } else if (t.appliedPoster !== undefined) {
          if (t.poster && cur !== t.poster) {
            video.setAttribute('poster', t.poster);
          }
          t.appliedPoster = undefined;
        }
      });
      // Background surfaces on ANY element, small or hidden
      // included (computed style resolves display:none too).
      // Capture only while overrides exist; tracked surfaces are
      // always visited so clearing the last override restores.
      const bgElements = new Set<HTMLElement>(bgSeen.current);
      if (has) {
        root.querySelectorAll<HTMLElement>('*').forEach((el) => {
          if (el instanceof HTMLElement) bgElements.add(el);
        });
      }
      bgElements.forEach((el) => {
        if (!root.contains(el)) {
          bgSeen.current.delete(el);
          return;
        }
        if (el.closest('[data-copy-locked]')) return;
        const t = track(el);
        const className = el.getAttribute('class') ?? '';
        const signature = `${className}\n${el.style.cssText}`;
        const finish = () => {
          t.checkedClass = el.getAttribute('class') ?? '';
          t.checkedSignature =
            `${t.checkedClass}\n${el.style.cssText}`;
        };
        if (t.bg === undefined) {
          if (!has) return;
          if (t.checkedSignature === signature) return;
          const bg = getComputedStyle(el).backgroundImage || '';
          finish();
          if (!bg.includes('url(')) return;
          t.bg = bg;
          t.bgInline = el.style.backgroundImage || '';
          bgSeen.current.add(el);
        } else {
          // A class change can swap/remove the class-driven bg
          // UNDER our applied inline replacement, where computed
          // style only ever shows the replacement. Probe the
          // underlying stack synchronously (no paint between).
          if (
            t.appliedBgInline !== undefined &&
            t.checkedClass !== undefined &&
            className !== t.checkedClass
          ) {
            const savedInline = el.style.backgroundImage;
            el.style.backgroundImage = t.bgInline ?? '';
            const underlying =
              getComputedStyle(el).backgroundImage || '';
            el.style.backgroundImage = savedInline;
            if (underlying !== t.bg) {
              if (!underlying.includes('url(')) {
                el.style.backgroundImage = t.bgInline ?? '';
                t.bg = undefined;
                t.bgInline = undefined;
                t.appliedBg = undefined;
                t.appliedBgInline = undefined;
                bgSeen.current.delete(el);
                markOverridden(el, false);
                tagOriginal(el, null);
                finish();
                return;
              }
              t.bg = underlying;
              // Keep appliedBgInline set so the no-replacement
              // branch below restores the original inline layer.
              t.appliedBg = undefined;
            }
          }
          const currentBg = getComputedStyle(el).backgroundImage || '';
          const currentInline = el.style.backgroundImage || '';
          const ours =
            currentBg === t.appliedBg ||
            currentInline === t.appliedBgInline;
          if (
            !ours &&
            currentBg !== t.bg &&
            t.checkedSignature !== signature
          ) {
            // Class/inline rewrite changed the background: the
            // current stack is the new original (or none).
            t.appliedBg = undefined;
            t.appliedBgInline = undefined;
            if (currentBg.includes('url(')) {
              t.bg = currentBg;
              t.bgInline = currentInline;
            } else {
              t.bg = undefined;
              t.bgInline = undefined;
              bgSeen.current.delete(el);
              markOverridden(el, false);
                tagOriginal(el, null);
              finish();
              return;
            }
          }
        }
        const m = t.bg?.match(BG_URL);
        if (!m || m[1].startsWith('data:')) {
          finish();
          return;
        }
        tagOriginal(el, m[1]);
        const rep = replacementFor(m[1]);
        markOverridden(el, Boolean(rep));
        if (rep) {
          // Substitute ONLY the url layer — gradient overlays in
          // the same background stack must survive the swap.
          const safeRep = optimizedReplacement(rep).src.replace(/"/g, '%22');
          const nextInline = (t.bg ?? '').replace(m[0], `url("${safeRep}")`);
          if (el.style.backgroundImage !== nextInline) {
            el.style.backgroundImage = nextInline;
          }
          t.appliedBgInline = el.style.backgroundImage;
          t.appliedBg = getComputedStyle(el).backgroundImage || '';
        } else if (t.appliedBgInline !== undefined) {
          el.style.backgroundImage = t.bgInline ?? '';
          t.appliedBg = undefined;
          t.appliedBgInline = undefined;
        }
        finish();
      });
      observer?.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'src',
          'srcset',
          'style',
          'poster',
          'href',
          'xlink:href',
          'class',
        ],
      });
    };
    observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(apply, 60);
    });
    // Niche image onError fallback for raw paradigm/Special <img>
    // surfaces (SmartStoreImage handles its own): swap a failed
    // adapted image for the next verified niche-bank image,
    // excluding everything visible/tried, capped per element.
    // Merchant logo/uploads return null from the lite helper.
    const onImgError = (event: Event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      if (img.closest('[data-copy-locked]')) return;
      if (img.hasAttribute('data-smart-store-image')) return;
      const failed = img.getAttribute('src') || img.currentSrc || '';
      if (!failed) return;
      const t = track(img);
      const tried = [...(t.nicheTried ?? []), failed];
      if (tried.length > 5) return;
      const visible = [...root.querySelectorAll('img')]
        .map((el) => el.getAttribute('src') ?? '')
        .filter(Boolean);
      const next = nextNicheImageFallbackLite(failed, [...visible, ...tried]);
      if (!next || tried.includes(next)) return;
      t.nicheTried = tried;
      t.nicheFallback = next;
      t.nicheFallbackFor = replacementFor(t.src) ?? failed;
      const opt = optimizedReplacement(next, img.getAttribute('sizes'));
      if (opt.srcset) img.setAttribute('srcset', opt.srcset);
      else img.removeAttribute('srcset');
      img.setAttribute('src', opt.src);
    };
    root.addEventListener('error', onImgError, true);
    apply();
    return () => {
      observer?.disconnect();
      window.clearTimeout(timer);
      root.removeEventListener('error', onImgError, true);
    };
  }, [overrides, heroImage, heroDefault]);
  return (
    <div ref={rootRef} style={{ display: 'contents' }}>
      <style>{OVERRIDDEN_IMAGE_CSS}</style>
      {children}
    </div>
  );
};
