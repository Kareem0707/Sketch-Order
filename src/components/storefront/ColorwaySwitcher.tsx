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
//
// Module 6 (10-module upgrade, Worker C): the split is a CONTAINER
// query, not a viewport breakpoint. The old sm:grid-cols-2 split this
// detailed spotlight (photo+title+desc+swatches+sizes+price+CTA) into
// two squeezed columns inside the Studio's 390px phone frame on a
// desktop browser — price wrapped to 2 lines, CTA became a vertical
// pill colliding with the عرض button. Now: grid-cols-1 below a 40rem (640px)
// container (stacked: aspect-[4/3] photo, p-4 info, single-line
// price+CTA row), @[40rem]:grid-cols-2 above it. The section is its own
// @container so it behaves in Studio frame / live store / modal alike.

import React, { useState } from 'react';
import type { CustomProduct } from '../../types';
import {
  KICKS_ANGLES,
  KICKS_COLORWAYS,
  resolveKicksPhoto,
  type KicksAngle,
  type KicksColorway,
} from '../templateFeatures';

import { SmartStoreImage } from './SmartStoreImage';
import { variantPolicyFor } from '../../utils/variantPolicy';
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
  const euSizes = variantPolicyFor({ ...product, sizes: sizes && sizes.length > 0 ? sizes : product.sizes }).options;
  const [size, setSize] = useState(euSizes.includes('43') ? '43' : euSizes[0] ?? '');
  const photo = resolveKicksPhoto(colorway, angle, product.imageUrl);
  const colorLabel = KICKS_COLORWAYS.find((c) => c.id === colorway)?.label ?? '';
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);

  return (
    <section className="@container mx-auto w-full max-w-[1280px] px-[clamp(16px,3.125cqw,40px)] pt-4">
      <div
        className="rounded-3xl overflow-hidden border border-black/10"
        style={{ backgroundColor: '#EEF1F6' }}
      >
        <div className="grid grid-cols-1 gap-0 @[40rem]:grid-cols-2">
          {/* Photo + angle tabs */}
          <div className="relative p-3 pb-0 @[40rem]:p-0">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-white/60 @[40rem]:aspect-auto @[40rem]:h-full @[40rem]:rounded-none">
              <SmartStoreImage loading="lazy" decoding="async"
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
            <div className="absolute bottom-3 right-1/2 flex translate-x-1/2 gap-1.5 rounded-full bg-white/90 p-1 shadow backdrop-blur">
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
          <div className="flex flex-col gap-3 p-4 text-slate-900 @[40rem]:gap-4 @[40rem]:p-6">
            <div>
              <span
                className="inline-block px-3 py-1 rounded-full text-[11px] font-black text-black"
                style={{ backgroundColor: '#FFD600' }}
              >
                دروب الأركيد 2026
              </span>
              <h3 className="mt-2 text-xl leading-tight font-extrabold @[40rem]:text-2xl" dir="auto">
                {product.name}
              </h3>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed font-bold opacity-60">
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
                <div className="grid grid-cols-6 gap-1.5">
                  {euSizes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSize(s)}
                      className={`px-1 py-2 rounded-xl border text-sm font-black whitespace-nowrap transition-colors ${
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

            <div className="flex w-full min-w-0 items-center gap-3 pt-2">
              <span className="flex shrink-0 flex-col items-start leading-none">
                {product.originalPrice && product.originalPrice > product.price && (
                  <span className="text-xs font-bold whitespace-nowrap opacity-50 line-through">
                    {fmt(product.originalPrice)}
                  </span>
                )}
                <span className="text-2xl font-black whitespace-nowrap" style={{ color: accent }}>
                  {fmt(product.price)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onAddToCart(product, size, colorLabel, 1)}
                className="h-11 min-w-0 flex-1 rounded-xl px-4 text-sm font-black whitespace-nowrap text-white shadow-lg transition-transform active:scale-95"
                style={{ backgroundColor: '#FF2E3B', color: '#FFFFFF' }}
              >
                اطلب الآن ←
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById('kicks-deal');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="h-11 w-full rounded-xl border-2 border-black/15 bg-white px-5 text-xs font-black whitespace-nowrap transition-transform active:scale-95 @[40rem]:w-auto @[40rem]:self-start"
            >
              عرض الزوجين 50%
            </button>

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
