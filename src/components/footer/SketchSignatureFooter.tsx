// Sketch Order — SketchSignatureFooter (Phase 4, "Architectural Drafting
// Stamp" signature footer).
//
// 4-band footer driven 100% by semantic --ft-* custom properties (with
// light fallbacks). The host sets the tokens — TenantLiveStore sets them
// from the live colour scheme / dark flag on the footer wrapper; the
// Studio preview can set the same tokens on its preview container.
// Tokens:
//
//   --ft-bg               footer background
//   --ft-surface          pills / capsules / circular buttons
//   --ft-text             headings + primary text
//   --ft-muted            secondary text + links
//   --ft-border           hairlines + pill borders
//   --ft-accent           accent (newsletter button, focus ring)
//   --ft-brand-orange     #F97316 — reserved for the seal dot + ink underline
//   --ft-dock-clearance   bottom clearance when a floating dock is present
//   --ft-seal-glass       seal capsule glass gradient (dark calibration
//                         below overrides it under [data-theme="dark"])
//
// Rules enforced here:
//   - The WhatsApp number appears ONCE in the whole footer (Band 1 pill).
//   - No hardcoded bg-white / text-black / neon-green pills; payment
//     capsules are translucent --ft-surface.
//   - No underlines on policy links (hover shifts instead).
//   - The InstaPay -5% micro-tag renders ONLY when paymentConfig
//     .instapayDiscountPct is set — there is currently NO -5% offer in
//     code, so the tag is conditional and OFF by default.
//   - The seal capsule REPLACES the old plain-line Powered-by rule
//     (ADAPTATION 4 — Kareem's new direction).
//   - signatureMode 'whitelabel' renders null (layout stays balanced:
//     the caller keeps its own spacing).
//   - Back-to-top is an in-row pill, never fixed/absolute; it scrolls
//     scrollContainerRef when given (Studio iPhone preview / Live Preview
//     Modal container), else the window.
//   - Logical RTL/LTR properties only (ms-*/me-*/ps-*/pe-*/start-*/end-*).
//
// Motion: LazyMotion (domAnimation) + MotionConfig reducedMotion="user"
// wrap the footer; the seam + seal use minimal `m` components from
// motion/react-m. Dark calibration for the seal glass + platform dot-grid
// lives in the small <style> block below (scoped to this footer via
// [data-theme="dark"] + .ft-* classes) — no index.css change needed.
import type { ComponentType, CSSProperties, RefObject } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { ChevronUp } from 'lucide-react';
import { DraftingSeamDivider } from './DraftingSeamDivider';
import { SketchOrderSeal } from './SketchOrderSeal';
import type { SketchOrderSealMode } from './SketchOrderSeal';

export type SignatureFooterVariant = 'storefront' | 'platform';
export type SignatureFooterThemeMode = 'light' | 'dark';
export type SignatureMode = SketchOrderSealMode;

export type StorefrontFooterPage = 'home' | 'products' | 'offers' | 'bestSellers';

export interface SignatureFooterSocials {
  instagram?: string;
  facebook?: string;
  tiktok?: string;
}

export interface SignatureFooterShopLink {
  label: string;
  /** In-app storefront page (storefront variant). */
  page?: StorefrontFooterPage;
  /** Plain href (platform variant / external). */
  href?: string;
}

export interface SignatureFooterPolicyLink {
  label: string;
  href: string;
}

export interface SignatureFooterPaymentConfig {
  cod: boolean;
  instapay: boolean;
  vodafoneCash: boolean;
  /** Prepaid-discount percent shown as a micro-tag on the InstaPay
   *  capsule. Undefined = NO tag (there is currently no -5% offer). */
  instapayDiscountPct?: number;
}

export interface SignatureFooterProps {
  variant?: SignatureFooterVariant;
  themeMode?: SignatureFooterThemeMode;
  storeSlug?: string;
  storeName: string;
  logoUrl?: string;
  taglineAr?: string;
  whatsappNumber?: string;
  socials?: SignatureFooterSocials;
  shopLinks?: SignatureFooterShopLink[];
  policyLinks?: SignatureFooterPolicyLink[];
  paymentConfig?: SignatureFooterPaymentConfig;
  signatureMode?: SignatureMode;
  hasFloatingBottomDock?: boolean;
  /** Dock clearance in px (default 92). */
  dockClearancePx?: number;
  /** Scroll container for back-to-top (Studio / modal preview); falls
   *  back to window. */
  scrollContainerRef?: RefObject<HTMLElement | null>;
  /** In-app navigation for the "التسوق" links (live store setActivePage). */
  onNavigate?: (page: StorefrontFooterPage) => void;
  /** Back-to-top action; defaults to scrollContainerRef / window. */
  onBackToTop?: () => void;
  /** Newsletter signup, rendered as a strip INSIDE this footer (never a
   *  separate band above it). Shown only when the store's newsletter
   *  section is on; the live store owns the subscribed state. */
  showNewsletter?: boolean;
  newsletterTitle?: string;
  newsletterSubtitle?: string;
  newsletterSubscribed?: boolean;
  onNewsletterSubscribe?: () => void;
  className?: string;
}

