// Smart image CDN optimizer (HD media, Layer 1 core — 2026-12-12).
//
// One entry point: getOptimizedImageAttrs(url, slot) returns ready-to-spread
// <img> attributes (src / srcSet / sizes / loading / decoding / fetchPriority)
// sized for the slot the image will actually render in, so a hero banner is
// never a w=600 thumbnail stretched across a 1440px desktop and a product
// card never downloads a 2560px original on a phone.
//
// Supported CDNs (rewritten, EXPLICIT WebP — Worker E 2026-12-19):
// Unsplash (fm=webp), Pexels (fm=webp, HEAD-verified image/webp),
// Supabase Storage rendering (format=webp), Cloudinary (f_webp),
// Wikimedia thumbs (.webp suffix, HEAD-verified), plus local files
// with a shipped .webp twin (features/*, inferno hero, brand mascots).
// auto=format/auto=compress alone only NEGOTIATE WebP via Accept —
// fm=webp guarantees it regardless of the client's Accept header.
// Everything else — data:/blob: (uploads are already converted to
// WebP client-side by high-res-uploader), unknown hosts, unparseable
// strings — is returned untouched (no srcSet), with only the slot's
// sizes/loading/fetchPriority applied. SmartStoreImage's onError
// fallback to the original URL covers any transform a provider
// rejects, so forcing WebP can never leave a broken image.
//
// This module is pure (no React, no DOM) so it can be unit-tested in Node
// and reused outside components. SmartStoreImage.tsx is the React wrapper;
// it also owns the onError fallback to the original URL, which matters most
// for Supabase (see SUPABASE_TRANSFORMS_ENABLED below).

import { safeImageUrl } from './safe-url';

export type ImageSlot =
  | 'hero-desktop'
  | 'hero-mobile'
  | 'product-card'
  | 'gallery-zoom'
  | 'thumbnail'
  | 'cover-mini'
  | 'cover-desktop'
  | 'logo';

/** Focal point, 0..1 fractions of width/height. Drives CDN focal
 *  crop params (Unsplash/Pexels fp-x/fp-y) and, in SmartStoreImage,
 *  object-position so the subject survives object-fit cropping. */
export interface ImageFocal {
  x: number;
  y: number;
}

