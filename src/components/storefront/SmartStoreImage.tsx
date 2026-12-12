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
// onError still fires.
import { useState, type ImgHTMLAttributes, type Ref, type SyntheticEvent } from 'react';
import { getOptimizedImageAttrs, type ImageSlot } from '../../utils/smart-image';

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

  const attrs = getOptimizedImageAttrs(src, slot);
  const usingFallback = failedSrc === src && attrs.src !== src;

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    if (!usingFallback && attrs.src !== src) {
      setFailedSrc(src);
    }
    onError?.(event);
  };

  return (
    <img
      {...rest}
      ref={ref}
      src={usingFallback ? src : attrs.src}
      srcSet={usingFallback ? undefined : attrs.srcSet}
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
