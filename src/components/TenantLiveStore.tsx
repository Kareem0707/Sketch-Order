import React, { useState, useEffect, useRef } from 'react';
import {
 ShoppingBag,
 ArrowRight,
 Heart,
 Star,
 Search,
 CheckCircle2,
 X,
 Send,
 Plus,
 MessageCircle,
 Menu,
 Sun,
 Moon,
 Scale,
 Eye,
 Feather,
 Sparkles,
 ChevronLeft,
 ChevronRight,
 ChevronDown,
 ChevronUp,
 Check,
 Share2,
 Volume2,
 VolumeX,
} from 'lucide-react';
import type {
 TenantStoreAccount,
 TenantCustomerOrder,
 CustomProduct,
 CartItem,
} from '../types';
import { effectiveSizeGuide } from '../types';
import { playClick, playCashSound, playButtonPop, setSoundEnabled } from '../utils/soundEffects';
import { flyToCart } from '../utils/flyToCart';
import { useRevealOnScroll } from '../utils/reveal';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { loadTenantStore, loadTenantOrders, submitTenantOrder } from '../lib/storePersistence';
import { STUDIO_TEMPLATES } from './FullPageStoreStudio';
import type { EasyOrdersOptions } from './studioData';
import { storeLayoutFor, resolveStoreLayout, layoutPresetById, layoutFamilyForPreset } from './studioData';
import { getColorScheme } from './studioColorSchemes';
import { normalizeAxes, sectionVariantClasses } from './sectionVariants';
import { contrastTextOn } from './templateCardComposition';

// Easy-orders shared constants (data, not per-template copy):
// - Gallery crops: a product has one photo, so the 4 thumbnails are crops
//   of that same photo (top/center/bottom/left) — never other products' images.
// - Payment badges are text pills (no hotlinked brand logos).
const EO_GALLERY_POSITIONS = ['center', 'top', 'bottom', 'left'] as const;
const EO_PAYMENT_BADGES = ['VISA', 'Mastercard', 'ميزة', 'فودافون كاش'];
// Benefit-strip icons, paired with eo.benefits labels by index.
const EO_BENEFIT_ICONS = [Eye, Feather, Sun, Sparkles] as const;

// Brand icons as inline SVG (lucide-react v1.x removed brand icons).
const FacebookIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M13.5 21.5v-7.2h2.4l.4-2.9h-2.8V9.5c0-.8.3-1.4 1.5-1.4h1.4V5.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.2H8v2.9h2.5v7.2h3z" />
  </svg>
);
const InstagramIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </svg>
);


interface TenantLiveStoreProps {
 subdomain: string;
 onBackToMerchantPortal: () => void;
 onBackToHome: () => void;
}

