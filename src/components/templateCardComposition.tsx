// Template showcase card compositions (2026-12-06, Tasks 1 + 2).
//
// Replaces the single hero + 2-thumbs mockup on the templates page with 6
// STATIC compositions, one per layout family, resolved from the template's
// REAL preset (storeLayoutFor -> layoutPresetById -> family) — the same
// preset the bought store gets, so the card shows the structure the
// client actually receives.
//
// Colours (Task 1): every card expresses its OWN template's palette —
// accentColor for the frame, name plate, badges and CTA surfaces; bgPage
// for the preview background; cardBg for inner surfaces; textColor for
// text on those surfaces. Light text is only ever placed on dark enough
// backgrounds (contrastTextOn); the site theme itself is untouched.
//
// Images: ONLY template.previewImage is fetched (the same single URL the
// old card used), repeated across the thumbs with CSS hue filters for
// variety — no new image fetches, so 182 cards stay fast on phones.
// Product names / prices / categories come from the template's real demo
// products (DEFAULT_PRODUCTS_MAP, same source the live store uses) with
// buildFallbackProducts for templates without an entry. No live preview
// scaling, no new libraries; hover motion is transform-only and disabled
// under prefers-reduced-motion.

import React from 'react';
import { ArrowUpRight, ShoppingBag } from 'lucide-react';
import type { StudioTemplateMeta, StoreLayout } from './studioData';
import {
  DEFAULT_CATEGORIES_MAP,
  DEFAULT_PRODUCTS_MAP,
  TEMPLATE_NAMES_MAP,
  buildFallbackProducts,
  layoutFamilyForPreset,
  storeLayoutFor,
} from './studioData';
import type { CustomProduct } from '../types';
import { useLanguage, type TFunction } from '../i18n';

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------

/** Relative luminance (0..1) of a #RRGGBB colour; unknown values read as light. */
export function hexLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

/**
 * Readable text colour on top of a background hex: whichever of white /
 * near-black gives the better WCAG contrast ratio wins. A fixed luminance
 * threshold gets this wrong for mid-tone accents (e.g. white on #F59E0B
 * amber is 2.15:1 while #111111 on it is 8.79:1; white on #A3E635 lime is
 * 1.51:1 while #111111 is 12.52:1).
 */
export function contrastTextOn(hex: string): string {
  const bg = hexLuminance(hex);
  const whiteRatio = 1.05 / (bg + 0.05);
  const darkRatio = (bg + 0.05) / (hexLuminance('#111111') + 0.05);
  return whiteRatio >= darkRatio ? '#FFFFFF' : '#111111';
}

/** Append an alpha byte to a #RRGGBB hex (#RRGGBBAA); other values pass through unchanged. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${m[1]}${a}`;
}

// ---------------------------------------------------------------------------
// Per-template card theme (Task 1 palette + Task 2 family + demo content)
// ---------------------------------------------------------------------------

export interface TemplateCardTheme {
  template: StudioTemplateMeta;
  family: StoreLayout;
  accent: string;
  bgPage: string;
  cardBg: string;
  textColor: string;
  /** Contrast text for surfaces painted with `accent`. */
  onAccent: string;
  storeName: string;
  previewImage: string;
  /** Real demo products (≥3: map entry or buildFallbackProducts). */
  products: CustomProduct[];
  /** Real categories without the 'الكل' catch-all (≥1). */
  categories: string[];
}

