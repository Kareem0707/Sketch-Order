// Sketch Order — SketchSignatureFooter (Phase 4 signature footer +
// 2026-12-12 stabilization Fix 1 + Fix 2).
//
// Fix 1 (mobile layout corruption): the footer used viewport breakpoints
// (sm:/md:), so inside the 390px Studio/modal preview on a 1440px host it
// rendered the desktop 3-column grid squeezed into the phone frame, the
// copyright squeezed vertically and the seal collided with back-to-top.
// The footer now (a) wraps itself in a named @container/store so every
// responsive class keys off the RENDER width, never the host viewport,
// and (b) accepts an explicit isMobileView boolean (Studio/modal pass
// deviceMode !== 'desktop'; live store leaves it undefined and the
// container queries decide, mobile below 1024px container width).
// Mobile contract: link grid grid-cols-2 (التسوق | خدمة العملاء) with the
// trust strip col-span-2 as stacked compact pills — never 3 cramped
// columns; payment strip flex-col items-start with wrapping badges;
// legal/seal in TWO rows (Row A: © year storeName + ↑ للأعلى pill,
// Row B: centered SketchOrderSeal behind a border-t). Desktop >=1024px
// container: clean 3/4-column horizontal layout, one legal row.
//
// Fix 2 (10 footer styles live from Studio الهيكل -> الفوتر): the 42-layout
// footer axis was intentionally ignored since Phase 4 deleted the old
// variant blocks, so changing الفوتر in Studio never changed the preview.
// footerStyle now selects one of 10 structurally distinct layouts. The
// Studio axis values map: minimal->simple, trust->trust-bar,
// newsletter->newsletter, social->social-focus, links-columns->
// multi-columns, wordmark->brand-statement, contact->hours-location,
// big-cta->big-cta, payment->payments-focus, dark->dark-contrast.
// Every style keeps the SketchOrderSeal + isMobileView behaviour.
// No footerStyle (platform / legacy callers) = the signature layout.
//
// Tokens (--ft-*) are set by the host; dark-contrast overrides them
// locally to forced obsidian regardless of storefront theme.
// Rules kept: WhatsApp number appears once (contact pill / hours /
// social pill — never duplicated inside one style), no invented social
// handles (pills without a real href render as plain pills), InstaPay
// discount tag only when instapayDiscountPct is actually set,
// signatureMode 'whitelabel' renders null, logical RTL/LTR properties.
import { useState, type ComponentType, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { ChevronUp, Flag } from 'lucide-react';
import { useStoreLanguage } from '../storefront/storeLanguage';
import { safeUrl } from '../../utils/safe-url';
import { BrandLogoMark } from '../storefront/BrandLogoMark';
import { DraftingSeamDivider } from './DraftingSeamDivider';
import { SketchBadge } from './SketchBadge';
import { ReportAbuseModal } from '../storefront/ReportAbuseModal';
import type { SketchOrderSealMode } from './SketchOrderSeal';

export type SignatureFooterVariant = 'storefront' | 'platform';
export type SignatureFooterThemeMode = 'light' | 'dark';
export type SignatureMode = SketchOrderSealMode;

export type StorefrontFooterPage = 'home' | 'products' | 'offers' | 'bestSellers';

/** The 10 Studio footer styles (canonical names). */
export type FooterStyle =
  | 'simple'
  | 'trust-bar'
  | 'newsletter'
  | 'social-focus'
  | 'multi-columns'
  | 'brand-statement'
  | 'hours-location'
  | 'big-cta'
  | 'payments-focus'
  | 'dark-contrast';

/** 42-layout footer-axis values accepted as aliases of FooterStyle. */
export type FooterAxisValue =
  | 'minimal'
  | 'trust'
  | 'newsletter'
  | 'social'
  | 'links-columns'
  | 'wordmark'
  | 'contact'
  | 'big-cta'
  | 'payment'
  | 'dark';

const FOOTER_STYLE_FOR_AXIS: Record<string, FooterStyle> = {
  minimal: 'simple',
  simple: 'simple',
  trust: 'trust-bar',
  'trust-bar': 'trust-bar',
  newsletter: 'newsletter',
  social: 'social-focus',
  'social-focus': 'social-focus',
  'links-columns': 'multi-columns',
  'multi-columns': 'multi-columns',
  wordmark: 'brand-statement',
  'brand-statement': 'brand-statement',
  contact: 'hours-location',
  'hours-location': 'hours-location',
  'big-cta': 'big-cta',
  payment: 'payments-focus',
  'payments-focus': 'payments-focus',
  dark: 'dark-contrast',
  'dark-contrast': 'dark-contrast',
};

export function normalizeFooterStyle(
  value: FooterStyle | FooterAxisValue | string | undefined,
): FooterStyle | undefined {
  if (!value) return undefined;
  return FOOTER_STYLE_FOR_AXIS[value];
}

export interface SignatureFooterSocials {
  instagram?: string;
  facebook?: string;
  tiktok?: string;
}

export interface SignatureFooterShopLink {
  label: string;
  page?: StorefrontFooterPage;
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
   *  capsule. Undefined = NO tag (no -5% offer is confirmed in code). */
  instapayDiscountPct?: number;
}

export interface SignatureFooterProps {
  variant?: SignatureFooterVariant;
  themeMode?: SignatureFooterThemeMode;
  storeSlug?: string;
  /** Module 4 brand emblem resolution (never a single-letter circle). */
  templateSlug?: string | null;
  niche?: string | null;
  category?: string | null;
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
  dockClearancePx?: number;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  onNavigate?: (page: StorefrontFooterPage) => void;
  onBackToTop?: () => void;
  showNewsletter?: boolean;
  newsletterTitle?: string;
  newsletterSubtitle?: string;
  newsletterSubscribed?: boolean;
  onNewsletterSubscribe?: () => void;
  /** Real newsletter promo code to display; undefined = default
   *  AHLAN10 (storefront), null = promo disabled (no % promise). */
  newsletterPromoCode?: string | null;
  newsletterPromoPercent?: number;
  className?: string;
  /** One of the 10 footer styles, or a 42-layout footer-axis value.
   *  Undefined = signature layout (platform / legacy callers). */
  footerStyle?: FooterStyle | FooterAxisValue;
  /** Module 3: show «إبلاغ عن مخالفة» + report modal. Opt-in —
   *  ONLY the live store passes true; Studio/demo previews never
   *  offer reporting a store that does not exist yet. */
  enableAbuseReport?: boolean;
  /** Explicit mobile flag from the host preview (Studio/modal device
   *  mode). Undefined = container queries decide from render width
   *  (live store: mobile below 1024px, desktop at/above). */
  isMobileView?: boolean;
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
const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.3Z" />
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
const ShieldIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10Z" />
    <path d="m9 11.5 2 2 4-4" />
  </svg>
);
const PinIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);
const SwapIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m17 3 4 4-4 4" />
    <path d="M21 7H8a4 4 0 0 0-4 4" />
    <path d="m7 21-4-4 4-4" />
    <path d="M3 17h13a4 4 0 0 0 4-4" />
  </svg>
);

