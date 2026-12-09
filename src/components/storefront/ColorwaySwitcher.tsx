// ColorwaySwitcher — Kicks hero: live colorway + angle switcher.
//
// Colorways red / white / black + angles side / sole / top, EU size
// pills 40–45, price + buy CTA. Photos come from resolveKicksPhoto
// (templateFeatures): only the two verified swoosh-free pool photos
// plus the product's own photo for black — never a broken image, never
// a copied logo. The chosen size + colorway ride into the cart line,
// so the cart state stays in sync with the hero selection.
//
// Kicks palette: snow-gray card #EEF1F6, Athletic Red #FF2E3B CTAs,
// Arcade Yellow #FFD600 deal badges, white bg, black text. Fluid
// widths only — fits 390px with zero horizontal overflow.

import React, { useState } from 'react';
import type { CustomProduct } from '../../types';
import {
  KICKS_ANGLES,
  KICKS_COLORWAYS,
  resolveKicksPhoto,
  type KicksAngle,
  type KicksColorway,
} from '../templateFeatures';

interface ColorwaySwitcherProps {
  product: CustomProduct;
  /** EU sizes (feature map quickSizes); falls back to the product's sizes. */
  sizes?: string[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice?: (n: number) => string;
  onAddToCart: (product: CustomProduct, size: string, color: string, qty: number) => void;
}

export const ColorwaySwitcher: React.FC<ColorwaySwitcherProps> = ({
  product,
  sizes,
  currency,
  accent,
  onAccText,
  formatPrice,
  onAddToCart,
}) => {
  const [colorway, setColorway] = useState<KicksColorway>('red');
  const [angle, setAngle] = useState<KicksAngle>('side');
  const euSizes = sizes && sizes.length > 0 ? sizes : product.sizes ?? [];
  const [size, setSize] = useState(euSizes.includes('43') ? '43' : euSizes[0] ?? '');
  const photo = resolveKicksPhoto(colorway, angle, product.imageUrl);
  const colorLabel = KICKS_COLORWAYS.find((c) => c.id === colorway)?.label ?? '';
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
      <div
        className="rounded-3xl overflow-hidden border border-black/10"
        style={{ backgroundColor: '#EEF1F6' }}
      >
        <div className="grid sm:grid-cols-2 gap-0">
          {/* Photo + angle tabs */}
          <div className="relative">
            <div className="relative aspect-square sm:aspect-auto sm:h-full bg-white/60">
              <img
                key={photo}
                src={photo}
                alt={product.name}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <span
                className="absolute top-3 right-3 px-3 py-1 rounded-full text-[11px] font-black text-black shadow"
                style={{ backgroundColor: '#FFD600' }}
              >
                الثاني بنصف الثمن
              </span>
            </div>
            <div className="absolute bottom-3 right-1/2 translate-x-1/2 flex gap-1.5 bg-white/90 backdrop-blur rounded-full p-1 shadow">
              {KICKS_ANGLES.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAngle(a.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-black whitespace-nowrap transition-colors ${
                    angle === a.id ? 'text-white' : 'text-slate-700'
                  }`}
                  style={angle === a.id ? { backgroundColor: accent } : undefined}
                  aria-pressed={angle === a.id}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          {/* Info: colorways, sizes, price, CTA */}
          <div className="p-4 sm:p-6 space-y-4 text-slate-900">
            <div>
              <span
                className="inline-block px-3 py-1 rounded-full text-[11px] font-black text-black"
                style={{ backgroundColor: '#FFD600' }}
              >
                دروب الأركيد 2026
              </span>
              <h3 className="font-black text-xl sm:text-2xl leading-snug mt-2" dir="auto">
                {product.name}
              </h3>
              <p className="text-xs font-bold opacity-60 mt-1 leading-relaxed">
                نعل طري مريح • خفة 240 جم • راحة طوال اليوم • استبدال مجاني للمقاس خلال 14 يوم
              </p>
            </div>

            <div>
              <p className="text-xs font-black mb-1.5">اختار اللون: {colorLabel}</p>
              <div className="flex items-center gap-2">
                {KICKS_COLORWAYS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setColorway(c.id)}
                    className={`w-9 h-9 rounded-full border-2 transition-all ${
                      colorway === c.id ? 'scale-110' : ''
                    }`}
                    style={{
                      backgroundColor: c.hex,
                      borderColor: colorway === c.id ? accent : 'rgba(0,0,0,0.15)',
                      boxShadow:
                        colorway === c.id ? `0 0 0 2px #FFFFFF, 0 0 0 4px ${accent}` : undefined,
                    }}
                    aria-label={`لون ${c.label}`}
                    aria-pressed={colorway === c.id}
                  />
                ))}
              </div>
            </div>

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

            <div className="flex items-baseline gap-2">
              <span className="font-black text-2xl" style={{ color: accent }}>
                {fmt(product.price)}
              </span>
              {product.originalPrice && product.originalPrice > product.price && (
                <span className="text-sm font-bold opacity-50 line-through">{fmt(product.originalPrice)}</span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => onAddToCart(product, size, colorLabel, 1)}
                className="flex-1 py-3.5 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-95"
                style={{ backgroundColor: '#FF2E3B', color: '#FFFFFF' }}
              >
                اطلب الآن — {fmt(product.price)}
              </button>
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('kicks-deal');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="px-5 py-3.5 rounded-full border-2 border-black/15 bg-white font-black text-xs transition-transform active:scale-95"
              >
                عرض الزوجين 50%
              </button>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-bold opacity-70">
              <span>شحن سريع 48 ساعة</span>
              <span>معاينة قبل الاستلام</span>
              <span>الدفع عند الاستلام</span>
              <span>استبدال مجاني</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