/** Resolve everything a showcase card needs from the template meta alone. */
export function templateCardTheme(template: StudioTemplateMeta): TemplateCardTheme {
  const family = layoutFamilyForPreset(storeLayoutFor(template.id));
  const products = DEFAULT_PRODUCTS_MAP[template.id] ?? buildFallbackProducts(template);
  const rawCats = DEFAULT_CATEGORIES_MAP[template.id] ?? [template.categoryBadge];
  const categories = rawCats.filter((c) => c !== 'الكل');
  return {
    template,
    family,
    accent: template.accentColor,
    bgPage: template.bgPage,
    cardBg: template.cardBg,
    textColor: template.textColor,
    onAccent: contrastTextOn(template.accentColor),
    storeName: TEMPLATE_NAMES_MAP[template.id] || template.name,
    previewImage: template.previewImage,
    products,
    categories: categories.length > 0 ? categories : [template.categoryBadge],
  };
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

/** Hue variants so the repeated hero image reads as different thumbs. */
const THUMB_FILTERS = [
  '',
  'hue-rotate(28deg) saturate(1.3)',
  'hue-rotate(-32deg) brightness(1.07)',
  'hue-rotate(95deg) saturate(1.15)',
];

const formatPrice = (p: CustomProduct): string => `${p.price} ج.م`;

interface BodyProps {
  theme: TemplateCardTheme;
  t: TFunction;
}

/** Classic desktop browser chrome — dots only; used by classic + menu. */
const DotsBar: React.FC<{ bg: string }> = ({ bg }) => (
  <div
    className="flex h-5 shrink-0 items-center gap-1.5 border-b border-black/10 px-2.5 sm:h-6"
    style={{ backgroundColor: bg }}
    dir="ltr"
  >
    <span className="h-2 w-2 rounded-full bg-red-400" />
    <span className="h-2 w-2 rounded-full bg-amber-400" />
    <span className="h-2 w-2 rounded-full bg-emerald-400" />
  </div>
);

/** Small accent chip (tag / badge) with contrast-checked text. */
const AccentChip: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({ theme, children }) => (
  <span
    className="inline-block shrink-0 rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap sm:text-[8px]"
    style={{ backgroundColor: theme.accent, color: theme.onAccent }}
  >
    {children}
  </span>
);

/** One product thumb card: image + name + accent price. */
const ProductMiniCard: React.FC<{
  theme: TemplateCardTheme;
  product: CustomProduct;
  filter: string;
  imgClassName: string;
}> = ({ theme, product, filter, imgClassName }) => (
  <div
    className="flex min-w-0 flex-col overflow-hidden rounded-xl border"
    style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
  >
    <img
      src={theme.previewImage}
      alt={product.name}
      className={`w-full object-cover ${imgClassName}`}
      style={{ filter: filter || undefined }}
      loading="lazy"
    />
    <div className="min-w-0 px-1.5 py-1">
      <div className="truncate text-[7px] font-bold sm:text-[8px]" style={{ color: theme.textColor }}>
        {product.name}
      </div>
      <div className="font-mono text-[7px] font-black sm:text-[8px]" style={{ color: theme.accent }}>
        {formatPrice(product)}
      </div>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// The 6 family compositions (static markup; rendered inside the angled
// desktop frame at 16/10 and again scaled inside the phone frame)
// ---------------------------------------------------------------------------

/** classic — dots chrome + hero banner on top + 2-col product grid below. */
const ClassicBody: React.FC<BodyProps> = ({ theme }) => {
  const [p0, p1] = [theme.products[0], theme.products[1 % theme.products.length]];
  return (
    <>
      <DotsBar bg={theme.cardBg} />
      <div className="relative min-h-0 flex-[1.6] overflow-hidden">
        <img
          src={theme.previewImage}
          alt={theme.template.name}
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 z-10 p-2.5 text-white sm:p-3">
          <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
          <div className="mt-1 truncate font-heading text-[13px] leading-tight font-black drop-shadow-sm sm:text-base">
            {theme.storeName}
          </div>
          <p className="truncate text-[7px] font-bold text-white/85 sm:text-[8px]">
            {theme.template.description}
          </p>
        </div>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 p-2 sm:p-2.5" style={{ backgroundColor: theme.bgPage }}>
        <ProductMiniCard theme={theme} product={p0} filter={THUMB_FILTERS[0]} imgClassName="h-10 sm:h-12" />
        <ProductMiniCard theme={theme} product={p1} filter={THUMB_FILTERS[1]} imgClassName="h-10 sm:h-12" />
      </div>
    </>
  );
};

/** editorial — minimal top bar + text-link category row + one large product card. */
const EditorialBody: React.FC<BodyProps> = ({ theme, t }) => {
  const p0 = theme.products[0];
  const cats = [0, 1, 2, 3].map((i) => theme.categories[i % theme.categories.length]);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-2.5 sm:p-3" style={{ backgroundColor: theme.bgPage }}>
      <div className="flex items-center justify-between gap-2">
        <span
          className="truncate font-heading text-[12px] font-black tracking-wide sm:text-sm"
          style={{ color: theme.textColor }}
        >
          {theme.storeName}
        </span>
        <span className="h-1.5 w-8 shrink-0 rounded-full" style={{ backgroundColor: theme.accent }} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {cats.map((c, i) => (
          <span
            key={`${c}-${i}`}
            className="text-[8px] font-bold sm:text-[9px]"
            style={{
              color: i === 0 ? theme.accent : theme.textColor,
              opacity: i === 0 ? 1 : 0.65,
              textDecoration: i === 0 ? 'underline' : 'none',
              textUnderlineOffset: 3,
            }}
          >
            {c}
          </span>
        ))}
      </div>
      <div
        className="grid min-h-0 flex-1 grid-cols-5 gap-2 overflow-hidden rounded-2xl border"
        style={{ borderColor: withAlpha(theme.accent, 0.45), backgroundColor: theme.cardBg }}
      >
        <img
          src={theme.previewImage}
          alt={p0.name}
          className="col-span-3 h-full w-full object-cover"
          loading="lazy"
        />
        <div className="col-span-2 flex min-w-0 flex-col justify-center gap-1 p-2 sm:p-2.5">
          <AccentChip theme={theme}>{p0.category}</AccentChip>
          <div
            className="font-heading text-[10px] leading-snug font-black sm:text-[12px]"
            style={{ color: theme.textColor }}
          >
            {p0.name}
          </div>
          <p className="line-clamp-2 text-[7px] leading-relaxed opacity-70 sm:text-[8px]">
            {p0.description ?? theme.template.description}
          </p>
          <div className="font-mono text-[9px] font-black sm:text-[10px]" style={{ color: theme.accent }}>
            {formatPrice(p0)}
          </div>
          <span
            className="mt-0.5 inline-flex w-fit items-center rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap sm:text-[8px]"
            style={{ backgroundColor: theme.accent, color: theme.onAccent }}
          >
            {t('mockup.003')}
          </span>
        </div>
      </div>
    </div>
  );
};

/** gallery — no chrome, no hero banner: asymmetric gallery, one large + two small. */
const GalleryBody: React.FC<BodyProps> = ({ theme }) => {
  const [p0, p1, p2] = [
    theme.products[0],
    theme.products[1 % theme.products.length],
    theme.products[2 % theme.products.length],
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5 p-2 sm:p-2.5" style={{ backgroundColor: theme.bgPage }}>
      <div className="grid min-h-0 flex-1 grid-cols-5 gap-1.5">
        <div className="relative col-span-3 overflow-hidden rounded-2xl">
          <img
            src={theme.previewImage}
            alt={p0.name}
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
          <span className="absolute right-2 bottom-2">
            <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
          </span>
        </div>
        <div className="col-span-2 flex min-h-0 flex-col gap-1.5">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl">
            <img
              src={theme.previewImage}
              alt={p1.name}
              className="absolute inset-0 h-full w-full object-cover"
              style={{ filter: THUMB_FILTERS[1] }}
              loading="lazy"
            />
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/55 px-1.5 py-0.5 font-mono text-[7px] font-black text-white">
              {formatPrice(p1)}
            </span>
          </div>
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl">
            <img
              src={theme.previewImage}
              alt={p2.name}
              className="absolute inset-0 h-full w-full object-cover"
              style={{ filter: THUMB_FILTERS[2] }}
              loading="lazy"
            />
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/55 px-1.5 py-0.5 font-mono text-[7px] font-black text-white">
              {formatPrice(p2)}
            </span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 px-0.5">
        <span
          className="truncate font-heading text-[10px] font-black sm:text-[11px]"
          style={{ color: theme.textColor }}
        >
          {theme.storeName}
        </span>
        <span className="shrink-0 truncate text-[7px] font-bold opacity-70 sm:text-[8px]">
          {p0.name} • {formatPrice(p0)}
        </span>
      </div>
    </div>
  );
};

/** market — category tiles row first + horizontal product row + accent cart strip. */
const MarketBody: React.FC<BodyProps> = ({ theme }) => {
  const cats = [0, 1, 2].map((i) => theme.categories[i % theme.categories.length]);
  const prods = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  const cartTotal = theme.products[0].price + theme.products[1 % theme.products.length].price;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-2 sm:p-2.5" style={{ backgroundColor: theme.bgPage }}>
      <div className="flex items-center justify-between px-0.5">
        <span
          className="truncate font-heading text-[11px] font-black sm:text-[12px]"
          style={{ color: theme.textColor }}
        >
          {theme.storeName}
        </span>
        <span
          className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: theme.accent, color: theme.onAccent }}
        >
          <ShoppingBag className="h-3 w-3" />
          <span className="absolute -top-1 -left-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-[7px] font-black text-zinc-900 ring-1 ring-black/10">
            2
          </span>
        </span>
      </div>
      <div className="grid shrink-0 grid-cols-3 gap-1.5">
        {cats.map((c, i) => (
          <div key={`${c}-${i}`} className="relative h-12 overflow-hidden rounded-xl sm:h-14">
            <img
              src={theme.previewImage}
              alt={c}
              className="absolute inset-0 h-full w-full object-cover"
              style={{ filter: THUMB_FILTERS[i] || undefined }}
              loading="lazy"
            />
            <div className="absolute inset-0 bg-black/35" />
            <span className="absolute inset-x-0 bottom-1 text-center text-[7px] font-black text-white sm:text-[8px]">
              {c}
            </span>
          </div>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 gap-1.5 overflow-hidden">
        {prods.map((p, i) => (
          <div key={p.id} className="min-w-0 flex-1">
            <ProductMiniCard
              theme={theme}
              product={p}
              filter={THUMB_FILTERS[(i + 1) % THUMB_FILTERS.length]}
              imgClassName="h-9 sm:h-10"
            />
          </div>
        ))}
      </div>
      <div
        className="flex shrink-0 items-center justify-between rounded-full px-2.5 py-1.5"
        style={{ backgroundColor: theme.accent, color: theme.onAccent }}
      >
        <span className="flex items-center gap-1 text-[8px] font-black">
          <ShoppingBag className="h-3 w-3" />
          <span>2</span>
        </span>
        <span className="font-mono text-[8px] font-black">{cartTotal} ج.م</span>
      </div>
    </div>
  );
};

/** menu — dots chrome + compact banner + single-column menu list (thumb + name + price). */
const MenuBody: React.FC<BodyProps> = ({ theme }) => {
  const prods = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  return (
    <>
      <DotsBar bg={theme.cardBg} />
      <div className="relative h-[30%] shrink-0 overflow-hidden">
        <img
          src={theme.previewImage}
          alt={theme.template.name}
          className="absolute inset-0 h-full w-full object-cover"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-black/45" />
        <div className="absolute inset-0 z-10 flex flex-col items-start justify-center gap-1 p-2.5">
          <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
          <div className="max-w-full truncate font-heading text-[13px] leading-tight font-black text-white sm:text-base">
            {theme.storeName}
          </div>
        </div>
      </div>
      <div
        className="flex min-h-0 flex-1 flex-col justify-evenly px-2.5 py-1 sm:px-3"
        style={{ backgroundColor: theme.bgPage }}
      >
        {prods.map((p, i) => (
          <div
            key={p.id}
            className="flex items-center gap-2 border-b py-1 last:border-b-0"
            style={{ borderColor: withAlpha(theme.textColor, 0.12) }}
          >
            <img
              src={theme.previewImage}
              alt={p.name}
              className="h-8 w-8 shrink-0 rounded-lg object-cover sm:h-9 sm:w-9"
              style={{ filter: THUMB_FILTERS[i] || undefined }}
              loading="lazy"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[8px] font-bold sm:text-[9px]" style={{ color: theme.textColor }}>
                {p.name}
              </div>
              <div className="truncate text-[7px] opacity-60">{p.category}</div>
            </div>
            <span
              className="mx-0.5 hidden flex-1 border-b border-dotted sm:block"
              style={{ borderColor: withAlpha(theme.textColor, 0.35) }}
            />
            <span className="shrink-0 font-mono text-[8px] font-black sm:text-[9px]" style={{ color: theme.accent }}>
              {formatPrice(p)}
            </span>
          </div>
        ))}
      </div>
    </>
  );
};

/** lookbook — no chrome: dark full-bleed hero + full-width look card at the bottom. */
const LookbookBody: React.FC<BodyProps> = ({ theme }) => {
  const p0 = theme.products[0];
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
      <img
        src={theme.previewImage}
        alt={theme.template.name}
        className="absolute inset-0 h-full w-full object-cover opacity-85"
        loading="lazy"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/45" />
      <div className="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-2.5 sm:p-3">
        <span className="truncate font-heading text-[13px] font-black tracking-wide text-white drop-shadow sm:text-base">
          {theme.storeName}
        </span>
        <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
      </div>
      <div className="absolute inset-x-0 bottom-0 z-10 p-2.5 sm:p-3">
        <div className="line-clamp-2 font-heading text-[11px] leading-snug font-black text-white drop-shadow-sm sm:text-[13px]">
          {theme.template.description}
        </div>
        <div className="mt-2 flex items-center gap-2 overflow-hidden rounded-2xl border border-white/25 bg-white/95 p-1.5 text-zinc-900 shadow-lg">
          <img
            src={theme.previewImage}
            alt={p0.name}
            className="h-10 w-12 shrink-0 rounded-xl object-cover sm:h-11 sm:w-14"
            style={{ filter: THUMB_FILTERS[1] }}
            loading="lazy"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[8px] font-bold sm:text-[9px]">{p0.name}</div>
            <div className="font-mono text-[8px] font-black sm:text-[9px]" style={{ color: theme.accent }}>
              {formatPrice(p0)}
            </div>
          </div>
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: theme.accent, color: theme.onAccent }}
          >
            <ArrowUpRight className="h-3 w-3" />
          </span>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Public component: the angled dual-device collage of a showcase card
