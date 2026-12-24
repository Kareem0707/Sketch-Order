// SmartStoreImage (HD media, Layer 1 core — 2026-12-12).
//
// Drop-in <img> for storefront surfaces: pass the raw image URL and the slot
// it renders in, and get CDN-optimized src/srcSet/sizes/loading for that
// slot (see src/utils/smart-image.ts). All other <img> props pass through.
//
//   <SmartStoreImage src={product.image} slot="product-card" alt={product.name}
//                    className="..." />
//
// Loading override: hero slots are eager + fetchPriority="high" and every
// other slot is lazy by default. Override per call site when the layout
// knows better — e.g. the first product row above the fold:
//
//   <SmartStoreImage ... slot="product-card" loading="eager" fetchPriority="high" />
//
// Fallback: if the optimized URL fails to load (most importantly a Supabase
// render/transform URL on a project without transforms enabled), the image
// swaps once to the original unrewritten src with no srcSet, so the browser
// cannot keep picking the broken candidate. The guard is keyed to the src
// prop, so a new src gets a fresh optimized attempt. A caller-supplied
// onError still fires. If the original also fails while a niche Brand
// Preview is active (card/preview surfaces), the image walks the
// verified niche bank via nextVerifiedNicheImage (registry lite),
// excluding every URL already tried — never the merchant logo/upload.
//
// BLOCK1 opacity ban: images paint progressively at opacity 1 —
// never transparent-until-loaded (slow/offline CDN = invisible
// hero/products, dead LCP). No loaded state is tracked; the slot
// background is the placeholder. Caller utilities/inline styles
// (scrub crossfade, Kutla drape stack) still win by layer order.
import { createContext, memo, useContext, useState, type CSSProperties, type ImgHTMLAttributes, type Ref, type SyntheticEvent } from 'react';
import { getOptimizedImageAttrs, type ImageFocal, type ImageSlot } from '../../utils/smart-image';
import { safeImageUrl } from '../../utils/safe-url';
import { nextNicheImageFallbackLite } from '../../lib/brandPreviewLite';

/**
 * Cover scope (Worker E): inside a gallery cover stage every image —
 * including paradigm/Special heroes that ask for hero-desktop +
 * eager/high — is forced onto the cover slot for that stage
 * ('cover-mini' dual-phone, 'cover-desktop' 16:10 scaled canvas)
 * and lazy loading. A 400px stage must never download a 2048w hero
 * or compete with the page LCP; lazy images in the viewport still
 * load immediately. Thumbnail/logo slots are already smaller and
 * keep their slot. Outside covers (preview/live/Studio) the
 * context is null and call-site slots apply byte-identically.
 */
export const CoverImageSlotContext = createContext<
  'cover-mini' | 'cover-desktop' | null
>(null);

export interface SmartStoreImageProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet'> {
  /** Raw image URL (any CDN, relative path, data:/blob: — all handled). */
  src: string;
  /** Render slot that drives sizing/loading. Defaults to 'product-card'. */
  slot?: ImageSlot;
  /** Focal point (0..1): CDN focal crop + object-position. */
  focal?: ImageFocal;
  /** Above-the-fold shortcut: eager + fetchPriority high + sync decode. */
  priority?: boolean;
  alt: string;
  // loading / fetchPriority / decoding / sizes are inherited from
  // ImgHTMLAttributes and act as per-call-site overrides of the slot
  // defaults when provided.
  ref?: Ref<HTMLImageElement>;
}

