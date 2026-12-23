// BentoHero — Teko asymmetric Bento Grid hero (Smart Gadgets Funnel).
//
// Desktop: media tile (hero product + 15-sec demo button) spans the
// left, headline tile the right, 3 problem-solution micro-cards below,
// navy trust bar at the bottom. Mobile (390px): stacked — media first,
// then headline, micro-cards as a compact 3-up row, trust bar 2×2.
// Module 6 (Worker C): every breakpoint here is a CONTAINER query
// (the section is its own @container) — the old md:grid-cols-5 keyed
// off the host viewport, so the Studio's 390px phone frame on a
// desktop browser squeezed the bento into 5 columns.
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
import { formatNum } from '../../utils/format-numbers';
import { DemoVideoModal } from './DemoVideoModal';

import { SmartStoreImage } from './SmartStoreImage';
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
    <section className="@container mx-auto w-full max-w-[1380px] space-y-4 px-[clamp(16px,3.125cqw,48px)] pt-6">
      <div className="grid grid-cols-1 gap-4 @[40rem]:grid-cols-5">
        {/* Media tile: hero product + demo button + deal badge. */}
        <div className="relative min-h-[280px] overflow-hidden rounded-3xl border border-slate-200 bg-white @sm:min-h-[360px] @[40rem]:col-span-3">
          <button
            type="button"
            onClick={() => onOpenProduct(product)}
            className="absolute inset-0 cursor-pointer"
            aria-label={`معاينة ${product.name}`}
          >
            <SmartStoreImage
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
        <div className="flex flex-col justify-center gap-3 rounded-3xl border border-slate-200 bg-white p-4 @sm:p-6 @[40rem]:col-span-2">
          <span
            className="self-start px-3 py-1 rounded-full text-[11px] font-black"
            style={{ backgroundColor: '#FFE500', color: '#0B162C' }}
          >
            وداعاً لكركبة الأسلاك
          </span>
          <h1 className="text-[28px] leading-[1.2] font-extrabold text-slate-900 @[40rem]:text-[clamp(2.25rem,3.2cqw,3rem)]">
            اشحن موبايلك وساعتك وسماعتك في مكان واحد — بدون كابل واحد
          </h1>
          <p className="line-clamp-2 text-sm leading-relaxed font-bold text-slate-600 @[40rem]:text-base">
            شاحن تيكو المغناطيسي 3 في 1 القابل للطي بقوة 25W وشحن سريع آمن
          </p>
          <p className="text-xs font-black text-slate-500 tabular-nums">
            <span className="text-amber-500">★</span> 4.9 (
            {product.reviewsCount ? `${formatNum(product.reviewsCount)} تقييم موثّق` : 'تقييم موثّق'})
          </p>
          <p className="flex items-baseline gap-2">
            <span className="text-2xl font-black whitespace-nowrap" style={{ color: accent }}>
              {fmt(product.price)}
            </span>
            {product.originalPrice && product.originalPrice > product.price && (
              <span className="text-sm font-bold whitespace-nowrap text-slate-400 line-through">
                {fmt(product.originalPrice)}
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenProduct(product)}
              className="h-[46px] min-w-0 flex-1 rounded-xl @[40rem]:h-[52px] px-4 text-sm font-black whitespace-nowrap text-white shadow-lg transition-transform active:scale-95 @[40rem]:flex-none @[40rem]:px-5"
              style={{ backgroundColor: accent, color: onAccText }}
            >
              اطلب الآن — الدفع عند الاستلام
            </button>
            <button
              type="button"
              onClick={scrollToCompare}
              className="h-[46px] rounded-xl border-2 @[40rem]:h-[52px] px-5 text-sm font-black whitespace-nowrap transition-transform active:scale-95"
              style={{ borderColor: accent, color: accent }}
            >
              شوف المقارنة
            </button>
          </div>
        </div>
      </div>

      {/* Problem-solution micro-cards. */}
      <div className="grid grid-cols-3 gap-2 @sm:gap-3">
        {MICRO_CARDS.map(({ icon: Icon, title, subtitle }) => (
          <div
            key={title}
            className="min-w-0 space-y-1.5 rounded-2xl border border-slate-200 bg-white px-2 py-3 text-center @sm:px-4 @sm:py-4"
          >
            <span
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-full text-white @sm:h-11 @sm:w-11"
              style={{ backgroundColor: accent }}
            >
              <Icon className="w-4 h-4 @[40rem]:w-5 @[40rem]:h-5" />
            </span>
            <p className="text-[11px] leading-tight font-black text-slate-900 @sm:text-sm">
              {title}
            </p>
            <p className="text-[10px] leading-tight font-bold text-slate-500 @sm:text-xs">
              {subtitle}
            </p>
          </div>
        ))}
      </div>

      {/* Navy trust bar. */}
      <div
        className="grid grid-cols-2 gap-2 rounded-2xl px-4 py-3 text-white @sm:grid-cols-4"
        style={{ backgroundColor: navy }}
      >
        {TRUST_ITEMS.map(({ icon: Icon, label }) => (
          <span
            key={label}
            className="inline-flex items-center justify-center gap-1.5 text-center text-[11px] font-black @sm:text-xs"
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