// Brand icons as inline SVG (lucide-react has no brand icons).
const FacebookIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M13.5 21.5v-7.2h2.4l.4-2.9h-2.8V9.5c0-.8.3-1.4 1.5-1.4h1.4V5.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.2H8v2.9h2.5v7.2h3z" />
  </svg>
);
const InstagramIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </svg>
);
const TikTokIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
  </svg>
);

// 15px trust micro-icons (inline SVG, currentColor).
const TruckIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
    <path d="M15 18h-5" />
    <path d="M15 8h4l3 4v5a1 1 0 0 1-1 1h-2" />
    <circle cx="7" cy="18" r="2" />
    <circle cx="17" cy="18" r="2" />
  </svg>
);
const EyeIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const ChatIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
  </svg>
);
const ClockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
const GridIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="7" height="7" rx="1" />
  </svg>
);

const DEFAULT_SHOP_LINKS: SignatureFooterShopLink[] = [
  { page: 'home', label: 'الرئيسية' },
  { page: 'products', label: 'جميع المنتجات' },
  { page: 'offers', label: 'العروض الحالية' },
  { page: 'bestSellers', label: 'الأكثر مبيعاً' },
];

// Platform variant links — real hash routes only (#/templates, #/studio,
// #/portal, #/privacy all exist in App.tsx).
const PLATFORM_SHOP_LINKS: SignatureFooterShopLink[] = [
  { href: '#/templates', label: 'القوالب' },
  { href: '#/studio', label: 'أنشئ متجرك' },
  { href: '#/portal', label: 'متاجري' },
  { href: '#/templates/favorites', label: 'احببته' },
];

const DEFAULT_POLICY_LINKS: SignatureFooterPolicyLink[] = [
  { label: 'الشحن والتوصيل', href: '#/privacy' },
  { label: 'الاستبدال والاسترجاع', href: '#/privacy' },
  { label: 'الشروط والأحكام', href: '#/privacy' },
  { label: 'سياسة الخصوصية', href: '#/privacy' },
];

const PLATFORM_POLICY_LINKS: SignatureFooterPolicyLink[] = [
  { label: 'سياسة الخصوصية', href: '#/privacy' },
  { label: 'الشروط والأحكام', href: '#/privacy' },
  { label: 'الشحن والتوصيل', href: '#/privacy' },
  { label: 'الاستبدال والاسترجاع', href: '#/privacy' },
];

// Trust micro-items: storefront (delivery promises) vs platform (service
// promises — all grounded: under-15-minute delivery is the platform
// promise, the catalog is 143 templates, WhatsApp support is real).
const STOREFRONT_TRUST: Array<{ icon: ComponentType; label: string }> = [
  { icon: TruckIcon, label: 'توصيل سريع 24–48 ساعة' },
  { icon: EyeIcon, label: 'معاينة قبل الاستلام' },
  { icon: ChatIcon, label: 'دعم واتساب مباشر' },
];
const PLATFORM_TRUST: Array<{ icon: ComponentType; label: string }> = [
  { icon: ClockIcon, label: 'تسليم متجرك خلال 15 دقيقة' },
  { icon: GridIcon, label: '143 قالب جاهز' },
  { icon: ChatIcon, label: 'دعم واتساب مباشر' },
];

// Dark calibration (scoped to this footer; no index.css change):
// seal glass gradient + platform dot-grid on dark.
const FOOTER_STYLE = `
footer[data-theme="dark"] .ft-seal {
  --ft-seal-glass: linear-gradient(135deg, rgba(255,255,255,0.14), rgba(255,255,255,0.04));
}
footer[data-theme="dark"] .ft-dotgrid {
  background-image: radial-gradient(rgba(255,255,255,0.16) 1px, transparent 1px);
}
`;