const DEFAULT_SHOP_LINKS: SignatureFooterShopLink[] = [
  { page: 'home', label: 'الرئيسية' },
  { page: 'products', label: 'جميع المنتجات' },
  { page: 'offers', label: 'العروض الحالية' },
  { page: 'bestSellers', label: 'الأكثر مبيعاً' },
];

const PLATFORM_SHOP_LINKS: SignatureFooterShopLink[] = [
  { href: '#/templates', label: 'القوالب' },
  { href: '#/studio', label: 'أنشئ متجرك' },
  { href: '#/portal', label: 'متاجري' },
  { href: '#/templates/favorites', label: 'احببته' },
];

const DEFAULT_POLICY_LINKS: SignatureFooterPolicyLink[] = [
  { label: 'الشحن والتوصيل', href: '#/privacy' },
  { label: 'الاستبدال والاسترجاع', href: '#/privacy' },
  { label: 'الشروط والأحكام', href: '#/terms' },
  { label: 'سياسة الخصوصية', href: '#/privacy' },
];

const PLATFORM_POLICY_LINKS: SignatureFooterPolicyLink[] = [
  { label: 'سياسة الخصوصية', href: '#/privacy' },
  { label: 'الشروط والأحكام', href: '#/terms' },
  { label: 'الشحن والتوصيل', href: '#/privacy' },
  { label: 'الاستبدال والاسترجاع', href: '#/privacy' },
];

const STOREFRONT_TRUST: Array<{ icon: ComponentType; label: string }> = [
  { icon: TruckIcon, label: 'توصيل سريع 24–48 ساعة' },
  { icon: EyeIcon, label: 'معاينة قبل الاستلام' },
  { icon: ChatIcon, label: 'دعم واتساب مباشر' },
];
const PLATFORM_TRUST: Array<{ icon: ComponentType; label: string }> = [
  { icon: ClockIcon, label: 'تسليم متجرك خلال 15 دقيقة' },
  { icon: GridIcon, label: 'قوالب متاجر جاهزة' },
  { icon: ChatIcon, label: 'دعم واتساب مباشر' },
];

// trust-bar style cards (spec copy).
const TRUST_BAR_CARDS: Array<{ icon: ComponentType; title: string; sub: string }> = [
  { icon: TruckIcon, title: 'شحن سريع', sub: 'توصيل خلال 24–48 ساعة' },
  { icon: EyeIcon, title: 'معاينة قبل الاستلام', sub: 'شوف طلبك قبل ما تدفع' },
  { icon: ShieldIcon, title: 'دفع آمن', sub: 'عند الاستلام أو إلكتروني' },
];

