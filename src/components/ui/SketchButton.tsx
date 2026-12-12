import React from 'react';

// SketchButton — the ONE platform button (Module 10, 2026-12-12).
// Organic hand-drawn radius, 2px ink border, hard offset shadow that
// grows on hover (button lifts up-left) and collapses on active
// (button presses down-right into its shadow). Identical shape for
// every variant; only the fill changes. PLATFORM surfaces only —
// tenant storefront buttons keep their own themes and must NOT use
// this component.
//
// Dark theme: the ink border/shadow flip to cream so the hard-shadow
// silhouette stays visible on charcoal; primary inverts to a cream
// fill. Light-mode values are exactly the spec.

export type SketchButtonVariant = 'primary' | 'secondary' | 'accent';
export type SketchButtonSize = 'sm' | 'md' | 'lg';

interface SketchButtonBaseProps {
  variant?: SketchButtonVariant;
  size?: SketchButtonSize;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
  title?: string;
  'aria-label'?: string;
  'aria-pressed'?: boolean;
  'aria-expanded'?: boolean;
}

interface SketchButtonAsButton extends SketchButtonBaseProps {
  href?: undefined;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
}

interface SketchButtonAsAnchor extends SketchButtonBaseProps {
  href: string;
  type?: undefined;
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  target?: string;
  rel?: string;
}

export type SketchButtonProps = SketchButtonAsButton | SketchButtonAsAnchor;

const SIZE_CLASSES: Record<SketchButtonSize, string> = {
  sm: 'h-[40px] px-4 text-[13px]',
  md: 'h-[48px] px-6 text-[14.5px]',
  lg: 'h-[52px] px-7 text-[15px]',
};

const VARIANT_CLASSES: Record<SketchButtonVariant, string> = {
  primary:
    'bg-[#141517] text-white hover:bg-[#1E2025] dark:bg-[#FAF9F6] dark:text-[#141517] dark:hover:bg-white',
  secondary:
    'bg-white text-[#141517] hover:bg-[#FFF7ED] dark:bg-[#1C1C1C] dark:text-white dark:hover:bg-[#262626]',
  accent: 'bg-[#F97316] text-white hover:bg-[#EA580C]',
};

export const SketchButton: React.FC<SketchButtonProps> = (props) => {
  const {
    variant = 'primary',
    size = 'md',
    className = '',
    style,
    children,
    title,
    disabled = false,
  } = props;

  const classes = [
    // No whitespace-nowrap: long Arabic CTA copy (pricing) must wrap
    // to two lines inside the fixed height on a 390px phone instead
    // of overflowing the card.
    'inline-flex items-center justify-center gap-2 font-black font-heading text-center leading-snug select-none',
    'rounded-[14px_20px_13px_18px/17px_13px_19px_14px]',
    'border-2 border-[#141517] dark:border-[#E6E3DC]',
    'shadow-[4px_4px_0px_#141517] dark:shadow-[4px_4px_0px_#E6E3DC]',
    'transition-all duration-150',
    disabled
      ? 'opacity-50 pointer-events-none'
      : 'hover:-translate-y-[2px] hover:-translate-x-[1px] hover:shadow-[6px_6px_0px_#141517] dark:hover:shadow-[6px_6px_0px_#E6E3DC] active:translate-y-[2px] active:translate-x-[2px] active:shadow-[1px_1px_0px_#141517] dark:active:shadow-[1px_1px_0px_#E6E3DC]',
    SIZE_CLASSES[size],
    VARIANT_CLASSES[variant],
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (props.href !== undefined) {
    return (
      <a
        href={disabled ? undefined : props.href}
        onClick={props.onClick}
        target={props.target}
        rel={props.rel}
        title={title}
        aria-label={props['aria-label']}
        aria-pressed={props['aria-pressed']}
        aria-expanded={props['aria-expanded']}
        aria-disabled={disabled || undefined}
        className={classes}
        style={style}
      >
        {children}
      </a>
    );
  }

  return (
    <button
      type={props.type ?? 'button'}
      disabled={disabled}
      onClick={props.onClick}
      title={title}
      aria-label={props['aria-label']}
      aria-pressed={props['aria-pressed']}
      aria-expanded={props['aria-expanded']}
      className={classes}
      style={style}
    >
      {children}
    </button>
  );
};

export default SketchButton;