export function SketchSignatureFooter({
  variant = 'storefront',
  themeMode = 'light',
  storeSlug,
  storeName,
  logoUrl,
  taglineAr,
  whatsappNumber,
  socials,
  shopLinks,
  policyLinks,
  paymentConfig,
  signatureMode = 'standard',
  hasFloatingBottomDock = false,
  dockClearancePx = 92,
  scrollContainerRef,
  onNavigate,
  onBackToTop,
  showNewsletter,
  newsletterTitle,
  newsletterSubtitle,
  newsletterSubscribed,
  onNewsletterSubscribe,
  className,
}: SignatureFooterProps) {
  // Whitelabel renders null — the caller keeps its own spacing, so the
  // layout stays balanced with no footer at all.
  if (signatureMode === 'whitelabel') return null;

  const isPlatform = variant === 'platform';
  const resolvedShopLinks = shopLinks ?? (isPlatform ? PLATFORM_SHOP_LINKS : DEFAULT_SHOP_LINKS);
  const resolvedPolicyLinks = policyLinks ?? (isPlatform ? PLATFORM_POLICY_LINKS : DEFAULT_POLICY_LINKS);
  const trustItems = isPlatform ? PLATFORM_TRUST : STOREFRONT_TRUST;
  // Platform checkout is InstaPay + Vodafone Cash (no COD on the platform
  // itself); storefront checkout offers all three.
  const resolvedPayment: SignatureFooterPaymentConfig =
    paymentConfig ?? (isPlatform
      ? { cod: false, instapay: true, vodafoneCash: true }
      : { cod: true, instapay: true, vodafoneCash: true });
  const year = new Date().getFullYear();
  const waDigits = (whatsappNumber ?? '').replace(/\D/g, '').replace(/^0/, '20');
  const socialEntries = (
    [
      { key: 'instagram', label: 'انستجرام', href: socials?.instagram, Icon: InstagramIcon },
      { key: 'facebook', label: 'فيسبوك', href: socials?.facebook, Icon: FacebookIcon },
      { key: 'tiktok', label: 'تيك توك', href: socials?.tiktok, Icon: TikTokIcon },
    ] as const
  ).filter((s) => !!s.href);

  const handleBackToTop = () => {
    if (onBackToTop) {
      onBackToTop();
      return;
    }
    const container = scrollContainerRef?.current;
    if (container) container.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <footer
          role="contentinfo"
          data-theme={themeMode}
          data-footer-variant={variant}
          className={`store-footer reveal relative overflow-hidden ${className ?? ''}`}
          style={
            {
              backgroundColor: 'var(--ft-bg, #FFFFFF)',
              color: 'var(--ft-text, #111111)',
              '--ft-dock-clearance': `${dockClearancePx}px`,
              // Bottom padding clears a floating dock / pinned cart bar
              // when present, else a plain 28px + safe-area inset.
              paddingBottom: hasFloatingBottomDock
                ? 'calc(var(--ft-dock-clearance, 92px) + env(safe-area-inset-bottom))'
                : 'calc(28px + env(safe-area-inset-bottom))',
            } as CSSProperties
          }
        >
          <style>{FOOTER_STYLE}</style>

          {/* Platform variant overlays the dot-grid (radial 20x20) fading
              into the solid top hairline. */}
          {isPlatform && (
            <div
              aria-hidden="true"
              className="ft-dotgrid pointer-events-none absolute inset-x-0 top-0 h-28"
              style={{
                backgroundImage: 'radial-gradient(rgba(15,23,42,0.14) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
                maskImage: 'linear-gradient(to bottom, black, transparent)',
                WebkitMaskImage: 'linear-gradient(to bottom, black, transparent)',
              }}
            />
          )}

          <div className="relative mx-auto max-w-7xl px-5 pt-10 md:px-10">
            {/* Top seam — hairline + crosshairs + animated micro-wave. */}
            <DraftingSeamDivider />

            {/* Newsletter strip — part of this footer, not a band above
                it. Same copy/state contract as the old forms. */}
            {showNewsletter && (
              <div className="border-b border-[var(--ft-border,rgba(15,23,42,0.12))] pb-6 pt-6 text-center">
                <p className="text-base font-extrabold">{newsletterTitle ?? 'اشترك واحصل على خصم 10%'}</p>
                <p className="mt-1 text-xs font-bold text-[var(--ft-muted,rgba(17,17,17,0.6))]">
                  {newsletterSubtitle ?? 'اشترك ليصلك جديد المتجر والخصومات'}
                </p>
                {newsletterSubscribed ? (
                  <p className="mt-3 text-sm font-black">تم الاشتراك بنجاح — أهلاً بيك في نشرة المتجر ✓</p>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onNewsletterSubscribe?.();
                    }}
                    className="mx-auto mt-3 flex max-w-md items-center gap-2"
                  >
                    <input
                      type="email"
                      required
                      placeholder="Email"
                      dir="ltr"
                      aria-label="البريد الإلكتروني للنشرة"
                      className="min-w-0 flex-1 rounded-full border border-[var(--ft-border,rgba(15,23,42,0.12))] bg-[var(--ft-surface,rgba(15,23,42,0.05))] px-4 py-2.5 text-sm font-bold outline-none focus-visible:outline-2 focus-visible:outline-[var(--ft-accent,#D9722B)]"
                    />
                    <button
                      type="submit"
                      className="shrink-0 rounded-full bg-[var(--ft-accent,#D9722B)] px-5 py-2.5 text-xs font-black text-white"
                    >
                      اشترك
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Band 1 — brand + unified contact row. */}
            <div className="border-b border-[var(--ft-border,rgba(15,23,42,0.12))] pb-8 pt-6">
              {logoUrl ? (
                <img src={logoUrl} alt={storeName} className="max-h-9 w-auto object-contain" />
              ) : (
                <p className="text-xl font-extrabold leading-tight md:text-2xl">{storeName}</p>
              )}
              {taglineAr && (
                <p className="mt-1.5 line-clamp-2 max-w-sm text-[13px] leading-relaxed text-[var(--ft-muted,rgba(17,17,17,0.6))]">
                  {taglineAr}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                {waDigits ? (
                  <a
                    href={`https://wa.me/${waDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="تواصل واتساب"
                    className="flex h-9 items-center gap-2 rounded-full border border-[var(--ft-border,rgba(15,23,42,0.12))] bg-[var(--ft-surface,rgba(15,23,42,0.05))] px-3.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent,#D9722B)]"
                  >
                    <span className="relative flex h-[7px] w-[7px] shrink-0">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-60" />
                      <span className="relative inline-flex h-[7px] w-[7px] rounded-full bg-[#22C55E]" />
                    </span>
                    <span className="shrink-0">واتساب مباشر</span>
                    {/* The phone number appears ONCE in the whole footer — here. */}
                    <span dir="ltr" className="tabular-nums">{whatsappNumber}</span>
                  </a>
                ) : (
                  <span />
                )}
                {socialEntries.length > 0 && (
                  <div className="flex shrink-0 items-center gap-2">
                    {socialEntries.map(({ key, label, href, Icon }) => (
                      <a
                        key={key}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={label}
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--ft-border,rgba(15,23,42,0.12))] bg-[var(--ft-surface,rgba(15,23,42,0.05))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent,#D9722B)]"
                      >
                        <Icon className="h-[18px] w-[18px]" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Band 2 — link grid + trust column. */}
            <nav aria-label="روابط المتجر" className="grid grid-cols-2 gap-x-8 gap-y-7 border-b border-[var(--ft-border,rgba(15,23,42,0.12))] py-8 md:grid-cols-3">
              <div className="space-y-2.5">
                <p className="text-sm font-extrabold">{isPlatform ? 'المنصة' : 'التسوق والأقسام'}</p>
                {resolvedShopLinks.slice(0, 5).map((link) =>
                  link.page && onNavigate ? (
                    <button
                      key={link.label}
                      type="button"
                      onClick={() => onNavigate(link.page!)}
                      className="block text-start text-[13px] font-bold text-[var(--ft-muted,rgba(17,17,17,0.6))] transition-all hover:ltr:translate-x-1 hover:rtl:-translate-x-1 hover:text-[var(--ft-text,#111111)] focus-visible:outline-2 focus-visible:outline-[var(--ft-accent,#D9722B)]"
                    >
                      {link.label}
                    </button>
                  ) : (
                    <a
                      key={link.label}
                      href={link.href ?? '#/privacy'}
                      className="block text-start text-[13px] font-bold text-[var(--ft-muted,rgba(17,17,17,0.6))] transition-all hover:ltr:translate-x-1 hover:rtl:-translate-x-1 hover:text-[var(--ft-text,#111111)] focus-visible:outline-2 focus-visible:outline-[var(--ft-accent,#D9722B)]"
                    >
                      {link.label}
                    </a>
                  ),
                )}
              </div>
              <div className="space-y-2.5">
                <p className="text-sm font-extrabold">خدمة العملاء والسياسات</p>
                {resolvedPolicyLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    className="block text-start text-[13px] font-bold text-[var(--ft-muted,rgba(17,17,17,0.6))] transition-all hover:ltr:translate-x-1 hover:rtl:-translate-x-1 hover:text-[var(--ft-text,#111111)] focus-visible:outline-2 focus-visible:outline-[var(--ft-accent,#D9722B)]"
                  >
                    {link.label}
                  </a>
                ))}
              </div>
              <div className="col-span-2 space-y-2.5 md:col-span-1">
                <p className="text-sm font-extrabold">{isPlatform ? 'لماذا Sketch Order' : 'الضمان والتوصيل'}</p>
                {trustItems.map(({ icon: Icon, label }) => (
                  <p key={label} className="flex items-center gap-2 text-[13px] font-bold text-[var(--ft-muted,rgba(17,17,17,0.6))]">
                    <span className="shrink-0 text-[var(--ft-accent,#D9722B)]">
                      <Icon />
                    </span>
                    {label}
                  </p>
                ))}
              </div>
            </nav>

            {/* Band 3 — payment capsules (translucent --ft-surface). The
                InstaPay -5% micro-tag renders ONLY when the store's payment
                config enables a prepaid discount (instapayDiscountPct) —
                no such offer exists in code today, so it is off by default. */}
            <div className="flex flex-col gap-3 border-b border-[var(--ft-border,rgba(15,23,42,0.12))] py-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] font-extrabold">طرق الدفع المتاحة:</p>
              <div className="flex flex-wrap items-center gap-2">
                {resolvedPayment.instapay && (
                  <span className="flex h-7 items-center gap-1.5 rounded-lg border border-[var(--ft-border,rgba(15,23,42,0.12))] bg-[var(--ft-surface,rgba(15,23,42,0.05))] px-3 text-[11.5px] font-semibold">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--ft-accent,#D9722B)]" />
                    <span dir="ltr">InstaPay</span>
                    {resolvedPayment.instapayDiscountPct != null && resolvedPayment.instapayDiscountPct > 0 && (
                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                        -{resolvedPayment.instapayDiscountPct}%
                      </span>
                    )}
                  </span>
                )}
                {resolvedPayment.vodafoneCash && (
                  <span className="flex h-7 items-center rounded-lg border border-[var(--ft-border,rgba(15,23,42,0.12))] bg-[var(--ft-surface,rgba(15,23,42,0.05))] px-3 text-[11.5px] font-semibold">
                    <span dir="ltr">Vodafone Cash</span>
                  </span>
                )}
                {resolvedPayment.cod && (
                  <span className="flex h-7 items-center rounded-lg border border-[var(--ft-border,rgba(15,23,42,0.12))] bg-[var(--ft-surface,rgba(15,23,42,0.05))] px-3 text-[11.5px] font-semibold">
                    الدفع عند الاستلام
                  </span>
                )}
              </div>
            </div>

            {/* Band 4 — copyright + seal + back-to-top. Mobile <640px:
                top row copyright + back-to-top (justify-between), bottom
                row centered seal (40px touch height, border-t, pt-3).
                Desktop: one row, seal centered. */}
            <div className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center justify-between gap-4 sm:contents">
                <p className="min-w-0 text-[11.5px] font-bold tabular-nums text-[var(--ft-muted,rgba(17,17,17,0.6))] sm:order-1">
                  © {year} {storeName}. جميع الحقوق محفوظة.
                </p>
                <button
                  type="button"
                  onClick={handleBackToTop}
                  aria-label="العودة للأعلى"
                  className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--ft-border,rgba(15,23,42,0.12))] bg-[var(--ft-surface,rgba(15,23,42,0.05))] px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent,#D9722B)] sm:order-3"
                >
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  <span>للأعلى</span>
                </button>
              </div>
              <div className="flex justify-center border-t border-[var(--ft-border,rgba(15,23,42,0.12))] pt-3 sm:order-2 sm:mx-auto sm:border-0 sm:pt-0">
                <SketchOrderSeal storeSlug={isPlatform ? undefined : storeSlug} mode={signatureMode} />
              </div>
            </div>
          </div>
        </footer>
      </MotionConfig>
    </LazyMotion>
  );
}