const FOOTER_STYLE_CSS = `
footer[data-theme="dark"] .ft-seal {
  --ft-seal-glass: linear-gradient(135deg, rgba(255,255,255,0.14), rgba(255,255,255,0.04));
}
footer[data-theme="dark"] .ft-dotgrid {
  background-image: radial-gradient(rgba(255,255,255,0.16) 1px, transparent 1px);
}
/* Fix 1 desktop overrides: literal CSS (Tailwind cannot scan dynamically
   built @5xl/store: class names). Applies when the @container/store
   render width is >=1024px and mobile is not forced, or whenever the
   host forces desktop (isMobileView === false, 1280px preview frame). */
@container store (min-width: 64rem) {
  footer:not(.ft-force-mobile) .ft-brandname { font-size: 1.5rem; }
  footer:not(.ft-force-mobile) .ft-linkgrid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: 2rem; row-gap: 1.75rem; }
  footer:not(.ft-force-mobile) .ft-linkgrid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); column-gap: 2rem; row-gap: 1.75rem; }
  footer:not(.ft-force-mobile) .ft-span-full { grid-column: span 1 / span 1; }
  footer:not(.ft-force-mobile) .ft-trustlist { gap: 0.625rem; }
  footer:not(.ft-force-mobile) .ft-trustpill { width: auto; border: 0; background: transparent; padding: 0; }
  footer:not(.ft-force-mobile) .ft-paystrip { flex-direction: row; align-items: center; justify-content: space-between; gap: 0.75rem; }
  footer:not(.ft-force-mobile) .ft-newscard { padding: 2rem; }
  footer:not(.ft-force-mobile) .ft-newsform { flex-direction: row; align-items: center; }
  footer:not(.ft-force-mobile) .ft-legal { flex-direction: row; align-items: center; justify-content: space-between; gap: 1rem; }
  footer:not(.ft-force-mobile) .ft-legal-a { display: contents; }
  footer:not(.ft-force-mobile) .ft-copy { order: 1; }
  footer:not(.ft-force-mobile) .ft-top { order: 3; }
  footer:not(.ft-force-mobile) .ft-sealrow { order: 2; margin: 0 auto; width: auto; border-top: 0; padding-top: 0; }
  footer:not(.ft-force-mobile) .ft-trustcards { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
  footer:not(.ft-force-mobile) .ft-trustcard { flex-direction: column; text-align: center; }
  footer:not(.ft-force-mobile) .ft-socialgrid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.75rem; }
  footer:not(.ft-force-mobile) .ft-watermark { font-size: 3.75rem; }
  footer:not(.ft-force-mobile) .ft-infocard { flex-direction: row; align-items: center; justify-content: space-between; gap: 1.5rem; }
  footer:not(.ft-force-mobile) .ft-ctacard { padding-top: 3rem; padding-bottom: 3rem; }
  footer:not(.ft-force-mobile) .ft-ctatitle { font-size: 2.25rem; }
  footer:not(.ft-force-mobile) .ft-paycards { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.75rem; }
  footer:not(.ft-force-mobile) .ft-inner { padding-inline: 2.5rem; }
}
footer.ft-force-desktop .ft-brandname { font-size: 1.5rem; }
footer.ft-force-desktop .ft-linkgrid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: 2rem; row-gap: 1.75rem; }
footer.ft-force-desktop .ft-linkgrid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); column-gap: 2rem; row-gap: 1.75rem; }
footer.ft-force-desktop .ft-span-full { grid-column: span 1 / span 1; }
footer.ft-force-desktop .ft-trustlist { gap: 0.625rem; }
footer.ft-force-desktop .ft-trustpill { width: auto; border: 0; background: transparent; padding: 0; }
footer.ft-force-desktop .ft-paystrip { flex-direction: row; align-items: center; justify-content: space-between; gap: 0.75rem; }
footer.ft-force-desktop .ft-newscard { padding: 2rem; }
footer.ft-force-desktop .ft-newsform { flex-direction: row; align-items: center; }
footer.ft-force-desktop .ft-legal { flex-direction: row; align-items: center; justify-content: space-between; gap: 1rem; }
footer.ft-force-desktop .ft-legal-a { display: contents; }
footer.ft-force-desktop .ft-copy { order: 1; }
footer.ft-force-desktop .ft-top { order: 3; }
footer.ft-force-desktop .ft-sealrow { order: 2; margin: 0 auto; width: auto; border-top: 0; padding-top: 0; }
footer.ft-force-desktop .ft-trustcards { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
footer.ft-force-desktop .ft-trustcard { flex-direction: column; text-align: center; }
footer.ft-force-desktop .ft-socialgrid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.75rem; }
footer.ft-force-desktop .ft-watermark { font-size: 3.75rem; }
footer.ft-force-desktop .ft-infocard { flex-direction: row; align-items: center; justify-content: space-between; gap: 1.5rem; }
footer.ft-force-desktop .ft-ctacard { padding-top: 3rem; padding-bottom: 3rem; }
footer.ft-force-desktop .ft-ctatitle { font-size: 2.25rem; }
footer.ft-force-desktop .ft-paycards { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.75rem; }
footer.ft-force-desktop .ft-inner { padding-inline: 2.5rem; }
`;

const BORDER = 'border-[var(--ft-border,rgba(15,23,42,0.12))]';
const SURFACE = 'bg-[var(--ft-surface,rgba(15,23,42,0.05))]';
const MUTED = 'text-[var(--ft-muted,rgba(17,17,17,0.6))]';
const ACCENT = 'text-[var(--ft-accent,#D9722B)]';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent,#D9722B)]';

