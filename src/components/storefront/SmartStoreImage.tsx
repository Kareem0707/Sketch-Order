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
import { useState, type ImgHTMLAttributes, type Ref, type SyntheticEvent } from 'react';
import { getOptimizedImageAttrs, type ImageSlot } from '../../utils/smart-image';
import { nextNicheImageFallbackLite } from '../../lib/brandPreviewRegistry';

export interface SmartStoreImageProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet'> {
  /** Raw image URL (any CDN, relative path, data:/blob: — all handled). */
  src: string;
  /** Render slot that drives sizing/loading. Defaults to 'product-card'. */
  slot?: ImageSlot;
  alt: string;
  // loading / fetchPriority / decoding / sizes are inherited from
  // ImgHTMLAttributes and act as per-call-site overrides of the slot
  // defaults when provided.
  ref?: Ref<HTMLImageElement>;
}

export function SmartStoreImage({
  src,
  slot = 'product-card',
  alt,
  loading,
  fetchPriority,
  decoding,
  sizes,
  onError,
  ref,
  ...rest
}: SmartStoreImageProps) {
  // The src value whose optimized URL already failed once. Comparing against
  // the current src prop (instead of a boolean + effect) means a src change
  // automatically re-arms the optimized attempt with no stale state.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // Niche-bank replacements tried for the current src prop (reset by
  // keying on src, same pattern as failedSrc).
  const [nicheFallback, setNicheFallback] = useState<{
    forSrc: string;
    current: string;
    tried: string[];
  } | null>(null);
  const activeNicheFallback =
    nicheFallback && nicheFallback.forSrc === src ? nicheFallback : null;

  const attrs = getOptimizedImageAttrs(src, slot);
  const usingFallback = failedSrc === src && attrs.src !== src;

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    if (!activeNicheFallback && !usingFallback && attrs.src !== src) {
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
    }
    onError?.(event);
  };

  return (
    <img
      {...rest}
      data-smart-store-image=""
      ref={ref}
      src={
        activeNicheFallback
          ? activeNicheFallback.current
          : usingFallback
            ? src
            : attrs.src
      }
      srcSet={
        activeNicheFallback || usingFallback ? undefined : attrs.srcSet
      }
      sizes={sizes ?? attrs.sizes}
      alt={alt}
      decoding={decoding ?? attrs.decoding}
      loading={loading ?? attrs.loading}
      // React 19 (this repo: react ^19.3.1) supports the camelCase
      // fetchPriority prop natively — no lowercase attribute hack needed.
      fetchPriority={fetchPriority ?? attrs.fetchPriority}
      onError={handleError}
    />
  );
}

export default SmartStoreImage;
