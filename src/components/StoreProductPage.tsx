// ---------------------------------------------------------------------------
// StoreProductPage — ONE shared dedicated product page for Sketch Order.
// Used by the live store (TenantLiveStore, as view state) and by the
// Studio preview (StorefrontPreview, as a full-frame overlay). It is the
// ONLY product-detail path: the old detail modal / inline expanded
// details were removed so a product tap always opens this page.
//
// Owns its own selectors (quantity, gallery index, size, colour, tabs),
// so the parent only passes the product + store data. The parent remounts
// it with key={product.id} when a different product opens, which resets
// all of the above. No invented data: sizes/colours come only from the
// product, the size guide only from the store/template/default, ratings
// only from the product, "bought" counts only when the parent passes a
// real number.
// ---------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Scale,
  Search,
  Share2,
  ShoppingBag,
  Star,
} from 'lucide-react';
import type { CustomProduct, SizeGuide } from '../types';
import { playClick } from '../utils/soundEffects';
import { Hotspots } from './storefront/Hotspots';
import { Bdi, storeLangAttrs, useStoreLanguage } from './storefront/storeLanguage';
import { CrossfadeStoreImage, PromoBadge, StockBadge } from './storefront/ProductVariantBits';
import { galleryForVariant, isSoldOut, variantsOf } from './storefront/productVariants';
import { stockOf, clampQtyToStock, LOW_STOCK_THRESHOLD } from '../lib/merchantOs';
import { variantPolicyFor, sanitizeCartSize, type VariantDecisionLike } from '../utils/variantPolicy';
import { SizeCalculator } from './storefront/SizeCalculator';
import { OutfitBuilder } from './storefront/OutfitBuilder';
import {
  CodQuickOrder,
  type CodFields,
  type CodOrder,
  type CodSubmitResult,
} from './storefront/CodQuickOrder';
import type { HotspotDef, ModelRef, QtyOption, SizeTable } from './templateFeatures';

import { SmartStoreImage } from './storefront/SmartStoreImage';
import { safeImageUrl } from '../utils/safe-url';
// A product has one photo, so the gallery thumbs are crops of that same
// photo (top/center/bottom/left) — never other products' images.
const GALLERY_POSITIONS = ['center', 'top', 'bottom', 'left'] as const;

export interface StoreProductPageProps {
  product: CustomProduct;
  /** All of the store's products: related products + prev/next. */
  products: CustomProduct[];
  currency: string;
  accent?: string;
  onAccText?: string;
  dark?: boolean;
  cardBg?: string;
  /** Full-page (live store) vs framed (Studio preview) sizing. */
  fullPage?: boolean;
  /** Module 3 (2026-12-13): explicit device mode from the host (Studio
   *  passes !widePreview). true = force the 1-column mobile stack,
   *  false = force the desktop 2-column grid, undefined = decide by
   *  @container width (<768px mobile). NEVER viewport breakpoints:
   *  inside the Studio 390px frame on a desktop viewport, sm:/md:
   *  fired and crushed the page into 2 skinny columns. */
  isMobileView?: boolean;
  sizeGuide?: SizeGuide;
  /** Template-guide notes (fabric/fit/choose) — only when the store has
   *  no size-guide override of its own. */
  sizeGuideExtras?: { fabric?: string; fit?: string; choose?: string };
  freeShippingThreshold?: number;
  showGalleryThumbs?: boolean;
  /** Real social proof: how many real orders contain this product.
   *  Undefined/0 hides the line — never invent a number. */
  boughtCount?: number;
  showWishlist?: boolean;
  wishlistActive?: boolean;
  onToggleWishlist?: (id: string) => void;
  showCompare?: boolean;
  compareActive?: boolean;
  onToggleCompare?: (id: string) => void;
  showShare?: boolean;
  onShare?: () => void;
  buyLabel?: string;
  onAddToCart: (product: CustomProduct, size: string, color: string, qty: number) => void;
  onBuyNow?: (product: CustomProduct, size: string, color: string, qty: number) => void;
  onOpenProduct: (p: CustomProduct) => void;
  onBack: () => void;
  onOpenCart: () => void;
  cartCount: number;
  onPlayClick?: () => void;
  /** (b) Alternate photos resolved by the parent (templateFeatures).
   *  A view is hidden when its photo is missing — never a broken image. */
  altPhotos?: { back?: string; model?: string; garment?: string };
  mediaToggles?: { frontBack?: boolean; modelGarment?: boolean };
  /** (a) Size calculator config (table + model refs) for the guide. */
  sizeCalc?: { table: SizeTable; modelRefs?: ModelRef[] };
  /** Show the product's features as spec chips (Cero). */
  specChips?: boolean;
  /** (c)+(d) Outfit builder (Set): pieces + hotspots + bundle percent.
   *  When present it replaces the single-product size/qty/buy block. */
  outfit?: { pieces: CustomProduct[]; hotspots?: HotspotDef[]; bundlePercent: number };
  onAddOutfit?: (items: { product: CustomProduct; size: string; color: string; qty: number }[]) => void;
  /** (k) 1-step COD quick-order form under the buy button. */
  /** Planner variant decision from the store config (integration
   *  G). null = explicitly none (live store: ignore any device
   *  brand-preview snapshot); undefined = snapshot may apply. */
  variantDecision?: VariantDecisionLike | null;
  variantsOverride?: boolean | null;
  variantNiche?: string | null;
  cod?: {
    enabled: boolean;
    qtyOptions?: QtyOption[];
    onSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
    onDone?: () => void;
  };
}

