// Sketch Order — unified storefront footer (unified-renderer refactor, C3).
//
// 4-band architecture, 100% driven by --store-* theme variables (with
// light fallbacks so it also renders standalone, e.g. in the Studio
// preview before the host sets the tokens). TenantLiveStore sets the
// tokens on the footer wrapper from the live colour scheme / dark flag;
// FullPageStoreStudio (C2) can set the same five tokens on its preview
// container. The tokens are:
//
//   --store-bg                 footer background
//   --store-surface-elevated   pills / capsules / circular buttons
//   --store-border             hairlines + pill borders
//   --store-text-primary       headings + primary text
//   --store-text-muted         secondary text + links
//
// Deliberately NOT used here: PaymentMethodLogos (its chips are hardcoded
// bg-white) — the payment capsules below are rendered from the theme vars.
//
// Rules enforced by this component:
//   - The WhatsApp number appears ONCE in the whole footer (Band 1 pill).
//   - No white pills, no neon-green WhatsApp pill, no underlines.
//   - "Powered by Sketch Order" stays a plain link, never a pill.
//   - Back-to-top is a circular button INSIDE the legal flex row, never
//     floating over text.
//   - The number comes from the store config via the `whatsappNumber`
//     prop — never the demo 01012345678.
import { ChevronUp } from 'lucide-react';

export type StorefrontFooterPage = 'home' | 'products' | 'offers' | 'bestSellers';

