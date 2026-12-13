import React from 'react';

// SketchButton — the ONE platform button (Module 10, 2026-12-12;
// Module 7, 2026-12-13: shape now lives in the .sketch-btn /
// .sketch-btn-sm tokens in index.css, one family with the header's
// .sketch-nav-ctrl — same ink, organic radius, hard offset shadow,
// hover-lift / active-press; only the scale differs).
// Identical shape for every variant; only the fill changes.
// PLATFORM surfaces only — tenant storefront buttons keep their own
// themes and must NOT use this component.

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
  'data-pricing-cta'?: string;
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

// Size -> token: sm is the compact .sketch-btn-sm (min-h 40px,
// 1.75px ink, 3px shadow — the nav-ctrl scale); md/lg are
// .sketch-btn (min-h 48/52px, 2px ink, 4px shadow). min-height,
// never fixed height: long Arabic labels wrap to 2-3 lines in
// narrow mobile columns (footer CTA, Kareem iPhone 2026-12-13) and
// grow the pill instead of overflowing its border.
const SIZE_CLASSES: Record<SketchButtonSize, string> = {
  sm: 'sketch-btn-sm',
  md: 'sketch-btn',
  lg: 'sketch-btn sketch-btn--lg',
};

const VARIANT_CLASSES: Record<SketchButtonVariant, string> = {
  primary: 'sketch-btn--primary',
  secondary: 'sketch-btn--secondary',
  accent: 'sketch-btn--accent',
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
    // inside the pill on a 390px phone instead of overflowing.
    'inline-flex items-center justify-center gap-2 font-black font-heading text-center leading-snug select-none cursor-pointer',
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
        data-pricing-cta={props['data-pricing-cta']}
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
      data-pricing-cta={props['data-pricing-cta']}
      className={classes}
      style={style}
    >
      {children}
    </button>
  );
};

export default SketchButton;
