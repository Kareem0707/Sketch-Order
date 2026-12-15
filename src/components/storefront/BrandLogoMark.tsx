// BrandLogoMark (2026-12-15, Module 4) — bespoke vector brand emblem.
//
// Priority 1: merchant custom logo (config.logoUrl / images.logo) —
// rendered object-contain inside a clean framed emblem.
// Priority 2: signature/niche SVG mark from config/brand-logos.ts —
// NEVER a plain single-letter circle. The glyph inherits currentColor
// (hosts pass the store accent / on-accent), so it tracks Studio
// recolors and light/dark mode with zero extra wiring.
import React from 'react';
import { BRAND_MARKS, brandMarkFor, type BrandMarkId } from '../../config/brand-logos';

export interface BrandLogoMarkProps {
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
  /** Corner radius in px; default = rounded emblem (size * 0.3). */
  radius?: number;
  className?: string;
  title?: string;
}

export const BrandLogoMark: React.FC<BrandLogoMarkProps> = ({
  templateSlug,
  niche,
  category,
  storeName,
  customLogoUrl,
  size = 36,
  color,
  background,
  borderColor,
  radius,
  className = '',
  title,
}) => {
  const r = radius ?? Math.round(size * 0.3);
  const frameStyle: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: r,
    backgroundColor: background,
    border: borderColor ? `1px solid ${borderColor}` : undefined,
    color,
  };
  if (customLogoUrl) {
    return (
      <span
        data-brand-logo="custom"
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
        style={frameStyle}
        role="img"
        aria-label={title ?? storeName ?? 'شعار المتجر'}
      >
        <img src={customLogoUrl} alt="" className="h-full w-full object-contain" />
      </span>
    );
  }
  const markId: BrandMarkId = brandMarkFor({ templateSlug, niche, category, storeName });
  const mark = BRAND_MARKS[markId];
  const glyph = Math.round(size * 0.68);
  return (
    <span
      data-brand-logo={markId}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={frameStyle}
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
        {mark.paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
        {(mark.dots ?? []).map(([cx, cy, dr], i) => (
          <circle key={`d${i}`} cx={cx} cy={cy} r={dr} fill="currentColor" stroke="none" />
        ))}
      </svg>
    </span>
  );
};
