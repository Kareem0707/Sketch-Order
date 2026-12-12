// ---------------------------------------------------------------------------
// Product colour variants — Module 7 pro product editor (2026-12-12).
//
// Pure helpers shared by the Studio editor, the demo/modal cards, the
// quick-view drawer, the live store and the product page, so every
// surface resolves "which photos belong to the selected colour" the
// same way:
//
//   selected variant images  ->  default gallery  ->  [imageUrl]
//
// Backwards compatibility: products saved before Module 7 carry only
// `imageUrl` + legacy `colors: {name, hex}[]`. variantsOf() maps those
// to image-less variants, so swatches still render and simply keep the
// default photo. Nothing here mutates the product.
// ---------------------------------------------------------------------------

import type {
  CustomProduct,
  ProductColorVariant,
  ProductPromoBadge,
} from '../../types';

/** Caps that keep the base64-in-config payload sane (see worker F report). */
export const MAX_GALLERY_IMAGES = 5;
export const MAX_VARIANT_IMAGES = 4;

export interface CuratedColor {
  nameAr: string;
  hex: string;
}

/** The 20 ready-made swatches of the pro editor (5×4 grid). */
export const CURATED_COLORS: CuratedColor[] = [
  { nameAr: 'أسود', hex: '#111215' },
  { nameAr: 'أبيض', hex: '#FFFFFF' },
  { nameAr: 'رمادي غامق', hex: '#4B5563' },
  { nameAr: 'رمادي فاتح', hex: '#D1D5DB' },
  { nameAr: 'كحلي', hex: '#1E3A5F' },
  { nameAr: 'أزرق ملكي', hex: '#2563EB' },
  { nameAr: 'سماوي', hex: '#38BDF8' },
  { nameAr: 'تيفاني', hex: '#14B8A6' },
  { nameAr: 'أخضر زمردي', hex: '#059669' },
  { nameAr: 'زيتوني', hex: '#556B2F' },
  { nameAr: 'بيج', hex: '#E5D3B3' },
  { nameAr: 'جملي', hex: '#C18A50' },
  { nameAr: 'بني', hex: '#6B4226' },
  { nameAr: 'أصفر', hex: '#FACC15' },
  { nameAr: 'برتقالي', hex: '#F97316' },
  { nameAr: 'أحمر', hex: '#EF4444' },
  { nameAr: 'نبيتي', hex: '#881337' },
  { nameAr: 'وردي', hex: '#F472B6' },
  { nameAr: 'موف / بنفسجي', hex: '#7C3AED' },
  { nameAr: 'ذهبي', hex: '#D4AF37' },
];

const normHex = (hex: string): string => {
  const h = hex.trim().toLowerCase();
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(h);
  if (!m) return h;
  const body = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return `#${body}`;
};

const rgbOf = (hex: string): [number, number, number] | null => {
  const h = normHex(hex);
  if (!/^#[0-9a-f]{6}$/.test(h)) return null;
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Nearest curated swatch by RGB distance (legacy hex -> named colour). */
export function nearestCuratedColor(hex: string): CuratedColor {
  const rgb = rgbOf(hex);
  if (!rgb) return CURATED_COLORS[0];
  let best = CURATED_COLORS[0];
  let bestDist = Infinity;
  for (const c of CURATED_COLORS) {
    const o = rgbOf(c.hex)!;
    // Weighted distance (redmean approximation) — closer to perception
    // than plain Euclidean for naming purposes.
    const rm = (rgb[0] + o[0]) / 2;
    const dr = rgb[0] - o[0];
    const dg = rgb[1] - o[1];
    const db = rgb[2] - o[2];
    const d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export const isCuratedHex = (hex: string): boolean =>
  CURATED_COLORS.some((c) => normHex(c.hex) === normHex(hex));

let variantSeq = 0;
export const newVariantId = (): string =>
  `cv-${Date.now().toString(36)}-${(variantSeq++).toString(36)}`;

/**
 * The product's colour variants, migrating legacy `colors` on the fly.
 * A legacy entry whose name is just its hex (the old editor/portal
 * convention) gets the nearest curated Arabic name; a real merchant
 * name is kept. The original hex is always preserved — no data loss.
 */
export function variantsOf(product: CustomProduct): ProductColorVariant[] {
  if (product.colorVariants && product.colorVariants.length > 0) {
    return product.colorVariants;
  }
  return (product.colors ?? []).map((c, i) => {
    const nameIsHex = normHex(c.name) === normHex(c.hex) || /^#?[0-9a-f]{3,6}$/i.test(c.name.trim());
    return {
      id: `legacy-${i}-${normHex(c.hex).slice(1)}`,
      nameAr: nameIsHex ? nearestCuratedColor(c.hex).nameAr : c.name,
      hex: c.hex,
      images: [],
    };
  });
}

/** Default gallery (never empty): gallery[] -> [imageUrl]. */
export function defaultGalleryOf(product: CustomProduct): string[] {
  const g = (product.gallery ?? []).filter(Boolean);
  return g.length > 0 ? g.slice(0, MAX_GALLERY_IMAGES) : [product.imageUrl];
}

/**
 * Photos to show for a selected variant: the variant's own photos when
 * it has any, otherwise the default gallery.
 */
export function galleryForVariant(
  product: CustomProduct,
  variant: ProductColorVariant | null | undefined,
): string[] {
  const own = (variant?.images ?? []).filter(Boolean);
  return own.length > 0 ? own.slice(0, MAX_VARIANT_IMAGES) : defaultGalleryOf(product);
}

/** Hidden from the storefront (إظهار في المتجر off). Absent = shown. */
export const isHiddenProduct = (p: CustomProduct): boolean => p.visible === false;

/** نفذت الكمية — add-to-cart disabled, badge shown. */
export const isSoldOut = (p: CustomProduct): boolean => p.stockStatus === 'sold-out';

/** آخر قطع محدودة. */
export const isLowStock = (p: CustomProduct): boolean => p.stockStatus === 'low-stock';

/** Arabic storefront label for a promo badge (null = render nothing). */
export function promoBadgeLabel(badge: ProductPromoBadge | undefined): string | null {
  switch (badge) {
    case 'best-seller':
      return 'الأكثر مبيعاً';
    case 'new':
      return 'جديد 🔥';
    case 'special-offer':
      return 'عرض خاص';
    case 'free-shipping':
      return 'شحن مجاني';
    default:
      return null;
  }
}

/** Savings vs compare-at price: { pct, amount } or null when no saving. */
export function savingsOf(
  price: number,
  originalPrice: number | undefined,
): { pct: number; amount: number } | null {
  if (!originalPrice || !Number.isFinite(price) || price <= 0 || originalPrice <= price) {
    return null;
  }
  return {
    pct: Math.round((1 - price / originalPrice) * 100),
    amount: Math.round(originalPrice - price),
  };
}