// (Task 6 clarification, 2026-12-06).
//
// Like the Easy Orders cards: a desktop preview tilted at a slight angle
// with a phone mockup overlapping it, on the template's own accent-tinted
// background (not EO's pale green). The desktop frame shows the family's
// real composition at 16/10; the phone frame shows the SAME composition
// scaled down (390px inner width, scale ~0.34) so both formats are legible
// and recognisably the same store. The phone render is the same static
// composition scaled — not a separate responsive render (a true 390px
// StorefrontPreview per card would be far too heavy for 214 cards).
// All 6 families render in both frames; menu/lookbook need no special
// case (their list / full-bleed bodies scale down cleanly).
// ---------------------------------------------------------------------------

interface TemplateCardCompositionProps {
  template: StudioTemplateMeta;
  onPreviewClick?: () => void;
}

export const TemplateCardComposition: React.FC<TemplateCardCompositionProps> = ({
  template,
  onPreviewClick,
}) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  const body = (
    <>
      {theme.family === 'classic' && <ClassicBody theme={theme} t={t} />}
      {theme.family === 'editorial' && <EditorialBody theme={theme} t={t} />}
      {theme.family === 'gallery' && <GalleryBody theme={theme} t={t} />}
      {theme.family === 'market' && <MarketBody theme={theme} t={t} />}
      {theme.family === 'menu' && <MenuBody theme={theme} t={t} />}
      {theme.family === 'lookbook' && <LookbookBody theme={theme} t={t} />}
    </>
  );
  return (
    <div
      onClick={onPreviewClick}
      className="template-collage relative w-full cursor-pointer select-none overflow-hidden px-4 pt-5 pb-16 sm:pb-20"
      style={{ backgroundColor: withAlpha(theme.accent, 0.1), color: theme.textColor }}
    >
      {/* Free badge on the preview (the template ships free with the package). */}
      <span
        className="absolute top-2 right-3 z-20 rounded-full px-2.5 py-1 text-[10px] font-black shadow"
        style={{ backgroundColor: theme.accent, color: theme.onAccent }}
      >
        {t('showcase.023')}
      </span>
      {/* Desktop frame, tilted at a slight angle. */}
      <div className="template-collage-desktop relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-black/10 bg-white shadow-xl">
        <div className="absolute inset-0 flex flex-col">{body}</div>
      </div>
      {/* Phone frame overlapping the desktop's bottom-left corner. The inner
          composition is 390px wide and scaled to the frame width
          (132px -> 0.338, 150px at sm -> 0.385); the frame's 9/19 aspect
          matches the 390x823 inner box at both scales. */}
      <div
        className="template-collage-phone absolute bottom-3 left-4 z-10 w-[132px] overflow-hidden rounded-[1.4rem] border-[3px] border-black/80 bg-white shadow-2xl sm:w-[150px]"
        style={{ aspectRatio: '9 / 19' }}
      >
        <div
          className="flex origin-top-left scale-[0.338] flex-col sm:scale-[0.385]"
          style={{ width: 390, height: 823 }}
        >
          {body}
        </div>
      </div>
    </div>
  );
};
