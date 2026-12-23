// BundleCalculator — Kicks "Buy 1 Get 2nd 50% Off" deal calculator.
//
// Two options (1 pair / 2 pairs), totals computed from the product's
// real price (2 pairs = price + half price: at 1,490 EGP that is 2,235,
// saving 745) and animated with the lightweight CountUp — no NumberFlow
// in the project. The 2-pair option also grants free shipping + a free
// socks gift, matching the spec. The CTA adds the chosen quantity at
// the chosen EU size straight to the cart, so the cart-level secondHalf
// bundle rule (templateFeatures) prices it the same way — the discount
// flows into the order total, not just the display.
//
// Kicks palette: snow-gray card #EEF1F6, Athletic Red #FF2E3B CTAs,
// Arcade Yellow #FFD600 deal badges. Fluid widths only — fits 390px.

import React, { useMemo, useState } from 'react';
import type { CustomProduct } from '../../types';
import { CountUp } from './CountUp';
import { variantPolicyFor } from '../../utils/variantPolicy';

interface BundleCalculatorProps {
  product: CustomProduct;
  /** EU sizes (feature map quickSizes); falls back to the product's sizes. */
  sizes?: string[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice?: (n: number) => string;
  onAddToCart: (product: CustomProduct, size: string, color: string, qty: number) => void;
}

export const BundleCalculator: React.FC<BundleCalculatorProps> = ({
  product,
  sizes,
  currency,
  accent,
  onAccText,
  formatPrice,
  onAddToCart,
}) => {
  const euSizes = variantPolicyFor({ ...product, sizes: sizes && sizes.length > 0 ? sizes : product.sizes }).options;
  const [size, setSize] = useState(euSizes.includes('43') ? '43' : euSizes[0] ?? '');
  const [pairs, setPairs] = useState<1 | 2>(2);
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);

  const calc = useMemo(() => {
    const unit = product.price;
    const oneTotal = unit;
    const twoTotal = Math.round(unit * 1.5);
    const twoWas = unit * 2;
    return {
      oneTotal,
      twoTotal,
      twoSave: twoWas - twoTotal,
      total: pairs === 1 ? oneTotal : twoTotal,
    };
  }, [product.price, pairs]);

  return (
    <section id="kicks-deal" className="@container max-w-[1380px] mx-auto pt-4"><div className="px-4 @[40rem]:px-6">
      <div
        className="rounded-3xl overflow-hidden border border-black/10"
        style={{ backgroundColor: '#EEF1F6' }}
      >
        <div
          className="px-4 py-2.5 text-center text-sm font-black text-black"
          style={{ backgroundColor: '#FFD600' }}
        >
          عرض الأركيد: اشتري زوج واحصل على الثاني بنصف الثمن
        </div>
        <div className="p-4 @[40rem]:p-5 space-y-3 text-slate-900">
          {euSizes.length > 0 && (
            <div>
              <p className="text-xs font-black mb-1.5">مقاسك الفوري:</p>
              <div className="flex items-center gap-1.5 flex-wrap">
                {euSizes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSize(s)}
                    className={`min-w-10 px-2.5 py-2 rounded-xl border text-sm font-black transition-colors ${
                      size === s ? 'text-white border-transparent' : 'border-black/15 bg-white'
                    }`}
                    style={size === s ? { backgroundColor: accent, color: onAccText } : undefined}
                    aria-pressed={size === s}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPairs(1)}
              className={`rounded-2xl border-2 p-3 text-right transition-all ${
                pairs === 1 ? 'border-transparent bg-white shadow' : 'border-black/10 bg-white/60'
              }`}
              style={pairs === 1 ? { boxShadow: `0 0 0 2px ${accent}` } : undefined}
              aria-pressed={pairs === 1}
            >
              <span className="block text-xs font-black">زوج واحد فقط</span>
              <span className="block font-black text-lg mt-1">{fmt(calc.oneTotal)}</span>
            </button>
            <button
              type="button"
              onClick={() => setPairs(2)}
              className={`relative rounded-2xl border-2 p-3 text-right transition-all ${
                pairs === 2 ? 'border-transparent bg-white shadow' : 'border-black/10 bg-white/60'
              }`}
              style={pairs === 2 ? { boxShadow: `0 0 0 2px ${accent}` } : undefined}
              aria-pressed={pairs === 2}
            >
              <span
                className="absolute -top-2.5 right-3 px-2 py-0.5 rounded-full text-[10px] font-black text-black"
                style={{ backgroundColor: '#FFD600' }}
              >
                الأكثر توفيراً
              </span>
              <span className="block text-xs font-black">زوجين — الثاني بنصف الثمن</span>
              <span className="block font-black text-lg mt-1">{fmt(calc.twoTotal)}</span>
              <span className="block text-[11px] font-bold opacity-60">
                <span className="line-through">{fmt(calc.twoTotal + calc.twoSave)}</span>
                {' '}وفّر {fmt(calc.twoSave)}
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3">
            <span className="text-xs font-black opacity-70">
              الإجمالي {pairs === 2 ? '— شحن مجاني + شراب هدية' : ''}:
            </span>
            <CountUp
              value={calc.total}
              format={fmt}
              className="font-black text-xl"
            />
          </div>
          {pairs === 2 && (
            <p className="text-[11px] font-bold opacity-70 text-center">
              وفّرت {fmt(calc.twoSave)} + شحن مجاني + شراب هدية مع الزوجين
            </p>
          )}

          <button
            type="button"
            onClick={() => onAddToCart(product, size, '', pairs)}
            className="w-full py-3.5 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-95"
            style={{ backgroundColor: '#FF2E3B', color: '#FFFFFF' }}
          >
            {pairs === 2 ? 'أضف الزوجين للسلة' : 'أضف للسلة'} — <CountUp value={calc.total} format={fmt} />
          </button>
        </div>
      </div>
    </div></section>
  );
};
