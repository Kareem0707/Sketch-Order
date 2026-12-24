// StickyBuyBar — shared sticky bottom buy bar for the feature
// templates (set / mada / volt) when the template's eo block does not
// already enable the easy-orders sticky bar. Same look as the eo bar:
// hero product thumb + name + price + buy CTA. The caller hides it
// while the cart / checkout / product page is open.

import React from 'react';
import type { CustomProduct } from '../../types';

import { SmartStoreImage } from './SmartStoreImage';
interface StickyBuyBarProps {
  product: CustomProduct;
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice?: (n: number) => string;
  buyLabel?: string;
  onOpenProduct: (p: CustomProduct) => void;
}

export const StickyBuyBar: React.FC<StickyBuyBarProps> = ({
  product,
  currency,
  accent,
  onAccText,
  formatPrice,
  buyLabel = 'إتمام الطلب',
  onOpenProduct,
}) => {
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);
  return (
    <>
      <div className="store-cart slide-up-in fixed bottom-0 inset-x-0 z-40 border-t border-black/10 bg-white/95 backdrop-blur px-4 py-3 flex items-center gap-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] text-slate-900">
        <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={product.imageUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-black truncate" dir="auto">
            {product.name}
          </p>
          <p className="text-xs font-black" style={{ color: 'var(--acc, #D9722B)' }}>
            {fmt(product.price)}
          </p>
        </div>
        <button
          type="button"
          data-primary-cta
          onClick={() => onOpenProduct(product)}
          className="min-h-11 px-5 py-2.5 rounded-full text-white font-black text-xs shadow-md transition-transform active:scale-95"
          style={{ backgroundColor: accent, color: onAccText }}
        >
          {buyLabel}
        </button>
      </div>
      <div className="h-16" aria-hidden="true" />
    </>
  );
};
