// ---------------------------------------------------------------------------
// QuickViewDrawer — Phase 5 Module 4: the interactive product quick-view.
//
// A vaul bottom sheet (shared under storefront/ so the live store can
// reuse it later; wired in the preview modal only for this step). Angle
// switcher (المنتج / تفاصيل / في المتجر), size + colour variant
// selectors, quantity stepper, and 'أضف للسلة' which morphs to
// '✓ أُضيف'. Everything is local demo state — adding here only touches
// the modal's StoreCartProvider, never any real order path.
// ---------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import { Drawer } from 'vaul';
import { motion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, Minus, Plus, ShoppingBag, Star, X } from 'lucide-react';
import { useDemoStore } from './DemoStoreContext';
import { Bdi, storeLangAttrs, useStoreLanguage } from './storeLanguage';
import { contrastTextOn, hexLuminance } from '../templateCardComposition';
import { CrossfadeStoreImage, PromoBadge, StockBadge } from './ProductVariantBits';
import { galleryForVariant, isSoldOut, variantsOf } from './productVariants';
import { stockOf, clampQtyToStock, LOW_STOCK_THRESHOLD } from '../../lib/merchantOs';
import { variantPolicyFor, sanitizeCartSize } from '../../utils/variantPolicy';

import { SmartStoreImage } from './SmartStoreImage';
type AngleId = 'main' | 'detail' | 'context';

const ANGLES: { id: AngleId; label: string }[] = [
  { id: 'main', label: 'المنتج' },
  { id: 'detail', label: 'تفاصيل' },
  { id: 'context', label: 'في المتجر' },
];



/** Accent adjusted toward the sheet ink until it clears 4.5:1 on the
 *  sheet background (price text): the raw accent can sit at ~3.3:1 on
 *  cardBg (Sketch orange on white, CineHome red on near-black). The
 *  template's own accent is untouched — only this sheet's price ink
 *  darkens/lightens, hue preserved. */
function readableAccentOn(accent: string, bg: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(accent.trim());
  if (!m) return accent;
  const n = parseInt(m[1], 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const target = contrastTextOn(bg) === '#FFFFFF' ? 255 : 0;
  const bgLum = hexLuminance(bg);
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const mixed = rgb.map((v) => Math.round(v + (target - v) * t));
    const hex = '#' + mixed.map((v) => v.toString(16).padStart(2, '0')).join('');
    const lum = hexLuminance(hex);
    const ratio = (Math.max(lum, bgLum) + 0.05) / (Math.min(lum, bgLum) + 0.05);
    if (ratio >= 4.5) return hex;
  }
  return contrastTextOn(bg);
}

