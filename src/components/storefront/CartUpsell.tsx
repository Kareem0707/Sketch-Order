// CartUpsell — accessories / complete-the-look rows inside the cart.
//
// Resolves from the store's own products (keyword matches first, then
// the cheapest products, never anything already in the cart). Renders
// nothing when there is nothing to suggest.

import React from 'react';
import { Plus } from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { resolveUpsellProducts } from '../templateFeatures';

import { SmartStoreImage } from './SmartStoreImage';
interface CartUpsellProps {
  products: CustomProduct[];
  cart: CartItem[];
  keywords: string[];
  maxPrice?: number;
  title: string;
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice?: (n: number) => string;
  onAdd: (p: CustomProduct) => void;
}

export const CartUpsell: React.FC<CartUpsellProps> = ({
  products,
  cart,
  keywords,
  maxPrice,
  title,
  currency,
  accent,
  onAccText,
  formatPrice,
  onAdd,
}) => {
  const suggestions = resolveUpsellProducts(products, cart, keywords, maxPrice, 2);
  if (suggestions.length === 0) return null;
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);
  return (
    <div className="space-y-2">
      <p className="text-xs font-black">{title}</p>
      {suggestions.map((p) => (
        <div key={p.id} className="flex items-center gap-2 rounded-xl border border-black/10 p-2">
          <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={p.imageUrl} alt={p.name} className="w-10 h-10 rounded-lg object-cover shrink-0 bg-slate-100" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-black truncate" dir="auto">
              {p.name}
            </p>
            <p className="text-xs font-black opacity-70">{fmt(p.price)}</p>
          </div>
          <button
            type="button"
            onClick={() => onAdd(p)}
            className="shrink-0 px-3 py-1.5 rounded-full text-white text-xs font-black flex items-center gap-1 transition-transform active:scale-95"
            style={{ backgroundColor: accent, color: onAccText }}
          >
            <Plus className="w-3.5 h-3.5" />
            أضف
          </button>
        </div>
      ))}
    </div>
  );
};
