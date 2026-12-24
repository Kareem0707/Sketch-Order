// LookbookStrip — Kaset horizontal lookbook.
//
// Native horizontal scrolling + arrow buttons only. Deliberately NO
// pointer-capture drag: the StudioScrollRow lesson — capture only after
// movement, and native scroll already does that. RTL-aware: in an RTL
// container the next items sit to the left, so "next" scrolls negative.

import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { CustomProduct } from '../../types';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreLanguage } from './storeLanguage';
interface LookbookStripProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  title?: string;
  formatPrice?: (n: number) => string;
  onOpenProduct: (p: CustomProduct) => void;
  onAddToCart: (p: CustomProduct, size?: string, color?: string, qty?: number) => void;
}

export const LookbookStrip: React.FC<LookbookStripProps> = ({
  products,
  currency,
  accent,
  onAccText,
  title = 'أحدث المطبوعات',
  formatPrice,
  onOpenProduct,
  onAddToCart,
}) => {
  const { st } = useStoreLanguage();
  const rowRef = useRef<HTMLDivElement>(null);
  if (products.length === 0) return null;
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);

  const scroll = (dir: 1 | -1) => {
    const el = rowRef.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollBy({ left: dir * (rtl ? -1 : 1) * 320, behavior: 'smooth' });
  };

  return (
    <section className="@container max-w-[1380px] mx-auto pt-4"><div className="px-4 @[40rem]:px-6">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-black text-lg">{title}</h3>
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scroll(-1)}
            className="w-9 h-9 rounded-full border border-black/15 flex items-center justify-center"
            aria-label="السابق"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            className="w-9 h-9 rounded-full border border-black/15 flex items-center justify-center"
            aria-label="التالي"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </span>
      </div>
      <div ref={rowRef} className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-none">
        {products.map((p) => (
          <article
            key={p.id}
            className="w-44 shrink-0 snap-start rounded-3xl overflow-hidden border border-black/10 bg-white text-slate-900 cursor-pointer"
            onClick={() => onOpenProduct(p)}
          >
            <div className="relative aspect-square bg-slate-100 overflow-hidden">
              <SmartStoreImage loading="lazy" decoding="async" src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
              {p.originalPrice && p.originalPrice > p.price && (
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black">
                  خصم {Math.round((1 - p.price / p.originalPrice) * 100)}%
                </span>
              )}
            </div>
            <div className="p-2.5 space-y-1">
              <h4 className="font-black text-xs leading-snug line-clamp-2 min-h-8" dir="auto">
                {p.name}
              </h4>
              <p className="font-black text-sm">{fmt(p.price)}</p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  // Prompt2: multi-size CTA opens product to choose size.
                  if ((p.sizes?.length ?? 0) > 1) { onOpenProduct(p); return; }
                  onAddToCart(p, p.sizes?.[0] ?? '', p.colors?.[0]?.name ?? '', 1);
                }}
                className="w-full py-2 rounded-full text-white font-black text-xs flex items-center justify-center gap-1 transition-transform active:scale-95"
                style={{ backgroundColor: accent, color: onAccText }}
              >
                <Plus className="w-3.5 h-3.5" />
                {(p.sizes?.length ?? 0) > 1 ? st('اختر المقاس وأضف') : st('أضف للسلة')}
              </button>
            </div>
          </article>
        ))}
      </div>
    </div></section>
  );
};