export const QuickViewDrawer: React.FC = () => {
  const { st, lang: storeLang } = useStoreLanguage();
  const demo = useDemoStore();
  const product = demo?.quickView ?? null;
  const theme = demo?.theme;
  const [angle, setAngle] = useState<AngleId>('main');
  const [size, setSize] = useState<string>('');
  const [color, setColor] = useState<string | null>(null);
  const [galleryIdx, setGalleryIdx] = useState(0);
  const [colorTouched, setColorTouched] = useState(false);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  // FIX3: dedicated scroll container — reset on every product change so
  // details never open mid-scroll over a black void.
  const detailsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (detailsRef.current) detailsRef.current.scrollTop = 0;
  }, [product?.id]);

  // Reset the selectors whenever a different product opens.
  useEffect(() => {
    if (!product || !theme) return;
    setAngle('main');
    setSize(variantPolicyFor(product, { niche: theme.brandNiche ?? theme.niche ?? theme.template.category }).defaultOption);
    setColor(variantsOf(product)[0]?.nameAr ?? null);
    setGalleryIdx(0);
    setColorTouched(false);
    setQty(1);
    setAdded(false);
  }, [product, theme]);

  useEffect(() => {
    if (!added) return;
    const id = window.setTimeout(() => setAdded(false), 1500);
    return () => window.clearTimeout(id);
  }, [added]);

  const open = !!product;
  const variantPolicy = product ? variantPolicyFor(product, { niche: theme?.brandNiche ?? theme?.niche ?? theme?.template.category }) : null;
  const sizes = variantPolicy?.options ?? [];
  // Module 7: colour variants (legacy colors migrate on the fly); the
  // selected colour drives the gallery + thumbs below.
  const variants = product ? variantsOf(product) : [];
  const selectedVariant = colorTouched ? variants.find((v) => v.nameAr === color) ?? null : null;
  const gallery = product ? galleryForVariant(product, selectedVariant) : [];
  const soldOut = product ? isSoldOut(product) : false;
  const accent = theme?.accent ?? '#F97316';
  const onAccent = theme?.onAccent ?? '#FFFFFF';
  const cardBg = theme?.cardBg ?? '#FFFFFF';
  // Sheet ink derives from the cardBg contrast (live-check fix
  // 2026-12-12): theme.textColor + opacity-70/60 secondaries rendered
  // pale grey on the sheet. contrastTextOn picks white / near-black by
  // WCAG ratio, so light and dark templates both clear 4.5:1.
  const textColor = contrastTextOn(cardBg);
  const inkRgb = textColor === '#FFFFFF' ? '255,255,255' : '0,0,0';
  const ink = (a: number) => `rgba(${inkRgb},${a})`;
  const priceColor = readableAccentOn(accent, cardBg);
  // Residual fix (2026-12-12): inside the modal phone frame the sheet
  // is pinned to the frame's inner screen box (measured by the modal)
  // instead of viewport-wide sm:max-w-xl spilling past the frame.
  const bounds = demo?.sheetBounds ?? null;

  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && demo?.setQuickView(null)}>
      <Drawer.Portal>
        <Drawer.Overlay
          className="fixed z-[90] backdrop-blur-[2px]"
          style={
            bounds
              ? { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height, borderRadius: 32 }
              : { inset: 0 }
          }
        />
        <Drawer.Content
          {...storeLangAttrs(storeLang)}
          className={`fixed z-[90] flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[28px] shadow-2xl outline-none ${
            bounds ? '' : 'inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full max-w-xl'
          }`}
          style={{
            backgroundColor: cardBg,
            color: textColor,
            ...(bounds
              ? { left: bounds.left, width: bounds.width, bottom: bounds.bottom, maxHeight: bounds.height * 0.88 }
              : {}),
          }}
          aria-label={product ? `${st('عرض سريع —')} ${product.name}` : st('عرض سريع')}
        >
          <Drawer.Handle className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full" style={{ backgroundColor: ink(0.25) }} />
          <Drawer.Title className="sr-only">{product?.name ?? st('عرض سريع')}</Drawer.Title>
          <Drawer.Description className="sr-only">
            {st('تفاصيل المنتج واختيار المقاس واللون وإضافته إلى سلة العرض التجريبية.')}
          </Drawer.Description>
          {product && (
            <div ref={detailsRef} className="@container flex h-full min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-3.5 pt-3 pb-24" data-quick-view data-product-details="">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[18px] leading-snug font-extrabold"><Bdi>{product.name}</Bdi></p>
                  <p className="mt-0.5 text-xs font-bold opacity-70"><Bdi>{st(product.category)}</Bdi></p>
                </div>
                <button
                  type="button"
                  onClick={() => demo?.setQuickView(null)}
                  aria-label={st('إغلاق')}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: ink(0.06) }}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Angle switcher: main photo / zoomed detail / in-store context. */}
              <div className="relative aspect-square w-full overflow-hidden rounded-[18px]" style={{ backgroundColor: ink(0.06) }} data-qv-gallery>
                <motion.div
                  key={angle}
                  initial={false}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.25 }}
                  className="h-full w-full overflow-hidden"
                >
                  {angle === 'context' && theme ? (
                    <SmartStoreImage loading="lazy" decoding="async" src={theme.previewImage} alt={st('في المتجر')} className="h-full w-full object-cover" />
                  ) : (
                    <CrossfadeStoreImage
                      src={gallery[Math.min(galleryIdx, gallery.length - 1)] ?? product.imageUrl}
                      alt={product.name}
                      className={`h-full w-full object-cover ${angle === 'detail' ? 'scale-[1.9]' : ''}`}
                    />
                  )}
                </motion.div>
                {(product.promoBadge || product.stockStatus) && (
                  <span className="absolute bottom-3 start-3 flex flex-wrap gap-1">
                    <PromoBadge product={product} />
                    <StockBadge product={product} />
                  </span>
                )}
                {product.originalPrice && product.originalPrice > product.price && (
                  <span
                    className="absolute top-3 start-3 rounded-full px-2.5 py-0.5 text-[10.5px] font-black"
                    style={{ backgroundColor: accent, color: onAccent }}
                  >
                    {st('خصم')} {Math.round((1 - product.price / product.originalPrice) * 100)}%
                  </span>
                )}
                {gallery.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={galleryIdx <= 0}
                      onClick={() => { setGalleryIdx((i) => Math.max(0, i - 1)); setAngle('main'); }}
                      className="absolute start-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 opacity-85 shadow disabled:opacity-35"
                      aria-label={st('الصورة السابقة')}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={galleryIdx >= gallery.length - 1}
                      onClick={() => { setGalleryIdx((i) => Math.min(gallery.length - 1, i + 1)); setAngle('main'); }}
                      className="absolute end-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 opacity-85 shadow disabled:opacity-35"
                      aria-label={st('الصورة التالية')}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="absolute bottom-3 end-3 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-bold text-white tabular-nums" data-qv-counter>
                      {Math.min(galleryIdx, gallery.length - 1) + 1}/{gallery.length}
                    </span>
                  </>
                )}
              </div>
              <div className="flex gap-1.5" role="tablist" aria-label={st('زوايا العرض')}>
                {ANGLES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    role="tab"
                    aria-selected={angle === a.id}
                    onClick={() => setAngle(a.id)}
                    className="h-9 flex-1 rounded-full text-xs font-black transition-colors"
                    style={
                      angle === a.id
                        ? { backgroundColor: accent, color: onAccent }
                        : { backgroundColor: ink(0.06), color: textColor }
                    }
                  >
                    {st(a.label)}
                  </button>
                ))}
              </div>

              {/* Gallery thumbs — follow the selected colour (Module 7). */}
              {gallery.length > 1 && (
                <div className="flex gap-2 overflow-x-auto no-scrollbar pt-2" data-qv-gallery-thumbs>
                  {gallery.map((src, i) => (
                    <button
                      key={`${i}-${src.slice(0, 40)}`}
                      type="button"
                      aria-label={`${st('صورة')} ${i + 1}`}
                      aria-pressed={galleryIdx === i}
                      onClick={() => { setGalleryIdx(i); setAngle('main'); }}
                      className="h-14 w-14 shrink-0 overflow-hidden rounded-xl transition-all"
                      style={{ boxShadow: galleryIdx === i ? `0 0 0 2px ${cardBg}, 0 0 0 4px ${accent}` : undefined, opacity: galleryIdx === i ? 1 : 0.65 }}
                    >
                      <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={src} alt="" className="h-14 w-14 rounded-xl object-cover" />
                    </button>
                  ))}
                </div>
              )}

              {/* Price + rating. */}
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-baseline gap-2">
                  <span className="text-[20px] font-black tabular-nums" style={{ color: priceColor }} dir="ltr">
                    {product.price} {st('ج.م')}
                  </span>
                  {product.originalPrice && product.originalPrice > product.price && (
                    <span className="text-sm font-bold opacity-70 line-through" dir="ltr">
                      {product.originalPrice} {st('ج.م')}
                    </span>
                  )}
                </span>
                {product.rating ? (
                  <span className="flex items-center gap-1 text-sm font-black">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    {product.rating.toFixed(1)}
                    {product.reviewsCount ? (
                      <span className="text-xs font-bold opacity-70">({product.reviewsCount})</span>
                    ) : null}
                  </span>
                ) : null}
              </div>
              {product.description && <p className="text-sm leading-relaxed opacity-75">{product.description}</p>}

              {/* Variant selector — VariantPolicy: hidden entirely
                  when policy is none (food/electronics/perfume-volume
                  rules etc.), never apparel pills on non-apparel. */}
              {variantPolicy?.showSelector && (
              <div>
                <p className="mb-2 text-xs font-black opacity-70">{st(variantPolicy.labelAr)}</p>
                <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
                  {sizes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={size === s}
                      onClick={() => setSize(s)}
                      className="h-10 min-w-11 shrink-0 whitespace-nowrap rounded-xl border-2 px-3 text-sm font-black transition-colors"
                      style={
                        size === s
                          ? { backgroundColor: accent, color: onAccent, borderColor: 'transparent' }
                          : { backgroundColor: 'transparent', color: textColor, borderColor: ink(0.18) }
                      }
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              )}

              {/* Colour selector — clicking a colour crossfades the photo
                  to that colour's gallery (Module 7). */}
              {variants.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-black opacity-70">{st('اللون')}{color ? ` — ${color}` : ''}</p>
                  <div className="flex flex-wrap gap-2" data-qv-swatches>
                    {variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        title={v.nameAr}
                        aria-label={v.nameAr}
                        aria-pressed={color === v.nameAr}
                        data-variant-swatch={v.id}
                        onClick={() => { setColor(v.nameAr); setColorTouched(true); setGalleryIdx(0); setAngle('main'); }}
                        className="h-10 w-10 shrink-0 rounded-[10px] border border-black/15 transition-transform"
                        style={{
                          backgroundColor: v.hex,
                          boxShadow: color === v.nameAr ? `0 0 0 2px ${cardBg}, 0 0 0 4px ${accent}` : undefined,
                          transform: color === v.nameAr ? 'scale(1.08)' : undefined,
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {(() => { const tracked = stockOf(product, size, color ?? undefined); return tracked !== null && tracked > 0 && tracked <= LOW_STOCK_THRESHOLD ? (
                <p data-stock-remaining className="text-[11px] font-black text-amber-600">{st('متبقي')} {tracked} {st('فقط — اطلب قبل ما يخلص')}</p>
              ) : null; })()}
              {/* Qty + add to cart. */}
              <div className="flex items-center gap-2.5 pt-1">
                <span className="flex h-[44px] w-[108px] shrink-0 items-center justify-between rounded-xl border px-2" style={{ borderColor: ink(0.15) }} data-qv-stepper>
                  <button
                    type="button"
                    aria-label={st('تقليل الكمية')}
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-6 text-center text-sm font-black tabular-nums" data-qv-qty>{qty}</span>
                  <button
                    type="button"
                    aria-label={st('زيادة الكمية')}
                    onClick={() => setQty((q) => clampQtyToStock(product, Math.min(99, q + 1), size, color ?? undefined))}
                    className="flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </span>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  disabled={soldOut}
                  onClick={() => {
                    if (soldOut) return;
                    demo?.addItem(product, { size: sanitizeCartSize(product, size, { niche: theme?.brandNiche ?? theme?.niche ?? theme?.template.category }), color, qty });
                    setAdded(true);
                  }}
                  className="flex h-[44px] min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-[13.5px] font-bold shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
                  style={{ backgroundColor: added ? '#16A34A' : accent, color: added ? contrastTextOn('#16A34A') : onAccent }}
                  data-qv-add
                >
                  {soldOut ? (
                    st('نفذت الكمية')
                  ) : added ? (
                    <>
                      <Check className="h-5 w-5" />
                      {st('✓ تمت الإضافة')}
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="h-5 w-5" />
                      {st('أضف للسلة')}
                    </>
                  )}
                </motion.button>
              </div>
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
