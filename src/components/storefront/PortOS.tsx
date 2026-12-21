// ============================================================================
// PortOS — PORT OS / بُورت — dark gaming / PC-hardware store as a Studio OS.
//
// A windowed OS desktop (Tiled / Float) built on the shared, themeable
// StudioOSShell (./StudioOSShell.tsx). The shell owns the window manager
// (mode, open/minimize/focus/z-order, gutters, drag, hotkeys, Spotlight
// modal); this file owns everything Port-specific: the OS bar, the
// explorer / inspector / checkout windows, compare.app + cart.app,
// the ⌘K Spotlight content, and the mobile window-switcher UI.
//
// Data: PORT_CONFIG from ../templateFeatures.ts (8 SKUs port-1..8 +
// grip-tape upsell + bundle math). Products come in through props
// (resolved 20: 8 SKUs first, then 12 pool electronics) — this file
// never invents a photo URL; it only renders product.imageUrl.
// Bundle rule (FIXED COMBO, not qty-2): mouse Z1 (2,890) + glass pad
// (1,050) = 3,940 − 450 = 3,490. The COD bundle is a 2-line order
// (Z1 + pad) with totalOverride 3,490. Cart-level discount comes from
// the parent's bundleResult (fixedCombo Z1 + 'ماوس باد', save 450).
// COD uses paymentMethod 'cash_on_delivery' via onCodSubmit;
// InstaPay + Vodafone Cash are untouched.
// ============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import type { CSSProperties } from 'react';
import {
  Check,
  ChevronDown,
  Command,
  Flame,
  FolderTree,
  Minus,
  Play,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  User,
  X,
  Zap,
} from 'lucide-react';
import { StudioOSShell } from './StudioOSShell';
import type { OSWindowDef, StudioOSHandle, StudioOSTheme } from './StudioOSShell';
import { PORT_CONFIG, codShipping } from '../templateFeatures';
import type { BundleResult, PortColorway, PortSku } from '../templateFeatures';
import type { CodFields, CodLineInput, CodOrder, CodSubmitResult } from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y, validateCheckoutFields, type CheckoutA11y } from './checkoutFieldA11y';
import { useShippingSettings } from './shippingSettingsContext';
import type { CartItem, CustomProduct } from '../../types';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface PortOSProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile';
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

// ---------------------------------------------------------------------------
// Port theme tokens (passed to the shell as StudioOSTheme)
// ---------------------------------------------------------------------------

export const PORT_THEME: StudioOSTheme = {
  canvas: '#090A0D',
  bar: '#0D0F14',
  surface: '#13151B',
  chrome: '#161922',
  input: '#0E1015',
  text: '#F3F5F7',
  secondary: '#98A0B0',
  muted: '#5F6778',
  accent: '#00E599',
  accentHover: '#14F2A8',
  accentGlow: 'rgba(0,229,153,0.22)',
  amber: '#FFB800',
  border: '#262A35',
  activeBorder: '#00E599',
  radius: 10,
  dotGrid: 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
};

/** Governorates — same list as CodQuickOrder (its GOVERNORATES is not
 *  exported, so the list is copied here verbatim). */
const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

const STANDARD_MOUSE_GRAMS = 88;
const PHONE_RE = /^01[0-9]{9}$/;
const WAIT = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

const parseGrams = (s: string): number | null => {
  const m = s.match(/(\d+)\s*g/i);
  return m ? Number(m[1]) : null;
};
const parseHz = (s: string): number | null => {
  const m = s.match(/(\d+)\s*Hz/i);
  return m ? Number(m[1]) : null;
};
const parseHours = (s: string): number | null => {
  const m = s.match(/(\d+)\s*(?:ساعة|h)/i);
  return m ? Number(m[1]) : null;
};
const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------------------
// Shared core state (desktop + mobile)
// ---------------------------------------------------------------------------

type BundleSel = 'single' | 'pro';
type CheckoutSource = 'active' | 'cart';
type InspectorTab = 'preview' | 'specs' | 'weight';

interface CodFormState {
  name: string;
  phone: string;
  governorate: string;
  address: string;
}

interface PortCore {
  products: CustomProduct[];
  productById: Map<string, CustomProduct>;
  skuById: Map<string, PortSku>;
  activeSku: PortSku;
  activeProduct: CustomProduct | undefined;
  activeId: string;
  setActive: (productId: string) => void;
  colorwayIdx: number;
  setColorwayIdx: (i: number) => void;
  colorway: PortColorway | undefined;
  photoKey: number;
  folders: { name: string; count: number; skus: PortSku[]; hot: boolean }[];
  expanded: Set<string>;
  toggleFolder: (name: string) => void;
  bundleSel: BundleSel;
  setBundleSel: (b: BundleSel) => void;
  checkoutSource: CheckoutSource;
  setCheckoutSource: (s: CheckoutSource) => void;
  inspectorTab: InspectorTab;
  setInspectorTab: (t: InspectorTab) => void;
  cliCommand: string;
  cliShown: string;
  padProduct: CustomProduct | undefined;
  z1Product: CustomProduct | undefined;
  z1Sku: PortSku;
  padSku: PortSku | undefined;
  cod: CodFormState;
  setCodField: (k: keyof CodFormState, v: string) => void;
  codErrors: Partial<Record<keyof CodFormState, string>>;
  checkoutA11y: CheckoutA11y;
  blurCodField: (k: 'name' | 'phone' | 'address', v: string) => void;
  execPhase: 'idle' | 'running' | 'done';
  execSteps: string[];
  execError: string | null;
  receiptId: string | null;
  submitCod: () => Promise<void>;
  resetExec: () => void;
  codTotal: number;
  codNote: string | undefined;
  compareId: string;
  setCompareId: (id: string) => void;
  compareSku: PortSku | undefined;
  compareProduct: CustomProduct | undefined;
  spotQuery: string;
  setSpotQuery: (q: string) => void;
}