export interface StorefrontFooterProps {
  storeName: string;
  tagline?: string;
  /** Configured merchant number (store.ownerPhone || storeConfig.whatsappNumber). */
  whatsappNumber?: string;
  /** Merchant governorate, shown in the desktop blurb column when given. */
  governorate?: string;
  /** Optional tag on the InstaPay capsule (e.g. "-5%"). No offer = no tag. */
  instapayTag?: string;
  className?: string;
  /** In-app navigation for the "التسوق" links (setActivePage in the live store). */
  onNavigate?: (page: StorefrontFooterPage) => void;
  /** Back-to-top action; defaults to window.scrollTo({ top: 0 }). */
  onBackToTop?: () => void;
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

const SHOP_LINKS: Array<{ page: StorefrontFooterPage; label: string }> = [
  { page: 'home', label: 'الرئيسية' },
  { page: 'products', label: 'جميع المنتجات' },
  { page: 'offers', label: 'العروض الحالية' },
  { page: 'bestSellers', label: 'الأكثر مبيعاً' },
];

// Customer-service links reuse the existing policy route (#/privacy),
// exactly like the footer they replace.
const SERVICE_LINKS = ['الشحن والتوصيل', 'الاستبدال والاسترجاع', 'الشروط والأحكام', 'سياسة الخصوصية'];

export function StorefrontFooter({
  storeName,
  tagline,
  whatsappNumber,
  governorate,
  instapayTag,
  className,
  onNavigate,
  onBackToTop,
}: StorefrontFooterProps) {
  const waDigits = (whatsappNumber ?? '').replace(/\D/g, '').replace(/^0/, '20');
  const handleBackToTop = () => {
    if (onBackToTop) onBackToTop();
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      className={`store-footer reveal border-t px-4 py-6 sm:px-6 ${className ?? ''}`}
      style={{
        backgroundColor: 'var(--store-bg, #FFFFFF)',
        borderColor: 'var(--store-border, rgba(15,23,42,0.12))',
        color: 'var(--store-text-primary, #111111)',
      }}
    >
      <div className="mx-auto max-w-7xl">
        {/* Band 1 — brand + unified contact row. */}
        <div className="border-b border-[var(--store-border,rgba(15,23,42,0.12))] pb-6">
          <p className="text-lg font-extrabold leading-tight">{storeName}</p>
          {tagline && (
            <p className="mt-0.5 truncate text-xs text-[var(--store-text-muted,rgba(17,17,17,0.6))]">
              {tagline}
            </p>
          )}
          <div className="mt-4 flex items-center justify-between gap-2">
            {waDigits ? (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noreferrer"
                aria-label="تواصل واتساب"
                className="flex h-9 items-center gap-2 rounded-full border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))] px-3.5 text-xs font-semibold"
              >
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#22C55E]" />
                <span className="shrink-0">واتساب:</span>
                {/* The phone number appears ONCE in the whole footer — here. */}
                <span dir="ltr" className="tabular-nums">{whatsappNumber}</span>
              </a>
            ) : (
              <span />
            )}
            <div className="flex shrink-0 items-center gap-2">
              <a
                href="https://www.instagram.com/"
                target="_blank"
                rel="noreferrer"
                aria-label="انستجرام"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))]"
              >
                <InstagramIcon className="h-[18px] w-[18px]" />
              </a>
              <a
                href="https://www.facebook.com/"
                target="_blank"
                rel="noreferrer"
                aria-label="فيسبوك"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))]"
              >
                <FacebookIcon className="h-[18px] w-[18px]" />
              </a>
              <a
                href="https://www.tiktok.com/"
                target="_blank"
                rel="noreferrer"
                aria-label="تيك توك"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))]"
              >
                <TikTokIcon className="h-[18px] w-[18px]" />
              </a>
            </div>
          </div>
        </div>

        {/* Band 2 — link grid: 2 columns on phones (never the old cramped
            3×106px), 3 on desktop; col 3 is a brand/contact blurb, not a
            third link group. */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 py-6 md:grid-cols-3">
          <div className="space-y-2.5">
            <p className="text-sm font-extrabold">التسوق</p>
            {SHOP_LINKS.map(({ page, label }) => (
              <button
                key={page}
                type="button"
                onClick={() => onNavigate?.(page)}
                className="block text-[13px] font-bold text-[var(--store-text-muted,rgba(17,17,17,0.6))] transition-colors hover:text-[var(--store-text-primary,#111111)]"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="space-y-2.5">
            <p className="text-sm font-extrabold">خدمة العملاء</p>
            {SERVICE_LINKS.map((label) => (
              <a
                key={label}
                href="#/privacy"
                className="block text-[13px] font-bold text-[var(--store-text-muted,rgba(17,17,17,0.6))] transition-colors hover:text-[var(--store-text-primary,#111111)]"
              >
                {label}
              </a>
            ))}
          </div>
          <div className="hidden space-y-2.5 md:block">
            <p className="text-sm font-extrabold">{storeName}</p>
            {tagline && (
              <p className="text-[13px] font-bold text-[var(--store-text-muted,rgba(17,17,17,0.6))]">{tagline}</p>
            )}
            {governorate && (
              <p className="text-[13px] font-bold text-[var(--store-text-muted,rgba(17,17,17,0.6))]">{governorate}</p>
            )}
            <p className="text-[13px] font-bold text-[var(--store-text-muted,rgba(17,17,17,0.6))]">
              خدمة العملاء: يومياً من 10 صباحاً لـ 10 مساءً
            </p>
          </div>
        </div>

        {/* Band 3 — payment & trust strip: translucent theme capsules,
            never white pills, never neon green. */}
        <div className="flex flex-wrap items-center justify-center gap-2 border-y border-[var(--store-border,rgba(15,23,42,0.12))] py-4">
          <span className="flex h-7 items-center gap-1.5 rounded-lg border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))] px-3 text-[11px] font-semibold">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--acc,#D9722B)]" />
            <span dir="ltr">InstaPay</span>
            {instapayTag && <span className="opacity-70">{instapayTag}</span>}
          </span>
          <span className="flex h-7 items-center rounded-lg border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))] px-3 text-[11px] font-semibold">
            <span dir="ltr">Vodafone Cash</span>
          </span>
          <span className="flex h-7 items-center rounded-lg border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))] px-3 text-[11px] font-semibold">
            الدفع عند الاستلام
          </span>
        </div>

        {/* Band 4 — legal + back-to-top in one row. Powered by stays a
            plain link, never a pill; back-to-top sits in-row, never
            floating over text. */}
        <div className="flex items-center justify-between gap-3 pt-5 text-[11px] text-[var(--store-text-muted,rgba(17,17,17,0.6))]">
          <p className="min-w-0 font-bold">
            © 2026 {storeName} •{' '}
            <a
              href="https://sketchorder.vercel.app"
              target="_blank"
              rel="noreferrer"
              className="opacity-75 transition-opacity hover:opacity-100"
            >
              Powered by Sketch Order
            </a>
          </p>
          <button
            type="button"
            onClick={handleBackToTop}
            aria-label="العودة للأعلى"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--store-border,rgba(15,23,42,0.12))] bg-[var(--store-surface-elevated,rgba(15,23,42,0.05))]"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
        </div>
      </div>
    </footer>
  );
}