export function SketchSignatureFooter({
  variant = 'storefront',
  themeMode = 'light',
  storeSlug,
  templateSlug,
  niche,
  category,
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
  dockClearancePx = 108,
  scrollContainerRef,
  onNavigate,
  onBackToTop,
  showNewsletter,
  newsletterTitle,
  newsletterSubtitle,
  newsletterSubscribed,
  onNewsletterSubscribe,
  newsletterPromoCode,
  newsletterPromoPercent = 10,
  className,
  footerStyle,
  isMobileView,
  enableAbuseReport = false,
}: SignatureFooterProps) {
  // Storefront variant follows the store language (ar|en); the platform
  // footer keeps its Arabic copy regardless (ft = identity there).
  const { st } = useStoreLanguage();
  const [abuseReportOpen, setAbuseReportOpen] = useState(false);
  const ft = variant === 'platform' ? (x: string) => x : st;
  if (signatureMode === 'whitelabel') return null;

  const isPlatform = variant === 'platform';
  const style = isPlatform ? undefined : normalizeFooterStyle(footerStyle);
  const darkContrast = style === 'dark-contrast';
  const resolvedTheme: SignatureFooterThemeMode = darkContrast ? 'dark' : themeMode;
  const resolvedShopLinks = shopLinks ?? (isPlatform ? PLATFORM_SHOP_LINKS : DEFAULT_SHOP_LINKS);
  const resolvedPolicyLinks = policyLinks ?? (isPlatform ? PLATFORM_POLICY_LINKS : DEFAULT_POLICY_LINKS);
  const trustItems = isPlatform ? PLATFORM_TRUST : STOREFRONT_TRUST;
  const resolvedPayment: SignatureFooterPaymentConfig =
    paymentConfig ?? (isPlatform
      ? { cod: false, instapay: true, vodafoneCash: true }
      : { cod: true, instapay: true, vodafoneCash: true });
  const year = new Date().getFullYear();
  // Module 4: bespoke emblem beside the brand name (custom logo wins).
  const brandMark = (size: number) => (
    <BrandLogoMark
      templateSlug={templateSlug ?? storeSlug ?? (isPlatform ? 'sketch-order' : null)}
      niche={niche}
      category={category}
      storeName={storeName}
      customLogoUrl={logoUrl}
      size={size}
      background="var(--ft-accent,#D9722B)"
      color="#FFFFFF"
    />
  );
  const waDigits = (whatsappNumber ?? '').replace(/\D/g, '').replace(/^0/, '20');
  const socialEntries = (
    [
      { key: 'instagram', label: ft('انستجرام'), href: safeUrl(socials?.instagram) || undefined, Icon: InstagramIcon },
      { key: 'facebook', label: ft('فيسبوك'), href: safeUrl(socials?.facebook) || undefined, Icon: FacebookIcon },
      { key: 'tiktok', label: ft('تيك توك'), href: safeUrl(socials?.tiktok) || undefined, Icon: TikTokIcon },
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

  // --- Fix 1 layout switches ---------------------------------------------
  // isMobileView === true  -> mobile classes only (390px preview frame).
  // isMobileView === false -> desktop classes only (1280px preview frame).
  // undefined (live store) -> mobile base + @5xl/store (1024px container)
  // desktop overrides. No viewport breakpoint anywhere in this footer.
  const mob = isMobileView === true;
  const desk = isMobileView === false;

  const linkCls = `block text-start text-[13px] font-bold ${MUTED} transition-all hover:ltr:translate-x-1 hover:rtl:-translate-x-1 hover:text-[var(--ft-text,#111111)] ${FOCUS}`;

  const renderShopLink = (link: SignatureFooterShopLink): ReactNode =>
    link.page && onNavigate ? (
      <button key={ft(link.label)} type="button" onClick={() => onNavigate(link.page!)} className={linkCls}>
        {ft(link.label)}
      </button>
    ) : (
      <a key={ft(link.label)} href={link.href ?? '#/privacy'} className={linkCls}>
        {ft(link.label)}
      </a>
    );

  const whatsappPill: ReactNode = waDigits ? (
    <a
      href={`https://wa.me/${waDigits}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ft('تواصل واتساب')}
      className={`flex h-9 w-fit max-w-full items-center gap-2 rounded-full border ${BORDER} ${SURFACE} px-3.5 text-xs font-semibold ${FOCUS}`}
    >
      <span className="relative flex h-[7px] w-[7px] shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex h-[7px] w-[7px] rounded-full bg-[#22C55E]" />
      </span>
      <span className="shrink-0">{ft('واتساب مباشر')}</span>
      {/* The phone number appears ONCE in the whole footer — here. */}
      <span dir="ltr" className="tabular-nums">{whatsappNumber}</span>
    </a>
  ) : null;

  const socialCircles: ReactNode =
    socialEntries.length > 0 ? (
      <div className="flex shrink-0 items-center gap-2">
        {socialEntries.map(({ key, label, href, Icon }) => (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ft(label)}
            className={`flex h-9 w-9 items-center justify-center rounded-full border ${BORDER} ${SURFACE} ${FOCUS}`}
          >
            <Icon className="h-[18px] w-[18px]" />
          </a>
        ))}
      </div>
    ) : null;

  const brandBand = (withContactRow = true): ReactNode => (
    <div className={`border-b ${BORDER} pb-8 pt-6`}>
      {<span className="flex items-center gap-2.5">{brandMark(36)}<span className="ft-brandname text-xl font-extrabold leading-tight">{storeName}</span></span>}
      {taglineAr && (
        <p className={`mt-1.5 line-clamp-2 max-w-sm text-[13px] leading-relaxed ${MUTED}`}>{taglineAr}</p>
      )}
      {withContactRow && (whatsappPill || socialCircles) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          {whatsappPill ?? <span />}
          {socialCircles}
        </div>
      )}
    </div>
  );

  // Link directory: mobile 2 cols (التسوق | خدمة العملاء) + trust strip
  // col-span-2 stacked pills; desktop 3 cols (signature) or 4 cols
  // (multi-columns / dark-contrast, 4th = contact).
  const linkDirectory = (withContact: boolean): ReactNode => (
    <nav
      aria-label={ft('روابط المتجر')}
      data-footer-links
      className={`grid grid-cols-2 gap-x-5 gap-y-6 ${withContact ? 'ft-linkgrid-4' : 'ft-linkgrid-3'} border-b ${BORDER} py-8`}
    >
      <div className="min-w-0 space-y-2.5">
        <p className="text-sm font-extrabold">{isPlatform ? ft('المنصة') : ft('التسوق')}</p>
        {resolvedShopLinks.slice(0, 5).map(renderShopLink)}
      </div>
      <div className="min-w-0 space-y-2.5">
        <p className="text-sm font-extrabold">{ft('خدمة العملاء')}</p>
        {resolvedPolicyLinks.map((link) => (
          <a key={ft(link.label)} href={link.href} className={linkCls}>
            {ft(link.label)}
          </a>
        ))}
      </div>
      <div className="ft-span-full col-span-2 min-w-0 space-y-2.5" data-footer-trust>
        <p className="text-sm font-extrabold">{isPlatform ? 'لماذا Sketch Order' : ft('الضمان والتوصيل')}</p>
        <div className="ft-trustlist flex flex-col gap-2">
          {trustItems.map(({ icon: Icon, label }) => (
            <p
              key={ft(label)}
              className={`ft-trustpill flex w-full items-center gap-2 rounded-full border ${BORDER} ${SURFACE} px-3.5 py-2 text-[13px] font-bold ${MUTED}`}
            >
              <span className={`shrink-0 ${ACCENT}`}>
                <Icon />
              </span>
              {ft(label)}
            </p>
          ))}
        </div>
      </div>
      {withContact && (
        <div className="ft-span-full col-span-2 min-w-0 space-y-3" data-footer-contact>
          <p className="text-sm font-extrabold">{ft('تواصل معنا')}</p>
          {whatsappPill}
          {socialCircles}
        </div>
      )}
    </nav>
  );

  const paymentBadges: ReactNode = (
    <div className="flex flex-wrap items-center gap-2" data-footer-payments>
      {resolvedPayment.instapay && (
        <span className={`flex h-7 items-center gap-1.5 rounded-lg border ${BORDER} ${SURFACE} px-3 text-[11.5px] font-semibold`}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--ft-accent,#D9722B)]" />
          <span dir="ltr">InstaPay</span>
          {resolvedPayment.instapayDiscountPct != null && resolvedPayment.instapayDiscountPct > 0 && (
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-black text-emerald-600">
              -{resolvedPayment.instapayDiscountPct}%
            </span>
          )}
        </span>
      )}
      {resolvedPayment.vodafoneCash && (
        <span className={`flex h-7 items-center rounded-lg border ${BORDER} ${SURFACE} px-3 text-[11.5px] font-semibold`}>
          <span dir="ltr">Vodafone Cash</span>
        </span>
      )}
      {resolvedPayment.cod && (
        <span className={`flex h-7 items-center rounded-lg border ${BORDER} ${SURFACE} px-3 text-[11.5px] font-semibold`}>
          {ft('الدفع عند الاستلام')}
        </span>
      )}
    </div>
  );

  // Payment strip: mobile stacked (label above wrapping badges),
  // desktop one row label <-> badges.
  const paymentStrip: ReactNode = (
    <div
      className={`ft-paystrip flex flex-col items-start gap-2.5 border-b ${BORDER} py-5`}
    >
      <p className="text-[13px] font-extrabold">{ft('طرق الدفع المتاحة:')}</p>
      {paymentBadges}
    </div>
  );

  // Compact single-row links (simple / newsletter / social / brand /
  // hours / payments styles).
  const compactLinks = (centered: boolean): ReactNode => (
    <nav
      aria-label={ft('روابط المتجر')}
      data-footer-links
      className={`flex flex-wrap items-center gap-x-5 gap-y-2 ${centered ? 'justify-center' : ''}`}
    >
      {resolvedShopLinks.slice(0, 4).map((link) =>
        link.page && onNavigate ? (
          <button
            key={ft(link.label)}
            type="button"
            onClick={() => onNavigate(link.page!)}
            className={`text-[13px] font-bold ${MUTED} transition-colors hover:text-[var(--ft-text,#111111)] ${FOCUS}`}
          >
            {ft(link.label)}
          </button>
        ) : (
          <a
            key={ft(link.label)}
            href={link.href ?? '#/privacy'}
            className={`text-[13px] font-bold ${MUTED} transition-colors hover:text-[var(--ft-text,#111111)] ${FOCUS}`}
          >
            {ft(link.label)}
          </a>
        ),
      )}
    </nav>
  );

  const newsletterForm = (elevated: boolean): ReactNode => (
    <div
      data-footer-newsletter
      className={
        elevated
          ? `ft-newscard rounded-3xl border ${BORDER} ${SURFACE} p-5 text-center shadow-[0_18px_40px_-24px_rgba(15,23,42,0.45)]`
          : `border-b ${BORDER} pb-6 pt-6 text-center`
      }
    >
      <p className={`${elevated ? 'text-lg' : 'text-base'} font-extrabold`}>
        {newsletterPromoCode === null
          ? ft('اشترك في نشرة المتجر')
          : (newsletterTitle ?? ft('اشترك واحصل على خصم 10%')).replace('10%', `${newsletterPromoPercent}%`)}
      </p>
      {newsletterPromoCode !== null && (
        <p className="mt-2 text-xs font-black" data-newsletter-promo-code>
          {ft('كود الخصم:')}{' '}
          <span dir="ltr" className="rounded-md border border-dashed border-current px-2 py-0.5 font-mono tracking-widest">
            {newsletterPromoCode ?? 'AHLAN10'}
          </span>
        </p>
      )}
      <p className={`mt-1 text-xs font-bold ${MUTED}`}>
        {newsletterSubtitle ?? ft('اشترك ليصلك جديد المتجر والخصومات')}
      </p>
      {newsletterSubscribed ? (
        <p className="mt-3 text-sm font-black">{ft('تم الاشتراك بنجاح — أهلاً بيك في نشرة المتجر ✓')}</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onNewsletterSubscribe?.();
          }}
          className="ft-newsform mx-auto mt-4 flex max-w-md flex-col items-stretch gap-2"
        >
          <input
            type="email" dir="ltr"
            required
            placeholder={ft('البريد الإلكتروني أو رقم الواتساب')}
            aria-label={ft('البريد الإلكتروني أو رقم الواتساب للنشرة')}
            className={`min-w-0 flex-1 rounded-full border ${BORDER} bg-[var(--ft-bg,#FFFFFF)] px-4 py-2.5 text-sm font-bold outline-none focus-visible:outline-2 focus-visible:outline-[var(--ft-accent,#D9722B)]`}
          />
          <button
            type="submit"
            className={`shrink-0 rounded-full bg-[var(--ft-accent,#D9722B)] px-6 py-2.5 text-xs font-black text-white ${FOCUS}`}
          >
            {ft('اشترك الآن')}
          </button>
        </form>
      )}
    </div>
  );

  // Legal + seal: mobile TWO rows (A: © + للأعلى, B: centered seal),
  // desktop ONE row (© | seal | للأعلى). Never collides.
  const legalSeal: ReactNode = (
    <div data-footer-legal className="ft-legal flex flex-col pt-6">
      <div data-legal-row="a" className="ft-legal-a flex w-full items-center justify-between gap-2">
        <p
          data-footer-copyright
          className={`ft-copy min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[11.5px] font-bold tabular-nums ${MUTED}`}
        >
          © {year} {storeName}
        </p>
        <span className="flex shrink-0 items-center gap-2">
        {enableAbuseReport && !isPlatform && storeSlug ? (
          <button
            type="button"
            onClick={() => setAbuseReportOpen(true)}
            data-footer-report-abuse
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border ${BORDER} ${SURFACE} px-3 text-xs font-bold ${FOCUS}`}
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ft('إبلاغ عن مخالفة')}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={handleBackToTop}
          aria-label={ft('العودة للأعلى')}
          data-footer-top
          className={`ft-top flex h-9 shrink-0 items-center gap-1.5 rounded-full border ${BORDER} ${SURFACE} px-3 text-xs font-bold ${FOCUS}`}
        >
          <ChevronUp className="h-4 w-4" aria-hidden="true" />
          <span>{ft('للأعلى')}</span>
        </button>
        </span>
      </div>
      <div
        data-legal-row="b"
        className={`ft-sealrow mt-3 flex w-full justify-start overflow-visible border-t ${BORDER} pt-7`}
      >
        <SketchBadge storeSlug={isPlatform ? undefined : storeSlug} mode={signatureMode} themeMode={resolvedTheme} />
      </div>
    </div>
  );

  // --- The 10 styles -------------------------------------------------------
  let body: ReactNode;
  switch (style) {
    case 'simple':
      body = (
        <div data-footer-body="simple" className="flex flex-col items-center gap-4 pt-6 text-center">
          {<span className="flex items-center gap-2.5">{brandMark(36)}<span className="text-2xl font-extrabold leading-tight">{storeName}</span></span>}
          {taglineAr && <p className={`line-clamp-2 max-w-sm text-[13px] leading-relaxed ${MUTED}`}>{taglineAr}</p>}
          {compactLinks(true)}
          <div className="w-full">{legalSeal}</div>
        </div>
      );
      break;

    case 'trust-bar':
      body = (
        <div data-footer-body="trust-bar">
          <div className="ft-trustcards grid grid-cols-1 gap-2.5 pt-6" data-footer-trust-cards>
            {TRUST_BAR_CARDS.map(({ icon: Icon, title, sub }) => (
              <div
                key={title}
                className={`ft-trustcard flex items-center gap-3 rounded-2xl border ${BORDER} ${SURFACE} px-4 py-3.5`}
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ft-accent,#D9722B)]/12 ${ACCENT}`}>
                  <Icon />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold">{typeof title === 'string' ? ft(title) : title}</span>
                  <span className={`block text-[11.5px] font-bold ${MUTED}`}>{ft(sub)}</span>
                </span>
              </div>
            ))}
          </div>
          {brandBand()}
          {linkDirectory(false)}
          {paymentStrip}
          {legalSeal}
        </div>
      );
      break;

    case 'newsletter':
      body = (
        <div data-footer-body="newsletter" className="flex flex-col gap-5 pt-6">
          {newsletterForm(true)}
          <div className="flex flex-col items-center gap-3">
            <p className="flex items-center gap-2.5 text-lg font-extrabold">{brandMark(32)}{storeName}</p>
            {compactLinks(true)}
          </div>
          {legalSeal}
        </div>
      );
      break;

    case 'social-focus': {
      const pills = [
        { key: 'instagram', label: ft('انستجرام'), href: safeUrl(socials?.instagram) || undefined, Icon: InstagramIcon },
        { key: 'facebook', label: ft('فيسبوك'), href: safeUrl(socials?.facebook) || undefined, Icon: FacebookIcon },
        { key: 'tiktok', label: ft('تيك توك'), href: safeUrl(socials?.tiktok) || undefined, Icon: TikTokIcon },
        {
          key: 'whatsapp',
          label: ft('واتساب'),
          href: waDigits ? `https://wa.me/${waDigits}` : undefined,
          Icon: WhatsAppIcon,
        },
      ];
      body = (
        <div data-footer-body="social-focus" className="flex flex-col items-center gap-4 pt-6 text-center">
          {<span className="flex items-center gap-2.5">{brandMark(36)}<span className="text-2xl font-extrabold leading-tight">{storeName}</span></span>}
          {taglineAr && <p className={`line-clamp-2 max-w-md text-[13px] leading-relaxed ${MUTED}`}>{taglineAr}</p>}
          <div className="ft-socialgrid grid w-full max-w-lg grid-cols-2 gap-2.5" data-footer-social-pills>
            {pills.map(({ key, label, href, Icon }) => {
              const cls = `flex items-center justify-center gap-2 rounded-full border ${BORDER} ${SURFACE} px-4 py-3 text-sm font-extrabold ${FOCUS}`;
              return href ? (
                <a key={key} href={href} target="_blank" rel="noopener noreferrer" aria-label={ft(label)} className={cls}>
                  <Icon className="h-5 w-5" />
                  {ft(label)}
                </a>
              ) : (
                <span key={key} className={cls} aria-label={ft(label)}>
                  <Icon className="h-5 w-5" />
                  {ft(label)}
                </span>
              );
            })}
          </div>
          {compactLinks(true)}
          <div className="w-full">{legalSeal}</div>
        </div>
      );
      break;
    }

    case 'brand-statement':
      body = (
        <div data-footer-body="brand-statement" className="pt-6">
          <p
            data-footer-watermark
            className="ft-watermark break-words text-4xl font-black leading-none opacity-90"
          >
            <span className="flex items-center gap-3">{brandMark(44)}{storeName}</span>
          </p>
          <p className={`mt-3 max-w-xl text-[13.5px] font-bold leading-relaxed ${MUTED}`}>
            {taglineAr ?? `${storeName} — منتجات مختارة بعناية، توصيل سريع لجميع المحافظات، ودفع عند الاستلام.`}
          </p>
          <div className={`mt-5 flex flex-wrap items-center justify-between gap-3 border-t ${BORDER} pt-5`}>
            {compactLinks(false)}
            {whatsappPill}
          </div>
          {legalSeal}
        </div>
      );
      break;

    case 'hours-location':
      body = (
        <div data-footer-body="hours-location" className="pt-6">
          <div
            data-footer-info-card
            className={`ft-infocard flex flex-col items-start gap-4 rounded-3xl border ${BORDER} ${SURFACE} p-5`}
          >
            <div className="space-y-2.5">
              <p className="flex items-center gap-2.5 text-lg font-extrabold">{brandMark(32)}{storeName}</p>
              <p className="flex items-center gap-2 text-[13px] font-bold">
                <span className={ACCENT}><ClockIcon /></span>
                {ft('يومياً 10 ص – 11 م')}
              </p>
              <p className="flex items-center gap-2 text-[13px] font-bold">
                <span className={ACCENT}><PinIcon /></span>
                {ft('القاهرة، الجيزة وجميع المحافظات')}
              </p>
            </div>
            {waDigits && (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex shrink-0 items-center gap-2 rounded-full bg-[var(--ft-accent,#D9722B)] px-5 py-3 text-sm font-black text-white ${FOCUS}`}
              >
                <WhatsAppIcon className="h-5 w-5" />
                {ft('كلمنا واتساب')}
              </a>
            )}
          </div>
          <div className="mt-5">{compactLinks(false)}</div>
          {legalSeal}
        </div>
      );
      break;

    case 'big-cta':
      body = (
        <div data-footer-body="big-cta" className="pt-6">
          <div
            data-footer-cta-card
            className="ft-ctacard rounded-3xl bg-[var(--ft-accent,#D9722B)] px-5 py-8 text-center text-white"
          >
            <p className="ft-ctatitle text-2xl font-black leading-tight">
              جاهز تطلب من {storeName}؟
            </p>
            <p className="mx-auto mt-2 max-w-md text-[13px] font-bold leading-relaxed text-white/85">
              {taglineAr ?? ft('عروض جديدة كل أسبوع وتوصيل سريع لباب البيت — الدفع عند الاستلام.')}
            </p>
            <button
              type="button"
              onClick={() => onNavigate?.('offers')}
              className={`mt-5 rounded-full bg-white px-7 py-3 text-sm font-black text-[var(--ft-accent,#D9722B)] ${FOCUS}`}
            >
              {ft('تصفح العروض الآن ←')}
            </button>
          </div>
          <div className="mt-5 flex justify-center">{compactLinks(true)}</div>
          {legalSeal}
        </div>
      );
      break;

    case 'payments-focus': {
      const cards: Array<{ icon: ComponentType; title: ReactNode; sub: string }> = [
        {
          icon: ShieldIcon,
          title: (
            <span className="flex items-center gap-1.5">
              <span dir="ltr">InstaPay</span>
              {resolvedPayment.instapayDiscountPct != null && resolvedPayment.instapayDiscountPct > 0 && (
                <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-black text-emerald-600">
                  -{resolvedPayment.instapayDiscountPct}%
                </span>
              )}
            </span>
          ),
          sub: ft('تحويل فوري وآمن'),
        },
        { icon: ChatIcon, title: <span dir="ltr">Vodafone Cash</span>, sub: ft('ادفع من محفظتك') },
        { icon: EyeIcon, title: ft('الدفع عند الاستلام'), sub: ft('عاين طلبك الأول') },
        { icon: SwapIcon, title: ft('استبدال مجاني خلال 14 يوم'), sub: ft('بدون أسئلة') },
      ];
      body = (
        <div data-footer-body="payments-focus" className="pt-6">
          <p className="flex items-center gap-2.5 text-lg font-extrabold">{brandMark(32)}{storeName}</p>
          <p className={`mt-1 text-[12.5px] font-bold ${MUTED}`}>{ft('ادفع بالطريقة اللي تناسبك')}</p>
          <div className="ft-paycards mt-4 grid grid-cols-2 gap-2.5" data-footer-payment-cards>
            {cards.map(({ icon: Icon, title, sub }, i) => (
              <div key={i} className={`rounded-2xl border ${BORDER} ${SURFACE} p-4`}>
                <span className={ACCENT}><Icon /></span>
                <p className="mt-2 text-[13px] font-extrabold leading-snug">{title}</p>
                <p className={`mt-0.5 text-[11.5px] font-bold ${MUTED}`}>{sub}</p>
              </div>
            ))}
          </div>
          <div className="mt-5">{compactLinks(false)}</div>
          {legalSeal}
        </div>
      );
      break;
    }

    case 'multi-columns':
    case 'dark-contrast':
      body = (
        <div data-footer-body={style}>
          {brandBand(false)}
          {linkDirectory(true)}
          {paymentStrip}
          {legalSeal}
        </div>
      );
      break;

    default:
      // Signature layout (no footerStyle): brand, 3-col directory,
      // payment strip, legal/seal.
      body = (
        <div data-footer-body="signature">
          {brandBand()}
          {linkDirectory(false)}
          {paymentStrip}
          {legalSeal}
        </div>
      );
      break;
  }

  const darkTokens: CSSProperties = darkContrast
    ? ({
        '--ft-bg': '#0E1014',
        '--ft-surface': 'rgba(255,255,255,0.07)',
        '--ft-border': 'rgba(255,255,255,0.14)',
        '--ft-text': '#FFFFFF',
        '--ft-muted': 'rgba(255,255,255,0.62)',
      } as CSSProperties)
    : {};

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        {/* @container/store: responsive classes key off render width. */}
        <div className="@container/store relative z-10 w-full shrink-0">
          <footer
            role="contentinfo"
            data-theme={resolvedTheme}
            data-footer-variant={variant}
            data-footer-style={style ?? 'signature'}
            data-mobile-view={isMobileView === undefined ? 'auto' : String(isMobileView)}
            className={`store-footer relative z-10 w-full shrink-0 ${mob ? 'ft-force-mobile' : desk ? 'ft-force-desktop' : ''} ${className ?? ''}`}
            style={
              {
                backgroundColor: darkContrast ? '#0E1014' : 'var(--ft-bg, #FFFFFF)',
                color: darkContrast ? '#FFFFFF' : 'var(--ft-text, #111111)',
                '--ft-dock-clearance': `${dockClearancePx}px`,
                // M4 (2026-12-13): 108px + safe-area clears the floating
                // bottom bar / floating cart pill so Band 4 + mascot seal
                // sit fully above it; 36px when no bottom chrome renders.
                paddingBottom: hasFloatingBottomDock
                  ? 'calc(var(--ft-dock-clearance, 108px) + env(safe-area-inset-bottom))'
                  : 'calc(36px + env(safe-area-inset-bottom))',
                ...darkTokens,
              } as CSSProperties
            }
          >
            <style>{FOOTER_STYLE_CSS}</style>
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
            <div className="ft-inner relative mx-auto max-w-7xl px-6 pt-10">
              <DraftingSeamDivider />
              {/* Newsletter strip inside the footer — except the
                  newsletter style, whose elevated card IS the signup. */}
              {showNewsletter && style !== 'newsletter' && newsletterForm(false)}
              {body}
            </div>
          </footer>
          {abuseReportOpen && storeSlug ? (
            <ReportAbuseModal
              storeSlug={storeSlug}
              storeName={storeName}
              onClose={() => setAbuseReportOpen(false)}
            />
          ) : null}
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
