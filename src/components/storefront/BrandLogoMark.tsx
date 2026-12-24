// BrandLogoMark (2026-12-15, Module 4) — bespoke vector brand emblem.
//
// Priority 1: merchant custom logo (config.logoUrl / images.logo) —
// rendered object-contain inside a clean framed emblem.
// Priority 2: signature/niche SVG mark from config/brand-logos.ts —
// NEVER a plain single-letter circle. The glyph inherits currentColor
// (hosts pass the store accent / on-accent), so it tracks Studio
// recolors and light/dark mode with zero extra wiring.
import React, { createContext, useContext, useEffect, useState } from 'react';
import type {
  BrandMarkDef,
  BrandMarkId,
} from '../../config/brand-logos';

// STEP 4: per-mark glyph modules (generated, see
// scripts/generate-brand-marks.ts) — a store downloads only its own
// mark instead of all 32 glyphs in its initial JS. The emblem box
// geometry is reserved from first paint; the glyph fades in when
// its tiny chunk lands (custom-logo stores never load a glyph).
const markModules = import.meta.glob<{ default: BrandMarkDef }>(
  './brandMarks/*.ts',
);
const markCache = new Map<BrandMarkId, Promise<BrandMarkDef | null>>();
function loadBrandMark(id: BrandMarkId): Promise<BrandMarkDef | null> {
  const cached = markCache.get(id);
  if (cached) return cached;
  const loader = markModules[`./brandMarks/${id}.ts`];
  const promise = loader
    ? loader().then((m) => m.default ?? null).catch(() => null)
    : Promise.resolve(null);
  markCache.set(id, promise);
  return promise;
}
import { SmartStoreImage } from './SmartStoreImage';
import { safeImageUrl } from '../../utils/safe-url';
import type { LogoFrameStyleId } from '../../../config/logo-frame';

export interface BrandLogoMarkProps {
  /** STEP 4: baked mark id (templateLite) — skips the assignment
   *  table entirely. Falls back to StoreBrand context, then to a
   *  lazy brandMarkFor resolution (platform surfaces). */
  markId?: BrandMarkId | null;
  templateSlug?: string | null;
  niche?: string | null;
  category?: string | null;
  storeName?: string | null;
  customLogoUrl?: string | null;
  /** Emblem box size in px (square). Default 36. */
  size?: number;
  /** Glyph colour; defaults to currentColor. */
  color?: string;
  /** Emblem background; omit for transparent (glyph only). */
  background?: string;
  /** Border colour for the framed emblem. */
  borderColor?: string;
  /** Surface colour behind the emblem (header/footer bg). Used
   *  with `background` to detect a logo/background clash and add
   *  a contrast backing plate (module 4). */
  surfaceColor?: string;
  /** Corner radius in px; default = rounded emblem (size * 0.3). */
  radius?: number;
  frameStyle?: LogoFrameStyleId;
  className?: string;
  title?: string;
}

// ---------------------------------------------------------------------------
// Contrast backing plate (module 4): a merchant logo sampled once
// per URL (alpha-weighted mean luminance on a 24x24 canvas; blob:
// and same-origin URLs always sample, CORS-blocked remote logos
// fall back to no plate). When the logo would clash with the
// emblem background / host surface (contrast ratio < 2.2 — e.g. a
// white logo on a white header, black on black), a plate in the
// opposite tone is painted behind it so the logo stays legible on
// every header/footer/cover without changing the locked geometry.
// ---------------------------------------------------------------------------

function hexLuminance(hex: string | undefined): number | null {
  if (!hex) return null;
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const raw = match[1] as string;
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  const value = parseInt(full, 16);
  return (
    (0.2126 * ((value >> 16) & 255) + 0.7152 * ((value >> 8) & 255) + 0.0722 * (value & 255)) / 255
  );
}

const contrastOf = (a: number, b: number): number =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Plate colour for a clashing logo, or undefined when the host
 *  background already separates it. */
