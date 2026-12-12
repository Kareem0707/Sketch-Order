// Sketch Order — SketchOrderSeal (Phase 4, signature footer system).
//
// The liquid-glass "مبني بـ Sketch Order" seal capsule. This DELIBERATELY
// replaces the old plain-line Powered-by rule (ADAPTATION 4 in the Phase 4
// brief — Kareem's new direction). Sketch Orange (#F97316, --ft-brand-orange)
// is reserved exclusively for the seal dot + the ink underline.
//
// Modes:
//   standard   — full capsule: nib mark + orange dot + 'مبني بـ Sketch Order'
//                with a hand-drawn orange underline that draws on hover,
//                hover tooltip, pointer glint.
//   minimal    — capsule with dot + 'Sketch Order' only (no tooltip, no
//                underline draw, no glint).
//   whitelabel — renders null.
//
// Link: https://sketchorder.vercel.app/?ref=${storeSlug}&utm_source=
// store_footer&utm_medium=signature_seal (NOT sketchorder.com — not our
// domain; ADAPTATION 3). The ref param is omitted when no storeSlug is
// given (platform variant).
//
// Touch behaviour: first tap shows the tooltip + a 10ms haptic tick
// (navigator.vibrate?.(10)); the second tap follows the link. Hover-only
// glints/tooltips are gated behind @media (hover:hover) and (pointer:fine).
//
// Motion: minimal `m` components from motion/react-m; they pick up their
// animation features from the nearest <LazyMotion> — SketchSignatureFooter
// provides LazyMotion + MotionConfig reducedMotion="user" at its root.
// Rendered standalone the seal degrades gracefully to a static capsule.
import { useState } from 'react';
import type { Transition } from 'motion/react';
import { a as MA, div as MDiv, path as MPath, svg as MSvg } from 'motion/react-m';

export type SketchOrderSealMode = 'standard' | 'minimal' | 'whitelabel';

/** Stamp spring shared by the seal + footer micro-motion. */
export const SPRING_STAMP: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 30,
  mass: 0.6,
};

export interface SketchOrderSealProps {
  storeSlug?: string;
  mode?: SketchOrderSealMode;
  className?: string;
}

const TOOLTIP_COPY = 'عايز متجر زي ده في 15 دقيقة؟ ←';

function sealHref(storeSlug?: string): string {
  const base = 'https://sketchorder.vercel.app/';
  const params = new URLSearchParams({
    utm_source: 'store_footer',
    utm_medium: 'signature_seal',
  });
  if (storeSlug) params.set('ref', storeSlug);
  return `${base}?${params.toString()}`;
}

/** 18px nib/spark mark (hand-drawn stroke, currentColor). */
function NibMark({ className }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M9 1.5 C 12 4, 13.5 6.5, 13.5 9.5 C 13.5 13, 11.5 15.5, 9 17 C 6.5 15.5, 4.5 13, 4.5 9.5 C 4.5 6.5, 6 4, 9 1.5 Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M9 9.5 V 13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="9" cy="7.5" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function SketchOrderSeal({ storeSlug, mode = 'standard', className }: SketchOrderSealProps) {
  const [tipOpen, setTipOpen] = useState(false);

  // Whitelabel renders null — the layout stays balanced because the
  // footer keeps its own Band 4 spacing (see SketchSignatureFooter).
  if (mode === 'whitelabel') return null;

  const full = mode === 'standard';

  return (
    <MA
      href={sealHref(storeSlug)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="مبني بـ Sketch Order — عايز متجر زي ده في 15 دقيقة؟"
      data-seal-mode={mode}
      // First tap (touch) shows the tooltip + haptic tick; the second tap
      // follows the link. On desktop the tooltip is already open from
      // hover, so a click navigates immediately.
      onClick={(e) => {
        if (!tipOpen) {
          e.preventDefault();
          setTipOpen(true);
          if (typeof navigator !== 'undefined') navigator.vibrate?.(10);
        }
      }}
      onMouseEnter={() => {
        if (full) setTipOpen(true);
      }}
      onMouseLeave={() => setTipOpen(false)}
      onFocus={() => {
        if (full) setTipOpen(true);
      }}
      onBlur={() => setTipOpen(false)}
      initial="rest"
      whileHover={full ? 'hover' : undefined}
      animate="rest"
      variants={{ rest: {}, hover: {} }}
      className={`ft-seal group relative inline-flex h-10 min-h-10 items-center gap-2 overflow-visible rounded-full border px-3.5 text-[12.5px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent,#D9722B)] ${className ?? ''}`}
      style={{
        borderColor: 'var(--ft-border, rgba(15,23,42,0.12))',
        background:
          'var(--ft-seal-glass, linear-gradient(135deg, rgba(255,255,255,0.30), rgba(255,255,255,0.08)))',
        color: 'var(--ft-text, #111111)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        boxShadow: '0 1px 2px rgba(15,23,42,0.06), inset 0 1px 0 rgba(255,255,255,0.35)',
      }}
    >
      {/* Pointer glint — hover-capable fine pointers only. */}
      {full && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full opacity-0 transition-opacity duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
        >
          <span className="absolute inset-y-0 -start-1/2 w-1/3 -skew-x-12 bg-white/40 blur-md transition-all duration-700 [@media(hover:hover)_and_(pointer:fine)]:group-hover:start-[120%]" />
        </span>
      )}
      <NibMark className="h-[18px] w-[18px] shrink-0" />
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: 'var(--ft-brand-orange, #F97316)' }}
      />
      {full && <span className="shrink-0 opacity-80">مبني بـ</span>}
      <span className="relative shrink-0 font-black">
        Sketch Order
        {full && (
          <MSvg
            viewBox="0 0 80 6"
            fill="none"
            aria-hidden="true"
            className="absolute -bottom-1 start-0 h-[6px] w-full overflow-visible"
            preserveAspectRatio="none"
          >
            <MPath
              d="M2 3.5 C 20 1.5, 40 5, 78 3"
              stroke="var(--ft-brand-orange, #F97316)"
              strokeWidth="1.6"
              strokeLinecap="round"
              variants={{ rest: { pathLength: 0, opacity: 0 }, hover: { pathLength: 1, opacity: 1 } }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
            />
          </MSvg>
        )}
      </span>

      {/* Tooltip — glides in with the stamp spring. Kept mounted (opacity 0
          + pointer-events-none when closed) so there is no mount/unmount
          flash; hover-only on fine pointers via the mouse handlers above,
          tap-to-open on touch via the click handler. */}
      {full && (
        <span className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2">
          <MDiv
            role="tooltip"
            aria-hidden={!tipOpen}
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={tipOpen ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
            transition={SPRING_STAMP}
            style={{ pointerEvents: tipOpen ? 'auto' : 'none' }}
            className="whitespace-nowrap rounded-full bg-slate-900/95 px-3.5 py-2 text-[12px] font-bold text-white shadow-lg"
          >
            {TOOLTIP_COPY}
          </MDiv>
        </span>
      )}
    </MA>
  );
}
