// ============================================================================
// MeterOS — مِتر / STORE OS — light streetwear store as a Studio OS.
//
// A windowed OS desktop (Tiled / Float) built on the shared, themeable
// StudioOSShell (./StudioOSShell.tsx). The shell owns the window manager
// (mode, open/minimize/focus/z-order, gutters, drag, hotkeys, Spotlight
// modal); this file owns everything Meter-specific: the OS bar, the
// folders / preview / order.sh windows, size-guide.app + cart.app, the
// ⌘K Spotlight content, and the mobile window-switcher UI.
//
// Data: METER_CONFIG from ../templateFeatures.ts (6 SKUs meter-1..6 +
// socks upsell + bundle math). Products come in through props
// (resolved 20: 6 SKUs first, then 14 pool fashion products) — this
// file never invents a photo URL; it only renders product.imageUrl.
// Bundle rule (FIXED 2-LINE ORDER, not a cart rule): hoodie 1,190 +
// cargo 700 = 1,890 — exactly the bundle pay-total. The "save 250"
// is vs. the separate LIST prices (cargo originalPrice 950, so list
// total = 1,190 + 950 = 2,140 − 250 = 1,890). The COD bundle is a
// 2-line order (hoodie + cargo) with total 1,890. There is
// deliberately NO 'bundle' rule for Meter in the feature map — a
// fixedCombo −250 on catalog prices would charge 1,640 and
// undercharge by 250. The component shows the "خصم الطقم -250" tag
// computed vs. the 2,140 list total.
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
  Home,
  Minus,
  MoveHorizontal,
  Play,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  User,
  X,
} from 'lucide-react';
import { StudioOSShell } from './StudioOSShell';
import type { OSWindowDef, StudioOSHandle, StudioOSTheme } from './StudioOSShell';
import { METER_CONFIG, codShipping, recommendMeterSize } from '../templateFeatures';
import type { BundleResult, MeterSku } from '../templateFeatures';
import type { CodFields, CodLineInput, CodOrder, CodSubmitResult } from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y, validateCheckoutFields, type CheckoutA11y } from './checkoutFieldA11y';
import { useShippingSettings } from './shippingSettingsContext';
import type { CartItem, CustomProduct } from '../../types';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface MeterOSProps {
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
// Meter theme tokens (passed to the shell as StudioOSTheme)
// ---------------------------------------------------------------------------

export const METER_THEME: StudioOSTheme = {
  canvas: '#E9ECF1',
  bar: '#FFFFFF',
  surface: '#FFFFFF',
  chrome: '#F4F6F9',
  input: '#F4F6F9',
  text: '#111318',
  secondary: '#5B6270',
  muted: '#8C94A4',
  accent: '#254BFF',
  accentHover: '#1A3BE0',
  accentGlow: 'rgba(37,75,255,0.20)',
  amber: '#C7FF2E',
  border: '#CFD5DF',
  activeBorder: '#254BFF',
  radius: 10,
  dotGrid: 'radial-gradient(rgba(17,19,24,0.11) 1px, transparent 1px)',
};

/* GOVERNORATES — same list as CodQuickOrder (its GOVERNORATES is not
 *  exported, so the list is copied here verbatim). */
const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

const PHONE_RE = /^01[0-9]{9}$/;
const WAIT = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------------------
// Shared core state (desktop + mobile)
// ---------------------------------------------------------------------------

type BundleSel = 'single' | 'outfit';
type CheckoutSource = 'active' | 'cart';
type PreviewTab = 'front' | 'back' | 'size';
type DimKey = 'A' | 'B' | 'C';

interface CodFormState {
  name: string;
  phone: string;
  governorate: string;
  address: string;
}

interface MeterCore {
  products: CustomProduct[];
  productById: Map<string, CustomProduct>;
  skuById: Map<string, MeterSku>;
  activeSku: MeterSku;
  activeProduct: CustomProduct | undefined;
  activeId: string;
  setActive: (productId: string) => void;
  size: string;
  setSize: (s: string) => void;
  previewTab: PreviewTab;
  setPreviewTab: (t: PreviewTab) => void;
  scrub: number;
  setScrub: (v: number) => void;
  folders: { name: string; count: string; skus: MeterSku[]; hot: boolean; kind: 'drop' | 'jackets' | 'outfit' | 'accessories' }[];
  expanded: Set<string>;
  toggleFolder: (name: string) => void;
  bundleSel: BundleSel;
  setBundleSel: (b: BundleSel) => void;
  checkoutSource: CheckoutSource;
  setCheckoutSource: (s: CheckoutSource) => void;
  cliCommand: string;
  cliShown: string;
  hoodieProduct: CustomProduct | undefined;
  cargoProduct: CustomProduct | undefined;
  hoodieSku: MeterSku;
  cargoSku: MeterSku | undefined;
  hasOutfitPair: boolean;
  socksInCart: boolean;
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
  hoverDim: DimKey | null;
  setHoverDim: (d: DimKey | null) => void;
  calcHeight: number;
  setCalcHeight: (n: number) => void;
  calcWeight: number;
  setCalcWeight: (n: number) => void;
  recommendedSize: string;
  spotQuery: string;
  setSpotQuery: (q: string) => void;
}

function useMeterCore(props: MeterOSProps): MeterCore {
  const { products, cart, bundleResult, grandTotal, freeShipThreshold, onCodSubmit } = props;
  const threshold = freeShipThreshold ?? METER_CONFIG.freeShipThreshold;

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const skuById = useMemo(() => new Map(METER_CONFIG.skus.map((s) => [s.productId, s])), []);

  const [activeId, setActiveId] = useState('meter-1');
  const [size, setSizeState] = useState('L');
  const [previewTab, setPreviewTabState] = useState<PreviewTab>('front');
  const [scrub, setScrubState] = useState(100);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['دروب 05 — شتاء 26']));
  const [bundleSel, setBundleSelState] = useState<BundleSel>('single');
  const [checkoutSource, setCheckoutSource] = useState<CheckoutSource>('active');
  const [cod, setCod] = useState<CodFormState>({ name: '', phone: '', governorate: GOVERNORATES[0], address: '' });
  const { settings: merchantSettings } = useShippingSettings();
  const [codErrors, setCodErrors] = useState<Partial<Record<keyof CodFormState, string>>>({});
  const checkoutA11y = useCheckoutA11y();
  const [execPhase, setExecPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [execSteps, setExecSteps] = useState<string[]>([]);
  const [execError, setExecError] = useState<string | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [cliShown, setCliShown] = useState('');
  const [hoverDim, setHoverDim] = useState<DimKey | null>(null);
  const [calcHeight, setCalcHeight] = useState(182);
  const [calcWeight, setCalcWeight] = useState(74);
  const [spotQuery, setSpotQuery] = useState('');

  const activeSku = skuById.get(activeId) ?? METER_CONFIG.skus[0];
  const activeProduct = productById.get(activeId);
  const hoodieSku = METER_CONFIG.skus[0];
  const cargoSku = skuById.get('meter-2');
  const hoodieProduct = productById.get('meter-1');
  const cargoProduct = productById.get('meter-2');
  const recommendedSize = useMemo(
    () => recommendMeterSize(calcHeight, calcWeight),
    [calcHeight, calcWeight],
  );

  const setActive = (productId: string) => {
    const sku = skuById.get(productId);
    if (!sku) return;
    setActiveId(productId);
    setSizeState(sku.sizes?.includes('L') ? 'L' : sku.sizes?.[0] ?? '');
    setPreviewTabState('front');
    setScrubState(100);
    setCheckoutSource('active');
    setReceiptId(null);
    setExecPhase('idle');
    setExecSteps([]);
  };

  const setSize = (s: string) => {
    setSizeState(s);
    setCheckoutSource('active');
  };

  const setPreviewTab = (t: PreviewTab) => {
    setPreviewTabState(t);
    if (t === 'front') setScrubState(100);
    if (t === 'back') setScrubState(0);
  };

  const setScrub = (v: number) => {
    setScrubState(Math.max(0, Math.min(100, v)));
    setPreviewTabState(v >= 50 ? 'front' : 'back');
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

  const folders = useMemo(
    () => [
      { name: 'دروب 05 — شتاء 26', count: '06', skus: METER_CONFIG.skus, hot: true, kind: 'drop' as const },
      { name: 'جواكت ستريت', count: '01', skus: METER_CONFIG.skus.filter((s) => s.category === 'جواكت ستريت'), hot: false, kind: 'jackets' as const },
      { name: 'باقات الطقم', count: '01', skus: [] as MeterSku[], hot: true, kind: 'outfit' as const },
      { name: 'إكسسوارات', count: '01', skus: [] as MeterSku[], hot: false, kind: 'accessories' as const },
    ],
    [],
  );

  const hasOutfitPair = useMemo(
    () =>
      cart.some((c) => c.id === 'meter-1') && cart.some((c) => c.id === 'meter-2'),
    [cart],
  );
  const socksInCart = useMemo(() => cart.some((c) => c.id === METER_CONFIG.socksUpsell.id), [cart]);

  // Live reactive CLI command: rewrites on SKU / size / bundle switch.
  const cliCommand = useMemo(() => {
    if (checkoutSource === 'cart') return '$ order --cart --cod';
    const base = `$ order --sku ${activeSku.sku} --size ${size || '—'} --cod`;
    return bundleSel === 'outfit' ? `${base} --bundle outfit` : base;
  }, [activeSku.sku, size, bundleSel, checkoutSource]);

  // Crisp ~160ms scramble / token-flash transition on every CLI rewrite.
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
    }, 27);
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
  // Bundle math (see file header): hoodie 1,190 + cargo 700 = 1,890.
  // The −250 is vs. the 2,140 LIST total (cargo originalPrice 950) —
  // never a discount on catalog prices.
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
    if (bundleSel === 'outfit' && hoodieProduct && cargoProduct) {
      return {
        lines: [
          { product: hoodieProduct, size, color: '', qty: 1, unitPrice: hoodieProduct.price },
          { product: cargoProduct, size: '32', color: '', qty: 1, unitPrice: cargoProduct.price },
        ],
        total: METER_CONFIG.bundlePrice,
        note: `باقة الطقم — وفرت ${METER_CONFIG.bundleSave} ج.م + شحن مجاني`,
        sku: hoodieSku.sku,
      };
    }
    const p = activeProduct;
    if (!p) return { lines: [], total: 0, sku: activeSku.sku };
    const shipping = codShipping(p.price, threshold, false, { governorate: cod.governorate, settings: merchantSettings });
    return {
      lines: [{ product: p, size, color: '', qty: 1, unitPrice: p.price }],
      total: p.price + shipping,
      sku: activeSku.sku,
    };
  };

  const codTotal = useMemo(
    () => buildCodOrder().total,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checkoutSource, bundleSel, activeProduct, size, bundleResult, grandTotal],
  );
  const codNote = useMemo(
    () => buildCodOrder().note,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checkoutSource, bundleSel, activeProduct, bundleResult],
  );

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
    const step1 = `> validating_stock ${order.sku} [${size}]... OK`;
    const step2 = '> booking_cod_shipment... OK';
    await WAIT(180);
    setExecSteps([step1]);
    await WAIT(200);
    setExecSteps([step1, step2]);
    await WAIT(240);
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
    size,
    setSize,
    previewTab,
    setPreviewTab,
    scrub,
    setScrub,
    folders,
    expanded,
    toggleFolder,
    bundleSel,
    setBundleSel,
    checkoutSource,
    setCheckoutSource,
    cliCommand,
    cliShown,
    hoodieProduct,
    cargoProduct,
    hoodieSku,
    cargoSku,
    hasOutfitPair,
    socksInCart,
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
    hoverDim,
    setHoverDim,
    calcHeight,
    setCalcHeight,
    calcWeight,
    setCalcWeight,
    recommendedSize,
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
    <span className="meter-stars" aria-label={`تقييم ${rating} من 5`}>
      <Star size={13} fill="#F5A623" color="#F5A623" />
      <span>{rating.toFixed(1)}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// WINDOW 1 — folders.dir // شجرة الأقسام
