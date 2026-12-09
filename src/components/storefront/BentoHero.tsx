// BentoHero — Teko asymmetric Bento Grid hero (Smart Gadgets Funnel).
//
// Desktop: media tile (hero product + 15-sec demo button) spans the
// left, headline tile the right, 3 problem-solution micro-cards below,
// navy trust bar at the bottom. Mobile (390px): stacked — media first,
// then headline, micro-cards as a compact 3-up row, trust bar 2×2.
// The copy is the Teko funnel copy (no-cables / cool charging /
// pocket-size) — same pattern as the Kicks-specific ColorwaySwitcher.
//
// The demo button opens DemoVideoModal; the video URL comes from
// eo.demoVideoUrl (unset -> graceful placeholder, never a broken
// player). Primary CTA opens the product page (the 1-step COD form
// lives there); "شوف المقارنة" scrolls to the comparison block.

import React, { useState } from 'react';
import { Plug, Snowflake, Plane, Play, Star, Truck, ShieldCheck, BadgeCheck } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { DemoVideoModal } from './DemoVideoModal';

interface BentoHeroProps {
  /** Hero product (Teko's 3-in-1 charger, products[0]). */
  product: CustomProduct;
  currency: string;
  accent: string;
  onAccText: string;
  /** Deep trust navy for chips + trust bar. Default #0B162C. */
  navy?: string;
  /** Configurable video URL (eo.demoVideoUrl). Undefined -> placeholder. */
  videoUrl?: string;
  formatPrice?: (n: number) => string;
  onOpenProduct: (p: CustomProduct) => void;
}

const MICRO_CARDS = [
  {
    icon: Plug,
    title: 'وداعاً للأسلاك',
    subtitle: 'شاحن واحد لـ 3 أجهزة',
  },
  {
    icon: Snowflake,
    title: 'شحن بارد وآمن',
    subtitle: 'حماية ذكية ضد الحرارة',
  },
  {
    icon: Plane,
    title: 'بحجم الجيب',
    subtitle: 'ينطوي في ثانية للسفر',
  },
] as const;

const TRUST_ITEMS = [
  { icon: Truck, label: 'شحن سريع 48 ساعة' },
  { icon: BadgeCheck, label: 'فحص المنتج قبل الدفع' },
  { icon: ShieldCheck, label: 'الدفع عند الاستلام' },
  { icon: Star, label: 'ضمان استبدال سنة' },
] as const;

export const BentoHero: React.FC<BentoHeroProps> = ({
  product,
  currency,
  accent,
  onAccText,
  navy = '#0B162C',
  videoUrl,
  formatPrice,
  onOpenProduct,
}) => {
  const [videoOpen, setVideoOpen] = useState(false);
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);
  const discount =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round((1 - product.price / product.originalPrice) * 100)
      : 0;

  const scrollToCompare = () => {
    const el = document.getElementById('teko-compare');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-4">
      <div className="grid gap-4 md:grid-cols-5">
        {/* Media tile: hero product + demo button + deal badge. */}
        <div className="md:col-span-3 relative rounded-3xl overflow-hidden bg-white border border-slate-200 min-h-[280px] sm:min-h-[360px]">
          <button
            type="button"
            onClick={() => onOpenProduct(product)}
            className="absolute inset-0 cursor-pointer"
            aria-label={`معاينة ${product.name}`}
          >
            <img
              src={product.imageUrl}
              alt={product.name}
              className="w-full h-full object-cover"
            />
          </button>
          {discount > 0 && (
            <span
              className="absolute top-3 right-3 px-3 py-1.5 rounded-full text-xs font-black shadow"
              style={{ backgroundColor: '#FFE500', color: '#0B162C' }}
            >
              خصم {discount}%
            </span>
          )}
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            className="absolute bottom-3 right-3 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/70 text-white text-xs font-black shadow-lg transition-transform active:scale-95"
          >
            <Play className="w-4 h-4" />
            معاينة 15 ثانية • شغال فعلياً
          </button>
        </div>

        {/* Headline tile: funnel copy + price + CTAs. */}
        <div className="md:col-span-2 rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 flex flex-col justify-center gap-3">
          <span
            className="self-start px-3 py-1 rounded-full text-[11px] font-black"
            style={{ backgroundColor: '#FFE500', color: '#0B162C' }}
          >
            وداعاً لكركبة الأسلاك
          </span>
          <h1 className="text-2xl sm:text-3xl font-black leading-snug text-slate-900">
            اشحن موبايلك وساعتك وسماعتك في مكان واحد — بدون كابل واحد
          </h1>
          <p className="text-sm font-bold leading-relaxed text-slate-600">
            شاحن تيكو المغناطيسي 3 في 1 القابل للطي بقوة 25W وشحن سريع آمن
          </p>
          <p className="text-xs font-black text-slate-500">
            <span className="text-amber-500">★</span> 4.9 (
            {product.reviewsCount ? `${product.reviewsCount.toLocaleString('ar-EG')} تقييم موثّق` : 'تقييم موثّق'})
          </p>
          <p className="flex items-baseline gap-2">
            <span className="text-2xl font-black" style={{ color: accent }}>
              {fmt(product.price)}
            </span>
            {product.originalPrice && product.originalPrice > product.price && (
              <span className="text-sm font-bold text-slate-400 line-through">
                {fmt(product.originalPrice)}
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenProduct(product)}
              className="px-5 py-3 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              اطلب الآن — الدفع عند الاستلام
            </button>
            <button
              type="button"
              onClick={scrollToCompare}
              className="px-5 py-3 rounded-full border-2 font-black text-sm transition-transform active:scale-95"
              style={{ borderColor: accent, color: accent }}
            >
              شوف المقارنة
            </button>
          </div>
        </div>
      </div>

      {/* Problem-solution micro-cards. */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {MICRO_CARDS.map(({ icon: Icon, title, subtitle }) => (
          <div
            key={title}
            className="rounded-2xl bg-white border border-slate-200 px-2 py-3 sm:px-4 sm:py-4 text-center space-y-1.5 min-w-0"
          >
            <span
              className="mx-auto flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-full text-white"
              style={{ backgroundColor: accent }}
            >
              <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
            <p className="font-black text-[11px] sm:text-sm text-slate-900 leading-tight">
              {title}
            </p>
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 leading-tight">
              {subtitle}
            </p>
          </div>
        ))}
      </div>

      {/* Navy trust bar. */}
      <div
        className="rounded-2xl px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-white"
        style={{ backgroundColor: navy }}
      >
        {TRUST_ITEMS.map(({ icon: Icon, label }) => (
          <span
            key={label}
            className="inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-black text-center"
          >
            <Icon className="w-4 h-4 shrink-0" />
            {label}
          </span>
        ))}
      </div>

      <DemoVideoModal
        open={videoOpen}
        onClose={() => setVideoOpen(false)}
        videoUrl={videoUrl}
        productName={product.name}
        productImage={product.imageUrl}
        accent={accent}
      />
    </section>
  );
};
