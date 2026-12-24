// Checkout mini cover (Module 1) — a miniature themed storefront for
// the OrderModal template-picker cards, replacing the raw heroImage
// thumb. Palette (bgPage / cardBg / accentColor / textColor), hero
// (previewImage) and the product shelf (DEFAULT_PRODUCTS_MAP — the
// same real demo products the live store uses) all come from the
// template meta, so each card reads as that template's own website:
// mini header (logo mark + store name + bag), framed hero with scrim,
// title and mini CTA, then a 3-product shelf.
//
// Deliberately NOT built on templateCardComposition.tsx: that module
// drags motion/auto-animate/storefront chrome into the checkout
// bundle. This is a static, decorative miniature (aria-hidden — the
// card button carries the accessible name) with tiny local contrast
// helpers mirroring contrastTextOn/ensureContrast there.
import React, { memo, useSyncExternalStore } from 'react';
import { ShoppingBag } from 'lucide-react';
import {
  DEFAULT_PRODUCTS_MAP,
  TEMPLATE_NICHES_MAP,
  buildFallbackProducts,
  templateDisplayName,
  type StudioTemplateMeta,
} from '../studioData';
import { BrandLogoMark } from '../storefront/BrandLogoMark';
import {
  getBrandPreviewSnapshotLite,
  isBrandPreviewActiveLite,
  mergePreviewProductsLite,
  nicheUrlsForTemplateLite,
  subscribeBrandPreviewLite,
} from '../../lib/brandPreviewRegistry';
import { brandPreviewNicheRelation } from '../../lib/brandPreviewNicheMatch';
import { useLanguage } from '../../i18n';

/** Downscale Unsplash URLs for miniature slots (heroes ship w=2048). */
export function miniThumbUrl(url: string, w: number): string {
  if (!url.includes('images.unsplash.com')) return url;
  return url.replace(/([?&])w=\d+/, `$1w=${w}`).replace(/([?&])q=\d+/, '$1q=70');
}

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Whichever of white / near-black reads better on `hex`. */
function contrastTextOn(hex: string): string {
  return contrastRatio('#FFFFFF', hex) >= contrastRatio('#111111', hex)
    ? '#FFFFFF'
    : '#111111';
}

