// MadarGallery — MADAR / مدار (eyewear).
// "Horizontal Gallery Track + Floating Bottom Dock".
//
// Desktop: 100dvh shell, overflow hidden — telemetry bar (60px) +
// asymmetric staggered horizontal track (calc(100dvh − 156px)) +
// floating macOS-style bottom dock. Track physics are rAF LERP
// inertia (0.095), wheel intercept, click-drag with momentum and
// velocity-linked skew/parallax — CSS transitions + rAF only, no
// animation libraries. Mobile: native scroll-snap carousel + pinned
// dark dock + bottom sheets (88dvh).
//
// NEVER navigates: preview modal, photochromic simulator, Face-Fit,
// search palette, COD and cart all render in-place, preserving the
// exact gallery scroll position. COD is cash_on_delivery only —
// InstaPay / Vodafone Cash untouched. Photos come only from
// props/config (product.imageUrl) — no invented URLs, no women's
// images (pool is men/products only per repo rule).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Glasses,
  Home,
  MessageCircle,
  Minus,
  MoveHorizontal,
  Package,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Sun,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories } from '../../lib/activeCategories';
import {
  MADAR_CONFIG,
  type BundleResult,
  type MadarFaceShape,
  type MadarFrame,
  type MadarWidthFit,
} from '../templateFeatures';
import {
  CodQuickOrder,
  type CodFields,
  type CodOrder,
  type CodSubmitResult,
} from './CodQuickOrder';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface MadarGalleryProps {
  products: CustomProduct[]; // resolved 20: 8 frames first, then 12 pool watches
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile'; // explicit — NEVER matchMedia/window.innerWidth
  cart: CartItem[];
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: BundleResult;
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  onBackToHome?: () => void;
}

// 'all'/'facefit' are modes; other values are actual product
// categories derived at render (native: فوتوكروميك/طبية/شمسية).
type FilterKey = string;

type TrackItem =
  | { key: string; kind: 'intro' }
  | { key: string; kind: 'frame'; frame: MadarFrame; product: CustomProduct }
  | { key: string; kind: 'manifesto' }
  | { key: string; kind: 'watch'; product: CustomProduct };

// Preferred native order/labels only — rendered tabs derive from
// the resolved frame products (Task A).
const FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'فوتوكروميك', label: 'فوتوكروميك' },
  { id: 'طبية', label: 'طبية' },
  { id: 'شمسية', label: 'شمسية' },
];

const FACE_SHAPES: { id: MadarFaceShape; label: string; hint: string }[] = [
  { id: 'round', label: 'دائري', hint: 'إطارات زاويّة توازن الاستدارة' },
  { id: 'square', label: 'مربع', hint: 'إطارات دائرية تلطّف الزوايا' },
  { id: 'oval', label: 'بيضاوي', hint: 'معظم الإطارات تناسبه' },
];

