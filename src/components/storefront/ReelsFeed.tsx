// ReelsFeed — (h) vertical Reels feed on mobile + multi-card Cinema
// Carousel on desktop, wired to the template's products.
//
// layout 'auto' switches on the section's own @container width
// (2026-12-14: was viewport sm:, which leaked cinema into the 390
// phone frame at a desktop viewport). The Studio still passes
// 'reels' for the phone frame and 'cinema' for the wide peek.
// Mobile feed: vertical CSS scroll-snap, 9:16 cards, fluid width —
// fits 390px with zero horizontal overflow.

import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, ShoppingBag } from 'lucide-react';
import type { CustomProduct } from '../../types';
import { ScrubImage } from './ScrubImage';
import type { ProductViews } from '../templateFeatures';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreLanguage } from './storeLanguage';
export type ReelsLayout = 'auto' | 'reels' | 'cinema';

interface ReelsFeedProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  layout?: ReelsLayout;
  title?: string;
  formatPrice?: (n: number) => string;
  viewsFor?: (p: CustomProduct) => ProductViews;
  onOpenProduct: (p: CustomProduct) => void;
  onAddToCart: (p: CustomProduct, size?: string, color?: string, qty?: number) => void;
}

const ReelCard: React.FC<{
  product: CustomProduct;
  views?: ProductViews;
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice?: (n: number) => string;
  onOpenProduct: (p: CustomProduct) => void;
  onAddToCart: (p: CustomProduct, size?: string, color?: string, qty?: number) => void;
  tall?: boolean;
}> = ({ product, views, currency, accent, onAccText, formatPrice, onOpenProduct, onAddToCart, tall }) => {
  const { st } = useStoreLanguage();
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);
  return (
    <div
      className={`relative w-full shrink-0 snap-start overflow-hidden rounded-3xl bg-slate-900 text-white ${
        tall ? 'h-full' : 'aspect-[9/16]'
      }`}
    >
      {views?.back ? (
        <ScrubImage
          front={product.imageUrl}
          back={views.back}
          alt={product.name}
          className="absolute inset-0"
          imgClassName="w-full h-full object-cover"
        />
      ) : (
        <SmartStoreImage loading="lazy" decoding="async" src={product.imageUrl} alt={product.name} className="absolute inset-0 w-full h-full object-cover" />
      )}
      <span className="absolute top-3 right-3 flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 text-[11px] font-black backdrop-blur-sm">
        <Play className="w-3 h-3 fill-white" />
        ريلز
      </span>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 pt-10">
        <h3 className="font-black text-base leading-snug line-clamp-2" dir="auto">
          {product.name}
        </h3>
        <p className="font-black text-lg mt-0.5">{fmt(product.price)}</p>
        <div className="flex items-center gap-2 mt-2.5">
          <button
            type="button"
            onClick={() => onOpenProduct(product)}
            className="flex-1 py-2.5 rounded-full bg-white text-slate-900 font-black text-xs transition-transform active:scale-95"
          >
            عرض المنتج
          </button>
          <button
            type="button"
            onClick={() => {
              // Prompt2: multi-size CTA opens product to choose size.
              if ((product.sizes?.length ?? 0) > 1) { onOpenProduct(product); return; }
              onAddToCart(product, product.sizes?.[0] ?? '', product.colors?.[0]?.name ?? '', 1);
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90"
            style={{ backgroundColor: accent, color: onAccText }}
            aria-label={(product.sizes?.length ?? 0) > 1 ? st('اختر المقاس وأضف') : st('أضف للسلة')}
          >
            <ShoppingBag className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const ReelsFeed: React.FC<ReelsFeedProps> = ({
  products,
  currency,
  accent,
  onAccText,
  layout = 'auto',
  title = 'الريلز',
  formatPrice,
  viewsFor,
  onOpenProduct,
  onAddToCart,
}) => {
  const [reelIdx, setReelIdx] = useState(0);
  const cinemaRef = useRef<HTMLDivElement>(null);
  const reels = products.slice(0, 8);
  if (reels.length === 0) return null;

  const scrollCinema = (dir: 1 | -1) => {
    cinemaRef.current?.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  const cinema = (
    <div className="relative">
      <div
        ref={cinemaRef}
        className="flex gap-3 overflow-x-auto pb-1 snap-x snap-mandatory scrollbar-none"
      >
        {reels.map((p) => (
          <div key={p.id} className="w-[300px] @[40rem]:w-[340px] shrink-0 snap-start">
            <ReelCard
              product={p}
              views={viewsFor?.(p)}
              currency={currency}
              accent={accent}
              onAccText={onAccText}
              formatPrice={formatPrice}
              onOpenProduct={onOpenProduct}
              onAddToCart={onAddToCart}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-2">
        <button
          type="button"
          onClick={() => scrollCinema(-1)}
          className="w-9 h-9 rounded-full border border-black/15 flex items-center justify-center"
          aria-label="السابق"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => scrollCinema(1)}
          className="w-9 h-9 rounded-full border border-black/15 flex items-center justify-center"
          aria-label="التالي"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  // Keep the reel index in sync with the mobile feed scroll position.
  const onReelsScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const idx = Math.round(el.scrollTop / Math.max(1, el.clientHeight));
    if (idx !== reelIdx) setReelIdx(Math.min(reels.length - 1, Math.max(0, idx)));
  };

  const mobileFeedTracked = (
    <div className="relative">
      <div
        className="tf-reels h-[540px] max-h-[72vh] overflow-y-auto snap-y snap-mandatory rounded-3xl"
        onScroll={onReelsScroll}
      >
        {reels.map((p) => (
          <div key={p.id} className="h-full snap-start pb-2">
            <ReelCard
              product={p}
              views={viewsFor?.(p)}
              currency={currency}
              accent={accent}
              onAccText={onAccText}
              formatPrice={formatPrice}
              onOpenProduct={onOpenProduct}
              onAddToCart={onAddToCart}
              tall
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-center gap-1.5 mt-2">
        {reels.map((p, i) => (
          <span
            key={p.id}
            className="h-1.5 rounded-full transition-all"
            style={{
              width: i === reelIdx ? 18 : 6,
              backgroundColor: i === reelIdx ? accent : 'rgba(0,0,0,0.2)',
            }}
          />
        ))}
      </div>
    </div>
  );

  return (
    <section className="@container max-w-[1380px] mx-auto pt-4"><div className="px-4 @[40rem]:px-6">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-black text-lg">{title}</h3>
        <span className="text-xs font-bold opacity-60">اسحب لمشاهدة القطع</span>
      </div>
      {layout === 'reels' ? (
        mobileFeedTracked
      ) : layout === 'cinema' ? (
        cinema
      ) : (
        <>
          <div className="@[40rem]:hidden">{mobileFeedTracked}</div>
          <div className="hidden @[40rem]:block">{cinema}</div>
        </>
      )}
    </div></section>
  );
};