export const TenantLiveStore: React.FC<TenantLiveStoreProps> = ({
 subdomain,
 onBackToMerchantPortal: _onBackToMerchantPortal,
 onBackToHome,
}) => {
 const [store, setStore] = useState<TenantStoreAccount | null>(null);
 const [storeNotFound, setStoreNotFound] = useState<boolean>(false);
 const [selectedCategory, setSelectedCategory] = useState<string>('الكل');
 const [searchQuery, setSearchQuery] = useState<string>('');
 const [cart, setCart] = useState<CartItem[]>([]);
 const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
 // Button sounds (Task 7): ON by default; the merchant's Studio toggle
 // (storeConfig.soundsEnabled) drives it, and the customer can mute it
 // from the store header. The global flag lives in soundEffects.
 const [soundsOn, setSoundsOn] = useState(true);
 const toggleSounds = () => {
 const next = !soundsOn;
 setSoundsOn(next);
 setSoundEnabled(next);
 if (next) playButtonPop();
 };
 const soundToggleBtn = (
 <button type="button" onClick={toggleSounds} className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0" aria-label={soundsOn ? 'كتم الصوت' : 'تشغيل الصوت'}>
 {soundsOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
 </button>
 );
 // Scroll-reveal (Task 7b): .reveal sections fade/slide in as they enter
 // view; re-observed when the page or catalog changes.
 const tenantRootRef = useRef<HTMLDivElement>(null);
 const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
 const [activeProduct, setActiveProduct] = useState<CustomProduct | null>(null);
 const [selectedSize, setSelectedSize] = useState<string>('42');
 const [selectedColor, setSelectedColor] = useState<string>('Crimson / Ember');
 const [wishlist, setWishlist] = useState<string[]>([]);
 const toggleWishlist = (id: string) =>
 setWishlist((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
 const [orderConfirmed, setOrderConfirmed] = useState<TenantCustomerOrder | null>(null);

 // Easy-orders layout state (only used when the template's layout flag
 // is 'easyOrders'): gallery index, quantity, description toggle,
 // header menu/search toggles, newsletter signup, hero slider index,
 // real-orders social proof (toast).
 const [eoQty, setEoQty] = useState(1);
 const [eoGalleryIdx, setEoGalleryIdx] = useState(0);
 const [eoDescOpen, setEoDescOpen] = useState(false);
 const [eoMenuOpen, setEoMenuOpen] = useState(false);
 const [eoShowSearch, setEoShowSearch] = useState(false);
 const [eoSubscribed, setEoSubscribed] = useState(false);
 const [eoHeroIdx, setEoHeroIdx] = useState(0);
 const [recentOrders, setRecentOrders] = useState<TenantCustomerOrder[] | null>(null);
 const [toastVisible, setToastVisible] = useState(false);
 const [toastDismissed, setToastDismissed] = useState(false);
 const [eoNow, setEoNow] = useState(() => Date.now());
 const [eoDarkOverride, setEoDarkOverride] = useState<boolean | null>(null);
 const [compareIds, setCompareIds] = useState<string[]>([]);
 const [isCompareOpen, setIsCompareOpen] = useState(false);

 // Lock body scrolling while any overlay (product / checkout / confirmation
 // modal, cart drawer, compare sheet) is open.
 useBodyScrollLock(!!activeProduct || isCheckoutOpen || !!orderConfirmed || isCartOpen || isCompareOpen);
 const [eoDetailTab, setEoDetailTab] = useState<'desc' | 'shipping' | 'returns' | 'cod'>('desc');
 const [eoFaqOpen, setEoFaqOpen] = useState<string | null>(null);
 const [eoBeforeAfter, setEoBeforeAfter] = useState(50);
 const [eoSort, setEoSort] = useState<'featured' | 'low' | 'high'>('featured');
 const [eoCopied, setEoCopied] = useState(false);

 // Bought-store pages: the store is a complete website (home / offers /
 // products / about), not just a product grid.
 const [activePage, setActivePage] = useState<'home' | 'offers' | 'products' | 'about'>('home');

 // Checkout form states
 const [customerName, setCustomerName] = useState<string>('');
 const [customerPhone, setCustomerPhone] = useState<string>('');
 const [customerGov, setCustomerGov] = useState<string>('القاهرة');
 const [customerAddress, setCustomerAddress] = useState<string>('');
 const [paymentMethod, setPaymentMethod] = useState<'cash_on_delivery' | 'instapay' | 'vodafone_cash'>('cash_on_delivery');
 const [orderNotes, setOrderNotes] = useState<string>('');

 // Load store config: Supabase when configured, localStorage otherwise.
 useEffect(() => {
 let cancelled = false;
 const load = async () => {
 const found = await loadTenantStore(subdomain);
 if (cancelled) return;
 if (found) {
 setStore(found);
 setStoreNotFound(false);
 return;
 }
 // Store not found: do NOT build a fake default store. Show a clear not-found state.
 setStoreNotFound(true);
 setStore(null);
 };
 setStore(null);
 setStoreNotFound(false);
 void load();
 return () => {
 cancelled = true;
 };
 }, [subdomain]);

 // Easy-orders flags, resolved early (store may still be loading) so the
 // social-proof effect below can depend on them without breaking hook
 // order. Everything the variant renders reads `eo` — a future template
 // only changes its meta entry in studioData.ts.
 const templateMetaEarly = store ? STUDIO_TEMPLATES.find((t) => t.id === store.templateId) : undefined;
 const isEasyOrders = templateMetaEarly?.layout === 'easyOrders';
 const eo: EasyOrdersOptions = templateMetaEarly?.eo ?? {};

 // Social-proof toast: best-effort load of the store's REAL orders.
 // Under strict RLS an anonymous storefront cannot read tenant_orders,
 // so this normally resolves empty (local fallback) and nothing shows.
 // When the merchant views their own store signed in, real orders load
 // and the toast shows the latest one. Never invent names or times.
 useEffect(() => {
 if (!isEasyOrders || !(eo.socialProofToast ?? false)) return;
 let cancelled = false;
 loadTenantOrders(subdomain)
 .then((list) => { if (!cancelled) setRecentOrders(list.filter((o) => o.status !== 'cancelled')); })
 .catch(() => { if (!cancelled) setRecentOrders([]); });
 return () => { cancelled = true; };
 }, [isEasyOrders, eo.socialProofToast, subdomain]);

 useEffect(() => {
 if (!isEasyOrders || !(eo.countdown ?? false)) return;
 const t = setInterval(() => setEoNow(Date.now()), 1000);
 return () => clearInterval(t);
 }, [isEasyOrders, eo.countdown]);

 useEffect(() => {
 if (!isEasyOrders || !(eo.socialProofToast ?? false) || !recentOrders || recentOrders.length === 0 || toastDismissed) return;
 const show = setTimeout(() => setToastVisible(true), 4000);
 const hide = setTimeout(() => setToastVisible(false), 14000);
 return () => { clearTimeout(show); clearTimeout(hide); };
 }, [isEasyOrders, eo.socialProofToast, recentOrders, toastDismissed]);

 if (storeNotFound) {
 return (
 <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white font-sans p-6">
 <div className="text-center space-y-4 max-w-md">
 <p className="text-5xl font-black">المتجر غير موجود</p>
 <p className="font-bold text-slate-300">اللينك {`https://sketchorder.vercel.app/#/store/${subdomain}`} لا يخص متجراً مفعّلاً بعد. تأكد من الاسم، أو اطلب متجرك من سكتش أوردر.</p>
 <div className="flex items-center justify-center gap-2">
 <button onClick={() => { playClick(); onBackToHome(); }} className="px-4 py-2.5 rounded-xl bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] font-black text-xs">الرجوع للرئيسية</button>
 <button onClick={() => { playClick(); window.location.hash = '#/templates'; }} className="px-4 py-2.5 rounded-xl bg-white text-slate-900 font-black text-xs">تصفح القوالب</button>
 </div>
 </div>
 </div>
 );
 }

 if (!store) {
 return (
 <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white font-sans">
 <div className="text-center space-y-3">
 <div className="w-8 h-8 border-4 border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60 border-t-transparent rounded-full animate-spin mx-auto"></div>
 <p className="font-bold">جاري تحميل المتجر المستقل...</p>
 </div>
 </div>
 );
 }

 const { storeConfig } = store;
 // Button sounds (Task 7): the flag follows the merchant's Studio toggle
 // (default ON); the customer mute button in the header flips it.
 useEffect(() => {
 const enabled = storeConfig.soundsEnabled !== false;
 setSoundsOn(enabled);
 setSoundEnabled(enabled);
 }, [storeConfig.soundsEnabled]);
 // Scroll-reveal (Task 7b): .reveal sections fade/slide in as they enter
 // view; re-observed when the page or catalog changes.
 useRevealOnScroll(tenantRootRef, [activePage, storeConfig.products.length]);
 const templateMeta = STUDIO_TEMPLATES.find((t) => t.id === store.templateId);
 // The Studio color-scheme choice travels with the order into
 // store_config.colorSchemeId — apply it here so the bought site looks
 // like the customized preview: accent via the --acc var (used by the
 // accent classes below), page/card backgrounds, text colour, and dark
 // handling. No scheme id → today's behavior unchanged.
 const liveScheme = getColorScheme(storeConfig.colorSchemeId);
 const isDarkTemplate = eoDarkOverride ?? (liveScheme ? liveScheme.dark : (templateMeta?.dark ?? false));
 const liveCardBg = liveScheme?.cardBg;
 // Easy-orders derived switches (all from `eo`, with defaults, so a new
 // template can omit them). Palette comes from accentColor/bgPage/cardBg
 // via the --acc var and liveScheme, as always.
 const eoGallery = activeProduct ? [activeProduct.imageUrl] : [];
 const eoAnnouncement = isEasyOrders ? (eo.announcement ?? 'none') : 'shipping';
 const eoHeaderKind = isEasyOrders ? (eo.header ?? 'centered') : 'standard';
 const eoHeaderCentered = eoHeaderKind === 'centered';
 const eoHeaderAccent = isEasyOrders && (eo.headerAccent ?? false);
 const eoHeroKind = eo.hero ?? 'collectionCard';
 // Size guide for the product detail (B11): the owner's stored guide
 // wins, then the template's own guide, then the shared default for
 // clothing niches. Other niches get no guide at all.
 const sizeGuide = effectiveSizeGuide(storeConfig.sizeGuide, eo.sizeGuide, storeConfig.niche);
 // Storefront layout AXES — resolved ONCE from the SAVED store config
 // (tenant_stores.store_config, loaded as store.storeConfig — see
 // loadTenantStore → tenantStoreRowToAccount in storePersistence.ts)
 // + the template id, via the same resolveStoreLayout() the Studio
 // preview calls with the draft config, so preview = bought store.
 // Old stores without a saved layoutPreset fall back to the
 // template-derived preset inside the resolver. The preset id below
 // only feeds the family (minor flavor: look-cards for large-cards in
 // lookbook stores); every structural branch keys off `axes`.
 const resolvedPresetId = storeConfig.layoutPreset && layoutPresetById(storeConfig.layoutPreset)
  ? storeConfig.layoutPreset
  : storeLayoutFor(store.templateId);
 // `rawAxes` keeps the merchant's chosen variant values (incl. the new
 // per-section values); `axes` is their structural base (sectionVariants
 // normalizeAxes) and `variantCls` carries the root classes that style
 // the chosen variants in index.css.
 const rawAxes = resolveStoreLayout(storeConfig, store.templateId);
 const axes = normalizeAxes(rawAxes);
 const variantCls = sectionVariantClasses(rawAxes);
 const layoutFamily = layoutFamilyForPreset(resolvedPresetId);
 // Minor family flavor only: lookbook stores render large-cards
 // products as full-width look cards; all other branches key off axes.
 const isLookbookFamily = layoutFamily === 'lookbook';
 const isHeaderStandard = axes.header === 'standard';
 const isHeaderMinimal = axes.header === 'minimal';
 const isHeaderTransparent = axes.header === 'transparent';
 const isHeaderLogoOnly = axes.header === 'logo-only';
 const isHeaderHamburger = axes.header === 'hamburger';
 // Transparent header overlays the hero only on the dark hero (the
 // lookbook pattern: white text needs the dark image behind it). With
 // any other hero it renders as a plain bar above the hero.
 const showOverlayHeader = isHeaderTransparent && activePage === 'home' && axes.hero === 'dark';
 const isProductsRows = axes.products === 'rows';
 const isProductsMenuList = axes.products === 'menu-list';
 const isProductsLargeCards = axes.products === 'large-cards';
 const isProductsGallery = axes.products === 'gallery';
 // Product grid classes per products axis. grid-2 keeps the classic
 // 2/3/4-col responsive grid (classic-1 unchanged); grid-3 caps at 3.
 const productGridClass = isProductsLargeCards
  ? 'grid grid-cols-1 max-w-2xl mx-auto gap-6 flex-1 min-w-0'
  : axes.products === 'grid-3'
  ? 'grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 flex-1 min-w-0'
  : isProductsGallery
  ? 'grid grid-cols-2 gap-4 sm:gap-6 flex-1 min-w-0'
  : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 flex-1 min-w-0';
 const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
 const eoBuyLabel = eo.buyCtaLabel ?? 'إتمام الطلب';
 const eoHeroSlides = storeConfig.products.slice(0, 3);
 const eoHeroSlide = eoHeroSlides[Math.min(eoHeroIdx, Math.max(0, eoHeroSlides.length - 1))];
 const eoHeroProduct = storeConfig.products[0];
 // Real discount on the open product (0 when none) — product-driven.
 const eoDiscount = activeProduct && activeProduct.originalPrice && activeProduct.originalPrice > activeProduct.price
 ? Math.round((1 - activeProduct.price / activeProduct.originalPrice) * 100)
 : 0;
 // Countdown (real target from storeConfig.offerEndsAt; hidden when unset).
 const eoOfferEnd = storeConfig.offerEndsAt ? new Date(storeConfig.offerEndsAt).getTime() : 0;
 const eoCountdownMs = eoOfferEnd > 0 ? eoOfferEnd - eoNow : 0;
 const eoCountdownParts = (() => {
 const ms = Math.max(0, eoCountdownMs);
 return {
 days: Math.floor(ms / 86400000),
 hours: Math.floor((ms / 3600000) % 24),
 mins: Math.floor((ms / 60000) % 60),
 secs: Math.floor((ms / 1000) % 60),
 };
 })();
 // Real product ratings (the only source for the reviews section).
 const eoRated = storeConfig.products.filter((p) => p.rating && (p.reviewsCount ?? 0) > 0);
 const eoAvgRating = eoRated.length
 ? eoRated.reduce((sum, p) => sum + (p.rating || 0), 0) / eoRated.length
 : 0;
 const eoTotalReviews = eoRated.reduce((sum, p) => sum + (p.reviewsCount || 0), 0);
 // Compare tray (live store only).
 const eoCompareProducts = storeConfig.products.filter((p) => compareIds.includes(p.id));
 // Prev/next product for the product page.
 const eoActiveIdx = activeProduct ? storeConfig.products.findIndex((p) => p.id === activeProduct.id) : -1;
 const eoPrevProd = eoActiveIdx > 0 ? storeConfig.products[eoActiveIdx - 1] : null;
 const eoNextProd = eoActiveIdx >= 0 && eoActiveIdx < storeConfig.products.length - 1
 ? storeConfig.products[eoActiveIdx + 1]
 : null;
 // Description text for the product page (real product copy, neutral fallback).
 const eoDescText = activeProduct?.description || 'منتج بجودة عالية وتصميم عملي يناسب استخدامك اليومي.';
 // How many real orders contain this product (social proof, real data only).
 const eoBoughtCount = (productId: string) =>
 (recentOrders ?? []).filter((o) => o.items.some((i) => i.id === productId)).length;
 // Latest real order for the toast (null → no toast).
 const toastOrder = (recentOrders ?? [])[0] ?? null;
 const toastFirstName = toastOrder ? toastOrder.customerName.split(' ')[0] : '';
 const toastProductName = toastOrder?.items[0]?.name ?? 'منتج من المتجر';
 const toastMinutes = toastOrder ? Math.max(1, Math.round((Date.now() - new Date(toastOrder.createdAt).getTime()) / 60000)) : 0;
 const toastAgo = toastMinutes < 60
 ? `قبل ${toastMinutes} دقيقة`
 : toastMinutes < 1440
 ? `قبل ${Math.floor(toastMinutes / 60)} ساعة`
 : `قبل ${Math.floor(toastMinutes / 1440)} يوم`;

 const handleAddToCart = (product: CustomProduct, size = selectedSize, color = selectedColor, qty = 1) => {
 playCashSound();
 playButtonPop();
 flyToCart();
 setCart((prev) => {
 // A line is one product + one size + one colour: the same product
 // in another colour/size is a separate line, never merged into it.
 const existing = prev.find(
 (item) => item.id === product.id && item.selectedSize === size && item.selectedColor === color
 );
 if (existing) {
 return prev.map((item) =>
 item.id === product.id && item.selectedSize === size && item.selectedColor === color
 ? { ...item, quantity: item.quantity + qty }
 : item
 );
 }
 return [
 ...prev,
 {
 ...product,
 quantity: qty,
 selectedSize: size,
 selectedColor: color,
 },
 ];
 });
 };

 // Open a product detail and reset the easy-orders selectors to the
 // product's own first colour/size. Always reset (empty when the
 // product defines none) so a previous product's size/colour never
 // leaks into this product's cart line.
 const openProduct = (prod: CustomProduct) => {
 playClick();
 setActiveProduct(prod);
 setSelectedSize(prod.sizes && prod.sizes.length > 0 ? prod.sizes[0] : '');
 setSelectedColor(prod.colors && prod.colors.length > 0 ? prod.colors[0].name : '');
 setEoQty(1);
 setEoGalleryIdx(0);
 setEoDescOpen(false);
 };

 const handleUpdateQty = (index: number, delta: number) => {
 playClick();
 setCart((prev) => {
 const updated = [...prev];
 updated[index].quantity += delta;
 if (updated[index].quantity <= 0) {
 return updated.filter((_, i) => i !== index);
 }
 return updated;
 });
 };

 const cartSubtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
 const eoFreeShipReached = isEasyOrders && (eo.freeShippingThreshold ?? 0) > 0 && cartSubtotal >= (eo.freeShippingThreshold ?? 0);
 const shippingFee = cartSubtotal > 0 ? (eoFreeShipReached ? 0 : 50) : 0;
 const grandTotal = cartSubtotal + shippingFee;

 // Submit Order
 const handleCompleteOrder = async (e: React.FormEvent) => {
 e.preventDefault();
 if (cart.length === 0) return;
 playCashSound();

 const orderId = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
 const newOrder: TenantCustomerOrder = {
 id: orderId,
 tenantSubdomain: subdomain,
 createdAt: new Date().toLocaleString('ar-EG'),
 customerName,
 customerPhone,
 customerGovernorate: customerGov,
 customerAddress,
 items: cart,
 totalAmount: grandTotal,
 paymentMethod,
 status: 'new',
 notes: orderNotes,
 };

 // 1. Save the order (Supabase tenant_orders when configured, with
 // localStorage fallback) and bump the store's sales counters.
 await submitTenantOrder(newOrder, store);

 // 2. Dispatch global event so merchant dashboard updates live
 window.dispatchEvent(
 new CustomEvent('sketch_new_tenant_order', {
 detail: { subdomain, order: newOrder },
 })
 );

 setOrderConfirmed(newOrder);
 setCart([]);
 setIsCheckoutOpen(false);
 };

 const filteredProducts = storeConfig.products.filter((p) => {
 const matchesCategory =
 selectedCategory === 'الكل' || p.category === selectedCategory;
 const matchesSearch =
 searchQuery === '' ||
 p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
 p.category.toLowerCase().includes(searchQuery.toLowerCase());
 return matchesCategory && matchesSearch;
 });

 // Offers = products with a REAL old price (a genuine discount).
 const offerProducts = storeConfig.products.filter(
 (p) => p.originalPrice && p.originalPrice > p.price,
 );
 const pageProducts = activePage === 'offers' ? offerProducts : filteredProducts;
 const eoVisibleProducts = isEasyOrders && (eo.sortable ?? false) && eoSort !== 'featured'
 ? [...pageProducts].sort((a, b) => (eoSort === 'low' ? a.price - b.price : b.price - a.price))
 : pageProducts;
 // Grid fallback for tiny catalogs: a store with ≤ 6 products renders
 // its products as a grid instead of per-category rows, so a 4-product
 // store fills a 1920px desktop instead of one 384px card per row with
 // ~60% empty space. Larger catalogs keep the rows identity unchanged.
 // Columns follow the visible (filtered / sorted) count, so a selected
 // category still shows its own products in the grid; the EO sort order
 // is preserved because the grid renders eoVisibleProducts as-is.
 // 1 column on a 390px phone (near-full-width cards), 2 on sm, 3–4 on lg.
 const isTinyCatalog = storeConfig.products.length <= 6;
 const tinyCatalogGridClass = eoVisibleProducts.length <= 1
  ? 'grid grid-cols-1 gap-4 sm:gap-6 justify-items-center'
  : eoVisibleProducts.length === 2
  ? 'grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 justify-items-center'
  : eoVisibleProducts.length === 3
  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 justify-items-center'
  : eoVisibleProducts.length === 4
  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 justify-items-center'
  : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 justify-items-center';
 const discountPct = (p: CustomProduct) =>
 p.originalPrice && p.originalPrice > p.price
 ? Math.round((1 - p.price / p.originalPrice) * 100)
 : 0;


 // Storefront layout families — shared page list + per-family product
 // renderers (compact market card, menu row, look card). All reuse the
 // same openProduct / handleAddToCart handlers as the standard cards.
 const STORE_PAGES = [
  ['home', 'الرئيسية'],
  ['offers', 'العروض'],
  ['products', 'المنتجات'],
  ['about', 'عن المتجر'],
 ] as const;
 // L4 market: compact card for horizontally scrolling category rows.
 // `grow` stretches a card when its row holds only 1–2 cards, so a small
 // catalog does not leave a single 176px card in a wide column.
 const renderMarketCard = (prod: CustomProduct, grow = false) => {
  const discount = discountPct(prod);
  return (
   <div
    key={prod.id}
    onClick={() => openProduct(prod)}
    className={grow
     ? "effect-tilt flex-1 min-w-0 max-w-sm bg-white text-slate-900 rounded-3xl overflow-hidden cursor-pointer border border-slate-200 hover:shadow-lg transition-shadow"
     : "effect-tilt w-44 shrink-0 bg-white text-slate-900 rounded-3xl overflow-hidden cursor-pointer border border-slate-200 hover:shadow-lg transition-shadow"}
    style={liveCardBg ? { backgroundColor: liveCardBg, color: liveScheme?.textColor } : undefined}
   >
    <div className="relative aspect-square bg-slate-100 overflow-hidden">
     <img src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
     {discount > 0 && (
      <span className={`absolute top-2 right-2 px-2 py-1 rounded-full bg-red-500 text-white text-[11px] font-black${storeConfig.offerEndsAt ? ' discount-pulse' : ''}`}>
       خصم {discount}%
      </span>
     )}
    </div>
    <div className="p-3 space-y-1">
     <h3 className="font-black text-sm leading-snug line-clamp-2" dir="auto">{prod.name}</h3>
     <p className="font-black text-base">
      {prod.price} {storeConfig.currency}
      {prod.originalPrice && prod.originalPrice > prod.price && (
       <span className="text-xs opacity-50 line-through mr-1.5 font-bold">{prod.originalPrice}</span>
      )}
     </p>
     <button
      onClick={(e) => {
       e.stopPropagation();
       handleAddToCart(prod, prod.sizes?.[0] || selectedSize, prod.colors?.[0]?.name || selectedColor);
      }}
      className="w-full py-2 rounded-full text-[var(--on-acc,#FFFFFF)] font-black text-xs"
      style={{ backgroundColor: 'var(--acc, #D9722B)' }}
     >
      أضف إلى السلة
     </button>
    </div>
   </div>
  );
 };
 // Rows fix: a row with 1–2 cards stretches to fill the width instead of
 // leaving a single 176px card in a wide column; rows with 3+ cards keep
 // the horizontally scrolling identity unchanged.
 const renderMarketRow = (prods: CustomProduct[]) => {
  const sparse = prods.length <= 2;
  return (
   <div className={sparse ? "flex gap-3 pb-2" : "flex gap-3 overflow-x-auto pb-2"}>
    {prods.map((p) => renderMarketCard(p, sparse))}
   </div>
  );
 };
 // L5 menu: horizontal menu-item row (thumb + name + desc + price + round add).
 const renderMenuRow = (prod: CustomProduct) => (
  <div
   key={prod.id}
   onClick={() => openProduct(prod)}
   className={`flex items-center gap-3 rounded-2xl border p-3 cursor-pointer hover:shadow-md transition-shadow ${
    isDarkTemplate ? 'bg-[#131A29] border-slate-800' : 'bg-white border-slate-200'
   }`}
   style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
  >
   <img src={prod.imageUrl} alt={prod.name} className="w-20 h-20 rounded-xl object-cover shrink-0" />
   <div className="flex-1 min-w-0">
    <h3 className="font-black text-sm leading-snug" dir="auto">{prod.name}</h3>
    <p className="text-xs font-bold opacity-60 line-clamp-2 mt-0.5">{prod.description || prod.category}</p>
    <p className="font-black text-base mt-1">
     {prod.price} {storeConfig.currency}
     {prod.originalPrice && prod.originalPrice > prod.price && (
      <span className="text-xs opacity-50 line-through mr-1.5 font-bold">{prod.originalPrice}</span>
     )}
    </p>
   </div>
   <button
    onClick={(e) => {
     e.stopPropagation();
     handleAddToCart(prod, prod.sizes?.[0] || selectedSize, prod.colors?.[0]?.name || selectedColor);
    }}
    className="w-10 h-10 rounded-full text-[var(--on-acc,#FFFFFF)] shrink-0 flex items-center justify-center shadow"
    style={{ backgroundColor: 'var(--acc, #D9722B)' }}
    aria-label="أضف للسلة"
   >
    <Plus className="w-5 h-5" />
   </button>
  </div>
 );
 // L6 lookbook: full-width look card, name + price overlaid on the image.
 const renderLookCard = (prod: CustomProduct) => (
  <div
   key={prod.id}
   onClick={() => openProduct(prod)}
   className="relative rounded-3xl overflow-hidden cursor-pointer group"
  >
   <img src={prod.imageUrl} alt={prod.name} className="w-full aspect-[4/3] object-cover group-hover:scale-105 transition-transform duration-300" />
   <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
   <div className="absolute bottom-0 right-0 left-0 p-5 flex items-end justify-between gap-3 text-white">
    <div className="min-w-0">
     <h3 className="font-black text-lg leading-snug" dir="auto">{prod.name}</h3>
     <p className="font-black text-base mt-0.5">
      {prod.price} {storeConfig.currency}
      {prod.originalPrice && prod.originalPrice > prod.price && (
       <span className="text-xs opacity-70 line-through mr-1.5 font-bold">{prod.originalPrice}</span>
      )}
     </p>
    </div>
    <button
     onClick={(e) => {
      e.stopPropagation();
      handleAddToCart(prod, prod.sizes?.[0] || selectedSize, prod.colors?.[0]?.name || selectedColor);
     }}
     className="w-11 h-11 rounded-full bg-white text-slate-900 shrink-0 flex items-center justify-center shadow-lg"
     aria-label="أضف للسلة"
    >
     <Plus className="w-5 h-5" />
    </button>
   </div>
  </div>
 );

 // Category pills bar (categories axis 'pills'). Rendered inside the
 // standard header when it is sticky, or as a standalone bar below any
 // other header variant.
 const renderCategoryPills = () => (
  <div className="store-categories border-t border-inherit/20 overflow-x-auto scrollbar-none snap-x scroll-smooth">
   <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-2">
    {storeConfig.categories.map((cat, i) => (
     <button
      key={i}
      onClick={() => {
       playClick();
       setSelectedCategory(cat);
      }}
      className={`px-4 py-1.5 rounded-full text-xs font-black whitespace-nowrap snap-start transition-all ${
       selectedCategory === cat
        ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:text-[var(--on-acc,#FFFFFF)] shadow-xs'
        : 'bg-inherit hover:bg-slate-500/10 opacity-85 hover:opacity-100'
      }`}
     >
      {cat}
     </button>
    ))}
    {/* Trailing spacer: in RTL the scroll-end padding collapses, so the last chip would be cut mid-way on phones */}
    <span className="shrink-0 w-2" aria-hidden="true" />
   </div>
  </div>
 );

 // Merchant contact for the footer / about page.
 const contactPhone = store.ownerPhone || storeConfig.whatsappNumber || '';
 const waDigits = contactPhone.replace(/\D/g, '').replace(/^0/, '20');



 return (
 <div
 ref={tenantRootRef}
 // Bought-store content is Arabic regardless of the platform language:
 // pin the storefront to RTL so switching the site to en/fr/de/es does
 // not flip a client's Arabic store to LTR.
 dir="rtl"
 className={`tenant-store min-h-screen font-body antialiased selection:bg-[var(--acc,#D9722B)] selection:text-white ${variantCls} ${
 isDarkTemplate ? 'bg-[#090D16] text-white' : 'bg-[#FAFAFA] text-slate-900'
 }`}
 style={{
 // --acc is ALWAYS set: scheme accent, else the template's own accent,
 // else the platform default — so no store (e.g. old stores with no
 // colorSchemeId) ever renders a bare var(--acc) as transparent.
 '--acc': liveScheme?.accent ?? templateMeta?.accentColor ?? '#D9722B',
 '--on-acc': contrastTextOn(liveScheme?.accent ?? templateMeta?.accentColor ?? '#D9722B'),
 ...(liveScheme ? { backgroundColor: liveScheme.bgPage, color: liveScheme.textColor } : {}),
 // The font the merchant picked in the Studio (storeConfig.fontFamily)
 // wins over the template's own font; headings pick it up via the
 // .tenant-store rule in index.css, body text inherits it here.
 ...((storeConfig.fontFamily ?? templateMeta?.fontFamily) ? { fontFamily: storeConfig.fontFamily ?? templateMeta?.fontFamily, '--store-font': storeConfig.fontFamily ?? templateMeta?.fontFamily } : {}),
 } as React.CSSProperties}
 >
 {/* ======================================================== */}
 {/* 0. SIMULATOR CONTROLS BAR (Top of Page) */}
 {/* ======================================================== */}
 {store?.status === 'suspended' && (
        <div className="bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:text-[var(--on-acc,#FFFFFF)] px-4 py-2 text-center text-xs font-black flex items-center justify-center gap-2">
          <span>تنبيه: هذا المتجر معطل مؤقتاً بواسطة الإدارة. يُرجى مراجعة إدارة منصة سكتش أوردر لإعادة تفعيله.</span>
        </div>
      )}
      <div className="bg-slate-950 text-white border-b border-slate-800 text-xs py-2 px-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 select-none">
 <div className="flex items-center gap-2 min-w-0 flex-1">
 <span className="w-2 h-2 rounded-full bg-[var(--acc,#D9722B)] animate-ping shrink-0"></span>
 <span className="font-bold shrink-0">أنت الآن تتصفح المتجر المباشر الحقيقي للزبائن:</span>
 <span className="font-mono text-zinc-400 font-black truncate min-w-0" dir="ltr">
 https://sketchorder.vercel.app/#/store/{subdomain}
 </span>
 </div>

 <div className="flex items-center gap-2 shrink-0">
 <button
 onClick={() => {
 playClick();
 onBackToHome();
 }}
 className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
 >
 الرئيسية
 </button>
 </div>
 </div>

 {/* ======================================================== */}
 {/* 1. STORE HEADER */}
 {/* ======================================================== */}
 {/* Announcement Strip */}
 {eoAnnouncement === 'shipping' && (
 <div className="bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:text-[var(--on-acc,#FFFFFF)] text-[11px] font-black py-1.5 px-4 text-center">
 شحن سريع لجميع المحافظات خلال 24-48 ساعة • الدفع عند الاستلام أو إنستاباي
 </div>
 )}
 {eoAnnouncement === 'returns' && (
 <div className="bg-black text-white text-[11px] font-black py-1.5 px-4 text-center">
 استلام ✅ | استبدال أو استرجاع خلال 14 يوم
 </div>
 )}
 {eoAnnouncement === 'marquee' && eo.marqueeText && (
 <div className="overflow-hidden py-1.5 text-[11px] font-black" style={{ backgroundColor: eo.marqueeBg ?? 'var(--acc, #D9722B)', color: eo.marqueeFg ?? 'var(--on-acc, #FFFFFF)' }}>
 <div className="eo-marquee-track">
 <span className="whitespace-nowrap px-2">{eo.marqueeText}</span>
 <span className="whitespace-nowrap px-2" aria-hidden="true">{eo.marqueeText}</span>
 </div>
 </div>
 )}
 {/* Header variant 'announcement': a slim offer bar above the header
 showing the store tagline. Cart variant 'top-bar': a slim bar above
 the header with the live cart summary + a button to the cart. */}
 {rawAxes.header === 'announcement' && (
 <div className="bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] text-[11px] font-black py-1.5 px-4 text-center">
 {storeConfig.tagline}
 </div>
 )}
 {rawAxes.cart === 'top-bar' && (
 <div className="flex items-center gap-2 px-4 py-1.5 text-xs font-black border-b border-slate-200 bg-white text-slate-900">
 <ShoppingBag className="w-4 h-4 shrink-0" />
 <span className="flex-1 truncate">{cartCount} منتج — {grandTotal} {storeConfig.currency}</span>
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="px-3 py-1 rounded-lg text-[var(--on-acc,#FFFFFF)] text-[11px] font-black shrink-0"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 عرض الطلب
 </button>
 </div>
 )}
 {showOverlayHeader ? null : (
 <header
 className={`store-header ${axes.categories === 'tabs' ? 'relative' : 'sticky'} top-0 z-30 border-b backdrop-blur-md transition-colors ${
 eoHeaderAccent
 ? 'border-transparent text-[var(--on-acc,#FFFFFF)]'
 : isDarkTemplate
 ? 'bg-[#090D16]/95 border-slate-800 text-white'
 : 'bg-white/95 border-slate-200 text-slate-900'
 }`}
 style={eoHeaderAccent ? { backgroundColor: 'var(--acc, #D9722B)', color: 'var(--on-acc, #FFFFFF)' } : liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 {isHeaderStandard && eoHeaderCentered && (
 <>
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
 <button
 onClick={() => { playClick(); setEoMenuOpen((v) => !v); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="القائمة"
 >
 <Menu className="w-5 h-5" />
 </button>
 <div className="flex-1 min-w-0 text-center">
 <p className="font-black text-lg sm:text-xl tracking-wide truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 {eo.headerTagline ? (
 <p className="text-[9px] font-bold tracking-[0.3em] opacity-80">{eo.headerTagline}</p>
 ) : null}
 {(eo.headerPhone ?? false) && contactPhone ? (
 <p className="text-[11px] font-bold opacity-70" dir="ltr">{contactPhone}</p>
 ) : null}
 </div>
 <button
 onClick={() => { playClick(); setEoShowSearch((v) => !v); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="بحث"
 >
 <Search className="w-5 h-5" />
 </button>
 {(eo.darkToggle ?? false) && (
 <button
 onClick={() => { playClick(); setEoDarkOverride((v) => (v === null ? !isDarkTemplate : !v)); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="تبديل المظهر"
 >
 {isDarkTemplate ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
 </button>
 )}
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cart.reduce((sum, item) => sum + item.quantity, 0)}
 </span>
 )}
 </button>
 </div>
 {eoShowSearch && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3">
 <input
 type="text"
 placeholder="ابحث عن أي منتج..."
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className="w-full px-4 py-2 rounded-full text-xs font-bold border border-slate-300 bg-slate-100 text-slate-900 outline-none focus:border-slate-900"
 />
 </div>
 )}
 {eoMenuOpen && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3">
 <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lg p-2 space-y-1">
 {([
 ['home', 'الرئيسية'],
 ['offers', 'العروض'],
 ['products', 'المنتجات'],
 ['about', 'عن المتجر'],
 ] as const).map(([page, label]) => (
 <button
 key={page}
 onClick={() => { playClick(); setActivePage(page); setEoMenuOpen(false); }}
 className={`w-full text-right px-3 py-2 rounded-xl text-xs font-black ${activePage === page ? 'bg-slate-950 text-white' : 'hover:bg-slate-100'}`}
 >
 {label}
 </button>
 ))}
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black hover:bg-slate-100"
 >
 <MessageCircle className="w-4 h-4" />
 <span>تواصل واتساب</span>
 </a>
 </div>
 </div>
 )}
 </>
 )}
 {isHeaderStandard && isEasyOrders && eoHeaderKind === 'pill' && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3">
 <div className="flex items-center gap-2 rounded-full border border-black/10 bg-white text-slate-900 shadow-sm px-3 py-2">
 <p className="font-black text-base truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 {/* No category chips here: the categories axis already renders the
     single filterable category nav below the hero (tabs / pills /
     tiles / text-links / select / list, or the EO navRow for pills).
     The old first-3-categories chips duplicated that nav on desktop
     (hidden md:flex) for every pill-header template, regardless of
     the axis — and showed only 3 of the categories. Filtering stays
     fully reachable through the axis nav. */}
 <span className="flex-1" />
 <button
 onClick={() => { playClick(); setEoShowSearch((v) => !v); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="بحث"
 >
 <Search className="w-5 h-5" />
 </button>
 {(eo.darkToggle ?? false) && (
 <button
 onClick={() => { playClick(); setEoDarkOverride((v) => (v === null ? !isDarkTemplate : !v)); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="تبديل المظهر"
 >
 {isDarkTemplate ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
 </button>
 )}
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cart.reduce((sum, item) => sum + item.quantity, 0)}
 </span>
 )}
 </button>
 </div>
 {eoShowSearch && (
 <div className="pt-2">
 <input
 type="text"
 placeholder="ابحث عن أي منتج..."
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className="w-full px-4 py-2 rounded-full text-xs font-bold border border-slate-300 bg-slate-100 text-slate-900 outline-none focus:border-slate-900"
 />
 </div>
 )}
 </div>
 )}

 {isHeaderStandard && eoHeaderKind === 'standard' && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
 {/* Brand */}
 <div className="flex items-center gap-2">
 <span className="font-heading font-black text-xl sm:text-2xl tracking-tight">
 {storeConfig.storeName}
 </span>
 </div>

 {/* Search Bar */}
 <div className="hidden md:flex items-center flex-1 max-w-md mx-6 relative">
 <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
 <input
 type="text"
 placeholder="ابحث عن أي منتج..."
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className={`w-full pr-10 pl-4 py-2 rounded-full text-xs font-bold border transition-colors outline-none ${
 isDarkTemplate
 ? 'bg-slate-900 border-slate-700 text-white focus:border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60'
 : 'bg-slate-100 border-slate-300 text-slate-900 focus:border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60'
 }`}
 />
 </div>

 {/* Cart Icon & Actions */}
 <div className="flex items-center gap-3">
 {(eo.darkToggle ?? false) && isEasyOrders && (
 <button
 onClick={() => { playClick(); setEoDarkOverride((v) => (v === null ? !isDarkTemplate : !v)); }}
 className="p-2 rounded-full hover:opacity-70 shrink-0"
 aria-label="تبديل المظهر"
 >
 {isDarkTemplate ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
 </button>
 )}
 {soundToggleBtn}
 <button
 onClick={() => {
 playClick();
 setIsCartOpen(true);
 }}
 className="relative p-2.5 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-[var(--on-acc,#FFFFFF)] font-black text-xs flex items-center gap-2 shadow-sm transition-transform active:scale-95"
 >
 <ShoppingBag className="w-5 h-5" />
 <span className="hidden sm:inline">السلة</span>
 {cart.length > 0 && (
 <span className="w-5 h-5 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cart.reduce((sum, item) => sum + item.quantity, 0)}
 </span>
 )}
 </button>
 </div>
 </div>
 )}

 {isHeaderStandard && axes.categories === 'pills' && isEasyOrders && (eo.navRow ?? false) && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-2 flex gap-2 overflow-x-auto">
 <button
 onClick={() => { playClick(); setActivePage('home'); }}
 className="shrink-0 px-3 py-1.5 rounded-full text-xs font-black border border-black/15 hover:border-black"
 >
 الرئيسية
 </button>
 {storeConfig.categories.filter((c) => c !== 'الكل').map((c) => (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-black ${selectedCategory === c ? 'text-[var(--on-acc,#FFFFFF)]' : 'border border-black/15 hover:border-black'}`}
 style={selectedCategory === c ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 >
 {c}
 </button>
 ))}
 </div>
 )}


 {/* Header axis 'minimal' (editorial) and 'transparent' on non-hero
     pages (lookbook plain header): centred store name + cart button.
     The pages nav for these lives in the underline row above <main>. */}
 {(isHeaderMinimal || isHeaderTransparent) && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
 <div className="flex-1 min-w-0 text-center">
 <p className="font-black text-lg sm:text-xl tracking-wide truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 </div>
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 </div>
 )}
 {/* Header axis 'logo-only' (market): centred store name, no nav links.
     The cart button shows unless the bottom nav already holds it. */}
 {isHeaderLogoOnly && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
 <div className="flex-1 min-w-0 text-center">
 <p className="font-black text-lg sm:text-xl tracking-wide truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 </div>
 {axes.cart !== 'bottom-nav' && (
 <>
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 </>
 )}
 </div>
 )}
 {/* Header axis 'hamburger' (gallery): menu button holds the page
     links (dropdown below); cart button unless the bottom nav holds it. */}
 {isHeaderHamburger && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
 <button
 onClick={() => { playClick(); setEoMenuOpen((v) => !v); }}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="القائمة"
 >
 <Menu className="w-5 h-5" />
 </button>
 <div className="flex-1 min-w-0 text-center">
 <p className="font-black text-lg sm:text-xl tracking-wide truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 </div>
 {axes.cart !== 'bottom-nav' && (
 <>
 {soundToggleBtn}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-slate-100 transition-colors shrink-0"
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 </>
 )}
 </div>
 )}
 {isHeaderHamburger && eoMenuOpen && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3">
 <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lg p-2 space-y-1">
 {STORE_PAGES.map(([page, label]) => (
 <button
 key={page}
 onClick={() => { playClick(); setActivePage(page); setEoMenuOpen(false); }}
 className={`w-full text-right px-3 py-2 rounded-xl text-xs font-black ${activePage === page ? 'bg-slate-950 text-white' : 'hover:bg-slate-100'}`}
 >
 {label}
 </button>
 ))}
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black hover:bg-slate-100"
 >
 <MessageCircle className="w-4 h-4" />
 <span>تواصل واتساب</span>
 </a>
 </div>
 </div>
 )}

 {/* Store pages nav — the bought store is a complete website:
     home / offers / products / about. */}
 {isHeaderStandard && (
 <nav className="border-t border-inherit/20">
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto scrollbar-none">
 {([
 ['home', 'الرئيسية'],
 ['offers', 'العروض'],
 ['products', 'المنتجات'],
 ['about', 'عن المتجر'],
 ] as const).map(([page, label]) => (
 <button
 key={page}
 onClick={() => {
 playClick();
 setActivePage(page);
 }}
 className={`px-4 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all ${
 activePage === page
 ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] shadow-xs'
 : 'hover:bg-slate-500/10 opacity-90 hover:opacity-100'
 }`}
 >
 {label}
 </button>
 ))}
 </div>
 </nav>
 )}

 </header>
 )}


 {axes.hero === 'banner' && activePage === 'home' && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
 <div className="reveal store-hero relative rounded-2xl overflow-hidden h-28">
 {storeConfig.products[0] && (
 <img src={storeConfig.products[0].imageUrl} alt={storeConfig.storeName} className="w-full h-full object-cover" />
 )}
 <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center text-white text-center px-4">
 <p className="font-black text-xl leading-tight">{storeConfig.storeName}</p>
 <p className="text-xs font-bold opacity-80 mt-0.5 line-clamp-1">{storeConfig.tagline}</p>
 </div>
 </div>
 </section>
 )}
 {/* Hero axis 'dark' (lookbook): full-screen dark hero on home. The
     transparent header overlays it when showOverlayHeader; the plain
     header + underline pages nav for other pages live in the header
     and section-3 blocks above/below. */}
 {axes.hero === 'dark' && activePage === 'home' && (
 <div className="relative">
 <section className="reveal store-hero relative h-[420px] sm:h-[520px] overflow-hidden">
 {storeConfig.products[0] && (
 <img src={storeConfig.products[0].imageUrl} alt={storeConfig.storeName} className="absolute inset-0 w-full h-full object-cover" />
 )}
 <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/30" />
 {showOverlayHeader && (
 <header className="absolute inset-x-0 top-0 z-10 text-white">
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center gap-3">
 <div className="flex-1 min-w-0 text-center">
 <p className="font-black text-lg sm:text-xl tracking-wide truncate" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 </div>
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full hover:bg-white/10 transition-colors shrink-0"
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-0.5 -left-0.5 min-w-5 h-5 px-1 rounded-full bg-white text-slate-900 text-[11px] font-bold flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 </div>
 </header>
 )}
 <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-white px-4 pt-10">
 <h1 className="font-black text-3xl sm:text-5xl leading-tight">{storeConfig.storeName}</h1>
 <p className="text-sm font-bold opacity-80 mt-2 max-w-md">{storeConfig.tagline}</p>
 <button
 onClick={() => { const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="mt-5 px-6 py-3 rounded-full bg-white text-slate-900 font-black text-sm shadow-lg transition-transform active:scale-95"
 >
 تسوق المجموعة الآن
 </button>
 </div>
 </section>
 </div>
 )}

 {/* ======================================================== */}
 {/* 2. STORE HERO BANNER (home page only) */}
 {/* ======================================================== */}
 {activePage === 'home' && isEasyOrders && ((axes.hero === 'slider' && eoHeroKind === 'collectionCard') || (axes.hero === 'full-bleed' && eoHeroKind === 'collectionCard') || axes.hero === 'split') && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-4">
 <p dir="ltr" className="text-center text-xs sm:text-sm font-bold opacity-85 leading-relaxed">
 {eo.heroLine ?? 'Thoughtfully chosen essentials for your everyday wardrobe.'}
 </p>
 <div className={`reveal store-hero rounded-3xl bg-[#F5F0EB] text-slate-900 px-5 py-8 sm:py-10 text-center space-y-3 ${axes.hero === 'full-bleed' ? 'min-h-[420px] flex flex-col items-center justify-center' : ''}`} >
 <p className="font-black text-2xl sm:text-4xl leading-tight" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 {eo.headerTagline ? (
 <p className="text-[10px] font-bold tracking-[0.3em] opacity-60">{eo.headerTagline}</p>
 ) : null}
 <button
 onClick={() => {
 const el = document.getElementById('products-section');
 if (el) el.scrollIntoView({ behavior: 'smooth' });
 }}
 className="mt-1 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-950 text-white font-black text-xs shadow-md transition-transform active:scale-95"
 >
 <span>{eo.heroCollectionLabel ?? 'كوليكشن شتوي'}</span>
 <ArrowRight className="w-4 h-4 -scale-x-100" />
 </button>
 </div>
 </section>
 )}

 {activePage === 'home' && isEasyOrders && ((axes.hero === 'slider' && eoHeroKind === 'slider') || (axes.hero === 'full-bleed' && eoHeroKind === 'slider')) && eoHeroSlide && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-4">
 <div className="reveal store-hero relative rounded-3xl overflow-hidden bg-[#EFE6DA]">
 <img src={eoHeroSlide.imageUrl} alt={eoHeroSlide.name} className={`w-full ${axes.hero === 'full-bleed' ? 'aspect-[4/3] sm:aspect-[21/9]' : 'aspect-[4/3] sm:aspect-[16/7]'} object-cover`} />
 <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
 <button
 disabled={eoHeroIdx <= 0}
 onClick={() => setEoHeroIdx((i) => Math.max(0, i - 1))}
 className="absolute top-1/2 -translate-y-1/2 right-3 w-9 h-9 rounded-full bg-white/90 shadow flex items-center justify-center disabled:opacity-40"
 aria-label="الصورة السابقة"
 >
 <ChevronRight className="w-5 h-5" />
 </button>
 <button
 disabled={eoHeroIdx >= eoHeroSlides.length - 1}
 onClick={() => setEoHeroIdx((i) => Math.min(eoHeroSlides.length - 1, i + 1))}
 className="absolute top-1/2 -translate-y-1/2 left-3 w-9 h-9 rounded-full bg-white/90 shadow flex items-center justify-center disabled:opacity-40"
 aria-label="الصورة التالية"
 >
 <ChevronLeft className="w-5 h-5" />
 </button>
 <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
 {eoHeroSlides.map((sl, i) => (
 <button key={sl.id} onClick={() => setEoHeroIdx(i)} aria-label={`صورة ${i + 1}`} className={`w-2 h-2 rounded-full ${i === Math.min(eoHeroIdx, eoHeroSlides.length - 1) ? 'bg-white' : 'bg-white/50'}`} />
 ))}
 </div>
 <div className="absolute bottom-0 right-0 left-0 p-5 text-white space-y-2">
 <h1 className="text-2xl sm:text-3xl font-black leading-tight">{storeConfig.tagline}</h1>
 <p className="text-xs font-bold opacity-80">{eoHeroSlide.name} — {eoHeroSlide.price} {storeConfig.currency}</p>
 <button
 onClick={() => openProduct(eoHeroSlide)}
 className="inline-flex px-6 py-3 rounded-full text-[var(--on-acc,#FFFFFF)] font-black text-sm shadow-lg transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 {eoBuyLabel}
 </button>
 </div>
 </div>
 </section>
 )}

 {activePage === 'home' && !isEasyOrders && (axes.hero === 'slider' || axes.hero === 'split' || axes.hero === 'full-bleed') && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <div
 className={`reveal store-hero relative rounded-3xl p-5 sm:p-12 overflow-hidden shadow-xl flex flex-col md:flex-row items-center justify-between gap-6 text-white ${axes.hero === 'full-bleed' ? 'min-h-[420px]' : ''} ${
 isDarkTemplate
 ? 'bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-800'
 : 'bg-gradient-to-r from-slate-950 via-slate-900 to-zinc-900'
 }`}
 >
 <div className="max-w-xl space-y-4 text-right min-w-0">
 <span className="text-xs font-mono font-bold bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:text-[var(--on-acc,#FFFFFF)] px-3 py-1 rounded-full uppercase inline-block">
 LIMITED COLLECTION 2026
 </span>
 <h1 className="text-2xl sm:text-5xl font-black font-heading leading-snug break-words">
 {storeConfig.tagline}
 </h1>
 <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-bold break-words">
 استكشف أحدث التشكيلات الأصلية بضمان جودة 100% مع شحن سريع ومعاينة قبل الاستلام.
 </p>
 <div className="pt-2">
 <button
 onClick={() => {
 const el = document.getElementById('products-section');
 if (el) el.scrollIntoView({ behavior: 'smooth' });
 }}
 className="px-6 py-3 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-[var(--on-acc,#FFFFFF)] font-black text-sm shadow-lg transition-transform active:scale-95 inline-flex items-center gap-2"
 >
 <span>تسوق المجموعة الآن</span>
 <ArrowRight className="w-4 h-4 -scale-x-100" />
 </button>
 </div>
 </div>

 {storeConfig.products[0] && (
 <div className="w-48 h-48 sm:w-64 sm:h-64 rounded-3xl overflow-hidden shrink-0 border-2 border-white/20 shadow-2xl">
 <img
 src={storeConfig.products[0].imageUrl}
 alt={storeConfig.storeName}
 className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
 />
 </div>
 )}
 </div>
 </section>
 )}

 {/* Underline pages nav for header variants without their own nav
     row (minimal / transparent / logo-only without a bottom nav).
     The standard header carries its pill nav; hamburger uses its
     dropdown; logo-only + bottom-nav uses the bottom tabs. */}
 {(isHeaderMinimal || isHeaderTransparent || (isHeaderLogoOnly && axes.cart !== 'bottom-nav')) && (
 <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 flex items-center justify-center gap-6">
 {STORE_PAGES.map(([page, label]) => (
 <button
 key={page}
 onClick={() => { playClick(); setActivePage(page); }}
 className={`text-sm font-black underline underline-offset-4 ${activePage === page ? 'text-[var(--acc,#D9722B)]' : 'opacity-90 hover:opacity-100'}`}
 >
 {label}
 </button>
 ))}
 </div>
 )}

 {axes.categories === 'tabs' && (activePage === 'home' || activePage === 'products') && (
 <div
 className="store-categories sticky top-0 z-20 border-b"
 style={liveCardBg ? { backgroundColor: liveCardBg } : { backgroundColor: isDarkTemplate ? '#090D16' : '#FFFFFF' }}
 >
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-5 overflow-x-auto scrollbar-none">
 {storeConfig.categories.map((cat) => (
 <button
 key={cat}
 onClick={() => { playClick(); setSelectedCategory(cat); }}
 className={`shrink-0 text-sm font-black pb-0.5 border-b-2 whitespace-nowrap ${selectedCategory === cat ? 'border-[var(--acc,#D9722B)] text-[var(--acc,#D9722B)]' : 'border-transparent opacity-85 hover:opacity-100'}`}
 >
 {cat}
 </button>
 ))}
 </div>
 </div>
 )}

 {axes.categories === 'tiles' && activePage === 'home' && !(isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles')) && (
 <section className="store-categories max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <div className="grid grid-cols-2 gap-3 sm:gap-4">
 {storeConfig.categories.filter((c) => c !== 'الكل').map((c) => {
 const img = storeConfig.products.find((p) => p.category === c)?.imageUrl;
 return (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="relative rounded-2xl overflow-hidden aspect-[4/3] group text-right"
 >
 {img ? <img src={img} alt={c} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" /> : null}
 <span className="absolute inset-0 bg-black/40 flex items-end p-3">
 <span className="text-white font-black text-base">{c}</span>
 </span>
 </button>
 );
 })}
 </div>
 </section>
 )}

 {/* Pills categories nav — one line for every header variant
     (the old standard/non-standard pair was complementary), placed
     after the hero like the Studio preview. Suppressed when the EO
     navRow pills already render it (standard header + navRow template). */}
 {(activePage === 'home' || activePage === 'products') && axes.categories === 'pills' && !(isHeaderStandard && isEasyOrders && (eo.navRow ?? false)) && renderCategoryPills()}

 {/* Easy-orders home sections: category tiles + countdown */}
 {activePage === 'home' && axes.categories === 'tiles' && isEasyOrders && (eo.categoryTiles === 'tiles' || eo.categoryTiles === 'circles') && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <div className={eo.categoryTiles === 'circles' ? 'flex gap-4 overflow-x-auto pb-1' : 'grid grid-cols-3 gap-3'}>
 {storeConfig.categories.filter((c) => c !== 'الكل').map((c) => {
 const img = storeConfig.products.find((p) => p.category === c)?.imageUrl;
 return eo.categoryTiles === 'circles' ? (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="shrink-0 flex flex-col items-center gap-1.5"
 >
 <span className="w-20 h-20 rounded-full overflow-hidden border-2 border-black/10 bg-slate-100 block">
 {img ? <img src={img} alt={c} className="w-full h-full object-cover" /> : null}
 </span>
 <span className="text-xs font-black">{c}</span>
 </button>
 ) : (
 <button
 key={c}
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="relative rounded-2xl overflow-hidden aspect-[4/3] group"
 >
 {img ? <img src={img} alt={c} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" /> : null}
 <span className="absolute inset-0 bg-black/40 flex items-end p-3">
 <span className="text-white font-black text-sm">{c}</span>
 </span>
 </button>
 );
 })}
 </div>
 </section>
 )}

 {activePage === 'home' && isEasyOrders && (eo.countdown ?? false) && storeConfig.offerEndsAt && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <div className="rounded-3xl p-5 text-center space-y-3 text-white" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <h3 className="font-black text-lg">{eo.countdownTitle ?? 'عرض لفترة محدودة'}</h3>
 {eoCountdownMs > 0 ? (
 <div className="flex items-center justify-center gap-2" dir="ltr">
 {[
 [eoCountdownParts.days, 'يوم'],
 [eoCountdownParts.hours, 'ساعة'],
 [eoCountdownParts.mins, 'دقيقة'],
 [eoCountdownParts.secs, 'ثانية'],
 ].map(([v, label]) => (
 <span key={label as string} className="min-w-14 rounded-2xl bg-white/15 px-2 py-2">
 <span className="block font-mono font-black text-xl">{String(v).padStart(2, '0')}</span>
 <span className="block text-[10px] font-bold opacity-80">{label as string}</span>
 </span>
 ))}
 </div>
 ) : (
 <p className="font-black text-sm">انتهى العرض</p>
 )}
 <button
 onClick={() => { const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="px-5 py-2 rounded-full bg-white font-black text-xs"
 style={{ color: 'var(--acc, #D9722B)' }}
 >
 تسوق الآن
 </button>
 </div>
 </section>
 )}

 {/* ======================================================== */}
 {/* 3. PRODUCTS GRID */}
 {/* ======================================================== */}
 <main id="products-section" className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
 {activePage === 'about' ? (
 <div
 className={`rounded-3xl border p-6 sm:p-8 space-y-4 ${
 isDarkTemplate ? 'bg-[#131A29] border-slate-800' : 'bg-white border-slate-200'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 <h2 className="text-xl sm:text-2xl font-black font-heading">عن {storeConfig.storeName}</h2>
 <p className="text-sm font-bold leading-relaxed opacity-80 break-words">{storeConfig.tagline}</p>
 <p className="text-xs font-bold leading-relaxed opacity-70">
 متجر {storeConfig.storeName} — تسوّق أونلاين بسهولة: ادفع عند الاستلام أو عبر إنستاباي، والشحن سريع لجميع المحافظات خلال 24-48 ساعة.
 </p>
 <div className="pt-2 space-y-3 text-sm font-bold">
 <p>صاحب المتجر: {store.ownerName}</p>
 <p>
 للتواصل والطلبات:{' '}
 <a href={`tel:${contactPhone}`} className="text-[var(--acc,#D9722B)] underline underline-offset-2" dir="ltr">
 {contactPhone}
 </a>
 </p>
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[var(--acc,#D9722B)] text-white font-black text-xs"
 >
 <MessageCircle className="w-4 h-4" />
 <span>تواصل واتساب</span>
 </a>
 </div>
 </div>
 ) : (
 <>

 {axes.categories === 'text-links' && (activePage === 'home' || activePage === 'products') && (
 <div className="store-categories flex flex-wrap items-center gap-x-5 gap-y-2">
 {storeConfig.categories.map((cat) => (
 <button
 key={cat}
 onClick={() => { playClick(); setSelectedCategory(cat); }}
 className={`text-sm font-black underline underline-offset-4 ${selectedCategory === cat ? 'text-[var(--acc,#D9722B)]' : 'opacity-70 hover:opacity-100'}`}
 >
 {cat}
 </button>
 ))}
 </div>
 )}
 {axes.categories === 'list' && (activePage === 'home' || activePage === 'products') && (
 <select
 value={selectedCategory}
 onChange={(e) => setSelectedCategory(e.target.value)}
 className="store-categories lg:hidden w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-black outline-none"
 aria-label="اختر التصنيف"
 >
 {storeConfig.categories.map((cat) => (
 <option key={cat} value={cat}>{cat}</option>
 ))}
 </select>
 )}
 {axes.categories === 'select' && (activePage === 'home' || activePage === 'products') && (
 <select
 value={selectedCategory}
 onChange={(e) => setSelectedCategory(e.target.value)}
 className="store-categories w-full sm:w-56 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-black outline-none"
 aria-label="اختر التصنيف"
 >
 {storeConfig.categories.map((cat) => (
 <option key={cat} value={cat}>{cat}</option>
 ))}
 </select>
 )}
 <div className="flex items-center justify-between">
 <div>
 <h2 className="text-xl sm:text-2xl font-black font-heading">
 {activePage === 'offers' ? 'العروض والخصومات' : activePage === 'products' ? 'كل المنتجات' : 'أحدث المنتجات المعروضة'} ({pageProducts.length})
 </h2>
 <p className="text-xs opacity-60 font-bold mt-0.5">
 {activePage === 'offers'
 ? 'خصومات حقيقية — السعر القديم مشطوب والخصم محسوب من السعر الأصلي'
 : 'اضغط على أي منتج لمعاينة المقاسات والألوان والطلب الفوري'}
 </p>
 </div>

 <span className="text-xs font-mono font-bold text-[var(--acc,#D9722B)] dark:text-[#E88B4D]">
 {selectedCategory}
 </span>
 {isEasyOrders && (eo.sortable ?? false) && (
 <select
 value={eoSort}
 onChange={(e) => setEoSort(e.target.value as 'featured' | 'low' | 'high')}
 className="shrink-0 px-2 py-1.5 rounded-full border border-black/20 bg-white text-slate-900 text-xs font-black outline-none"
 aria-label="ترتيب المنتجات"
 >
 <option value="featured">الأكثر رواجاً</option>
 <option value="low">السعر: من الأقل</option>
 <option value="high">السعر: من الأعلى</option>
 </select>
 )}
 </div>

 {pageProducts.length === 0 ? (
 <p className="text-center py-16 text-sm font-bold opacity-60">
 {activePage === 'offers'
 ? 'لا توجد عروض حالياً — تابعنا قريباً لأحدث الخصومات.'
 : 'لا توجد منتجات مطابقة لبحثك.'}
 </p>
 ) : (
 isProductsRows ? (
 isTinyCatalog ? (
 <div className={tinyCatalogGridClass}>
 {eoVisibleProducts.map((p) => renderMarketCard(p, true))}
 </div>
 ) : (
 <div className="reveal store-products space-y-8">
 {activePage === 'offers' ? (
 <div>
 <h3 className="font-black text-base mb-3">العروض والخصومات</h3>
 {renderMarketRow(eoVisibleProducts)}
 </div>
 ) : selectedCategory !== 'الكل' ? (
 <div>
 <h3 className="font-black text-base mb-3">{selectedCategory}</h3>
 {renderMarketRow(eoVisibleProducts)}
 </div>
 ) : (
 storeConfig.categories.filter((c) => c !== 'الكل').map((c) => {
 const rowProds = eoVisibleProducts.filter((p) => p.category === c);
 if (rowProds.length === 0) return null;
 return (
 <div key={c}>
 <h3 className="font-black text-base mb-3">{c}</h3>
 {renderMarketRow(rowProds)}
 </div>
 );
 })
 )}
 </div>
 )
 ) : isProductsMenuList ? (
 <div className="reveal store-products space-y-3">
 {eoVisibleProducts.map(renderMenuRow)}
 </div>
 // Products axis 'large-cards' in a lookbook store: full-width look
 // cards (family flavor — the only family-keyed product branch).
 ) : isProductsLargeCards && isLookbookFamily ? (
 <div className="space-y-6">
 {eoVisibleProducts.map(renderLookCard)}
 </div>
 ) : (
 <div className="flex items-start gap-6">
 {axes.categories === 'list' && (
 <aside className="hidden lg:block w-48 shrink-0">
 <p className="font-black text-sm mb-3">التصنيفات</p>
 <div className="space-y-2">
 {storeConfig.categories.map((cat) => (
 <button
 key={cat}
 onClick={() => { playClick(); setSelectedCategory(cat); }}
 className={`block text-sm font-black ${selectedCategory === cat ? 'text-[var(--acc,#D9722B)]' : 'opacity-60 hover:opacity-100'}`}
 >
 {cat}
 </button>
 ))}
 </div>
 </aside>
 )}
 <div className={`reveal store-products ${productGridClass}`}>
 {eoVisibleProducts.map((prod, prodIdx) => {
 const isWish = wishlist.includes(prod.id);
 if (isEasyOrders) {
 const discount = prod.originalPrice && prod.originalPrice > prod.price
 ? Math.round((1 - prod.price / prod.originalPrice) * 100)
 : 0;
 const quickAdd = eo.cardQuickAdd ?? 'bar';
 return (
 <div
 key={prod.id}
 onClick={() => openProduct(prod)}
 className="effect-tilt bg-white text-slate-900 rounded-3xl overflow-hidden cursor-pointer hover:-translate-y-1 hover:shadow-xl transition-all duration-300 border border-slate-200"
 style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 <div className={`relative ${isProductsGallery ? (prodIdx % 2 === 0 ? 'aspect-square' : 'aspect-[4/5]') : isProductsLargeCards ? 'aspect-[16/10]' : 'aspect-[4/5]'} bg-slate-100 overflow-hidden`}>
 <img
 src={prod.imageUrl}
 alt={prod.name}
 className="w-full h-full object-cover"
 />
 {discount > 0 && (
 <span className={`absolute top-2 right-2 px-2 py-1 rounded-full bg-red-500 text-white text-[11px] font-black${storeConfig.offerEndsAt ? ' discount-pulse' : ''}`}>
 خصم {discount}%
 </span>
 )}
 {(eo.wishlist ?? false) && (
 <button
 onClick={(e) => { e.stopPropagation(); playClick(); toggleWishlist(prod.id); }}
 className="absolute top-2 left-2 p-2 rounded-full bg-white/90 text-slate-900 shadow"
 aria-label="أضف للمفضلة"
 >
 <Heart className={`w-4 h-4 ${wishlist.includes(prod.id) ? 'fill-red-500 text-red-500' : ''}`} />
 </button>
 )}
 {(eo.compare ?? false) && (
 <button
 onClick={(e) => {
 e.stopPropagation(); playClick();
 setCompareIds((prev) => prev.includes(prod.id) ? prev.filter((id) => id !== prod.id) : prev.length >= 3 ? prev : [...prev, prod.id]);
 }}
 className={`absolute ${eo.wishlist ? 'top-11 left-2' : 'top-2 left-2'} p-2 rounded-full shadow ${compareIds.includes(prod.id) ? 'bg-slate-950 text-white' : 'bg-white/90 text-slate-900'}`}
 aria-label="قارن المنتج"
 >
 <Scale className="w-4 h-4" />
 </button>
 )}
 {quickAdd === 'bag' && (
 <button
 onClick={(e) => {
 e.stopPropagation();
 handleAddToCart(prod, prod.sizes?.[0] || selectedSize, prod.colors?.[0]?.name || selectedColor);
 }}
 className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-white shadow-lg flex items-center justify-center transition-transform active:scale-90"
 aria-label="أضف للسلة"
 >
 <ShoppingBag className="w-5 h-5" />
 </button>
 )}
 </div>
 <div className="p-3 space-y-1">
 <p className="text-[11px] font-bold opacity-50">{prod.category}</p>
 <h3 className="font-black text-sm leading-snug line-clamp-2" dir="auto">
 {prod.name}
 </h3>
 {(eo.cardColorDots ?? false) && prod.colors && prod.colors.length > 0 && (
 <div className="flex items-center gap-1.5 pt-0.5">
 {prod.colors.map((c) => (
 <span
 key={c.name}
 title={c.name}
 className="w-4 h-4 rounded-full border border-black/15"
 style={{ backgroundColor: c.hex }}
 />
 ))}
 </div>
 )}
 <p className="font-black text-base pt-0.5">
 {discount > 0 ? (
 <span className="text-[#C0392B]">{prod.price} {storeConfig.currency}</span>
 ) : (
 <span>{prod.price} {storeConfig.currency}</span>
 )}
 {prod.originalPrice && prod.originalPrice > prod.price && (
 <span className="text-xs opacity-50 line-through mr-1.5 font-bold">
 {prod.originalPrice}
 </span>
 )}
 </p>
 {quickAdd === 'bar' && (
 <button
 onClick={(e) => {
 e.stopPropagation();
 handleAddToCart(prod, prod.sizes?.[0] || selectedSize, prod.colors?.[0]?.name || selectedColor);
 }}
 className="w-full py-2.5 rounded-full text-white font-black text-xs transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 أضف إلى السلة
 </button>
 )}
 </div>
 </div>
 );
 }

 return (
 <div
 key={prod.id}
 onClick={() => openProduct(prod)}
 className={`rounded-3xl border overflow-hidden flex flex-col justify-between transition-all duration-300 group cursor-pointer hover:-translate-y-1 hover:shadow-xl ${
 isDarkTemplate
 ? 'bg-[#131A29] border-slate-800'
 : 'bg-white border-slate-200'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 {/* Image Container */}
 <div className={`relative ${isProductsGallery ? (prodIdx % 2 === 0 ? 'aspect-square' : 'aspect-[4/5]') : isProductsLargeCards ? 'aspect-[4/3]' : 'aspect-square sm:h-64 md:h-72'} bg-slate-100 dark:bg-slate-900 overflow-hidden flex items-center justify-center`}>
 {prod.badge && (
 <span className="absolute top-3 right-3 text-[10px] font-black bg-[var(--acc,#D9722B)] text-white dark:bg-[var(--acc,#D9722B)] dark:text-white px-2.5 py-0.5 rounded-full z-10 shadow-xs">
 {prod.badge}
 </span>
 )}

 <button
 onClick={(e) => {
 e.stopPropagation();
 playClick();
 setWishlist((prev) =>
 prev.includes(prod.id) ? prev.filter((id) => id !== prod.id) : [...prev, prod.id]
 );
 }}
 className="absolute top-3 left-3 p-2 rounded-full bg-white/90 dark:bg-slate-800/90 shadow-xs z-10"
 >
 <Heart
 className={`w-4 h-4 ${
 isWish ? 'fill-red-500 text-red-500' : 'text-slate-400'
 }`}
 />
 </button>

 <img
 src={prod.imageUrl}
 alt={prod.name}
 className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
 />
 </div>

 {/* Details */}
 <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
 <div>
 <div className="flex items-center gap-1 text-[11px] text-[var(--acc,#D9722B)] dark:text-[#E88B4D] font-bold mb-1">
 <Star className="w-3.5 h-3.5 fill-[var(--acc,#D9722B)]" />
 <span>{prod.rating || 4.8}</span>
 <span className="opacity-60 font-normal">({prod.reviewsCount || 84})</span>
 </div>

 <h3 className="font-heading font-black text-sm sm:text-base line-clamp-1 leading-tight">
 {prod.name}
 </h3>
 <p className="text-[11px] opacity-60 line-clamp-1 mt-0.5">
 {prod.category}
 </p>
 </div>

 {/* Price & Add to Cart button */}
 <div className="pt-2 border-t border-inherit/20 flex items-baseline justify-between">
 <div>
 <span className="text-base sm:text-lg font-black font-mono text-[var(--acc,#D9722B)] dark:text-[#E88B4D]">
 {prod.price} {storeConfig.currency}
 </span>
 {prod.originalPrice && (
 <span className="text-xs opacity-50 line-through mr-1 font-mono">
 {prod.originalPrice}
 </span>
 )}
 </div>

 <button
 onClick={(e) => {
 e.stopPropagation();
 handleAddToCart(prod);
 }}
 className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-black text-xs hover:bg-[#C25E1D] dark:hover:bg-[#C25E1D] hover:text-slate-950 transition-colors shadow-xs"
 >
 <span className="hidden sm:inline">أضف للسلة</span>
 <Plus className="w-4 h-4 sm:hidden" />
 </button>
 </div>
 </div>
 </div>
 );
 })}
 </div>
 </div>
 ))}
 </>
 )}
 </main>
 {/* Easy-orders after-grid sections (home only): shop the look, benefits, before/after, reviews, FAQ */}
 {activePage === 'home' && isEasyOrders && (eo.shopTheLook ?? false) && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <h3 className="font-black text-lg mb-3">تسوق الإطلالة</h3>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 {storeConfig.products.slice(0, 4).map((p) => (
 <button key={p.id} onClick={() => openProduct(p)} className="rounded-2xl overflow-hidden bg-white text-slate-900 border border-slate-200 text-right">
 <img src={p.imageUrl} alt={p.name} className="w-full aspect-square object-cover" />
 <span className="block px-3 py-2 text-xs font-black truncate">{p.name}</span>
 <span className="block px-3 pb-3 text-sm font-black" style={{ color: 'var(--acc, #D9722B)' }}>{p.price} {storeConfig.currency}</span>
 </button>
 ))}
 </div>
 </section>
 )}
 {activePage === 'home' && isEasyOrders && eo.benefits && eo.benefits.length > 0 && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 {eo.benefits.map((label, i) => {
 const Icon = EO_BENEFIT_ICONS[i % EO_BENEFIT_ICONS.length];
 return (
 <div key={label} className="rounded-2xl border border-black/10 px-3 py-4 flex flex-col items-center gap-2 text-center">
 <Icon className="w-6 h-6" style={{ color: 'var(--acc, #D9722B)' }} />
 <span className="text-xs font-black">{label}</span>
 </div>
 );
 })}
 </div>
 </section>
 )}
 {activePage === 'home' && isEasyOrders && (eo.beforeAfter ?? false) && storeConfig.products[0] && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <h3 className="font-black text-lg mb-3">جرّب بنفسك</h3>
 <div className="relative rounded-3xl overflow-hidden aspect-[4/3] sm:aspect-[16/7] select-none">
 <img src={storeConfig.products[0].imageUrl} alt={storeConfig.products[0].name} className="absolute inset-0 w-full h-full object-cover" />
 <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${eoBeforeAfter}%` }}>
 <img src={storeConfig.products[0].imageUrl} alt="" className="absolute inset-y-0 left-0 h-full object-cover grayscale" style={{ width: '100vw', maxWidth: 'none' }} />
 </div>
 <div className="absolute inset-y-0 bg-white w-1 shadow" style={{ left: `${eoBeforeAfter}%` }} />
 <span className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/70 text-white text-[11px] font-black">قبل</span>
 <span className="absolute top-3 left-3 px-2 py-1 rounded-full bg-white/90 text-slate-900 text-[11px] font-black">بعد</span>
 <input
 type="range" min={0} max={100} value={eoBeforeAfter}
 onChange={(e) => setEoBeforeAfter(Number(e.target.value))}
 className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
 aria-label="مقارنة قبل وبعد"
 />
 </div>
 </section>
 )}
 {activePage === 'home' && isEasyOrders && (eo.reviewsSection ?? false) && eoRated.length > 0 && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <h3 className="font-black text-lg mb-3">آراء عملائنا</h3>
 <div className="rounded-3xl border border-black/10 p-4 flex items-center gap-4">
 <span className="font-black text-3xl" style={{ color: 'var(--acc, #D9722B)' }}>{eoAvgRating.toFixed(1)}</span>
 <div className="space-y-1">
 <span className="flex gap-0.5" aria-label={`تقييم ${eoAvgRating.toFixed(1)} من 5`}>
 {[1, 2, 3, 4, 5].map((i) => (
 <Star key={i} className={`w-4 h-4 ${i <= Math.round(eoAvgRating) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
 ))}
 </span>
 <p className="text-xs font-bold opacity-70">بناءً على {eoTotalReviews} تقييم حقيقي من عملاء المتجر</p>
 </div>
 </div>
 <div className="mt-3 space-y-2">
 {[...eoRated].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3).map((p) => (
 <button key={p.id} onClick={() => openProduct(p)} className="w-full rounded-2xl border border-black/10 px-4 py-3 flex items-center gap-3 text-right">
 <img src={p.imageUrl} alt={p.name} className="w-12 h-12 rounded-xl object-cover shrink-0" />
 <span className="flex-1 min-w-0">
 <span className="block text-sm font-black truncate">{p.name}</span>
 <span className="block text-[11px] font-bold opacity-60">{p.reviewsCount} تقييم • مشتري موثق</span>
 </span>
 <span className="flex gap-0.5 shrink-0">
 {[1, 2, 3, 4, 5].map((i) => (
 <Star key={i} className={`w-3.5 h-3.5 ${i <= Math.round(p.rating || 0) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
 ))}
 </span>
 </button>
 ))}
 </div>
 </section>
 )}
 {activePage === 'home' && isEasyOrders && eo.faq && eo.faq.length > 0 && (
 <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
 <h3 className="font-black text-lg mb-3">الأسئلة الشائعة</h3>
 <div className="space-y-2">
 {eo.faq.map((item) => (
 <div key={item.q} className="rounded-2xl border border-black/10 overflow-hidden">
 <button
 onClick={() => setEoFaqOpen(eoFaqOpen === item.q ? null : item.q)}
 className="w-full px-4 py-3 flex items-center justify-between gap-2 text-sm font-black"
 >
 <span className="text-right">{item.q}</span>
 <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${eoFaqOpen === item.q ? 'rotate-180' : ''}`} />
 </button>
 {eoFaqOpen === item.q && (
 <p className="px-4 pb-3 text-sm leading-relaxed opacity-80">{item.a}</p>
 )}
 </div>
 ))}
 </div>
 </section>
 )}


 {/* ======================================================== */}
 {/* 4. PRODUCT DETAIL MODAL (Matching User "After" Screenshot) */}
 {/* ======================================================== */}
 {activeProduct && isEasyOrders && (
 <div className="fixed inset-0 z-50 bg-white text-slate-900 overflow-y-auto animate-fadeIn">
 <div className="max-w-2xl mx-auto px-4 py-4 space-y-4 pb-10">
 {/* Top bar: close + cart */}
 <div className="flex items-center justify-between">
 <button onClick={() => setActiveProduct(null)} className="p-2 rounded-full hover:bg-slate-100 transition-colors" aria-label="إغلاق">
 <X className="w-5 h-5" />
 </button>
 {isEasyOrders && (
 <span className="flex items-center gap-1">
 <button
 onClick={() => { if (eoPrevProd) openProduct(eoPrevProd); }}
 disabled={!eoPrevProd}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors disabled:opacity-30"
 aria-label="المنتج السابق"
 >
 <ChevronRight className="w-5 h-5" />
 </button>
 <button
 onClick={() => { if (eoNextProd) openProduct(eoNextProd); }}
 disabled={!eoNextProd}
 className="p-2 rounded-full hover:bg-slate-100 transition-colors disabled:opacity-30"
 aria-label="المنتج التالي"
 >
 <ChevronLeft className="w-5 h-5" />
 </button>
 </span>
 )}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative p-2 rounded-full bg-slate-100 hover:bg-slate-200 transition-colors"
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 {cart.length > 0 && (
 <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cart.reduce((sum, item) => sum + item.quantity, 0)}
 </span>
 )}
 </button>
 </div>

 {/* Breadcrumb */}
 <nav className="flex items-center gap-1.5 text-[11px] font-bold opacity-60 flex-wrap">
 <button onClick={() => { setActiveProduct(null); setActivePage('home'); }} className="hover:opacity-100">الرئيسية</button>
 <span>‹</span>
 <button onClick={() => { setActiveProduct(null); setActivePage('products'); }} className="hover:opacity-100">{activeProduct.category}</button>
 <span>‹</span>
 <span className="opacity-90">{activeProduct.name}</span>
 </nav>

 {/* Gallery */}
 <div className="relative rounded-3xl overflow-hidden bg-slate-100">
 <img
 src={eoGallery[eoGalleryIdx] || activeProduct.imageUrl}
 alt={activeProduct.name}
 className="w-full aspect-[4/5] sm:aspect-square object-cover"
 style={(eo.galleryThumbs ?? false) ? { objectPosition: EO_GALLERY_POSITIONS[eoGalleryIdx] ?? 'center' } : undefined}
 />
 {eoDiscount > 0 && (
 <span className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-white text-xs font-black${storeConfig.offerEndsAt ? ' discount-pulse' : ''}`} style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 خصم {eoDiscount}%
 </span>
 )}
 <button
 onClick={() => window.open(activeProduct.imageUrl, '_blank')}
 className="absolute top-3 left-3 w-10 h-10 rounded-full bg-white/90 shadow flex items-center justify-center"
 aria-label="تكبير الصورة"
 >
 <Search className="w-5 h-5" />
 </button>
 {(eo.galleryThumbs ?? false) && (
 <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-3">
 <button
 disabled={eoGalleryIdx <= 0}
 onClick={() => setEoGalleryIdx((i) => Math.max(0, i - 1))}
 className="w-8 h-8 rounded-full bg-white/90 shadow flex items-center justify-center disabled:opacity-40"
 aria-label="الصورة السابقة"
 >
 <ChevronRight className="w-4 h-4" />
 </button>
 <span className="text-xs font-black bg-white/90 rounded-full px-2.5 py-1 shadow">
 {eoGalleryIdx + 1} / {EO_GALLERY_POSITIONS.length}
 </span>
 <button
 disabled={eoGalleryIdx >= EO_GALLERY_POSITIONS.length - 1}
 onClick={() => setEoGalleryIdx((i) => Math.min(EO_GALLERY_POSITIONS.length - 1, i + 1))}
 className="w-8 h-8 rounded-full bg-white/90 shadow flex items-center justify-center disabled:opacity-40"
 aria-label="الصورة التالية"
 >
 <ChevronLeft className="w-4 h-4" />
 </button>
 </div>
 )}
 </div>
 {(eo.galleryThumbs ?? false) && (
 <div className="flex items-center gap-2">
 {EO_GALLERY_POSITIONS.map((pos, i) => (
 <button
 key={pos}
 onClick={() => setEoGalleryIdx(i)}
 className={`w-16 h-16 rounded-xl overflow-hidden border-2 transition-all ${eoGalleryIdx === i ? 'border-slate-950 scale-105' : 'border-transparent opacity-70 hover:opacity-100'}`}
 aria-label={`عرض ${i + 1}`}
 >
 <img src={activeProduct.imageUrl} alt="" className="w-full h-full object-cover" style={{ objectPosition: pos }} />
 </button>
 ))}
 </div>
 )}

 {/* Title + price */}
 <div className="space-y-1">
 <h2 className="text-2xl font-black font-heading leading-tight" dir="auto">{activeProduct.name}</h2>
 <p className="text-xl font-black">
 {eoDiscount > 0 ? (
 <span className="text-[#C0392B]">{activeProduct.price} {storeConfig.currency}</span>
 ) : (
 <span>{activeProduct.price} {storeConfig.currency}</span>
 )}
 {activeProduct.originalPrice && activeProduct.originalPrice > activeProduct.price && (
 <span className="text-sm opacity-50 line-through mr-2 font-bold">{activeProduct.originalPrice} {storeConfig.currency}</span>
 )}
 </p>
 {(eo.socialProofLine ?? false) && eoBoughtCount(activeProduct.id) > 0 && (
 <p className="text-xs font-black" style={{ color: 'var(--acc, #D9722B)' }}>🔥 اشترى {eoBoughtCount(activeProduct.id)} عميل هذا المنتج</p>
 )}
 </div>

 {activeProduct.features && activeProduct.features.length > 0 && (
 <ul className="space-y-1.5">
 {activeProduct.features.map((f) => (
 <li key={f} className="flex items-start gap-2 text-sm">
 <Check className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--acc, #D9722B)' }} />
 <span>{f}</span>
 </li>
 ))}
 </ul>
 )}
 {(eo.wishlist ?? false) || (eo.compare ?? false) || (eo.share ?? false) ? (
 <div className="flex items-center gap-2 flex-wrap">
 {(eo.wishlist ?? false) && (
 <button
 onClick={() => { playClick(); toggleWishlist(activeProduct.id); }}
 className={`flex items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-black ${wishlist.includes(activeProduct.id) ? 'border-red-500 text-red-500' : 'border-black/15'}`}
 >
 <Heart className={`w-4 h-4 ${wishlist.includes(activeProduct.id) ? 'fill-red-500 text-red-500' : ''}`} />
 {wishlist.includes(activeProduct.id) ? 'في المفضلة' : 'أضف للمفضلة'}
 </button>
 )}
 {(eo.compare ?? false) && (
 <button
 onClick={() => {
 playClick();
 setCompareIds((prev) => prev.includes(activeProduct.id) ? prev.filter((id) => id !== activeProduct.id) : prev.length >= 3 ? prev : [...prev, activeProduct.id]);
 }}
 className={`flex items-center gap-1.5 px-3 py-2 rounded-full border text-xs font-black ${compareIds.includes(activeProduct.id) ? 'bg-slate-950 text-white border-slate-950' : 'border-black/15'}`}
 >
 <Scale className="w-4 h-4" />
 قارن المنتج
 </button>
 )}
 {(eo.share ?? false) && (
 <button
 onClick={() => {
 const link = `https://sketchorder.vercel.app/#/store/${subdomain}`;
 if (navigator.clipboard) { navigator.clipboard.writeText(link).catch(() => {}); }
 setEoCopied(true); setTimeout(() => setEoCopied(false), 2000);
 }}
 className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-black/15 text-xs font-black"
 >
 <Share2 className="w-4 h-4" />
 {eoCopied ? 'تم نسخ الرابط' : 'مشاركة'}
 </button>
 )}
 </div>
 ) : null}

 {/* Colours: square thumbnails, selected = dark border */}
 {activeProduct.colors && activeProduct.colors.length > 0 && (
 <div className="space-y-2">
 <p className="text-xs font-bold">اللون: <span className="opacity-70">{selectedColor}</span></p>
 <div className="flex items-center gap-2">
 {activeProduct.colors.map((c) => (
 <button
 key={c.name}
 onClick={() => setSelectedColor(c.name)}
 title={c.name}
 className={`w-9 h-9 rounded-lg transition-all ${selectedColor === c.name ? 'ring-2 ring-offset-2 ring-slate-950 scale-105' : 'opacity-80 hover:opacity-100'}`}
 style={{ backgroundColor: c.hex }}
 aria-label={c.name}
 />
 ))}
 </div>
 </div>
 )}

 {/* Sizes: weight-range pills, selected = dark pill. Only when the product defines sizes — never invent sizes. */}
 {activeProduct.sizes && activeProduct.sizes.length > 0 && (
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <p className="text-xs font-bold">المقاس:</p>
 {sizeGuide && (
 <button
 type="button"
 onClick={() => { document.getElementById('live-size-guide')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
 className="text-[11px] font-black underline underline-offset-2"
 style={{ color: 'var(--acc, #D9722B)' }}
 >
 دليل المقاسات
 </button>
 )}
 </div>
 <div className="flex flex-wrap gap-2">
 {activeProduct.sizes.map((size) => (
 <button
 key={size}
 onClick={() => setSelectedSize(size)}
 className={`px-4 py-2 rounded-full text-xs font-black border transition-all ${selectedSize === size ? 'bg-slate-950 text-white border-slate-950' : 'bg-white border-slate-300 hover:border-slate-950'}`}
 >
 {size}
 </button>
 ))}
 </div>
 </div>
 )}

 {/* Quantity + add to cart */}
 <div className="flex items-center gap-3">
 <div className="flex items-center gap-3 px-3 py-2.5 rounded-full border border-slate-300">
 <button onClick={() => setEoQty((q) => Math.max(1, q - 1))} className="w-6 h-6 font-black text-lg leading-none" aria-label="تقليل الكمية">−</button>
 <span className="font-black text-sm w-5 text-center">{eoQty}</span>
 <button onClick={() => setEoQty((q) => Math.min(9, q + 1))} className="w-6 h-6 font-black text-lg leading-none" aria-label="زيادة الكمية">+</button>
 </div>
 <button
 onClick={() => {
 handleAddToCart(activeProduct, selectedSize, selectedColor, eoQty);
 setActiveProduct(null);
 setIsCartOpen(true);
 }}
 className="flex-1 py-3 rounded-full border-2 border-slate-950 font-black text-sm transition-transform active:scale-95"
 >
 أضف إلى السلة
 </button>
 </div>
 <button
 onClick={() => {
 handleAddToCart(activeProduct, selectedSize, selectedColor, eoQty);
 setActiveProduct(null);
 setIsCheckoutOpen(true);
 }}
 className="w-full py-4 rounded-full text-white font-black text-sm shadow-lg transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 {eoBuyLabel}
 </button>

 {(eo.detailSections === 'tabs' || eo.detailSections === 'accordions') ? (
 <div>
 {eo.detailSections === 'tabs' ? (
 <>
 <div className="flex gap-1 overflow-x-auto">
 {([
 ['desc', 'الوصف'],
 ['shipping', 'الشحن'],
 ['returns', 'الإرجاع'],
 ['cod', 'الدفع عند الاستلام'],
 ] as const).map(([key, label]) => (
 <button
 key={key}
 onClick={() => setEoDetailTab(key)}
 className={`shrink-0 px-3 py-2 rounded-full text-xs font-black ${eoDetailTab === key ? 'text-white' : 'border border-black/15'}`}
 style={eoDetailTab === key ? { backgroundColor: 'var(--acc, #D9722B)' } : undefined}
 >
 {label}
 </button>
 ))}
 </div>
 <div className="mt-3 text-sm leading-relaxed opacity-80 space-y-2">
 {eoDetailTab === 'desc' ? (
 <p>{activeProduct.description || eoDescText}</p>
 ) : eoDetailTab === 'shipping' ? (
 <p>نوصل طلبك لباب البيت خلال يومين إلى 5 أيام عمل، والشحن مجاني للطلبات فوق {eo.freeShippingThreshold ?? 0} {storeConfig.currency}.</p>
 ) : eoDetailTab === 'returns' ? (
 <p>تقدر تستبدل أو ترجع المنتج خلال 14 يوم من الاستلام بشرط يكون بحالته الأصلية وبدون استخدام.</p>
 ) : (
 <p>الدفع عند الاستلام متاح — ادفع كاش أو بالمحفظة لما تستلم طلبك.</p>
 )}
 </div>
 </>
 ) : (
 <div className="space-y-2">
 {([
 ['الوصف', activeProduct.description || eoDescText],
 ['الشحن', 'نوصل طلبك لباب البيت خلال يومين إلى 5 أيام عمل.'],
 ['الإرجاع', 'تقدر تستبدل أو ترجع المنتج خلال 14 يوم من الاستلام بشرط يكون بحالته الأصلية وبدون استخدام.'],
 ['الدفع عند الاستلام', 'الدفع عند الاستلام متاح — ادفع كاش أو بالمحفظة لما تستلم طلبك.'],
 ] as const).map(([label, body]) => (
 <div key={label} className="rounded-2xl border border-black/10 overflow-hidden">
 <button
 onClick={() => setEoFaqOpen(eoFaqOpen === `detail-${label}` ? null : `detail-${label}`)}
 className="w-full px-4 py-3 flex items-center justify-between gap-2 text-sm font-black"
 >
 <span className="text-right">{label}</span>
 <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${eoFaqOpen === `detail-${label}` ? 'rotate-180' : ''}`} />
 </button>
 {eoFaqOpen === `detail-${label}` && (
 <p className="px-4 pb-3 text-sm leading-relaxed opacity-80">{body}</p>
 )}
 </div>
 ))}
 </div>
 )}
 </div>
 ) : (
 <div className="rounded-2xl border border-black/10 overflow-hidden">
 <button
 onClick={() => setEoDescOpen((v) => !v)}
 className="w-full px-4 py-3 flex items-center justify-between gap-2 text-sm font-black"
 >
 <span>الوصف</span>
 <ChevronDown className={`w-4 h-4 transition-transform ${eoDescOpen ? 'rotate-180' : ''}`} />
 </button>
 {eoDescOpen && (
 <div className="px-4 pb-3 text-sm leading-relaxed opacity-80 space-y-2">
 <p>{eoDescText}</p>
 <ul className="list-disc pr-5">
 <li>الألوان المتاحة: {(activeProduct.colors ?? []).map((c) => c.name).join('، ')}</li>
 </ul>
 <p className="font-black" style={{ color: 'var(--acc, #D9722B)' }}>اطلب دلوقتي قبل ما العرض يخلص</p>
 </div>
 )}
 </div>
 )}
 {isEasyOrders && (eo.specRows ?? false) && activeProduct.features && activeProduct.features.length > 0 && (
 <div className="rounded-2xl border border-black/10 divide-y divide-black/5 overflow-hidden">
 {[
 ['الخامة', 'أسيتات إيطالي'],
 ['المقاسات', 'العرض 140مم • العدسة 52مم • الذراع 145مم'],
 ['الحماية', 'UV400'],
 ['الضمان', 'ضمان سنة ضد عيوب الصناعة'],
 ].map(([label, value]) => (
 <div key={label} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
 <span className="font-black">{label}</span>
 <span className="opacity-80 text-right">{value}</span>
 </div>
 ))}
 </div>
 )}

 {/* Size guide — the owner's stored guide, else the template's own
 guide, else the shared default for clothing niches (B11). The
 fabric/fit/choose notes only exist on template guides, so they
 render only when no store override is set. */}
 {sizeGuide && (
 <div id="live-size-guide" className="border-t border-slate-200 pt-4 space-y-3">
 <h3 className="font-black text-base">دليل المقاسات</h3>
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
 {!storeConfig.sizeGuide && eo.sizeGuide?.fabric ? (
 <p className="text-sm font-bold leading-relaxed opacity-80">{eo.sizeGuide.fabric}</p>
 ) : null}
 {!storeConfig.sizeGuide && eo.sizeGuide?.fit ? (
 <p className="text-sm font-bold leading-relaxed opacity-80">{eo.sizeGuide.fit}</p>
 ) : null}
 {!storeConfig.sizeGuide && eo.sizeGuide?.choose ? (
 <p className="text-sm font-bold leading-relaxed opacity-80">{eo.sizeGuide.choose}</p>
 ) : null}
 </div>
 )}

 {/* Similar products */}
 <div className="border-t border-slate-200 pt-4 space-y-3">
 <h3 className="font-black text-base">{(eo.similarStyle ?? 'row') === 'grid' ? 'قد يعجبك أيضاً' : 'منتجات مشابهة'}</h3>
 {(eo.similarStyle ?? 'row') === 'grid' ? (
 <div className="grid grid-cols-2 gap-3">
 {storeConfig.products.filter((p) => p.id !== activeProduct.id).map((p) => {
 const d = p.originalPrice && p.originalPrice > p.price
 ? Math.round((1 - p.price / p.originalPrice) * 100)
 : 0;
 return (
 <button key={p.id} onClick={() => openProduct(p)} className="text-right bg-white rounded-2xl border border-slate-200 overflow-hidden">
 <div className="relative">
 <img src={p.imageUrl} alt={p.name} className="w-full aspect-[4/5] object-cover bg-slate-100" />
 {d > 0 && (
 <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-white text-[10px] font-black" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 خصم {d}%
 </span>
 )}
 </div>
 <div className="p-2 space-y-0.5">
 <p className="text-xs font-black line-clamp-1" dir="auto">{p.name}</p>
 <p className="text-xs font-black">
 {d > 0 ? (
 <span className="text-[#C0392B]">{p.price} {storeConfig.currency}</span>
 ) : (
 <span>{p.price} {storeConfig.currency}</span>
 )}
 {p.originalPrice && p.originalPrice > p.price && (
 <span className="opacity-50 line-through mr-1 font-bold">{p.originalPrice}</span>
 )}
 </p>
 </div>
 </button>
 );
 })}
 </div>
 ) : (
 <div className="flex gap-3 overflow-x-auto scrollbar-none pb-1">
 {storeConfig.products.filter((p) => p.id !== activeProduct.id).map((p) => (
 <button key={p.id} onClick={() => openProduct(p)} className="shrink-0 w-36 text-right">
 <img src={p.imageUrl} alt={p.name} className="w-36 h-44 object-cover rounded-2xl bg-slate-100" />
 <p className="text-xs font-black mt-1.5 line-clamp-1" dir="auto">{p.name}</p>
 <p className="text-xs font-black opacity-70">{p.price} {storeConfig.currency}</p>
 </button>
 ))}
 </div>
 )}
 </div>
 </div>
 </div>
 )}

 {activeProduct && !isEasyOrders && (
 <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn">
 <div
 className={`max-w-lg w-full m-auto rounded-[32px] p-6 space-y-5 shadow-2xl relative border ${
 isDarkTemplate
 ? 'bg-[#111827] border-slate-700 text-white'
 : 'bg-white border-slate-200 text-slate-900'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 {/* Top Close Button */}
 <div className="flex items-center justify-between">
 <button
 onClick={() => setActiveProduct(null)}
 className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
 >
 <X className="w-5 h-5" />
 </button>

 <button
 onClick={() => {
 playClick();
 setWishlist((prev) =>
 prev.includes(activeProduct.id)
 ? prev.filter((id) => id !== activeProduct.id)
 : [...prev, activeProduct.id]
 );
 }}
 className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
 >
 <Heart
 className={`w-4 h-4 ${
 wishlist.includes(activeProduct.id) ? 'fill-red-500 text-red-500' : 'text-slate-400'
 }`}
 />
 </button>
 </div>

 {/* Product Image Container (After Screenshot Style) */}
 <div className="rounded-[28px] bg-[#B91C1C] p-6 flex flex-col items-center justify-center relative min-h-[260px] overflow-hidden shadow-md">
 <img
 src={activeProduct.imageUrl}
 alt={activeProduct.name}
 className="w-full max-w-xs sm:max-w-sm aspect-[4/3] object-contain drop-shadow-[0_20px_20px_rgba(0,0,0,0.45)] hover:scale-105 transition-transform duration-300"
 />

 {/* Dots */}
 <div className="flex items-center gap-1.5 mt-2">
 <span className="w-4 h-1.5 rounded-full bg-slate-950"></span>
 <span className="w-1.5 h-1.5 rounded-full bg-red-300"></span>
 <span className="w-1.5 h-1.5 rounded-full bg-red-300"></span>
 </div>
 </div>

 {/* Product Meta */}
 <div className="space-y-3">
 <div>
 <h2 className="text-2xl font-black font-heading leading-tight">
 {activeProduct.name}
 </h2>
 <p className="text-xs opacity-60 font-medium">
 {activeProduct.category} • كولكشن أصلي 2026
 </p>
 </div>

 {/* Price Row */}
 <div className="flex items-baseline gap-2">
 <span className="text-2xl font-black font-mono text-[var(--acc,#D9722B)] dark:text-[#E88B4D]">
 {activeProduct.price} {storeConfig.currency}
 </span>
 {activeProduct.originalPrice && (
 <span className="text-xs opacity-50 line-through font-mono">
 {activeProduct.originalPrice} {storeConfig.currency}
 </span>
 )}
 {discountPct(activeProduct) > 0 && (
 <span className="text-[10px] font-bold bg-red-500/10 text-red-500 px-2 py-0.5 rounded-md">
 خصم {discountPct(activeProduct)}%
 </span>
 )}
 </div>

 {/* Social Proof */}
 <div className="flex items-center gap-2 text-xs opacity-75 font-medium">
 <Star className="w-4 h-4 fill-[var(--acc,#D9722B)] text-[var(--acc,#D9722B)] dark:text-[#E88B4D]" />
 <span className="font-bold">4.8</span>
 <span>•</span>
 <span>2,341 تقييم</span>
 <span>•</span>
 <span>1.2k قطعة مباعة</span>
 </div>

 {/* Color Swatch — the product's own colours, never invented. */}
 {activeProduct.colors && activeProduct.colors.length > 0 && (
 <div className="space-y-1.5 pt-2">
 <div className="text-xs font-bold">
 اللون: <span className="opacity-70">{selectedColor}</span>
 </div>
 <div className="flex items-center gap-2.5">
 {activeProduct.colors.map((c) => (
 <button
 key={c.name}
 onClick={() => setSelectedColor(c.name)}
 title={c.name}
 aria-label={c.name}
 className={`w-7 h-7 rounded-full transition-transform ${
 selectedColor === c.name
 ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
 : 'opacity-70 hover:opacity-100'
 }`}
 style={{ backgroundColor: c.hex }}
 />
 ))}
 </div>
 </div>
 )}

 {/* Size Selector — the product's own sizes, never invented. */}
 {activeProduct.sizes && activeProduct.sizes.length > 0 && (
 <div className="space-y-1.5 pt-2">
 <div className="flex items-center justify-between text-xs font-bold">
 <span>المقاس (Size):</span>
 {sizeGuide && (
 <button
 type="button"
 onClick={() => { document.getElementById('live-size-guide')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
 className="text-[var(--acc,#D9722B)] dark:text-[#E88B4D] underline text-[11px]"
 >
 دليل المقاسات
 </button>
 )}
 </div>
 <div className="flex flex-wrap items-center gap-2">
 {activeProduct.sizes.map((size) => (
 <button
 key={size}
 onClick={() => setSelectedSize(size)}
 className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-black border transition-all ${
 selectedSize === size
 ? 'bg-slate-950 text-white border-slate-950 dark:bg-white dark:text-slate-950 shadow-xs'
 : 'bg-inherit border-inherit/30 hover:border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60'
 }`}
 >
 {size}
 </button>
 ))}
 </div>
 </div>
 )}

 {/* Size guide (B11) — owner's guide, else the template's, else the
 shared default for clothing niches. Other niches get nothing. */}
 {sizeGuide && (
 <div id="live-size-guide" className="pt-2 space-y-2">
 <h3 className="font-black text-sm">دليل المقاسات</h3>
 <div className="overflow-x-auto rounded-xl border border-inherit/20">
 <table className="w-full text-xs font-bold text-center">
 <thead>
 <tr style={{ backgroundColor: 'var(--acc, #D9722B)', color: 'var(--on-acc, #FFFFFF)' }}>
 {sizeGuide.columns.map((c) => (
 <th key={c} className="px-2 py-2">{c}</th>
 ))}
 </tr>
 </thead>
 <tbody>
 {sizeGuide.rows.map((r) => (
 <tr key={r.size} className="border-t border-inherit/10">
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
 <p className="text-[11px] font-bold leading-relaxed opacity-70">{sizeGuide.note}</p>
 ) : null}
 </div>
 )}

 {/* Action: Add to Bag button */}
 <div className="pt-4 border-t border-inherit/20 flex items-center gap-3">
 <button
 onClick={() => {
 handleAddToCart(activeProduct);
 setActiveProduct(null);
 setIsCartOpen(true);
 }}
 className="w-full py-4 rounded-2xl bg-slate-950 dark:bg-white text-white dark:text-slate-950 hover:bg-[#C25E1D] dark:hover:bg-[#C25E1D] hover:text-slate-950 font-black text-sm shadow-xl transition-transform active:scale-95 flex items-center justify-center gap-2"
 >
 <ShoppingBag className="w-5 h-5" />
 <span>أضف إلى السلة • {activeProduct.price} {storeConfig.currency}</span>
 </button>
 </div>
 </div>
 </div>
 </div>
 )}

 {/* ======================================================== */}
 {/* 5. SHOPPING CART DRAWER */}
 {/* ======================================================== */}
 {isCartOpen && (
 <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end animate-fadeIn">
 <div
 className={`w-full max-w-md h-full flex flex-col justify-between p-6 shadow-2xl ${
 isDarkTemplate ? 'bg-[#111827] text-white' : 'bg-white text-slate-900'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 {/* Header */}
 <div className="flex items-center justify-between border-b pb-4 border-inherit/20">
 <div className="flex items-center gap-2">
 <ShoppingBag className="w-5 h-5 text-[var(--acc,#D9722B)] dark:text-[#E88B4D]" />
 <h3 className="font-heading font-black text-lg">سلة مشترياتك ({cart.length})</h3>
 </div>
 <button
 onClick={() => setIsCartOpen(false)}
 className="p-1 rounded-full opacity-60 hover:opacity-100"
 >
 <X className="w-5 h-5" />
 </button>
 </div>

 {/* Cart Items List */}
 <div className="flex-1 overflow-y-auto py-4 space-y-3">
 {cart.length === 0 ? (
 <div className="text-center py-16 space-y-3 opacity-60">
 <ShoppingBag className="w-12 h-12 mx-auto stroke-1" />
 <p className="font-bold text-sm">سلتك فارغة حالياً</p>
 </div>
 ) : (
 cart.map((item, index) => (
 <div
 key={`${item.id}-${item.selectedSize ?? ''}-${item.selectedColor ?? ''}`}
 className="p-3 rounded-2xl border border-inherit/20 flex items-center gap-3"
 >
 <img
 src={item.imageUrl}
 alt={item.name}
 className="w-14 h-14 rounded-xl object-contain bg-slate-100 dark:bg-slate-800 p-1"
 />
 <div className="flex-1">
 <h4 className="font-bold text-xs line-clamp-1">{item.name}</h4>
 <div className="text-[11px] opacity-60 mt-0.5 font-mono">
 {item.price} {storeConfig.currency} {item.selectedSize ? `• مقاس ${item.selectedSize}` : ''}{item.selectedColor ? ` • ${item.selectedColor}` : ''}
 </div>
 <div className="flex items-center gap-2 mt-2">
 <button
 onClick={() => handleUpdateQty(index, -1)}
 className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold"
 >
 -
 </button>
 <span className="font-mono font-bold text-xs">{item.quantity}</span>
 <button
 onClick={() => handleUpdateQty(index, 1)}
 className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold"
 >
 +
 </button>
 </div>
 </div>
 </div>
 ))
 )}
 </div>

 {/* Summary & Checkout CTA */}
 {cart.length > 0 && (
 <div className="border-t pt-4 border-inherit/20 space-y-3">
 {isEasyOrders && (eo.freeShippingThreshold ?? 0) > 0 && (
 <div className="space-y-1.5">
 <p className="text-[11px] font-bold">
 {eoFreeShipReached
 ? 'مبروك! طلبك مؤهل للشحن المجاني'
 : `أضف ${(eo.freeShippingThreshold ?? 0) - cartSubtotal} ${storeConfig.currency} للشحن المجاني`}
 </p>
 <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
 <div
 className="h-full rounded-full transition-all"
 style={{ width: `${Math.min(100, (cartSubtotal / (eo.freeShippingThreshold ?? 1)) * 100)}%`, backgroundColor: 'var(--acc, #D9722B)' }}
 />
 </div>
 </div>
 )}
 <div className="space-y-1.5 text-xs font-bold">
 <div className="flex justify-between">
 <span className="opacity-70">المجموع الفرعي:</span>
 <span className="font-mono">{cartSubtotal} {storeConfig.currency}</span>
 </div>
 <div className="flex justify-between">
 <span className="opacity-70">مصاريف الشحن:</span>
 <span className="font-mono text-[var(--acc,#D9722B)] dark:text-[#E88B4D]">50 {storeConfig.currency}</span>
 </div>
 <div className="flex justify-between text-base font-black pt-2 border-t border-inherit/15">
 <span>الإجمالي الكلي:</span>
 <span className="font-mono text-[var(--acc,#D9722B)] dark:text-[#E88B4D]">{grandTotal} {storeConfig.currency}</span>
 </div>
 </div>

 <button
 onClick={() => {
 setIsCartOpen(false);
 setIsCheckoutOpen(true);
 }}
 className="w-full py-4 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-white dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-white font-black text-sm shadow-xl transition-transform active:scale-95"
 >
 متابعة إلى إتمام الشراء 
 </button>
 </div>
 )}
 </div>
 </div>
 )}

 {/* ======================================================== */}
 {/* 6. CHECKOUT MODAL (Customer Details) */}
 {/* ======================================================== */}
 {isCheckoutOpen && (
 <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn">
 <div
 className={`max-w-md w-full m-auto rounded-3xl p-6 space-y-4 shadow-2xl border ${
 isDarkTemplate
 ? 'bg-[#111827] border-slate-700 text-white'
 : 'bg-white border-slate-200 text-slate-900'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 <div className="flex items-center justify-between border-b pb-3 border-inherit/20">
 <h3 className="font-heading font-black text-base">إتمام طلبك من {storeConfig.storeName}</h3>
 <button
 onClick={() => setIsCheckoutOpen(false)}
 className="p-1 rounded-full opacity-60 hover:opacity-100"
 >
 <X className="w-5 h-5" />
 </button>
 </div>

 <form onSubmit={handleCompleteOrder} className="space-y-3 text-xs">
 <div>
 <label className="block font-bold mb-1">اسمك بالكامل:</label>
 <input
 type="text"
 required
 placeholder="مثال: كريم عبد العزيز"
 value={customerName}
 onChange={(e) => setCustomerName(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">رقم الواتساب / الهاتف للتأكيد:</label>
 <input
 type="tel"
 required
 placeholder="010XXXXXXXX"
 value={customerPhone}
 onChange={(e) => setCustomerPhone(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-mono font-bold"
 />
 </div>

 <div className="grid grid-cols-2 gap-3">
 <div>
 <label className="block font-bold mb-1">المحافظة:</label>
 <select
 value={customerGov}
 onChange={(e) => setCustomerGov(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 >
 <option value="القاهرة">القاهرة</option>
 <option value="الجيزة">الجيزة</option>
 <option value="الإسكندرية">الإسكندرية</option>
 <option value="المنصورة">المنصورة</option>
 <option value="طنطا">طنطا</option>
 <option value="الشرقية">الشرقية</option>
 <option value="أسيوط">أسيوط</option>
 </select>
 </div>

 <div>
 <label className="block font-bold mb-1">طريقة الدفع:</label>
 <select
 value={paymentMethod}
 onChange={(e) =>
 setPaymentMethod(
 e.target.value as 'cash_on_delivery' | 'instapay' | 'vodafone_cash'
 )
 }
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 >
 <option value="cash_on_delivery">الدفع عند الاستلام</option>
 <option value="instapay">تحويل إنستاباي</option>
 <option value="vodafone_cash">فودافون كاش</option>
 </select>
 </div>
 </div>

 <div>
 <label className="block font-bold mb-1">العنوان التفصيلي للتوصيل:</label>
 <input
 type="text"
 required
 placeholder="اسم الشارع، رقم العمارة، رقم الشقة"
 value={customerAddress}
 onChange={(e) => setCustomerAddress(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">ملاحظات للمندوب (اختياري):</label>
 <textarea
 rows={2}
 placeholder="مثال: رن الجرس واسيب الأوردر مع الأمن"
 value={orderNotes}
 onChange={(e) => setOrderNotes(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div className="p-3 rounded-xl bg-[#D9722B]/10 border border-[#D9722B]/30 font-bold flex justify-between items-center text-xs">
 <span>المبلغ المطلوب تسليمه:</span>
 <span className="text-base font-black font-mono text-[var(--acc,#D9722B)] dark:text-[#E88B4D]">
 {grandTotal} {storeConfig.currency}
 </span>
 </div>

 <button
 type="submit"
 className="w-full py-3.5 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-white dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-white font-black text-sm shadow-xl transition-transform active:scale-95 flex items-center justify-center gap-2"
 >
 <Send className="w-4 h-4" />
 <span>تأكيد وإرسال الطلب الآن </span>
 </button>
 </form>
 </div>
 </div>
 )}

 {axes.footer === 'newsletter' && (
 <section className="reveal store-footer max-w-7xl mx-auto px-4 sm:px-6 py-10 text-center space-y-4">
 <h3 className="text-xl sm:text-2xl font-black">{eo.newsletterTitle ?? 'Subscribe to get 10% OFF'}</h3>
 <p className="text-xs font-bold opacity-60">{eo.newsletterSubtitle ?? 'اشترك ليصلك جديد المتجر والخصومات'}</p>
 {eoSubscribed ? (
 <p className="text-sm font-black">تم الاشتراك بنجاح — أهلاً بيك في نشرة المتجر ✓</p>
 ) : (
 <form
 onSubmit={(e) => { e.preventDefault(); setEoSubscribed(true); }}
 className="max-w-md mx-auto flex items-center gap-2"
 >
 <input
 type="email"
 required
 placeholder="Email"
 dir="ltr"
 className="flex-1 min-w-0 px-4 py-3 rounded-full border border-slate-300 bg-white text-sm font-bold outline-none focus:border-slate-900"
 />
 <button type="submit" className="px-5 py-3 rounded-full bg-slate-950 text-white font-black text-xs">
 اشترك
 </button>
 </form>
 )}
 <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
 {EO_PAYMENT_BADGES.map((b) => (
 <span key={b} className="px-3 py-1.5 rounded-full border border-slate-300 bg-white text-xs font-black">
 {b}
 </span>
 ))}
 </div>
 </section>
 )}

 {axes.footer === 'trust' && (
 <footer className="reveal store-footer mt-10 text-slate-900" style={{ backgroundColor: eo.trustFooterBg ?? '#C9B8A3' }}>
 <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-5 text-center">
 <p className="font-black text-xl" style={{ fontFamily: "'Playfair Display', serif" }}>
 {storeConfig.storeName}
 </p>
 <div className="flex items-center justify-center gap-3">
 <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" aria-label="فيسبوك" className="w-10 h-10 rounded-full bg-white/70 flex items-center justify-center">
 <FacebookIcon className="w-5 h-5" />
 </a>
 <a href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label="انستجرام" className="w-10 h-10 rounded-full bg-white/70 flex items-center justify-center">
 <InstagramIcon className="w-5 h-5" />
 </a>
 </div>
 <p className="text-xs font-bold opacity-70">خدمة العملاء: يومياً من 10 صباحاً لـ 10 مساءً</p>
 <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-black">
 <a href="#/privacy" className="underline underline-offset-2">سياسة الخصوصية</a>
 <a href="#/privacy" className="underline underline-offset-2">الشروط والأحكام</a>
 <a href="#/privacy" className="underline underline-offset-2">الشحن والتوصيل</a>
 <a href="#/privacy" className="underline underline-offset-2">الاستبدال والاسترجاع</a>
 </div>
 <div className="space-y-2">
 <h3 className="font-black text-base">{eo.newsletterTitle ?? 'اشترك في بريدنا الإلكتروني'}</h3>
 <p className="text-xs font-bold opacity-60">{eo.newsletterSubtitle ?? 'اشترك ليصلك كل جديد والعروض والخصومات'}</p>
 {eoSubscribed ? (
 <p className="text-sm font-black">تم الاشتراك بنجاح ✓</p>
 ) : (
 <form
 onSubmit={(e) => { e.preventDefault(); setEoSubscribed(true); }}
 className="max-w-md mx-auto flex items-center gap-2"
 >
 <input
 type="email"
 required
 placeholder="Email"
 dir="ltr"
 className="flex-1 min-w-0 px-4 py-3 rounded-full border border-slate-300 bg-white text-sm font-bold outline-none focus:border-slate-900"
 />
 <button type="submit" className="px-5 py-3 rounded-full text-[var(--on-acc,#FFFFFF)] font-black text-xs" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 اشترك
 </button>
 </form>
 )}
 </div>
 <div className="flex flex-wrap items-center justify-center gap-2">
 {EO_PAYMENT_BADGES.map((b) => (
 <span key={b} className="px-3 py-1.5 rounded-full border border-black/15 bg-white/70 text-xs font-black">
 {b}
 </span>
 ))}
 </div>
 <p className="text-[11px] font-bold opacity-70">جميع الحقوق محفوظة © 2026 {storeConfig.storeName}</p>
 </div>
 </footer>
 )}

 {/* New footer variants (sectionVariants): each renders its own block
 above the powered-by footer; their base ('minimal' / 'trust' /
 'newsletter') decides the plain line only. */}
 {rawAxes.footer === 'links-columns' && (
 <section className="reveal store-footer max-w-7xl mx-auto px-4 sm:px-6 py-10">
 <div className="grid grid-cols-3 gap-4 text-center">
 <div className="space-y-1.5">
 <p className="font-black text-sm">{storeConfig.storeName}</p>
 <button type="button" onClick={() => { playClick(); setActivePage('home'); }} className="block w-full text-xs font-bold opacity-70">الرئيسية</button>
 <button type="button" onClick={() => { playClick(); setActivePage('products'); }} className="block w-full text-xs font-bold opacity-70">المنتجات</button>
 </div>
 <div className="space-y-1.5">
 <p className="font-black text-sm">العروض</p>
 <button type="button" onClick={() => { playClick(); setActivePage('offers'); }} className="block w-full text-xs font-bold opacity-70">العروض</button>
 <button type="button" onClick={() => { playClick(); setActivePage('about'); }} className="block w-full text-xs font-bold opacity-70">عن المتجر</button>
 </div>
 <div className="space-y-1.5">
 <p className="font-black text-sm">تواصل واتساب</p>
 <p className="text-xs font-bold opacity-70" dir="ltr">{contactPhone}</p>
 <p className="text-xs font-bold opacity-70">{storeConfig.governorate}</p>
 </div>
 </div>
 </section>
 )}
 {rawAxes.footer === 'social' && (
 <section className="reveal store-footer max-w-7xl mx-auto px-4 sm:px-6 py-10 text-center space-y-3">
 <p className="font-black text-xl">{storeConfig.storeName}</p>
 <p className="text-xs font-bold opacity-60">خدمة العملاء: يومياً من 10 صباحاً لـ 10 مساءً</p>
 <div className="flex items-center justify-center gap-3">
 <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" aria-label="فيسبوك" className="w-10 h-10 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <FacebookIcon className="w-5 h-5" />
 </a>
 <a href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label="انستجرام" className="w-10 h-10 rounded-full text-[var(--on-acc,#FFFFFF)] flex items-center justify-center" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <InstagramIcon className="w-5 h-5" />
 </a>
 {waDigits ? (
 <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" aria-label="واتساب" className="h-10 px-4 rounded-full bg-[#25D366] text-white text-xs font-black flex items-center">WhatsApp</a>
 ) : null}
 </div>
 </section>
 )}
 {rawAxes.footer === 'payment' && (
 <section className="reveal store-footer max-w-7xl mx-auto px-4 sm:px-6 py-10 text-center space-y-3">
 <h3 className="text-xl sm:text-2xl font-black">اشترك واحصل على خصم 10%</h3>
 <p className="text-xs font-bold opacity-60">اشترك في نشرتنا ليصلك كل جديد وعروض حصرية.</p>
 <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
 {EO_PAYMENT_BADGES.map((b) => (
 <span key={b} className="px-3 py-1.5 rounded-full border border-slate-300 bg-white text-xs font-black">
 {b}
 </span>
 ))}
 </div>
 <p className="text-xs font-bold opacity-60">خدمة العملاء: يومياً من 10 صباحاً لـ 10 مساءً</p>
 </section>
 )}
 {rawAxes.footer === 'big-cta' && (
 <section className="reveal store-footer max-w-7xl mx-auto px-4 sm:px-6 py-10">
 <div className="rounded-3xl p-8 text-center space-y-3 text-[var(--on-acc,#FFFFFF)]" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <p className="font-black text-2xl leading-tight">{storeConfig.storeName}</p>
 <p className="text-xs font-bold opacity-90">{storeConfig.tagline}</p>
 <button
 type="button"
 onClick={() => { playClick(); setActivePage('products'); }}
 className="mt-1 px-6 py-2.5 rounded-full bg-white font-black text-xs"
 style={{ color: 'var(--acc, #D9722B)' }}
 >
 تسوق الآن
 </button>
 </div>
 </section>
 )}
 {rawAxes.footer === 'contact' && (
 <section className="reveal store-footer max-w-7xl mx-auto px-4 sm:px-6 py-10 text-center space-y-2">
 <p className="font-black text-xl">{storeConfig.storeName}</p>
 <p className="text-xs font-bold opacity-70">تواصل مع {storeConfig.storeName}:</p>
 {contactPhone && (
 <p className="text-sm font-black" dir="ltr">{contactPhone}</p>
 )}
 <p className="text-xs font-bold opacity-70">{storeConfig.governorate}</p>
 {waDigits ? (
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 className="inline-block px-5 py-2.5 rounded-full text-[var(--on-acc,#FFFFFF)] font-black text-xs"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 تواصل واتساب
 </a>
 ) : null}
 </section>
 )}

 {/* 8. COMPACT ELECTROLO-STYLE FOOTER (on every live store, B1) —
 compact (60% height): newsletter + link groups (Pages / Shop /
 Contact Us) + payment badges + social icons + policy links +
 back-to-top, ending in a BOLD distinctive "Powered by Sketch Order"
 pill that links to the platform. Merchant phone + rights line are
 kept inside it. The footer-axis blocks above stay as the preset's
 own flavour; their newsletter form is not repeated here. */}
 <footer
 className={`reveal store-footer border-t py-4 px-4 ${
 isDarkTemplate ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-600'
 }`}
 style={liveCardBg ? { backgroundColor: liveCardBg } : undefined}
 >
 <div className="max-w-7xl mx-auto space-y-3">
 {axes.footer === 'wordmark' && (
 <p className="font-black text-3xl sm:text-5xl tracking-wide leading-tight text-center">{storeConfig.storeName}</p>
 )}
 {axes.footer !== 'newsletter' && axes.footer !== 'trust' && (
 <div className="text-center space-y-1.5">
 <p className="font-black text-sm" style={{ color: 'var(--acc, #D9722B)' }}>اشترك واحصل على خصم 10%</p>
 {eoSubscribed ? (
 <p className="text-xs font-black">تم الاشتراك بنجاح — أهلاً بيك في نشرة المتجر ✓</p>
 ) : (
 <form
 onSubmit={(e) => { e.preventDefault(); setEoSubscribed(true); }}
 className="max-w-sm mx-auto flex items-center gap-2"
 >
 <input
 type="email"
 required
 placeholder="Email"
 dir="ltr"
 className="flex-1 min-w-0 px-3 py-2 rounded-full border border-slate-300 bg-white text-xs font-bold outline-none focus:border-slate-900"
 />
 <button type="submit" className="px-4 py-2 rounded-full bg-slate-950 text-white font-black text-xs shrink-0">
 اشترك
 </button>
 </form>
 )}
 </div>
 )}
 <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-right">
 <div className="space-y-1">
 <p className="font-black text-xs">الصفحات</p>
 {STORE_PAGES.map(([page, label]) => (
 <button
 key={page}
 type="button"
 onClick={() => { playClick(); setActivePage(page); window.scrollTo({ top: 0 }); }}
 className="block text-[11px] font-bold opacity-70 hover:opacity-100"
 >
 {label}
 </button>
 ))}
 </div>
 <div className="space-y-1">
 <p className="font-black text-xs">تسوّق</p>
 {storeConfig.categories.filter((c) => c !== 'الكل').slice(0, 4).map((c) => (
 <button
 key={c}
 type="button"
 onClick={() => { playClick(); setSelectedCategory(c); setActivePage('products'); const el = document.getElementById('products-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
 className="block text-[11px] font-bold opacity-70 hover:opacity-100"
 >
 {c}
 </button>
 ))}
 </div>
 <div className="space-y-1 col-span-2 sm:col-span-1">
 <p className="font-black text-xs">تواصل معنا</p>
 {contactPhone && (
 <a href={`tel:${contactPhone}`} className="block text-[11px] font-bold opacity-70 hover:opacity-100" dir="ltr">{contactPhone}</a>
 )}
 {waDigits ? (
 <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" className="block text-[11px] font-bold opacity-70 hover:opacity-100">واتساب</a>
 ) : null}
 <p className="text-[11px] font-bold opacity-70">{storeConfig.governorate}</p>
 </div>
 </div>
 <div className="flex flex-wrap items-center justify-center gap-1.5">
 {EO_PAYMENT_BADGES.map((b) => (
 <span key={b} className="px-2.5 py-1 rounded-full border border-slate-300 bg-white text-[11px] font-black text-slate-700">
 {b}
 </span>
 ))}
 </div>
 <div className="flex items-center justify-center gap-2">
 <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" aria-label="فيسبوك" className="w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center">
 <FacebookIcon className="w-4 h-4" />
 </a>
 <a href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label="انستجرام" className="w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center">
 <InstagramIcon className="w-4 h-4" />
 </a>
 {waDigits ? (
 <a href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer" aria-label="واتساب" className="h-8 px-3 rounded-full bg-[#25D366] text-white text-[11px] font-black flex items-center">WhatsApp</a>
 ) : null}
 </div>
 <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-black">
 <a href="#/privacy" className="underline underline-offset-2 opacity-80 hover:opacity-100">الشحن والتوصيل</a>
 <a href="#/privacy" className="underline underline-offset-2 opacity-80 hover:opacity-100">الاستبدال والاسترجاع</a>
 <a href="#/privacy" className="underline underline-offset-2 opacity-80 hover:opacity-100">الشروط والأحكام</a>
 <a href="#/privacy" className="underline underline-offset-2 opacity-80 hover:opacity-100">سياسة الخصوصية</a>
 </div>
 <div className="flex items-center justify-between gap-2 border-t border-inherit/15 pt-2">
 <p className="text-[11px] font-bold opacity-70">جميع الحقوق محفوظة © 2026 {storeConfig.storeName}</p>
 <button
 type="button"
 onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
 className="w-8 h-8 rounded-full bg-slate-950 text-white flex items-center justify-center shrink-0"
 aria-label="العودة للأعلى"
 >
 <ChevronUp className="w-4 h-4" />
 </button>
 </div>
 <div className="text-center">
 <a
 href="https://sketchorder.vercel.app"
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-white text-xs shadow-md transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 <span className="font-bold">Powered by</span>
 <span className="font-black text-sm tracking-wide">Sketch Order</span>
 </a>
 <p className="text-[11px] font-bold opacity-70 mt-1.5 leading-relaxed">
 صُنع بواسطة سكتش أوردر —{' '}
 <a
 href="https://sketchorder.vercel.app"
 target="_blank"
 rel="noreferrer"
 className="underline underline-offset-2 hover:text-[var(--acc,#D9722B)]"
 >
 أنشئ متجرك الخاص في دقائق
 </a>
 </p>
 </div>
 </div>
 </footer>

 {/* ======================================================== */}
 {/* 7. ORDER CONFIRMATION MODAL */}
 {/* ======================================================== */}
 {orderConfirmed && (
 <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn">
 <div className="max-w-md w-full m-auto bg-slate-900 border-2 border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60 rounded-3xl p-6 text-white text-center space-y-4 shadow-2xl">
 <div className="w-16 h-16 rounded-full bg-[#D9722B]/20 text-zinc-400 mx-auto flex items-center justify-center">
 <CheckCircle2 className="w-10 h-10" />
 </div>

 <h3 className="font-heading font-black text-2xl">تم تأكيد طلبك بنجاح! </h3>
 <div className="font-mono text-sm font-bold bg-slate-800 p-2 rounded-xl text-zinc-400">
 رقم الطلب: #{orderConfirmed?.id}
 </div>

 <p className="text-xs text-slate-300 leading-relaxed font-bold">
 شكراً يا {orderConfirmed?.customerName}! تم استلام طلبك وجاري تجهيزه للشحن إلى {orderConfirmed.customerGovernorate}.
 المبلغ الإجمالي: {orderConfirmed.totalAmount} ج.م.
 </p>

 <div className="pt-2 space-y-2">
 <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 font-medium">
            تم إرسال تفاصيل الفاتورة ومتابعة الشحن تلقائياً لخدمة عملاء المتجر عبر واتساب.
          </div>

          <a
            href={`https://wa.me/20${(storeConfig.whatsappNumber || '01012345678').replace(/^0/, '')}?text=${encodeURIComponent(
              `أهلاً، أود متابعة شحن طلبي رقم #${orderConfirmed?.id} باسم ${orderConfirmed?.customerName}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-white dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-white font-black text-xs shadow-md flex items-center justify-center gap-2 transition-transform active:scale-95"
          >
            <MessageCircle className="w-4 h-4" />
            <span>متابعة الشحن مع خدمة العملاء عبر واتساب</span>
          </a>

 <button
 onClick={() => setOrderConfirmed(null)}
 className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs"
 >
 متابعة التسوق
 </button>
 </div>
 </div>
 </div>
 )}

 {/* Easy-orders sticky buy bar + floating WhatsApp + social-proof toast.
     All gated on eo flags; the toast shows ONLY a real recent order. */}
 {isEasyOrders && axes.cart === 'sticky-bar' && (eo.stickyBuyBar ?? false) && eoHeroProduct && !isCartOpen && !isCheckoutOpen && !activeProduct && (
 <div key={cart.length} className="store-cart slide-up-in fixed bottom-0 inset-x-0 z-40 border-t border-black/10 bg-white/95 backdrop-blur px-4 py-3 flex items-center gap-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] text-slate-900">
 <img src={eoHeroProduct.imageUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
 <div className="flex-1 min-w-0">
 <p className="text-xs font-black truncate" dir="auto">{eoHeroProduct.name}</p>
 <p className="text-xs font-black" style={{ color: 'var(--acc, #D9722B)' }}>{eoHeroProduct.price} {storeConfig.currency}</p>
 </div>
 <button
 onClick={() => openProduct(eoHeroProduct)}
 className="px-5 py-2.5 rounded-full text-white font-black text-xs shadow-md transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 {eoBuyLabel}
 </button>
 </div>
 )}
 {isEasyOrders && axes.cart === 'sticky-bar' && (eo.stickyBuyBar ?? false) && (
 <a
 href={`https://wa.me/${waDigits}`}
 target="_blank"
 rel="noreferrer"
 aria-label="تواصل واتساب"
 className="fixed bottom-20 left-4 z-40 w-12 h-12 rounded-full bg-[#25D366] text-white shadow-xl flex items-center justify-center transition-transform active:scale-90"
 >
 <MessageCircle className="w-6 h-6" />
 </a>
 )}
 {isEasyOrders && (eo.socialProofToast ?? false) && toastVisible && toastOrder && (
 <div className="fixed bottom-24 right-4 z-50 max-w-[calc(100vw-2rem)] w-80 rounded-2xl bg-white text-slate-900 shadow-2xl border border-black/10 p-3 flex items-start gap-3 animate-fadeIn">
 <span className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-white" style={{ backgroundColor: 'var(--acc, #D9722B)' }}>
 <ShoppingBag className="w-4 h-4" />
 </span>
 <div className="flex-1 min-w-0">
 <p className="text-xs font-black leading-relaxed">{toastFirstName} اشترى {toastProductName}</p>
 <p className="text-[11px] font-bold opacity-60">{toastAgo}</p>
 </div>
 <button
 onClick={() => { setToastVisible(false); setToastDismissed(true); }}
 className="p-1 shrink-0"
 aria-label="إغلاق"
 >
 <X className="w-4 h-4" />
 </button>
 </div>
 )}
 {isEasyOrders && axes.cart === 'sticky-bar' && (eo.stickyBuyBar ?? false) && (
 <div className="h-16" aria-hidden="true" />
 )}


 {axes.cart === 'floating' && (
 <button
 key={cart.length}
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="store-cart-fab shake-once fixed bottom-4 right-4 z-40 w-14 h-14 rounded-full text-[var(--on-acc,#FFFFFF)] shadow-xl flex items-center justify-center transition-transform active:scale-90"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 aria-label="السلة"
 >
 <ShoppingBag className="w-6 h-6" />
 {cart.length > 0 && (
 <span className="absolute -top-1 -left-1 min-w-6 h-6 px-1.5 rounded-full bg-slate-950 text-white text-xs font-bold flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 )}
 {/* Cart variant 'drawer': a vertical side-edge tab that opens the cart.
 (Its base is 'header-only', so no floating button renders with it.) */}
 {rawAxes.cart === 'drawer' && (
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="store-cart-fab fixed top-1/2 -translate-y-1/2 right-0 z-40 px-2 py-3 rounded-l-2xl text-[var(--on-acc,#FFFFFF)] shadow-xl flex flex-col items-center gap-1"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 aria-label="السلة"
 >
 <ShoppingBag className="w-5 h-5" />
 <span className="text-[10px] font-black" style={{ writingMode: 'vertical-rl' }}>السلة</span>
 {cart.length > 0 && (
 <span className="min-w-5 h-5 px-1 rounded-full bg-slate-950 text-white text-[11px] font-bold flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 )}
 {/* Cart axis 'bottom-nav': the page tabs live here (all four pages,
     including about — previously unreachable in bottom-nav stores),
     plus the cart tab. */}
 {axes.cart === 'bottom-nav' && (
 <>
 <nav className="store-cart fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white text-slate-900 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
 <div className="max-w-7xl mx-auto grid grid-cols-5">
 {([
 ['home', 'الرئيسية'],
 ['offers', 'العروض'],
 ['products', 'المنتجات'],
 ['about', 'عن المتجر'],
 ] as const).map(([page, label]) => (
 <button
 key={page}
 onClick={() => { playClick(); setActivePage(page); }}
 className={`py-3 text-xs font-black ${activePage === page ? 'text-[var(--acc,#D9722B)]' : 'opacity-70'}`}
 >
 {label}
 </button>
 ))}
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="relative py-3 text-xs font-black opacity-70"
 >
 السلة
 {cart.length > 0 && (
 <span className="absolute top-1 left-1/2 -translate-x-4 min-w-5 h-5 px-1 rounded-full bg-[var(--acc,#D9722B)] text-white text-[11px] font-bold flex items-center justify-center">
 {cartCount}
 </span>
 )}
 </button>
 </div>
 </nav>
 <div className="h-16" aria-hidden="true" />
 </>
 )}
 {/* Cart axis 'sticky-bar' without the easy-orders buy bar: bottom
     bar with the live total + view-order button (was the menu bar). */}
 {axes.cart === 'sticky-bar' && !(isEasyOrders && (eo.stickyBuyBar ?? false)) && cart.length > 0 && (
 <>
 <div key={cart.length} className="store-cart slide-up-in fixed bottom-0 inset-x-0 z-40 border-t border-black/10 bg-white/95 backdrop-blur px-4 py-3 flex items-center gap-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] text-slate-900">
 <div className="flex-1 min-w-0">
 <p className="text-xs font-bold opacity-60">الإجمالي</p>
 <p className="text-base font-black">{grandTotal} {storeConfig.currency}</p>
 </div>
 <button
 onClick={() => { playClick(); setIsCartOpen(true); }}
 className="px-6 py-2.5 rounded-full text-white font-black text-xs shadow-md transition-transform active:scale-95"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 عرض الطلب ({cartCount})
 </button>
 </div>
 <div className="h-16" aria-hidden="true" />
 </>
 )}

 {/* Compare tray (live store only) */}
 {isEasyOrders && (eo.compare ?? false) && compareIds.length > 0 && !isCompareOpen && (
 <button
 onClick={() => setIsCompareOpen(true)}
 className="fixed bottom-20 right-4 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-950 text-white text-xs font-black shadow-xl"
 >
 <Scale className="w-4 h-4" />
 قارن المنتجات ({compareIds.length})
 </button>
 )}
 {isEasyOrders && (eo.compare ?? false) && isCompareOpen && (
 <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-y-auto overscroll-contain" onClick={() => setIsCompareOpen(false)}>
 <div className="bg-white text-slate-900 w-full max-w-2xl rounded-t-3xl sm:rounded-3xl p-5 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
 <div className="flex items-center justify-between mb-4">
 <h3 className="font-black text-lg">مقارنة المنتجات</h3>
 <button onClick={() => setIsCompareOpen(false)} className="p-2 rounded-full hover:bg-slate-100" aria-label="إغلاق">
 <X className="w-5 h-5" />
 </button>
 </div>
 {eoCompareProducts.length === 0 ? (
 <p className="text-sm font-bold opacity-70">لا توجد منتجات للمقارنة.</p>
 ) : (
 <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${eoCompareProducts.length}, minmax(0, 1fr))` }}>
 {eoCompareProducts.map((p) => (
 <div key={p.id} className="space-y-2 text-center">
 <img src={p.imageUrl} alt={p.name} className="w-full aspect-square object-cover rounded-2xl" />
 <p className="text-sm font-black">{p.name}</p>
 <p className="font-black" style={{ color: 'var(--acc, #D9722B)' }}>{p.price} {storeConfig.currency}</p>
 {p.originalPrice && p.originalPrice > p.price ? (
 <p className="text-xs line-through opacity-50">{p.originalPrice} {storeConfig.currency}</p>
 ) : null}
 <button
 onClick={() => { handleAddToCart(p, p.sizes?.[0] ?? '', p.colors?.[0]?.name ?? '', 1); setIsCompareOpen(false); }}
 className="w-full py-2 rounded-full text-white text-xs font-black"
 style={{ backgroundColor: 'var(--acc, #D9722B)' }}
 >
 أضف للسلة
 </button>
 <button
 onClick={() => setCompareIds((prev) => prev.filter((id) => id !== p.id))}
 className="text-xs font-black text-red-500"
 >
 إزالة
 </button>
 </div>
 ))}
 </div>
 )}
 </div>
 </div>
 )}
 </div>
 );
};
