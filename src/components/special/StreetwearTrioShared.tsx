// Shared shell for the 2026-12-18 Special streetwear trio
// (Void / Kutla / Noise): header with BrandLogoMark + highlighted
// store name, category filter + product grid, footer seal and the
// mobile checkout dock. Each world file owns its hero, its feature
// section and ALL of its copy (the copy registry extracts the world
// files); this shell renders only strings passed in. Layout is
// prop-driven (desktop boolean) — no viewport breakpoint classes.
import { getProductCardCtaLabel } from '../../lib/storefront/productCta';
import React from 'react';
import { ShoppingBag } from 'lucide-react';
import type { CustomProduct, TextHighlightRule } from '../../types';
import { StoreLanguagePill, type StoreLanguage } from '../storefront/storeLanguage';
import { BrandLogoMark, useStoreBrand } from '../storefront/BrandLogoMark';
import { StyledRichHeadline, rulesForFields } from '../storefront/StyledRichHeadline';
// BLOCK1: seal badge is footer-only; lazy AND visibility-gated so
// a cold store visit never downloads it (rendered below the fold,
// React.lazy alone still fetched it immediately). Placeholder
// reserves the exact 20px pill height — zero CLS when it lands.
const SketchBadge = React.lazy(() =>
  import('../footer/SketchBadge').then((m) => ({ default: m.SketchBadge })),
);
const LazySketchBadge: React.FC = () => {
  const ref = React.useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  return (
    <span ref={ref} className="inline-flex h-[36px] w-[170px] items-center justify-center">
      {visible ? (
        <React.Suspense fallback={null}>
          <SketchBadge />
        </React.Suspense>
      ) : null}
    </span>
  );
};
import type { SpecialAccentTokens } from '../../utils/special-color-tokens';
import { specialAccentVars } from '../../utils/special-color-tokens';
import type { CommerceCopy } from './SpecialCommerce';
import './primitives/special-primitives.css';

import { SmartStoreImage } from '../storefront/SmartStoreImage';
export interface TrioCopy extends CommerceCopy {
  pieces: string;
  all: string;
  footer: string;
}

export type TrioVariant = 'void' | 'kutla' | 'noise';

export const trioRootStyle = (
  bg: string,
  ink: string,
  tokens: SpecialAccentTokens,
): React.CSSProperties =>
  ({
    background: bg,
    color: ink,
    fontFamily:
      "var(--store-font-family, 'Archivo', 'Cairo', system-ui, sans-serif)",
    ...specialAccentVars(tokens),
  }) as React.CSSProperties;

export const TrioHeader: React.FC<{
  slug: string;
  storeName: string;
  logoUrl?: string | null;
  showStoreNameWithLogo?: boolean;
  highlights?: TextHighlightRule[];
  lang: StoreLanguage;
  onLang: (l: StoreLanguage) => void;
  dark: boolean;
  ink: string;
  tokens: SpecialAccentTokens;
  cartCount: number;
  cartLabel: string;
  onCart: () => void;
  desktop: boolean;
  radius: number;
}> = (p) => {
  const brand = useStoreBrand();
  const logoUrl = p.logoUrl ?? brand.logoUrl;
  const showName = p.showStoreNameWithLogo ?? brand.showStoreNameWithLogo;
  return (
  <header
    className="absolute inset-x-0 top-0 z-40 flex items-center justify-between gap-3"
    style={{
      color: p.ink,
      paddingInline: p.desktop ? 40 : 20,
      paddingTop: 'max(16px, env(safe-area-inset-top))',
      paddingBottom: 16,
    }}
  >
    <p className="flex min-w-0 items-center gap-2.5 text-lg font-black tracking-wide">
      <BrandLogoMark
        templateSlug={p.slug}
        storeName={p.storeName}
        customLogoUrl={logoUrl}
        size={36}
        background={p.tokens.accentStrong}
        color={p.tokens.accentInk}
        radius={p.radius}
      />
      {!(logoUrl && showName === false) && (
        <span className="min-w-0 truncate">
          <StyledRichHeadline
            text={p.storeName}
            rules={rulesForFields(p.highlights, ['heroTitle'])}
          />
        </span>
      )}
    </p>
    <div className="flex shrink-0 items-center gap-2">
      <StoreLanguagePill value={p.lang} onChange={p.onLang} dark={p.dark} />
      <button
        type="button"
        onClick={p.onCart}
        aria-label={p.cartLabel}
        className="sp-tap sp-focus relative grid place-items-center"
        style={{
          border: `1px solid ${p.tokens.hairlineStrong}`,
          color: p.ink,
          borderRadius: p.radius,
        }}
      >
        <ShoppingBag size={19} />
        {p.cartCount ? (
          <span
            className="absolute -top-1 -end-1 grid h-5 min-w-5 place-items-center px-1 text-[11px] font-black"
            style={{
              background: p.tokens.accentStrong,
              color: p.tokens.accentInk,
              borderRadius: p.radius,
            }}
          >
            {p.cartCount}
          </span>
        ) : null}
      </button>
    </div>
  </header>
  );
};

