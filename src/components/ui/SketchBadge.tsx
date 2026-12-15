import React from 'react';

// SketchBadge (platform pill, Worker B) — THE one badge for platform
// surfaces: homepage, templates gallery, template cards, pricing,
// Studio summary, merchant portal. NOT the footer seal: that is
// src/components/footer/SketchBadge.tsx (storefront signature) and is
// deliberately untouched; merchant storefront templates keep their
// own themed tags and must NOT import this component.
//
// Spec: Cairo bold, 12px / h-30 default, compact 11.5px / h-26
// (card tier + likes pill share the compact height). Light/dark
// tokens below; `dark` forces the dark tokens for surfaces with a
// local theme flag (Studio rail, portal) instead of html.dark.
// `numeric` renders the count in brand orange ahead of the label
// (DOM-first, so RTL reads "144 قالب جاهز" and LTR "144 templates").

export type SketchBadgeVariant = 'ink' | 'subtle' | 'accent';
export type SketchBadgeSize = 'default' | 'compact';

export interface SketchBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: SketchBadgeVariant;
  size?: SketchBadgeSize;
  /** Orange numeric segment (count/price) rendered before children. */
  numeric?: React.ReactNode;
  /** Force dark tokens (local-theme surfaces); omit to follow html.dark. */
  dark?: boolean;
  children?: React.ReactNode;
}

// Auto = follow html.dark via the dark: variant; forced maps pin the
// tokens when the surface theme is local state, not the html class.
const VARIANT_AUTO: Record<SketchBadgeVariant, string> = {
  ink: 'border-[#141517] bg-[#141517] text-white dark:border-[#F4F4F5] dark:bg-[#F4F4F5] dark:text-[#141517]',
  subtle:
    'border-[#E4E4E7] bg-[#F4F4F5] text-[#141517] dark:border-[#333333] dark:bg-[#262626] dark:text-[#E4E4E7]',
  accent: 'border-[#9A3412] bg-[#C2410C] text-white dark:border-[#C2410C] dark:bg-[#C2410C] dark:text-white',
};

const VARIANT_LIGHT: Record<SketchBadgeVariant, string> = {
  ink: 'border-[#141517] bg-[#141517] text-white',
  subtle: 'border-[#E4E4E7] bg-[#F4F4F5] text-[#141517]',
  accent: 'border-[#9A3412] bg-[#C2410C] text-white',
};

const VARIANT_DARK: Record<SketchBadgeVariant, string> = {
  ink: 'border-[#F4F4F5] bg-[#F4F4F5] text-[#141517]',
  subtle: 'border-[#333333] bg-[#262626] text-[#E4E4E7]',
  accent: 'border-[#C2410C] bg-[#C2410C] text-white',
};

// Orange numeric: bright on ink/accent fills, deep on the subtle fill
// (contrast on near-white). Accent fill is itself orange, so its
// numeric stays white to remain readable.
const NUMERIC_AUTO: Record<SketchBadgeVariant, string> = {
  ink: 'text-[#FB923C] dark:text-[#C2410C]',
  subtle: 'text-[#C2410C] dark:text-[#FB923C]',
  accent: 'text-white',
};

const NUMERIC_LIGHT: Record<SketchBadgeVariant, string> = {
  ink: 'text-[#FB923C]',
  subtle: 'text-[#C2410C]',
  accent: 'text-white',
};

const NUMERIC_DARK: Record<SketchBadgeVariant, string> = {
  ink: 'text-[#C2410C]',
  subtle: 'text-[#FB923C]',
  accent: 'text-white',
};

const SIZE_CLASSES: Record<SketchBadgeSize, string> = {
  default: 'h-[30px] px-3 text-[12px]',
  compact: 'h-[26px] px-2.5 text-[11.5px]',
};

export const SketchBadge: React.FC<SketchBadgeProps> = ({
  variant = 'subtle',
  size = 'default',
  numeric,
  dark,
  className = '',
  children,
  ...rest
}) => {
  const variantCls =
    dark === undefined ? VARIANT_AUTO[variant] : dark ? VARIANT_DARK[variant] : VARIANT_LIGHT[variant];
  const numericCls =
    dark === undefined ? NUMERIC_AUTO[variant] : dark ? NUMERIC_DARK[variant] : NUMERIC_LIGHT[variant];
  return (
    <span
      data-sketch-badge={variant}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border font-bold leading-none whitespace-nowrap tabular-nums select-none ${SIZE_CLASSES[size]} ${variantCls} ${className}`}
      style={{ fontFamily: "'Cairo', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}
      {...rest}
    >
      {numeric !== undefined && numeric !== null && numeric !== '' ? (
        <span data-sketch-badge-numeric className={`tabular-nums ${numericCls}`} dir="ltr">
          {numeric}
        </span>
      ) : null}
      {children}
    </span>
  );
};

export default SketchBadge;