export const SmartStoreImage = memo(function SmartStoreImage({
  src,
  slot = 'product-card',
  focal,
  priority,
  alt,
  loading,
  fetchPriority,
  decoding,
  sizes,
  style,
  onLoad,
  onError,
  ref,
  ...rest
}: SmartStoreImageProps) {
  // The src value whose optimized URL already failed once. Comparing against
  // the current src prop (instead of a boolean + effect) means a src change
  // automatically re-arms the optimized attempt with no stale state.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // FIX3 WebP coverage: a Pexels/Unsplash optimized URL that fails
  // (transient CDN/network) retries ONCE as a plain fm=webp URL
  // before any raw-format fallback, so loaded images stay WebP.
  const [webpRetrySrc, setWebpRetrySrc] = useState<string | null>(null);
  // Niche-bank replacements tried for the current src prop (reset by
  // keying on src, same pattern as failedSrc).
  const [nicheFallback, setNicheFallback] = useState<{
    forSrc: string;
    current: string;
    tried: string[];
  } | null>(null);
  const activeNicheFallback =
    nicheFallback && nicheFallback.forSrc === src ? nicheFallback : null;

  const coverSlot = useContext(CoverImageSlotContext);
  const effectiveSlot =
    coverSlot && slot !== 'thumbnail' && slot !== 'logo' ? coverSlot : slot;
  const attrs = getOptimizedImageAttrs(src, effectiveSlot, focal);
  // ATOM07: the error fallback is the SANITIZED original, never the
  // raw prop — an http:/data:text/html/javascript: src that
  // getOptimizedImageAttrs blanked must not reappear on error.
  const safeSrc = safeImageUrl(src);
  const usingFallback = failedSrc === src && attrs.src !== safeSrc;
  const webpRetryUrl = (() => {
    if (webpRetrySrc !== src) return null;
    try {
      const u = new URL(safeSrc);
      if (
        u.hostname !== 'images.pexels.com' &&
        u.hostname !== 'images.unsplash.com'
      ) {
        return null;
      }
      for (const key of ['w', 'h', 'dpr', 'q', 'fit', 'auto', 'fm', 'cs', 'crop', 'fp-x', 'fp-y']) {
        u.searchParams.delete(key);
      }
      u.searchParams.set('fm', 'webp');
      u.searchParams.set('w', '800');
      if (u.hostname === 'images.pexels.com') {
        u.searchParams.set('auto', 'compress');
        u.searchParams.set('cs', 'tinysrgb');
      } else {
        u.searchParams.set('fit', 'crop');
        u.searchParams.set('q', '85');
      }
      return u.toString();
    } catch {
      return null;
    }
  })();
  const usingWebpRetry = Boolean(webpRetryUrl) && !usingFallback;

  const effectiveSrc = activeNicheFallback
    ? activeNicheFallback.current
    : usingFallback
      ? safeSrc
      : usingWebpRetry
        ? (webpRetryUrl as string)
        : attrs.src;

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    if (
      !activeNicheFallback &&
      !usingFallback &&
      !usingWebpRetry &&
      attrs.src !== safeSrc &&
      /images\.(pexels|unsplash)\.com/.test(safeSrc)
    ) {
      setWebpRetrySrc(src);
    } else if (
      !activeNicheFallback &&
      !usingFallback &&
      attrs.src !== safeSrc &&
      // FIX3: Pexels/Unsplash fm=webp is HEAD-verified; a failure
      // there is network/CDN-transient, not a format rejection —
      // never degrade to the raw JPEG. Fall through to the niche
      // walk (verified WebP-delivered URLs) instead.
      !/images\.(pexels|unsplash)\.com/.test(safeSrc)
    ) {
      setFailedSrc(src);
    } else {
      // Original (or a niche replacement) failed too: walk to the
      // next verified niche image, excluding everything tried.
      const failedUrl = activeNicheFallback?.current ?? src;
      const tried = [...(activeNicheFallback?.tried ?? []), failedUrl];
      const next =
        tried.length <= 5
          ? nextNicheImageFallbackLite(failedUrl, tried)
          : null;
      if (next && !tried.includes(next)) {
        setNicheFallback({ forSrc: src, current: next, tried });
      }
      // No fallback left: alt/broken state paints at opacity 1.
    }
    onError?.(event);
  };

  return (
    <img
      {...rest}
      data-smart-store-image=""
      ref={ref}
      src={effectiveSrc}
      srcSet={
        activeNicheFallback || usingFallback || usingWebpRetry
          ? undefined
          : attrs.srcSet
      }
      sizes={sizes ?? attrs.sizes}
      alt={alt}
      decoding={decoding ?? (priority && !coverSlot ? 'sync' : attrs.decoding)}
      loading={coverSlot ? 'lazy' : (loading ?? (priority ? 'eager' : attrs.loading))}
      // React 19 (this repo: react ^19.3.1) supports the camelCase
      // fetchPriority prop natively — no lowercase attribute hack needed.
      fetchPriority={coverSlot ? 'auto' : (fetchPriority ?? (priority ? 'high' : attrs.fetchPriority))}
      style={
        focal
          ? ({
              objectPosition: `${Math.round(focal.x * 100)}% ${Math.round(focal.y * 100)}%`,
              ...style,
            } satisfies CSSProperties)
          : style
      }
      onLoad={onLoad}
      onError={handleError}
    />
  );
});

export default SmartStoreImage;