export const TrioTagline: React.FC<{
  text: string;
  highlights?: TextHighlightRule[];
  className?: string;
  style?: React.CSSProperties;
}> = ({ text, highlights, className, style }) => (
  <p className={className} style={style}>
    <StyledRichHeadline
      text={text}
      rules={rulesForFields(highlights, ['tagline', 'heroSubtitle'])}
    />
  </p>
);

interface TrioCommerce {
  price: (p: CustomProduct) => React.ReactNode;
  openQuickAdd: (p: CustomProduct) => void;
}

export const TrioGrid: React.FC<{
  variant: TrioVariant;
  desktop: boolean;
  ink: string;
  cardBg: string;
  tokens: SpecialAccentTokens;
  t: TrioCopy;
  categories: string[];
  filter: string;
  onFilter: (c: string) => void;
  shown: CustomProduct[];
  commerce: TrioCommerce;
  badgeFor?: (p: CustomProduct) => string | null;
  sectionId: string;
  lang?: StoreLanguage;
}> = (p) => {
  const radius = p.variant === 'noise' ? 4 : 0;
  const card = (prod: CustomProduct, i: number) => (
    <article
      key={prod.id}
      data-trio-product={prod.id}
      className="trio-card"
      style={{
        background: p.cardBg,
        border:
          p.variant === 'void'
            ? `2px solid ${p.tokens.hairlineStrong}`
            : `1px solid ${p.tokens.hairline}`,
        borderRadius: radius,
        padding: 10,
        transform:
          p.variant === 'noise'
            ? `rotate(${i % 2 === 0 ? -1 : 1}deg)`
            : undefined,
        boxShadow:
          p.variant === 'void'
            ? `6px 6px 0 ${p.tokens.hairline}`
            : '0 18px 40px rgba(0,0,0,0.10)',
      }}
    >
      <div
        className="relative overflow-hidden"
        style={{
          aspectRatio: '4 / 5',
          borderRadius: radius,
        }}
      >
        <SmartStoreImage
          src={prod.imageUrl}
          alt={prod.name}
          loading="lazy"
          className="h-full w-full object-cover"
        />
        {prod.badge ? (
          <span
            className="absolute start-2 top-2 z-[3] px-2.5 py-1 text-[11px] font-black"
            style={{
              background: p.tokens.accentStrong,
              color: p.tokens.accentInk,
              borderRadius: radius,
            }}
          >
            {prod.badge}
          </span>
        ) : null}
        {p.badgeFor?.(prod) ? (
          <span
            className="absolute bottom-2 start-2 z-[3] px-2.5 py-1 text-[11px] font-black"
            style={{
              background: p.ink,
              color: p.cardBg,
              borderRadius: radius,
            }}
          >
            {p.badgeFor(prod)}
          </span>
        ) : null}
      </div>
      <div className="pt-3">
        <p
          className="text-[11px] font-black tracking-[0.18em]"
          style={{ color: p.tokens.mutedText }}
        >
          {prod.category}
        </p>
        <h3 className="mt-1 line-clamp-2 min-h-[2.6em] text-[13.5px] font-black leading-[1.35]">
          {prod.name}
        </h3>
        <div
          className={`mt-2 flex flex-col items-stretch gap-2 ${
            'justify-between'
          }`}
        >
          {p.commerce.price(prod)}
          <button
            type="button"
            onClick={() => p.commerce.openQuickAdd(prod)}
            aria-label={`${getProductCardCtaLabel(prod, p.lang ?? 'ar')}: ${prod.name}`}
            className="sp-tap sp-focus px-4 text-[13px] font-black"
            style={{
              background: p.tokens.accentStrong,
              color: p.tokens.accentInk,
              borderRadius: radius,
            }}
          >
            {getProductCardCtaLabel(prod, p.lang ?? 'ar')}
          </button>
        </div>
      </div>
    </article>
  );
  return (
    <section
      data-trio-section={p.sectionId}
      style={{
        paddingInline: p.desktop ? 56 : 14,
        paddingBlock: p.desktop ? 72 : 48,
      }}
    >
      <h2
        className="font-black leading-tight"
        style={{ fontSize: p.desktop ? 56 : 34 }}
      >
        {p.t.pieces}
      </h2>
      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label={p.t.pieces}>
        {p.categories.map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={p.filter === c}
            onClick={() => p.onFilter(c)}
            className="sp-tap sp-focus px-5 text-sm font-black"
            style={{
              background: p.filter === c ? p.tokens.accentStrong : 'transparent',
              color: p.filter === c ? p.tokens.accentInk : p.ink,
              border: `1px solid ${
                p.filter === c ? p.tokens.accentStrong : p.tokens.hairlineStrong
              }`,
              borderRadius: radius,
            }}
          >
            {c === 'ALL' ? p.t.all : c}
          </button>
        ))}
      </div>
      <div
        className="mt-10 grid"
        style={{
          gridTemplateColumns: p.desktop
            ? 'repeat(4, minmax(0,1fr))'
            : 'repeat(2, minmax(0,1fr))',
          gap: p.desktop ? 28 : 12,
        }}
      >
        {p.shown.map(card)}
      </div>
    </section>
  );
};

