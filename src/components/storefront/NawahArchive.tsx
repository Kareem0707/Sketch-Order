// NawahArchive — Nawah (NAWAH / نَواة), desk hardware.
// Interactive Archive Index / Live Engineering Table.
//
// The archive table IS the storefront: preview, COD and cart all render
// IN-PLACE. No product pages, no navigation, no card grid (desktop
// table + optional 3-column Swiss grid share the same state).
//
// Data: 12 explicit SKUs (NW-01..NW-12, stock + specs in NAWAH_CONFIG)
// first, then the electronics-pool top-up products (category
// 'الإلكترونيات', shown under الكل only). Stock lives in config —
// CustomProduct has no stock field. The keyboard+cable bundle is a
// FIXED COMBO (keyboard + cable, 2 lines, totalOverride 3,790), never
// a qty-2 option. COD is paymentMethod 'cash_on_delivery' via the
// parent's onCodSubmit; InstaPay + Vodafone Cash are untouched.
//
// Motion: CSS transitions/animations + rAF only. No framer-motion,
// no new dependencies. `layout` is an explicit prop — never
// matchMedia / window.innerWidth for layout (pointer:fine is only
// read to gate the cursor-following preview card).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  LayoutGrid,
  Minus,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  Table2,
  Trash2,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories } from '../../lib/activeCategories';
import {
  NAWAH_CONFIG,
  codShipping,
  type BundleResult,
  type NawahSku,
} from '../templateFeatures';
import type {
  CodFields,
  CodLineInput,
  CodOrder,
  CodSubmitResult,
} from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y, validateCheckoutFields, type CheckoutA11y } from './checkoutFieldA11y';
import { CountUp } from './CountUp';
import { useShippingSettings } from './shippingSettingsContext';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
// Tokens — paper-tech / chalk / carbon / signal orange.
const PAPER = '#F2F1ED';
const CHALK = '#FAF9F6';
const CARBON = '#121315';
const STEEL = '#686865';
const ORANGE = '#FF4500';
const ORANGE_HOVER = '#E03D00';
const GREEN = '#16A34A';
const AMBER = '#D97706';
const HAIRLINE = '#D2D1CC';
const ERROR_RED = '#B91C1C';

// Same governorate list as CodQuickOrder (kept in sync by hand:
// CodQuickOrder does not export it).
const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];


const CATEGORIES = [
  'الكل',
  'كيبوردات CNC',
  'صوتيات ومكتب',
  'شحن وطاقة',
  'إكسسوارات ألمنيوم',
] as const;

const MOBILE_CATEGORY_LABELS: Record<string, string> = {
  'الكل': 'الكل',
  'كيبوردات CNC': 'كيبوردات',
  'صوتيات ومكتب': 'صوتيات',
  'شحن وطاقة': 'طاقة',
  'إكسسوارات ألمنيوم': 'إكسسوارات',
};

const ANGLE_LABELS = ['زاوية علوية', 'تفاصيل الألمنيوم', 'السويتشات'];
const ANGLE_POSITIONS = ['center 15%', 'center 50%', 'center 85%'];

type SortKey = 'sku' | 'stock' | 'price';
type ViewMode = 'table' | 'grid';
type BundleSel = 'single' | 'bundle';

export interface NawahArchiveProps {
  products: CustomProduct[]; // resolved 20: 12 SKUs first, then 8 pool electronics
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile'; // explicit — NEVER matchMedia/window.innerWidth
  cart: CartItem[]; // CustomProduct + quantity, selectedSize?, selectedColor?
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void; // adds exactly ONE unit — loop for qty>1
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: BundleResult; // discounted lines + discount + label + freeShipping (from applyBundlePricing)
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>; // live = handleCodSubmit, Studio = demo stub returning PREVIEW-XXXX
  storeName: string;
  onBackToHome?: () => void;
}

interface RowData {
  product: CustomProduct;
  sku?: NawahSku;
  isSku: boolean;
  displayName: string;
}

interface CodReceipt {
  orderId: string;
  total: number;
  summary: string;
}

const stripSkuPrefix = (name: string): string =>
  name.replace(/^NW-\d+\s*[—–-]\s*/, '').trim();

const emptyFields = (): CodFields => ({
  name: '',
  phone: '',
  governorate: GOVERNORATES[0],
  address: '',
});

function validateCodFields(f: CodFields): Partial<Record<keyof CodFields, string>> {
  // L3 shared bounds + stricter Egyptian-mobile rule.
  const errors: Partial<Record<keyof CodFields, string>> = validateCheckoutFields({
    name: f.name,
    phone: f.phone,
    address: f.address,
  });
  const digits = f.phone.replace(/\D/g, '');
  if (!/^01[0-9]{9}$/.test(digits)) errors.phone = 'رقم موبايل مصري صحيح يبدأ بـ 01 (11 رقم)';
  if (!f.governorate) errors.governorate = 'اختار المحافظة';
  return errors;
}

