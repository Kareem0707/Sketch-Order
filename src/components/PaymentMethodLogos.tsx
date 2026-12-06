// Sketch Order — simplified inline-SVG recreations of the InstaPay and
// Vodafone Cash marks (drawn here, never hotlinked: a hotlinked brand
// image dies when its CDN link expires, and reusing the brands' asset
// files would be copying their artwork). Used in the order-flow payment
// step (OrderModal) and the FAQ payment answer (FaqSection) so both
// payment methods are recognisable at a glance — and in the storefront
// footers (live store + Studio preview), where they replace the old
// "VISA • Mastercard • Meeza • Vodafone Cash" text pills: the platform
// takes InstaPay + Vodafone Cash only, never cards.
import React from 'react';

interface LogoProps {
  className?: string;
}

/** InstaPay — purple rounded square with a white "IP" monogram. */
export const InstaPayLogo: React.FC<LogoProps> = ({ className = 'w-6 h-6' }) => (
  <svg className={className} viewBox="0 0 24 24" role="img" aria-label="InstaPay" aria-hidden={false}>
    <rect x="1" y="1" width="22" height="22" rx="6" fill="#6C2BD9" />
    <rect x="1" y="1" width="22" height="22" rx="6" fill="none" stroke="#4A1D8F" strokeWidth="1" />
    <text
      x="12"
      y="16.5"
      textAnchor="middle"
      fontSize="10"
      fontWeight="800"
      fill="#FFFFFF"
      fontFamily="inherit"
    >
      IP
    </text>
  </svg>
);

/**
 * Vodafone Cash — Vodafone red disc with a white speech-mark bubble
 * (the brand's speechmark, simplified). The red alone carries the brand;
 * the bubble is the mark's recognisable shape.
 */
export const VodafoneCashLogo: React.FC<LogoProps> = ({ className = 'w-6 h-6' }) => (
  <svg className={className} viewBox="0 0 24 24" role="img" aria-label="Vodafone Cash" aria-hidden={false}>
    <circle cx="12" cy="12" r="11" fill="#E60000" />
    <path
      fill="#FFFFFF"
      d="M15.6 6.8c2.4 0 4 1.7 4 3.9 0 1.5-.8 2.7-2 3.3.3 1.2.9 2.2 1.8 3-1.8-.3-3.4-1.3-4.3-2.7-.4.1-.9.2-1.4.2-2.4 0-4-1.7-4-3.9s1.8-3.8 4-3.8z"
    />
  </svg>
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
 * every payment context shows the same brand-correct inline-SVG
 * marks. `chipClassName` keeps each footer's own pill styling; the
 * logos themselves never change.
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