export const TrioFooter: React.FC<{
  storeName: string;
  footer: string;
  tokens: SpecialAccentTokens;
  desktop: boolean;
}> = (p) => (
  <footer
    className="text-center"
    style={{
      paddingInline: p.desktop ? 56 : 20,
      paddingTop: 32,
      paddingBottom: p.desktop ? 64 : 144,
    }}
  >
    <div
      className="mx-auto mb-8 h-px w-40"
      style={{ background: p.tokens.hairlineStrong }}
    />
    <p className="mx-auto min-w-0 max-w-full truncate text-xl font-black tracking-[0.2em]">{p.storeName}</p>
    <p className="mt-2 text-sm" style={{ color: p.tokens.mutedText }}>
      {p.footer}
    </p>
    <div className="mt-8 flex justify-center">
      <LazySketchBadge />
    </div>
  </footer>
);

export const TrioDock: React.FC<{
  desktop: boolean;
  label: string;
  /** STEP 5: empty cart shows browse, never confirm/checkout. */
  browseLabel: string;
  cartCount: number;
  tokens: SpecialAccentTokens;
  radius: number;
  onCart: () => void;
  onBrowse: () => void;
}> = (p) =>
  p.desktop ? null : (
    <button
      type="button"
      onClick={p.cartCount > 0 ? p.onCart : p.onBrowse}
      className="sp-tap sp-focus fixed inset-x-5 z-[60] flex items-center justify-center gap-2 py-4 text-[15px] font-black shadow-2xl"
      style={{
        bottom: 'max(16px, env(safe-area-inset-bottom))',
        background: p.tokens.accentStrong,
        color: p.tokens.accentInk,
        borderRadius: p.radius,
        boxShadow: `0 18px 44px ${p.tokens.glow}`,
      }}
    >
      <ShoppingBag size={18} /> {p.cartCount > 0 ? p.label : p.browseLabel}
      {p.cartCount ? ` (${p.cartCount})` : ''}
    </button>
  );

export const trioScrollTo = (
  root: React.RefObject<HTMLDivElement | null>,
  sectionId: string,
  reduced: boolean,
  isCover: boolean,
) => {
  if (isCover) return;
  root.current
    ?.querySelector(`[data-trio-section="${sectionId}"]`)
    ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
};