const clamp01 = (v: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;

export interface OptimizedImageAttrs {
  src: string;
  srcSet?: string;
  sizes: string;
  decoding: 'async' | 'sync';
  loading: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'auto' | 'low';
}

/**
 * Supabase Storage image transformations (/render/image/...) are a paid-plan
 * feature on some projects. We rewrite public object URLs to the render
 * endpoint while this is true; if the project ever turns out not to have
 * transforms enabled, flip this to false and every Supabase URL passes
 * through untouched. Independently of this flag, SmartStoreImage falls back
 * to the original unrewritten URL on the first load error, so a disabled
 * transform endpoint can never leave a broken image on screen.
 */
export const SUPABASE_TRANSFORMS_ENABLED = true;

interface SlotSpec {
  /** Target width (px) for the plain `src`. */
  width: number;
  quality: number;
  /** srcSet candidate widths (px, honest descriptors); omitted = no srcSet. */
  srcSetWidths?: readonly number[];
  sizes: string;
  loading: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'auto' | 'low';
}

const SLOT_SPECS: Record<ImageSlot, SlotSpec> = {
  // Full-bleed desktop hero: big, sharp, and the LCP element — load it first.
  'hero-desktop': {
    width: 2048,
    quality: 90,
    srcSetWidths: [1024, 1600, 2048, 2560],
    sizes: '(max-width: 768px) 100vw, 1440px',
    loading: 'eager',
    fetchPriority: 'high',
  },
  // Phone hero: 1080w covers a 390–430px CSS viewport at ~2.5–2.7x DPR
  // without paying for the desktop asset.
  'hero-mobile': {
    width: 1080,
    quality: 88,
    srcSetWidths: [640, 900, 1200],
    sizes: '100vw',
    loading: 'eager',
    fetchPriority: 'high',
  },
  // Product grid card: ~25vw desktop / ~50vw phone.
  'product-card': {
    width: 800,
    quality: 85,
    srcSetWidths: [400, 640, 960],
    sizes: '(max-width: 768px) 50vw, 25vw',
    loading: 'lazy',
  },
  // Full-screen gallery / quick-view zoom.
  'gallery-zoom': {
    width: 1600,
    quality: 92,
    srcSetWidths: [1024, 1600],
    sizes: '100vw',
    loading: 'lazy',
  },
  // Cart lines, swatches, admin lists.
  thumbnail: {
    width: 400,
    quality: 80,
    srcSetWidths: [200, 400],
    sizes: '200px',
    loading: 'lazy',
  },
  // Desktop 16:10 cover stage: card renders ~380-460px CSS wide, so
  // 480/800/1200 covers DPR 1-2.5 without a hero-sized download.
  'cover-desktop': {
    width: 800,
    quality: 85,
    srcSetWidths: [480, 800, 1200],
    sizes: '(max-width: 768px) 100vw, 400px',
    loading: 'lazy',
  },
  // Merchant/brand logo: small, contain-fit; never upscale-crop.
  logo: {
    width: 400,
    quality: 90,
    srcSetWidths: [200, 400],
    sizes: '200px',
    loading: 'lazy',
  },
  // Dual-phone cover mini screens (Module 2 blur fix, 2026-12-15):
  // the phones render natively at ~130-180px CSS, so a fixed w=600
  // candidate is >3x retina there and the browser never upscales a
  // 400w pick on a DPR-3 phone. Single candidate on purpose — sizes
  // cannot talk the browser down to a softer file. Desktop 16:10
  // stage / modal / live store never use this slot.
  'cover-mini': {
    width: 600,
    quality: 90,
    srcSetWidths: [600],
    sizes: '200px',
    loading: 'lazy',
  },
};

function baseAttrs(url: string, spec: SlotSpec): OptimizedImageAttrs {
  const attrs: OptimizedImageAttrs = {
    src: url,
    sizes: spec.sizes,
    decoding: 'async',
    loading: spec.loading,
  };
  if (spec.fetchPriority) attrs.fetchPriority = spec.fetchPriority;
  return attrs;
}

/** Build a srcSet string from per-width URL builders. */
function buildSrcSet(
  widths: readonly number[] | undefined,
  urlForWidth: (width: number) => string,
): string | undefined {
  if (!widths || widths.length === 0) return undefined;
  return widths.map((w) => `${urlForWidth(w)} ${w}w`).join(', ');
}

/**
 * Intentional-crop aspect (gap fix 2026-12-12): when the stored URL carries
 * BOTH w and h, that pair is a deliberate crop of the source — e.g.
 * Naseem's hero is stored as a 2048×1152 landscape crop
 * (w=2048&h=1152&crop=entropy) of a portrait Unsplash original. Stripping h
 * (the old behaviour) silently reverted delivery to the portrait original,
 * so SmartHeroBanner classified it portrait and fell into Mode B split
 * instead of Mode A full-bleed. The fix: keep the w:h ratio proportionally
 * for every generated candidate (h = round(W * origH/origW)), src and
 * srcSet alike, all slots. h-only or w-only URLs keep the old behaviour
 * (no ratio to preserve — width-only delivery, caller's object-fit crops).
 * Returns origH/origW, or null when there is no intentional crop.
 */
function intentionalCropRatio(parsed: URL): number | null {
  const w = Number(parsed.searchParams.get('w'));
  const h = Number(parsed.searchParams.get('h'));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return h / w;
}

// ---------------------------------------------------------------------------
// Unsplash (images.unsplash.com)
// ---------------------------------------------------------------------------

function unsplashAttrs(parsed: URL, spec: SlotSpec, focal?: ImageFocal): OptimizedImageAttrs {
  // Strip only the sizing/quality params we own. Everything else is kept —
  // ixlib, and focal-point params such as crop=entropy / fp-x / fp-y that a
  // merchant or template author deliberately set must survive the rewrite.
  const cropRatio = intentionalCropRatio(parsed);
  const build = (width: number): string => {
    const u = new URL(parsed.toString());
    for (const key of ['w', 'h', 'q', 'dpr', 'fit', 'auto', 'fm']) {
      u.searchParams.delete(key);
    }
    // Explicit WebP (fm=webp), not auto=format negotiation.
    u.searchParams.set('fm', 'webp');
    if (focal) {
      u.searchParams.set('crop', 'focalpoint');
      u.searchParams.set('fp-x', String(clamp01(focal.x)));
      u.searchParams.set('fp-y', String(clamp01(focal.y)));
    }
    u.searchParams.set('fit', 'crop');
    u.searchParams.set('q', String(spec.quality));
    u.searchParams.set('w', String(width));
    if (cropRatio !== null) {
      u.searchParams.set('h', String(Math.round(width * cropRatio)));
    }
    return u.toString();
  };
  const attrs = baseAttrs(build(spec.width), spec);
  attrs.srcSet = buildSrcSet(spec.srcSetWidths, build);
  return attrs;
}

// ---------------------------------------------------------------------------
// Pexels (images.pexels.com)
// ---------------------------------------------------------------------------

function pexelsAttrs(parsed: URL, slot: ImageSlot, spec: SlotSpec, focal?: ImageFocal): OptimizedImageAttrs {
  // Pexels multiplies w by dpr, so a srcSet descriptor must describe the
  // delivered pixels, not the w parameter: a "1024w" candidate is requested
  // as w=512&dpr=2. Hero-desktop and product-card follow the HD spec's
  // retina src (w=2048&dpr=2 / w=900&dpr=2); the srcSet is what modern
  // browsers actually pick from, and its descriptors stay honest.
  const retina = slot === 'hero-desktop' || slot === 'product-card';
  const srcWidthParam = slot === 'product-card' ? 900 : spec.width;
  // Same intentional-crop rule as Unsplash. No Pexels URL in the catalog
  // carries h today (grepped 2026-12-12: 0 hits), but a merchant/template
  // w+h crop must not lose its aspect either. h is expressed in the same
  // pre-dpr units as w (Pexels multiplies both by dpr), so the delivered
  // ratio matches the stored ratio at any dpr.
  const cropRatio = intentionalCropRatio(parsed);

  const build = (widthParam: number, dpr: number): string => {
    const u = new URL(parsed.toString());
    for (const key of ['w', 'h', 'dpr', 'auto', 'cs', 'fit', 'fm', 'crop', 'fp-x', 'fp-y']) {
      u.searchParams.delete(key);
    }
    u.searchParams.set('auto', 'compress');
    // Explicit WebP: HEAD-verified 2026-12-19 (fm=webp -> image/webp,
    // same bytes as Accept-negotiated). auto=compress alone depends
    // on the client's Accept header.
    u.searchParams.set('fm', 'webp');
    u.searchParams.set('cs', 'tinysrgb');
    if (focal) {
      u.searchParams.set('fit', 'crop');
      u.searchParams.set('crop', 'focalpoint');
      u.searchParams.set('fp-x', String(clamp01(focal.x)));
      u.searchParams.set('fp-y', String(clamp01(focal.y)));
    }
    u.searchParams.set('w', String(widthParam));
    if (cropRatio !== null) {
      u.searchParams.set('h', String(Math.round(widthParam * cropRatio)));
      u.searchParams.set('fit', 'crop');
    }
    u.searchParams.set('dpr', String(dpr));
    return u.toString();
  };

  const attrs = baseAttrs(build(srcWidthParam, retina ? 2 : 1), spec);
  // Pexels hero candidates cap at 2048w per spec (the w=2048&dpr=2 src is
  // the retina fallback above that); other slots use the shared widths.
  const widths = slot === 'hero-desktop' ? [1024, 1600, 2048] : spec.srcSetWidths;
  attrs.srcSet = buildSrcSet(widths, (w) =>
    retina ? build(Math.round(w / 2), 2) : build(w, 1),
  );
  return attrs;
}

// ---------------------------------------------------------------------------
// Supabase Storage (<ref>.supabase.co/storage/v1/object/public/...)
// ---------------------------------------------------------------------------

function supabaseAttrs(parsed: URL, spec: SlotSpec): OptimizedImageAttrs | null {
  if (!SUPABASE_TRANSFORMS_ENABLED) return null;
  // Only public objects are rewritten. Signed/authenticated URLs
  // (/object/sign/..., token in the query) are left untouched rather than
  // risk breaking their signature against the render endpoint.
  if (!parsed.pathname.includes('/storage/v1/object/public/')) return null;

  const build = (width: number): string => {
    const u = new URL(parsed.toString());
    u.pathname = u.pathname.replace(
      '/storage/v1/object/public/',
      '/storage/v1/render/image/public/',
    );
    for (const key of ['width', 'height', 'quality', 'resize', 'format']) {
      u.searchParams.delete(key);
    }
    // Width-only transform: aspect ratio is preserved and the caller's
    // object-fit does the cropping, same as the other CDNs here.
    u.searchParams.set('width', String(width));
    u.searchParams.set('quality', String(spec.quality));
    // Explicit WebP output; if a project rejects the param the
    // SmartStoreImage onError fallback serves the original object.
    u.searchParams.set('format', 'webp');
    return u.toString();
  };
  const attrs = baseAttrs(build(spec.width), spec);
  attrs.srcSet = buildSrcSet(spec.srcSetWidths, build);
  return attrs;
}

// ---------------------------------------------------------------------------
// Cloudinary (res.cloudinary.com)
// ---------------------------------------------------------------------------

function cloudinaryAttrs(parsed: URL, spec: SlotSpec): OptimizedImageAttrs | null {
  const marker = '/upload/';
  const markerIndex = parsed.pathname.indexOf(marker);
  if (markerIndex === -1) return null;

  const prefix = parsed.pathname.slice(0, markerIndex + marker.length);
  const rest = parsed.pathname.slice(markerIndex + marker.length);
  if (!rest) return null;
  const segments = rest.split('/');

  // A signed URL carries an s--...-- segment immediately after /upload/;
  // the transform must go after it or the signature breaks.
  const insertAt = /^s--.+--$/.test(segments[0]) ? 1 : 0;
  // Replace the first existing transform segment (one that looks like a
  // transform, i.e. carries w_ or q_) instead of stacking ours in front of
  // it; a version segment (v1234567) or a plain public-id folder is not a
  // transform, so ours is inserted before it.
  const first = segments[insertAt] ?? '';
  const replaceExisting = first.includes('w_') || first.includes('q_');

  const build = (width: number): string => {
    const transform = `w_${width},q_${spec.quality},f_webp,c_fill`;
    const next = [...segments];
    if (replaceExisting) {
      next[insertAt] = transform;
    } else {
      next.splice(insertAt, 0, transform);
    }
    const u = new URL(parsed.toString());
    u.pathname = prefix + next.join('/');
    return u.toString();
  };
  const attrs = baseAttrs(build(spec.width), spec);
  attrs.srcSet = buildSrcSet(spec.srcSetWidths, build);
  return attrs;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Local files with a shipped .webp twin + Wikimedia thumbs
// ---------------------------------------------------------------------------

/** Exact local paths whose .webp twin ships in public/ (verified on
 *  disk 2026-12-19). Only these are rewritten — a generic .jpg->.webp
 *  guess would 404 for files without a twin. */
// NOTE (verifier H, 2026-12-19): the .webp twins exist on disk
// locally but the GitHub snapshot push is UTF-8-only, so they do
// not ship to Vercel — rewriting to them would 404 live. Keep
// this empty until a binary-capable push lands the twins.
const LOCAL_WEBP_TWINS: Record<string, string> = {};

function localAttrs(url: string, spec: SlotSpec): OptimizedImageAttrs | null {
  const path = url.split(/[?#]/)[0];
  // Feature art ships -480/-800 WebP twins next to the .jpg.
  const feature = path.match(/^(\/assets\/features\/.+)\.jpe?g$/i);
  if (feature) {
    const attrs = baseAttrs(`${feature[1]}-800.webp`, spec);
    attrs.srcSet = `${feature[1]}-480.webp 480w, ${feature[1]}-800.webp 800w`;
    return attrs;
  }
  const twin = LOCAL_WEBP_TWINS[path];
  if (twin) return baseAttrs(twin, spec);
  return null;
}

/** Wikimedia thumb URLs serve WebP by appending .webp to the thumb
 *  filename (HEAD-verified 2026-12-19) and resize by rewriting the
 *  leading <width>px- segment. */
function wikimediaAttrs(parsed: URL, spec: SlotSpec): OptimizedImageAttrs | null {
  if (!parsed.pathname.includes('/thumb/')) return null;
  if (/\.webp$/i.test(parsed.pathname)) return null;
  const build = (width: number): string => {
    const u = new URL(parsed.toString());
    u.pathname = u.pathname.replace(/\/(\d+)px-([^/]+)$/, `/${width}px-$2`);
    if (!/\.webp$/i.test(u.pathname)) u.pathname = `${u.pathname}.webp`;
    return u.toString();
  };
  const attrs = baseAttrs(build(spec.width), spec);
  attrs.srcSet = buildSrcSet(spec.srcSetWidths, build);
  return attrs;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function getOptimizedImageAttrs(
  url: string,
  slot: ImageSlot,
  focal?: ImageFocal,
): OptimizedImageAttrs {
  const spec = SLOT_SPECS[slot];
  // SEC19: merchant image URLs are https/relative/data-image only;
  // javascript:/vbscript:/http: never reach an <img src>.
  url = safeImageUrl(url);
  const untouched = baseAttrs(url, spec);

  if (!url) return untouched;
  // Inline sources are never rewritten. Uploads reach here already
  // WebP (high-res-uploader converts before storage/data-URL), so a
  // data:image/webp / blob: upload is native WebP, not a miss.
  if (/^(data:|blob:)/i.test(url)) return untouched;

  let parsed: URL;
  try {
    // Protocol-relative URLs (//images.unsplash.com/...) get an https base
    // and come back as absolute https URLs.
    parsed = new URL(url.startsWith('//') ? `https:${url}` : url);
  } catch {
    // Relative path: rewrite only when a shipped .webp twin exists.
    return localAttrs(url, spec) ?? untouched;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return untouched;
  }
  // Same-origin absolute URL for a local twin (e.g. stored full URL).
  if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
    const local = localAttrs(parsed.pathname, spec);
    if (local) return local;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'images.unsplash.com') return unsplashAttrs(parsed, spec, focal);
  if (host === 'images.pexels.com') return pexelsAttrs(parsed, slot, spec, focal);
  if (host === 'thumb.wikimedia.org') {
    return wikimediaAttrs(parsed, spec) ?? untouched;
  }
  if (host.includes('.supabase.co') && parsed.pathname.includes('/storage/v1/object/')) {
    return supabaseAttrs(parsed, spec) ?? untouched;
  }
  if (host === 'res.cloudinary.com') {
    return cloudinaryAttrs(parsed, spec) ?? untouched;
  }
  // Unknown CDN / merchant-hosted image: no safe rewrite exists, so the URL
  // is served as-is with the slot's loading behaviour.
  return untouched;
}

/** Single WebP URL for CSS background-image slots (no srcSet there). */
export function webpImageUrl(url: string, slot: ImageSlot = 'product-card'): string {
  return getOptimizedImageAttrs(url, slot).src;
}

export type ImageDeliveryKind = 'webp' | 'original';

/** Coverage probe: will this URL be DELIVERED as WebP through
 *  SmartStoreImage? Native .webp/data:image/webp counts; CDN/local
 *  rewrites count; anything else is served in its original format. */
export function imageDeliveryKind(url: string): ImageDeliveryKind {
  if (!url) return 'original';
  if (/^data:image\/webp/i.test(url)) return 'webp';
  const attrs = getOptimizedImageAttrs(url, 'product-card');
  if (attrs.src !== url) return 'webp';
  return /\.webp(\?|#|$)/i.test(url) ? 'webp' : 'original';
}
