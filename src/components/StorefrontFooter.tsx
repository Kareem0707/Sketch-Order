// Sketch Order — StorefrontFooter (Phase 4: REPLACED by a thin adapter).
//
// The old 4-band implementation lived here (worker B's unification). Phase 4
// replaces it with the <SketchSignatureFooter /> system in
// src/components/footer/ — this file now only adapts the old
// StorefrontFooterProps contract onto it, so the single live-store caller
// (TenantLiveStore) and any other importer keep working unchanged.
//
// Mapping notes:
//   - instapayTag ("-5%") parses to paymentConfig.instapayDiscountPct —
//     the tag renders ONLY when a discount percent is actually set.
//   - governorate is accepted but NOT forwarded: the signature spec's
//     Band 2 col 3 is the trust column (delivery / inspection / WhatsApp
//     support), which replaces the old desktop-only "عن المتجر" blurb.
//   - The old plain-line Powered-by is gone by design (ADAPTATION 4):
//     the seal capsule in Band 4 replaces it.
import { SketchSignatureFooter } from './footer/SketchSignatureFooter';
import type { FooterAxisValue, FooterStyle, SignatureFooterProps } from './footer/SketchSignatureFooter';

export type StorefrontFooterPage = 'home' | 'products' | 'offers' | 'bestSellers';

export interface StorefrontFooterProps {
  storeName: string;
  storeSlug?: string;
  /** Live stores only — see SketchSignatureFooter. */
  enableAbuseReport?: boolean;
  templateSlug?: string | null;
  niche?: string | null;
  category?: string | null;
  logoUrl?: string;
  showStoreName?: boolean;
  tagline?: string;
  /** Configured merchant number (store.ownerPhone || storeConfig.whatsappNumber). */
  whatsappNumber?: string;
  /** Accepted for compatibility; not rendered by the signature footer
   *  (Band 2 col 3 is the trust column now). */
  governorate?: string;
  /** Optional tag on the InstaPay capsule (e.g. "-5%"). No offer = no tag. */
  instapayTag?: string;
  className?: string;
  /** In-app navigation for the "التسوق" links (setActivePage in the live store). */
  onNavigate?: (page: StorefrontFooterPage) => void;
  /** Back-to-top action; defaults to window.scrollTo({ top: 0 }). */
  onBackToTop?: () => void;
  /** One of the 10 footer styles / 42-layout footer-axis value. */
  footerStyle?: FooterStyle | FooterAxisValue;
  /** Explicit mobile flag from a preview host; undefined = container width decides. */
  isMobileView?: boolean;
  /** Floating bottom bar / cart pill renders over the page bottom:
   *  footer carries 108px + safe-area clearance (M4). */
  hasFloatingBottomDock?: boolean;
}

export function StorefrontFooter({
  storeName,
  storeSlug,
  enableAbuseReport,
  templateSlug,
  niche,
  category,
  logoUrl,
  showStoreName,
  tagline,
  whatsappNumber,
  instapayTag,
  className,
  onNavigate,
  onBackToTop,
  footerStyle,
  isMobileView,
  hasFloatingBottomDock,
}: StorefrontFooterProps) {
  const discountPct = (() => {
    if (!instapayTag) return undefined;
    const m = instapayTag.match(/(\d+(?:\.\d+)?)\s*%/);
    return m ? Number(m[1]) : undefined;
  })();

  const props: SignatureFooterProps = {
    variant: 'storefront',
    storeSlug,
    enableAbuseReport,
    templateSlug,
    niche,
    category,
    logoUrl,
    showStoreName,
    storeName,
    taglineAr: tagline,
    whatsappNumber,
    paymentConfig: { cod: true, instapay: true, vodafoneCash: true, instapayDiscountPct: discountPct },
    signatureMode: 'standard',
    onNavigate,
    onBackToTop,
    className,
    footerStyle,
    isMobileView,
    hasFloatingBottomDock,
  };
  return <SketchSignatureFooter {...props} />;
}