function usePortCore(props: PortOSProps): PortCore {
  const { products, bundleResult, grandTotal, freeShipThreshold, onCodSubmit } = props;
  const threshold = freeShipThreshold ?? PORT_CONFIG.freeShipThreshold;

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const skuById = useMemo(() => new Map(PORT_CONFIG.skus.map((s) => [s.productId, s])), []);

  const [activeId, setActiveId] = useState('port-1');
  const [colorwayIdx, setColorwayIdx] = useState(0);
  const [photoKey, setPhotoKey] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['ماوسات جيمينج']));
  const [bundleSel, setBundleSelState] = useState<BundleSel>('single');
  const [checkoutSource, setCheckoutSource] = useState<CheckoutSource>('active');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('preview');
  const [compareId, setCompareId] = useState('port-2');
  const [spotQuery, setSpotQuery] = useState('');
  const [cod, setCod] = useState<CodFormState>({ name: '', phone: '', governorate: GOVERNORATES[0], address: '' });
  const { settings: merchantSettings } = useShippingSettings();
  const [codErrors, setCodErrors] = useState<Partial<Record<keyof CodFormState, string>>>({});
  const checkoutA11y = useCheckoutA11y();
  const [execPhase, setExecPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [execSteps, setExecSteps] = useState<string[]>([]);
  const [execError, setExecError] = useState<string | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [cliShown, setCliShown] = useState('');

  const activeSku = skuById.get(activeId) ?? PORT_CONFIG.skus[0];
  const activeProduct = productById.get(activeId);
  const z1Sku = PORT_CONFIG.skus[0];
  const z1Product = productById.get('port-1');
  const padSku = skuById.get('port-5');
  const padProduct = productById.get('port-5');
  const compareSku = skuById.get(compareId);
  const compareProduct = productById.get(compareId);
  const colorway = activeSku.colorways?.[colorwayIdx];

  const setActive = (productId: string) => {
    if (!skuById.has(productId)) return;
    setActiveId(productId);
    setColorwayIdx(0);
    setPhotoKey((k) => k + 1);
    setCheckoutSource('active');
    setReceiptId(null);
    setExecPhase('idle');
    setExecSteps([]);
  };

  const setBundleSel = (b: BundleSel) => {
    setBundleSelState(b);
    setCheckoutSource('active');
  };

  const toggleFolder = (name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const folders = useMemo(() => {
    const order: string[] = [];
    PORT_CONFIG.skus.forEach((s) => {
      if (!order.includes(s.category)) order.push(s.category);
    });
    return order.map((name) => ({
      name,
      // Adapted catalogs rename product categories; the folder
      // still holds its SKUs, so never show a 0 count (Task A).
      count: Math.max(
        products.filter((p) => p.category === name).length,
        PORT_CONFIG.skus.filter((s) => s.category === name).length,
      ),
      skus: PORT_CONFIG.skus.filter((s) => s.category === name),
      hot: name === 'باقات السيت-أب',
    }));
  }, [products]);

  // Live reactive CLI command: rewrites on SKU / colorway / bundle switch.
  const cliCommand = useMemo(() => {
    const bundle = checkoutSource === 'cart' ? 'cart' : bundleSel;
    return `$ order --sku ${activeSku.sku} --bundle ${bundle} --pay COD`;
  }, [activeSku.sku, bundleSel, checkoutSource]);

  // Crisp 180ms scramble / type-in transition on every CLI rewrite.
  useEffect(() => {
    if (reducedMotion()) {
      setCliShown(cliCommand);
      return;
    }
    const target = cliCommand;
    let step = 0;
    const chars = 'ABCDEFGH0123456789#$--';
    const iv = window.setInterval(() => {
      step += 1;
      if (step >= 6) {
        setCliShown(target);
        window.clearInterval(iv);
        return;
      }
      const reveal = Math.floor((step / 6) * target.length);
      let rest = '';
      for (let i = reveal; i < target.length; i++) {
        rest += chars[Math.floor(Math.random() * chars.length)];
      }
      setCliShown(target.slice(0, reveal) + rest);
    }, 30);
    return () => window.clearInterval(iv);
  }, [cliCommand]);

  const setCodField = (k: keyof CodFormState, v: string) => {
    setCod((prev) => ({ ...prev, [k]: v }));
    setCodErrors((prev) => (prev[k] ? { ...prev, [k]: undefined } : prev));
  };
  const blurCodField = (k: 'name' | 'phone' | 'address', v: string) => {
    const err = checkoutA11y.validateField(k, v);
    setCodErrors((prev) => ({ ...prev, [k]: err }));
  };

  // -- COD order construction ------------------------------------------------
  const buildCodOrder = (): { lines: CodLineInput[]; total: number; note?: string; sku: string } => {
    if (checkoutSource === 'cart') {
      const lines: CodLineInput[] = bundleResult.lines.map((l) => ({
        product: l,
        size: l.selectedSize ?? '',
        color: l.selectedColor ?? '',
        qty: l.quantity,
        unitPrice: l.price,
      }));
      return { lines, total: grandTotal, note: bundleResult.label, sku: 'CART' };
    }
    if (bundleSel === 'pro' && z1Product && padProduct) {
      return {
        lines: [
          { product: z1Product, size: '', color: colorway?.name ?? '', qty: 1, unitPrice: z1Product.price },
          { product: padProduct, size: '', color: '', qty: 1, unitPrice: padProduct.price },
        ],
        total: PORT_CONFIG.bundlePrice,
        note: `باقة البرو — وفرت ${PORT_CONFIG.bundleSave} ج.م + شحن مجاني`,
        sku: z1Sku.sku,
      };
    }
    const p = activeProduct;
    if (!p) return { lines: [], total: 0, sku: activeSku.sku };
    const subtotal = p.price;
    const shipping = codShipping(subtotal, threshold, false, { governorate: cod.governorate, settings: merchantSettings });
    return {
      lines: [{ product: p, size: '', color: colorway?.name ?? '', qty: 1, unitPrice: p.price }],
      total: subtotal + shipping,
      sku: activeSku.sku,
    };
  };

  const codTotal = useMemo(() => buildCodOrder().total, [checkoutSource, bundleSel, activeProduct, colorway, bundleResult, grandTotal]); // eslint-disable-line react-hooks/exhaustive-deps
  const codNote = useMemo(() => buildCodOrder().note, [checkoutSource, bundleSel, activeProduct, bundleResult]); // eslint-disable-line react-hooks/exhaustive-deps

  const submitCod = async () => {
    // L3 shared bounds + stricter Egyptian-mobile rule.
    const errors: Partial<Record<keyof CodFormState, string>> =
      validateCheckoutFields({ name: cod.name, phone: cod.phone, address: cod.address });
    if (!PHONE_RE.test(cod.phone.trim())) errors.phone = 'رقم موبايل مصري صحيح يبدأ بـ 01 (11 رقم)';
    if (!cod.governorate) errors.governorate = 'اختار المحافظة';
    setCodErrors(errors);
    checkoutA11y.setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    const order = buildCodOrder();
    if (order.lines.length === 0) return;
    setExecPhase('running');
    setExecSteps([]);
    setExecError(null);
    const step1 = '> verifying_order... [OK]';
    const step2 = `> reserving_sku ${order.sku}... [OK]`;
    await WAIT(180);
    setExecSteps([step1]);
    await WAIT(220);
    setExecSteps([step1, step2]);
    await WAIT(250);
    const res = await onCodSubmit(
      { name: cod.name.trim(), phone: cod.phone.trim(), governorate: cod.governorate, address: cod.address.trim() },
      { lines: order.lines, total: order.total, discountNote: order.note },
    );
    if (res.ok && res.orderId) {
      setReceiptId(res.orderId);
      setExecSteps([step1, step2, `✓ ORDER #${res.orderId} CONFIRMED`]);
      setExecPhase('done');
    } else {
      setExecError(res.error ?? 'تعذر تنفيذ الطلب — حاول مرة أخرى');
      setExecPhase('idle');
    }
  };

  const resetExec = () => {
    setExecPhase('idle');
    setExecSteps([]);
    setReceiptId(null);
    setExecError(null);
  };

  return {
    products,
    productById,
    skuById,
    activeSku,
    activeProduct,
    activeId,
    setActive,
    colorwayIdx,
    setColorwayIdx,
    colorway,
    photoKey,
    folders,
    expanded,
    toggleFolder,
    bundleSel,
    setBundleSel,
    checkoutSource,
    setCheckoutSource,
    inspectorTab,
    setInspectorTab,
    cliCommand,
    cliShown,
    padProduct,
    z1Product,
    z1Sku,
    padSku,
    cod,
    setCodField,
    codErrors,
    checkoutA11y,
    blurCodField,
    execPhase,
    execSteps,
    execError,
    receiptId,
    submitCod,
    resetExec,
    codTotal,
    codNote,
    compareId,
    setCompareId,
    compareSku,
    compareProduct,
    spotQuery,
    setSpotQuery,
  };
}

// ---------------------------------------------------------------------------
// Small shared bits
// ---------------------------------------------------------------------------

const mono: CSSProperties = {
  fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};

function Stars({ rating }: { rating: number }) {
  return (
    <span className="port-stars" aria-label={`تقييم ${rating} من 5`}>
      <Star size={13} fill="#FFB800" color="#FFB800" />
      <span>{rating.toFixed(1)}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// WINDOW 1 — explorer.sys // شجرة الأقسام
// ---------------------------------------------------------------------------

function ExplorerBody({ core }: { core: PortCore }) {
  return (
    <div className="port-explorer">
      <div className="port-tree" role="tree" aria-label="شجرة الأقسام">
        {core.folders.map((folder) => {
          const open = core.expanded.has(folder.name);
          return (
            <div key={folder.name} className="port-folder">
              <button
                type="button"
                className="port-folder-row"
                aria-expanded={open}
                onClick={() => core.toggleFolder(folder.name)}
              >
                <ChevronDown size={14} className={`port-folder-chev${open ? ' port-folder-chev-open' : ''}`} />
                <span className="port-folder-name">{folder.name}</span>
                {folder.hot ? <Flame size={13} color="#FFB800" /> : null}
                <span className="port-folder-count" style={mono}>({String(folder.count).padStart(2, '0')})</span>
              </button>
              {open ? (
                <div className="port-leaves">
                  {folder.skus.map((sku) => {
                    const active = sku.productId === core.activeId;
                    return (
                      <button
                        key={sku.productId}
                        type="button"
                        role="treeitem"
                        aria-selected={active}
                        className={`port-leaf${active ? ' port-leaf-active' : ''}`}
                        onClick={() => core.setActive(sku.productId)}
                      >
                        <span className="port-leaf-sku" style={mono}>{sku.sku}</span>
                        <span className="port-leaf-name">{sku.nameAr}</span>
                        {active ? (
                          <span className="port-leaf-open">● {sku.weight} (مفتوح)</span>
                        ) : (
                          <span className="port-leaf-weight" style={mono}>{sku.weight}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="port-stock-strip">
        <span className="port-live-dot" />
        المخزون: متاح للشحن الفوري
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// WINDOW 2 — inspector.app // معاينة القطعة
// ---------------------------------------------------------------------------

function InspectorBody({
  core,
  formatPrice,
  onAddToCart,
  compact = false,
}: {
  core: PortCore;
  formatPrice: (n: number) => string;
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  compact?: boolean;
}) {
  const { activeSku, activeProduct } = core;
  const [tilt, setTilt] = useState(0);
  const [shownId, setShownId] = useState(core.activeId);
  const [leaving, setLeaving] = useState(false);
  const dragRef = useRef<{ startX: number; startTilt: number } | null>(null);

  // Outgoing photo scales out (120ms) before the incoming one enters.
  useEffect(() => {
    if (shownId === core.activeId) return;
    setLeaving(true);
    const t = window.setTimeout(() => {
      setShownId(core.activeId);
      setLeaving(false);
    }, 120);
    return () => window.clearTimeout(t);
  }, [core.activeId, shownId]);

  const shownSku = core.skuById.get(shownId) ?? activeSku;
  const shownProduct = core.productById.get(shownId) ?? activeProduct;
  const isCurrent = shownId === core.activeId;

  const chips: { label: string; value: string }[] = [
    { label: 'الوزن', value: activeSku.weight },
    { label: 'الاستجابة', value: activeSku.polling },
    { label: 'الحساس', value: activeSku.sensor },
    { label: 'البطارية', value: activeSku.battery },
  ].filter((c) => c.value !== '—');
  const visibleChips = compact ? chips.slice(0, 3) : chips;

  const grams = parseGrams(activeSku.weight);
  const hz = parseHz(activeSku.polling);
  const hours = parseHours(activeSku.battery);
  const oldPrice = activeSku.oldPrice ?? activeProduct?.originalPrice;

  const onShowcasePointerDown = (e: React.PointerEvent) => {
    dragRef.current = { startX: e.clientX, startTilt: tilt };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const next = Math.max(-12, Math.min(12, d.startTilt + (ev.clientX - d.startX) / 8));
      setTilt(next);
    };
    const up = () => {
      dragRef.current = null;
      setTilt(0);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const tabs: { id: InspectorTab; label: string }[] = [
    { id: 'preview', label: 'معاينة 360°' },
    { id: 'specs', label: 'المواصفات' },
    { id: 'weight', label: 'اختبار الوزن' },
  ];
  const tabIdx = tabs.findIndex((t) => t.id === core.inspectorTab);

  return (
    <div className="port-inspector">
      <div className="port-subtabs" role="tablist" aria-label="أقسام المعاينة">
        <span className="port-subtab-pill" style={{ insetInlineStart: `calc(${(tabIdx * 100) / 3}% + 2px)` }} />
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={core.inspectorTab === t.id}
            className={`port-subtab${core.inspectorTab === t.id ? ' port-subtab-active' : ''}`}
            onClick={() => core.setInspectorTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {core.inspectorTab === 'preview' ? (
        <div className="port-showcase-wrap">
          <div
            className={`port-showcase${compact ? ' port-showcase-compact' : ''}`}
            onPointerDown={onShowcasePointerDown}
            role="img"
            aria-label={`معاينة ${shownSku.nameAr} — اسحب للتدوير`}
          >
            {shownProduct ? (
              <SmartStoreImage
                key={shownId}
                src={shownProduct.imageUrl}
                alt={shownSku.nameAr}
                draggable={false}
                className={`port-showcase-img${isCurrent && !leaving ? ' port-photo-in' : ''}`}
                style={{
                  transform: `perspective(900px) rotateY(${tilt}deg) scale(${leaving ? 0.95 : 1})`,
                  opacity: leaving ? 0 : 1,
                }}
              />
            ) : null}
            <span className="port-orbit-hint" style={mono}>
              {tilt === 0 ? 'اسحب للتدوير 360°' : `زاوية ${tilt > 0 ? '+' : ''}${Math.round(tilt)}°`}
            </span>
          </div>
          <div className="port-chips" key={core.photoKey}>
            {visibleChips.map((c, i) => (
              <span key={c.label} className="port-chip" style={{ animationDelay: `${i * 30}ms` }}>
                <span className="port-chip-value" style={mono}>{c.value}</span> {c.label}
              </span>
            ))}
          </div>
        </div>
      ) : core.inspectorTab === 'specs' ? (
        <div className="port-specs">
          <table className="port-specs-table">
            <tbody>
              {[
                { label: 'الوزن', value: activeSku.weight },
                { label: 'الاستجابة', value: activeSku.polling },
                { label: 'الحساس', value: activeSku.sensor },
                { label: 'البطارية', value: activeSku.battery },
                { label: 'الضمان', value: `${PORT_CONFIG.warrantyYears} سنوات استبدال` },
                { label: 'الشحن', value: '24 ساعة — معاينة قبل الدفع' },
              ].map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td style={mono}>{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="port-bars">
            {grams !== null ? (
              <div className="port-bar-row">
                <span>خفة الوزن</span>
                <div className="port-bar-track"><span className="port-bar-fill" style={{ width: `${Math.max(5, Math.min(98, 100 - grams))}%` }} /></div>
                <span style={mono}>{grams}g</span>
              </div>
            ) : null}
            {hz !== null ? (
              <div className="port-bar-row">
                <span>سرعة الاستجابة</span>
                <div className="port-bar-track"><span className="port-bar-fill" style={{ width: `${Math.max(5, Math.min(100, (hz / 8000) * 100))}%` }} /></div>
                <span style={mono}>{hz}Hz</span>
              </div>
            ) : null}
            {hours !== null ? (
              <div className="port-bar-row">
                <span>عمر البطارية</span>
                <div className="port-bar-track"><span className="port-bar-fill" style={{ width: `${Math.max(5, Math.min(100, (hours / 90) * 100))}%` }} /></div>
                <span style={mono}>{hours}h</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="port-weight">
          <p className="port-weight-title">ماوس أخف يعني يد أسرع — قارن بنفسك</p>
          <div className="port-weight-row">
            <span className="port-weight-label">{activeSku.nameEn} — {grams ?? '—'}g</span>
            <div className="port-bar-track">
              <span className="port-bar-fill" style={{ width: grams !== null ? `${Math.max(6, (grams / STANDARD_MOUSE_GRAMS) * 100)}%` : '50%' }} />
            </div>
            <span style={mono}>{grams ?? '—'}g</span>
          </div>
          <div className="port-weight-row port-weight-row-dim">
            <span className="port-weight-label">ماوس جيمينج عادي</span>
            <div className="port-bar-track"><span className="port-bar-fill port-bar-fill-dim" style={{ width: '100%' }} /></div>
            <span style={mono}>{STANDARD_MOUSE_GRAMS}g</span>
          </div>
          {grams !== null ? (
            <p className="port-weight-save">أخف بـ {STANDARD_MOUSE_GRAMS - grams} جرام من الماوس العادي</p>
          ) : null}
          <div className="port-flick">
            <span className="port-flick-label"><Zap size={14} /> مقياس سرعة النقر (Flick)</span>
            <div className="port-bar-track">
              <span className="port-bar-fill" style={{ width: hz !== null ? `${Math.max(5, Math.min(100, (hz / 8000) * 100))}%` : '50%' }} />
            </div>
            <span className="port-flick-value" style={mono}>
              {hz !== null ? (hz >= 8000 ? 'سرعة نقر فائقة — 8000Hz' : hz >= 4000 ? 'سرعة نقر عالية' : 'سرعة نقر قياسية') : '—'}
            </span>
          </div>
        </div>
      )}

      <div className="port-footer">
        <div className="port-footer-top">
          <h3 className="port-footer-title">{activeSku.nameAr}</h3>
          <Stars rating={activeSku.rating} />
          <span className="port-reviews">({activeSku.reviewsCount})</span>
        </div>
        {activeSku.colorways ? (
          <div className="port-color-dots" role="radiogroup" aria-label="ألوان متاحة">
            {activeSku.colorways.map((c, i) => (
              <button
                key={c.name}
                type="button"
                role="radio"
                aria-checked={core.colorwayIdx === i}
                aria-label={c.name}
                title={c.name}
                className={`port-color-dot${core.colorwayIdx === i ? ' port-color-dot-active' : ''}`}
                style={{ backgroundColor: c.hex }}
                onClick={() => core.setColorwayIdx(i)}
              />
            ))}
            <span className="port-color-name">{core.colorway?.name ?? ''}</span>
          </div>
        ) : null}
        <div className="port-price-row">
          <span className="port-price">
            <CountUp value={activeProduct?.price ?? 0} format={formatPrice} />
          </span>
          {oldPrice ? <span className="port-old-price">{formatPrice(oldPrice)}</span> : null}
          <button
            type="button"
            className="port-add-btn"
            aria-label={activeProduct ? `أضف للسلة: ${activeProduct.name}` : 'أضف للسلة'}
            disabled={!activeProduct}
            onClick={() => {
              if (activeProduct) onAddToCart(activeProduct, undefined, core.colorway?.name);
            }}
          >
            <ShoppingBag size={14} /> أضف للحقيبة
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// WINDOW 3 — checkout.sh // تيرمينال الطلب السريع (1-Step COD)
// ---------------------------------------------------------------------------

function CheckoutBody({
  core,
  formatPrice,
}: {
  core: PortCore;
  formatPrice: (n: number) => string;
}) {
  const { whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const { activeProduct, z1Product, padProduct } = core;
  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const proAvailable = Boolean(z1Product && padProduct);
  const singlePrice = activeProduct?.price ?? 0;

  const fieldError = (k: keyof CodFormState) => core.codErrors[k];
  const checkoutA11y = core.checkoutA11y;

  if (core.execPhase === 'done' && core.receiptId) {
    return (
      <div className="port-checkout">
        <div className="port-cli" style={mono} aria-live="polite">
          {core.execSteps.map((s, i) => (
            <div key={i} className="port-exec-line">{s}</div>
          ))}
          <span className="port-cursor">▋</span>
        </div>
        <div className="port-receipt">
          <span className="port-receipt-check"><Check size={22} /></span>
          <p className="port-receipt-title">تم تنفيذ الطلب بنجاح</p>
          <p className="port-receipt-id" style={mono}>ORDER #{core.receiptId}</p>
          <p className="port-receipt-total">الإجمالي: {formatPrice(core.codTotal)} — الدفع عند الاستلام</p>
          {core.codNote ? <p className="port-receipt-note">{core.codNote}</p> : null}
          <a
            className="port-wa-btn"
            href={whatsappHref(`تأكيد طلب ${core.receiptId} — ${core.activeSku.nameAr}`)}
            target="_blank"
            rel="noreferrer"
          >
            تأكيد الطلب على واتساب
          </a>
          <button type="button" className="port-receipt-again" onClick={core.resetExec}>
            تنفيذ طلب جديد
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="port-checkout">
      <div className="port-cli" style={mono} aria-live="polite">
        <span className="port-cli-prompt">$</span>{' '}
        <span key={core.cliCommand} className="port-cli-text">{core.cliShown || core.cliCommand}</span>
        <span className="port-cursor">▋</span>
      </div>

      {core.checkoutSource === 'cart' ? (
        <div className="port-cart-source">
          <span>طلب من الحقيبة — الإجمالي {formatPrice(core.codTotal)}</span>
          <button type="button" onClick={() => core.setCheckoutSource('active')}>العودة لطلب قطعة واحدة</button>
        </div>
      ) : (
        <div className="port-bundles" role="radiogroup" aria-label="اختار الباقة">
          <button
            type="button"
            role="radio"
            aria-checked={core.bundleSel === 'single'}
            className={`port-bundle-card${core.bundleSel === 'single' ? ' port-bundle-card-active' : ''}`}
            onClick={() => core.setBundleSel('single')}
          >
            <span className="port-bundle-name">{core.activeSku.nameAr} فقط</span>
            <span className="port-bundle-price" style={mono}>{formatPrice(singlePrice)}</span>
          </button>
          {proAvailable ? (
            <button
              type="button"
              role="radio"
              aria-checked={core.bundleSel === 'pro'}
              className={`port-bundle-card${core.bundleSel === 'pro' ? ' port-bundle-card-active' : ''}`}
              onClick={() => core.setBundleSel('pro')}
            >
              <span className="port-bundle-badge">الأكثر طلباً</span>
              <span className="port-bundle-name">باقة البرو: ماوس Z1 + ماوس باد جلاس</span>
              <span className="port-bundle-price" style={mono}>
                {formatPrice(PORT_CONFIG.bundlePrice)}
                <span className="port-bundle-save">وفّر {PORT_CONFIG.bundleSave} + شحن مجاني</span>
              </span>
            </button>
          ) : null}
        </div>
      )}

      {core.execPhase === 'running' ? (
        <div className="port-exec" style={mono} aria-live="polite">
          {core.execSteps.map((s, i) => (
            <div key={i} className="port-exec-line">{s}</div>
          ))}
          <span className="port-cursor">▋</span>
        </div>
      ) : (
        <form noValidate
          className="port-cod-form"
          onSubmit={(e) => {
            e.preventDefault();
            void core.submitCod();
          }}
        >
          <div className="port-cod-grid">
            <label className="port-field" {...checkoutA11y.labelProps('name')}>
              الاسم الكامل
              <input
                type="text"
                value={core.cod.name} {...checkoutA11y.fieldProps('name', fieldError('name'))} onBlur={(e) => core.blurCodField('name', e.target.value)}
                onChange={(e) => core.setCodField('name', e.target.value)}
                placeholder="ادخل اسمك بالكامل"
              />
              {fieldError('name') ? <span id={checkoutA11y.errorId('name')} role="alert" className="port-field-error">{fieldError('name')}</span> : null}
            </label>
            <label className="port-field" {...checkoutA11y.labelProps('phone')}>
              رقم الموبايل / واتساب
              <input
                type="tel"
                dir="ltr"
                value={core.cod.phone} {...checkoutA11y.fieldProps('phone', fieldError('phone'))} onBlur={(e) => core.blurCodField('phone', e.target.value)}
                onChange={(e) => core.setCodField('phone', e.target.value)}
                placeholder="01xxxxxxxxx"
              />
              {fieldError('phone') ? <span id={checkoutA11y.errorId('phone')} role="alert" className="port-field-error">{fieldError('phone')}</span> : null}
            </label>
            <label className="port-field" {...checkoutA11y.labelProps('governorate')}>
              المحافظة
              <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
                value={core.cod.governorate}
                onChange={(v) => core.setCodField('governorate', v)}
                options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
                theme="dark"
                aria-label="المحافظة"
                menuFontFamily="var(--store-font-family, inherit)"
                accentColor="#00E599"
              />
              {fieldError('governorate') ? <span className="port-field-error">{fieldError('governorate')}</span> : null}
            </label>
            <label className="port-field" {...checkoutA11y.labelProps('address')}>
              العنوان بالتفصيل
              <input
                type="text"
                value={core.cod.address} {...checkoutA11y.fieldProps('address', fieldError('address'))} onBlur={(e) => core.blurCodField('address', e.target.value)}
                onChange={(e) => core.setCodField('address', e.target.value)}
                placeholder="اسم الشارع، رقم المبنى، الشقة"
              />
              {fieldError('address') ? <span id={checkoutA11y.errorId('address')} role="alert" className="port-field-error">{fieldError('address')}</span> : null}
            </label>
          </div>
          {core.execError ? <p className="port-form-error" role="alert">{core.execError}</p> : null}
          <button type="submit" className="port-cta" disabled={!codTurnstileReady}>
            <Play size={15} fill="currentColor" />
            تنفيذ الطلب الآن — {formatPrice(core.codTotal)} (COD)
          </button>
          <p className="port-trust">
            <span><Check size={13} /> معاينة قبل الدفع</span>
            <span><ShieldCheck size={13} /> ضمان استبدال سنتين</span>
            <span><Truck size={13} /> شحن 24 ساعة</span>
          </p>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AUX WINDOW A — compare.app // مقارنة سريعة
// ---------------------------------------------------------------------------

interface GaugeRow {
  label: string;
  a: number | null;
  b: number | null;
  unit: string;
  lowerBetter: boolean;
}

function CompareBody({
  core,
  formatPrice,
  onPickInTerminal,
}: {
  core: PortCore;
  formatPrice: (n: number) => string;
  onPickInTerminal: (productId: string) => void;
}) {
  const a = core.activeSku;
  const b = core.compareSku;
  const aProduct = core.activeProduct;
  const bProduct = core.compareProduct;

  const gauges: GaugeRow[] = b
    ? [
        { label: 'الوزن', a: parseGrams(a.weight), b: parseGrams(b.weight), unit: 'g', lowerBetter: true },
        { label: 'الاستجابة', a: parseHz(a.polling), b: parseHz(b.polling), unit: 'Hz', lowerBetter: false },
        { label: 'البطارية', a: parseHours(a.battery), b: parseHours(b.battery), unit: 'h', lowerBetter: false },
      ].filter((g) => g.a !== null || g.b !== null)
    : [];

  // Winner: lighter wins; tie / no weight -> faster polling wins.
  let winner: 'a' | 'b' | null = null;
  if (b) {
    const ga = parseGrams(a.weight);
    const gb = parseGrams(b.weight);
    if (ga !== null && gb !== null) winner = ga <= gb ? 'a' : 'b';
    else {
      const ha = parseHz(a.polling);
      const hb = parseHz(b.polling);
      if (ha !== null && hb !== null) winner = ha >= hb ? 'a' : 'b';
    }
  }
  const winnerSku = winner === 'a' ? a : winner === 'b' ? b : null;

  return (
    <div className="port-compare">
      <div className="port-compare-head">
        <div className="port-compare-side">
          {aProduct ? <SmartStoreImage src={aProduct.imageUrl} alt={a.nameAr} /> : null}
          <span className="port-compare-name">{a.nameAr}</span>
          <span className="port-compare-price" style={mono}>{aProduct ? formatPrice(aProduct.price) : ''}</span>
          {winner === 'a' ? <span className="port-winner-badge">الأخف والأسرع</span> : null}
        </div>
        <span className="port-compare-vs" style={mono}>VS</span>
        <div className="port-compare-side">
          <SketchSelect
            value={core.compareId}
            onChange={(v) => core.setCompareId(v)}
            options={PORT_CONFIG.skus.filter((s) => s.productId !== core.activeId).map((s) => ({ value: s.productId, label: s.nameAr }))}
            theme="dark"
            aria-label="قارن مع"
            menuFontFamily="var(--store-font-family, inherit)"
                accentColor="#00E599"
            className="port-compare-select"
          />
          {bProduct ? <SmartStoreImage src={bProduct.imageUrl} alt={b?.nameAr ?? ''} /> : null}
          <span className="port-compare-name">{b?.nameAr ?? ''}</span>
          <span className="port-compare-price" style={mono}>{bProduct ? formatPrice(bProduct.price) : ''}</span>
          {winner === 'b' ? <span className="port-winner-badge">الأخف والأسرع</span> : null}
        </div>
      </div>

      <div className="port-gauges">
        {gauges.map((g, gi) => {
          const max = Math.max(g.a ?? 0, g.b ?? 0, 1);
          return (
            <div key={g.label} className="port-gauge-row">
              <span className="port-gauge-label">{g.label}</span>
              <div className="port-gauge-pair">
                <div className="port-gauge-track">
                  <span
                    className="port-gauge-fill"
                    style={{ width: `${((g.a ?? 0) / max) * 100}%`, animationDelay: `${gi * 60}ms` }}
                  />
                </div>
                <span className="port-gauge-val" style={mono}>{g.a !== null ? `${g.a}${g.unit}` : '—'}</span>
              </div>
              <div className="port-gauge-pair">
                <div className="port-gauge-track">
                  <span
                    className="port-gauge-fill port-gauge-fill-b"
                    style={{ width: `${((g.b ?? 0) / max) * 100}%`, animationDelay: `${gi * 60 + 60}ms` }}
                  />
                </div>
                <span className="port-gauge-val" style={mono}>{g.b !== null ? `${g.b}${g.unit}` : '—'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {winnerSku ? (
        <button
          type="button"
          className="port-compare-pick"
          onClick={() => onPickInTerminal(winnerSku.productId)}
        >
          اختيار {winnerSku.nameEn} في التيرمينال ←
        </button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AUX WINDOW B — cart.app // الحقيبة
// ---------------------------------------------------------------------------

function CartBody({
  props,
  onGoTerminal,
  confirmLabel,
}: {
  props: PortOSProps;
  onGoTerminal: () => void;
  confirmLabel?: string;
}) {
  const { cart, bundleResult, cartSubtotal, shippingFee, grandTotal, formatPrice, onUpdateQty, onRemoveFromCart, onAddToCart } = props;
  const threshold = props.freeShipThreshold ?? PORT_CONFIG.freeShipThreshold;
  const count = cart.reduce((s, l) => s + l.quantity, 0);
  const pct = cartSubtotal > 0 ? Math.min(100, (cartSubtotal / threshold) * 100) : 0;
  const freeShip = cartSubtotal >= threshold || bundleResult.freeShipping === true;
  const grip = PORT_CONFIG.gripTape;
  const gripInCart = cart.some((c) => c.id === grip.id);

  return (
    <div className="port-cart">
      <div className="port-ship">
        <div className="port-ship-text">
          {freeShip ? (
            <span><Truck size={13} /> شحن مجاني مفعّل — توصيل مؤمّن 24 ساعة</span>
          ) : (
            <span>أضف {formatPrice(Math.max(0, threshold - cartSubtotal))} للشحن المجاني</span>
          )}
          <span style={mono}>{Math.round(pct)}%</span>
        </div>
        <div className="port-bar-track"><span className="port-bar-fill" style={{ width: `${pct}%` }} /></div>
      </div>

      {cart.length === 0 ? (
        <p className="port-cart-empty">الحقيبة فارغة — اختار قطعة من شجرة الأقسام</p>
      ) : (
        <div className="port-cart-list">
          {cart.map((line, i) => (
            <div key={`${line.id}-${i}`} className="port-cart-row">
              <SmartStoreImage src={line.imageUrl} alt={line.name} />
              <div className="port-cart-info">
                <span className="port-cart-name">{line.name}</span>
                {line.selectedColor ? <span className="port-cart-meta">{line.selectedColor}</span> : null}
                <span className="port-cart-price" style={mono}>{formatPrice(line.price * line.quantity)}</span>
              </div>
              <div className="port-stepper">
                <button type="button" aria-label="تقليل الكمية" onClick={() => onUpdateQty(i, -1)}><Minus size={13} /></button>
                <span style={mono}>{line.quantity}</span>
                <button type="button" aria-label="زيادة الكمية" onClick={() => onUpdateQty(i, 1)}><Plus size={13} /></button>
              </div>
              <button type="button" className="port-cart-remove" aria-label="حذف من الحقيبة" onClick={() => onRemoveFromCart(i)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {bundleResult.applied && bundleResult.discount > 0 ? (
        <div className="port-bundle-tag">
          خصم الباقة -{formatPrice(bundleResult.discount)}
          {bundleResult.label ? <span> • {bundleResult.label}</span> : null}
        </div>
      ) : null}

      {!gripInCart ? (
        <div className="port-upsell">
          <SmartStoreImage src={grip.imageUrl} alt={grip.name} />
          <div className="port-upsell-info">
            <span>{grip.name}</span>
            <span style={mono}>{formatPrice(grip.price)}</span>
          </div>
          <button
            type="button"
            onClick={() => onAddToCart(grip)}
          >
            + أضف
          </button>
        </div>
      ) : null}

      <div className="port-totals">
        <div className="port-total-row"><span>المجموع الفرعي</span><span style={mono}>{formatPrice(cartSubtotal)}</span></div>
        <div className="port-total-row"><span>الشحن</span><span style={mono}>{shippingFee === 0 ? 'مجاني' : formatPrice(shippingFee)}</span></div>
        <div className="port-total-row port-total-row-grand">
          <span>الإجمالي</span>
          <span className="port-grand"><CountUp value={grandTotal} format={formatPrice} /></span>
        </div>
      </div>

      <button type="button" className="port-cta" disabled={cart.length === 0} onClick={onGoTerminal}>
        <Play size={15} fill="currentColor" />
        {confirmLabel ?? 'إتمام الطلب عبر التيرمينال (COD) ←'}
      </button>
      <p className="port-cart-count" style={mono}>{count} قطعة في الحقيبة</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ⌘K Spotlight content (shared by desktop shell modal + mobile modal)
// ---------------------------------------------------------------------------

interface SpotCommand {
  label: string;
  keywords: string;
  run: () => void;
}

function SpotlightPanel({
  core,
  commands,
  onPickProduct,
  onClose,
}: {
  core: PortCore;
  commands: SpotCommand[];
  onPickProduct: (productId: string) => void;
  onClose: () => void;
}) {
  const { st } = useStoreLanguage();
  const q = core.spotQuery.trim().toLowerCase();
  const productHits = q
    ? core.products.filter((p) => {
        const sku = core.skuById.get(p.id);
        const hay = `${p.name} ${p.category} ${sku?.sku ?? ''} ${sku?.weight ?? ''} ${sku?.polling ?? ''} ${sku?.sensor ?? ''}`.toLowerCase();
        return hay.includes(q);
      }).slice(0, 6)
    : core.products.slice(0, 5);
  const cmdHits = commands.filter((c) => !q || `${c.label} ${c.keywords}`.toLowerCase().includes(q));

  return (
    <div className="port-spot">
      <div className="port-spot-input-row">
        <Search size={16} />
        <input
          autoFocus
          type="text"
          value={core.spotQuery}
          onChange={(e) => core.setSpotQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
          }}
          placeholder="بحث في الأرشيف... جرّب PORT-Z1 أو 49g أو كيبورد"
          aria-label={st('بحث سريع')}
        />
        <kbd style={mono}>ESC</kbd>
      </div>
      <div className="port-spot-results">
        {productHits.map((p) => {
          const sku = core.skuById.get(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className="port-spot-row"
              onClick={() => {
                onPickProduct(p.id);
                onClose();
              }}
            >
              <SmartStoreImage src={p.imageUrl} alt="" />
              <span className="port-spot-name">{p.name}</span>
              {sku ? <span className="port-spot-sku" style={mono}>{sku.sku} • {sku.weight} • {sku.polling}</span> : null}
            </button>
          );
        })}
        {cmdHits.map((c) => (
          <button
            key={c.label}
            type="button"
            className="port-spot-row port-spot-cmd"
            onClick={() => {
              c.run();
              onClose();
            }}
          >
            <Command size={14} />
            <span>{c.label}</span>
          </button>
        ))}
        {productHits.length === 0 && cmdHits.length === 0 ? (
          <p className="port-spot-empty">لا توجد نتائج مطابقة</p>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DESKTOP — Top OS Bar (36px) + Workspace + Bottom OS Taskbar (38px)
// ---------------------------------------------------------------------------

function PortDesktop({ props, core }: { props: PortOSProps; core: PortCore }) {
  const { st } = useStoreLanguage();
  const { formatPrice, cart } = props;
  const cartCount = cart.reduce((s, l) => s + l.quantity, 0);
  const pad2 = (n: number) => String(n).padStart(2, '0');

  // Opening an auxiliary window switches the OS into Float mode.
  const openAux = (os: StudioOSHandle, id: string) => {
    if (os.mode === 'tiled') os.setMode('float');
    os.focusWindow(id);
  };

  const handlePill = (os: StudioOSHandle, id: string) => {
    const isAux = id === 'compare' || id === 'cart';
    if (!os.openWindows.includes(id)) {
      if (isAux) openAux(os, id);
      else os.focusWindow(id);
      return;
    }
    if (os.minimizedIds.includes(id)) {
      os.focusWindow(id);
      return;
    }
    if (os.focusedId === id) {
      os.pulseWindow(id);
      return;
    }
    os.focusWindow(id);
  };

  const windows: OSWindowDef[] = [
    {
      id: 'explorer',
      title: 'explorer.sys',
      subtitle: '// شجرة الأقسام',
      slot: 'right',
      defaultOpen: true,
      content: <ExplorerBody core={core} />,
    },
    {
      id: 'inspector',
      title: 'inspector.app',
      subtitle: '// معاينة القطعة',
      slot: 'center',
      defaultOpen: true,
      defaultFocused: true,
      content: <InspectorBody core={core} formatPrice={formatPrice} onAddToCart={props.onAddToCart} />,
    },
    {
      id: 'checkout',
      title: 'checkout.sh',
      subtitle: '// تيرمينال الطلب السريع',
      slot: 'left',
      defaultOpen: true,
      content: <CheckoutBody core={core} formatPrice={formatPrice} />,
    },
    {
      id: 'compare',
      title: 'compare.app',
      subtitle: '// مقارنة سريعة',
      slot: 'center',
      closable: true,
      defaultOpen: false,
      floatDefault: { xPct: 26, yPct: 12, wPct: 48, hPct: 68 },
      content: (os) => (
        <CompareBody
          core={core}
          formatPrice={formatPrice}
          onPickInTerminal={(id) => {
            core.setActive(id);
            os.focusWindow('checkout');
          }}
        />
      ),
    },
    {
      id: 'cart',
      title: 'cart.app',
      subtitle: '// الحقيبة',
      slot: 'left',
      closable: true,
      defaultOpen: false,
      floatDefault: { xPct: 6, yPct: 14, wPct: 32, hPct: 72 },
      content: (os) => (
        <CartBody
          props={props}
          onGoTerminal={() => {
            core.setCheckoutSource('cart');
            os.focusWindow('checkout');
          }}
        />
      ),
    },
  ];

  const pills = [
    { id: 'explorer', label: 'الأقسام' },
    { id: 'inspector', label: 'معاينة Z1' },
    { id: 'checkout', label: 'تيرمينال الطلب' },
    { id: 'compare', label: 'مقارنة' },
    { id: 'cart', label: `الحقيبة [${pad2(cartCount)}]` },
  ];

  return (
    <>
      <style>{PORT_CSS}</style>
      <StudioOSShell
        theme={PORT_THEME}
        windows={windows}
        defaultMode="tiled"
        style={{ height: '100dvh' }}
        topBar={(os) => (
          <div className="port-topbar">
            <MerchantLogoMark size={34} />
            <div className="port-brand" data-paradigm-wordmark>
              <span className="port-live-dot" />
              <span className="port-brand-name">{props.storeName && props.storeName !== 'Port' ? props.storeName : <>بُورت <span style={mono}>// PORT OS</span></>}</span>
              <span className="port-brand-ver" style={mono}>v2.6 • شحن 24 ساعة</span>
            </div>
            <button
              type="button"
              className="port-spot-pill"
              onClick={() => os.setSpotlightOpen(true)}
              aria-label={st('بحث سريع')}
            >
              <Search size={13} />
              <span>بحث في الأرشيف...</span>
              <kbd style={mono}>⌘K</kbd>
            </button>
            <div className="port-top-end">
              <div className="port-mode-switch" role="tablist" aria-label="وضع النوافذ">
                <span
                  className="port-mode-indicator"
                  style={{ insetInlineStart: os.mode === 'tiled' ? '2px' : 'calc(50% - 2px)' }}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={os.mode === 'tiled'}
                  className={`port-mode-btn${os.mode === 'tiled' ? ' port-mode-btn-active' : ''}`}
                  onClick={() => os.setMode('tiled')}
                >
                  Tiled
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={os.mode === 'float'}
                  className={`port-mode-btn${os.mode === 'float' ? ' port-mode-btn-active' : ''}`}
                  onClick={() => os.setMode('float')}
                >
                  Float
                </button>
              </div>
              <span className="port-currency" style={mono}>{props.currency || 'EGP'}</span>
              <button type="button" className="port-cart-launch" onClick={() => openAux(os, 'cart')}>
                <ShoppingBag size={14} />
                الحقيبة
                <span key={cartCount} className="port-badge" style={mono}>[{pad2(cartCount)}]</span>
              </button>
            </div>
          </div>
        )}
        taskbar={(os) => (
          <div className="port-taskbar">
            {pills.map((p) => {
              const open = os.openWindows.includes(p.id);
              const focused = os.focusedId === p.id;
              const min = os.minimizedIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`port-pill${focused ? ' port-pill-focused' : ''}`}
                  onClick={() => handlePill(os, p.id)}
                  aria-pressed={focused}
                >
                  {p.label}
                  {open ? <span className={`port-pill-dot${min ? ' port-pill-dot-min' : ''}`} /> : null}
                  {focused ? <span className="port-pill-underline" /> : null}
                </button>
              );
            })}
          </div>
        )}
        spotlightContent={(os) => (
          <SpotlightPanel
            core={core}
            onPickProduct={(id) => core.setActive(id)}
            onClose={() => os.setSpotlightOpen(false)}
            commands={[
              { label: '> فتح المقارنة', keywords: 'compare مقارنة', run: () => openAux(os, 'compare') },
              { label: '> تبديل وضع Float', keywords: 'float عائم نوافذ', run: () => os.setMode(os.mode === 'float' ? 'tiled' : 'float') },
              { label: '> فتح الحقيبة', keywords: 'cart حقيبة سلة', run: () => openAux(os, 'cart') },
              { label: '> فتح التيرمينال', keywords: 'terminal تيرمينال طلب', run: () => os.focusWindow('checkout') },
              { label: '> فتح الأقسام', keywords: 'explorer أقسام', run: () => os.focusWindow('explorer') },
            ]}
          />
        )}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// MOBILE — 390px spec: status bar + window switcher + window card + taskbar
// ---------------------------------------------------------------------------

type MobileTab = 'explorer' | 'inspector' | 'checkout';

function PortMobile({ props, core }: { props: PortOSProps; core: PortCore }) {
  const { st } = useStoreLanguage();
  const { formatPrice, cart } = props;
  const [tab, setTab] = useState<MobileTab>('inspector');
  const [sheet, setSheet] = useState<'cart' | 'compare' | null>(null);
  const [spotOpen, setSpotOpen] = useState(false);
  const cartCount = cart.reduce((s, l) => s + l.quantity, 0);
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const tabs: { id: MobileTab; label: string }[] = [
    { id: 'explorer', label: 'الأقسام' },
    { id: 'inspector', label: 'المعاينة' },
    { id: 'checkout', label: 'الطلب السريع' },
  ];

  return (
    <div className="port-mobile">
      <style>{PORT_CSS}</style>

      <div className="port-mstatus">
        <MerchantLogoMark size={34} />
            <div className="port-brand" data-paradigm-wordmark>
          <span className="port-live-dot" />
          <span className="port-brand-name">{props.storeName && props.storeName !== 'Port' ? props.storeName : <>بُورت <span style={mono}>// PORT OS</span></>}</span>
        </div>
        <div className="port-mstatus-end">
          <button type="button" className="port-micon-btn" aria-label={st('بحث سريع')} onClick={() => setSpotOpen(true)}>
            <Search size={17} />
          </button>
          <button type="button" className="port-cart-launch" onClick={() => setSheet('cart')}>
            <ShoppingBag size={15} />
            <span key={cartCount} className="port-badge" style={mono}>[{pad2(cartCount)}]</span>
          </button>
        </div>
      </div>

      <div className="port-mtabs" role="tablist" aria-label="نوافذ المتجر">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`port-mtab${tab === t.id ? ' port-mtab-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'inspector' ? <span className="port-pill-dot" /> : null}
          </button>
        ))}
      </div>

      <div className="port-mpanel-wrap">
        <div key={tab} className="port-mpanel">
          {tab === 'explorer' ? (
            <div className="port-mwindow">
              <div className="port-mwindow-chrome">
                <span style={mono}>explorer.sys <span className="port-mwindow-sub">// شجرة الأقسام</span></span>
                <span className="port-mwindow-ctls">— □ ×</span>
              </div>
              <ExplorerBody core={core} />
            </div>
          ) : tab === 'inspector' ? (
            <div className="port-mwindow">
              <div className="port-mwindow-chrome">
                <span style={mono}>inspector.app <span className="port-mwindow-sub">// معاينة القطعة</span></span>
                <span className="port-mwindow-ctls">— □ ×</span>
              </div>
              <InspectorBody core={core} formatPrice={formatPrice} onAddToCart={props.onAddToCart} compact />
              <button
                type="button"
                className="port-cta port-mcta"
                onClick={() => {
                  core.setBundleSel('pro');
                  setTab('checkout');
                }}
              >
                <Play size={15} fill="currentColor" />
                تنفيذ الطلب السريع (COD) — باقة البرو {formatPrice(PORT_CONFIG.bundlePrice)}
              </button>
            </div>
          ) : (
            <div className="port-mwindow">
              <div className="port-mwindow-chrome">
                <span style={mono}>checkout.sh <span className="port-mwindow-sub">// تيرمينال الطلب السريع</span></span>
                <span className="port-mwindow-ctls">— □ ×</span>
              </div>
              <CheckoutBody core={core} formatPrice={formatPrice} />
            </div>
          )}
        </div>
      </div>

      {sheet ? (
        <div className="port-msheet-backdrop" onClick={() => setSheet(null)}>
          <div
            className="port-msheet"
            role="dialog"
            aria-label={sheet === 'cart' ? 'الحقيبة' : 'مقارنة سريعة'}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="port-msheet-grip" />
            <div className="port-msheet-head">
              <span style={mono}>{sheet === 'cart' ? 'cart.app // الحقيبة' : 'compare.app // مقارنة سريعة'}</span>
              <button type="button" aria-label={st('إغلاق')} onClick={() => setSheet(null)}>
                <X size={16} />
              </button>
            </div>
            {sheet === 'cart' ? (
              <CartBody
                props={props}
                confirmLabel="تأكيد الطلب الآن (COD) ←"
                onGoTerminal={() => {
                  core.setCheckoutSource('cart');
                  setSheet(null);
                  setTab('checkout');
                }}
              />
            ) : (
              <CompareBody
                core={core}
                formatPrice={formatPrice}
                onPickInTerminal={(id) => {
                  core.setActive(id);
                  setSheet(null);
                  setTab('checkout');
                }}
              />
            )}
          </div>
        </div>
      ) : null}

      {spotOpen ? (
        <div className="port-mspot-backdrop" onClick={() => setSpotOpen(false)}>
          <div className="port-mspot" onClick={(e) => e.stopPropagation()}>
            <SpotlightPanel
              core={core}
              onPickProduct={(id) => {
                core.setActive(id);
                setTab('inspector');
              }}
              onClose={() => setSpotOpen(false)}
              commands={[
                { label: '> فتح المقارنة', keywords: 'compare مقارنة', run: () => setSheet('compare') },
                { label: '> فتح الحقيبة', keywords: 'cart حقيبة سلة', run: () => setSheet('cart') },
                { label: '> الطلب السريع', keywords: 'checkout طلب تيرمينال', run: () => setTab('checkout') },
                { label: '> الأقسام', keywords: 'explorer أقسام', run: () => setTab('explorer') },
              ]}
            />
          </div>
        </div>
      ) : null}

      <nav className="port-mtaskbar" aria-label="شريط نظام بورت">
        <button type="button" onClick={() => setTab('explorer')} aria-label="الأقسام">
          <FolderTree size={19} />
          <span>الأقسام</span>
        </button>
        <button type="button" onClick={() => setSpotOpen(true)} aria-label={st('بحث')}>
          <Search size={19} />
          <span>بحث</span>
        </button>
        <button type="button" onClick={() => setSheet('compare')} aria-label="مقارنة">
          <Scale size={19} />
          <span>مقارنة</span>
        </button>
        <button type="button" onClick={() => props.onBackToHome?.()} aria-label="حسابي وطلباتي">
          <User size={19} />
          <span>حسابي</span>
        </button>
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Entry — the shell is desktop-only; mobile renders its own switcher.
// ---------------------------------------------------------------------------

export const PortOS: React.FC<PortOSProps> = (props) => {
  const core = usePortCore(props);
  if (props.layout === 'mobile') return <PortMobile props={props} core={core} />;
  return <PortDesktop props={props} core={core} />;
};

// ---------------------------------------------------------------------------
// Component-scoped CSS (class names prefixed `port-`)
// ---------------------------------------------------------------------------

const PORT_CSS = `
.port-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 36px; padding-inline: 12px; box-sizing: border-box; }
.port-brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
.port-brand-name { font-weight: 800; font-size: 13px; white-space: nowrap; }
.port-brand-ver { font-size: 10px; color: #5F6778; white-space: nowrap; }
.port-live-dot { width: 8px; height: 8px; border-radius: 50%; background: #00E599; box-shadow: 0 0 8px #00E599; flex: 0 0 auto; animation: port-pulse-dot 1.8s ease-in-out infinite; }
@keyframes port-pulse-dot { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .45; transform: scale(.8); } }
.port-spot-pill { display: flex; align-items: center; gap: 8px; width: 280px; max-width: 32vw; height: 26px; padding-inline: 10px; border-radius: 999px; border: 1px solid #262A35; background: #0E1015; color: #98A0B0; font-size: 12px; font-family: inherit; cursor: pointer; box-sizing: border-box; }
.port-spot-pill span { flex: 1; text-align: start; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.port-spot-pill kbd { font-size: 10px; color: #5F6778; }
.port-top-end { display: flex; align-items: center; gap: 10px; }
.port-mode-switch { position: relative; display: flex; height: 26px; border: 1px solid #262A35; border-radius: 999px; background: #0E1015; padding: 2px; box-sizing: border-box; }
.port-mode-indicator { position: absolute; top: 2px; bottom: 2px; width: calc(50% - 4px); border-radius: 999px; background: #00E599; transition: inset-inline-start .25s ease; }
.port-mode-btn { position: relative; z-index: 1; border: 0; background: transparent; color: #98A0B0; font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 11px; font-weight: 700; padding-inline: 10px; cursor: pointer; }
.port-mode-btn-active { color: #090A0D; }
.port-currency { font-size: 11px; color: #98A0B0; border: 1px solid #262A35; border-radius: 6px; padding: 3px 7px; }
.port-cart-launch { display: flex; align-items: center; gap: 6px; height: 28px; padding-inline: 10px; border-radius: 8px; border: 1px solid #00E599; background: transparent; color: #F3F5F7; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
.port-badge { display: inline-block; color: #00E599; animation: port-badge-pop .3s ease; }
@keyframes port-badge-pop { 0% { transform: scale(1.5); } 100% { transform: scale(1); } }
.port-taskbar { display: flex; align-items: center; justify-content: center; gap: 4px; height: 38px; padding-inline: 12px; box-sizing: border-box; overflow-x: auto; scrollbar-width: none; }
.port-taskbar::-webkit-scrollbar { display: none; }
.port-pill { position: relative; display: flex; align-items: center; gap: 6px; height: 28px; padding-inline: 12px; border: 0; border-radius: 999px; background: transparent; color: #98A0B0; font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; }
.port-pill-focused { color: #F3F5F7; }
.port-pill-dot { width: 6px; height: 6px; border-radius: 50%; background: #00E599; box-shadow: 0 0 6px #00E599; }
.port-pill-dot-min { background: #5F6778; box-shadow: none; }
.port-pill-underline { position: absolute; inset-inline: 10px; bottom: 1px; height: 2px; border-radius: 2px; background: #00E599; }
.port-explorer { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.port-tree { flex: 1; overflow-y: auto; padding: 8px; }
.port-folder { margin-block-end: 2px; }
.port-folder-row { display: flex; align-items: center; gap: 6px; width: 100%; padding: 7px 8px; border: 0; border-radius: 8px; background: transparent; color: #F3F5F7; font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; text-align: start; }
.port-folder-chev { color: #5F6778; transition: transform .18s ease; flex: 0 0 auto; }
.port-folder-chev-open { transform: rotate(180deg); }
.port-folder-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.port-folder-count { color: #5F6778; font-size: 10px; }
.port-leaves { padding-inline-start: 10px; }
.port-leaf { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 8px; border: 0; border-inline-start: 3px solid transparent; border-radius: 0 8px 8px 0; background: transparent; color: #98A0B0; font-family: inherit; font-size: 12px; cursor: pointer; text-align: start; }
.port-leaf-sku { font-size: 10px; color: #5F6778; flex: 0 0 auto; }
.port-leaf-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.port-leaf-weight { font-size: 10px; color: #5F6778; }
.port-leaf-open { font-size: 10px; color: #00E599; white-space: nowrap; }
.port-leaf-active { background: rgba(0,229,153,.1); border-inline-start-color: #00E599; color: #F3F5F7; }
.port-leaf-active .port-leaf-sku { color: #00E599; }
.port-stock-strip { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; margin: 8px; padding: 9px 10px; border-radius: 8px; background: #0E1015; border: 1px solid #262A35; color: #98A0B0; font-size: 11.5px; font-weight: 700; }
.port-inspector { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.port-subtabs { position: relative; display: flex; flex: 0 0 auto; margin: 10px 10px 0; padding: 3px; border-radius: 999px; background: #0E1015; border: 1px solid #262A35; }
.port-subtab-pill { position: absolute; top: 3px; bottom: 3px; width: calc(33.333% - 4px); border-radius: 999px; background: #00E599; transition: inset-inline-start .25s ease; }
.port-subtab { position: relative; z-index: 1; flex: 1; border: 0; background: transparent; color: #98A0B0; font-family: inherit; font-size: 12px; font-weight: 800; padding: 6px 4px; cursor: pointer; white-space: nowrap; }
.port-subtab-active { color: #090A0D; }
.port-showcase-wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 10px; gap: 10px; overflow-y: auto; }
.port-showcase { position: relative; flex: 1; min-height: 220px; border-radius: 12px; background-color: #0B0D11; background-image: radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px); background-size: 20px 20px; display: flex; align-items: center; justify-content: center; overflow: hidden; cursor: grab; touch-action: pan-y; }
.port-showcase-compact { min-height: 180px; }
.port-showcase:active { cursor: grabbing; }
.port-showcase-img { max-width: 86%; max-height: 86%; width: auto; height: auto; object-fit: contain; border-radius: 10px; transition: transform .12s ease, opacity .12s ease; user-select: none; -webkit-user-drag: none; }
.port-photo-in { animation: port-photo-in .26s ease; }
@keyframes port-photo-in { from { transform: perspective(900px) scale(1.06); opacity: 0; } to { transform: perspective(900px) scale(1); opacity: 1; } }
.port-orbit-hint { position: absolute; bottom: 10px; inset-inline-start: 50%; transform: translateX(50%); font-size: 10px; color: #98A0B0; background: rgba(9,10,13,.75); border: 1px solid #262A35; border-radius: 999px; padding: 4px 10px; pointer-events: none; }
[dir="ltr"] .port-orbit-hint { transform: translateX(-50%); }
.port-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.port-chip { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; color: #98A0B0; background: #0E1015; border: 1px solid #262A35; border-radius: 999px; padding: 5px 9px; opacity: 0; animation: port-chip-in .3s ease forwards; }
@keyframes port-chip-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
.port-chip-value { color: #00E599; }
.port-specs { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 14px; }
.port-specs-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.port-specs-table td { padding: 8px 4px; border-block-end: 1px solid #262A35; color: #F3F5F7; }
.port-specs-table td:first-child { color: #98A0B0; width: 34%; }
.port-specs-table td:last-child { text-align: end; }
.port-bars { display: flex; flex-direction: column; gap: 10px; }
.port-bar-row { display: flex; align-items: center; gap: 10px; font-size: 12px; color: #98A0B0; }
.port-bar-row > span:first-child { flex: 0 0 96px; }
.port-bar-row > span:last-child { flex: 0 0 52px; text-align: end; color: #F3F5F7; }
.port-bar-track { flex: 1; height: 6px; border-radius: 999px; background: #262A35; overflow: hidden; }
.port-bar-fill { display: block; height: 100%; border-radius: 999px; background: #00E599; transition: width .5s ease; }
.port-bar-fill-dim { background: #5F6778; }
.port-weight { flex: 1; overflow-y: auto; padding: 14px 12px; display: flex; flex-direction: column; gap: 12px; }
.port-weight-title { margin: 0; font-size: 13px; font-weight: 800; color: #F3F5F7; }
.port-weight-row { display: flex; align-items: center; gap: 10px; font-size: 12px; }
.port-weight-row-dim { opacity: .65; }
.port-weight-label { flex: 0 0 130px; color: #98A0B0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.port-weight-row > span:last-child { flex: 0 0 44px; text-align: end; color: #F3F5F7; }
.port-weight-save { margin: 0; font-size: 12px; font-weight: 800; color: #00E599; }
.port-flick { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; padding-top: 12px; border-block-start: 1px solid #262A35; }
.port-flick-label { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 800; color: #F3F5F7; }
.port-flick-value { font-size: 11px; color: #98A0B0; }
.port-footer { flex: 0 0 auto; padding: 12px; border-block-start: 1px solid #262A35; background: #13151B; }
.port-footer-top { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.port-footer-title { margin: 0; font-size: 15px; font-weight: 900; color: #F3F5F7; flex: 1; }
.port-stars { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 800; color: #FFB800; }
.port-reviews { font-size: 11px; color: #5F6778; }
.port-color-dots { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
.port-color-dot { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #262A35; cursor: pointer; padding: 0; }
.port-color-dot-active { border-color: #00E599; box-shadow: 0 0 0 2px rgba(0,229,153,.35); }
.port-color-name { font-size: 11px; color: #98A0B0; }
.port-price-row { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.port-price { font-size: 20px; font-weight: 900; color: #00E599; }
.port-old-price { font-size: 13px; color: #5F6778; text-decoration: line-through; }
.port-add-btn { margin-inline-start: auto; display: flex; align-items: center; gap: 6px; border: 1px solid #00E599; background: transparent; color: #00E599; border-radius: 999px; padding: 8px 14px; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
.port-checkout { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; padding: 12px; gap: 12px; }
.port-cli { background: #0E1015; border: 1px solid #262A35; border-radius: 10px; padding: 10px 12px; font-size: 11.5px; line-height: 1.7; color: #F3F5F7; overflow-x: auto; white-space: nowrap; direction: ltr; text-align: left; }
.port-cli-prompt { color: #00E599; font-weight: 700; }
.port-cli-text { animation: port-cli-flash .18s ease; }
@keyframes port-cli-flash { from { opacity: .35; } to { opacity: 1; } }
.port-cursor { color: #00E599; animation: port-blink 1s steps(1) infinite; }
@keyframes port-blink { 0%,55% { opacity: 1; } 56%,100% { opacity: 0; } }
.port-bundles { display: flex; flex-direction: column; gap: 8px; }
.port-bundle-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; padding: 12px; border-radius: 10px; border: 1px solid #262A35; background: #0E1015; color: #F3F5F7; font-family: inherit; cursor: pointer; text-align: start; }
.port-bundle-card-active { border-color: #00E599; box-shadow: 0 0 0 1px #00E599, 0 0 18px rgba(0,229,153,.18); }
.port-bundle-badge { position: absolute; top: -9px; inset-inline-end: 10px; background: #FFB800; color: #090A0D; font-size: 10px; font-weight: 900; border-radius: 999px; padding: 2px 8px; }
.port-bundle-name { font-size: 12.5px; font-weight: 800; }
.port-bundle-price { font-size: 14px; font-weight: 900; color: #00E599; }
.port-bundle-save { display: block; font-size: 11px; font-weight: 700; color: #FFB800; }
.port-cart-source { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border: 1px solid #00E599; border-radius: 10px; background: rgba(0,229,153,.08); font-size: 12px; font-weight: 800; color: #F3F5F7; }
.port-cart-source button { border: 0; background: transparent; color: #00E599; font-family: inherit; font-size: 11px; font-weight: 800; cursor: pointer; text-decoration: underline; }
.port-cod-form { display: flex; flex-direction: column; gap: 10px; }
.port-cod-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.port-field { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; font-weight: 700; color: #98A0B0; }
.port-field input, .port-field select, .port-field .sketch-select-trigger { width: 100%; box-sizing: border-box; padding: 9px 10px; border-radius: 8px; border: 1px solid #262A35; background: #0E1015; color: #F3F5F7; font-family: inherit; font-size: 16px; font-weight: 700; outline: none; }
.port-field input:focus, .port-field select:focus, .port-field .sketch-select-trigger:focus { border-color: #00E599; }
.port-field-error { font-size: 10.5px; color: #FF6B6B; font-weight: 700; }
.port-form-error { margin: 0; font-size: 12px; font-weight: 800; color: #FF6B6B; }
.port-cta { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 13px; border: 0; border-radius: 999px; background: #00E599; color: #090A0D; font-family: inherit; font-size: 13.5px; font-weight: 900; cursor: pointer; box-sizing: border-box; }
.port-cta:disabled { opacity: .45; cursor: not-allowed; }
.port-trust { display: flex; flex-wrap: wrap; gap: 6px 14px; justify-content: center; margin: 0; font-size: 11px; font-weight: 700; color: #98A0B0; }
.port-trust span { display: inline-flex; align-items: center; gap: 4px; }
.port-exec { background: #0E1015; border: 1px solid #262A35; border-radius: 10px; padding: 12px; font-size: 11.5px; line-height: 1.9; color: #00E599; direction: ltr; text-align: left; }
.port-exec-line { white-space: pre-wrap; word-break: break-all; }
.port-receipt { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 14px; border: 1px solid #00E599; border-radius: 12px; background: rgba(0,229,153,.06); }
.port-receipt-check { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 50%; background: #00E599; color: #090A0D; }
.port-receipt-title { margin: 0; font-size: 15px; font-weight: 900; color: #F3F5F7; }
.port-receipt-id { margin: 0; font-size: 12px; color: #00E599; }
.port-receipt-total { margin: 0; font-size: 12.5px; font-weight: 700; color: #98A0B0; }
.port-receipt-note { margin: 0; font-size: 11.5px; color: #FFB800; font-weight: 700; }
.port-wa-btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 18px; border-radius: 999px; background: #00E599; color: #090A0D; font-size: 12.5px; font-weight: 900; text-decoration: none; }
.port-receipt-again { border: 0; background: transparent; color: #98A0B0; font-family: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; text-decoration: underline; }
.port-compare { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; padding: 12px; gap: 14px; }
.port-compare-head { display: flex; align-items: flex-start; gap: 10px; }
.port-compare-side { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; min-width: 0; }
.port-compare-side img { width: 100%; max-width: 140px; aspect-ratio: 1; object-fit: cover; border-radius: 10px; border: 1px solid #262A35; }
.port-compare-name { font-size: 12px; font-weight: 800; color: #F3F5F7; }
.port-compare-price { font-size: 12px; color: #00E599; font-weight: 800; }
.port-compare-vs { padding-top: 44px; color: #5F6778; font-size: 12px; font-weight: 900; }
.port-compare-select { width: 100%; box-sizing: border-box; padding: 8px; border-radius: 8px; border: 1px solid #262A35; background: #0E1015; color: #F3F5F7; font-family: inherit; font-size: 11.5px; font-weight: 700; }
.port-winner-badge { background: #00E599; color: #090A0D; font-size: 10.5px; font-weight: 900; border-radius: 999px; padding: 3px 9px; }
.port-gauges { display: flex; flex-direction: column; gap: 12px; }
.port-gauge-row { display: flex; flex-direction: column; gap: 6px; }
.port-gauge-label { font-size: 12px; font-weight: 800; color: #F3F5F7; }
.port-gauge-pair { display: flex; align-items: center; gap: 8px; }
.port-gauge-track { flex: 1; height: 8px; border-radius: 999px; background: #262A35; overflow: hidden; }
.port-gauge-fill { display: block; height: 100%; border-radius: 999px; background: #00E599; transform-origin: right; animation: port-gauge-in .55s ease both; }
.port-gauge-fill-b { background: #5F6778; }
@keyframes port-gauge-in { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.port-gauge-val { flex: 0 0 56px; text-align: end; font-size: 11px; color: #98A0B0; }
.port-compare-pick { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 12px; border-radius: 999px; border: 1px solid #00E599; background: transparent; color: #00E599; font-family: inherit; font-size: 12.5px; font-weight: 900; cursor: pointer; }
.port-cart { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; padding: 12px; gap: 12px; }
.port-ship-text { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11.5px; font-weight: 800; color: #98A0B0; margin-block-end: 6px; }
.port-ship-text span:first-child { display: inline-flex; align-items: center; gap: 5px; }
.port-cart-empty { margin: 0; text-align: center; color: #5F6778; font-size: 12.5px; font-weight: 700; padding: 18px 0; }
.port-cart-list { display: flex; flex-direction: column; gap: 8px; }
.port-cart-row { display: flex; align-items: center; gap: 10px; padding: 8px; border: 1px solid #262A35; border-radius: 10px; background: #0E1015; }
.port-cart-row img { width: 48px; height: 48px; object-fit: cover; border-radius: 8px; flex: 0 0 auto; }
.port-cart-info { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.port-cart-name { font-size: 12px; font-weight: 800; color: #F3F5F7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.port-cart-meta { font-size: 10.5px; color: #5F6778; }
.port-cart-price { font-size: 12px; color: #00E599; font-weight: 800; }
.port-stepper { display: flex; align-items: center; gap: 2px; border: 1px solid #262A35; border-radius: 999px; padding: 2px; }
.port-stepper button { width: 24px; height: 24px; border: 0; border-radius: 50%; background: transparent; color: #F3F5F7; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.port-stepper span { min-width: 18px; text-align: center; font-size: 12px; font-weight: 800; color: #F3F5F7; }
.port-cart-remove { border: 0; background: transparent; color: #5F6778; cursor: pointer; padding: 4px; }
.port-bundle-tag { padding: 9px 10px; border-radius: 8px; background: rgba(0,229,153,.1); border: 1px solid rgba(0,229,153,.35); color: #00E599; font-size: 11.5px; font-weight: 800; }
.port-upsell { display: flex; align-items: center; gap: 10px; padding: 8px; border: 1px dashed #262A35; border-radius: 10px; }
.port-upsell img { width: 40px; height: 40px; object-fit: cover; border-radius: 8px; }
.port-upsell-info { flex: 1; display: flex; flex-direction: column; gap: 2px; font-size: 12px; font-weight: 800; color: #F3F5F7; min-width: 0; }
.port-upsell-info span:last-child { color: #00E599; }
.port-upsell button { border: 1px solid #00E599; background: transparent; color: #00E599; border-radius: 999px; padding: 6px 12px; font-family: inherit; font-size: 11.5px; font-weight: 900; cursor: pointer; white-space: nowrap; }
.port-totals { display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-block-start: 1px solid #262A35; }
.port-total-row { display: flex; justify-content: space-between; font-size: 12px; color: #98A0B0; font-weight: 700; }
.port-total-row-grand { font-size: 14px; color: #F3F5F7; font-weight: 900; }
.port-grand { color: #00E599; font-size: 17px; }
.port-cart-count { margin: 0; text-align: center; font-size: 10.5px; color: #5F6778; }
.port-spot { display: flex; flex-direction: column; max-height: 70vh; }
.port-spot-input-row { display: flex; align-items: center; gap: 10px; padding: 14px; border-block-end: 1px solid #262A35; color: #98A0B0; }
.port-spot-input-row input { flex: 1; border: 0; outline: none; background: transparent; color: #F3F5F7; font-family: inherit; font-size: 16px; min-width: 0; }
.port-spot-input-row kbd { font-size: 10px; color: #5F6778; border: 1px solid #262A35; border-radius: 5px; padding: 2px 6px; }
.port-spot-results { overflow-y: auto; padding: 6px; }
.port-spot-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px; border: 0; border-radius: 8px; background: transparent; color: #F3F5F7; font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; text-align: start; }
.port-spot-row img { width: 36px; height: 36px; object-fit: cover; border-radius: 6px; flex: 0 0 auto; }
.port-spot-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.port-spot-sku { font-size: 10.5px; color: #5F6778; }
.port-spot-cmd { color: #00E599; }
.port-spot-empty { margin: 0; padding: 16px; text-align: center; color: #5F6778; font-size: 12.5px; }
.port-mobile { display: flex; flex-direction: column; height: 100dvh; width: 100%; max-width: 100%; overflow: hidden; background: #090A0D; color: #F3F5F7; box-sizing: border-box; }
.port-mstatus { flex: 0 0 48px; height: 48px; display: flex; align-items: center; justify-content: space-between; padding-inline: 14px; background: #0D0F14; border-block-end: 1px solid #262A35; box-sizing: border-box; }
.port-mstatus-end { display: flex; align-items: center; gap: 8px; }
.port-micon-btn { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; border: 1px solid #262A35; background: transparent; color: #F3F5F7; cursor: pointer; }
.port-mtabs { flex: 0 0 40px; display: flex; gap: 4px; padding: 4px 10px; background: #0D0F14; border-block-end: 1px solid #262A35; box-sizing: border-box; }
.port-mtab { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: transparent; color: #98A0B0; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
.port-mtab-active { background: #00E599; color: #090A0D; }
.port-mpanel-wrap { flex: 1; min-height: 0; overflow: hidden; padding: 10px; box-sizing: border-box; }
.port-mpanel { height: 100%; animation: port-tab-in .24s ease; }
@keyframes port-tab-in { from { transform: translateX(24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
[dir="ltr"] .port-mpanel { animation-name: port-tab-in-ltr; }
@keyframes port-tab-in-ltr { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
.port-mwindow { display: flex; flex-direction: column; height: 100%; border: 1px solid #00E599; border-radius: 10px; background: #13151B; box-shadow: 0 0 0 1px rgba(0,229,153,.35), 0 12px 40px rgba(0,229,153,.12); overflow: hidden; box-sizing: border-box; }
.port-mwindow-chrome { flex: 0 0 28px; height: 28px; display: flex; align-items: center; justify-content: space-between; padding-inline: 10px; background: #161922; border-block-end: 1px solid #262A35; font-size: 11px; color: #F3F5F7; box-sizing: border-box; }
.port-mwindow-sub { color: #5F6778; }
.port-mwindow-ctls { color: #98A0B0; letter-spacing: 4px; }
.port-mcta { margin: 0 10px 10px; width: calc(100% - 20px); }
.port-msheet-backdrop { position: fixed; inset: 0; z-index: 1000; background: rgba(0,0,0,.6); display: flex; align-items: flex-end; justify-content: center; }
.port-msheet { width: 100%; max-width: 560px; height: 84dvh; background: #13151B; border-radius: 20px 20px 0 0; border-top: 1px solid #00E599; box-shadow: 0 -8px 40px rgba(0,229,153,.18); display: flex; flex-direction: column; overflow: hidden; animation: port-sheet-in .28s ease; box-sizing: border-box; }
@keyframes port-sheet-in { from { transform: translateY(40px); opacity: .6; } to { transform: translateY(0); opacity: 1; } }
.port-msheet-grip { width: 44px; height: 4px; border-radius: 999px; background: #262A35; margin: 10px auto 4px; flex: 0 0 auto; }
.port-msheet-head { display: flex; align-items: center; justify-content: space-between; padding: 6px 14px 10px; border-block-end: 1px solid #262A35; color: #F3F5F7; font-size: 12px; }
.port-msheet-head button { border: 0; background: transparent; color: #98A0B0; cursor: pointer; padding: 4px; }
.port-msheet .port-cart, .port-msheet .port-compare { padding: 12px 14px; }
.port-mspot-backdrop { position: fixed; inset: 0; z-index: 1001; background: rgba(0,0,0,.55); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); display: flex; align-items: flex-start; justify-content: center; padding: 12vh 16px 0; box-sizing: border-box; }
.port-mspot { width: min(540px, 100%); background: #13151B; border: 1px solid #262A35; border-radius: 12px; overflow: hidden; animation: port-spot-in .16s ease; }
@keyframes port-spot-in { from { transform: scale(.96); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.port-mtaskbar { flex: 0 0 54px; height: 54px; display: flex; background: #0D0F14; border-block-start: 1px solid #262A35; box-sizing: border-box; }
.port-mtaskbar button { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border: 0; background: transparent; color: #98A0B0; font-family: inherit; font-size: 10px; font-weight: 700; cursor: pointer; }
@media (hover:hover) and (pointer:fine) {
  .port-leaf:hover, .port-folder-row:hover, .port-spot-row:hover { background: rgba(255,255,255,.05); }
  .port-pill:hover, .port-mtab:hover { color: #F3F5F7; }
  .port-cta:hover { background: #14F2A8; }
  .port-add-btn:hover, .port-compare-pick:hover, .port-upsell button:hover { background: rgba(0,229,153,.12); }
  .port-spot-pill:hover { border-color: #00E599; }
}
@media (prefers-reduced-motion: reduce) {
  .port-live-dot, .port-cursor, .port-badge, .port-photo-in, .port-chip, .port-gauge-fill, .port-mpanel, .port-msheet, .port-mspot, .port-cli-text { animation-duration: .01ms !important; animation-delay: 0ms !important; }
  .port-subtab-pill, .port-mode-indicator, .port-bar-fill, .port-showcase-img, .port-folder-chev { transition-duration: .01ms !important; }
}
`;