// ---------------------------------------------------------------------------

function FoldersBody({
  core,
  onAddSocks,
  onPickBundle,
}: {
  core: MeterCore;
  onAddSocks: () => void;
  onPickBundle: () => void;
}) {
  const socks = METER_CONFIG.socksUpsell;
  return (
    <div className="meter-folders">
      <div className="meter-tree" role="tree" aria-label="شجرة الأقسام">
        {core.folders.map((folder) => {
          const open = core.expanded.has(folder.name);
          return (
            <div key={folder.name} className="meter-folder">
              <button
                type="button"
                className="meter-folder-row"
                aria-expanded={open}
                onClick={() => core.toggleFolder(folder.name)}
              >
                <ChevronDown size={14} className={`meter-folder-chev${open ? ' meter-folder-chev-open' : ''}`} />
                <span className="meter-folder-name">{folder.name}</span>
                {folder.hot ? <Flame size={13} color="#254BFF" /> : null}
                <span className="meter-folder-count" style={mono}>({folder.count})</span>
              </button>
              {open ? (
                <div className="meter-leaves">
                  {folder.kind === 'outfit' ? (
                    <button
                      type="button"
                      className={`meter-leaf${core.bundleSel === 'outfit' ? ' meter-leaf-active' : ''}`}
                      onClick={onPickBundle}
                    >
                      <span className="meter-leaf-sku" style={mono}>SET-01</span>
                      <span className="meter-leaf-name">باقة الطقم: هودي + كارجو باجي</span>
                      <span className="meter-leaf-meta" style={mono}>1,890</span>
                    </button>
                  ) : folder.kind === 'accessories' ? (
                    <button
                      type="button"
                      className="meter-leaf"
                      onClick={onAddSocks}
                    >
                      <span className="meter-leaf-sku" style={mono}>ACC-01</span>
                      <span className="meter-leaf-name">{socks.name}</span>
                      <span className="meter-leaf-meta" style={mono}>
                        {core.socksInCart ? '✓ في السلة' : '140'}
                      </span>
                    </button>
                  ) : (
                    folder.skus.map((sku) => {
                      const active = sku.productId === core.activeId;
                      return (
                        <button
                          key={sku.productId}
                          type="button"
                          role="treeitem"
                          aria-selected={active}
                          className={`meter-leaf${active ? ' meter-leaf-active' : ''}`}
                          onClick={() => core.setActive(sku.productId)}
                        >
                          <span className="meter-leaf-sku" style={mono}>{sku.sku}</span>
                          <span className="meter-leaf-name">{sku.nameAr}</span>
                          {active ? (
                            <span className="meter-leaf-open">● {sku.gsm ?? sku.sizes?.[0] ?? ''} (مفتوح)</span>
                          ) : (
                            <span className="meter-leaf-meta" style={mono}>{sku.gsm ?? ''}</span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="meter-stock-strip">
        <span className="meter-live-dot" />
        المخزون: جاهز للشحن الفوري
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// WINDOW 2 — preview.app // معاينة القطعة
// ---------------------------------------------------------------------------

function PreviewBody({
  core,
  formatPrice,
  onAddToCart,
  onOpenSizeGuide,
  compact = false,
}: {
  core: MeterCore;
  formatPrice: (n: number) => string;
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  onOpenSizeGuide: () => void;
  compact?: boolean;
}) {
  const { activeSku, activeProduct } = core;
  const [shownId, setShownId] = useState(core.activeId);
  const [leaving, setLeaving] = useState(false);
  const showcaseRef = useRef<HTMLDivElement>(null);

  // Outgoing photo fades/scales out (120ms) before the incoming one
  // enters with a masked reveal (240ms).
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
  const oldPrice = activeProduct?.originalPrice;
  const sizes = activeSku.sizes ?? [];
  const sizeIdx = Math.max(0, sizes.indexOf(core.size));

  const scrubFromEvent = (e: React.PointerEvent) => {
    const rect = showcaseRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const x = (e.clientX - rect.left) / rect.width;
    // Physical left→right maps to front→back reveal.
    core.setScrub(Math.round(x * 100));
  };

  const onShowcasePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-meter-overlay]')) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    scrubFromEvent(e);
    const move = (ev: PointerEvent) => {
      const rect = showcaseRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      const x = (ev.clientX - rect.left) / rect.width;
      core.setScrub(Math.round(x * 100));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const tabs: { id: PreviewTab; label: string }[] = [
    { id: 'front', label: 'الأمام' },
    { id: 'back', label: 'الظهر' },
    { id: 'size', label: 'جدول المقاسات' },
  ];
  const tabIdx = tabs.findIndex((t) => t.id === core.previewTab);

  return (
    <div className="meter-preview">
      <div className="meter-subtabs" role="tablist" aria-label="أقسام المعاينة">
        <span
          className="meter-subtab-pill"
          style={{ insetInlineStart: `calc(${(tabIdx * 100) / 3}% + 2px)` }}
        />
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={core.previewTab === t.id}
            className={`meter-subtab${core.previewTab === t.id ? ' meter-subtab-active' : ''}`}
            onClick={() => {
              if (t.id === 'size') onOpenSizeGuide();
              else core.setPreviewTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="meter-showcase-wrap">
        <div
          ref={showcaseRef}
          className={`meter-showcase${compact ? ' meter-showcase-compact' : ''}`}
          onPointerDown={onShowcasePointerDown}
          role="img"
          aria-label={`معاينة ${shownSku.nameAr} — اسحب للمقارنة بين الأمام والظهر`}
        >
          {shownProduct ? (
            <div
              key={shownId}
              className={`meter-photo-stack${isCurrent && !leaving ? ' meter-photo-in' : ''}`}
              style={{
                transform: leaving ? 'scale(0.97)' : 'scale(1)',
                opacity: leaving ? 0 : 1,
              }}
            >
              {/* Back crop: same photo, different object-position + zoom —
                  no second photo exists in the repo. */}
              <SmartStoreImage
                src={shownProduct.imageUrl}
                alt=""
                aria-hidden
                draggable={false}
                className="meter-showcase-img meter-showcase-img-back"
                style={{ clipPath: `inset(0 0 0 ${core.scrub}%)` }}
              />
              <SmartStoreImage
                src={shownProduct.imageUrl}
                alt={shownSku.nameAr}
                draggable={false}
                className="meter-showcase-img meter-showcase-img-front"
              />
              {core.scrub > 4 && core.scrub < 96 ? (
                <span
                  className="meter-scrub-line"
                  style={{ insetInlineStart: `${core.scrub}%` }}
                >
                  <span className="meter-scrub-handle">
                    <MoveHorizontal size={13} />
                  </span>
                </span>
              ) : null}
            </div>
          ) : null}
          {shownSku.gsm ? (
            <span className="meter-gsm-badge" style={mono} data-meter-overlay>
              {shownSku.gsm} • OVERSIZED
            </span>
          ) : (
            <span className="meter-gsm-badge" style={mono} data-meter-overlay>
              {shownSku.sku}
            </span>
          )}
          {shownSku.modelRef ? (
            <span className="meter-model-pill" data-meter-overlay>
              طول الموديل {shownSku.modelRef.heightCm} سم • يرتدي {shownSku.modelRef.wearsSize}
            </span>
          ) : null}
          <span className="meter-scrub-hint" style={mono} data-meter-overlay>
            اسحب للمقارنة أمام / ظهر
          </span>
        </div>
      </div>

      <div className="meter-footer">
        <div className="meter-footer-top">
          <h3 className="meter-footer-title">{activeSku.nameAr}</h3>
          <Stars rating={activeSku.rating} />
          <span className="meter-reviews">({activeSku.reviewsCount})</span>
        </div>
        {sizes.length > 0 ? (
          <div className="meter-sizes" role="radiogroup" aria-label="المقاس">
            <span
              className="meter-size-pill-indicator"
              style={{
                insetInlineStart: `calc(${(sizeIdx * 100) / sizes.length}% + 2px)`,
                width: `calc(${100 / sizes.length}% - 4px)`,
              }}
            />
            {sizes.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={core.size === s}
                className={`meter-size-btn${core.size === s ? ' meter-size-btn-active' : ''}`}
                onClick={() => core.setSize(s)}
              >
                {s}
              </button>
            ))}
          </div>
        ) : null}
        <div className="meter-price-row">
          <span className="meter-price">
            <CountUp value={activeProduct?.price ?? 0} format={formatPrice} />
          </span>
          {oldPrice ? <span className="meter-old-price">{formatPrice(oldPrice)}</span> : null}
          <button
            type="button"
            className="meter-add-btn"
            disabled={!activeProduct}
            onClick={() => {
              if (activeProduct) onAddToCart(activeProduct, core.size);
            }}
          >
            <ShoppingBag size={14} /> أضف للسلة
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// WINDOW 3 — order.sh // تيرمينال الطلب السريع (1-Step COD)
// ---------------------------------------------------------------------------

function OrderBody({
  core,
  formatPrice,
}: {
  core: MeterCore;
  formatPrice: (n: number) => string;
}) {
  const { whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const { activeProduct, hoodieProduct, cargoProduct } = core;
  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const outfitAvailable = Boolean(hoodieProduct && cargoProduct);
  const singlePrice = activeProduct?.price ?? 0;

  const fieldError = (k: keyof CodFormState) => core.codErrors[k];
  const checkoutA11y = core.checkoutA11y;

  if (core.execPhase === 'done' && core.receiptId) {
    return (
      <div className="meter-order">
        <div className="meter-cli" style={mono} aria-live="polite">
          {core.execSteps.map((s, i) => (
            <div key={i} className="meter-exec-line">{s}</div>
          ))}
          <span className="meter-cursor">▋</span>
        </div>
        <div className="meter-receipt">
          <span className="meter-receipt-check"><Check size={22} /></span>
          <p className="meter-receipt-title">تم تنفيذ الطلب بنجاح</p>
          <p className="meter-receipt-id" style={mono}>ORDER #{core.receiptId}</p>
          <p className="meter-receipt-total">الإجمالي: {formatPrice(core.codTotal)} — الدفع عند الاستلام</p>
          {core.codNote ? <p className="meter-receipt-note">{core.codNote}</p> : null}
          <a
            className="meter-wa-btn"
            href={whatsappHref(`تأكيد طلب ${core.receiptId} — ${core.activeSku.nameAr}`)}
            target="_blank"
            rel="noreferrer"
          >
            تأكيد الطلب على واتساب
          </a>
          <button type="button" className="meter-receipt-again" onClick={core.resetExec}>
            تنفيذ طلب جديد
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="meter-order">
      <div className="meter-cli" style={mono} aria-live="polite">
        <span className="meter-cli-prompt">$</span>{' '}
        <span key={core.cliCommand} className="meter-cli-text">{core.cliShown || core.cliCommand}</span>
        <span className="meter-cursor">▋</span>
      </div>

      {core.checkoutSource === 'cart' ? (
        <div className="meter-cart-source">
          <span>طلب من السلة — الإجمالي {formatPrice(core.codTotal)}</span>
          <button type="button" onClick={() => core.setCheckoutSource('active')}>العودة لطلب قطعة واحدة</button>
        </div>
      ) : (
        <div className="meter-bundles" role="radiogroup" aria-label="اختار الباقة">
          <button
            type="button"
            role="radio"
            aria-checked={core.bundleSel === 'single'}
            className={`meter-bundle-card${core.bundleSel === 'single' ? ' meter-bundle-card-active' : ''}`}
            onClick={() => core.setBundleSel('single')}
          >
            <span className="meter-bundle-name">{core.activeSku.nameAr} فقط</span>
            <span className="meter-bundle-price" style={mono}>{formatPrice(singlePrice)}</span>
          </button>
          {outfitAvailable ? (
            <button
              type="button"
              role="radio"
              aria-checked={core.bundleSel === 'outfit'}
              className={`meter-bundle-card${core.bundleSel === 'outfit' ? ' meter-bundle-card-active' : ''}`}
              onClick={() => core.setBundleSel('outfit')}
            >
              <span className="meter-bundle-badge">الأكثر طلباً</span>
              <span className="meter-bundle-name">باقة الطقم: هودي + كارجو باجي</span>
              <span className="meter-bundle-price" style={mono}>
                {formatPrice(METER_CONFIG.bundlePrice)}
                <span className="meter-bundle-save">
                  وفّر {METER_CONFIG.bundleSave} + شحن مجاني
                </span>
              </span>
            </button>
          ) : null}
        </div>
      )}

      {core.execPhase === 'running' ? (
        <div className="meter-exec" style={mono} aria-live="polite">
          {core.execSteps.map((s, i) => (
            <div key={i} className="meter-exec-line">{s}</div>
          ))}
          <span className="meter-cursor">▋</span>
        </div>
      ) : (
        <form
          noValidate
          className="meter-cod-form"
          onSubmit={(e) => {
            e.preventDefault();
            void core.submitCod();
          }}
        >
          <div className="meter-cod-grid">
            <label className="meter-field" {...checkoutA11y.labelProps('name')}>
              الاسم الكامل
              <input
                type="text"
                value={core.cod.name} {...checkoutA11y.fieldProps('name', fieldError('name'))} onBlur={(e) => core.blurCodField('name', e.target.value)}
                onChange={(e) => core.setCodField('name', e.target.value)}
                placeholder="ادخل اسمك بالكامل"
              />
              {fieldError('name') ? <span id={checkoutA11y.errorId('name')} role="alert" className="meter-field-error">{fieldError('name')}</span> : null}
            </label>
            <label className="meter-field" {...checkoutA11y.labelProps('phone')}>
              رقم الموبايل / واتساب
              <input
                type="tel"
                dir="ltr"
                value={core.cod.phone} {...checkoutA11y.fieldProps('phone', fieldError('phone'))} onBlur={(e) => core.blurCodField('phone', e.target.value)}
                onChange={(e) => core.setCodField('phone', e.target.value)}
                placeholder="01xxxxxxxxx"
              />
              {fieldError('phone') ? <span id={checkoutA11y.errorId('phone')} role="alert" className="meter-field-error">{fieldError('phone')}</span> : null}
            </label>
            <label className="meter-field" {...checkoutA11y.labelProps('governorate')}>
              المحافظة
              <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
                value={core.cod.governorate}
                onChange={(v) => core.setCodField('governorate', v)}
                options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
                theme="light"
                aria-label="المحافظة"
                menuFontFamily="var(--store-font-family, inherit)"
                accentColor="#254BFF"
              />
              {fieldError('governorate') ? <span className="meter-field-error">{fieldError('governorate')}</span> : null}
            </label>
            <label className="meter-field" {...checkoutA11y.labelProps('address')}>
              العنوان بالتفصيل
              <input
                type="text"
                value={core.cod.address} {...checkoutA11y.fieldProps('address', fieldError('address'))} onBlur={(e) => core.blurCodField('address', e.target.value)}
                onChange={(e) => core.setCodField('address', e.target.value)}
                placeholder="اسم الشارع، رقم المبنى، الشقة"
              />
              {fieldError('address') ? <span id={checkoutA11y.errorId('address')} role="alert" className="meter-field-error">{fieldError('address')}</span> : null}
            </label>
          </div>
          {core.execError ? <p className="meter-form-error" role="alert">{core.execError}</p> : null}
          <button type="submit" className="meter-cta" disabled={!codTurnstileReady}>
            <Play size={15} fill="currentColor" />
            تأكيد الطلب الآن — {formatPrice(core.codTotal)} (COD)
          </button>
          <p className="meter-trust">
            <span><Check size={13} /> معاينة قبل الدفع</span>
            <span><ShieldCheck size={13} /> استبدال مجاني للمقاس</span>
            <span><Truck size={13} /> شحن 48 ساعة</span>
          </p>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AUX WINDOW A — size-guide.app // دليل المقاسات الذكي
// ---------------------------------------------------------------------------

function SizeGuideBody({
  core,
  onApplySize,
}: {
  core: MeterCore;
  onApplySize: (size: string) => void;
}) {
  const sizes = METER_CONFIG.sizeTable.map((r) => r.size);
  const dims: { key: DimKey; label: string; rows: (r: (typeof METER_CONFIG.sizeTable)[number]) => number }[] = [
    { key: 'A', label: 'A — عرض الصدر', rows: (r) => r.chest },
    { key: 'B', label: 'B — الطول', rows: (r) => r.length },
    { key: 'C', label: 'C — الكتف', rows: (r) => r.shoulder },
  ];

  return (
    <div className="meter-sizeguide">
      <div className="meter-svg-wrap" key={core.size}>
        <svg
          className="meter-hoodie-svg"
          viewBox="0 0 240 250"
          role="img"
          aria-label="رسم توضيحي لهودي أوفرسايز مع أبعاد المقاسات"
        >
          <defs>
            <marker id="meter-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" fill="currentColor" />
            </marker>
          </defs>
          {/* Flat hoodie line drawing */}
          <g fill="none" stroke="#111318" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
            <path d="M78 82 L158 82 L158 226 Q158 232 152 232 L84 232 Q78 232 78 226 Z" />
            <path d="M78 88 L52 100 L34 162 L56 170 L74 112 Z" />
            <path d="M158 88 L184 100 L202 162 L180 170 L162 112 Z" />
            <path d="M92 82 C92 48 144 48 144 82" />
            <path d="M102 82 C102 58 134 58 134 82" />
            <path d="M94 188 L142 188 L137 232 L99 232 Z" />
            <path d="M110 84 L108 102 M126 84 L128 102" />
          </g>
          {/* Dimension C — shoulder */}
          <g
            className={`meter-dim${core.hoverDim === 'C' ? ' meter-dim-active' : ''}`}
            style={{ color: core.hoverDim === 'C' ? '#254BFF' : '#8C94A4' }}
          >
            <line x1="78" y1="64" x2="158" y2="64" pathLength={100} markerStart="url(#meter-arrow)" markerEnd="url(#meter-arrow)" />
            <text x="118" y="56" textAnchor="middle" className="meter-dim-label">C</text>
          </g>
          {/* Dimension A — chest */}
          <g
            className={`meter-dim${core.hoverDim === 'A' ? ' meter-dim-active' : ''}`}
            style={{ color: core.hoverDim === 'A' ? '#254BFF' : '#8C94A4' }}
          >
            <line x1="78" y1="140" x2="158" y2="140" pathLength={100} markerStart="url(#meter-arrow)" markerEnd="url(#meter-arrow)" />
            <text x="118" y="132" textAnchor="middle" className="meter-dim-label">A</text>
          </g>
          {/* Dimension B — length */}
          <g
            className={`meter-dim${core.hoverDim === 'B' ? ' meter-dim-active' : ''}`}
            style={{ color: core.hoverDim === 'B' ? '#254BFF' : '#8C94A4' }}
          >
            <line x1="198" y1="82" x2="198" y2="232" pathLength={100} markerStart="url(#meter-arrow)" markerEnd="url(#meter-arrow)" />
            <text x="212" y="160" textAnchor="middle" className="meter-dim-label">B</text>
          </g>
        </svg>
      </div>

      <table className="meter-size-table">
        <thead>
          <tr>
            <th>البُعد (سم)</th>
            {sizes.map((s) => (
              <th key={s} className={core.size === s ? 'meter-size-col-active' : ''}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dims.map((d) => (
            <tr
              key={d.key}
              className={core.hoverDim === d.key ? 'meter-size-row-hover' : ''}
              onMouseEnter={() => core.setHoverDim(d.key)}
              onMouseLeave={() => core.setHoverDim(null)}
            >
              <td>{d.label}</td>
              {METER_CONFIG.sizeTable.map((r) => (
                <td
                  key={r.size}
                  style={mono}
                  className={core.size === r.size ? 'meter-size-col-active' : ''}
                >
                  {d.rows(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="meter-size-note">
        المقاس المحدد حالياً: <b>{core.size}</b> — مرّر فوق أي صف لإبراز بُعده على الرسم
      </p>

      <div className="meter-calc">
        <p className="meter-calc-title">
          <Ruler size={14} /> حاسبة المقاس
        </p>
        <label className="meter-calc-row">
          <span>الطول: {core.calcHeight} سم</span>
          <input
            type="range"
            min={150}
            max={200}
            value={core.calcHeight}
            onChange={(e) => core.setCalcHeight(Number(e.target.value))}
            aria-label="الطول بالسنتيمتر"
          />
        </label>
        <label className="meter-calc-row">
          <span>الوزن: {core.calcWeight} كجم</span>
          <input
            type="range"
            min={45}
            max={110}
            value={core.calcWeight}
            onChange={(e) => core.setCalcWeight(Number(e.target.value))}
            aria-label="الوزن بالكيلوجرام"
          />
        </label>
        <p className="meter-calc-out">
          {core.calcHeight} سم • {core.calcWeight} كجم ← مقاسك المثالي: <b>{core.recommendedSize}</b> ✓
        </p>
        <button
          type="button"
          className="meter-apply-btn"
          onClick={() => onApplySize(core.recommendedSize)}
        >
          تطبيق مقاس {core.recommendedSize} في الطلب ←
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AUX WINDOW B — cart.app // السلة
// ---------------------------------------------------------------------------

function CartBody({
  props,
  core,
  onGoTerminal,
  confirmLabel,
}: {
  props: MeterOSProps;
  core: MeterCore;
  onGoTerminal: () => void;
  confirmLabel?: string;
}) {
  const { st } = useStoreLanguage();
  const { cart, bundleResult, cartSubtotal, shippingFee, grandTotal, formatPrice, onUpdateQty, onRemoveFromCart, onAddToCart } = props;
  const threshold = props.freeShipThreshold ?? METER_CONFIG.freeShipThreshold;
  const count = cart.reduce((s, l) => s + l.quantity, 0);
  // Outfit pair (hoodie + cargo) unlocks free shipping + sticker pack
  // even below the 2,000 threshold — the bundle includes free shipping.
  const freeShip = cartSubtotal >= threshold || bundleResult.freeShipping === true || core.hasOutfitPair;
  const pct = freeShip ? 100 : cartSubtotal > 0 ? Math.min(100, (cartSubtotal / threshold) * 100) : 0;
  const socks = METER_CONFIG.socksUpsell;

  // "خصم الطقم -250" vs. the separate LIST total (2,140) — display
  // only; the cart lines already price at catalog (1,190 + 700).
  const outfitListTotal = useMemo(() => {
    if (!core.hasOutfitPair) return 0;
    const hoodie = cart.find((c) => c.id === 'meter-1');
    const cargo = cart.find((c) => c.id === 'meter-2');
    const list = (hoodie ? (hoodie.originalPrice ?? hoodie.price) : 0) + (cargo ? (cargo.originalPrice ?? cargo.price) : 0);
    return list - METER_CONFIG.bundlePrice;
  }, [cart, core.hasOutfitPair]);

  return (
    <div className="meter-cart">
      <div className="meter-ship">
        <div className="meter-ship-text">
          {freeShip ? (
            <span><Truck size={13} /> ✓ تم فتح الشحن المجاني + استيكر باك مِتر هدية</span>
          ) : (
            <span>أضف {formatPrice(Math.max(0, threshold - cartSubtotal))} للشحن المجاني + استيكر باك</span>
          )}
          <span style={mono}>{Math.round(pct)}%</span>
        </div>
        <div className="meter-ship-track"><span className="meter-ship-fill" style={{ width: `${pct}%` }} /></div>
      </div>

      {cart.length === 0 ? (
        <p className="meter-cart-empty">السلة فارغة — اختار قطعة من شجرة الأقسام</p>
      ) : (
        <div className="meter-cart-list">
          {cart.map((line, i) => (
            <div key={`${line.id}-${i}`} className="meter-cart-row">
              <SmartStoreImage src={line.imageUrl} alt={line.name} />
              <div className="meter-cart-info">
                <span className="meter-cart-name">{line.name}</span>
                {line.selectedSize ? <span className="meter-cart-meta">مقاس {line.selectedSize}</span> : null}
                <span className="meter-cart-price" style={mono}>{formatPrice(line.price * line.quantity)}</span>
              </div>
              <div className="meter-stepper">
                <button type="button" aria-label="تقليل الكمية" onClick={() => onUpdateQty(i, -1)}><Minus size={13} /></button>
                <span style={mono}>{line.quantity}</span>
                <button type="button" aria-label="زيادة الكمية" onClick={() => onUpdateQty(i, 1)}><Plus size={13} /></button>
              </div>
              <button type="button" className="meter-cart-remove" aria-label={st('حذف من السلة')} onClick={() => onRemoveFromCart(i)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {core.hasOutfitPair && outfitListTotal > 0 ? (
        <div className="meter-bundle-tag">
          خصم الطقم -{formatPrice(outfitListTotal)} — مقابل سعر القائمة 2,140
        </div>
      ) : null}

      {!core.socksInCart ? (
        <div className="meter-upsell">
          <SmartStoreImage src={socks.imageUrl} alt={socks.name} />
          <div className="meter-upsell-info">
            <span>+ أكمل الطقم: {socks.name}</span>
            <span style={mono}>{formatPrice(socks.price)}</span>
          </div>
          <button type="button" onClick={() => onAddToCart(socks)}>
            + أضف
          </button>
        </div>
      ) : (
        <div className="meter-upsell meter-upsell-added">
          <SmartStoreImage src={socks.imageUrl} alt={socks.name} />
          <div className="meter-upsell-info">
            <span>{socks.name}</span>
            <span style={mono}>{formatPrice(socks.price)}</span>
          </div>
          <span className="meter-upsell-done"><Check size={14} /> تمت الإضافة</span>
        </div>
      )}

      <div className="meter-totals">
        <div className="meter-total-row"><span>المجموع الفرعي</span><span style={mono}>{formatPrice(cartSubtotal)}</span></div>
        {core.hasOutfitPair && outfitListTotal > 0 ? (
          <div className="meter-total-row"><span>خصم باقة الطقم (مقابل القائمة)</span><span style={mono}>-{formatPrice(outfitListTotal)}</span></div>
        ) : null}
        <div className="meter-total-row"><span>الشحن</span><span style={mono}>{shippingFee === 0 ? 'مجاني' : formatPrice(shippingFee)}</span></div>
        <div className="meter-total-row meter-total-row-grand">
          <span>الإجمالي</span>
          <span className="meter-grand"><CountUp value={grandTotal} format={formatPrice} /></span>
        </div>
      </div>

      <button type="button" className="meter-cta" disabled={cart.length === 0} onClick={onGoTerminal}>
        <Play size={15} fill="currentColor" />
        {confirmLabel ?? 'إتمام الطلب عبر التيرمينال (COD) ←'}
      </button>
      <p className="meter-cart-count" style={mono}>{count} قطعة في السلة</p>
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
  core: MeterCore;
  commands: SpotCommand[];
  onPickProduct: (productId: string) => void;
  onClose: () => void;
}) {
  const { st } = useStoreLanguage();
  const q = core.spotQuery.trim().toLowerCase();
  const productHits = q
    ? core.products.filter((p) => {
        const sku = core.skuById.get(p.id);
        const hay = `${p.name} ${p.category} ${sku?.sku ?? ''} ${sku?.gsm ?? ''} ${sku?.nameEn ?? ''}`.toLowerCase();
        return hay.includes(q);
      }).slice(0, 6)
    : core.products.slice(0, 5);
  const cmdHits = commands.filter((c) => !q || `${c.label} ${c.keywords}`.toLowerCase().includes(q));

  return (
    <div className="meter-spot">
      <div className="meter-spot-input-row">
        <Search size={16} />
        <input
          autoFocus
          type="text"
          value={core.spotQuery}
          onChange={(e) => core.setSpotQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
          }}
          placeholder="بحث سريع بالكود أو القطعة... جرّب MTR-H01 أو 420 GSM أو كارجو"
          aria-label={st('بحث سريع')}
        />
        <kbd style={mono}>ESC</kbd>
      </div>
      <div className="meter-spot-results">
        {productHits.map((p) => {
          const sku = core.skuById.get(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className="meter-spot-row"
              onClick={() => {
                onPickProduct(p.id);
                onClose();
              }}
            >
              <SmartStoreImage src={p.imageUrl} alt="" />
              <span className="meter-spot-name">{p.name}</span>
              {sku ? <span className="meter-spot-sku" style={mono}>{sku.sku}{sku.gsm ? ` • ${sku.gsm}` : ''}</span> : null}
            </button>
          );
        })}
        {cmdHits.map((c) => (
          <button
            key={c.label}
            type="button"
            className="meter-spot-row meter-spot-cmd"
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
          <p className="meter-spot-empty">لا توجد نتائج مطابقة</p>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DESKTOP — Top OS Bar (36px) + Workspace + Bottom OS Taskbar (40px)
// ---------------------------------------------------------------------------

function MeterDesktop({ props, core }: { props: MeterOSProps; core: MeterCore }) {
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
    const isAux = id === 'sizeguide' || id === 'cart';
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
      id: 'folders',
      title: 'folders.dir',
      subtitle: '// شجرة الأقسام',
      slot: 'right',
      defaultOpen: true,
      content: (os) => (
        <FoldersBody
          core={core}
          onAddSocks={() => props.onAddToCart(METER_CONFIG.socksUpsell)}
          onPickBundle={() => {
            core.setActive('meter-1');
            core.setBundleSel('outfit');
            os.focusWindow('order');
          }}
        />
      ),
    },
    {
      id: 'preview',
      title: 'preview.app',
      subtitle: '// معاينة القطعة',
      slot: 'center',
      defaultOpen: true,
      defaultFocused: true,
      content: (os) => (
        <PreviewBody
          core={core}
          formatPrice={formatPrice}
          onAddToCart={props.onAddToCart}
          onOpenSizeGuide={() => openAux(os, 'sizeguide')}
        />
      ),
    },
    {
      id: 'order',
      title: 'order.sh',
      subtitle: '// تيرمينال الطلب السريع',
      slot: 'left',
      defaultOpen: true,
      content: <OrderBody core={core} formatPrice={formatPrice} />,
    },
    {
      id: 'sizeguide',
      title: 'size-guide.app',
      subtitle: '// دليل المقاسات الذكي',
      slot: 'center',
      closable: true,
      defaultOpen: false,
      floatDefault: { xPct: 30, yPct: 8, wPct: 42, hPct: 80 },
      content: (os) => (
        <SizeGuideBody
          core={core}
          onApplySize={(s) => {
            core.setSize(s);
            os.closeWindow('sizeguide');
            os.focusWindow('order');
          }}
        />
      ),
    },
    {
      id: 'cart',
      title: 'cart.app',
      subtitle: '// السلة',
      slot: 'left',
      closable: true,
      defaultOpen: false,
      floatDefault: { xPct: 4, yPct: 12, wPct: 32, hPct: 74 },
      content: (os) => (
        <CartBody
          props={props}
          core={core}
          onGoTerminal={() => {
            core.setCheckoutSource('cart');
            os.focusWindow('order');
          }}
        />
      ),
    },
  ];

  const pills = [
    { id: 'folders', label: 'الأقسام' },
    { id: 'preview', label: `معاينة ${core.activeSku.nameEn}` },
    { id: 'order', label: 'تيرمينال الطلب' },
    { id: 'sizeguide', label: 'المقاسات' },
    { id: 'cart', label: `السلة [${pad2(cartCount)}]` },
  ];

  return (
    <>
      <style>{METER_CSS}</style>
      <StudioOSShell
        theme={METER_THEME}
        windows={windows}
        defaultMode="tiled"
        style={{ height: '100dvh' }}
        topBar={(os) => (
          <div className="meter-topbar">
            <MerchantLogoMark size={34} />
            <div className="meter-brand" data-paradigm-wordmark>
              <span className="meter-brand-dot" />
              <span className="meter-brand-name">{props.storeName && props.storeName !== 'Meter' ? props.storeName : <>STORE OS <span style={mono}>// مِتر</span></>}</span>
              <span className="meter-brand-ver" style={mono}>DROP 05 • شحن 48 ساعة</span>
            </div>
            <button
              type="button"
              className="meter-spot-pill"
              onClick={() => os.setSpotlightOpen(true)}
              aria-label={st('بحث سريع')}
            >
              <Search size={13} />
              <span>بحث سريع بالكود أو القطعة...</span>
              <kbd style={mono}>⌘K</kbd>
            </button>
            <div className="meter-top-end">
              <div className="meter-mode-switch" role="tablist" aria-label="وضع النوافذ">
                <span
                  className="meter-mode-indicator"
                  style={{ insetInlineStart: os.mode === 'tiled' ? '2px' : 'calc(50% - 2px)' }}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={os.mode === 'tiled'}
                  className={`meter-mode-btn${os.mode === 'tiled' ? ' meter-mode-btn-active' : ''}`}
                  onClick={() => os.setMode('tiled')}
                >
                  Tiled
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={os.mode === 'float'}
                  className={`meter-mode-btn${os.mode === 'float' ? ' meter-mode-btn-active' : ''}`}
                  onClick={() => os.setMode('float')}
                >
                  Float
                </button>
              </div>
              <span className="meter-currency" style={mono}>{props.currency || 'EGP'}</span>
              <button type="button" className="meter-cart-launch" onClick={() => handlePill(os, 'cart')}>
                <ShoppingBag size={14} />
                السلة
                <span key={cartCount} className="meter-badge" style={mono}>[{pad2(cartCount)}]</span>
              </button>
            </div>
          </div>
        )}
        taskbar={(os) => (
          <div className="meter-taskbar">
            {pills.map((p) => {
              const open = os.openWindows.includes(p.id);
              const focused = os.focusedId === p.id;
              const min = os.minimizedIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`meter-pill${focused ? ' meter-pill-focused' : ''}`}
                  onClick={() => handlePill(os, p.id)}
                  aria-pressed={focused}
                >
                  {p.label}
                  {open ? <span className={`meter-pill-dot${min ? ' meter-pill-dot-min' : ''}`} /> : null}
                  {focused ? <span className="meter-pill-underline" /> : null}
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
              { label: '> فتح دليل المقاسات', keywords: 'size مقاسات دليل', run: () => openAux(os, 'sizeguide') },
              { label: '> فتح السلة', keywords: 'cart سلة', run: () => openAux(os, 'cart') },
              { label: '> تبديل وضع Float', keywords: 'float عائم نوافذ', run: () => os.setMode(os.mode === 'float' ? 'tiled' : 'float') },
              { label: '> فتح التيرمينال', keywords: 'terminal تيرمينال طلب', run: () => os.focusWindow('order') },
              { label: '> فتح الأقسام', keywords: 'folders أقسام', run: () => os.focusWindow('folders') },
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

type MobileTab = 'folders' | 'preview' | 'order';

function MeterMobile({ props, core }: { props: MeterOSProps; core: MeterCore }) {
  const { st } = useStoreLanguage();
  const { formatPrice, cart } = props;
  const [tab, setTab] = useState<MobileTab>('preview');
  const [sheet, setSheet] = useState<'cart' | 'sizeguide' | null>(null);
  const [spotOpen, setSpotOpen] = useState(false);
  const [sheetDy, setSheetDy] = useState(0);
  const cartCount = cart.reduce((s, l) => s + l.quantity, 0);
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const tabs: { id: MobileTab; label: string }[] = [
    { id: 'folders', label: 'الأقسام' },
    { id: 'preview', label: 'المعاينة' },
    { id: 'order', label: 'الطلب السريع' },
  ];

  // Swipe-to-dismiss on the sheet drag handle.
  const onGripPointerDown = (e: React.PointerEvent) => {
    const startY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent) => {
      setSheetDy(Math.max(0, ev.clientY - startY));
    };
    const up = (ev: PointerEvent) => {
      if (ev.clientY - startY > 80) setSheet(null);
      setSheetDy(0);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="meter-mobile">
      <style>{METER_CSS}</style>

      <div className="meter-mstatus">
        <MerchantLogoMark size={34} />
            <div className="meter-brand" data-paradigm-wordmark>
          <span className="meter-brand-dot" />
          <span className="meter-brand-name">{props.storeName && props.storeName !== 'Meter' ? props.storeName : <>STORE OS <span style={mono}>// مِتر</span></>}</span>
        </div>
        <div className="meter-mstatus-end">
          <button type="button" className="meter-micon-btn" aria-label={st('بحث سريع')} onClick={() => setSpotOpen(true)}>
            <Search size={17} />
          </button>
          <button type="button" className="meter-cart-launch" onClick={() => setSheet('cart')}>
            <ShoppingBag size={15} />
            <span key={cartCount} className="meter-badge" style={mono}>[{pad2(cartCount)}]</span>
          </button>
        </div>
      </div>

      <div className="meter-mtabs" role="tablist" aria-label="نوافذ المتجر">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`meter-mtab${tab === t.id ? ' meter-mtab-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'preview' ? <span className="meter-pill-dot" /> : null}
          </button>
        ))}
      </div>

      <div className="meter-mpanel-wrap">
        <div key={tab} className="meter-mpanel">
          {tab === 'folders' ? (
            <div className="meter-mwindow">
              <div className="meter-mwindow-chrome">
                <span style={mono}>folders.dir <span className="meter-mwindow-sub">// شجرة الأقسام</span></span>
                <span className="meter-mwindow-ctls">— □ ×</span>
              </div>
              <FoldersBody
                core={core}
                onAddSocks={() => props.onAddToCart(METER_CONFIG.socksUpsell)}
                onPickBundle={() => {
                  core.setActive('meter-1');
                  core.setBundleSel('outfit');
                  setTab('order');
                }}
              />
            </div>
          ) : tab === 'preview' ? (
            <div className="meter-mwindow">
              <div className="meter-mwindow-chrome">
                <span style={mono}>preview.app <span className="meter-mwindow-sub">// معاينة القطعة</span></span>
                <span className="meter-mwindow-ctls">— □ ×</span>
              </div>
              <PreviewBody
                core={core}
                formatPrice={formatPrice}
                onAddToCart={props.onAddToCart}
                onOpenSizeGuide={() => setSheet('sizeguide')}
                compact
              />
              <button
                type="button"
                className={`meter-bundle-toggle${core.bundleSel === 'outfit' ? ' meter-bundle-toggle-active' : ''}`}
                onClick={() => core.setBundleSel(core.bundleSel === 'outfit' ? 'single' : 'outfit')}
                aria-pressed={core.bundleSel === 'outfit'}
              >
                <Flame size={14} />
                باقة الطقم + كارجو — {formatPrice(METER_CONFIG.bundlePrice)}
                {core.bundleSel === 'outfit' ? <span className="meter-bundle-toggle-on">✓ مفعّلة</span> : null}
              </button>
              <button
                type="button"
                className="meter-cta meter-mcta"
                onClick={() => setTab('order')}
              >
                <Play size={15} fill="currentColor" />
                تنفيذ الطلب السريع (COD) — {formatPrice(core.codTotal)}
              </button>
            </div>
          ) : (
            <div className="meter-mwindow">
              <div className="meter-mwindow-chrome">
                <span style={mono}>order.sh <span className="meter-mwindow-sub">// تيرمينال الطلب السريع</span></span>
                <span className="meter-mwindow-ctls">— □ ×</span>
              </div>
              <OrderBody core={core} formatPrice={formatPrice} />
            </div>
          )}
        </div>
      </div>

      {sheet ? (
        <div className="meter-msheet-backdrop" onClick={() => setSheet(null)}>
          <div
            className="meter-msheet"
            role="dialog"
            aria-label={sheet === 'cart' ? st('السلة') : st('دليل المقاسات')}
            onClick={(e) => e.stopPropagation()}
            style={sheetDy > 0 ? { transform: `translateY(${sheetDy}px)` } : undefined}
          >
            <div className="meter-msheet-grip" onPointerDown={onGripPointerDown} />
            <div className="meter-msheet-head">
              <span style={mono}>{sheet === 'cart' ? 'cart.app // السلة' : 'size-guide.app // دليل المقاسات'}</span>
              <button type="button" aria-label={st('إغلاق')} onClick={() => setSheet(null)}>
                <X size={16} />
              </button>
            </div>
            {sheet === 'cart' ? (
              <CartBody
                props={props}
                core={core}
                confirmLabel="تأكيد الطلب الآن (COD) ←"
                onGoTerminal={() => {
                  core.setCheckoutSource('cart');
                  setSheet(null);
                  setTab('order');
                }}
              />
            ) : (
              <SizeGuideBody
                core={core}
                onApplySize={(s) => {
                  core.setSize(s);
                  setSheet(null);
                  setTab('order');
                }}
              />
            )}
          </div>
        </div>
      ) : null}

      {spotOpen ? (
        <div className="meter-mspot-backdrop" onClick={() => setSpotOpen(false)}>
          <div className="meter-mspot" onClick={(e) => e.stopPropagation()}>
            <SpotlightPanel
              core={core}
              onPickProduct={(id) => {
                core.setActive(id);
                setTab('preview');
              }}
              onClose={() => setSpotOpen(false)}
              commands={[
                { label: '> فتح دليل المقاسات', keywords: 'size مقاسات دليل', run: () => setSheet('sizeguide') },
                { label: '> فتح السلة', keywords: 'cart سلة', run: () => setSheet('cart') },
                { label: '> الطلب السريع', keywords: 'order طلب تيرمينال', run: () => setTab('order') },
                { label: '> الأقسام', keywords: 'folders أقسام', run: () => setTab('folders') },
              ]}
            />
          </div>
        </div>
      ) : null}

      <nav className="meter-mtaskbar" aria-label="شريط نظام مِتر">
        <button type="button" onClick={() => setTab('preview')} aria-label="المعاينة">
          <Home size={19} />
          <span>الرئيسية</span>
        </button>
        <button type="button" onClick={() => setSpotOpen(true)} aria-label={st('بحث')}>
          <Search size={19} />
          <span>بحث</span>
        </button>
        <button type="button" onClick={() => setTab('folders')} aria-label="الأقسام">
          <FolderTree size={19} />
          <span>الأقسام</span>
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

export const MeterOS: React.FC<MeterOSProps> = (props) => {
  const core = useMeterCore(props);
  if (props.layout === 'mobile') return <MeterMobile props={props} core={core} />;
  return <MeterDesktop props={props} core={core} />;
};

// ---------------------------------------------------------------------------
// Component-scoped CSS (class names prefixed `meter-`)
// ---------------------------------------------------------------------------

const METER_CSS = `
.meter-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 36px; padding-inline: 12px; box-sizing: border-box; }
.meter-brand { display: flex; align-items: center; gap: 8px; min-width: 0; }
.meter-brand-dot { width: 7px; height: 7px; background: #254BFF; box-shadow: 0 0 8px rgba(37,75,255,.55); flex: 0 0 auto; }
.meter-brand-name { font-weight: 800; font-size: 13px; white-space: nowrap; color: #111318; }
.meter-brand-ver { font-size: 10px; color: #8C94A4; white-space: nowrap; }
.meter-live-dot { width: 8px; height: 8px; border-radius: 50%; background: #254BFF; box-shadow: 0 0 8px rgba(37,75,255,.6); flex: 0 0 auto; animation: meter-pulse-dot 1.8s ease-in-out infinite; }
@keyframes meter-pulse-dot { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .45; transform: scale(.8); } }
.meter-spot-pill { display: flex; align-items: center; gap: 8px; width: 300px; max-width: 32vw; height: 26px; padding-inline: 10px; border-radius: 999px; border: 1px solid #E2E7EF; background: #F4F6F9; color: #5B6270; font-size: 12px; font-family: inherit; cursor: pointer; box-sizing: border-box; }
.meter-spot-pill span { flex: 1; text-align: start; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meter-spot-pill kbd { font-size: 10px; color: #8C94A4; }
.meter-top-end { display: flex; align-items: center; gap: 10px; }
.meter-mode-switch { position: relative; display: flex; height: 26px; border: 1px solid #E2E7EF; border-radius: 999px; background: #F4F6F9; padding: 2px; box-sizing: border-box; }
.meter-mode-indicator { position: absolute; top: 2px; bottom: 2px; width: calc(50% - 4px); border-radius: 999px; background: #111318; transition: inset-inline-start .25s ease; }
.meter-mode-btn { position: relative; z-index: 1; border: 0; background: transparent; color: #5B6270; font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 11px; font-weight: 700; padding-inline: 10px; cursor: pointer; }
.meter-mode-btn-active { color: #F7F9FC; }
.meter-currency { font-size: 11px; color: #5B6270; border: 1px solid #E2E7EF; border-radius: 6px; padding: 3px 7px; }
.meter-cart-launch { display: flex; align-items: center; gap: 6px; height: 28px; padding-inline: 10px; border-radius: 8px; border: 1px solid #254BFF; background: transparent; color: #111318; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
.meter-badge { display: inline-block; color: #254BFF; animation: meter-badge-pop .3s ease; }
@keyframes meter-badge-pop { 0% { transform: scale(1.5); } 100% { transform: scale(1); } }
.meter-taskbar { display: flex; align-items: center; justify-content: center; gap: 4px; height: 40px; padding-inline: 12px; box-sizing: border-box; overflow-x: auto; scrollbar-width: none; }
.meter-taskbar::-webkit-scrollbar { display: none; }
.meter-pill { position: relative; display: flex; align-items: center; gap: 6px; height: 28px; padding-inline: 12px; border: 0; border-radius: 999px; background: transparent; color: #5B6270; font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; }
.meter-pill-focused { color: #111318; }
.meter-pill-dot { width: 6px; height: 6px; border-radius: 50%; background: #254BFF; box-shadow: 0 0 6px rgba(37,75,255,.6); }
.meter-pill-dot-min { background: #8C94A4; box-shadow: none; }
.meter-pill-underline { position: absolute; inset-inline: 10px; bottom: 0; height: 2.5px; border-radius: 2px; background: #254BFF; animation: meter-underline-in .25s ease; }
@keyframes meter-underline-in { from { transform: scaleX(.4); opacity: 0; } to { transform: scaleX(1); opacity: 1; } }
.meter-folders { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.meter-tree { flex: 1; overflow-y: auto; padding: 8px; }
.meter-folder { margin-block-end: 2px; }
.meter-folder-row { display: flex; align-items: center; gap: 6px; width: 100%; padding: 7px 8px; border: 0; border-radius: 8px; background: transparent; color: #111318; font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; text-align: start; }
.meter-folder-chev { color: #8C94A4; transition: transform .18s ease; flex: 0 0 auto; }
.meter-folder-chev-open { transform: rotate(180deg); }
.meter-folder-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meter-folder-count { color: #8C94A4; font-size: 10px; }
.meter-leaves { padding-inline-start: 10px; }
.meter-leaf { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 8px; border: 0; border-inline-start: 3px solid transparent; border-radius: 0 8px 8px 0; background: transparent; color: #5B6270; font-family: inherit; font-size: 12px; cursor: pointer; text-align: start; }
.meter-leaf-sku { font-size: 10px; color: #8C94A4; flex: 0 0 auto; }
.meter-leaf-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meter-leaf-meta { font-size: 10px; color: #8C94A4; }
.meter-leaf-open { font-size: 10px; color: #254BFF; white-space: nowrap; }
.meter-leaf-active { background: rgba(37,75,255,.08); border-inline-start-color: #254BFF; color: #111318; }
.meter-leaf-active .meter-leaf-sku { color: #254BFF; }
.meter-stock-strip { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; margin: 8px; padding: 9px 10px; border-radius: 8px; background: #F4F6F9; border: 1px solid #E2E7EF; color: #5B6270; font-size: 11.5px; font-weight: 700; }
.meter-preview { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.meter-subtabs { position: relative; display: flex; flex: 0 0 auto; margin: 10px 10px 0; padding: 3px; border-radius: 999px; background: #F4F6F9; border: 1px solid #E2E7EF; }
.meter-subtab-pill { position: absolute; top: 3px; bottom: 3px; width: calc(33.333% - 4px); border-radius: 999px; background: #254BFF; transition: inset-inline-start .25s ease; }
.meter-subtab { position: relative; z-index: 1; flex: 1; border: 0; background: transparent; color: #5B6270; font-family: inherit; font-size: 12px; font-weight: 800; padding: 6px 4px; cursor: pointer; white-space: nowrap; }
.meter-subtab-active { color: #FFFFFF; }
.meter-showcase-wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 10px; overflow-y: auto; }
.meter-showcase { position: relative; flex: 1; min-height: 220px; border-radius: 12px; background-color: #F4F6F9; background-image: radial-gradient(rgba(17,19,24,0.11) 1px, transparent 1px); background-size: 20px 20px; overflow: hidden; cursor: ew-resize; touch-action: pan-y; }
.meter-showcase-compact { min-height: 180px; }
.meter-photo-stack { position: absolute; inset: 0; transition: transform .12s ease, opacity .12s ease; }
.meter-photo-in { animation: meter-photo-in .24s ease; }
@keyframes meter-photo-in { from { transform: scale(1.04); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.meter-showcase-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; user-select: none; -webkit-user-drag: none; pointer-events: none; }
.meter-showcase-img-front { object-position: 50% 18%; }
.meter-showcase-img-back { object-position: 50% 85%; transform: scale(1.14); transition: clip-path .24s ease; }
.meter-scrub-line { position: absolute; top: 0; bottom: 0; width: 2px; margin-inline-start: -1px; background: #C7FF2E; box-shadow: 0 0 0 1px rgba(17,19,24,.35); z-index: 2; pointer-events: none; }
.meter-scrub-handle { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: #C7FF2E; color: #111318; box-shadow: 0 2px 10px rgba(0,0,0,.3); }
.meter-gsm-badge { position: absolute; top: 10px; inset-inline-start: 10px; z-index: 3; background: #C7FF2E; color: #111318; font-size: 10.5px; font-weight: 900; letter-spacing: .04em; border-radius: 999px; padding: 5px 10px; pointer-events: none; }
.meter-model-pill { position: absolute; bottom: 10px; inset-inline-start: 50%; transform: translateX(50%); z-index: 3; background: rgba(255,255,255,.92); color: #111318; font-size: 11px; font-weight: 700; border-radius: 999px; padding: 5px 12px; white-space: nowrap; pointer-events: none; }
[dir="ltr"] .meter-model-pill { transform: translateX(-50%); }
.meter-scrub-hint { position: absolute; bottom: 10px; inset-inline-end: 10px; z-index: 3; font-size: 10px; color: #FFFFFF; background: rgba(17,19,24,.6); border-radius: 999px; padding: 4px 9px; pointer-events: none; }
.meter-footer { flex: 0 0 auto; padding: 12px; border-block-start: 1px solid #E2E7EF; background: #FFFFFF; }
.meter-footer-top { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.meter-footer-title { margin: 0; font-size: 15px; font-weight: 900; color: #111318; flex: 1; }
.meter-stars { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 800; color: #F5A623; }
.meter-reviews { font-size: 11px; color: #8C94A4; }
.meter-sizes { position: relative; display: flex; margin-top: 10px; padding: 3px; border-radius: 999px; background: #F4F6F9; border: 1px solid #E2E7EF; }
.meter-size-pill-indicator { position: absolute; top: 3px; bottom: 3px; border-radius: 999px; background: #254BFF; transition: inset-inline-start .25s ease, width .25s ease; }
.meter-size-btn { position: relative; z-index: 1; flex: 1; border: 0; background: transparent; color: #5B6270; font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 12.5px; font-weight: 800; padding: 7px 4px; cursor: pointer; }
.meter-size-btn-active { color: #FFFFFF; }
.meter-price-row { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.meter-price { font-size: 20px; font-weight: 900; color: #254BFF; }
.meter-old-price { font-size: 13px; color: #8C94A4; text-decoration: line-through; }
.meter-add-btn { margin-inline-start: auto; display: flex; align-items: center; gap: 6px; border: 1px solid #254BFF; background: transparent; color: #254BFF; border-radius: 999px; padding: 8px 14px; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
.meter-order { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; padding: 12px; gap: 12px; }
.meter-cli { background: #111318; border: 1px solid #111318; border-radius: 10px; padding: 10px 12px; font-size: 11.5px; line-height: 1.7; color: #F7F9FC; overflow-x: auto; white-space: nowrap; direction: ltr; text-align: left; }
.meter-cli-prompt { color: #C7FF2E; font-weight: 700; }
.meter-cli-text { animation: meter-cli-flash .16s ease; }
@keyframes meter-cli-flash { from { color: #C7FF2E; opacity: .4; } to { color: #F7F9FC; opacity: 1; } }
.meter-cursor { color: #C7FF2E; animation: meter-blink 1s steps(1) infinite; }
@keyframes meter-blink { 0%,55% { opacity: 1; } 56%,100% { opacity: 0; } }
.meter-bundles { display: flex; flex-direction: column; gap: 8px; }
.meter-bundle-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; padding: 12px; border-radius: 10px; border: 1px solid #CFD5DF; background: #FFFFFF; color: #111318; font-family: inherit; cursor: pointer; text-align: start; }
.meter-bundle-card-active { border-color: #254BFF; box-shadow: 0 0 0 1px #254BFF, 0 0 18px rgba(37,75,255,.18); }
.meter-bundle-badge { position: absolute; top: -9px; inset-inline-end: 10px; background: #C7FF2E; color: #111318; font-size: 10px; font-weight: 900; border-radius: 999px; padding: 2px 8px; }
.meter-bundle-name { font-size: 12.5px; font-weight: 800; }
.meter-bundle-price { font-size: 14px; font-weight: 900; color: #254BFF; }
.meter-bundle-save { display: block; font-size: 11px; font-weight: 700; color: #254BFF; }
.meter-cart-source { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border: 1px solid #254BFF; border-radius: 10px; background: rgba(37,75,255,.06); font-size: 12px; font-weight: 800; color: #111318; }
.meter-cart-source button { border: 0; background: transparent; color: #254BFF; font-family: inherit; font-size: 11px; font-weight: 800; cursor: pointer; text-decoration: underline; }
.meter-cod-form { display: flex; flex-direction: column; gap: 10px; }
.meter-cod-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.meter-field { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; font-weight: 700; color: #5B6270; }
.meter-field input, .meter-field select, .meter-field .sketch-select-trigger { width: 100%; box-sizing: border-box; padding: 9px 10px; border-radius: 8px; border: 1px solid #CFD5DF; background: #FFFFFF; color: #111318; font-family: inherit; font-size: 16px; font-weight: 700; outline: none; }
.meter-field input:focus, .meter-field select:focus, .meter-field .sketch-select-trigger:focus { border-color: #254BFF; }
.meter-field-error { font-size: 10.5px; color: #D92D20; font-weight: 700; }
.meter-form-error { margin: 0; font-size: 12px; font-weight: 800; color: #D92D20; }
.meter-cta { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 13px; border: 0; border-radius: 999px; background: #254BFF; color: #FFFFFF; font-family: inherit; font-size: 13.5px; font-weight: 900; cursor: pointer; box-sizing: border-box; }
.meter-cta:disabled { opacity: .45; cursor: not-allowed; }
.meter-trust { display: flex; flex-wrap: wrap; gap: 6px 14px; justify-content: center; margin: 0; font-size: 11px; font-weight: 700; color: #5B6270; }
.meter-trust span { display: inline-flex; align-items: center; gap: 4px; }
.meter-exec { background: #111318; border: 1px solid #111318; border-radius: 10px; padding: 12px; font-size: 11.5px; line-height: 1.9; color: #C7FF2E; direction: ltr; text-align: left; }
.meter-exec-line { white-space: pre-wrap; word-break: break-all; }
.meter-receipt { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 14px; border: 1px dashed #254BFF; border-radius: 12px; background: #F4F6F9; }
.meter-receipt-check { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 50%; background: #254BFF; color: #FFFFFF; }
.meter-receipt-title { margin: 0; font-size: 15px; font-weight: 900; color: #111318; }
.meter-receipt-id { margin: 0; font-size: 12px; color: #254BFF; }
.meter-receipt-total { margin: 0; font-size: 12.5px; font-weight: 700; color: #5B6270; }
.meter-receipt-note { margin: 0; font-size: 11.5px; color: #254BFF; font-weight: 700; }
.meter-wa-btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 18px; border-radius: 999px; background: #254BFF; color: #FFFFFF; font-size: 12.5px; font-weight: 900; text-decoration: none; }
.meter-receipt-again { border: 0; background: transparent; color: #5B6270; font-family: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; text-decoration: underline; }
.meter-sizeguide { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; padding: 12px; gap: 12px; }
.meter-svg-wrap { display: flex; justify-content: center; padding: 8px; border: 1px solid #E2E7EF; border-radius: 12px; background: #F4F6F9; }
.meter-hoodie-svg { width: 100%; max-width: 240px; height: auto; }
.meter-dim line { stroke: currentColor; stroke-width: 1.4; stroke-dasharray: 100; stroke-dashoffset: 0; animation: meter-dim-draw .36s ease; }
.meter-dim-active line { stroke-width: 2.6; }
.meter-dim-label { fill: currentColor; font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 12px; font-weight: 800; }
@keyframes meter-dim-draw { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
.meter-size-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.meter-size-table th, .meter-size-table td { padding: 8px 6px; border-block-end: 1px solid #E2E7EF; text-align: center; color: #111318; }
.meter-size-table th:first-child, .meter-size-table td:first-child { text-align: start; color: #5B6270; }
.meter-size-table tr { transition: background-color .18s ease; }
.meter-size-row-hover { background: rgba(37,75,255,.05); }
.meter-size-col-active { background: rgba(199,255,46,.45) !important; font-weight: 900; }
.meter-size-note { margin: 0; font-size: 11.5px; color: #5B6270; font-weight: 700; }
.meter-calc { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid #E2E7EF; border-radius: 12px; background: #FFFFFF; }
.meter-calc-title { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 900; color: #111318; }
.meter-calc-row { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; color: #5B6270; }
.meter-calc-row input[type="range"] { width: 100%; accent-color: #254BFF; }
.meter-calc-out { margin: 0; font-size: 12.5px; font-weight: 700; color: #111318; }
.meter-calc-out b { color: #254BFF; }
.meter-apply-btn { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 11px; border: 0; border-radius: 999px; background: #254BFF; color: #FFFFFF; font-family: inherit; font-size: 12.5px; font-weight: 900; cursor: pointer; }
.meter-cart { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow-y: auto; padding: 12px; gap: 12px; }
.meter-ship-text { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11.5px; font-weight: 800; color: #5B6270; margin-block-end: 6px; }
.meter-ship-text span:first-child { display: inline-flex; align-items: center; gap: 5px; }
.meter-ship-track { height: 6px; border-radius: 999px; background: #E2E7EF; overflow: hidden; }
.meter-ship-fill { display: block; height: 100%; border-radius: 999px; background: #254BFF; transition: width .5s ease; }
.meter-cart-empty { margin: 0; text-align: center; color: #8C94A4; font-size: 12.5px; font-weight: 700; padding: 18px 0; }
.meter-cart-list { display: flex; flex-direction: column; gap: 8px; }
.meter-cart-row { display: flex; align-items: center; gap: 10px; padding: 8px; border: 1px solid #E2E7EF; border-radius: 10px; background: #F4F6F9; }
.meter-cart-row img { width: 48px; height: 48px; object-fit: cover; border-radius: 8px; flex: 0 0 auto; }
.meter-cart-info { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.meter-cart-name { font-size: 12px; font-weight: 800; color: #111318; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meter-cart-meta { font-size: 10.5px; color: #8C94A4; }
.meter-cart-price { font-size: 12px; color: #254BFF; font-weight: 800; }
.meter-stepper { display: flex; align-items: center; gap: 2px; border: 1px solid #CFD5DF; border-radius: 999px; padding: 2px; }
.meter-stepper button { width: 24px; height: 24px; border: 0; border-radius: 50%; background: transparent; color: #111318; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.meter-stepper span { min-width: 18px; text-align: center; font-size: 12px; font-weight: 800; color: #111318; }
.meter-cart-remove { border: 0; background: transparent; color: #8C94A4; cursor: pointer; padding: 4px; }
.meter-bundle-tag { padding: 9px 10px; border-radius: 8px; background: rgba(199,255,46,.45); border: 1px solid #C7FF2E; color: #111318; font-size: 11.5px; font-weight: 800; }
.meter-upsell { display: flex; align-items: center; gap: 10px; padding: 8px; border: 1px dashed #CFD5DF; border-radius: 10px; }
.meter-upsell img { width: 40px; height: 40px; object-fit: cover; border-radius: 8px; }
.meter-upsell-info { flex: 1; display: flex; flex-direction: column; gap: 2px; font-size: 12px; font-weight: 800; color: #111318; min-width: 0; }
.meter-upsell-info span:last-child { color: #254BFF; }
.meter-upsell button { border: 1px solid #254BFF; background: transparent; color: #254BFF; border-radius: 999px; padding: 6px 12px; font-family: inherit; font-size: 11.5px; font-weight: 900; cursor: pointer; white-space: nowrap; }
.meter-upsell-added { border-style: solid; border-color: #C7FF2E; background: rgba(199,255,46,.18); }
.meter-upsell-done { display: inline-flex; align-items: center; gap: 4px; color: #111318; font-size: 11.5px; font-weight: 900; white-space: nowrap; }
.meter-totals { display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-block-start: 1px solid #E2E7EF; }
.meter-total-row { display: flex; justify-content: space-between; font-size: 12px; color: #5B6270; font-weight: 700; }
.meter-total-row-grand { font-size: 14px; color: #111318; font-weight: 900; }
.meter-grand { color: #254BFF; font-size: 17px; }
.meter-cart-count { margin: 0; text-align: center; font-size: 10.5px; color: #8C94A4; }
.meter-spot { display: flex; flex-direction: column; max-height: 70vh; }
.meter-spot-input-row { display: flex; align-items: center; gap: 10px; padding: 14px; border-block-end: 1px solid #E2E7EF; color: #5B6270; }
.meter-spot-input-row input { flex: 1; border: 0; outline: none; background: transparent; color: #111318; font-family: inherit; font-size: 16px; min-width: 0; }
.meter-spot-input-row kbd { font-size: 10px; color: #8C94A4; border: 1px solid #E2E7EF; border-radius: 5px; padding: 2px 6px; }
.meter-spot-results { overflow-y: auto; padding: 6px; }
.meter-spot-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px; border: 0; border-radius: 8px; background: transparent; color: #111318; font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; text-align: start; }
.meter-spot-row img { width: 36px; height: 36px; object-fit: cover; border-radius: 6px; flex: 0 0 auto; }
.meter-spot-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meter-spot-sku { font-size: 10.5px; color: #8C94A4; }
.meter-spot-cmd { color: #254BFF; }
.meter-spot-empty { margin: 0; padding: 16px; text-align: center; color: #8C94A4; font-size: 12.5px; }
.meter-mobile { display: flex; flex-direction: column; height: 100dvh; width: 100%; max-width: 100%; overflow: hidden; background: #E9ECF1; color: #111318; box-sizing: border-box; }
.meter-mstatus { flex: 0 0 48px; height: 48px; display: flex; align-items: center; justify-content: space-between; padding-inline: 14px; background: #FFFFFF; border-block-end: 1px solid #CFD5DF; box-sizing: border-box; }
.meter-mstatus-end { display: flex; align-items: center; gap: 8px; }
.meter-micon-btn { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 50%; border: 1px solid #CFD5DF; background: transparent; color: #111318; cursor: pointer; }
.meter-mtabs { flex: 0 0 40px; display: flex; gap: 4px; padding: 4px 10px; background: #FFFFFF; border-block-end: 1px solid #CFD5DF; box-sizing: border-box; }
.meter-mtab { flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: transparent; color: #5B6270; font-family: inherit; font-size: 12px; font-weight: 800; cursor: pointer; }
.meter-mtab-active { background: #254BFF; color: #FFFFFF; }
.meter-mtab-active .meter-pill-dot { background: #C7FF2E; box-shadow: 0 0 6px #C7FF2E; }
.meter-mpanel-wrap { flex: 1; min-height: 0; overflow: hidden; padding: 10px; box-sizing: border-box; }
.meter-mpanel { height: 100%; animation: meter-tab-in .22s ease; }
@keyframes meter-tab-in { from { transform: translateX(24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
[dir="ltr"] .meter-mpanel { animation-name: meter-tab-in-ltr; }
@keyframes meter-tab-in-ltr { from { transform: translateX(-24px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
.meter-mwindow { display: flex; flex-direction: column; height: 100%; border: 1px solid #254BFF; border-radius: 10px; background: #FFFFFF; box-shadow: 0 0 0 1px rgba(37,75,255,.25), 0 12px 40px rgba(37,75,255,.12); overflow: hidden; box-sizing: border-box; }
.meter-mwindow-chrome { flex: 0 0 28px; height: 28px; display: flex; align-items: center; justify-content: space-between; padding-inline: 10px; background: #F4F6F9; border-block-end: 1px solid #E2E7EF; font-size: 11px; color: #111318; box-sizing: border-box; }
.meter-mwindow-sub { color: #8C94A4; }
.meter-mwindow-ctls { color: #5B6270; letter-spacing: 4px; }
.meter-bundle-toggle { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0 10px 8px; width: calc(100% - 20px); padding: 11px; border-radius: 999px; border: 1px solid #CFD5DF; background: #FFFFFF; color: #111318; font-family: inherit; font-size: 12.5px; font-weight: 900; cursor: pointer; box-sizing: border-box; }
.meter-bundle-toggle-active { border-color: #254BFF; background: rgba(37,75,255,.07); color: #254BFF; }
.meter-bundle-toggle-on { background: #C7FF2E; color: #111318; font-size: 10.5px; border-radius: 999px; padding: 2px 8px; }
.meter-mcta { margin: 0 10px 10px; width: calc(100% - 20px); }
.meter-msheet-backdrop { position: fixed; inset: 0; z-index: 1000; background: rgba(17,19,24,.45); display: flex; align-items: flex-end; justify-content: center; }
.meter-msheet { width: 100%; max-width: 560px; height: 84dvh; background: #FFFFFF; border-radius: 20px 20px 0 0; border-top: 2px solid #254BFF; box-shadow: 0 -8px 40px rgba(37,75,255,.2); display: flex; flex-direction: column; overflow: hidden; animation: meter-sheet-in .28s ease; box-sizing: border-box; }
@keyframes meter-sheet-in { from { transform: translateY(40px); opacity: .6; } to { transform: translateY(0); opacity: 1; } }
.meter-msheet-grip { width: 44px; height: 4px; border-radius: 999px; background: #CFD5DF; margin: 10px auto 4px; flex: 0 0 auto; touch-action: none; cursor: grab; }
.meter-msheet-head { display: flex; align-items: center; justify-content: space-between; padding: 6px 14px 10px; border-block-end: 1px solid #E2E7EF; color: #111318; font-size: 12px; }
.meter-msheet-head button { border: 0; background: transparent; color: #5B6270; cursor: pointer; padding: 4px; }
.meter-msheet .meter-cart, .meter-msheet .meter-sizeguide { padding: 12px 14px; }
.meter-mspot-backdrop { position: fixed; inset: 0; z-index: 1001; background: rgba(17,19,24,.45); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); display: flex; align-items: flex-start; justify-content: center; padding: 12vh 16px 0; box-sizing: border-box; }
.meter-mspot { width: min(540px, 100%); background: #FFFFFF; border: 1px solid #CFD5DF; border-radius: 12px; overflow: hidden; animation: meter-spot-in .16s ease; }
@keyframes meter-spot-in { from { transform: scale(.96); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.meter-mtaskbar { flex: 0 0 54px; height: 54px; display: flex; background: #FFFFFF; border-block-start: 1px solid #CFD5DF; box-sizing: border-box; }
.meter-mtaskbar button { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border: 0; background: transparent; color: #5B6270; font-family: inherit; font-size: 10px; font-weight: 700; cursor: pointer; }
@media (hover:hover) and (pointer:fine) {
  .meter-leaf:hover, .meter-folder-row:hover, .meter-spot-row:hover { background: rgba(17,19,24,.05); }
  .meter-pill:hover, .meter-mtab:hover { color: #111318; }
  .meter-cta:hover, .meter-apply-btn:hover { background: #1A3BE0; }
  .meter-add-btn:hover, .meter-upsell button:hover { background: rgba(37,75,255,.08); }
  .meter-spot-pill:hover { border-color: #254BFF; }
  .meter-size-btn:hover { color: #111318; }
}
@media (prefers-reduced-motion: reduce) {
  .meter-live-dot, .meter-cursor, .meter-badge, .meter-photo-in, .meter-mpanel, .meter-msheet, .meter-mspot, .meter-cli-text, .meter-dim line, .meter-pill-underline { animation-duration: .01ms !important; animation-delay: 0ms !important; }
  .meter-subtab-pill, .meter-mode-indicator, .meter-size-pill-indicator, .meter-ship-fill, .meter-showcase-img-back, .meter-photo-stack, .meter-folder-chev { transition-duration: .01ms !important; }
}
`;
