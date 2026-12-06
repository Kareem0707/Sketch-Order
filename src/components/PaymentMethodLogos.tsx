// Sketch Order — the REAL InstaPay and Vodafone Cash marks, supplied
// by Kareem (2026-12-06) and stored as local repo assets
// (src/assets/instapay-mark.png, src/assets/vodafone-mark.png — never
// hotlinked: a hotlinked brand image dies when its CDN link expires).
// InstaPay is cropped to the "iP" mark only: the chip text already says
// "InstaPay", and at 14–24px the full mark + wordmark is illegible.
// Vodafone's baked-in JPEG checkerboard was removed (circle mask +
// redness alpha), so the red disc + white speechmark sit on true
// transparency. Used in the order-flow payment step (OrderModal) and
// the FAQ payment answer (FaqSection) so both payment methods are
// recognisable at a glance — and in the storefront footers (live store
// + Studio preview), where they replace the old "VISA • Mastercard •
// Meeza • Vodafone Cash" text pills: the platform takes InstaPay +
// Vodafone Cash only, never cards.
import React from 'react';
import instapayMark from '../assets/instapay-mark.png';
import vodafoneMark from '../assets/vodafone-mark.png';

interface LogoProps {
  className?: string;
}

/**
 * InstaPay — the real "iP" mark (purple + orange). `object-contain`
 * keeps the wide mark's aspect ratio inside the square-ish slot the
 * call sites pass (w-6 h-6 / w-5 / w-4 h-4): it renders at full width
 * and its natural height, never squashed.
 */
export const InstaPayLogo: React.FC<LogoProps> = ({ className = 'w-6 h-6' }) => (
  <img src={instapayMark} alt="InstaPay" className={`${className} object-contain shrink-0`} />
);

/** Vodafone Cash — the real red disc + white speechmark. Square, so it fills the slot. */
export const VodafoneCashLogo: React.FC<LogoProps> = ({ className = 'w-6 h-6' }) => (
  <img src={vodafoneMark} alt="Vodafone Cash" className={`${className} object-contain shrink-0`} />
);

interface ChipsProps {
  /** Pill styling for each chip — each footer keeps its own look. */
  chipClassName?: string;
  logoClassName?: string;
}

/**
 * The two accepted payment methods as logo chips (InstaPay +
 * Vodafone Cash only — no VISA / Mastercard / Meeza anywhere).
 * Shared by the storefront footers (live store + Studio preview) so
 * every payment context shows the same brand-correct marks.
 * `chipClassName` keeps each footer's own pill styling; the logos
 * themselves never change.
 */
export const PaymentMethodChips: React.FC<ChipsProps> = ({
  chipClassName = 'px-2.5 py-1 rounded-full border border-slate-300 bg-white text-[11px] font-black text-slate-700',
  logoClassName = 'w-4 h-4',
}) => (
  <>
    <span className={`${chipClassName} inline-flex items-center gap-1.5`}>
      <InstaPayLogo className={`${logoClassName} shrink-0`} />
      <span dir="ltr">InstaPay</span>
    </span>
    <span className={`${chipClassName} inline-flex items-center gap-1.5`}>
      <VodafoneCashLogo className={`${logoClassName} shrink-0`} />
      <span dir="ltr">Vodafone Cash</span>
    </span>
  </>
);
