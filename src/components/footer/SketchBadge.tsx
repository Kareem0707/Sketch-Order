// Sketch Order — SketchBadge (Worker F fold-in, 2026-12-15).
//
// THE canonical Sketch Order badge/seal for every template (all 144):
// one component, one look, exactly one instance per storefront.
//
// Where it renders (audited 2026-12-15, no duplicates):
//   - SketchSignatureFooter legal/seal row — covers the live tenant
//     store (TenantLiveStore), the Studio preview, and the interactive
//     demo/preview footer (DemoSignatureFooter) for every template
//     that uses the signature footer, in all 10 footer styles.
//   - InfernoPizza's own bespoke footer — the one paradigm template
//     that does not use SketchSignatureFooter interactively, so it
//     mounts SketchBadge directly (still exactly one).
// Static gallery covers (MiniFooter in templateCardComposition)
// deliberately do NOT mount it: the badge is a link and the cover
// card is itself a button — a nested interactive would be invalid
// and would double-fire the card click. "Where applicable" = every
// real/interactive store footer.
//
// This is a thin canonical wrapper over SketchOrderSeal (mascot
// medallion + «مبني بـ Sketch Order» capsule, modes
// standard/minimal/whitelabel, light/dark themeMode, UTM ref link).
// New surfaces must import SketchBadge, never SketchOrderSeal
// directly, so the badge can never drift into per-template variants.
import { SketchOrderSeal } from './SketchOrderSeal';
import type { SketchOrderSealMode, SketchOrderSealThemeMode } from './SketchOrderSeal';

export type SketchBadgeMode = SketchOrderSealMode;
export type SketchBadgeThemeMode = SketchOrderSealThemeMode;

export interface SketchBadgeProps {
  storeSlug?: string;
  mode?: SketchBadgeMode;
  signatureMode?: SketchBadgeMode;
  themeMode?: SketchBadgeThemeMode;
  className?: string;
}

export function SketchBadge({ storeSlug, mode, signatureMode, themeMode, className }: SketchBadgeProps) {
  // Whitelabel = no badge at all (and no wrapper box left behind).
  if ((signatureMode ?? mode ?? 'standard') === 'whitelabel') return null;
  return (
    <span data-sketch-badge="" className="inline-flex shrink-0">
      <SketchOrderSeal
        storeSlug={storeSlug}
        mode={mode}
        signatureMode={signatureMode}
        themeMode={themeMode}
        className={className}
      />
    </span>
  );
}
