// ---------------------------------------------------------------------------
// ProductVariantBits — shared storefront pieces for Module 7 colour
// variants: the swatch row, the crossfading card photo, promo / stock
// badges, and the selection hook every card surface uses so a swatch
// click instantly swaps the photo to that colour's gallery.
//
// Used by: templateCardComposition interactive cards (modal/demo),
// QuickViewDrawer, TenantLiveStore cards, StoreProductPage.
// Crossfade is opacity-only and disabled under prefers-reduced-motion.
// ---------------------------------------------------------------------------

import React, { useEffect, useMemo, useState } from 'react';
import { Flame } from 'lucide-react';
import type { CustomProduct, ProductColorVariant } from '../../types';
import { SmartStoreImage } from './SmartStoreImage';
import {
  galleryForVariant,
  isLowStock,
  isSoldOut,
  promoBadgeLabel,
  variantsOf,
} from './productVariants';

/**
 * Per-card variant selection. Resets when the product identity changes
 * (same card slot reused for another product after filtering).
 */
export function useVariantSelection(product: CustomProduct) {
  const variants = useMemo(() => variantsOf(product), [product]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    setSelectedId(null);
  }, [product.id]);
  const selected: ProductColorVariant | null =
    variants.find((v) => v.id === selectedId) ?? null;
  const gallery = galleryForVariant(product, selected);
  return { variants, selected, selectedId, setSelectedId, gallery, mainImage: gallery[0] };
}

/**
 * Card photo that crossfades when `src` changes (swatch click). The
 * previous photo stays mounted underneath while the new one fades in
 * over it; reduced-motion users get an instant swap.
 */
export const CrossfadeStoreImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  slot?: React.ComponentProps<typeof SmartStoreImage>['slot'];
  loading?: 'lazy' | 'eager';
}> = ({ src, alt, className, slot, loading }) => {
  const [shown, setShown] = useState(src);
  const [prev, setPrev] = useState<string | null>(null);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (src === shown) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setShown(src);
      setPrev(null);
      return;
    }
    setPrev(shown);
    setShown(src);
    setFading(true);
    const id = window.setTimeout(() => {
      setPrev(null);
      setFading(false);
    }, 320);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return (
    <span className="relative block h-full w-full" data-variant-photo={src}>
      {prev && (
        <SmartStoreImage
          src={prev}
          alt=""
          slot={slot}
          className={`${className ?? ''} absolute inset-0`}
          loading={loading}
          aria-hidden="true"
        />
      )}
      <SmartStoreImage
        key={shown}
        src={shown}
        alt={alt}
        slot={slot}
        className={`${className ?? ''} relative ${fading ? 'variant-photo-in' : ''}`}
        loading={loading}
      />
      <style>{`@keyframes variantPhotoIn{from{opacity:0}to{opacity:1}}.variant-photo-in{animation:variantPhotoIn .3s ease both}@media (prefers-reduced-motion: reduce){.variant-photo-in{animation:none}}`}</style>
    </span>
  );
};

/** Clickable colour swatches for a card / quick-view / product page. */
export const VariantSwatchRow: React.FC<{
  variants: ProductColorVariant[];
  selectedId: string | null;
  onSelect: (v: ProductColorVariant) => void;
  /** Ring colour for the active swatch (template accent). */
  accent?: string;
  size?: number;
  className?: string;
}> = ({ variants, selectedId, onSelect, accent = '#D9722B', size = 18, className }) => {
  if (variants.length === 0) return null;
  return (
    <span className={`flex flex-wrap items-center gap-1.5 ${className ?? ''}`} data-variant-swatches>
      {variants.map((v) => {
        const active = v.id === selectedId;
        return (
          <button
            key={v.id}
            type="button"
            title={v.nameAr}
            aria-label={v.nameAr}
            aria-pressed={active}
            data-variant-swatch={v.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(v);
            }}
            className="shrink-0 rounded-full border transition-transform hover:scale-110 motion-reduce:transition-none motion-reduce:hover:scale-100"
            style={{
              width: size,
              height: size,
              backgroundColor: v.hex,
              borderColor: 'rgba(0,0,0,0.18)',
              boxShadow: active ? `0 0 0 2px #fff, 0 0 0 4px ${accent}` : undefined,
              transform: active ? 'scale(1.12)' : undefined,
            }}
          />
        );
      })}
    </span>
  );
};

/** Promo badge pill (الأكثر مبيعاً / جديد / عرض خاص / شحن مجاني). */
export const PromoBadge: React.FC<{ product: CustomProduct; className?: string }> = ({
  product,
  className,
}) => {
  const label = promoBadgeLabel(product.promoBadge);
  if (!label) return null;
  return (
    <span
      data-promo-badge={product.promoBadge}
      className={`inline-flex max-w-full items-center gap-1 truncate rounded-full bg-amber-400 px-2.5 py-1 text-[10px] font-black text-amber-950 shadow-sm ${className ?? ''}`}
    >
      {product.promoBadge === 'new' && <Flame className="h-3 w-3 shrink-0" aria-hidden="true" />}
      {label}
    </span>
  );
};

/** نفذت الكمية / آخر قطع محدودة badge (null when plainly in stock). */
export const StockBadge: React.FC<{ product: CustomProduct; className?: string }> = ({
  product,
  className,
}) => {
  if (isSoldOut(product)) {
    return (
      <span
        data-stock-badge="sold-out"
        className={`inline-flex max-w-full items-center truncate rounded-full bg-slate-900/85 px-2.5 py-1 text-[10px] font-black text-white ${className ?? ''}`}
      >
        نفذت الكمية
      </span>
    );
  }
  if (isLowStock(product)) {
    return (
      <span
        data-stock-badge="low-stock"
        className={`inline-flex max-w-full items-center truncate rounded-full bg-orange-100 px-2.5 py-1 text-[10px] font-black text-orange-800 ${className ?? ''}`}
      >
        آخر قطع محدودة
        {product.stockQuantity != null && product.stockQuantity > 0
          ? ` — باقي ${product.stockQuantity}`
          : ''}
      </span>
    );
  }
  return null;
};

/**
 * THE card badge (Module 3 anti-overlap): a product card shows at
 * most ONE badge over/in its thumbnail. Priority: sold-out (blocks
 * purchase) > low-stock (availability truth) > discount % (money) >
 * promo (marketing). Detail surfaces (quick view / product page) may
 * still show promo + stock side by side in flow — cards may not.
 * `discountPct` is opt-in so callers that already render a discount
 * badge elsewhere on the card keep exactly one badge total by
 * passing it here instead.
 */
export const ProductCardBadge: React.FC<{
  product: CustomProduct;
  discountPct?: number;
  discountPulse?: boolean;
  className?: string;
}> = ({ product, discountPct, discountPulse, className }) => {
  if (isSoldOut(product) || isLowStock(product)) {
    return <StockBadge product={product} className={className} />;
  }
  if (discountPct != null && discountPct > 0) {
    return (
      <span
        data-discount-badge={discountPct}
        className={`inline-flex max-w-full items-center truncate rounded-full bg-red-600 px-2 py-1 text-[11px] font-black text-white ${discountPulse ? 'discount-pulse' : ''} ${className ?? ''}`}
      >
        خصم {discountPct}%
      </span>
    );
  }
  return <PromoBadge product={product} className={className} />;
};