export const StoreProductPage: React.FC<StoreProductPageProps> = ({
  product,
  products,
  currency,
  accent = '#D9722B',
  onAccText = '#FFFFFF',
  dark = false,
  cardBg,
  fullPage = false,
  isMobileView,
  sizeGuide,
  sizeGuideExtras,
  freeShippingThreshold,
  showGalleryThumbs = false,
  boughtCount,
  showWishlist = false,
  wishlistActive = false,
  onToggleWishlist,
  showCompare = false,
  compareActive = false,
  onToggleCompare,
  showShare = false,
  onShare,
  buyLabel: buyLabelProp,
  onAddToCart,
  onBuyNow,
  onOpenProduct,
  onBack,
  onOpenCart,
  cartCount,
  onPlayClick,
  altPhotos,
  mediaToggles,
  sizeCalc,
  specChips = false,
  outfit,
  onAddOutfit,
  variantDecision,
  variantsOverride,
  variantNiche,
  cod,
}) => {
  const { st, lang: storeLang } = useStoreLanguage();
  const buyLabel = buyLabelProp ?? st('إتمام الطلب');
  const click = () => { if (onPlayClick) onPlayClick(); else playClick(); };
  const [qty, setQty] = useState(1);
  const [galleryIdx, setGalleryIdx] = useState(0);
  const variantCtx = {
    niche: variantNiche,
    decision: variantDecision,
    variantsOverride,
  };
  const variantPolicy = variantPolicyFor(product, variantCtx);
  const [size, setSize] = useState(variantPolicy.defaultOption);
  const [color, setColor] = useState(variantsOf(product)[0]?.nameAr ?? '');
  // Gallery shows the default photos until the customer taps a colour.
  const [colorTouched, setColorTouched] = useState(false);
  const [detailTab, setDetailTab] = useState<'desc' | 'shipping' | 'returns' | 'cod'>('desc');
  const [descOpen, setDescOpen] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [addedFlash, setAddedFlash] = useState(false);
  const [copied, setCopied] = useState(false);
  // (b) Media views: front is the product's own photo; back / model /
  // garment switch to the parent-resolved alternates. A view only
  // appears when its photo exists.
  const [mediaView, setMediaView] = useState<'front' | 'back' | 'model' | 'garment'>('front');
  const [activeHotspot, setActiveHotspot] = useState<number | null>(null);
  // Module 7: colour variants drive the gallery; a real multi-photo
  // gallery replaces the crop-position thumbs when one exists.
  const variants = variantsOf(product);
  const selectedVariant = colorTouched ? variants.find((v) => v.nameAr === color) ?? null : null;
  const realGallery = galleryForVariant(product, selectedVariant);
  const hasRealGallery =
    (product.gallery?.length ?? 0) > 1 ||
    variants.some((v) => v.images.length > 0) ||
    realGallery[0] !== product.imageUrl;
  const soldOut = isSoldOut(product);
  // M5: tracked stock for the selected variant (null = untracked).
  const trackedStock = stockOf(product, size, color);
  const effectiveSoldOut = soldOut || trackedStock === 0;
  const gallerySrc =
    mediaView === 'front'
      ? (hasRealGallery
          ? realGallery[Math.min(galleryIdx, realGallery.length - 1)]
          : product.imageUrl)
      : (altPhotos?.[mediaView] ?? product.imageUrl);

  const discount =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round((1 - product.price / product.originalPrice) * 100)
      : 0;
  const idx = products.findIndex((p) => p.id === product.id);
  const prevProd = idx > 0 ? products[idx - 1] : null;
  const nextProd = idx >= 0 && idx < products.length - 1 ? products[idx + 1] : null;
  const related = [
    ...products.filter((p) => p.id !== product.id && p.category === product.category),
    ...products.filter((p) => p.id !== product.id && p.category !== product.category),
  ].slice(0, 8);
  const descText = product.description || st('منتج بجودة عالية وتصميم عملي يناسب استخدامك اليومي.');

  const addToCart = () => {
    if (soldOut) return;
    onAddToCart(product, sanitizeCartSize(product, size, variantCtx), color, qty);
    setAddedFlash(true);
    window.setTimeout(() => setAddedFlash(false), 1600);
  };
  const buyNow = () => {
    if (soldOut) return;
    if (onBuyNow) onBuyNow(product, sanitizeCartSize(product, size, variantCtx), color, qty);
    else {
      onAddToCart(product, sanitizeCartSize(product, size, variantCtx), color, qty);
      onOpenCart();
    }
  };
  const share = () => {
    if (onShare) onShare();
    else if (navigator.clipboard) navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  // FIX3: dedicated details scroll container; scrollTop resets on
  // product change (parent also remounts by key) — never opens over a
  // black void mid-scroll, never absolute inside a scrolled parent.
  const detailsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (detailsRef.current) detailsRef.current.scrollTop = 0;
    if (fullPage) window.scrollTo({ top: 0 });
  }, [product.id, fullPage]);
  const pageBg = cardBg ?? (dark ? '#111827' : '#FFFFFF');
  const pageText = dark ? '#FFFFFF' : '#0F172A';

  // Module 3 layout modes. Tailwind's @md container breakpoint is
  // 28rem (448px), so the 768px switch uses the arbitrary @[48rem]:.
  const mob = isMobileView === true;
  const desk = isMobileView === false;
  const shellCls = desk
    ? 'mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-6 pt-6 pb-16'
    : mob
      ? 'mx-auto flex w-full flex-col gap-4 px-3.5 pt-3 pb-24'
      : 'mx-auto flex w-full flex-col gap-4 px-3.5 pt-3 pb-24 @[48rem]:max-w-[1200px] @[48rem]:px-6 @[48rem]:pt-6 @[48rem]:pb-16';
  const mainCls = desk
    ? 'grid grid-cols-12 items-start gap-10'
    : mob
      ? 'flex flex-col gap-4'
      : 'flex flex-col gap-4 @[48rem]:grid @[48rem]:grid-cols-12 @[48rem]:items-start @[48rem]:gap-10';
  const colCls = desk ? 'col-span-6 min-w-0' : mob ? 'min-w-0' : 'min-w-0 @[48rem]:col-span-6';
  const titleCls = desk
    ? 'text-2xl font-black leading-tight'
    : mob
      ? 'text-[18px] font-extrabold leading-snug'
      : 'text-[18px] font-extrabold leading-snug @[48rem]:text-2xl @[48rem]:font-black @[48rem]:leading-tight';
  const galleryCount = hasRealGallery ? realGallery.length : showGalleryThumbs ? GALLERY_POSITIONS.length : 1;
  const galleryPosCls = !hasRealGallery && showGalleryThumbs
    ? ['[object-position:center]', '[object-position:top]', '[object-position:bottom]', '[object-position:left]'][galleryIdx] ?? ''
    : '';

  return (
    <div
      ref={detailsRef}
      {...storeLangAttrs(storeLang)}
      data-product-page
      data-product-details=""
      data-mobile-view={isMobileView === undefined ? 'auto' : String(isMobileView)}
      className={`@container w-full ${fullPage ? 'min-h-screen' : 'h-full min-h-0 overflow-y-auto overscroll-contain'}`}
      style={{ backgroundColor: dark ? '#090D16' : '#FAFAFA', color: pageText, '--acc': accent } as React.CSSProperties}
    >
      <div className={shellCls}>
        {/* Top bar (h-11): back pill at start, compact icons at end. */}
        <div className="flex h-11 items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => { click(); onBack(); }}
            className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-extrabold shadow-sm"
            style={{ backgroundColor: pageBg }}
            aria-label={st('رجوع للمتجر')}
          >
            <ArrowRight className="h-4 w-4" />
            {st('رجوع للمتجر')}
          </button>
          <span className="flex shrink-0 items-center gap-1.5">
            {showShare && (
              <button
                type="button"
                onClick={() => { click(); share(); }}
                className="flex h-9 w-9 items-center justify-center rounded-full shadow-sm"
                style={{ backgroundColor: pageBg, color: copied ? accent : undefined }}
                aria-label={copied ? st('تم نسخ الرابط') : st('مشاركة')}
              >
                {copied ? <Check className="h-[18px] w-[18px]" /> : <Share2 className="h-[18px] w-[18px]" />}
              </button>
            )}
            {showWishlist && (
              <button
                type="button"
                onClick={() => { click(); if (onToggleWishlist) onToggleWishlist(product.id); }}
                className={`flex h-9 w-9 items-center justify-center rounded-full shadow-sm ${wishlistActive ? 'text-red-500' : ''}`}
                style={{ backgroundColor: pageBg }}
                aria-label={wishlistActive ? st('في المفضلة') : st('أضف للمفضلة')}
              >
                <Heart className={`h-[18px] w-[18px] ${wishlistActive ? 'fill-red-500' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={() => { if (prevProd) { click(); onOpenProduct(prevProd); } }}
              disabled={!prevProd}
              className="flex h-9 w-9 items-center justify-center rounded-full shadow-sm disabled:opacity-30"
              style={{ backgroundColor: pageBg }}
              aria-label={st('المنتج السابق')}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => { if (nextProd) { click(); onOpenProduct(nextProd); } }}
              disabled={!nextProd}
              className="flex h-9 w-9 items-center justify-center rounded-full shadow-sm disabled:opacity-30"
              style={{ backgroundColor: pageBg }}
              aria-label={st('المنتج التالي')}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => { click(); onOpenCart(); }}
              className="relative flex h-9 w-9 items-center justify-center rounded-full shadow-sm"
              style={{ backgroundColor: pageBg }}
              aria-label={st('السلة')}
            >
              <ShoppingBag className="h-5 w-5" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full text-white text-[11px] font-bold flex items-center justify-center" style={{ backgroundColor: accent }}>
                  {cartCount}
                </span>
              )}
            </button>
          </span>
        </div>

        {/* Breadcrumb */}
        <nav className="flex items-center gap-1 overflow-hidden whitespace-nowrap text-[11px] font-bold opacity-65">
          <button type="button" onClick={() => { click(); onBack(); }} className="shrink-0 hover:opacity-100">{st('الرئيسية')}</button>
          <span className="shrink-0">‹</span>
          <button type="button" onClick={() => { click(); onBack(); }} className="shrink-0 hover:opacity-100">{product.category}</button>
          <span className="shrink-0">‹</span>
          <span className="min-w-0 truncate opacity-90"><Bdi>{product.name}</Bdi></span>
        </nav>

        <div className={mainCls}>
          {/* Gallery */}
          <div className={`${colCls} space-y-2`}>
            <div className="relative aspect-square w-full overflow-hidden rounded-[18px] bg-slate-100" data-product-gallery>
              {outfit?.hotspots && mediaView === 'front' ? (
                <Hotspots
                  imageUrl={product.imageUrl}
                  alt={product.name}
                  hotspots={outfit.hotspots}
                  accent={accent}
                  activeIndex={activeHotspot}
                  onSelect={setActiveHotspot}
                  className="h-full w-full"
                />
              ) : (
                <CrossfadeStoreImage
                  src={gallerySrc}
                  alt={product.name}
                  className={`h-full w-full object-cover ${galleryPosCls}`}
                />
              )}
              {discount > 0 && (
                <span className="absolute top-3 start-3 rounded-full px-2.5 py-0.5 text-[10.5px] font-black text-white" style={{ backgroundColor: accent }}>
                  {st('خصم')} {discount}%
                </span>
              )}
              {(product.promoBadge || product.stockStatus) && (
                <span className="absolute bottom-3 start-3 flex flex-wrap gap-1">
                  <PromoBadge product={product} />
                  <StockBadge product={product} />
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  // ATOM07: merchant imageUrl is never opened raw —
                  // javascript:/data:text/html must not execute in
                  // the store origin from the zoom button.
                  const zoomUrl = safeImageUrl(product.imageUrl);
                  if (zoomUrl) window.open(zoomUrl, '_blank', 'noopener,noreferrer');
                }}
                className="absolute top-3 end-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-slate-900 opacity-85 shadow"
                aria-label={st('تكبير الصورة')}
              >
                <Search className="h-4 w-4" />
              </button>
              {galleryCount > 1 && (
                <>
                  <button
                    type="button"
                    disabled={galleryIdx <= 0}
                    onClick={() => { setGalleryIdx((i) => Math.max(0, i - 1)); setMediaView('front'); }}
                    className="absolute start-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 opacity-85 shadow disabled:opacity-35"
                    aria-label={st('الصورة السابقة')}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={galleryIdx >= galleryCount - 1}
                    onClick={() => { setGalleryIdx((i) => Math.min(galleryCount - 1, i + 1)); setMediaView('front'); }}
                    className="absolute end-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 opacity-85 shadow disabled:opacity-35"
                    aria-label={st('الصورة التالية')}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="absolute bottom-3 end-3 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-bold text-white tabular-nums" data-gallery-counter>
                    {Math.min(galleryIdx, galleryCount - 1) + 1}/{galleryCount}
                  </span>
                </>
              )}
            </div>
            {hasRealGallery && realGallery.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pt-2" data-product-gallery-thumbs>
                {realGallery.map((src, i) => (
                  <button
                    key={`${i}-${src.slice(0, 40)}`}
                    type="button"
                    onClick={() => { setGalleryIdx(i); setMediaView('front'); }}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl transition-all ${galleryIdx === i ? '' : 'opacity-70 hover:opacity-100'}`}
                    style={galleryIdx === i ? { boxShadow: `0 0 0 2px ${pageBg}, 0 0 0 4px var(--acc, ${accent})` } : undefined}
                    aria-label={`${st('صورة')} ${i + 1}`}
                  >
                    <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={src} alt="" className="h-14 w-14 rounded-xl object-cover" />
                  </button>
                ))}
              </div>
            ) : showGalleryThumbs && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pt-2" data-product-gallery-thumbs>
                {GALLERY_POSITIONS.map((pos, i) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setGalleryIdx(i)}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl transition-all ${galleryIdx === i ? '' : 'opacity-70 hover:opacity-100'}`}
                    style={galleryIdx === i ? { boxShadow: `0 0 0 2px ${pageBg}, 0 0 0 4px var(--acc, ${accent})` } : undefined}
                    aria-label={`${st('عرض')} ${i + 1}`}
                  >
                    <SmartStoreImage slot="thumbnail" loading="lazy" decoding="async" src={product.imageUrl} alt="" className="h-14 w-14 rounded-xl object-cover" style={{ objectPosition: pos }} />
                  </button>
                ))}
              </div>
            )}
            {/* (b) Media toggles: front/back + on-model/garment. A pair
                only renders when its alternate photo exists. */}
            {((mediaToggles?.frontBack && altPhotos?.back) ||
              (mediaToggles?.modelGarment && (altPhotos?.model || altPhotos?.garment))) && (
              <div className="flex items-center justify-center gap-1.5 flex-wrap pt-1">
                {mediaToggles?.frontBack && altPhotos?.back && (
                  <span className="flex rounded-full border border-black/15 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setMediaView('front')}
                      className={`px-3.5 py-1.5 text-xs font-black ${mediaView === 'front' ? 'text-white' : ''}`}
                      style={mediaView === 'front' ? { backgroundColor: accent, color: onAccText } : undefined}
                    >
                      {st('الأمام')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaView('back')}
                      className={`px-3.5 py-1.5 text-xs font-black ${mediaView === 'back' ? 'text-white' : ''}`}
                      style={mediaView === 'back' ? { backgroundColor: accent, color: onAccText } : undefined}
                    >
                      {st('الظهر')}
                    </button>
                  </span>
                )}
                {mediaToggles?.modelGarment && (altPhotos?.model || altPhotos?.garment) && (
                  <span className="flex rounded-full border border-black/15 overflow-hidden">
                    {altPhotos?.model && (
                      <button
                        type="button"
                        onClick={() => setMediaView('model')}
                        className={`px-3.5 py-1.5 text-xs font-black ${mediaView === 'model' ? 'text-white' : ''}`}
                        style={mediaView === 'model' ? { backgroundColor: accent, color: onAccText } : undefined}
                      >
                        {st('على الموديل')}
                      </button>
                    )}
                    {altPhotos?.garment && (
                      <button
                        type="button"
                        onClick={() => setMediaView('garment')}
                        className={`px-3.5 py-1.5 text-xs font-black ${mediaView === 'garment' ? 'text-white' : ''}`}
                        style={mediaView === 'garment' ? { backgroundColor: accent, color: onAccText } : undefined}
                      >
                        {st('القطعة فقط')}
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Info */}
          <div className={`${colCls} space-y-4`}>
            <div className="space-y-2">
              <h1 className={`${titleCls} w-full`} dir="auto"><Bdi>{product.name}</Bdi></h1>
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-baseline gap-2 text-[20px] font-black tabular-nums">
                  <span style={discount > 0 ? { color: '#C0392B' } : undefined}>{product.price} {currency}</span>
                  {product.originalPrice && product.originalPrice > product.price && (
                    <span className="text-sm font-bold opacity-50 line-through">{product.originalPrice} {currency}</span>
                  )}
                </p>
                {product.rating ? (
                  <span className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-black shadow-sm" style={{ backgroundColor: pageBg }}>
                    <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                    <span className="tabular-nums">{product.rating.toFixed(1)}</span>
                  </span>
                ) : null}
              </div>
              {boughtCount !== undefined && boughtCount > 0 && (
                <p className="text-xs font-black" style={{ color: accent }}>{st('اشترى')} {boughtCount} {st('عميل هذا المنتج')}</p>
              )}
              {specChips && product.features && product.features.length > 0 && (
                <div className="flex gap-1.5 flex-wrap pt-1">
                  {product.features.map((f) => (
                    <span key={f} className="px-2.5 py-1 rounded-full border border-black/15 text-[11px] font-black" dir="ltr">
                      {f}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {product.features && product.features.length > 0 && (
              <ul className="space-y-1.5">
                {product.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <Check className="w-4 h-4 mt-0.5 shrink-0" style={{ color: accent }} />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            )}

            {showCompare && (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => { click(); if (onToggleCompare) onToggleCompare(product.id); }}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-black ${compareActive ? 'bg-slate-950 text-white border-slate-950' : 'border-black/15'}`}
                >
                  <Scale className="w-4 h-4" />
                  {st('قارن المنتج')}
                </button>
              </div>
            )}

            {variants.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold">{st('اللون:')} <span className="opacity-70">{color}</span></p>
                <div className="flex items-center gap-2 flex-wrap" data-product-swatches>
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => { setColor(v.nameAr); setColorTouched(true); setGalleryIdx(0); setMediaView('front'); }}
                      title={v.nameAr}
                      data-variant-swatch={v.id}
                      className={`h-10 w-10 shrink-0 rounded-[10px] border border-black/15 transition-all ${color === v.nameAr ? 'scale-105' : 'opacity-80 hover:opacity-100'}`}
                      style={{ backgroundColor: v.hex, boxShadow: color === v.nameAr ? `0 0 0 2px ${pageBg}, 0 0 0 4px var(--acc, ${accent})` : undefined }}
                      aria-label={v.nameAr}
                    />
                  ))}
                </div>
              </div>
            )}

            {outfit ? (
              <OutfitBuilder
                pieces={outfit.pieces}
                bundlePercent={outfit.bundlePercent}
                currency={currency}
                accent={accent}
                onAccText={onAccText}
                freeShippingThreshold={freeShippingThreshold}
                activeHotspot={activeHotspot}
                onHotspotSelect={setActiveHotspot}
                onAddOutfit={(items) => {
                  if (onAddOutfit) onAddOutfit(items);
                  else items.forEach((it) => onAddToCart(it.product, it.size, it.color, it.qty));
                }}
                cod={
                  cod?.enabled
                    ? { onSubmit: cod.onSubmit, onDone: cod.onDone }
                    : undefined
                }
              />
            ) : (
              <>
            {variantPolicy.showSelector && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold">{st(`${variantPolicy.labelAr}:`)}</p>
                  {sizeGuide && (
                    <button
                      type="button"
                      onClick={() => { click(); setShowGuide((v) => !v); document.getElementById('product-page-size-guide')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                      className="text-[11px] font-black underline underline-offset-2"
                      style={{ color: accent }}
                    >
                      {st('دليل المقاسات')}
                    </button>
                  )}
                </div>
                <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
                  {variantPolicy.options.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSize(sz)}
                      className={`h-10 shrink-0 whitespace-nowrap rounded-xl border px-4 text-xs font-black transition-all ${size === sz ? 'bg-slate-950 text-white border-slate-950' : 'border-slate-300 hover:border-slate-950'}`}
                      style={size === sz ? undefined : { backgroundColor: pageBg }}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {trackedStock !== null && trackedStock > 0 && trackedStock <= LOW_STOCK_THRESHOLD && (
              <p data-stock-remaining className="text-[11px] font-black text-amber-600">{st('متبقي')} {trackedStock} {st('فقط — اطلب قبل ما يخلص')}</p>
            )}
            <div className="flex items-center gap-2.5 pt-1">
              <div className="flex h-[44px] w-[108px] shrink-0 items-center justify-between rounded-xl border border-slate-300 px-2" style={{ backgroundColor: pageBg }} data-qty-stepper>
                <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex h-8 w-8 items-center justify-center font-black text-lg leading-none" aria-label={st('تقليل الكمية')}>−</button>
                <span className="w-6 text-center text-sm font-black tabular-nums">{qty}</span>
                <button type="button" onClick={() => setQty((q) => clampQtyToStock(product, Math.min(99, q + 1), size, color))} className="flex h-8 w-8 items-center justify-center font-black text-lg leading-none" aria-label={st('زيادة الكمية')}>+</button>
              </div>
              <button
                type="button"
                disabled={soldOut}
                onClick={() => { click(); addToCart(); }}
                className="h-[44px] min-w-0 flex-1 whitespace-nowrap rounded-xl border-2 border-slate-950 text-[13.5px] font-bold transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                style={{ backgroundColor: pageBg }}
                data-add-to-cart
              >
                {effectiveSoldOut ? st('نفذت الكمية') : addedFlash ? st('تمت الإضافة ✓') : st('أضف إلى السلة')}
              </button>
            </div>
            <button
              type="button"
              disabled={soldOut}
              onClick={() => { click(); buyNow(); }}
              className="flex h-[46px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-sm font-extrabold shadow-lg transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: accent, color: onAccText }}
              data-buy-now
            >
              {effectiveSoldOut ? st('نفذت الكمية') : <>{buyLabel} <ArrowLeft className="h-4 w-4" aria-hidden="true" /></>}
            </button>
            </>
            )}
            {/* (k) 1-step COD quick-order for the single product. */}
            {cod?.enabled && !outfit && !soldOut && (
              <CodQuickOrder
                lines={[{ product, size, color, qty: 1, unitPrice: product.price }]}
                qtyOptions={cod.qtyOptions}
                currency={currency}
                accent={accent}
                onAccText={onAccText}
                freeShippingThreshold={freeShippingThreshold}
                onSubmit={cod.onSubmit}
                onDone={cod.onDone}
              />
            )}
          </div>
        </div>

        {/* Detail tabs: description / shipping / returns / COD */}
        <div className="space-y-3 rounded-3xl p-4" style={{ backgroundColor: pageBg }}>
          <div className="-mx-1 flex gap-2 overflow-x-auto no-scrollbar px-1 py-1" data-detail-tabs>
            {([
              ['desc', st('الوصف')],
              ['shipping', st('الشحن')],
              ['returns', st('الإرجاع')],
              ['cod', st('الدفع عند الاستلام')],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDetailTab(key)}
                className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[12px] font-semibold ${detailTab === key ? 'text-white' : 'border border-black/15'}`}
                style={detailTab === key ? { backgroundColor: accent, color: onAccText } : undefined}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="text-sm leading-relaxed opacity-80 space-y-2">
            {detailTab === 'desc' ? (
              <>
                <p>{descText}</p>
                {product.colors && product.colors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDescOpen((v) => !v)}
                    className="text-xs font-black underline underline-offset-2"
                  >
                    {descOpen ? st('إخفاء التفاصيل') : st('تفاصيل أكثر')}
                  </button>
                )}
                {descOpen && (
                  <ul className="list-disc ps-5">
                    <li>{st('الألوان المتاحة:')} {product.colors?.map((c) => c.name).join(storeLang === 'en' ? ', ' : '، ')}</li>
                  </ul>
                )}
              </>
            ) : detailTab === 'shipping' ? (
              <p>{st('نوصل طلبك لباب البيت خلال يومين إلى 5 أيام عمل')}{freeShippingThreshold !== undefined && freeShippingThreshold > 0 ? `${st('، والشحن مجاني للطلبات فوق')} ${freeShippingThreshold} ${currency}` : ''}.</p>
            ) : detailTab === 'returns' ? (
              <p>{st('تقدر تستبدل أو ترجع المنتج خلال 14 يوم من الاستلام بشرط يكون بحالته الأصلية وبدون استخدام.')}</p>
            ) : (
              <p>{st('الدفع عند الاستلام متاح — ادفع كاش أو بالمحفظة لما تستلم طلبك.')}</p>
            )}
          </div>
        </div>

        {/* Size guide */}
        {sizeGuide && (
          <div id="product-page-size-guide" className="rounded-3xl p-4 space-y-3" style={{ backgroundColor: pageBg }}>
            <div className="flex items-center justify-between">
              <h2 className="font-black text-base">{st('دليل المقاسات')}</h2>
              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                className="text-[11px] font-black underline underline-offset-2"
                style={{ color: accent }}
              >
                {showGuide ? st('إخفاء الجدول') : st('عرض الجدول')}
              </button>
            </div>
            {/* (a) Size calculator: height + weight -> recommended size. */}
            {sizeCalc && (
              <SizeCalculator
                table={sizeCalc.table}
                modelRefs={sizeCalc.modelRefs}
                accent={accent}
                onAccText={onAccText}
                availableSizes={variantPolicy.options}
                onApplySize={(s) => setSize(s)}
              />
            )}
            {showGuide && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-bold text-center border border-slate-200 rounded-xl overflow-hidden">
                    <thead>
                      <tr className="bg-slate-950 text-white">
                        {sizeGuide.columns.map((c) => (
                          <th key={c} className="px-2 py-2">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sizeGuide.rows.map((r) => (
                        <tr key={r.size} className="border-t border-slate-200">
                          <td className="px-2 py-2 font-black">{r.size}</td>
                          {r.values.map((v, i) => (
                            <td key={i} className="px-2 py-2">{v}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {sizeGuide.note ? (
                  <p className="text-sm font-bold leading-relaxed opacity-80">{sizeGuide.note}</p>
                ) : null}
                {sizeGuideExtras?.fabric ? (
                  <p className="text-sm font-bold leading-relaxed opacity-80">{sizeGuideExtras.fabric}</p>
                ) : null}
                {sizeGuideExtras?.fit ? (
                  <p className="text-sm font-bold leading-relaxed opacity-80">{sizeGuideExtras.fit}</p>
                ) : null}
                {sizeGuideExtras?.choose ? (
                  <p className="text-sm font-bold leading-relaxed opacity-80">{sizeGuideExtras.choose}</p>
                ) : null}
              </>
            )}
          </div>
        )}

        {/* Related products */}
        {related.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-black text-base">{st('منتجات مشابهة')}</h2>
            <div className={`grid grid-cols-2 gap-2.5 ${desk ? 'grid-cols-4 gap-4' : mob ? '' : '@[48rem]:grid-cols-4 @[48rem]:gap-4'}`} data-related-grid>
              {related.map((p) => {
                const d = p.originalPrice && p.originalPrice > p.price
                  ? Math.round((1 - p.price / p.originalPrice) * 100)
                  : 0;
                return (
                  <button key={p.id} type="button" onClick={() => { click(); onOpenProduct(p); }} className="min-w-0 text-right">
                    <span className="relative block">
                      <SmartStoreImage src={p.imageUrl} alt={p.name} className="aspect-square w-full rounded-2xl bg-slate-100 object-cover" />
                      {d > 0 && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-white text-[10px] font-black" style={{ backgroundColor: accent }}>
                          {st('خصم')} {d}%
                        </span>
                      )}
                    </span>
                    <span className="block text-xs font-black mt-1.5 line-clamp-1" dir="auto"><Bdi>{p.name}</Bdi></span>
                    <span className="block text-xs font-black opacity-70">
                      {p.price} {currency}
                      {p.originalPrice && p.originalPrice > p.price && (
                        <span className="opacity-50 line-through mr-1 font-bold">{p.originalPrice}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