function useLogoPlate(
  logoUrl: string | null | undefined,
  background: string | undefined,
  surfaceColor: string | undefined,
): string | undefined {
  const [plate, setPlate] = useState<string | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setPlate(undefined);
    if (!logoUrl || !safeImageUrl(logoUrl)) return;
    const bgLum = hexLuminance(background) ?? hexLuminance(surfaceColor);
    if (bgLum === null) return;
    void import('./logoLuminance')
      .then((m) => m.sampleLogoLuminance(safeImageUrl(logoUrl)))
      .then((logoLum) => {
      if (cancelled || logoLum === null) return;
      if (contrastOf(logoLum, bgLum) < 2.2) {
        setPlate(logoLum > 0.5 ? '#101014' : '#FFFFFF');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [logoUrl, background, surfaceColor]);
  return plate;
}

export const BrandLogoMark: React.FC<BrandLogoMarkProps> = ({
  markId: markIdProp,
  templateSlug,
  niche,
  category,
  storeName,
  customLogoUrl,
  size = 36,
  color,
  background,
  borderColor,
  surfaceColor,
  radius,
  frameStyle: frameStyleProp,
  className = '',
  title,
}) => {
  const brandCtx = useContext(StoreBrandContext);
  const frameStyle = frameStyleProp ?? brandCtx.logoFrameStyle ?? 'auto';
  const plate = useLogoPlate(customLogoUrl, background, surfaceColor);
  // Wide wordmarks expand horizontally (max 140px) instead of being
  // crushed into the square emblem box.
  const [aspect, setAspect] = useState(1);
  useEffect(() => {
    setAspect(1);
    if (!customLogoUrl || !safeImageUrl(customLogoUrl)) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalHeight > 0) {
        setAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = safeImageUrl(customLogoUrl);
    return () => { cancelled = true; };
  }, [customLogoUrl]);
  const [resolvedMarkId, setResolvedMarkId] = useState<BrandMarkId | null>(null);
  const markId: BrandMarkId | null =
    markIdProp ?? brandCtx.brandMark ?? resolvedMarkId;
  useEffect(() => {
    if (customLogoUrl || markIdProp || brandCtx.brandMark) return;
    let cancelled = false;
    // Lazy: the 150-template assignment table loads only on
    // surfaces that did not bake the mark (covers/Studio/portal).
    void import('../../config/brand-logos')
      .then((m) => {
        if (!cancelled) {
          setResolvedMarkId(
            m.brandMarkFor({ templateSlug, niche, category, storeName }),
          );
        }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [customLogoUrl, markIdProp, brandCtx.brandMark, templateSlug, niche, category, storeName]);
  const [mark, setMark] = useState<BrandMarkDef | null>(null);
  useEffect(() => {
    if (customLogoUrl || !markId) return;
    let cancelled = false;
    setMark(null);
    void loadBrandMark(markId).then((def) => {
      if (!cancelled) setMark(def);
    });
    return () => { cancelled = true; };
  }, [markId, customLogoUrl]);
  const wide = Boolean(customLogoUrl) && aspect > 1.6 && frameStyle !== 'circle';
  const boxW = wide ? Math.min(140, Math.round(size * aspect)) : size;
  const r =
    radius ??
    (frameStyle === 'circle'
      ? Math.round(size / 2)
      : frameStyle === 'soft'
        ? Math.round(size * 0.32)
        : Math.round(size * 0.3));
  // auto: frameless unless the contrast plate is needed, then a
  // whisper-thin adaptive pill. soft: subtle ring + padding.
  // circle: clean avatar ring. Never a thick cartoon border.
  const framed = frameStyle !== 'auto' || Boolean(plate);
  const frameCss: React.CSSProperties = {
    width: boxW,
    height: size,
    borderRadius: r,
    backgroundColor: framed ? (plate ?? background) : undefined,
    border: framed
      ? plate
        ? `1px solid ${plate === '#FFFFFF' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.12)'}`
        : borderColor
          ? `1px solid ${borderColor}`
          : '1px solid rgba(0,0,0,0.06)'
      : undefined,
    boxShadow: framed ? '0 1px 4px rgba(0,0,0,0.08)' : undefined,
    color,
  };
  if (customLogoUrl) {
    return (
      <span
        data-brand-logo="custom" data-logo-frame={frameStyle}
        data-logo-plate={plate ? 'contrast' : undefined}
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
        style={frameCss}
        role="img"
        aria-label={title ?? storeName ?? 'شعار المتجر'}
      >
        <SmartStoreImage slot="logo" src={customLogoUrl} alt="" className="h-full w-full object-contain p-[8%]" />
      </span>
    );
  }
  const glyph = Math.round(size * 0.68);
  return (
    <span
      data-brand-logo={markId}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={frameCss}
      role="img"
      aria-label={title ?? storeName ?? 'شعار المتجر'}
    >
      <svg
        width={glyph}
        height={glyph}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {(mark?.paths ?? []).map((d, i) => (
          <path key={i} d={d} />
        ))}
        {(mark?.dots ?? []).map(([cx, cy, dr], i) => (
          <circle key={`d${i}`} cx={cx} cy={cy} r={dr} fill="currentColor" stroke="none" />
        ))}
      </svg>
    </span>
  );
};


// ---------------------------------------------------------------------------
// Store brand context (module 4): paradigm/Special components own
// their headers and receive no logo prop in their locked geometry;
// the host (paradigmRegistry / cover / demo / Studio / live store)
// publishes the merchant logo + name-visibility here and each
// header renders <MerchantLogoMark> beside its store name and
// hides the name via useStoreBrandNameVisible() when the merchant
// chose logo-only branding. No logo -> MerchantLogoMark renders
// nothing and the name always shows (native look unchanged).
// ---------------------------------------------------------------------------

export interface StoreBrand {
  logoUrl?: string | null;
  showStoreNameWithLogo?: boolean;
  logoFrameStyle?: LogoFrameStyleId;
  /** STEP 4: baked brand mark for this store/template. */
  brandMark?: BrandMarkId | null;
}

const StoreBrandContext = createContext<StoreBrand>({});

export const StoreBrandProvider: React.FC<{
  brand: StoreBrand;
  children: React.ReactNode;
}> = ({ brand, children }) => {
  const parent = useContext(StoreBrandContext);
  // Merge: nested providers (paradigm registry) must not drop the
  // baked brandMark an outer provider (live store) published.
  const merged: StoreBrand = { ...parent };
  for (const [k, v] of Object.entries(brand)) {
    if (v !== undefined) (merged as Record<string, unknown>)[k] = v;
  }
  const logoOnly = Boolean(merged.logoUrl && merged.showStoreNameWithLogo === false);
  return (
    <StoreBrandContext.Provider value={merged}>
      {/* display:contents — no layout box; the data attribute lets
          logo-only branding hide paradigm/Special wordmark clusters
          (data-paradigm-wordmark) without touching their geometry. */}
      <div
        style={{ display: 'contents' }}
        data-store-brand={logoOnly ? 'logo-only' : undefined}
      >
        {logoOnly && (
          <style>{'[data-store-brand="logo-only"] [data-paradigm-wordmark]{display:none!important}'}</style>
        )}
        {children}
      </div>
    </StoreBrandContext.Provider>
  );
};

export function useStoreBrand(): StoreBrand {
  return useContext(StoreBrandContext);
}

/** False only when a logo exists AND logo-only branding is on. */
export function useStoreBrandNameVisible(): boolean {
  const brand = useContext(StoreBrandContext);
  return !(brand.logoUrl && brand.showStoreNameWithLogo === false);
}

/** Merchant logo for paradigm/Special headers; null without one. */
export const MerchantLogoMark: React.FC<{
  size?: number;
  surfaceColor?: string;
  background?: string;
  radius?: number;
  className?: string;
}> = ({ size = 34, surfaceColor, background, radius, className }) => {
  const brand = useContext(StoreBrandContext);
  if (!brand.logoUrl) return null;
  return (
    <BrandLogoMark
      customLogoUrl={brand.logoUrl}
      size={size}
      surfaceColor={surfaceColor}
      background={background}
      radius={radius}
      frameStyle={brand.logoFrameStyle}
      className={className}
    />
  );
};
