// Motion effects LIGHT surface (STEP 4 pre-launch veto).
//
// Root attrs + overlay layers only — no engine hook. The live store
// stamps attrs and renders overlays (marquee/progress geometry) in
// its first paint from THIS module, while the 11.5 KB gz engine
// (discovery/IO/pointer runtime in MotionEffectsEngine.tsx) streams
// in on idle / first interaction via MotionEffectsDeferred.tsx.
// Entrance hidden states are JS-applied by the engine (.fx-pre), so
// deferring it can never hide content; CSS-only fx keyed off
// data-fx run from first paint exactly as before.
// MotionEffectsEngine re-exports these names, so Studio/demo/modal
// imports are unchanged.
import React from 'react';
import { fxMap, type MotionEffectId } from '../../config/motion-effects-lite';

export interface MotionEffectsOptions {
  /** Bespoke paradigm storefront: global layers only (see header). */
  paradigm?: boolean;
  /** Suppress the engine marquee strip when the template already renders
   *  its own announcement marquee (Studio/Tenant showMarquee). */
  suppressMarqueeStrip?: boolean;
  /** Marquee strip copy override; defaults to real platform policies. */
  marqueeText?: string;
  /** Re-attach when the root mounts late (live store loads async while the
   *  effects list stays identical) — pass e.g. the store subdomain. */
  mountKey?: string;
}

/** Effects suppressed on paradigm storefronts (layout-owning templates). */
const PARADIGM_SUPPRESSED: ReadonlySet<MotionEffectId> = new Set([
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'sticky-glass-navbar',
  'smooth-category-morph',
  'skeleton-shimmer-load',
  'card-3d-tilt-glare',
  'hero-depth-parallax',
  'masked-headline-reveal',
  'infinite-smooth-marquee',
  'floating-hero-badge',
  'section-blur-focus',
  'bento-border-beam',
  'kinetic-scroll-skew',
  'clip-path-image-wipe',
  'split-word-blur-reveal',
  'hover-product-angle-swap',
]);

export function effectiveMotionEffects(
  effects: readonly MotionEffectId[],
  paradigm?: boolean,
): MotionEffectId[] {
  return paradigm ? effects.filter((id) => !PARADIGM_SUPPRESSED.has(id)) : [...effects];
}

/** Attributes for a storefront root running the engine. */
export function motionRootAttrs(
  effects: readonly MotionEffectId[],
  accent?: string,
  opts?: MotionEffectsOptions,
): { [key: string]: string | React.CSSProperties | undefined; style?: React.CSSProperties } {
  const active = effectiveMotionEffects(effects, opts?.paradigm);
  // FIX2: attrs are ALWAYS stamped — an absent root used to mean both
  // "gallery card" and "merchant turned everything off", so hardcoded
  // animations leaked through إيقاف الكل. Empty list => data-fx="" +
  // data-fx-off, and the CSS kill-switch makes the store 100% static.
  return {
    'data-fx-root': '',
    'data-fx': active.join(' '),
    'data-fx-map': JSON.stringify(fxMap(active)),
    ...(active.length === 0 ? { 'data-fx-off': '' } : {}),
    ...(opts?.paradigm ? { 'data-fx-paradigm': '' } : {}),
    style: { '--fx-accent': accent || '#D9722B' } as React.CSSProperties,
  };
}

const DEFAULT_MARQUEE =
  'الدفع عند الاستلام ✦ شحن لجميع المحافظات ✦ إنستاباي وفودافون كاش ✦ خصم 5% على الدفع المسبق ✦ ';

/**
 * Overlay layers rendered inside the root: scroll progress bar, ambient
 * spotlight, marquee strip and the spark layer. All pointer-events-none
 * except the marquee (hover-pause). The progress bar is sticky so it parks
 * at the top of whatever scrolls (window, modal body, phone frame) with a
 * negative bottom margin — zero layout shift.
 */
export const MotionEffectsOverlays: React.FC<{
  effects: readonly MotionEffectId[];
  opts?: MotionEffectsOptions;
}> = ({ effects, opts }) => {
  const active = new Set(effectiveMotionEffects(effects, opts?.paradigm));
  if (active.size === 0) return null;
  const marquee = active.has('infinite-smooth-marquee') && !opts?.suppressMarqueeStrip;
  const text = opts?.marqueeText || DEFAULT_MARQUEE;
  return (
    <>
      {active.has('scroll-progress-bar') && (
        <div className="fx-progress" data-fx-progress aria-hidden="true" style={{ order: -40 }}>
          <div className="fx-progress-fill" data-fx-progress-fill />
        </div>
      )}
      {marquee && (
        <div className="fx-marquee" data-fx-marquee aria-hidden="true" style={{ order: -39 }}>
          <div className="fx-marquee-track">
            <span>{text.repeat(3)}</span>
            <span>{text.repeat(3)}</span>
          </div>
        </div>
      )}
      {active.has('ambient-spotlight-glow') && (
        <div className="fx-spotlight" data-fx-spotlight aria-hidden="true" />
      )}
      {active.has('add-to-cart-spark') && (
        <div className="fx-spark-layer" data-fx-spark-layer aria-hidden="true" />
      )}
      {active.has('ambient-mesh-aurora') && (
        <div className="fx-aurora" data-fx-aurora aria-hidden="true"><i /><i /><i /></div>
      )}
      {active.has('adaptive-accent-backdrop') && (
        <div className="fx-accent-backdrop" data-fx-accent-backdrop aria-hidden="true" />
      )}
      {active.has('checkout-celebration-burst') && (
        <div className="fx-celebrate-layer" data-fx-celebrate-layer aria-hidden="true" />
      )}
    </>
  );
};