const WIDTHS: { id: MadarWidthFit; label: string; mm: string }[] = [
  { id: 'narrow', label: 'ضيق', mm: 'حتى 130مم' },
  { id: 'medium', label: 'متوسط', mm: '131 – 140مم' },
  { id: 'wide', label: 'واسع', mm: '141مم فأكثر' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const MADAR_CSS = `
.madar-no-scrollbar::-webkit-scrollbar{display:none}
.madar-no-scrollbar{scrollbar-width:none;-ms-overflow-style:none}
.madar-card{transform:translateY(var(--ty,0px)) skewX(var(--skew,0deg));will-change:transform}
.madar-card-inner{transition:transform .35s cubic-bezier(.22,1,.36,1),box-shadow .35s cubic-bezier(.22,1,.36,1)}
@media (hover:hover) and (pointer:fine){
  .madar-card-inner:hover{transform:translateY(-6px)}
  .madar-dock-btn:hover{transform:translateY(-3px) scale(1.06)}
  .madar-mag:hover{transform:translateY(-3px) scale(1.06)}
}
.madar-photo{transform:translateX(var(--px,0px)) scale(1.12);will-change:transform}
@keyframes madar-enter{from{opacity:0;transform:translateX(-24px)}to{opacity:1;transform:translateX(0)}}
.madar-card-enter{animation:madar-enter .45s cubic-bezier(.22,1,.36,1) both}
@keyframes madar-fade-up{from{opacity:0;transform:translateY(20px) scale(.95)}to{opacity:1;transform:translateY(0) scale(1)}}
.madar-modal-panel{animation:madar-fade-up .38s cubic-bezier(.22,1,.36,1) both}
@keyframes madar-drawer-in{from{transform:translateX(-100%)}to{transform:translateX(0)}}
.madar-drawer{animation:madar-drawer-in .38s cubic-bezier(.22,1,.36,1) both}
@keyframes madar-sheet-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
.madar-sheet-m{animation:madar-sheet-up .38s cubic-bezier(.22,1,.36,1) both}
@keyframes madar-pulse{0%{transform:scale(1)}40%{transform:scale(1.14)}100%{transform:scale(1)}}
.madar-pulse{animation:madar-pulse .5s ease}
@keyframes madar-hint{0%,100%{transform:translateX(0)}50%{transform:translateX(-6px)}}
.madar-hint{animation:madar-hint 1.6s ease-in-out infinite}
@keyframes madar-fade-in{from{opacity:0}to{opacity:1}}
.madar-fade-in{animation:madar-fade-in .3s ease both}
.madar-dock-capsule{transition:left .38s cubic-bezier(.22,1,.36,1),width .38s cubic-bezier(.22,1,.36,1)}
.madar-m-card{transition:transform .35s cubic-bezier(.22,1,.36,1),box-shadow .35s cubic-bezier(.22,1,.36,1)}
@media (prefers-reduced-motion: reduce){
  .madar-card-enter,.madar-modal-panel,.madar-drawer,.madar-sheet-m,.madar-pulse,.madar-hint,.madar-fade-in{animation:none !important}
  .madar-card-inner,.madar-m-card{transition:none}
}
`;

export const MadarGallery: React.FC<MadarGalleryProps> = ({
  products,
  currency,
  formatPrice,
  layout,
  cart,
  onAddToCart,
  onUpdateQty,
  onRemoveFromCart,
  bundleResult,
  cartSubtotal,
  shippingFee,
  grandTotal,
  freeShipThreshold,
  onCodSubmit,
  storeName,
  onBackToHome,
}) => {
  const { st } = useStoreLanguage();
  const { whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const isMobile = layout === 'mobile';
  const violet = '#7C3AED';
  const shipThreshold = freeShipThreshold ?? MADAR_CONFIG.freeShipThreshold;

  // ---- data -------------------------------------------------------------
  const frameEntries = useMemo(
    () =>
      MADAR_CONFIG.frames
        .map((frame) => ({
          frame,
          product: products.find((p) => p.id === frame.productId),
        }))
        .filter(
          (e): e is { frame: MadarFrame; product: CustomProduct } =>
            Boolean(e.product),
        ),
    [products],
  );
  const watches = useMemo(
    () =>
      products.filter(
        (p) => !MADAR_CONFIG.frames.some((f) => f.productId === p.id),
      ),
    [products],
  );

  // ---- state ------------------------------------------------------------
  const [filter, setFilter] = useState<FilterKey>('all');
  const { tabs: filterTabs, active: derivedFilter } = useMemo(
    () =>
      deriveActiveCategories(
        frameEntries.map((entry) => entry.product),
        {
          allLabel: 'all',
          selected: filter === 'facefit' ? 'all' : filter,
          preferredOrder: FILTERS.map((f) => f.id),
        },
      ),
    [frameEntries, filter],
  );
  const activeFilter = filter === 'facefit' ? 'facefit' : derivedFilter;
  // Memoized: the capsule-measure effect depends on this array;
  // a fresh array per render + setCapsule in that effect looped
  // renders forever and froze the whole gallery page whenever
  // the Madar cover mounted (desktop watches category).
  const filterTabDefs = useMemo(
    () =>
      filterTabs.map((id) => ({
        id,
        label:
          FILTERS.find((f) => f.id === id)?.label ??
          (id === 'all' ? 'الكل' : id),
      })),
    [filterTabs],
  );
  const [enterTick, setEnterTick] = useState(0);
  const [activeIdx, setActiveIdx] = useState(1); // desktop: nearest focal card
  const [mobileActive, setMobileActive] = useState(1);
  const [preview, setPreview] = useState<CustomProduct | null>(null);
  const [uv, setUv] = useState(0);
  const [lensIdx, setLensIdx] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [faceFitOpen, setFaceFitOpen] = useState(false);
  const [faceStep, setFaceStep] = useState<1 | 2 | 3>(1);
  const [faceShape, setFaceShape] = useState<MadarFaceShape | null>(null);
  const [faceWidth, setFaceWidth] = useState<MadarWidthFit | null>(null);
  const [faceIds, setFaceIds] = useState<string[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartPulse, setCartPulse] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [capsule, setCapsule] = useState({ x: 0, w: 0 });

  // ---- refs -------------------------------------------------------------
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const filterWrapRef = useRef<HTMLDivElement>(null);
  const filterBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const mobileItemRefs = useRef<(HTMLElement | null)[]>([]);
  const codFormRef = useRef<HTMLDivElement>(null);
  const curX = useRef(0);
  const tgtX = useRef(0);
  const prevX = useRef(0);
  const velSmooth = useRef(0);
  const needsMeasure = useRef(true);
  const activeIdxRef = useRef(1);
  const movedRef = useRef(false);
  const dragRef = useRef({
    down: false,
    startX: 0,
    startTgt: 0,
    lastX: 0,
    lastT: 0,
    vel: 0,
  });

  const cartCount = useMemo(
    () => cart.reduce((s, l) => s + l.quantity, 0),
    [cart],
  );
  const careKitInCart = cart.some((l) => l.id === MADAR_CONFIG.careKit.id);

  // ---- track items ------------------------------------------------------
  const items = useMemo<TrackItem[]>(() => {
    const frames =
      activeFilter === 'all'
        ? frameEntries
        : activeFilter === 'facefit'
          ? frameEntries.filter((e) => faceIds.includes(e.frame.productId))
          : frameEntries.filter((e) => e.product.category === activeFilter);
    const list: TrackItem[] = [{ key: 'intro', kind: 'intro' }];
    frames.forEach((e) =>
      list.push({
        key: e.frame.productId,
        kind: 'frame',
        frame: e.frame,
        product: e.product,
      }),
    );
    list.push({ key: 'manifesto', kind: 'manifesto' });
    if (activeFilter === 'all') {
      watches.forEach((w) =>
        list.push({ key: w.id, kind: 'watch', product: w }),
      );
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFilter, frameEntries, watches, faceIds]);

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const activeItem = items[Math.min(activeIdx, items.length - 1)];
  const activeFrame =
    activeItem && activeItem.kind === 'frame' ? activeItem.frame : null;
  const telemetryIndex = activeFrame
    ? `${activeFrame.index} / 08`
    : `${pad2(Math.min(activeIdx, items.length - 1) + 1)} / ${pad2(items.length)}`;
  const telemetryCat = activeFrame ? activeFrame.category : 'المعرض';

  const faceMatches = useMemo(
    () =>
      frameEntries.filter(
        (e) =>
          (!faceShape || e.frame.faceShapes.includes(faceShape)) &&
          (!faceWidth || e.frame.widthFit === faceWidth),
      ),
    [faceShape, faceWidth, frameEntries],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    const shapeHit = (f: MadarFrame) =>
      FACE_SHAPES.some(
        (s) =>
          f.faceShapes.includes(s.id) &&
          (s.label.includes(searchQuery.trim()) ||
            q.includes(s.label.toLowerCase())),
      );
    return products
      .filter((p) => {
        const f = MADAR_CONFIG.frames.find((fr) => fr.productId === p.id);
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (f &&
            (f.nameEn.toLowerCase().includes(q) ||
              f.weight.toLowerCase().includes(q) ||
              shapeHit(f)))
        );
      })
      .slice(0, 8);
  }, [searchQuery, products]);

  // ---- helpers ----------------------------------------------------------
  const maxScroll = () => {
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!track || !stage) return 0;
    // Layout widths only: rect.width is transform-scaled in preview
    // frames, clientWidth is not — mixing them shrank the scroll
    // range by the frame scale (2026-12-14 independence audit).
    return Math.max(0, track.offsetWidth - stage.clientWidth);
  };

  const scrollToItem = useCallback((i: number) => {
    const el = itemRefs.current[i];
    const stage = stageRef.current;
    if (!el || !stage) return;
    const stageRect = stage.getBoundingClientRect();
    const scale = stage.clientWidth > 0 ? stageRect.width / stage.clientWidth : 1;
    const stageCenter = stageRect.left + stageRect.width / 2;
    const itemCenter =
      el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2;
    tgtX.current = clamp(
      (itemCenter - stageCenter) / (scale || 1) + curX.current,
      0,
      maxScroll(),
    );
    needsMeasure.current = true;
  }, []);

  const applyFilter = (f: FilterKey) => {
    setFilter(f);
    setEnterTick((t) => t + 1);
    curX.current = 0;
    tgtX.current = 0;
    prevX.current = 0;
    needsMeasure.current = true;
    setActiveIdx(1);
    activeIdxRef.current = 1;
    setMobileActive(1);
    mobileScrollRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
  };

  const openPreview = (p: CustomProduct) => {
    setPreview(p);
    setUv(0);
    setLensIdx(0);
    setSearchOpen(false);
  };

  const previewFrame = preview
    ? MADAR_CONFIG.frames.find((f) => f.productId === preview.id)
    : undefined;

  // ---- desktop rAF physics loop -----------------------------------------
  useEffect(() => {
    if (isMobile) return;
    let raf = 0;
    let lastT = performance.now();
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dtMs = Math.max(1, now - lastT);
      lastT = now;
      const max = maxScroll();
      tgtX.current = clamp(tgtX.current, 0, max);
      const diff = tgtX.current - curX.current;
      if (reduced) curX.current = tgtX.current;
      else curX.current += diff * 0.095;
      if (Math.abs(diff) < 0.1) curX.current = tgtX.current;
      const dx = curX.current - prevX.current;
      prevX.current = curX.current;
      // velocity in px/sec -> skew clamp(velocity * -0.015, -3.5, 3.5)
      const v = (dx / dtMs) * 1000;
      velSmooth.current = velSmooth.current * 0.85 + v * 0.15;
      const skew = clamp(velSmooth.current * -0.015, -3.5, 3.5);
      const track = trackRef.current;
      const stage = stageRef.current;
      if (track) {
        track.style.transform = `translateX(${-curX.current}px)`;
        track.style.setProperty('--skew', `${skew.toFixed(2)}deg`);
      }
      if (progressRef.current) {
        const p = max > 0 ? curX.current / max : 0;
        progressRef.current.style.transform = `scaleX(${(0.12 + 0.88 * p).toFixed(3)})`;
      }
      // focal detection + per-card parallax (only while moving / dirty)
      if (stage && (needsMeasure.current || Math.abs(dx) > 0.5)) {
        needsMeasure.current = Math.abs(dx) > 0.5;
        const rect = stage.getBoundingClientRect();
        const center = rect.left + rect.width / 2;
        let best = activeIdxRef.current;
        let bestD = Infinity;
        itemRefs.current.forEach((el, i) => {
          if (!el) return;
          const r = el.getBoundingClientRect();
          const c = r.left + r.width / 2;
          const d = Math.abs(c - center);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
          const off = clamp((c - center) / Math.max(1, rect.width), -1, 1);
          el.style.setProperty('--px', `${(off * 18).toFixed(1)}px`);
        });
        if (best !== activeIdxRef.current) {
          activeIdxRef.current = best;
          setActiveIdx(best);
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile]);

  // ---- wheel intercept (native, passive:false) --------------------------
  useEffect(() => {
    if (isMobile) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dominant =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : e.deltaY;
      tgtX.current += dominant;
      needsMeasure.current = true;
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [isMobile]);

  // ---- drag with momentum -----------------------------------------------
  useEffect(() => {
    if (isMobile) return;
    const stage = stageRef.current;
    if (!stage) return;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, a, input, select, textarea'))
        return;
      dragRef.current = {
        down: true,
        startX: e.clientX,
        startTgt: tgtX.current,
        lastX: e.clientX,
        lastT: performance.now(),
        vel: 0,
      };
      movedRef.current = false;
      setDragging(true);
      stage.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d.down) return;
      const dx = e.clientX - d.startX;
      if (Math.abs(dx) > 6) movedRef.current = true;
      const now = performance.now();
      const dt = Math.max(1, now - d.lastT);
      d.vel = (e.clientX - d.lastX) / dt; // px/ms
      d.lastX = e.clientX;
      d.lastT = now;
      tgtX.current = d.startTgt - dx; // drag left (dx<0) advances the track
      needsMeasure.current = true;
    };
    const up = () => {
      const d = dragRef.current;
      if (!d.down) return;
      d.down = false;
      setDragging(false);
      if (movedRef.current) {
        // release velocity projects the target (rubber-band via clamp in tick)
        tgtX.current += clamp(d.vel * 180, -600, 600);
      }
    };
    const clickCapture = (e: MouseEvent) => {
      if (movedRef.current) {
        e.preventDefault();
        e.stopPropagation();
        movedRef.current = false;
      }
    };
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('click', clickCapture, true);
    return () => {
      stage.removeEventListener('pointerdown', down);
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerup', up);
      stage.removeEventListener('pointercancel', up);
      stage.removeEventListener('click', clickCapture, true);
    };
  }, [isMobile]);

  // ---- keyboard ---------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (searchOpen) setSearchOpen(false);
        else if (faceFitOpen) setFaceFitOpen(false);
        else if (cartOpen) setCartOpen(false);
        else if (preview) setPreview(null);
        return;
      }
      if (isMobile || preview || cartOpen || searchOpen || faceFitOpen) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        scrollToItem(Math.min(activeIdx + 1, itemsRef.current.length - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        scrollToItem(Math.max(activeIdx - 1, 0));
      } else if (e.key === 'Home') {
        e.preventDefault();
        tgtX.current = 0;
        needsMeasure.current = true;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMobile, preview, cartOpen, searchOpen, faceFitOpen, activeIdx, scrollToItem]);

  // ---- dock capsule measurement -----------------------------------------
  useEffect(() => {
    const measure = () => {
      const wrap = filterWrapRef.current;
      const idx = filterTabDefs.findIndex((f) => f.id === (activeFilter === 'facefit' ? 'all' : activeFilter));
      const btn = filterBtnRefs.current[idx >= 0 ? idx : 0];
      if (!wrap || !btn) return;
      const wr = wrap.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const next = { x: br.left - wr.left, w: br.width };
      setCapsule((prev) =>
        prev.x === next.x && prev.w === next.w ? prev : next,
      );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeFilter, filterTabDefs, isMobile]);

  // ---- cart pulse -------------------------------------------------------
  const prevCountRef = useRef(cartCount);
  useEffect(() => {
    if (cartCount > prevCountRef.current) {
      setCartPulse(true);
      const t = window.setTimeout(() => setCartPulse(false), 600);
      prevCountRef.current = cartCount;
      return () => window.clearTimeout(t);
    }
    prevCountRef.current = cartCount;
  }, [cartCount]);

  // ---- mobile carousel active -------------------------------------------
  const onMobileScroll = () => {
    const el = mobileScrollRef.current;
    if (!el) return;
    const center = el.getBoundingClientRect().left + el.clientWidth / 2;
    let best = 0;
    let bestD = Infinity;
    mobileItemRefs.current.forEach((node, i) => {
      if (!node) return;
      const r = node.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - center);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best !== mobileActive) setMobileActive(best);
  };

  const scrollMobileTo = (i: number) => {
    mobileItemRefs.current[i]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  };

  // ---- shared bits ------------------------------------------------------
  const fmt = (n: number) => formatPrice(n);

  const silhouette = (i: number): { w: number; h: number; ty: string } => {
    // 3 alternating silhouettes across the 8 frames
    if (i % 3 === 0) return { w: 370, h: 540, ty: '-14px' }; // tall-elevated
    if (i % 3 === 1) return { w: 310, h: 410, ty: '28px' }; // medium-lower
    return { w: 440, h: 450, ty: '-4px' }; // wide-editorial
  };

  const frameCardBody = (product: CustomProduct, frame?: MadarFrame) => (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-black text-[17px] leading-snug truncate" dir="auto">
            {product.name}
          </h3>
          {frame && (
            <p className="text-[11px] font-black tracking-[0.2em] opacity-50" dir="ltr">
              {frame.nameEn} · {frame.index}
            </p>
          )}
        </div>
        <span className="shrink-0 text-[11px] font-black px-2 py-1 rounded-full bg-black/[0.05]">
          {product.category}
        </span>
      </div>
      <p className="text-xs font-bold opacity-60 leading-relaxed line-clamp-2 mt-1">
        {product.description ?? ''}
      </p>
      <div className="flex items-center justify-between mt-3">
        <span className="font-black text-lg">
          <CountUp value={product.price} format={fmt} />
        </span>
        {product.rating ? (
          <span className="flex items-center gap-1 text-xs font-black">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            {product.rating}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => openPreview(product)}
        className="mt-3 w-full py-3 rounded-full text-white font-black text-sm transition-transform active:scale-[0.97]"
        style={{ backgroundColor: violet, color: '#fff' }}
      >
        معاينة وطلب
      </button>
    </>
  );

  const renderFrameMedia = (
    product: CustomProduct,
    frame: MadarFrame,
    wide: boolean,
    isActive: boolean,
  ) => {
    const badge = product.badge;
    if (wide) {
      // wide-editorial: split studio + macro hinge detail — same photo,
      // different object-position/crop for the macro half (no extra photos).
      return (
        <div className="flex h-full w-full overflow-hidden">
          <div className="relative w-[58%] h-full overflow-hidden">
            <SmartStoreImage
              src={product.imageUrl}
              alt={product.name}
              className="madar-photo w-full h-full object-cover"
              style={{ objectPosition: '50% 30%' }}
              loading="lazy"
            />
          </div>
          <div className="relative w-[42%] h-full overflow-hidden bg-[#EDEDEA]">
            <SmartStoreImage
              src={product.imageUrl}
              alt=""
              aria-hidden
              className="madar-photo w-full h-full object-cover"
              style={{ objectPosition: '85% 15%', transform: 'scale(1.9)' }}
              loading="lazy"
            />
            <span className="absolute bottom-2 inset-x-2 text-center text-[10px] font-black bg-white/85 backdrop-blur px-2 py-1 rounded-full">
              تفصيلة المفصلة
            </span>
          </div>
          {badge && (
            <span
              className="absolute top-3 inset-inline-start-3 px-2.5 py-1 rounded-full text-[11px] font-black text-white"
              style={{ backgroundColor: violet }}
            >
              {badge}
            </span>
          )}
          <span className="absolute top-3 inset-inline-end-3 px-2 py-1 rounded-full bg-white/85 backdrop-blur text-[11px] font-black">
            {frame.index}
          </span>
          <span className="absolute bottom-2 inset-inline-start-3 px-2.5 py-1 rounded-full bg-black/60 text-white backdrop-blur text-[11px] font-black">
            {frame.weight} • {frame.size}
          </span>
          {isActive && (
            <span className="absolute inset-0 rounded-[20px] pointer-events-none border-2" style={{ borderColor: violet }} />
          )}
        </div>
      );
    }
    return (
      <div className="relative h-full w-full overflow-hidden">
        <SmartStoreImage
          src={product.imageUrl}
          alt={product.name}
          className="madar-photo w-full h-full object-cover"
          loading="lazy"
        />
        {badge && (
          <span
            className="absolute top-3 inset-inline-start-3 px-2.5 py-1 rounded-full text-[11px] font-black text-white"
            style={{ backgroundColor: violet }}
          >
            {badge}
          </span>
        )}
        <span className="absolute top-3 inset-inline-end-3 px-2 py-1 rounded-full bg-white/85 backdrop-blur text-[11px] font-black">
          {frame.index}
        </span>
        <span className="absolute bottom-2 inset-x-3 text-center px-2.5 py-1 rounded-full bg-black/60 text-white backdrop-blur text-[11px] font-black">
          {frame.weight} • {frame.size}
        </span>
        {isActive && (
          <span className="absolute inset-0 rounded-[20px] pointer-events-none border-2" style={{ borderColor: violet }} />
        )}
      </div>
    );
  };

  const renderTrackCard = (item: TrackItem, i: number) => {
    const enterCls = enterTick > 0 ? 'madar-card-enter' : '';
    const enterStyle =
      enterTick > 0 ? { animationDelay: `${i * 45}ms` } : undefined;
    const setRef = (el: HTMLElement | null) => {
      itemRefs.current[i] = el;
    };
    if (item.kind === 'intro') {
      return (
        <article
          key={`${enterTick}-${item.key}`}
          ref={setRef}
          className={`madar-card shrink-0 ${enterCls}`}
          style={{ width: 340, height: 520, ...enterStyle, '--ty': '0px' } as React.CSSProperties}
        >
          <div className="madar-card-inner w-full h-full bg-white rounded-[20px] border border-[#E4E4E7] p-6 flex flex-col justify-between">
            <div>
              <span
                className="inline-block px-3 py-1.5 rounded-full text-[11px] font-black"
                style={{ backgroundColor: 'rgba(124,58,237,0.10)', color: violet }}
              >
                كوليكشن 2026 • عدسات فوتوكروميك
              </span>
              <h2 className="font-black text-[34px] leading-[1.15] mt-4">
                نظّارتك
                <br />
                بزاوية مختلفة
              </h2>
              <p className="text-sm font-bold opacity-60 leading-relaxed mt-3">
                ثمانية إطارات، كل واحد له شخصية. مرّر على المعرض، جرّب
                العدسة تحت الشمس، واطلب والدفع عند الاستلام.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => scrollToItem(1)}
                className="w-full py-3.5 rounded-full text-white font-black text-sm transition-transform active:scale-[0.97]"
                style={{ backgroundColor: violet }}
              >
                ابدأ التصفح
              </button>
              <p className="flex items-center justify-center gap-2 text-[11px] font-black opacity-50 mt-3">
                <MoveHorizontal className="w-4 h-4 madar-hint" />
                مرّر أو اسحب للتصفح
              </p>
            </div>
          </div>
        </article>
      );
    }
    if (item.kind === 'manifesto') {
      return (
        <article
          key={`${enterTick}-${item.key}`}
          ref={setRef}
          className={`madar-card shrink-0 ${enterCls}`}
          style={{ width: 380, height: 520, ...enterStyle, '--ty': '0px' } as React.CSSProperties}
        >
          <div className="madar-card-inner w-full h-full bg-[#171719] text-white rounded-[20px] p-6 flex flex-col justify-between">
            <div>
              <p className="font-black text-[26px] leading-snug">
                نظارة تُلبس،
                <br />
                لا تُحفَظ في علبة.
              </p>
              <p className="text-sm font-bold opacity-60 leading-relaxed mt-3">
                كل إطار من مدار مصمم ليعيش معك كل يوم — خفيف، ثابت،
                وعدساته تتكيف مع نور الشمس.
              </p>
              <div className="flex items-center gap-2 mt-4">
                <span className="flex items-center gap-1 text-sm font-black">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  {MADAR_CONFIG.rating}
                </span>
                <span className="text-xs font-bold opacity-60">
                  من +{MADAR_CONFIG.reviewsCount} عميل
                </span>
              </div>
              <p className="flex items-center gap-2 text-xs font-black mt-4">
                <ShieldCheck className="w-4 h-4" style={{ color: '#A78BFA' }} />
                ضمان 30 يوماً على العدسات الطبية
              </p>
            </div>
            <div className="space-y-2">
              <a
                href={whatsappHref()}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 w-full py-3 rounded-full font-black text-sm bg-white text-[#171719] transition-transform active:scale-[0.97]"
              >
                <MessageCircle className="w-4 h-4" />
                استشارة أخصائي بصريات عبر واتساب
              </a>
              <div className="flex items-center justify-center gap-4 text-[11px] font-black opacity-60 pt-1">
                <button type="button" onClick={() => onBackToHome?.()}>
                  الرئيسية
                </button>
                <button type="button" onClick={() => applyFilter('all')}>
                  كل الإطارات
                </button>
                <button type="button" onClick={() => setCartOpen(true)}>
                  الحقيبة
                </button>
              </div>
            </div>
          </div>
        </article>
      );
    }
    if (item.kind === 'watch') {
      const p = item.product;
      const isActive = i === activeIdx;
      return (
        <article
          key={`${enterTick}-${item.key}`}
          ref={setRef}
          className={`madar-card shrink-0 ${enterCls}`}
          style={{ width: 310, height: 410, ...enterStyle, '--ty': '28px' } as React.CSSProperties}
        >
          <div className="madar-card-inner w-full h-full bg-white rounded-[20px] border border-[#E4E4E7] overflow-hidden flex flex-col">
            <div className="relative h-[62%] overflow-hidden">
              <SmartStoreImage
                src={p.imageUrl}
                alt={p.name}
                className="madar-photo w-full h-full object-cover"
                loading="lazy"
              />
              {isActive && (
                <span className="absolute inset-0 pointer-events-none border-2" style={{ borderColor: violet }} />
              )}
            </div>
            <div className="flex-1 p-4 flex flex-col justify-between">
              {frameCardBody(p)}
            </div>
          </div>
        </article>
      );
    }
    // frame card
    const { frame, product } = item;
    const frameIdx = MADAR_CONFIG.frames.findIndex(
      (f) => f.productId === frame.productId,
    );
    const sil = silhouette(frameIdx);
    const wide = frameIdx % 3 === 2;
    const isActive = i === activeIdx;
    return (
      <article
        key={`${enterTick}-${item.key}`}
        ref={setRef}
        className={`madar-card shrink-0 ${enterCls}`}
        style={{
          width: sil.w,
          height: sil.h,
          ...enterStyle,
          '--ty': sil.ty,
        } as React.CSSProperties}
      >
        <div
          className="madar-card-inner w-full h-full bg-white rounded-[20px] border overflow-hidden flex flex-col"
          style={{
            borderColor: isActive ? violet : '#E4E4E7',
            borderWidth: isActive ? 1.5 : 1,
            boxShadow: isActive
              ? '0 0 0 1px rgba(124,58,237,0.35), 0 18px 40px -18px rgba(124,58,237,0.45)'
              : '0 10px 30px -22px rgba(0,0,0,0.35)',
          }}
        >
          <div className={`relative ${wide ? 'h-[64%]' : 'h-[62%]'} overflow-hidden shrink-0`}>
            {renderFrameMedia(product, frame, wide, isActive)}
          </div>
          <div className="flex-1 p-4 flex flex-col justify-between">
            {frameCardBody(product, frame)}
          </div>
        </div>
      </article>
    );
  };

  // ---- overlays (shared desktop + mobile) -------------------------------
  const renderPreview = () => {
    if (!preview) return null;
    const lensOptions = previewFrame
      ? previewFrame.lensTypes
      : (preview.features ?? []);
    const selectedLens = lensOptions[lensIdx] ?? '';
    const isMedical = selectedLens.includes('طبية');
    const uvLabel =
      uv === 0 ? 'فاتحة' : uv < 50 ? 'بدأت تتغمّق' : uv < 85 ? 'داكنة' : 'داكنة تماماً';
    const panel = (
      <div
        className={`bg-white text-[#121214] ${isMobile ? 'madar-sheet-m fixed inset-x-0 bottom-0 h-[88dvh] rounded-t-[24px] overflow-y-auto madar-no-scrollbar' : 'madar-modal-panel relative w-[min(88vw,1080px)] max-h-[90dvh] overflow-y-auto madar-no-scrollbar rounded-[24px]'}`}
      >
        <button
          type="button"
          onClick={() => setPreview(null)}
          aria-label={st('إغلاق')}
          className="absolute top-3 inset-inline-end-3 z-10 w-9 h-9 rounded-full bg-black/5 flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
        {/* Module 6 (Worker C): stack the detailed preview on mobile
            via the layout prop, not @[48rem]: viewport. */}
        <div className={isMobile ? 'grid grid-cols-1' : 'grid @[48rem]:grid-cols-2'}>
          {/* photo + photochromic simulator */}
          <div className="p-4 @[48rem]:p-5">
            <div className="relative rounded-[20px] overflow-hidden bg-[#EDEDEA] aspect-[4/5] max-h-[520px] w-full">
              <SmartStoreImage
                src={preview.imageUrl}
                alt={preview.name}
                className="w-full h-full object-cover"
              />
              {/* UV tint mask — GPU opacity, 120ms */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(160deg, rgba(24,8,52,0.95), rgba(8,8,28,0.85))',
                  mixBlendMode: 'multiply',
                  opacity: uv / 100,
                  transition: 'opacity 120ms linear',
                }}
              />
              <span className="absolute top-3 inset-inline-start-3 px-3 py-1.5 rounded-full bg-black/60 text-white backdrop-blur text-[11px] font-black">
                UV {uv}% — العدسة {uvLabel}
              </span>
              {previewFrame && (
                <span className="absolute bottom-3 inset-inline-start-3 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur text-[11px] font-black">
                  {previewFrame.size} • {previewFrame.weight}
                </span>
              )}
            </div>
            <div className="mt-3 rounded-2xl border border-[#E4E4E7] p-3">
              <p className="flex items-center gap-2 text-xs font-black">
                <Sun className="w-4 h-4" style={{ color: violet }} />
                محاكي فوتوكروميك — حرّك الشمس وجرّب العدسة
              </p>
              <input
                type="range"
                min={0}
                max={100}
                value={uv}
                onChange={(e) => setUv(Number(e.target.value))}
                aria-label="شدة الأشعة فوق البنفسجية"
                className="w-full mt-2"
                style={{ accentColor: violet }}
              />
              <div className="flex justify-between text-[11px] font-black opacity-50">
                <span>داخل المكتب</span>
                <span>شمس الظهيرة</span>
              </div>
            </div>
          </div>
          {/* details + lens + bundle COD */}
          <div className="p-4 @[48rem]:p-5 @[48rem]:pe-6">
            <p className="text-[11px] font-black tracking-[0.2em] opacity-50" dir="ltr">
              {previewFrame ? previewFrame.nameEn : preview.category}
            </p>
            <h3 className="font-black text-2xl leading-snug mt-1" dir="auto">
              {preview.name}
            </h3>
            <p className="text-sm font-bold opacity-60 leading-relaxed mt-1">
              {preview.description ?? ''}
            </p>
            <p className="font-black text-2xl mt-3">
              <CountUp value={preview.price} format={fmt} />
            </p>
            {lensOptions.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-black mb-2">نوع العدسة</p>
                <div className="flex flex-wrap gap-2">
                  {lensOptions.map((l, li) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLensIdx(li)}
                      className={`px-3 py-2 rounded-full text-xs font-black border transition-all ${
                        li === lensIdx ? 'text-white border-transparent' : 'border-black/15'
                      }`}
                      style={
                        li === lensIdx
                          ? { backgroundColor: violet }
                          : undefined
                      }
                    >
                      {li === lensIdx && <Check className="w-3 h-3 inline-block me-1" />}
                      {l}
                    </button>
                  ))}
                </div>
                {isMedical && (
                  <p className="text-[11px] font-bold opacity-60 mt-2">
                    عدسات طبية بمقاسك — ارفع الروشتة لاحقاً عبر واتساب بعد
                    تأكيد الطلب.
                  </p>
                )}
              </div>
            )}
            <div ref={codFormRef} className="mt-4">
              <CodQuickOrder
                lines={[
                  {
                    product: preview,
                    size: previewFrame?.size ?? '',
                    color: '',
                    qty: 1,
                    unitPrice: preview.price,
                  },
                ]}
                qtyOptions={
                  previewFrame
                    ? [{ qty: 1 }, { qty: 2, saveAmount: 595, freeShip: true }]
                    : undefined
                }
                currency={currency}
                accent={violet}
                onAccText="#fff"
                freeShippingThreshold={shipThreshold}
                onSubmit={onCodSubmit}
                onDone={() => setPreview(null)}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onAddToCart(preview, previewFrame?.size ?? '', '');
                setPreview(null);
              }}
              className="mt-3 w-full py-3 rounded-full border border-black/15 font-black text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.97]"
            >
              <ShoppingBag className="w-4 h-4" />
              أضف للحقيبة فقط
            </button>
          </div>
        </div>
        {isMobile && (
          <div className="sticky bottom-0 bg-white border-t border-black/10 p-3 flex items-center gap-3">
            <span className="font-black text-lg min-w-0 flex-1 truncate">
              <CountUp value={preview.price} format={fmt} />
            </span>
            <button
              type="button"
              onClick={() =>
                codFormRef.current?.scrollIntoView({ behavior: 'smooth' })
              }
              className="shrink-0 whitespace-nowrap px-6 py-3 rounded-full text-white font-black text-sm"
              style={{ backgroundColor: violet }}
            >
              اطلب الآن
            </button>
          </div>
        )}
      </div>
    );
    return (
      <div
        className="fixed inset-0 z-50 flex items-end @[48rem]:items-center justify-center bg-black/50 madar-fade-in"
        style={{ backdropFilter: 'blur(10px)' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setPreview(null);
        }}
      >
        {panel}
      </div>
    );
  };

  const renderFaceFit = () => {
    if (!faceFitOpen) return null;
    const panel = (
      <div
        className={`bg-white text-[#121214] ${isMobile ? 'madar-sheet-m fixed inset-x-0 bottom-0 h-[88dvh] rounded-t-[24px] overflow-y-auto madar-no-scrollbar' : 'madar-modal-panel relative w-[min(88vw,560px)] max-h-[90dvh] overflow-y-auto madar-no-scrollbar rounded-[24px]'}`}
      >
        <div className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-black text-xl flex items-center gap-2">
              <Ruler className="w-5 h-5" style={{ color: violet }} />
              مقاس الوجه
            </h3>
            <button
              type="button"
              onClick={() => setFaceFitOpen(false)}
              aria-label={st('إغلاق')}
              className="w-9 h-9 rounded-full bg-black/5 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <p className="text-xs font-bold opacity-60 mt-1">
            خطوتان ونرشّح لك الإطارات الأنسب لوجهك وعرضه بالمليمتر.
          </p>
          {/* step 1 — face shape */}
          <p className="text-xs font-black mt-5 mb-2">
            1 — شكل الوجه {faceShape && <Check className="w-3.5 h-3.5 inline-block" style={{ color: violet }} />}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {FACE_SHAPES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setFaceShape(s.id);
                  setFaceStep(2);
                }}
                className={`p-3 rounded-2xl border text-center transition-all ${
                  faceShape === s.id ? 'border-transparent text-white' : 'border-black/15'
                }`}
                style={faceShape === s.id ? { backgroundColor: violet } : undefined}
              >
                <span
                  className="block mx-auto w-8 h-8 border-2 mb-2"
                  style={{
                    borderColor: faceShape === s.id ? '#fff' : '#121214',
                    borderRadius:
                      s.id === 'round' ? '50%' : s.id === 'square' ? '6px' : '50% / 62%',
                  }}
                />
                <span className="block font-black text-sm">{s.label}</span>
                <span className="block text-[10px] font-bold opacity-70 mt-0.5 leading-snug">
                  {s.hint}
                </span>
              </button>
            ))}
          </div>
          {/* step 2 — width */}
          <p className="text-xs font-black mt-5 mb-2">
            2 — عرض الإطار الحالي بالمليمتر
          </p>
          <div className="grid grid-cols-3 gap-2">
            {WIDTHS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  setFaceWidth(w.id);
                  setFaceStep(3);
                }}
                className={`p-3 rounded-2xl border text-center transition-all ${
                  faceWidth === w.id ? 'border-transparent text-white' : 'border-black/15'
                }`}
                style={faceWidth === w.id ? { backgroundColor: violet } : undefined}
              >
                <Ruler className="w-5 h-5 mx-auto mb-1.5" />
                <span className="block font-black text-sm">{w.label}</span>
                <span className="block text-[10px] font-bold opacity-70">{w.mm}</span>
              </button>
            ))}
          </div>
          {/* step 3 — results */}
          {faceStep === 3 && (
            <div className="mt-5">
              <p className="text-xs font-black mb-2">
                3 — الإطارات المناسبة لك ({faceMatches.length})
              </p>
              {faceMatches.length === 0 ? (
                <p className="text-sm font-bold opacity-60">
                  لا توجد مطابقة دقيقة — جرّب عرضاً آخر أو شكلاً مختلفاً.
                </p>
              ) : (
                <div className="space-y-2">
                  {faceMatches.map(({ frame, product }) => (
                    <button
                      key={frame.productId}
                      type="button"
                      onClick={() => {
                        setFaceFitOpen(false);
                        openPreview(product);
                      }}
                      className="w-full flex items-center gap-3 p-2 rounded-2xl border border-black/10 text-start"
                    >
                      <SmartStoreImage slot="thumbnail"
                        src={product.imageUrl}
                        alt=""
                        className="w-12 h-12 rounded-xl object-cover shrink-0"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block font-black text-sm truncate">
                          {product.name}
                        </span>
                        <span className="block text-[11px] font-bold opacity-60">
                          {frame.size} • {frame.weight}
                        </span>
                      </span>
                      <span className="font-black text-sm shrink-0">
                        {fmt(product.price)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                disabled={faceMatches.length === 0}
                onClick={() => {
                  setFaceIds(faceMatches.map((m) => m.frame.productId));
                  setFaceFitOpen(false);
                  applyFilter('facefit');
                }}
                className="mt-4 w-full py-3.5 rounded-full text-white font-black text-sm disabled:opacity-40"
                style={{ backgroundColor: violet }}
              >
                عرض الإطارات المناسبة لي
              </button>
            </div>
          )}
        </div>
      </div>
    );
    return (
      <div
        className="fixed inset-0 z-50 flex items-end @[48rem]:items-center justify-center bg-black/50 madar-fade-in"
        style={{ backdropFilter: 'blur(10px)' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setFaceFitOpen(false);
        }}
      >
        {panel}
      </div>
    );
  };

  const renderSearch = () => {
    if (!searchOpen) return null;
    return (
      <div
        className="fixed inset-0 z-50 bg-black/50 madar-fade-in"
        style={{ backdropFilter: 'blur(10px)' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSearchOpen(false);
        }}
      >
        <div
          className={`madar-modal-panel bg-white text-[#121214] mx-auto mt-[10vh] w-[min(92vw,560px)] rounded-[24px] overflow-hidden ${isMobile ? '' : ''}`}
        >
          <div className="flex items-center gap-2 p-4 border-b border-black/10">
            <Search className="w-5 h-5 opacity-50 shrink-0" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الإطار أو الوزن أو شكل الوجه..."
              className="flex-1 bg-transparent outline-none font-bold text-base min-w-0"
            />
            <kbd className="hidden @[48rem]:block text-[10px] font-black bg-black/5 rounded-md px-1.5 py-0.5">
              ESC
            </kbd>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label={st('إغلاق')}
              className="w-8 h-8 rounded-full bg-black/5 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="max-h-[50vh] overflow-y-auto madar-no-scrollbar p-2">
            {searchResults.length === 0 && (
              <p className="text-sm font-bold opacity-60 text-center py-6">
                لا نتائج مطابقة — جرّب اسماً آخر.
              </p>
            )}
            {searchResults.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openPreview(p)}
                className="w-full flex items-center gap-3 p-2 rounded-2xl hover:bg-black/[0.04] text-start"
              >
                <SmartStoreImage slot="thumbnail"
                  src={p.imageUrl}
                  alt=""
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
                <span className="flex-1 min-w-0">
                  <span className="block font-black text-sm truncate">{p.name}</span>
                  <span className="block text-[11px] font-bold opacity-60">
                    {p.category}
                  </span>
                </span>
                <span className="font-black text-sm shrink-0">{fmt(p.price)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderCart = () => {
    if (!cartOpen) return null;
    const remaining = Math.max(0, shipThreshold - cartSubtotal);
    const progress = clamp(cartSubtotal / shipThreshold, 0, 1);
    const freeShip = bundleResult.freeShipping === true || cartSubtotal >= shipThreshold;
    const codLines = bundleResult.lines.map((l) => ({
      product: l as CustomProduct,
      size: l.selectedSize ?? '',
      color: l.selectedColor ?? '',
      qty: l.quantity,
      unitPrice: l.price,
    }));
    const panel = (
      <div
        className={`bg-white text-[#121214] flex flex-col ${
          isMobile
            ? 'madar-sheet-m fixed inset-x-0 bottom-0 h-[88dvh] rounded-t-[24px]'
            : 'madar-drawer fixed top-0 bottom-0 w-[420px] max-w-[100vw] shadow-2xl'
        }`}
        style={isMobile ? undefined : { insetInlineEnd: 0 }}
      >
        <div className="flex items-center justify-between p-4 border-b border-black/10 shrink-0">
          <h3 className="font-black text-lg flex items-center gap-2">
            <ShoppingBag className="w-5 h-5" style={{ color: violet }} />
            الحقيبة [{pad2(cartCount)}]
          </h3>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label={st('إغلاق')}
            className="w-9 h-9 rounded-full bg-black/5 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto madar-no-scrollbar p-4 space-y-3">
          {/* free-shipping progress */}
          <div className="rounded-2xl border border-[#E4E4E7] p-3">
            <p className="flex items-center gap-2 text-xs font-black">
              <Truck className="w-4 h-4" style={{ color: violet }} />
              {remaining > 0
                ? `أضف ${fmt(remaining)} واحصل على شحن مجاني`
                : 'مبروك — شحنك مجاني'}
            </p>
            <div className="h-2 rounded-full bg-black/10 mt-2 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${progress * 100}%`, backgroundColor: violet }}
              />
            </div>
          </div>
          {cart.length === 0 && (
            <p className="text-sm font-bold opacity-60 text-center py-8">
              حقيبتك فارغة — تصفّح المعرض وأضف إطارك الأول.
            </p>
          )}
          {cart.map((line, idx) => (
            <div
              key={`${line.id}-${idx}`}
              className="flex gap-3 p-2 rounded-2xl border border-black/10"
            >
              <SmartStoreImage slot="thumbnail"
                src={line.imageUrl}
                alt=""
                className="w-16 h-16 rounded-xl object-cover shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="font-black text-sm truncate">{line.name}</p>
                <p className="text-[11px] font-bold opacity-60">
                  {fmt(line.price)}
                  {line.selectedSize ? ` • ${line.selectedSize}` : ''}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => onUpdateQty(idx, -1)}
                    aria-label="تقليل الكمية"
                    className="w-7 h-7 rounded-full border border-black/15 flex items-center justify-center"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-black text-sm w-5 text-center">
                    {line.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateQty(idx, 1)}
                    aria-label="زيادة الكمية"
                    className="w-7 h-7 rounded-full border border-black/15 flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveFromCart(idx)}
                    aria-label="حذف"
                    className="w-7 h-7 rounded-full flex items-center justify-center text-red-600 ms-auto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <span className="font-black text-sm shrink-0">
                {fmt(line.price * line.quantity)}
              </span>
            </div>
          ))}
          {/* 1-click upsell */}
          {!careKitInCart && (
            <button
              type="button"
              onClick={() => onAddToCart(MADAR_CONFIG.careKit)}
              className="w-full flex items-center gap-3 p-3 rounded-2xl border-2 border-dashed text-start"
              style={{ borderColor: 'rgba(124,58,237,0.4)' }}
            >
              <span
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'rgba(124,58,237,0.10)' }}
              >
                <Package className="w-5 h-5" style={{ color: violet }} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-black text-sm">
                  أضف {MADAR_CONFIG.careKit.name}
                </span>
                <span className="block text-[11px] font-bold opacity-60">
                  منظف عدسات + قماش مايكروفايبر + جراب صلب
                </span>
              </span>
              <span className="font-black text-sm shrink-0">
                + {fmt(MADAR_CONFIG.careKit.price)}
              </span>
            </button>
          )}
          {/* totals */}
          {cart.length > 0 && (
            <div className="rounded-2xl border border-[#E4E4E7] p-3 space-y-1.5 text-sm font-bold">
              <div className="flex justify-between">
                <span className="opacity-60">المجموع الفرعي</span>
                <span>{fmt(cartSubtotal)}</span>
              </div>
              {bundleResult.applied && bundleResult.discount > 0 && (
                <div className="flex justify-between" style={{ color: violet }}>
                  <span>{bundleResult.label ?? 'خصم الباقة'}</span>
                  <span>− {fmt(bundleResult.discount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="opacity-60">الشحن</span>
                <span>{shippingFee === 0 ? 'مجاني' : fmt(shippingFee)}</span>
              </div>
              <div className="flex justify-between font-black text-base border-t border-black/10 pt-2">
                <span>الإجمالي</span>
                <span>
                  <CountUp value={grandTotal} format={fmt} />
                </span>
              </div>
            </div>
          )}
          {/* direct COD checkout */}
          {cart.length > 0 && (
            <CodQuickOrder
              lines={codLines}
              currency={currency}
              accent={violet}
              onAccText="#fff"
              freeShippingThreshold={freeShip ? 1 : shipThreshold}
              totalOverride={cartSubtotal}
              discountNote={bundleResult.label}
              onSubmit={onCodSubmit}
              onDone={() => setCartOpen(false)}
            />
          )}
        </div>
      </div>
    );
    return (
      <div
        className="fixed inset-0 z-50 bg-black/50 madar-fade-in"
        onClick={(e) => {
          if (e.target === e.currentTarget) setCartOpen(false);
        }}
      >
        {panel}
      </div>
    );
  };

  // ---- dock (shared) ----------------------------------------------------
  const dockSpotlight = (e: React.MouseEvent<HTMLElement>) => {
    if (!window.matchMedia('(pointer:fine)').matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  };

  const renderDock = () => (
    <nav
      className="madar-dock fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-2 py-2 rounded-full max-w-[calc(100vw-32px)] overflow-x-auto madar-no-scrollbar"
      style={{
        background:
          'radial-gradient(140px circle at var(--mx,50%) 50%, rgba(124,58,237,0.35), transparent 70%), rgba(23,23,25,0.90)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        boxShadow: '0 18px 44px -12px rgba(0,0,0,0.55)',
        color: '#fff',
      }}
      onMouseMove={dockSpotlight}
      aria-label="شريط مدار"
    >
      <div ref={filterWrapRef} className="relative flex items-center shrink-0">
        <span
          className="madar-dock-capsule absolute top-0 bottom-0 bg-white rounded-full"
          style={{ left: capsule.x, width: capsule.w || 0 }}
          aria-hidden
        />
        {filterTabDefs.map((f, i) => {
          const isActive =
            activeFilter === f.id || (activeFilter === 'facefit' && f.id === 'all');
          return (
            <button
              key={f.id}
              ref={(el) => {
                filterBtnRefs.current[i] = el;
              }}
              type="button"
              onClick={() => applyFilter(f.id)}
              className={`madar-dock-btn relative z-10 px-3.5 py-2 rounded-full text-xs font-black whitespace-nowrap transition-colors ${
                isActive ? 'text-[#171719]' : 'text-white/80'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>
      <span className="w-px h-[22px] bg-white/20 shrink-0" aria-hidden />
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        aria-label={st('بحث (Cmd+K)')}
        className="madar-dock-btn madar-mag w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform"
        style={{ backgroundColor: 'rgba(255,255,255,0.10)' }}
      >
        <Search className="w-[18px] h-[18px]" />
      </button>
      <button
        type="button"
        onClick={() => {
          setFaceStep(1);
          setFaceFitOpen(true);
        }}
        className="madar-dock-btn madar-mag flex items-center gap-1.5 px-3.5 h-10 rounded-full text-xs font-black whitespace-nowrap shrink-0 transition-transform"
        style={{ backgroundColor: 'rgba(255,255,255,0.10)' }}
      >
        <Ruler className="w-4 h-4" />
        مقاس الوجه
      </button>
      <span className="w-px h-[22px] bg-white/20 shrink-0" aria-hidden />
      <button
        type="button"
        onClick={() => setCartOpen(true)}
        className={`madar-dock-btn flex items-center gap-2 ps-4 pe-3 h-10 rounded-full text-xs font-black whitespace-nowrap shrink-0 transition-transform ${
          cartPulse ? 'madar-pulse' : ''
        }`}
        style={{ backgroundColor: violet, color: '#fff' }}
      >
        <ShoppingBag className="w-4 h-4" />
        الحقيبة [{pad2(cartCount)}]
      </button>
      {filter === 'facefit' && (
        <button
          type="button"
          onClick={() => applyFilter('all')}
          className="madar-dock-btn flex items-center gap-1 px-3 h-10 rounded-full text-xs font-black whitespace-nowrap shrink-0"
          style={{ backgroundColor: 'rgba(255,255,255,0.10)' }}
        >
          مناسبة لي
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </nav>
  );

  // ---- empty guard ------------------------------------------------------
  if (frameEntries.length === 0 && watches.length === 0) {
    return (
      <div
        dir="rtl"
        className="min-h-[60vh] flex items-center justify-center bg-[#F5F5F3] text-[#121214] p-6 text-center"
      >
        <style>{MADAR_CSS}</style>
        <p className="font-black">لا توجد منتجات في معرض مدار بعد.</p>
      </div>
    );
  }

  // =======================================================================
  // MOBILE
  // =======================================================================
  if (isMobile) {
    const mActiveItem = items[Math.min(mobileActive, items.length - 1)];
    const mFrame =
      mActiveItem && mActiveItem.kind === 'frame' ? mActiveItem.frame : null;
    const mIndex = mFrame
      ? `${mFrame.index} / 08`
      : `${pad2(Math.min(mobileActive, items.length - 1) + 1)} / ${pad2(items.length)}`;
    return (
      <div
        dir="rtl"
        className="@container min-h-[100dvh] bg-[#F5F5F3] text-[#121214] overflow-x-hidden pb-24"
      >
        <style>{MADAR_CSS}</style>
        {/* sticky 52px header */}
        <header className="sticky top-0 z-30 h-[52px] bg-[#F5F5F3]/95 backdrop-blur flex items-center justify-between px-4 border-b border-black/5">
          <MerchantLogoMark size={34} />
          <span className="font-black text-lg tracking-tight" data-paradigm-wordmark>
            مدار <span className="opacity-40 text-sm" dir="ltr">// MADAR</span>
          </span>
          <span className="text-xs font-black tabular-nums" dir="ltr">
            {mIndex}
          </span>
        </header>
        {/* editorial header */}
        <div className="px-4 pt-4">
          <span
            className="inline-block px-3 py-1.5 rounded-full text-[11px] font-black"
            style={{ backgroundColor: 'rgba(124,58,237,0.10)', color: violet }}
          >
            كوليكشن 2026 • عدسات فوتوكروميك
          </span>
          <h2 className="font-black text-[30px] leading-tight mt-2">
            نظّارتك بزاوية مختلفة
          </h2>
          <p className="flex items-center gap-2 text-xs font-bold opacity-60 mt-1">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            {MADAR_CONFIG.rating} من +{MADAR_CONFIG.reviewsCount} عميل • الدفع
            عند الاستلام
          </p>
        </div>
        {/* swipeable category pills */}
        <div className="flex gap-2 overflow-x-auto madar-no-scrollbar px-4 mt-4 pb-1">
          {filterTabDefs.map((f) => {
            const isActive =
              activeFilter === f.id || (activeFilter === 'facefit' && f.id === 'all');
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => applyFilter(f.id)}
                className={`px-4 py-2 rounded-full text-xs font-black whitespace-nowrap border transition-all ${
                  isActive ? 'text-white border-transparent' : 'border-black/15 bg-white'
                }`}
                style={isActive ? { backgroundColor: '#171719' } : undefined}
              >
                {f.label}
              </button>
            );
          })}
          {filter === 'facefit' && (
            <button
              type="button"
              onClick={() => applyFilter('all')}
              className="px-4 py-2 rounded-full text-xs font-black whitespace-nowrap text-white flex items-center gap-1"
              style={{ backgroundColor: violet }}
            >
              مناسبة لي
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {/* native scroll-snap carousel */}
        <div
          ref={mobileScrollRef}
          onScroll={onMobileScroll}
          className="flex gap-3 overflow-x-auto madar-no-scrollbar snap-x snap-mandatory mt-3 px-[9cqw] pb-2"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          {items.map((item, i) => {
            const isActive = i === mobileActive;
            const setRef = (el: HTMLElement | null) => {
              mobileItemRefs.current[i] = el;
            };
            if (item.kind === 'intro') {
              return (
                <article
                  key={item.key}
                  ref={setRef}
                  className="madar-m-card snap-center shrink-0 w-[82cqw] h-[500px] bg-white rounded-[20px] border border-[#E4E4E7] p-6 flex flex-col justify-between"
                  style={{ transform: isActive ? 'scale(1)' : 'scale(0.94)' }}
                >
                  <div>
                    <span
                      className="inline-block px-3 py-1.5 rounded-full text-[11px] font-black"
                      style={{ backgroundColor: 'rgba(124,58,237,0.10)', color: violet }}
                    >
                      كوليكشن 2026
                    </span>
                    <h3 className="font-black text-[30px] leading-tight mt-3">
                      نظّارتك
                      <br />
                      بزاوية مختلفة
                    </h3>
                    <p className="text-sm font-bold opacity-60 leading-relaxed mt-2">
                      ثمانية إطارات، كل واحد له شخصية. اسحب، جرّب العدسة
                      تحت الشمس، واطلب والدفع عند الاستلام.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollMobileTo(1)}
                    className="w-full py-3.5 rounded-full text-white font-black text-sm"
                    style={{ backgroundColor: violet }}
                  >
                    ابدأ التصفح
                  </button>
                </article>
              );
            }
            if (item.kind === 'manifesto') {
              return (
                <article
                  key={item.key}
                  ref={setRef}
                  className="madar-m-card snap-center shrink-0 w-[82cqw] h-[500px] bg-[#171719] text-white rounded-[20px] p-6 flex flex-col justify-between"
                  style={{ transform: isActive ? 'scale(1)' : 'scale(0.94)' }}
                >
                  <div>
                    <p className="font-black text-2xl leading-snug">
                      نظارة تُلبس،
                      <br />
                      لا تُحفَظ في علبة.
                    </p>
                    <p className="flex items-center gap-2 text-sm font-black mt-4">
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                      {MADAR_CONFIG.rating} من +{MADAR_CONFIG.reviewsCount} عميل
                    </p>
                    <p className="flex items-center gap-2 text-xs font-black mt-3 opacity-80">
                      <ShieldCheck className="w-4 h-4" style={{ color: '#A78BFA' }} />
                      ضمان 30 يوماً على العدسات الطبية
                    </p>
                  </div>
                  <a
                    href={whatsappHref()}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 w-full py-3 rounded-full font-black text-sm bg-white text-[#171719]"
                  >
                    <MessageCircle className="w-4 h-4" />
                    استشارة أخصائي بصريات عبر واتساب
                  </a>
                </article>
              );
            }
            const p = item.product;
            const frame = item.kind === 'frame' ? item.frame : undefined;
            return (
              <article
                key={item.key}
                ref={setRef}
                className="madar-m-card snap-center shrink-0 w-[82cqw] h-[500px] bg-white rounded-[20px] border overflow-hidden flex flex-col"
                style={{
                  transform: isActive ? 'scale(1)' : 'scale(0.94)',
                  borderColor: isActive ? violet : '#E4E4E7',
                  borderWidth: isActive ? 1.5 : 1,
                  boxShadow: isActive
                    ? '0 0 0 1px rgba(124,58,237,0.35), 0 18px 40px -18px rgba(124,58,237,0.45)'
                    : undefined,
                }}
              >
                <div className="relative h-[58%] overflow-hidden shrink-0">
                  <SmartStoreImage
                    src={p.imageUrl}
                    alt={p.name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  {p.badge && (
                    <span
                      className="absolute top-3 inset-inline-start-3 px-2.5 py-1 rounded-full text-[11px] font-black text-white"
                      style={{ backgroundColor: violet }}
                    >
                      {p.badge}
                    </span>
                  )}
                  {frame && (
                    <span className="absolute bottom-2 inset-x-3 text-center px-2.5 py-1 rounded-full bg-black/60 text-white backdrop-blur text-[11px] font-black">
                      {frame.weight} • {frame.size}
                    </span>
                  )}
                </div>
                <div className="flex-1 p-4 flex flex-col justify-between">
                  {frameCardBody(p, frame)}
                </div>
              </article>
            );
          })}
        </div>
        {/* dots */}
        <div className="flex items-center justify-center gap-1.5 mt-1">
          {items.map((it, i) => (
            <button
              key={it.key}
              type="button"
              aria-label={`بطاقة ${i + 1}`}
              onClick={() => scrollMobileTo(i)}
              className="h-1.5 rounded-full transition-all"
              style={{
                width: i === mobileActive ? 18 : 6,
                backgroundColor: i === mobileActive ? violet : 'rgba(0,0,0,0.2)',
              }}
            />
          ))}
        </div>
        <p className="text-center text-[11px] font-black opacity-50 mt-3 px-4">
          {storeName} • {telemetryCat} • الدفع عند الاستلام
        </p>
        {/* pinned mobile dock */}
        <nav
          className="fixed bottom-4 z-40 flex items-center justify-between gap-1 px-2 rounded-full"
          style={{
            insetInline: 16,
            height: 58,
            background: 'rgba(23,23,25,0.92)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            boxShadow: '0 18px 44px -12px rgba(0,0,0,0.55)',
            color: '#fff',
          }}
          aria-label="شريط مدار"
        >
          <button
            type="button"
            onClick={() => scrollMobileTo(0)}
            className="flex items-center gap-1.5 px-4 h-10 rounded-full text-xs font-black bg-white text-[#171719]"
          >
            <Home className="w-4 h-4" />
            المعرض
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={st('بحث')}
            className="w-10 h-10 rounded-full flex items-center justify-center text-white/85"
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFaceStep(1);
              setFaceFitOpen(true);
            }}
            aria-label="مقاس الوجه"
            className="w-10 h-10 rounded-full flex items-center justify-center text-white/85"
          >
            <Ruler className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className={`flex items-center gap-1.5 px-4 h-10 rounded-full text-xs font-black text-white ${
              cartPulse ? 'madar-pulse' : ''
            }`}
            style={{ backgroundColor: violet }}
          >
            <ShoppingBag className="w-4 h-4" />
            [{pad2(cartCount)}]
          </button>
        </nav>
        {renderPreview()}
        {renderFaceFit()}
        {renderSearch()}
        {renderCart()}
      </div>
    );
  }

  // =======================================================================
  // DESKTOP
  // =======================================================================
  return (
    <div
      dir="rtl"
      className="@container bg-[#F5F5F3] text-[#121214] overflow-hidden"
      style={{ height: '100dvh' }}
    >
      <style>{MADAR_CSS}</style>
      {/* LAYER 1 — telemetry bar (60px, NOT a navbar) */}
      <header className="flex items-center justify-between px-[5cqw] bg-[#F5F5F3]" style={{ height: 60 }}>
        <MerchantLogoMark size={34} />
        <button
          type="button"
          onClick={() => {
            tgtX.current = 0;
            needsMeasure.current = true;
          }}
          className="font-black text-lg tracking-tight" data-paradigm-wordmark
        >
          مدار <span className="opacity-40 text-sm" dir="ltr">// MADAR</span>
        </button>
        <div className="flex items-center gap-4 text-xs font-black">
          <span className="tabular-nums" dir="ltr">
            {telemetryIndex}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-black/[0.05]">
            {telemetryCat}
          </span>
          <span className="hidden @[64rem]:flex items-center gap-1.5 opacity-50">
            <MoveHorizontal className="w-4 h-4" />
            مرّر أو اسحب — الأسهم للتنقل
          </span>
          <span className="hidden @[48rem]:block opacity-40" dir="ltr">
            {storeName}
          </span>
        </div>
      </header>
      {/* progress rail — 2px hairline, scaleX 0.12→1, origin right in RTL */}
      <div className="h-[2px] bg-black/[0.07] relative overflow-hidden">
        <div
          ref={progressRef}
          className="absolute inset-y-0 inset-inline-0"
          style={{
            backgroundColor: violet,
            transform: 'scaleX(0.12)',
            transformOrigin: 'right',
          }}
        />
      </div>
      {/* LAYER 2 — staggered horizontal track */}
      <div
        ref={stageRef}
        className={`madar-stage relative overflow-hidden ${dragging ? 'madar-dragging' : ''}`}
        style={{
          height: 'calc(100dvh - 156px)',
          cursor: dragging ? 'grabbing' : 'grab',
        }}
        role="region"
        aria-label="معرض مدار"
      >
        <div
          ref={trackRef}
          className="flex items-center gap-[28px] px-[5cqw] h-full w-max will-change-transform"
          style={{ touchAction: 'pan-y' }}
        >
          {items.map((item, i) => renderTrackCard(item, i))}
        </div>
        {/* edge steppers */}
        <button
          type="button"
          onClick={() => scrollToItem(Math.max(activeIdx - 1, 0))}
          aria-label="السابق"
          className="absolute top-1/2 -translate-y-1/2 inset-inline-start-3 z-10 w-10 h-10 rounded-full bg-white/90 backdrop-blur shadow flex items-center justify-center"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() =>
            scrollToItem(Math.min(activeIdx + 1, items.length - 1))
          }
          aria-label="التالي"
          className="absolute top-1/2 -translate-y-1/2 inset-inline-end-3 z-10 w-10 h-10 rounded-full bg-white/90 backdrop-blur shadow flex items-center justify-center"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>
      {/* LAYER 3 — floating bottom dock */}
      {renderDock()}
      {/* keyboard hint */}
      <div className="fixed bottom-[104px] inset-inline-start-[5cqw] z-30 hidden @[64rem]:flex items-center gap-3 text-[11px] font-black opacity-40 pointer-events-none">
        <span className="flex items-center gap-1">
          <ArrowRight className="w-3.5 h-3.5" /> رجوع
        </span>
        <span className="flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" /> التالي
        </span>
        <span className="flex items-center gap-1">
          <Eye className="w-3.5 h-3.5" /> Cmd+K للبحث
        </span>
        <span className="flex items-center gap-1">
          <Glasses className="w-3.5 h-3.5" /> Esc للإغلاق
        </span>
      </div>
      {renderPreview()}
      {renderFaceFit()}
      {renderSearch()}
      {renderCart()}
    </div>
  );
};