function blendHex(hex: string, target: string, t: number): string {
  const parse = (h: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const a = parse(hex);
  const b = parse(target);
  return (
    '#' +
    a
      .map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** Walk `fg` toward black/white until it clears 4.5:1 on `bg`
 *  (miniature prices/CTAs — 7:1 cover law is for gallery covers;
 *  at 7px the walk to 7:1 would wash every accent to black/white). */
function ensureContrast(fg: string, bg: string, min = 4.5): string {
  if (contrastRatio(fg, bg) >= min) return fg;
  const target =
    contrastRatio('#000000', bg) >= contrastRatio('#FFFFFF', bg) ? '#000000' : '#FFFFFF';
  for (let t = 0.08; t <= 1.001; t += 0.04) {
    const c = blendHex(fg, target, Math.min(1, t));
    if (contrastRatio(c, bg) >= min) return c;
  }
  return target;
}

interface TemplateMiniCoverProps {
  meta: StudioTemplateMeta;
  /** Selected-state strip: header + hero only, no product shelf. */
  compact?: boolean;
  className?: string;
}

export const TemplateMiniCover: React.FC<TemplateMiniCoverProps> = memo(
  ({ meta, compact = false, className = '' }) => {
    const { lang } = useLanguage();
    // Brand Preview merge (module 1): same-niche keeps native
    // hero/products; off-niche adapts; logo/name always apply.
    const bp = useSyncExternalStore(
      subscribeBrandPreviewLite,
      getBrandPreviewSnapshotLite,
      getBrandPreviewSnapshotLite,
    );
    const bpActive = isBrandPreviewActiveLite(bp);
    const relation = bpActive
      ? brandPreviewNicheRelation(bp.data.niche, meta.id, TEMPLATE_NICHES_MAP[meta.id], meta.category)
      : 'none';
    const nicheUrls = bpActive
      ? nicheUrlsForTemplateLite(meta.id, bp.data, bp.urls, relation)
      : null;
    const heroImage = nicheUrls?.hero || meta.previewImage;
    const storeName =
      (bpActive && bp.data.storeName?.trim()) || templateDisplayName(meta.nameEn);
    const onAccent = contrastTextOn(meta.accentColor);
    const accentStrong = ensureContrast(meta.accentColor, onAccent, 3.5);
    const priceColor = ensureContrast(meta.accentColor, meta.cardBg);
    const nativeProducts = DEFAULT_PRODUCTS_MAP[meta.id] ?? buildFallbackProducts(meta);
    const products = (
      bpActive
        ? mergePreviewProductsLite(nativeProducts, bp.data, bp.urls.products, heroImage, meta.id, relation)
        : nativeProducts
    ).slice(0, 3);
    const ctaLabel = meta.eo?.heroCollectionLabel ?? 'تسوق الآن';

    return (
      <span
        aria-hidden="true"
        data-template-mini-cover={meta.id}
        className={`flex flex-col gap-1.5 p-1.5 select-none ${className}`}
        style={{ backgroundColor: meta.bgPage, color: meta.textColor }}
      >
        {/* Mini header: logo mark + store name + bag */}
        <span className="flex items-center gap-1.5 px-0.5">
          <BrandLogoMark
            templateSlug={meta.id}
            niche={TEMPLATE_NICHES_MAP[meta.id]}
            category={meta.category}
            storeName={storeName}
            customLogoUrl={bpActive ? bp.urls.logo : undefined}
            size={16}
            radius={5}
            background={accentStrong}
            color={onAccent}
          />
          {!(bpActive && bp.urls.logo && bp.data.showStoreNameWithLogo === false) && (
            <span className="min-w-0 flex-1 truncate text-[9px] font-black leading-none" dir="auto">
              {storeName}
            </span>
          )}
          <span
            className="relative flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: accentStrong, color: onAccent }}
          >
            <ShoppingBag className="h-2.5 w-2.5" strokeWidth={2.25} />
            <span className="absolute -top-0.5 -start-0.5 h-1.5 w-1.5 rounded-full bg-white ring-1 ring-black/15" />
          </span>
        </span>

        {/* Framed hero: image + scrim + title + mini CTA */}
        <span
          className={`relative block overflow-hidden rounded-lg border ${
            compact ? 'h-11' : 'h-[54px]'
          }`}
          style={{ borderColor: `${meta.accentColor}55`, backgroundColor: `${meta.accentColor}33` }}
        >
          <img
            src={miniThumbUrl(heroImage, 400)}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
            onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
          />
          <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
          <span className="absolute inset-x-1.5 bottom-1.5 flex items-end justify-between gap-1.5">
            {!compact && (
              <span className="min-w-0 truncate text-[9px] font-black leading-tight text-white">
                {meta.categoryBadge}
              </span>
            )}
            <span
              className="max-w-[65%] shrink-0 truncate whitespace-nowrap rounded-full px-1.5 py-0.5 text-[7px] font-black leading-none"
              style={{ backgroundColor: accentStrong, color: onAccent }}
            >
              {ctaLabel}
            </span>
          </span>
        </span>

        {/* Mini product shelf: real demo products on cardBg */}
        {!compact && (
          <span className="grid grid-cols-3 gap-1.5">
            {products.map((product) => (
              <span
                key={product.id}
                className="min-w-0 overflow-hidden rounded-md border p-0.5"
                style={{
                  backgroundColor: meta.cardBg,
                  borderColor: `${meta.textColor}22`,
                }}
              >
                <img
                  src={miniThumbUrl(product.imageUrl, 160)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="block h-8 w-full overflow-hidden rounded-[4px] object-cover"
                  onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                />
                <span className="mt-0.5 block truncate px-0.5 text-[6.5px] font-bold leading-tight opacity-80">
                  {product.name}
                </span>
                <span
                  className="block truncate whitespace-nowrap px-0.5 text-[6.5px] font-black leading-tight tabular-nums"
                  style={{ color: priceColor }}
                >
                  {product.price} {lang === 'en' ? 'EGP' : 'ج.م'}
                </span>
              </span>
            ))}
          </span>
        )}
      </span>
    );
  },
);
TemplateMiniCover.displayName = 'TemplateMiniCover';
