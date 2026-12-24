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
// Static gallery covers mount the `variant="static"` form (Area B,
// 2026-12-15): the marketplace card is an <article> (not a button), and
// the static form is a pointer-events-none, aria-hidden span — no link,
// no button — so there is no nested interactive and no double-fire.
// TemplateMarketplaceCard overlays exactly one on its 16:10 stage
// (home strip + gallery, desktop + mobile modes).
//
// This is a thin canonical wrapper over SketchOrderSeal (mascot
// medallion + «مبني بـ Sketch Order» capsule, modes
// standard/minimal/whitelabel, light/dark themeMode, UTM ref link).
// New surfaces must import SketchBadge, never SketchOrderSeal
// directly, so the badge can never drift into per-template variants.
import { SketchOrderSeal } from './SketchOrderSeal';
import { useLanguage } from '../../i18n';
import { useStoreLanguage } from '../storefront/storeLanguage';
import type { SketchOrderSealMode, SketchOrderSealThemeMode } from './SketchOrderSeal';

export type SketchBadgeMode = SketchOrderSealMode;
export type SketchBadgeThemeMode = SketchOrderSealThemeMode;

export interface SketchBadgeProps {
  storeSlug?: string;
  mode?: SketchBadgeMode;
  signatureMode?: SketchBadgeMode;
  themeMode?: SketchBadgeThemeMode;
  className?: string;
  /** 'link' (default) = the real seal link for store footers.
   *  'static' = cover-safe miniature: same mascot + «مبني بـ Sketch
   *  Order» capsule as a non-interactive span (no <a>/<button>), sized
   *  for the template-card stage. Decorative (aria-hidden): the card
   *  itself carries the accessible name/actions. */
  variant?: 'link' | 'static';
}

export function SketchBadge({ storeSlug, mode, signatureMode, themeMode, className, variant = 'link' }: SketchBadgeProps) {
  const { lang: platformLang } = useLanguage();
  const { lang: storeLang } = useStoreLanguage();
  const sealEn = platformLang === 'en' || storeLang === 'en';
  // Whitelabel = no badge at all (and no wrapper box left behind).
  if ((signatureMode ?? mode ?? 'standard') === 'whitelabel') return null;
  if (variant === 'static') {
    const dark = themeMode === 'dark';
    return (
      <span
        data-sketch-badge="static"
        data-copy-locked
        aria-hidden="true"
        dir={sealEn ? 'ltr' : 'rtl'} className={`pointer-events-none relative inline-flex h-[20px] shrink-0 select-none items-center gap-1.5 overflow-hidden rounded-full border px-2.5 ${
          dark
            ? 'border-white/[0.16] bg-black/55 text-white shadow-[0_6px_16px_-8px_rgba(0,0,0,0.7)]'
            : 'border-[#141517]/[0.12] bg-white/90 text-[#141517] shadow-[0_6px_16px_-10px_rgba(20,21,23,0.45)]'
        } ${className ?? ''}`}
      >
        {/* In-repo transparent PNG, plain <img>: the .webp twin does
            not survive the UTF-8-only push (404 live = broken box),
            and a brand mark must never niche-fallback to a product
            photo. Same pop-out geometry as the link seal, miniature. */}
        <img
          src="/brand/sketch-order-mascot-seal.png"
          alt=""
          width={22}
          height={22}
          loading="lazy"
          decoding="async"
          draggable={false}
          style={{ width: 22, height: 22, minWidth: 22, maxWidth: 22, minHeight: 22, maxHeight: 22, objectFit: 'contain' }} className="so-seal-mascot pointer-events-none h-[22px] w-[22px] shrink-0 select-none object-contain"
        />
        <span className="shrink-0 text-[7px] font-bold leading-none opacity-70">{sealEn ? 'Built with' : 'مبني بـ'}</span>
        <span dir="ltr" className="shrink-0 text-[8.5px] font-extrabold leading-none">
          Sketch Order
        </span>
      </span>
    );
  }
  return (
    <span data-sketch-badge="" data-copy-locked className="inline-flex shrink-0">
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