export const NawahArchive: React.FC<NawahArchiveProps> = ({
  products,
  currency,
  accent,
  onAccText,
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
  const fmt = (n: number) => (formatPrice ? formatPrice(n) : `${n} ${currency}`);
  const isDesktop = layout === 'desktop';
  const shipThreshold = freeShipThreshold ?? NAWAH_CONFIG.freeShipThreshold;

  const [finePointer] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: fine)').matches,
  );
  const [reducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  // --- table state -------------------------------------------------------
  const [category, setCategory] = useState<string>('الكل');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [panelGrown, setPanelGrown] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // --- overlays ----------------------------------------------------------
  const [cartOpen, setCartOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteActive, setPaletteActive] = useState(0);

  // --- expanded-row COD terminal ----------------------------------------
  const [codFields, setCodFields] = useState<CodFields>(emptyFields);
  const { settings: merchantSettings } = useShippingSettings();
  const [codErrors, setCodErrors] = useState<Partial<Record<keyof CodFields, string>>>({});
  const [codTouched, setCodTouched] = useState(false);
  const [bundleSel, setBundleSel] = useState<BundleSel>('single');
  const [switchSel, setSwitchSel] = useState('');
  const [colorSel, setColorSel] = useState('');
  const [angleIdx, setAngleIdx] = useState(0);
  const [submittingCod, setSubmittingCod] = useState(false);
  const [codError, setCodError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CodReceipt | null>(null);

  // --- cart-drawer COD ---------------------------------------------------
  const [drawerFields, setDrawerFields] = useState<CodFields>(emptyFields);
  const [drawerErrors, setDrawerErrors] = useState<Partial<Record<keyof CodFields, string>>>({});
  const [drawerTouched, setDrawerTouched] = useState(false);
  const [drawerSubmitting, setDrawerSubmitting] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerReceipt, setDrawerReceipt] = useState<CodReceipt | null>(null);
  const checkoutA11yRow = useCheckoutA11y();
  const checkoutA11yDrawer = useCheckoutA11y();

  // --- floating preview card --------------------------------------------
  const [previewProduct, setPreviewProduct] = useState<RowData | null>(null);
  const [previewLeaving, setPreviewLeaving] = useState(false);
  const [stripIdx, setStripIdx] = useState(0);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const previewTarget = useRef({ x: 0, y: 0 });
  const previewSpring = useRef({ x: 0, y: 0, vx: 0, vy: 0, tilt: -1.8, init: false });
  const previewLeaveTimer = useRef<number | null>(null);

  // --- misc refs ---------------------------------------------------------
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const tabsWrapRef = useRef<HTMLDivElement | null>(null);
  const paletteInputRef = useRef<HTMLInputElement | null>(null);
  const [tabIndicator, setTabIndicator] = useState({ left: 0, width: 0, visible: false });

  // --- cart badge pulse --------------------------------------------------
  const cartQty = useMemo(() => cart.reduce((s, l) => s + l.quantity, 0), [cart]);
  const [pulseKey, setPulseKey] = useState(0);
  const prevQtyRef = useRef(cartQty);
  useEffect(() => {
    if (prevQtyRef.current !== cartQty) {
      prevQtyRef.current = cartQty;
      setPulseKey((k) => k + 1);
    }
  }, [cartQty]);

  // --- derived rows ------------------------------------------------------
  const rows: RowData[] = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    const ordered: RowData[] = [];
    NAWAH_CONFIG.skus.forEach((sku) => {
      const p = byId.get(sku.productId);
      if (p) ordered.push({ product: p, sku, isSku: true, displayName: stripSkuPrefix(p.name) });
    });
    products.forEach((p) => {
      if (!NAWAH_CONFIG.skus.some((s) => s.productId === p.id)) {
        ordered.push({ product: p, isSku: false, displayName: stripSkuPrefix(p.name) });
      }
    });
    return ordered;
  }, [products]);

  const rowsById = useMemo(() => new Map(rows.map((r) => [r.product.id, r])), [rows]);

  // Tabs from actual resolved products (preferred native order);
  // stale selection fails safe to الكل (Task A).
  const { tabs: categoryTabs, active: activeCategory } = useMemo(
    () =>
      deriveActiveCategories(
        rows.map((r) => r.product),
        { selected: category, preferredOrder: CATEGORIES },
      ),
    [rows, category],
  );
  const categoryCounts = useMemo(() => {
    const native =
      categoryTabs.length > 0 &&
      categoryTabs.every((c) =>
        (CATEGORIES as readonly string[]).includes(c),
      );
    const counts: Record<string, number> = {
      'الكل': native ? rows.filter((r) => r.isSku).length : rows.length,
    };
    categoryTabs.slice(1).forEach((c) => {
      counts[c] = rows.filter(
        (r) => (!native || r.isSku) && r.product.category === c,
      ).length;
    });
    return counts;
  }, [rows, categoryTabs]);

  const filteredRows = useMemo(() => {
    const base =
      activeCategory === 'الكل'
        ? rows
        : rows.filter((r) => r.product.category === activeCategory);
    if (!sortKey) return base;
    const stockOf = (r: RowData) => r.sku?.stock ?? 99;
    const sorted = [...base];
    sorted.sort((a, b) => {
      if (sortKey === 'sku') return (a.sku?.sku ?? '').localeCompare(b.sku?.sku ?? '');
      if (sortKey === 'stock') return stockOf(a) - stockOf(b);
      return a.product.price - b.product.price;
    });
    if (sortDir === -1) sorted.reverse();
    return sorted;
  }, [rows, activeCategory, sortKey, sortDir]);

  const filteredSkuCount = useMemo(
    () => filteredRows.filter((r) => r.isSku).length,
    [filteredRows],
  );

  const cableProduct = useMemo(
    () => products.find((p) => p.id === 'nawah-7'),
    [products],
  );

  const expandedRow = expandedId ? rowsById.get(expandedId) : undefined;
  const isKeyboardRow = expandedRow?.product.id === 'nawah-2';
  const expandedIsBundleEligible = isKeyboardRow && !!cableProduct;

  // --- palette results ---------------------------------------------------
  const paletteResults = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return rows.slice(0, 8);
    const scored = rows
      .map((r) => {
        const sku = (r.sku?.sku ?? '').toLowerCase();
        const hay = `${r.displayName} ${r.sku?.material ?? ''} ${r.sku?.specLine ?? ''} ${r.product.category} ${r.product.price}`.toLowerCase();
        let score = -1;
        if (sku.startsWith(q)) score = 0;
        else if (r.displayName.toLowerCase().includes(q)) score = 1;
        else if (hay.includes(q)) score = 2;
        return { r, score };
      })
      .filter((x) => x.score >= 0)
      .sort((a, b) => a.score - b.score);
    return scored.map((x) => x.r).slice(0, 8);
  }, [paletteQuery, rows]);

  useEffect(() => {
    setPaletteActive(0);
  }, [paletteQuery]);

  // --- reset COD terminal whenever the open row changes ------------------
  useEffect(() => {
    setCodFields(emptyFields());
    setCodErrors({});
    setCodTouched(false);
    setBundleSel('single');
    setSubmittingCod(false);
    setCodError(null);
    setReceipt(null);
    setAngleIdx(0);
    const row = expandedId ? rowsById.get(expandedId) : undefined;
    setSwitchSel(row?.sku?.switchTypes?.[0] ?? '');
    setColorSel(row?.sku?.colors?.[0] ?? '');
    // grid-template-rows 0fr -> 1fr grow on mount
    setPanelGrown(false);
    if (expandedId) {
      const raf = requestAnimationFrame(() =>
        requestAnimationFrame(() => setPanelGrown(true)),
      );
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
    // rowsById is derived from products; the reset only depends on the row id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedId]);

  // --- auto-center scroll compensation for lower rows --------------------
  useEffect(() => {
    if (!expandedId) return undefined;
    const t = window.setTimeout(() => {
      rowRefs.current
        .get(expandedId)
        ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
    }, 120);
    return () => window.clearTimeout(t);
  }, [expandedId, reducedMotion]);

  // --- global keys: Cmd/Ctrl+K palette, Escape closes overlays ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        setMobileSearchOpen(false);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setCartOpen(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // --- palette autofocus -------------------------------------------------
  useEffect(() => {
    if (paletteOpen) paletteInputRef.current?.focus();
  }, [paletteOpen]);

  // --- filter-tab sliding indicator (CSS, no layoutId dependency) -------
  const measureTabs = useCallback(() => {
    const wrap = tabsWrapRef.current;
    if (!wrap) return;
    const active = wrap.querySelector<HTMLElement>('[data-active="true"]');
    if (active) {
      setTabIndicator({ left: active.offsetLeft, width: active.offsetWidth, visible: true });
    }
  }, []);
  useEffect(() => {
    measureTabs();
  }, [category, measureTabs]);
  useEffect(() => {
    window.addEventListener('resize', measureTabs);
    return () => window.removeEventListener('resize', measureTabs);
  }, [measureTabs]);

  // --- floating preview: filmstrip auto-advance -------------------------
  useEffect(() => {
    if (!previewProduct) return undefined;
    const t = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setStripIdx((i) => (i + 1) % 3);
    }, 1400);
    return () => window.clearInterval(t);
  }, [previewProduct]);

  // --- floating preview: rAF spring (stiffness 320, damping 28, mass 0.45)
  useEffect(() => {
    if (!isDesktop || !previewProduct || !finePointer) return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      const s = previewSpring.current;
      const t = previewTarget.current;
      if (!s.init) {
        s.x = t.x;
        s.y = t.y;
        s.init = true;
      }
      const k = 320;
      const c = 28;
      const m = 0.45;
      const ax = (-k * (s.x - t.x) - c * s.vx) / m;
      const ay = (-k * (s.y - t.y) - c * s.vy) / m;
      s.vx += ax * dt;
      s.vy += ay * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      // velocity [-1200, 0, 1200] -> tilt [-6, -1.8, 4.5]deg (resting -1.8)
      const v = Math.max(-1200, Math.min(1200, s.vx));
      const tiltTarget = v < 0 ? -1.8 + (v / 1200) * 4.2 : -1.8 + (v / 1200) * 6.3;
      s.tilt += (tiltTarget - s.tilt) * 0.18;
      const el = previewRef.current;
      if (el) {
        const w = 290;
        const h = 260;
        const px = Math.max(16, Math.min(document.documentElement.clientWidth - w - 16, s.x - w - 24));
        const py = Math.max(16, Math.min(document.documentElement.clientHeight - h - 16, s.y + 24));
        el.style.transform = `translate3d(${px}px, ${py}px, 0) rotate(${s.tilt.toFixed(2)}deg)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      previewSpring.current.init = false;
    };
  }, [previewProduct, isDesktop, finePointer]);

  // --- floating preview show / hide --------------------------------------
  const showPreview = useCallback((row: RowData) => {
    if (previewLeaveTimer.current !== null) {
      window.clearTimeout(previewLeaveTimer.current);
      previewLeaveTimer.current = null;
    }
    setPreviewProduct(row);
    setPreviewLeaving(false);
    setStripIdx(0);
  }, []);

  const hidePreview = useCallback((instant: boolean) => {
    if (previewLeaveTimer.current !== null) {
      window.clearTimeout(previewLeaveTimer.current);
      previewLeaveTimer.current = null;
    }
    if (instant) {
      setPreviewProduct(null);
      setPreviewLeaving(false);
      return;
    }
    setPreviewLeaving(true);
    previewLeaveTimer.current = window.setTimeout(() => {
      setPreviewProduct(null);
      setPreviewLeaving(false);
      previewLeaveTimer.current = null;
    }, 150);
  }, []);

  const onTablePointerMove = (e: React.PointerEvent) => {
    previewTarget.current = { x: e.clientX, y: e.clientY };
  };

  // --- row expand / collapse (single-open discipline) --------------------
  const toggleExpand = useCallback(
    (id: string) => {
      hidePreview(true);
      setHoveredId(null);
      setExpandedId((cur) => (cur === id ? null : id));
    },
    [hidePreview],
  );

  const resetAllFilters = useCallback(() => {
    hidePreview(true);
    setHoveredId(null);
    setCategory('الكل');
    setSortKey(null);
    setSortDir(1);
    setExpandedId(null);
    setPaletteQuery('');
  }, [hidePreview]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      if (sortDir === 1) setSortDir(-1);
      else {
        setSortKey(null);
        setSortDir(1);
      }
    } else {
      setSortKey(key);
      setSortDir(1);
    }
  };

  const focusRow = (id: string) => {
    rowRefs.current.get(id)?.focus();
  };

  const onRowKeyDown = (e: React.KeyboardEvent, row: RowData, idx: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleExpand(row.product.id);
    } else if (e.key === 'ArrowDown' && idx < filteredRows.length - 1) {
      e.preventDefault();
      focusRow(filteredRows[idx + 1].product.id);
    } else if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      focusRow(filteredRows[idx - 1].product.id);
    }
  };

  const selectPaletteRow = (row: RowData) => {
    setPaletteOpen(false);
    setMobileSearchOpen(false);
    setPaletteQuery('');
    if (!categoryTabs.includes(row.product.category)) {
      setCategory('الكل');
    } else if (row.product.category !== category) {
      setCategory(row.product.category);
    }
    setExpandedId(row.product.id);
    window.setTimeout(() => {
      rowRefs.current
        .get(row.product.id)
        ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    }, 100);
  };

  const onPaletteKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setPaletteActive((a) => Math.min(paletteResults.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setPaletteActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = paletteResults[paletteActive];
      if (row) selectPaletteRow(row);
    }
  };

  // --- COD totals for the expanded row ------------------------------------
  // Keyboard bundle is a FIXED COMBO (keyboard + cable, 2 lines,
  // totalOverride 3,790) — never a qty-2 option. Other rows offer a
  // generic 1-piece vs 2-piece choice at 2x price.
  const codPricing = useMemo(() => {
    if (!expandedRow) return null;
    const price = expandedRow.product.price;
    if (expandedIsBundleEligible && bundleSel === 'bundle') {
      const subtotal = NAWAH_CONFIG.bundlePrice; // 3,790
      const shipping = codShipping(subtotal, shipThreshold, true, { governorate: codFields.governorate, settings: merchantSettings }); // free shipping in the bundle
      return { subtotal, shipping, total: subtotal + shipping, isCombo: true as const };
    }
    const qty = bundleSel === 'bundle' ? 2 : 1;
    const subtotal = price * qty;
    const shipping = codShipping(subtotal, shipThreshold, false, { governorate: codFields.governorate, settings: merchantSettings });
    return { subtotal, shipping, total: subtotal + shipping, isCombo: false as const };
  }, [expandedRow, expandedIsBundleEligible, bundleSel, shipThreshold, codFields.governorate, merchantSettings]);

  const buildCodOrder = (): CodOrder | null => {
    if (!expandedRow || !codPricing) return null;
    const size = switchSel;
    const color = colorSel;
    if (codPricing.isCombo && cableProduct) {
      return {
        lines: [
          { product: expandedRow.product, size, color, qty: 1, unitPrice: expandedRow.product.price },
          { product: cableProduct, size: '', color: '', qty: 1, unitPrice: cableProduct.price },
        ],
        total: codPricing.total,
        discountNote: `كيبورد + كابل Coiled — وفر ${NAWAH_CONFIG.bundleSave} ج.م + شحن مجاني`,
      };
    }
    const qty = bundleSel === 'bundle' ? 2 : 1;
    return {
      lines: [{ product: expandedRow.product, size, color, qty, unitPrice: expandedRow.product.price }],
      total: codPricing.total,
      discountNote:
        qty === 2 ? 'قطعتين من نفس المنتج' : undefined,
    };
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const submitRowCod = async () => {
    const order = buildCodOrder();
    if (!expandedRow || !order || !codPricing) return;
    const errors = validateCodFields(codFields);
    setCodErrors(errors);
    checkoutA11yRow.setFieldErrors(errors);
    setCodTouched(true);
    if (Object.keys(errors).length > 0) return;
    setSubmittingCod(true);
    setCodError(null);
    try {
      const res = await onCodSubmit(codFields, order);
      if (res.ok && res.orderId) {
        setReceipt({
          orderId: res.orderId,
          total: order.total,
          summary: codPricing.isCombo
            ? `${expandedRow.displayName} + كابل مجدول USB-C Coiled`
            : `${expandedRow.displayName}${bundleSel === 'bundle' ? ' × 2' : ''}`,
        });
      } else {
        setCodError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
      }
    } catch {
      setCodError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmittingCod(false);
    }
  };

  // --- cart-drawer COD (whole cart, discounted lines) ---------------------
  const submitDrawerCod = async () => {
    if (cart.length === 0) return;
    const errors = validateCodFields(drawerFields);
    setDrawerErrors(errors);
    checkoutA11yDrawer.setFieldErrors(errors);
    setDrawerTouched(true);
    if (Object.keys(errors).length > 0) return;
    const lines: CodLineInput[] = cart.map((l, i) => ({
      product: l,
      size: l.selectedSize ?? '',
      color: l.selectedColor ?? '',
      qty: l.quantity,
      unitPrice: bundleResult.lines[i]?.price ?? l.price,
    }));
    const order: CodOrder = {
      lines,
      total: grandTotal,
      discountNote: bundleResult.label,
    };
    setDrawerSubmitting(true);
    setDrawerError(null);
    try {
      const res = await onCodSubmit(drawerFields, order);
      if (res.ok && res.orderId) {
        setDrawerReceipt({
          orderId: res.orderId,
          total: grandTotal,
          summary: `${cartQty} ${cartQty === 1 ? 'قطعة' : 'قطع'} من متجر ${storeName}`,
        });
      } else {
        setDrawerError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
      }
    } catch {
      setDrawerError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setDrawerSubmitting(false);
    }
  };

  // --- small render helpers ----------------------------------------------
  const stockBadge = (row: RowData) => {
    const stock = row.sku?.stock;
    if (stock === undefined) {
      return (
        <span className="nawah-stock">
          <span className="nawah-dot" style={{ backgroundColor: GREEN }} />
          متاح
        </span>
      );
    }
    const low = stock <= 2;
    return (
      <span className="nawah-stock">
        <span className="nawah-dot" style={{ backgroundColor: low ? AMBER : GREEN }} />
        {low ? `باقي ${stock}` : `متاح (${String(stock).padStart(2, '0')})`}
      </span>
    );
  };

  const sortButton = (key: SortKey, label: string) => {
    const active = sortKey === key;
    return (
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className="nawah-sort-btn"
        aria-sort={active ? (sortDir === 1 ? 'ascending' : 'descending') : undefined}
      >
        {label}
        {active ? (
          sortDir === 1 ? (
            <ArrowUp className="nawah-sort-arrow" />
          ) : (
            <ArrowDown className="nawah-sort-arrow" />
          )
        ) : (
          <ArrowUpDown className="nawah-sort-arrow nawah-sort-arrow-idle" />
        )}
      </button>
    );
  };

  // --- expanded-row workspace (image + options | COD terminal) ------------
  const renderCodFields = (
    fields: CodFields,
    setFields: React.Dispatch<React.SetStateAction<CodFields>>,
    errors: Partial<Record<keyof CodFields, string>>,
    touched: boolean,
    stacked: boolean,
    checkoutA11y: CheckoutA11y,
    onBlurField: (k: 'name' | 'phone' | 'address', v: string) => void,
    onSubmitForm: () => void,
  ) => {
    const showErr = (k: keyof CodFields) => touched && errors[k];
    return (
      <form
        noValidate
        className={stacked ? 'nawah-cod-fields-stacked' : 'nawah-cod-fields'}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmitForm();
        }}
      >
        <label className="nawah-cod-group" style={{ animationDelay: '120ms' }} {...checkoutA11y.labelProps('name')}>
          <span className="nawah-field-label">الاسم الكامل</span>
          <input
            type="text"
            value={fields.name} {...checkoutA11y.fieldProps('name', showErr('name') || undefined)} onBlur={(e) => onBlurField('name', e.target.value)}
            onChange={(e) => setFields({ ...fields, name: e.target.value })}
            placeholder="ادخل اسمك بالكامل"
            className="nawah-input"
          />
          {showErr('name') && <span id={checkoutA11y.errorId('name')} role="alert" className="nawah-field-error">{errors.name}</span>}
        </label>
        <label className="nawah-cod-group" style={{ animationDelay: '160ms' }} {...checkoutA11y.labelProps('phone')}>
          <span className="nawah-field-label">رقم الموبايل / واتساب</span>
          <input
            type="tel"
            dir="ltr"
            value={fields.phone} {...checkoutA11y.fieldProps('phone', showErr('phone') || undefined)} onBlur={(e) => onBlurField('phone', e.target.value)}
            onChange={(e) => setFields({ ...fields, phone: e.target.value })}
            placeholder="01xxxxxxxxx"
            className="nawah-input"
          />
          {showErr('phone') && <span id={checkoutA11y.errorId('phone')} role="alert" className="nawah-field-error">{errors.phone}</span>}
        </label>
        <label className="nawah-cod-group" style={{ animationDelay: '200ms' }} {...checkoutA11y.labelProps('governorate')}>
          <span className="nawah-field-label">المحافظة</span>
          <SketchSelect
            id={checkoutA11y.fieldId('governorate')}
            dataAttributes={{ 'data-checkout-field': 'governorate' }}
            value={fields.governorate}
            onChange={(v) => setFields({ ...fields, governorate: v })}
            options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
            theme="light"
            aria-label="المحافظة"
            menuFontFamily="var(--store-font-family, inherit)"
            accentColor={accent}
            className="nawah-input"
          />
          {showErr('governorate') && <span className="nawah-field-error">{errors.governorate}</span>}
        </label>
        <label className="nawah-cod-group" style={{ animationDelay: '240ms' }} {...checkoutA11y.labelProps('address')}>
          <span className="nawah-field-label">العنوان بالتفصيل</span>
          <input
            type="text"
            value={fields.address} {...checkoutA11y.fieldProps('address', showErr('address') || undefined)} onBlur={(e) => onBlurField('address', e.target.value)}
            onChange={(e) => setFields({ ...fields, address: e.target.value })}
            placeholder="اسم الشارع، رقم المبنى، الشقة"
            className="nawah-input"
          />
          {showErr('address') && <span id={checkoutA11y.errorId('address')} role="alert" className="nawah-field-error">{errors.address}</span>}
        </label>
      </form>
    );
  };

  const renderReceipt = (rc: CodReceipt, onClose: () => void) => {
    const waText = `تأكيد طلب ${rc.orderId} — ${rc.summary} — متجر ${storeName}`;
    return (
      <div className="nawah-receipt">
        <CheckCircle2 className="nawah-receipt-icon" />
        <p className="nawah-receipt-title">تم استلام طلبك بنجاح</p>
        <p className="nawah-receipt-sku">رقم الطلب: {rc.orderId}</p>
        <p className="nawah-receipt-summary">{rc.summary}</p>
        <p className="nawah-receipt-total">
          الإجمالي: <strong>{fmt(rc.total)}</strong>
          <span className="nawah-receipt-cod"> — الدفع عند الاستلام</span>
        </p>
        <p className="nawah-receipt-note">هنتواصل معاك للتأكيد قبل الشحن.</p>
        <a
          className="nawah-receipt-wa"
          href={whatsappHref(waText)}
          target="_blank"
          rel="noreferrer"
        >
          تأكيد عبر واتساب
        </a>
        <button type="button" className="nawah-receipt-close" onClick={onClose}>
          متابعة التصفح
        </button>
      </div>
    );
  };

  const renderExpandedPanel = (row: RowData) => {
    const p = row.product;
    const isKb = p.id === 'nawah-2';
    const bundleAvailable = isKb && !!cableProduct;
    const singleTotal = p.price;
    const bundleTotal = bundleAvailable ? NAWAH_CONFIG.bundlePrice : p.price * 2;
    const pricing = codPricing;
    return (
      <div className="nawah-panel">
        {/* RIGHT column (logical start): studio image + angles + options */}
        <div className="nawah-panel-media">
          <div className="nawah-photo-wrap">
            <SmartStoreImage
              key={angleIdx}
              src={p.imageUrl}
              alt={row.displayName}
              className="nawah-photo"
              style={{ objectPosition: ANGLE_POSITIONS[angleIdx] }}
            />
            <span className="nawah-photo-sku">{row.sku?.sku ?? 'NAWAH'}</span>
          </div>
          <div className="nawah-thumbs" role="tablist" aria-label="زوايا المنتج">
            {ANGLE_LABELS.map((label, i) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={angleIdx === i}
                onClick={() => setAngleIdx(i)}
                className={`nawah-thumb ${angleIdx === i ? 'nawah-thumb-active' : ''}`}
              >
                <SmartStoreImage
                  src={p.imageUrl}
                  alt={label}
                  style={{ objectPosition: ANGLE_POSITIONS[i] }}
                />
                <span>{label}</span>
              </button>
            ))}
          </div>
          {row.sku?.switchTypes && (
            <div className="nawah-pill-group">
              <span className="nawah-pill-group-label">نوع السويتش</span>
              <div className="nawah-pills">
                {row.sku.switchTypes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSwitchSel(s)}
                    className={`nawah-pill ${switchSel === s ? 'nawah-pill-active' : ''}`}
                    aria-pressed={switchSel === s}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {row.sku?.colors && (
            <div className="nawah-pill-group">
              <span className="nawah-pill-group-label">اللون</span>
              <div className="nawah-pills">
                {row.sku.colors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColorSel(c)}
                    className={`nawah-pill ${colorSel === c ? 'nawah-pill-active' : ''}`}
                    aria-pressed={colorSel === c}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="nawah-badges">
            {(row.sku?.badges ?? p.features?.slice(0, 3) ?? []).map((b) => (
              <span key={b} className="nawah-badge">
                {b}
              </span>
            ))}
          </div>
          {p.description && <p className="nawah-panel-desc">{p.description}</p>}
        </div>

        {/* LEFT column: embedded 1-Step COD terminal */}
        <div className="nawah-panel-cod">
          {receipt ? (
            renderReceipt(receipt, () => setReceipt(null))
          ) : (
            <>
              <p className="nawah-cod-title">طلب سريع في نفس المكان — الدفع عند الاستلام</p>
              <div className="nawah-bundle-cards">
                <button
                  type="button"
                  onClick={() => setBundleSel('single')}
                  className={`nawah-bundle-card ${bundleSel === 'single' ? 'nawah-bundle-card-active' : ''}`}
                  aria-pressed={bundleSel === 'single'}
                >
                  <span className="nawah-bundle-card-label">
                    قطعة واحدة
                    {bundleSel === 'single' && (
                      <Check className="nawah-icon-sm" style={{ verticalAlign: '-2px' }} />
                    )}
                  </span>
                  <span className="nawah-bundle-card-price">{fmt(singleTotal)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBundleSel('bundle')}
                  className={`nawah-bundle-card ${bundleSel === 'bundle' ? 'nawah-bundle-card-active' : ''}`}
                  aria-pressed={bundleSel === 'bundle'}
                >
                  <span className="nawah-bundle-card-label">
                    {bundleAvailable
                      ? 'الأكثر طلباً: كيبورد + كابل Coiled'
                      : 'قطعتين'}
                    {bundleSel === 'bundle' && (
                      <Check className="nawah-icon-sm" style={{ verticalAlign: '-2px' }} />
                    )}
                  </span>
                  <span className="nawah-bundle-card-price">{fmt(bundleTotal)}</span>
                  <span className="nawah-bundle-card-note">
                    {bundleAvailable
                      ? `وفر ${NAWAH_CONFIG.bundleSave} + شحن مجاني`
                      : 'قطعتين بنفس السعر'}
                  </span>
                </button>
              </div>
              {renderCodFields(
                codFields, setCodFields, codErrors, codTouched, !isDesktop,
                checkoutA11yRow,
                (k, v) => {
                  setCodTouched(true);
                  setCodErrors((prev) => ({ ...prev, [k]: checkoutA11yRow.validateField(k, v) }));
                },
                () => void submitRowCod(),
              )}
              <div className="nawah-cod-total-row">
                <span>
                  الإجمالي {pricing && pricing.shipping === 0 ? '— شحن مجاني' : `+ شحن ${fmt(pricing?.shipping ?? 0)}`}:
                </span>
                <span className="nawah-cod-total">
                  {pricing ? <CountUp value={pricing.total} format={fmt} /> : fmt(0)}
                </span>
              </div>
              {codError && <p className="nawah-cod-error">{codError}</p>}
              <div className="nawah-cod-actions">
                <button
                  type="button"
                  onClick={submitRowCod}
                  disabled={submittingCod || !pricing || !codTurnstileReady}
                  className="nawah-cod-cta"
                  style={{ backgroundColor: accent, color: onAccText }}
                >
                  {submittingCod
                    ? 'جاري إرسال الطلب...'
                    : `تأكيد الطلب السريع — ${pricing ? fmt(pricing.total) : ''} ←`}
                </button>
                <button
                  type="button"
                  onClick={() => onAddToCart(p, switchSel, colorSel)}
                  className="nawah-cod-add"
                >
                  <Plus className="nawah-icon-sm" />
                  أضف للسلة +
                </button>
              </div>
              <p className="nawah-cod-assurance">
                <ShieldCheck className="nawah-icon-sm" />
                الدفع عند الاستلام متاح لكل المحافظات • ضمان سنتين استبدال
              </p>
            </>
          )}
        </div>
      </div>
    );
  };

  // --- cart drawer / sheet content (desktop drawer + mobile sheet share it)
  const renderCartContent = () => {
    const pct = shipThreshold > 0 ? Math.min(100, (cartSubtotal / shipThreshold) * 100) : 100;
    const remaining = Math.max(0, shipThreshold - cartSubtotal);
    const upsellInCart = cableProduct ? cart.some((l) => l.id === cableProduct.id) : true;
    return (
      <div className="nawah-cart">
        <div className="nawah-cart-head">
          <h3 className="nawah-cart-title">سلة التسوق — {storeName}</h3>
          <button
            type="button"
            className="nawah-icon-btn"
            onClick={() => setCartOpen(false)}
            aria-label={st('إغلاق السلة')}
          >
            <X className="nawah-icon" />
          </button>
        </div>
        {drawerReceipt ? (
          renderReceipt(drawerReceipt, () => {
            setDrawerReceipt(null);
            setCartOpen(false);
          })
        ) : cart.length === 0 ? (
          <div className="nawah-cart-empty">
            <Package className="nawah-icon" />
            <p>السلة فاضية — افتح أي صف في الأرشيف واطلب في نفس المكان.</p>
          </div>
        ) : (
          <>
            <div className="nawah-ship-progress">
              <p className="nawah-ship-progress-label">
                {remaining > 0
                  ? `أضف ${fmt(remaining)} للشحن المجاني`
                  : 'وصلت للشحن المجاني'}
              </p>
              <div className="nawah-ship-bar">
                <span style={{ transform: `scaleX(${pct / 100})` }} />
              </div>
            </div>
            <ul className="nawah-cart-items">
              {bundleResult.lines.map((l, i) => (
                <li key={`${l.id}-${i}`} className="nawah-cart-item">
                  <SmartStoreImage src={l.imageUrl} alt="" className="nawah-cart-thumb" />
                  <div className="nawah-cart-item-info">
                    <p className="nawah-cart-item-name">{stripSkuPrefix(l.name)}</p>
                    <p className="nawah-cart-item-price">
                      {fmt(l.price)} × {l.quantity}
                    </p>
                  </div>
                  <div className="nawah-qty">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(i, -1)}
                      aria-label="تقليل الكمية"
                    >
                      <Minus className="nawah-icon-sm" />
                    </button>
                    <span>{l.quantity}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(i, 1)}
                      aria-label="زيادة الكمية"
                    >
                      <Plus className="nawah-icon-sm" />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="nawah-icon-btn"
                    onClick={() => onRemoveFromCart(i)}
                    aria-label={st('حذف من السلة')}
                  >
                    <Trash2 className="nawah-icon-sm" />
                  </button>
                </li>
              ))}
            </ul>
            {bundleResult.applied && bundleResult.label && (
              <p className="nawah-cart-bundle">
                <Zap className="nawah-icon-sm" />
                {bundleResult.label} — وفرت {fmt(bundleResult.discount)}
              </p>
            )}
            {cableProduct && !upsellInCart && (
              <button
                type="button"
                className="nawah-upsell"
                onClick={() => onAddToCart(cableProduct)}
              >
                <Zap className="nawah-icon-sm" />
                <span>أضف كابل Coiled — {fmt(cableProduct.price)} (يكمل باقة الكيبورد)</span>
              </button>
            )}
            <div className="nawah-cart-totals">
              <div className="nawah-totals-row">
                <span>المجموع الفرعي</span>
                <span>{fmt(cartSubtotal)}</span>
              </div>
              <div className="nawah-totals-row">
                <span>الشحن</span>
                <span>{shippingFee === 0 ? 'مجاني' : fmt(shippingFee)}</span>
              </div>
              <div className="nawah-totals-row nawah-cart-grand">
                <span>الإجمالي</span>
                <CountUp value={grandTotal} format={fmt} />
              </div>
            </div>
            <p className="nawah-cart-cod-title">الدفع عند الاستلام — اطلب من السلة مباشرة</p>
            {renderCodFields(
              drawerFields, setDrawerFields, drawerErrors, drawerTouched, true,
              checkoutA11yDrawer,
              (k, v) => {
                setDrawerTouched(true);
                setDrawerErrors((prev) => ({ ...prev, [k]: checkoutA11yDrawer.validateField(k, v) }));
              },
              () => void submitDrawerCod(),
            )}
            {drawerError && <p className="nawah-cod-error">{drawerError}</p>}
            <button
              type="button"
              className="nawah-cod-cta"
              style={{ backgroundColor: accent, color: onAccText }}
              onClick={submitDrawerCod}
              disabled={drawerSubmitting || cart.length === 0 || !codTurnstileReady}
            >
              {drawerSubmitting
                ? 'جاري إرسال الطلب...'
                : `تأكيد الطلب — ${fmt(grandTotal)} ←`}
            </button>
          </>
        )}
      </div>
    );
  };

  // --- Cmd+K command palette (desktop) ------------------------------------
  const renderPalette = () => (
    <div className="nawah-palette-backdrop" onClick={() => setPaletteOpen(false)}>
      <div
        className="nawah-palette-panel"
        role="dialog"
        aria-label={st('بحث سريع في الأرشيف')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="nawah-palette-input-row">
          <Search className="nawah-icon" />
          <input
            ref={paletteInputRef}
            value={paletteQuery}
            onChange={(e) => setPaletteQuery(e.target.value)}
            onKeyDown={onPaletteKeyDown}
            placeholder="ابحث بالكود أو الاسم أو الخامة... (مثال: NW-02 أو كيبورد)"
            className="nawah-palette-input"
          />
          <kbd className="nawah-kbd">ESC</kbd>
        </div>
        <ul className="nawah-palette-list">
          {paletteResults.map((r, i) => (
            <li key={r.product.id}>
              <button
                type="button"
                className={`nawah-palette-item ${i === paletteActive ? 'nawah-palette-item-active' : ''}`}
                onMouseEnter={() => setPaletteActive(i)}
                onClick={() => selectPaletteRow(r)}
              >
                <span className="nawah-palette-sku">{r.sku?.sku ?? '—'}</span>
                <span className="nawah-palette-name">{r.displayName}</span>
                <span className="nawah-palette-price">{fmt(r.product.price)}</span>
              </button>
            </li>
          ))}
          {paletteResults.length === 0 && (
            <li className="nawah-palette-empty">لا توجد نتائج مطابقة — جرّب كود أو اسم آخر</li>
          )}
        </ul>
        <p className="nawah-palette-hint">↑↓ للتنقل • Enter للفتح والتوسيع • ESC للإغلاق</p>
      </div>
    </div>
  );

  // --- floating cursor-following preview card (desktop, pointer:fine) -----
  const renderPreview = () => {
    if (!isDesktop || !finePointer || !previewProduct || expandedId) return null;
    const r = previewProduct;
    return (
      <div
        ref={previewRef}
        className="nawah-preview"
        style={{ opacity: previewLeaving ? 0 : 1 }}
        aria-hidden="true"
      >
        <div className="nawah-preview-strip">
          <div
            className="nawah-preview-film"
            style={{ transform: `translateY(-${stripIdx * 100}%)` }}
          >
            {ANGLE_POSITIONS.map((pos) => (
              <SmartStoreImage
                key={pos}
                src={r.product.imageUrl}
                alt=""
                style={{ objectPosition: pos }}
              />
            ))}
          </div>
        </div>
        <div className="nawah-preview-body">
          <p className="nawah-preview-name">{r.displayName}</p>
          <p className="nawah-preview-mono">
            {r.sku?.sku ?? 'NAWAH'} // {r.sku?.material ?? r.product.category}
            {r.sku?.badges?.[0] ? ` • ${r.sku.badges[0]}` : ''}
          </p>
        </div>
      </div>
    );
  };

  // --- desktop rows ---------------------------------------------------------
  const renderDesktopTable = () => (
    <div
      className="nawah-table-scroll"
      ref={tableWrapRef}
      onPointerMove={onTablePointerMove}
      onPointerLeave={() => {
        setHoveredId(null);
        hidePreview(false);
      }}
    >
      <div className="nawah-table-inner">
        <div className="nawah-header-row nawah-cols" role="row">
          <span>{sortButton('sku', 'الكود')}</span>
          <span className="nawah-header-label">اسم القطعة</span>
          <span className="nawah-header-label">الخامة والمواصفات</span>
          <span>{sortButton('stock', 'المتاح')}</span>
          <span>{sortButton('price', 'السعر')}</span>
          <span className="nawah-header-label">شراء</span>
        </div>
        {filteredRows.map((r, idx) => {
          const expanded = expandedId === r.product.id;
          return (
            <div key={r.product.id} className="nawah-row-wrap">
              <div
                role="button"
                tabIndex={0}
                ref={(el) => {
                  if (el) rowRefs.current.set(r.product.id, el);
                  else rowRefs.current.delete(r.product.id);
                }}
                className={`nawah-row nawah-cols ${expanded ? 'nawah-row-open' : ''}`}
                style={{ scrollMarginTop: 84 }}
                onClick={() => toggleExpand(r.product.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  onRowKeyDown(e, r, idx);
                }}
                onPointerEnter={() => {
                  if (isDesktop && finePointer && !expanded && hoveredId !== r.product.id) {
                    setHoveredId(r.product.id);
                    showPreview(r);
                  }
                }}
                aria-expanded={expanded}
              >
                <span className="nawah-edgebar" aria-hidden="true" />
                <span className="nawah-sku">{r.sku?.sku ?? '—'}</span>
                <span className="nawah-title">
                  {r.displayName}
                  {r.product.badge && (
                    <span className="nawah-mini-badge">{r.product.badge}</span>
                  )}
                </span>
                <span className="nawah-spec">{r.sku?.specLine ?? r.product.description ?? ''}</span>
                <span className="nawah-stock-cell">{stockBadge(r)}</span>
                <span className="nawah-price">{fmt(r.product.price)}</span>
                <span className="nawah-buy">
                  {expanded ? (
                    <span className="nawah-close-pill">
                      إغلاق <X className="nawah-icon-sm" />
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="nawah-plus"
                        aria-label={`أضف ${r.displayName} للسلة`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddToCart(r.product);
                        }}
                      >
                        <Plus className="nawah-icon" />
                      </button>
                      <span className="nawah-openpill">فتح وتفاصيل ↙</span>
                    </>
                  )}
                </span>
              </div>
              {expanded && (
                <div
                  className="nawah-expand"
                  style={{ gridTemplateRows: panelGrown ? '1fr' : '0fr' }}
                >
                  <div className="nawah-expand-inner">{renderExpandedPanel(r)}</div>
                </div>
              )}
            </div>
          );
        })}
        {filteredRows.length === 0 && (
          <p className="nawah-empty">لا توجد قطع في هذا التصنيف.</p>
        )}
      </div>
    </div>
  );

  const renderDesktopGrid = () => (
    <div className="nawah-grid">
      {filteredRows.map((r, idx) => {
        const expanded = expandedId === r.product.id;
        return (
          <React.Fragment key={r.product.id}>
            <div
              role="button"
              tabIndex={0}
              ref={(el) => {
                if (el) rowRefs.current.set(r.product.id, el);
                else rowRefs.current.delete(r.product.id);
              }}
              className={`nawah-grid-card ${expanded ? 'nawah-grid-card-open' : ''}`}
              style={{ scrollMarginTop: 84 }}
              onClick={() => toggleExpand(r.product.id)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                onRowKeyDown(e, r, idx);
              }}
              onPointerEnter={() => {
                if (isDesktop && finePointer && !expanded && hoveredId !== r.product.id) {
                  setHoveredId(r.product.id);
                  showPreview(r);
                }
              }}
              aria-expanded={expanded}
            >
              <div className="nawah-grid-img-wrap">
                <SmartStoreImage src={r.product.imageUrl} alt={r.displayName} loading="lazy" />
                <span className="nawah-grid-sku">{r.sku?.sku ?? 'NAWAH'}</span>
              </div>
              <div className="nawah-grid-info">
                <p className="nawah-grid-name">{r.displayName}</p>
                <p className="nawah-grid-spec">{r.sku?.specLine ?? r.product.description ?? ''}</p>
                <div className="nawah-grid-foot">
                  <span className="nawah-price">{fmt(r.product.price)}</span>
                  {stockBadge(r)}
                  <button
                    type="button"
                    className="nawah-plus nawah-plus-grid"
                    aria-label={`أضف ${r.displayName} للسلة`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToCart(r.product);
                    }}
                  >
                    <Plus className="nawah-icon-sm" />
                  </button>
                </div>
              </div>
            </div>
            {expanded && (
              <div
                className="nawah-expand nawah-grid-expand"
                style={{ gridTemplateRows: panelGrown ? '1fr' : '0fr' }}
              >
                <div className="nawah-expand-inner">{renderExpandedPanel(r)}</div>
              </div>
            )}
          </React.Fragment>
        );
      })}
      {filteredRows.length === 0 && (
        <p className="nawah-empty">لا توجد قطع في هذا التصنيف.</p>
      )}
    </div>
  );

  // --- desktop shell --------------------------------------------------------
  const renderDesktop = () => (
    <>
      {/* A. Top telemetry bar (64px) */}
      <header className="nawah-topbar">
        <MerchantLogoMark size={34} />
        <button type="button" className="nawah-brand" data-paradigm-wordmark onClick={resetAllFilters}>
          <span className="nawah-brand-dot" style={{ backgroundColor: accent }} aria-hidden="true" />
          <span className="nawah-brand-text">نَواة // NAWAH</span>
        </button>
        <p className="nawah-telemetry">
          أرشيف المعدات 2026 •{' '}
          <CountUp value={filteredSkuCount} format={(n) => `${n}`} /> قطعة متاحة
        </p>
        <div className="nawah-topbar-end">
          <button type="button" className="nawah-search-pill" onClick={() => setPaletteOpen(true)}>
            <Search className="nawah-icon-sm" />
            بحث بالكود ⌘K
          </button>
          <button
            type="button"
            className="nawah-cart-btn"
            style={{ borderColor: accent, color: CARBON }}
            onClick={() => setCartOpen(true)}
          >
            <ShoppingCart className="nawah-icon-sm" />
            السلة
            <span key={pulseKey} className="nawah-cart-count">
              [{String(cartQty).padStart(2, '0')}]
            </span>
          </button>
        </div>
      </header>

      {/* B. Filter & view-mode toolbar (54px) */}
      <div className="nawah-toolbar">
        <div className="nawah-tabs" ref={tabsWrapRef}>
          {tabIndicator.visible && (
            <span
              className="nawah-tab-indicator"
              style={{ left: tabIndicator.left, width: tabIndicator.width }}
              aria-hidden="true"
            />
          )}
          {categoryTabs.map((c) => (
            <button
              key={c}
              type="button"
              data-active={activeCategory === c}
              className={`nawah-tab ${activeCategory === c ? 'nawah-tab-active' : ''}`}
              onClick={() => {
                setCategory(c);
                setExpandedId(null);
              }}
            >
              {c} [{categoryCounts[c] ?? 0}]
            </button>
          ))}
        </div>
        <div className="nawah-view-toggle" role="group" aria-label="طريقة العرض">
          <button
            type="button"
            className={viewMode === 'table' ? 'nawah-view-btn-active' : 'nawah-view-btn'}
            onClick={() => setViewMode('table')}
            aria-pressed={viewMode === 'table'}
          >
            <Table2 className="nawah-icon-sm" />
            عرض الجدول الحي
          </button>
          <span className="nawah-view-sep">↔</span>
          <button
            type="button"
            className={viewMode === 'grid' ? 'nawah-view-btn-active' : 'nawah-view-btn'}
            onClick={() => setViewMode('grid')}
            aria-pressed={viewMode === 'grid'}
          >
            <LayoutGrid className="nawah-icon-sm" />
            عرض الشبكة
          </button>
        </div>
      </div>

      {/* C. Archive table / Swiss grid */}
      {viewMode === 'table' ? renderDesktopTable() : renderDesktopGrid()}

      {/* D. Fixed bottom status bar (40px) */}
      <footer className="nawah-statusbar">
        <span>
          اضغط على أي صف لفتح الصور والطلب السريع في نفس المكان • الدفع عند الاستلام
          متاح لكل المحافظات • تنقل بالأسهم ↑↓
        </span>
        <span className="nawah-statusbar-end">
          <Truck className="nawah-icon-sm" />
          شحن سريع • ضمان سنتين
          {onBackToHome && (
            <button type="button" className="nawah-back-home" onClick={onBackToHome}>
              <ArrowLeft className="nawah-icon-sm" />
              العودة للرئيسية
            </button>
          )}
        </span>
      </footer>
    </>
  );

  // --- mobile shell (390px spec) -------------------------------------------
  const renderMobile = () => {
    const expanded = expandedRow;
    return (
      <>
        <header className={`nawah-m-header ${expanded ? 'nawah-m-header-expanded' : ''}`}>
          {expanded ? (
            <>
              <span className="nawah-m-header-expanded-text">
                {expanded.sku?.sku ?? ''} {expanded.displayName} | {fmt(expanded.product.price)}
              </span>
              <button
                type="button"
                onClick={() => setExpandedId(null)}
                aria-label={st('إغلاق المعاينة')}
              >
                <X className="nawah-icon" />
              </button>
            </>
          ) : (
            <>
              <MerchantLogoMark size={34} />
        <button type="button" className="nawah-brand" data-paradigm-wordmark onClick={resetAllFilters}>
                <span className="nawah-brand-dot" style={{ backgroundColor: accent }} aria-hidden="true" />
                <span className="nawah-brand-text">نَواة // NAWAH</span>
              </button>
              <div className="nawah-m-header-actions">
                <button
                  type="button"
                  className="nawah-m-icon-btn"
                  onClick={() => setMobileSearchOpen(true)}
                  aria-label={st('بحث')}
                >
                  <Search className="nawah-icon" />
                </button>
                <button
                  type="button"
                  className="nawah-m-icon-btn"
                  onClick={() => setCartOpen(true)}
                  aria-label={st('السلة')}
                >
                  <ShoppingCart className="nawah-icon" />
                  <span key={pulseKey} className="nawah-m-cart-count">
                    {String(cartQty).padStart(2, '0')}
                  </span>
                </button>
              </div>
            </>
          )}
        </header>

        <div className="nawah-m-pills">
          {categoryTabs.map((c) => (
            <button
              key={c}
              type="button"
              className={`nawah-m-pill ${activeCategory === c ? 'nawah-m-pill-active' : ''}`}
              onClick={() => {
                setCategory(c);
                setExpandedId(null);
              }}
              aria-pressed={activeCategory === c}
            >
              {MOBILE_CATEGORY_LABELS[c] ?? c} [{categoryCounts[c] ?? 0}]
            </button>
          ))}
        </div>

        <div className="nawah-m-rows">
          {filteredRows.map((r, idx) => {
            const isOpen = expandedId === r.product.id;
            return (
              <div key={r.product.id} className="nawah-m-row-wrap">
                <div
                  role="button"
                  tabIndex={0}
                  ref={(el) => {
                    if (el) rowRefs.current.set(r.product.id, el);
                    else rowRefs.current.delete(r.product.id);
                  }}
                  className={`nawah-m-row ${isOpen ? 'nawah-m-row-open' : ''}`}
                  style={{ scrollMarginTop: 84 }}
                  onClick={() => toggleExpand(r.product.id)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    onRowKeyDown(e, r, idx);
                  }}
                  aria-expanded={isOpen}
                >
                  <SmartStoreImage src={r.product.imageUrl} alt="" className="nawah-m-thumb" loading="lazy" />
                  <div className="nawah-m-row-info">
                    <span className="nawah-m-sku">{r.sku?.sku ?? 'NAWAH'}</span>
                    <span className="nawah-m-name">{r.displayName}</span>
                    <span className="nawah-m-spec">{r.sku?.specLine ?? r.product.description ?? ''}</span>
                  </div>
                  <div className="nawah-m-row-end">
                    <span className="nawah-m-price">{fmt(r.product.price)}</span>
                    {isOpen ? (
                      <span className="nawah-m-preview-tag">معاينة</span>
                    ) : (
                      <ChevronDown className="nawah-icon-sm" />
                    )}
                  </div>
                </div>
                {isOpen && (
                  <div
                    className="nawah-expand"
                    style={{ gridTemplateRows: panelGrown ? '1fr' : '0fr' }}
                  >
                    <div className="nawah-expand-inner">{renderExpandedPanel(r)}</div>
                  </div>
                )}
              </div>
            );
          })}
          {filteredRows.length === 0 && (
            <p className="nawah-empty">لا توجد قطع في هذا التصنيف.</p>
          )}
        </div>
        <p className="nawah-m-foot">
          الدفع عند الاستلام متاح لكل المحافظات • ضمان سنتين استبدال • شحن سريع
        </p>
      </>
    );
  };

  // --- mobile search bottom sheet (86dvh) ----------------------------------
  const renderMobileSearch = () => (
    <>
      <div className="nawah-sheet-backdrop" onClick={() => setMobileSearchOpen(false)} />
      <div className="nawah-sheet nawah-sheet-open" role="dialog" aria-label={st('بحث في الأرشيف')}>
        <div className="nawah-sheet-handle" aria-hidden="true" />
        <div className="nawah-palette-input-row">
          <Search className="nawah-icon" />
          <input
            autoFocus
            value={paletteQuery}
            onChange={(e) => setPaletteQuery(e.target.value)}
            onKeyDown={onPaletteKeyDown}
            placeholder="ابحث بالكود أو الاسم أو الخامة..."
            className="nawah-palette-input"
          />
          <button
            type="button"
            className="nawah-icon-btn"
            onClick={() => setMobileSearchOpen(false)}
            aria-label={st('إغلاق البحث')}
          >
            <X className="nawah-icon-sm" />
          </button>
        </div>
        <ul className="nawah-palette-list">
          {paletteResults.map((r) => (
            <li key={r.product.id}>
              <button
                type="button"
                className="nawah-palette-item"
                onClick={() => selectPaletteRow(r)}
              >
                <span className="nawah-palette-sku">{r.sku?.sku ?? '—'}</span>
                <span className="nawah-palette-name">{r.displayName}</span>
                <span className="nawah-palette-price">{fmt(r.product.price)}</span>
              </button>
            </li>
          ))}
          {paletteResults.length === 0 && (
            <li className="nawah-palette-empty">لا توجد نتائج مطابقة — جرّب كود أو اسم آخر</li>
          )}
        </ul>
      </div>
    </>
  );

  if (products.length === 0) return null;

  return (
    <div className="@container nawah-root" dir="rtl">
      <style>{NAWAH_CSS}</style>
      {isDesktop ? renderDesktop() : renderMobile()}
      {renderPreview()}
      {isDesktop && paletteOpen && renderPalette()}
      {!isDesktop && mobileSearchOpen && renderMobileSearch()}
      {cartOpen && (
        <div className="nawah-backdrop" onClick={() => setCartOpen(false)} aria-hidden="true" />
      )}
      {isDesktop ? (
        <aside
          className={`nawah-drawer ${cartOpen ? 'nawah-drawer-open' : ''}`}
          aria-hidden={!cartOpen}
        >
          {renderCartContent()}
        </aside>
      ) : (
        <div
          className={`nawah-sheet nawah-cart-sheet ${cartOpen ? 'nawah-sheet-open' : ''}`}
          aria-hidden={!cartOpen}
        >
          <div className="nawah-sheet-handle" aria-hidden="true" />
          {renderCartContent()}
        </div>
      )}
    </div>
  );
};

// Component-scoped styles (nawah- prefix; no index.css edits).
const NAWAH_CSS = `
.nawah-root,.nawah-root *{box-sizing:border-box}
.nawah-root{background:${PAPER};color:${CARBON};min-height:100%;overflow-x:clip;font-family:inherit;text-align:start}
.nawah-icon{width:20px;height:20px;flex-shrink:0}
.nawah-icon-sm{width:14px;height:14px;flex-shrink:0}
.nawah-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:999px;border:1px solid ${HAIRLINE};background:transparent;color:${CARBON};cursor:pointer;flex-shrink:0}
.nawah-topbar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:16px;height:64px;padding-inline:20px;background:${PAPER};border-bottom:1px solid ${HAIRLINE}}
.nawah-brand{display:flex;align-items:center;gap:10px;background:none;border:0;cursor:pointer;padding:0;color:${CARBON};font-family:inherit}
.nawah-brand-dot{width:7px;height:7px;flex-shrink:0}
.nawah-brand-text{font-weight:900;font-size:17px;letter-spacing:.02em;white-space:nowrap}
.nawah-telemetry{flex:1;text-align:center;font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:13px;color:${STEEL};margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nawah-topbar-end{display:flex;align-items:center;gap:10px}
.nawah-search-pill{display:flex;align-items:center;gap:6px;height:36px;padding-inline:14px;border:1px solid ${HAIRLINE};border-radius:999px;background:transparent;color:${STEEL};font-weight:700;font-size:12px;cursor:pointer;font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
.nawah-cart-btn{display:flex;align-items:center;gap:8px;height:40px;padding-inline:14px;border:1px solid ${ORANGE};border-radius:999px;background:transparent;font-weight:800;font-size:13px;cursor:pointer;color:${CARBON};font-family:inherit}
.nawah-cart-count{display:inline-block;font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-weight:700;color:${ORANGE};animation:nawahPulse .45s ease}
@keyframes nawahPulse{0%{transform:scale(1)}40%{transform:scale(1.35)}100%{transform:scale(1)}}
.nawah-toolbar{position:sticky;top:64px;z-index:25;display:flex;align-items:center;justify-content:space-between;gap:16px;height:54px;padding-inline:20px;background:${PAPER};border-bottom:1px solid ${HAIRLINE}}
.nawah-tabs{position:relative;display:flex;align-items:center;gap:4px;height:100%}
.nawah-tab{position:relative;z-index:1;height:34px;padding-inline:14px;border:0;background:transparent;color:${STEEL};font-weight:800;font-size:13px;cursor:pointer;border-radius:999px;transition:color .18s ease;white-space:nowrap;font-family:inherit}
.nawah-tab-active{color:${CHALK}}
.nawah-tab-indicator{position:absolute;top:50%;transform:translateY(-50%);height:34px;background:${CARBON};border-radius:999px;transition:left .25s ease,width .25s ease;z-index:0}
.nawah-view-toggle{display:flex;align-items:center;gap:8px}
.nawah-view-btn,.nawah-view-btn-active{display:flex;align-items:center;gap:6px;height:34px;padding-inline:12px;border:1px solid ${HAIRLINE};border-radius:999px;background:transparent;color:${STEEL};font-weight:700;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap}
.nawah-view-btn-active{border-color:${CARBON};color:${CHALK};background:${CARBON}}
.nawah-view-sep{color:${STEEL};font-size:13px}
.nawah-table-scroll{overflow-x:auto}
.nawah-table-inner{min-width:1020px}
.nawah-cols{display:grid;grid-template-columns:96px minmax(220px,1.4fr) minmax(240px,1.8fr) 130px 125px 150px;align-items:center;gap:0 12px;padding-inline:20px}
.nawah-header-row{height:44px;border-bottom:1px solid ${HAIRLINE};font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:11px;color:${STEEL};font-weight:700}
.nawah-header-label{font-size:12px;font-family:inherit}
.nawah-sort-btn{display:inline-flex;align-items:center;gap:4px;background:none;border:0;padding:0;cursor:pointer;color:inherit;font:inherit;font-weight:700}
.nawah-sort-arrow{width:12px;height:12px;color:${ORANGE}}
.nawah-sort-arrow-idle{color:${HAIRLINE}}
.nawah-row-wrap{border-bottom:1px solid ${HAIRLINE}}
.nawah-row{position:relative;min-height:64px;cursor:pointer;background:${PAPER};transition:background-color .11s ease,color .11s ease}
.nawah-row:focus-visible{outline:2px solid ${ORANGE};outline-offset:-2px}
.nawah-edgebar{position:absolute;inset-inline-start:0;top:0;bottom:0;width:4px;background:${ORANGE};transform:scaleY(0);transform-origin:center;transition:transform .16s ease}
.nawah-sku{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:13px;font-weight:700;white-space:nowrap}
.nawah-title{font-weight:800;font-size:15px;transition:transform .15s ease;display:flex;align-items:center;gap:8px;min-width:0}
.nawah-mini-badge{font-size:10px;font-weight:800;color:${ORANGE};border:1px solid ${ORANGE};border-radius:999px;padding:2px 8px;white-space:nowrap}
.nawah-spec{font-size:12.5px;color:${STEEL};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nawah-stock-cell{display:flex}
.nawah-stock{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;white-space:nowrap}
.nawah-dot{width:8px;height:8px;border-radius:999px;flex-shrink:0}
.nawah-price{font-variant-numeric:tabular-nums;font-weight:900;font-size:15px;white-space:nowrap}
.nawah-buy{position:relative;display:flex;align-items:center;justify-content:flex-end;min-height:40px}
.nawah-plus{display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:999px;border:1px solid ${HAIRLINE};background:transparent;color:${CARBON};cursor:pointer;transition:opacity .11s ease,transform .11s ease}
.nawah-plus .nawah-icon{width:18px;height:18px}
.nawah-openpill{position:absolute;inset-inline-end:0;display:flex;align-items:center;height:36px;padding-inline:14px;border-radius:999px;background:${ORANGE};color:#fff;font-size:12px;font-weight:800;white-space:nowrap;opacity:0;transform:translateX(6px) scale(.92);transition:opacity .11s ease,transform .11s ease;pointer-events:none}
.nawah-close-pill{display:flex;align-items:center;gap:6px;height:36px;padding-inline:14px;border-radius:999px;background:${ORANGE};color:#fff;font-size:12px;font-weight:800;white-space:nowrap}
@media (hover:hover) and (pointer:fine){
.nawah-row:hover{background:${CARBON};color:${CHALK}}
.nawah-row:hover .nawah-spec{color:rgba(250,249,246,.65)}
.nawah-row:hover .nawah-sku{color:${ORANGE}}
.nawah-row:hover .nawah-edgebar{transform:scaleY(1)}
.nawah-row:hover .nawah-title{transform:translateX(-4px)}
.nawah-row:hover .nawah-plus{opacity:0;transform:scale(.6);pointer-events:none}
.nawah-row:hover .nawah-openpill{opacity:1;transform:translateX(0) scale(1)}
.nawah-row:hover .nawah-mini-badge{color:${ORANGE};border-color:${ORANGE}}
.nawah-grid-card:hover{transform:translateY(-2px);border-color:${CARBON}}
}
.nawah-row-open{background:${CARBON} !important;color:${CHALK}}
.nawah-row-open .nawah-spec{color:rgba(250,249,246,.65)}
.nawah-row-open .nawah-sku{color:${ORANGE}}
.nawah-row-open .nawah-edgebar{transform:scaleY(1)}
.nawah-expand{display:grid;transition:grid-template-rows .38s ease}
.nawah-expand-inner{overflow:hidden;min-height:0}
.nawah-panel{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:24px;background:${CHALK};border-top:1px solid ${HAIRLINE};padding:24px 20px}
.nawah-panel-media{display:flex;flex-direction:column;gap:14px;min-width:0}
.nawah-photo-wrap{position:relative;aspect-ratio:16/10;overflow:hidden;background:#E8E7E2}
.nawah-photo{width:100%;height:100%;object-fit:cover;display:block;animation:nawahWipe .32s ease .08s both}
@keyframes nawahWipe{from{clip-path:inset(0 0 100% 0);transform:scale(1.04)}to{clip-path:inset(0 0 0% 0);transform:scale(1)}}
.nawah-photo-sku{position:absolute;top:10px;inset-inline-start:10px;background:rgba(18,19,21,.85);color:${CHALK};font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:11px;font-weight:700;padding:4px 8px}
.nawah-thumbs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.nawah-thumb{display:flex;flex-direction:column;gap:4px;border:1px solid ${HAIRLINE};background:transparent;padding:0;cursor:pointer;text-align:start;font-family:inherit}
.nawah-thumb img{width:100%;height:56px;object-fit:cover;display:block}
.nawah-thumb span{font-size:10.5px;font-weight:700;color:${STEEL};padding:0 6px 6px}
.nawah-thumb-active{border-color:${ORANGE}}
.nawah-thumb-active span{color:${ORANGE}}
.nawah-pill-group{display:flex;flex-direction:column;gap:8px}
.nawah-pill-group-label{font-size:11px;font-weight:800;color:${STEEL};font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
.nawah-pills{display:flex;flex-wrap:wrap;gap:8px}
.nawah-pill{border:1px solid ${HAIRLINE};background:transparent;border-radius:999px;padding:8px 14px;font-size:12.5px;font-weight:700;color:${CARBON};cursor:pointer;font-family:inherit}
.nawah-pill-active{border-color:${ORANGE};color:${ORANGE}}
.nawah-badges{display:flex;flex-wrap:wrap;gap:6px}
.nawah-badge{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:11px;font-weight:700;border:1px solid ${HAIRLINE};border-radius:999px;padding:5px 10px;color:${STEEL}}
.nawah-panel-desc{font-size:13px;line-height:1.7;color:${STEEL};margin:0}
.nawah-panel-cod{display:flex;flex-direction:column;gap:14px;min-width:0}
.nawah-cod-title{font-weight:900;font-size:15px;margin:0}
.nawah-bundle-cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.nawah-bundle-card{display:flex;flex-direction:column;gap:2px;align-items:flex-start;border:1px solid ${HAIRLINE};border-radius:12px;background:transparent;padding:12px;cursor:pointer;text-align:start;color:${CARBON};font-family:inherit}
.nawah-bundle-card-active{border-color:${ORANGE};box-shadow:0 0 0 1px ${ORANGE}}
.nawah-bundle-card-label{font-size:12px;font-weight:800}
.nawah-bundle-card-price{font-size:15px;font-weight:900;font-variant-numeric:tabular-nums}
.nawah-bundle-card-note{font-size:11px;font-weight:700;color:${ORANGE}}
.nawah-cod-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.nawah-cod-fields-stacked{display:flex;flex-direction:column;gap:10px}
.nawah-cod-group{display:flex;flex-direction:column;gap:4px;animation:nawahCodIn .26s ease both}
@keyframes nawahCodIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.nawah-field-label{font-size:11.5px;font-weight:800}
.nawah-input{width:100%;padding:10px 12px;border:1px solid ${HAIRLINE};border-radius:10px;background:${CHALK};font:inherit;font-size:13px;font-weight:700;color:${CARBON}}
.nawah-input:focus{outline:2px solid ${ORANGE};outline-offset:0;border-color:${ORANGE}}
.nawah-field-error{font-size:11px;font-weight:700;color:${ERROR_RED}}
.nawah-cod-total-row{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700}
.nawah-cod-total{font-size:18px;font-weight:900;font-variant-numeric:tabular-nums}
.nawah-cod-error{font-size:12px;font-weight:800;color:${ERROR_RED};margin:0}
.nawah-cod-actions{display:flex;flex-direction:column;gap:8px}
.nawah-cod-cta{width:100%;padding:14px;border:0;border-radius:999px;font-size:14px;font-weight:900;cursor:pointer;transition:transform .12s ease,background-color .12s ease;font-family:inherit}
.nawah-cod-cta:hover{background-color:${ORANGE_HOVER} !important}
.nawah-cod-cta:active{transform:scale(.98)}
.nawah-cod-cta:disabled{opacity:.55;cursor:default}
.nawah-cod-add{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:11px;border:1px solid ${CARBON};border-radius:999px;background:transparent;font-size:13px;font-weight:800;cursor:pointer;color:${CARBON};font-family:inherit}
.nawah-cod-assurance{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;color:${STEEL};margin:0}
.nawah-receipt{display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;border:1px solid ${HAIRLINE};border-radius:12px;padding:24px 16px;background:${CHALK}}
.nawah-receipt-icon{width:40px;height:40px;color:${GREEN}}
.nawah-receipt-title{font-weight:900;font-size:16px;margin:0}
.nawah-receipt-sku{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:12px;font-weight:700;margin:0}
.nawah-receipt-summary{font-size:13px;color:${STEEL};margin:0}
.nawah-receipt-total{font-size:14px;margin:0}
.nawah-receipt-cod{color:${STEEL}}
.nawah-receipt-note{font-size:12px;color:${STEEL};margin:0}
.nawah-receipt-wa{display:inline-flex;padding:10px 18px;border-radius:999px;background:${GREEN};color:#fff;font-weight:800;font-size:13px;text-decoration:none}
.nawah-receipt-close{border:0;background:none;cursor:pointer;font-weight:800;font-size:12.5px;color:${CARBON};text-decoration:underline;font-family:inherit}
.nawah-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding:20px}
.nawah-grid-card{border:1px solid ${HAIRLINE};background:${CHALK};cursor:pointer;text-align:start;padding:0;overflow:hidden;transition:transform .18s ease,border-color .18s ease;color:${CARBON};font-family:inherit}
.nawah-grid-card:focus-visible{outline:2px solid ${ORANGE};outline-offset:-2px}
.nawah-grid-card-open{border-color:${CARBON}}
.nawah-grid-img-wrap{position:relative;aspect-ratio:4/3;overflow:hidden;background:#E8E7E2}
.nawah-grid-img-wrap img{width:100%;height:100%;object-fit:cover;display:block}
.nawah-grid-sku{position:absolute;top:10px;inset-inline-start:10px;background:rgba(18,19,21,.85);color:${CHALK};font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:11px;padding:4px 8px}
.nawah-grid-info{display:flex;flex-direction:column;gap:6px;padding:14px}
.nawah-grid-name{font-weight:900;font-size:15px;margin:0}
.nawah-grid-spec{font-size:12px;color:${STEEL};margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nawah-grid-foot{display:flex;align-items:center;gap:10px;margin-top:4px}
.nawah-plus-grid{width:32px;height:32px;margin-inline-start:auto}
.nawah-grid-expand{grid-column:1/-1}
.nawah-statusbar{position:sticky;bottom:0;z-index:25;display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:40px;padding:8px 20px;background:${PAPER};border-top:1px solid ${HAIRLINE};font-size:12px;font-weight:700;color:${STEEL}}
.nawah-statusbar-end{display:flex;align-items:center;gap:12px;white-space:nowrap}
.nawah-back-home{display:inline-flex;align-items:center;gap:4px;border:0;background:none;cursor:pointer;font:inherit;font-weight:800;color:${CARBON}}
.nawah-empty{padding:32px 20px;text-align:center;color:${STEEL};font-weight:700}
.nawah-palette-backdrop{position:fixed;inset:0;z-index:60;background:rgba(18,19,21,.45);backdrop-filter:blur(8px);display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 16px}
.nawah-palette-panel{width:100%;max-width:560px;background:${CHALK};border:1px solid ${CARBON};border-radius:14px;overflow:hidden;animation:nawahPop .18s ease both}
@keyframes nawahPop{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:scale(1)}}
.nawah-palette-input-row{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid ${HAIRLINE}}
.nawah-palette-input{flex:1;border:0;background:none;font:inherit;font-size:14px;font-weight:700;color:${CARBON};min-width:0}
.nawah-palette-input:focus{outline:none}
.nawah-kbd{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:10px;border:1px solid ${HAIRLINE};border-radius:6px;padding:3px 6px;color:${STEEL}}
.nawah-palette-list{list-style:none;margin:0;padding:6px;max-height:320px;overflow-y:auto}
.nawah-palette-item{display:flex;align-items:center;gap:12px;width:100%;border:0;background:none;padding:10px 12px;border-radius:10px;cursor:pointer;text-align:start;color:${CARBON};font-family:inherit}
.nawah-palette-item-active{background:${CARBON};color:${CHALK}}
.nawah-palette-sku{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:12px;font-weight:700;color:${ORANGE}}
.nawah-palette-name{flex:1;font-size:13.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nawah-palette-price{font-weight:900;font-variant-numeric:tabular-nums;font-size:13px}
.nawah-palette-empty{padding:18px;text-align:center;color:${STEEL};font-size:13px;font-weight:700}
.nawah-palette-hint{margin:0;padding:10px 16px;border-top:1px solid ${HAIRLINE};font-size:11px;color:${STEEL};font-weight:700}
.nawah-preview{position:fixed;left:0;top:0;z-index:45;width:290px;background:${CHALK};border:1px solid ${CARBON};box-shadow:0 18px 40px rgba(18,19,21,.28);pointer-events:none;transition:opacity .15s ease;will-change:transform}
.nawah-preview-strip{height:150px;overflow:hidden;background:#E8E7E2}
.nawah-preview-film{display:flex;flex-direction:column;transition:transform .26s ease}
.nawah-preview-film img{width:100%;height:150px;object-fit:cover;flex-shrink:0;display:block}
.nawah-preview-body{padding:12px 14px}
.nawah-preview-name{font-weight:900;font-size:14px;margin:0 0 4px}
.nawah-preview-mono{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:11px;color:${STEEL};margin:0}
.nawah-backdrop{position:fixed;inset:0;z-index:55;background:rgba(18,19,21,.45)}
.nawah-drawer{position:fixed;top:0;bottom:0;inset-inline-end:0;z-index:56;width:min(420px,94vw);background:${CHALK};border-inline-start:1px solid ${CARBON};overflow-y:auto;transition:transform .34s ease;transform:translateX(-110%)}
.nawah-drawer-open{transform:translateX(0)}
[dir="ltr"] .nawah-drawer{transform:translateX(110%)}
[dir="ltr"] .nawah-drawer-open{transform:translateX(0)}
.nawah-cart{display:flex;flex-direction:column;gap:14px;padding:20px}
.nawah-cart-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.nawah-cart-title{font-size:16px;font-weight:900;margin:0}
.nawah-cart-empty{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;color:${STEEL};font-weight:700;font-size:13px;line-height:1.8;margin:0;padding:24px 0}
.nawah-cart-empty p{margin:0}
.nawah-ship-progress{display:flex;flex-direction:column;gap:6px}
.nawah-ship-progress-label{font-size:12px;font-weight:800;margin:0}
.nawah-ship-bar{height:6px;background:#E8E7E2;border-radius:999px;overflow:hidden}
.nawah-ship-bar span{display:block;height:100%;background:${ORANGE};border-radius:999px;transform-origin:right;transition:transform .4s ease}
.nawah-cart-items{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.nawah-cart-item{display:flex;align-items:center;gap:10px;border:1px solid ${HAIRLINE};border-radius:12px;padding:8px}
.nawah-cart-thumb{width:52px;height:52px;object-fit:cover;border-radius:8px;flex-shrink:0}
.nawah-cart-item-info{flex:1;min-width:0}
.nawah-cart-item-name{font-size:13px;font-weight:800;margin:0 0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nawah-cart-item-price{font-size:12px;color:${STEEL};margin:0;font-variant-numeric:tabular-nums}
.nawah-qty{display:flex;align-items:center;gap:2px;border:1px solid ${HAIRLINE};border-radius:999px;padding:2px;flex-shrink:0}
.nawah-qty button{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;background:none;cursor:pointer;color:${CARBON}}
.nawah-qty span{min-width:20px;text-align:center;font-weight:800;font-size:13px}
.nawah-cart-bundle{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:800;color:${ORANGE};margin:0}
.nawah-upsell{display:flex;align-items:center;gap:8px;width:100%;border:1px dashed ${ORANGE};border-radius:12px;background:transparent;padding:12px;cursor:pointer;font-size:12.5px;font-weight:800;color:${CARBON};text-align:start;font-family:inherit}
.nawah-cart-totals{display:flex;flex-direction:column;gap:6px;border-top:1px solid ${HAIRLINE};padding-top:12px}
.nawah-totals-row{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700}
.nawah-cart-grand{font-size:16px;font-weight:900}
.nawah-cart-cod-title{font-size:13px;font-weight:900;margin:4px 0 0}
.nawah-m-header{position:sticky;top:0;z-index:30;display:flex;align-items:center;justify-content:space-between;gap:12px;height:52px;padding-inline:14px;background:${PAPER};border-bottom:1px solid ${HAIRLINE}}
.nawah-m-header-expanded{background:${CARBON};color:${CHALK}}
.nawah-m-header-expanded-text{font-size:12.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
.nawah-m-header-expanded button{display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:999px;border:1px solid rgba(250,249,246,.4);background:none;color:${CHALK};cursor:pointer;flex-shrink:0}
.nawah-m-header-actions{display:flex;align-items:center;gap:8px}
.nawah-m-icon-btn{position:relative;display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:999px;border:1px solid ${HAIRLINE};background:transparent;color:${CARBON};cursor:pointer}
.nawah-m-cart-count{position:absolute;top:-4px;inset-inline-end:-4px;background:${ORANGE};color:#fff;font-size:9px;font-weight:900;border-radius:999px;padding:2px 5px;font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace}
.nawah-m-pills{display:flex;gap:8px;overflow-x:auto;padding:12px 14px;scrollbar-width:none}
.nawah-m-pills::-webkit-scrollbar{display:none}
.nawah-m-pill{flex-shrink:0;border:1px solid ${HAIRLINE};border-radius:999px;background:transparent;padding:8px 14px;font-size:12.5px;font-weight:800;color:${CARBON};cursor:pointer;white-space:nowrap;font-family:inherit}
.nawah-m-pill-active{background:${CARBON};color:${CHALK};border-color:${CARBON}}
.nawah-m-rows{display:flex;flex-direction:column;padding:0 14px 16px}
.nawah-m-row-wrap{border-bottom:1px solid ${HAIRLINE}}
.nawah-m-row{position:relative;display:flex;align-items:center;gap:12px;padding:12px 0;cursor:pointer;background:${PAPER}}
.nawah-m-row:focus-visible{outline:2px solid ${ORANGE};outline-offset:-2px}
.nawah-m-row-open{border-inline-start:3px solid ${ORANGE};padding-inline-start:10px}
.nawah-m-thumb{width:48px;height:48px;object-fit:cover;flex-shrink:0;background:#E8E7E2}
.nawah-m-row-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.nawah-m-sku{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:11px;font-weight:700;color:${STEEL}}
.nawah-m-name{font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nawah-m-spec{font-size:11.5px;color:${STEEL};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nawah-m-row-end{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0}
.nawah-m-price{font-weight:900;font-size:14px;font-variant-numeric:tabular-nums}
.nawah-m-preview-tag{font-size:10px;font-weight:800;color:${ORANGE}}
.nawah-m-foot{padding:0 14px 20px;font-size:11.5px;font-weight:700;color:${STEEL};margin:0}
.nawah-sheet{position:fixed;left:0;right:0;bottom:0;z-index:56;height:86dvh;background:${CHALK};border-top:1px solid ${CARBON};border-radius:18px 18px 0 0;overflow-y:auto;transform:translateY(102%);transition:transform .34s ease}
.nawah-sheet-open{transform:translateY(0)}
.nawah-sheet-handle{width:44px;height:4px;border-radius:999px;background:${HAIRLINE};margin:10px auto 0;flex-shrink:0}
.nawah-sheet-backdrop{position:fixed;inset:0;z-index:55;background:rgba(18,19,21,.45)}
.nawah-sheet .nawah-cart{padding-top:8px}
.nawah-sheet .nawah-cod-cta{position:sticky;bottom:12px}
@container (max-width: 900px){
.nawah-telemetry{display:none}
.nawah-toolbar{flex-wrap:wrap;height:auto;padding-block:8px;gap:8px}
.nawah-topbar{padding-inline:12px;gap:10px}
.nawah-search-pill{display:none}
.nawah-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width: 640px){
.nawah-panel{grid-template-columns:1fr;padding:16px 14px}
.nawah-grid{grid-template-columns:1fr}
.nawah-statusbar{flex-wrap:wrap}
}
@media (prefers-reduced-motion: reduce){
.nawah-expand,.nawah-preview,.nawah-preview-film,.nawah-photo,.nawah-cod-group,.nawah-palette-panel,.nawah-drawer,.nawah-sheet,.nawah-tab-indicator,.nawah-row,.nawah-title,.nawah-edgebar,.nawah-openpill,.nawah-plus,.nawah-cart-count,.nawah-ship-bar span,.nawah-grid-card{transition:none !important;animation:none !important}
}
`;
