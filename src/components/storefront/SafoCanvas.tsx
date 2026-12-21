// SafoCanvas — SAFO / صَفو (skincare)
// Open Spatial Canvas + Interactive Radar Minimap.
//
// The viewport IS the store: a free-panning, wheel/pinch-zoomable
// 2400×1500 dot-grid world with 3 routine clusters. No scrolling
// catalog, no navigation — product drawer, COD and cart all render
// in place. Layout is an explicit prop — NEVER matchMedia /
// window.innerWidth. Camera moves mutate the DOM directly (refs +
// rAF) so pan/zoom never re-renders React; only LOD threshold
// crossings commit to state. COD is cash_on_delivery via onCodSubmit
// only; InstaPay + Vodafone Cash are untouched.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  ArrowLeft,
  CheckCircle2,
  Command,
  Crosshair,
  LayoutGrid,
  Map as MapIcon,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  SAFO_CONFIG,
  codShipping,
  type BundleResult,
} from '../templateFeatures';
import type {
  CodFields,
  CodLineInput,
  CodOrder,
  CodSubmitResult,
} from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { CountUp } from './CountUp';
import { useShippingSettings } from './shippingSettingsContext';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface SafoCanvasProps {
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

type Lod = 'macro' | 'overview' | 'focus';
type PanelTab = 'detail' | 'cart';
type BundleChoice = 'single' | 'routine';

const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

const WORLD_W = SAFO_CONFIG.worldWidth; // 2400
const WORLD_H = SAFO_CONFIG.worldHeight; // 1500
const EMERALD = '#1C6B4C';
const CITRUS = '#D6F5A3';
const INK = '#141916';
const PAPER = '#F6F5F0';
const CHALK = '#FAF9F5';
const STONE = '#D4D2C8';
const SUBTLE = '#E5E3DA';
const MUTED = '#8A928C';
const SECONDARY = '#5B635E';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const lodFor = (zoom: number): Lod => (zoom < 0.8 ? 'macro' : zoom > 1.15 ? 'focus' : 'overview');

/** Cluster a product belongs to (spec clusters first, else nearest centre). */
function clusterOf(
  p: CustomProduct,
  pos: { x: number; y: number },
): (typeof SAFO_CONFIG.clusters)[number] {
  const direct = SAFO_CONFIG.clusters.find((c) => c.productIds.includes(p.id));
  if (direct) return direct;
  let best = SAFO_CONFIG.clusters[0];
  let bestD = Infinity;
  for (const c of SAFO_CONFIG.clusters) {
    const d = Math.hypot(c.centerX - pos.x, c.centerY - pos.y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// 1-step COD form (same CodFields / CodOrder shape + governorate list as
// CodQuickOrder; field names copied exactly: name, phone, governorate,
// address). Shows a botanical receipt + WhatsApp link on success.
// ---------------------------------------------------------------------------
interface SafoCodFormProps {
  lines: CodLineInput[];
  total: number;
  discountNote?: string;
  ctaLabel: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  onDone: () => void;
  governorate: string;
  onGovernorateChange: (g: string) => void;
}

const SafoCodForm: React.FC<SafoCodFormProps> = ({
  lines,
  total,
  discountNote,
  ctaLabel,
  accent,
  onAccText,
  formatPrice,
  onCodSubmit,
  storeName,
  onDone,
  governorate,
  onGovernorateChange: setGovernorate,
}) => {
  const { whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneId, setDoneId] = useState<string | null>(null);
  const checkoutA11y = useCheckoutA11y();

  if (doneId) {
    const waText = `طلب جديد ${doneId} — ${storeName} — صَفو`;
    return (
      <div className="safo-receipt">
        <CheckCircle2 className="safo-receipt-icon" style={{ color: EMERALD }} />
        <p className="safo-receipt-title">تم استلام طلبك بنجاح</p>
        <p className="safo-receipt-line">رقم الطلب: {doneId}</p>
        <p className="safo-receipt-line">هنتواصل معاك للتأكيد، والدفع عند الاستلام</p>
        {discountNote && <p className="safo-receipt-line">{discountNote}</p>}
        <a
          className="safo-wa-link"
          href={whatsappHref(waText)}
          target="_blank"
          rel="noreferrer"
        >
          <MessageCircle className="safo-ic-sm" /> تأكيد الطلب على واتساب
        </a>
        <button type="button" className="safo-btn-ghost" onClick={onDone}>
          متابعة التسوق
        </button>
      </div>
    );
  }

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (name.trim().length < 2) {
      setError('من فضلك اكتب الاسم الكامل');
      return;
    }
    if (!/^01[0-9]{9}$/.test(phone.trim())) {
      setError('رقم الموبايل لازم يبدأ بـ 01 ويكون 11 رقم');
      return;
    }
    if (address.trim().length < 4) {
      setError('من فضلك اكتب العنوان بالتفصيل');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await onCodSubmit(
        { name: name.trim(), phone: phone.trim(), governorate, address: address.trim() },
        { lines, total, discountNote },
      );
      if (res.ok && res.orderId) setDoneId(res.orderId);
      else setError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
    } catch {
      setError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form noValidate onSubmit={submit} className="safo-cod">
      <p className="safo-cod-title">اطلب فوراً — الدفع عند الاستلام</p>
      <div className="safo-cod-grid">
        <label className="safo-field" {...checkoutA11y.labelProps('name')}>
          الاسم الكامل
          <input
            type="text"
            required
            value={name} {...checkoutA11y.fieldProps('name')}
            onChange={(e) => setName(e.target.value)}
            placeholder="ادخل اسمك بالكامل"
          />
          {checkoutA11y.errorEl('name')}
        </label>
        <label className="safo-field" {...checkoutA11y.labelProps('phone')}>
          رقم الموبايل / واتساب
          <input
            type="tel"
            required
            value={phone} {...checkoutA11y.fieldProps('phone')}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01xxxxxxxxx"
            dir="ltr"
          />
          {checkoutA11y.errorEl('phone')}
        </label>
        <label className="safo-field" {...checkoutA11y.labelProps('governorate')}>
          المحافظة
          <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
            value={governorate}
            onChange={(v) => setGovernorate(v)}
            options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
            theme="light"
            aria-label="المحافظة"
            menuFontFamily="var(--store-font-family, inherit)"
            accentColor={accent}
          />
        </label>
        <label className="safo-field" {...checkoutA11y.labelProps('address')}>
          العنوان بالتفصيل
          <input
            type="text"
            required
            value={address} {...checkoutA11y.fieldProps('address')}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="اسم الشارع، رقم المبنى، الشقة"
          />
          {checkoutA11y.errorEl('address')}
        </label>
      </div>
      <div className="safo-cod-total">
        <span>الإجمالي:</span>
        <span className="safo-cod-total-num">{formatPrice(total)}</span>
      </div>
      {error && <p className="safo-error">{error}</p>}
      <button
        type="submit"
        disabled={submitting || lines.length === 0 || !codTurnstileReady}
        className="safo-cta"
        style={{ backgroundColor: accent || EMERALD, color: onAccText }}
      >
        {submitting ? 'جاري إرسال الطلب...' : `${ctaLabel} — ${formatPrice(total)}`}
      </button>
      <p className="safo-trust">
        <span>✓ الدفع عند الاستلام</span>
        <span>✓ أصلية 100%</span>
        <span>✓ شحن 48 ساعة</span>
      </p>
    </form>
  );
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export const SafoCanvas: React.FC<SafoCanvasProps> = ({
  products,
  currency: _currency,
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
  const isMobile = layout === 'mobile';
  const minZoom = isMobile ? 0.75 : 0.65;
  const maxZoom = isMobile ? 1.45 : 1.75;
  const freeShipAt = freeShipThreshold ?? SAFO_CONFIG.freeShipThreshold;
  const { settings: merchantSettings } = useShippingSettings();
  const [codGovernorate, setCodGovernorate] = useState(GOVERNORATES[0]);
  const emerald = accent || EMERALD;
  const fmt = (n: number) => formatPrice(n);

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  // ---- world positions: spec nodes from config, pool top-ups derived ----
  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    SAFO_CONFIG.nodes.forEach((n) => map.set(n.productId, { x: n.x, y: n.y }));
    const pool = products.filter((p) => !map.has(p.id));
    pool.forEach((p, i) => {
      const c = SAFO_CONFIG.clusters[i % SAFO_CONFIG.clusters.length];
      const baseAngle = Math.floor(i / SAFO_CONFIG.clusters.length) * 2.1 + (i % 3) * 0.9;
      const baseRadius = 300 + (i % 2) * 70;
      let pos = { x: c.centerX, y: c.centerY };
      for (let attempt = 0; attempt < 14; attempt++) {
        const a = baseAngle + attempt * 0.7;
        const r = baseRadius + (attempt % 3) * 45;
        const cand = {
          x: clamp(c.centerX + Math.cos(a) * r, 95, WORLD_W - 95),
          y: clamp(c.centerY + Math.sin(a) * r * 0.72, 95, WORLD_H - 95),
        };
        const clear = [...map.values()].every(
          (q) => Math.hypot(q.x - cand.x, q.y - cand.y) >= 140,
        );
        pos = cand;
        if (clear) break;
      }
      map.set(p.id, pos);
    });
    return map;
  }, [products]);

  const posOf = useCallback(
    (id: string) => positions.get(id) ?? { x: WORLD_W / 2, y: WORLD_H / 2 },
    [positions],
  );

  // ---- spec products (routine bundle) ----
  const serum = products.find((p) => p.id === 'safo-1');
  const cream = products.find((p) => p.id === 'safo-2');
  const guaSha = products.find((p) => p.id === 'safo-3');
  const routineIds = ['safo-1', 'safo-2', 'safo-3'];
  const routineProducts = [serum, cream, guaSha].filter(
    (p): p is CustomProduct => Boolean(p),
  );
  const routineListTotal = routineProducts.reduce((s, p) => s + p.price, 0); // 1,290

  // ---- state ----
  const [activeId, setActiveId] = useState<string>(cream?.id ?? products[0]?.id ?? '');
  const active = products.find((p) => p.id === activeId) ?? products[0];
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>('detail');
  const [bundleChoice, setBundleChoice] = useState<BundleChoice>('single');
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [spotQuery, setSpotQuery] = useState('');
  const [listMode, setListMode] = useState(reducedMotion);
  const [listFilter, setListFilter] = useState('الكل');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [activeZone, setActiveZone] = useState<string>('01');
  const [lod, setLod] = useState<Lod>('overview');
  const [sheetDrag, setSheetDrag] = useState(0);

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const towelInCart = cart.some((c) => c.id === SAFO_CONFIG.towelUpsell.id);

  // ---- camera (refs only — zero React re-renders per frame) ----
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const minimapRectRef = useRef<HTMLDivElement>(null);
  const telemetryRef = useRef<HTMLSpanElement>(null);
  const zoomLabelRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const camRef = useRef({ x: 0, y: 0, zoom: 1 });
  const lodRef = useRef<Lod>('overview');
  const flyRaf = useRef<number | null>(null);
  const inertiaRaf = useRef<number | null>(null);
  const dragDistRef = useRef(0);

  const viewportSize = useCallback(() => {
    const el = viewportRef.current;
    return { w: el?.clientWidth ?? 1200, h: el?.clientHeight ?? 800 };
  }, []);

  const applyCam = useCallback(() => {
    const { x, y, zoom } = camRef.current;
    const world = worldRef.current;
    if (world) {
      world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${zoom})`;
    }
    const vp = viewportRef.current;
    if (vp) {
      vp.style.backgroundPosition = `${x}px ${y}px`;
      vp.style.backgroundSize = `${24 * zoom}px ${24 * zoom}px`;
    }
    // Minimap viewport rectangle (percent of the 2400×1500 map).
    const rect = minimapRectRef.current;
    if (rect) {
      const { w, h } = viewportSize();
      const visW = (w / zoom / WORLD_W) * 100;
      const visH = (h / zoom / WORLD_H) * 100;
      rect.style.left = `${(-x / zoom / WORLD_W) * 100}%`;
      rect.style.top = `${(-y / zoom / WORLD_H) * 100}%`;
      rect.style.width = `${visW}%`;
      rect.style.height = `${visH}%`;
    }
    if (telemetryRef.current) {
      telemetryRef.current.textContent = `خريطة المعرض • X:${Math.round(x)} Y:${Math.round(y)}`;
    }
    const pct = `${Math.round(zoom * 100)}%`;
    zoomLabelRefs.current.forEach((el) => {
      if (el) el.textContent = pct;
    });
    const nextLod = lodFor(zoom);
    if (nextLod !== lodRef.current) {
      lodRef.current = nextLod;
      setLod(nextLod);
    }
  }, [viewportSize]);

  const clampCam = useCallback(
    (x: number, y: number, zoom: number) => {
      const { w, h } = viewportSize();
      const m = 120; // elastic overscroll margin
      const minX = w - WORLD_W * zoom - m;
      const maxX = m;
      const minY = h - WORLD_H * zoom - m;
      const maxY = m;
      return {
        x: minX > maxX ? (w - WORLD_W * zoom) / 2 : clamp(x, minX, maxX),
        y: minY > maxY ? (h - WORLD_H * zoom) / 2 : clamp(y, minY, maxY),
      };
    },
    [viewportSize],
  );

  const cancelFly = useCallback(() => {
    if (flyRaf.current !== null) {
      cancelAnimationFrame(flyRaf.current);
      flyRaf.current = null;
    }
  }, []);
  const cancelInertia = useCallback(() => {
    if (inertiaRaf.current !== null) {
      cancelAnimationFrame(inertiaRaf.current);
      inertiaRaf.current = null;
    }
  }, []);

  const settleCam = useCallback(() => {
    const c = clampCam(camRef.current.x, camRef.current.y, camRef.current.zoom);
    camRef.current = { ...camRef.current, x: c.x, y: c.y };
    applyCam();
  }, [applyCam, clampCam]);

  const flyTo = useCallback(
    (tx: number, ty: number, tz: number, dur = 540) => {
      cancelFly();
      cancelInertia();
      const clamped = clampCam(tx, ty, tz);
      const target = { x: clamped.x, y: clamped.y, zoom: tz };
      if (reducedMotion || dur <= 0) {
        camRef.current = target;
        applyCam();
        return;
      }
      const from = { ...camRef.current };
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / dur);
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        camRef.current = {
          x: from.x + (target.x - from.x) * e,
          y: from.y + (target.y - from.y) * e,
          zoom: from.zoom + (target.zoom - from.zoom) * e,
        };
        applyCam();
        if (t < 1) flyRaf.current = requestAnimationFrame(step);
        else flyRaf.current = null;
      };
      flyRaf.current = requestAnimationFrame(step);
    },
    [applyCam, cancelFly, cancelInertia, clampCam, reducedMotion],
  );

  /** World point -> screen anchor zoom, keeping the point under the cursor still. */
  const zoomAt = useCallback(
    (cx: number, cy: number, factor: number) => {
      cancelFly();
      cancelInertia();
      const cur = camRef.current;
      const nz = clamp(cur.zoom * factor, minZoom, maxZoom);
      const wx = (cx - cur.x) / cur.zoom;
      const wy = (cy - cur.y) / cur.zoom;
      const nx = cx - wx * nz;
      const ny = cy - wy * nz;
      const c = clampCam(nx, ny, nz);
      camRef.current = { x: c.x, y: c.y, zoom: nz };
      applyCam();
    },
    [applyCam, cancelFly, cancelInertia, clampCam, maxZoom, minZoom],
  );

  const drawerWidth = useCallback(() => {
    const { w } = viewportSize();
    return clamp(w * 0.4, 420, 560);
  }, [viewportSize]);

  /** Visible-centre X: accounts for the drawer occupying the left 42% (RTL). */
  const visibleCenterX = useCallback(() => {
    const { w } = viewportSize();
    if (!isMobile && panelOpen) {
      const dw = drawerWidth();
      return dw + (w - dw) / 2;
    }
    return w / 2;
  }, [drawerWidth, isMobile, panelOpen, viewportSize]);

  const flyToWorldPoint = useCallback(
    (wx: number, wy: number, zoom: number, dur = 540) => {
      const { h } = viewportSize();
      flyTo(visibleCenterX() - wx * zoom, h / 2 - wy * zoom, zoom, dur);
    },
    [flyTo, viewportSize, visibleCenterX],
  );

  const goOverview = useCallback(() => {
    if (isMobile) {
      const c = SAFO_CONFIG.clusters[0];
      const { w, h } = viewportSize();
      flyTo(w / 2 - c.centerX * 0.9, h / 2 - c.centerY * 0.9, 0.9, 480);
    } else {
      flyTo(0, 0, 1, 480);
    }
  }, [flyTo, isMobile, viewportSize]);

  const teleportToZone = useCallback(
    (zoneId: string) => {
      const c = SAFO_CONFIG.clusters.find((cl) => cl.id === zoneId);
      if (!c) return;
      setActiveZone(zoneId);
      flyToWorldPoint(c.centerX, c.centerY, isMobile ? 1.0 : 1.15, 540);
    },
    [flyToWorldPoint, isMobile],
  );

  const focusProduct = useCallback(
    (p: CustomProduct, openPanel = true) => {
      const pos = posOf(p.id);
      if (openPanel) {
        setActiveId(p.id);
        setPanelTab('detail');
        setBundleChoice('single');
        setCheckoutOpen(false);
        setPanelOpen(true);
      }
      if (isMobile) {
        const { w, h } = viewportSize();
        flyTo(w / 2 - pos.x * 1.15, h * 0.14 - pos.y * 1.15, 1.15, 540);
      } else {
        // Drawer occupies the left ~42%: centre on the visible remainder.
        const { h } = viewportSize();
        const dw = openPanel ? drawerWidth() : 0;
        const { w } = viewportSize();
        const vcX = openPanel ? dw + (w - dw) / 2 : w / 2;
        flyTo(vcX - pos.x * 1.25, h / 2 - pos.y * 1.25, 1.25, 540);
      }
    },
    [drawerWidth, flyTo, isMobile, posOf, viewportSize],
  );

  const closePanel = useCallback(() => {
    setPanelOpen(false);
    setCheckoutOpen(false);
    setSheetDrag(0);
    // Glide back to zoom 1.0 centred on the active cluster.
    const p = products.find((x) => x.id === activeId) ?? active;
    if (p) {
      const c = clusterOf(p, posOf(p.id));
      setActiveZone(c.id);
      if (isMobile) {
        const { w, h } = viewportSize();
        flyTo(w / 2 - c.centerX * 0.9, h / 2 - c.centerY * 0.9, 0.9, 480);
      } else {
        flyToWorldPoint(c.centerX, c.centerY, 1.0, 480);
      }
    } else {
      goOverview();
    }
  }, [active, activeId, flyTo, flyToWorldPoint, goOverview, isMobile, posOf, products, viewportSize]);

  const openCart = useCallback(() => {
    setPanelTab('cart');
    setCheckoutOpen(false);
    setPanelOpen(true);
  }, []);

  // ---- initial camera ----
  useEffect(() => {
    if (isMobile) {
      const c = SAFO_CONFIG.clusters[0];
      const { w, h } = viewportSize();
      camRef.current = { x: w / 2 - c.centerX * 0.9, y: h / 2 - c.centerY * 0.9, zoom: 0.9 };
    } else {
      camRef.current = { x: 0, y: 0, zoom: 1 };
    }
    applyCam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  useEffect(() => () => {
    cancelFly();
    cancelInertia();
  }, [cancelFly, cancelInertia]);

  // ---- wheel zoom (native listener: React wheel is passive, we need preventDefault) ----
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0018));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (spotlightOpen) {
        if (e.key === 'Escape') setSpotlightOpen(false);
        return;
      }
      const step = 140 / camRef.current.zoom;
      if (e.key === 'Escape') {
        if (panelOpen) closePanel();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        cancelFly();
        cancelInertia();
        const c = { ...camRef.current };
        if (e.key === 'ArrowLeft') c.x += step;
        if (e.key === 'ArrowRight') c.x -= step;
        if (e.key === 'ArrowUp') c.y += step;
        if (e.key === 'ArrowDown') c.y -= step;
        const cl = clampCam(c.x, c.y, c.zoom);
        camRef.current = { ...c, x: cl.x, y: cl.y };
        applyCam();
        return;
      }
      if (e.key === '+' || e.key === '=') {
        const { w, h } = viewportSize();
        zoomAt(visibleCenterX(), h / 2, 1.18);
        void w;
        return;
      }
      if (e.key === '-') {
        const { h } = viewportSize();
        zoomAt(visibleCenterX(), h / 2, 1 / 1.18);
        return;
      }
      if (e.key === '0') goOverview();
      if (e.key === '1') teleportToZone('01');
      if (e.key === '2') teleportToZone('02');
      if (e.key === '3') teleportToZone('03');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [applyCam, cancelFly, cancelInertia, clampCam, closePanel, goOverview, panelOpen, spotlightOpen, teleportToZone, viewportSize, visibleCenterX, zoomAt]);

  // ---- ⌘K shortcut ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSpotlightOpen((v) => !v);
        setSpotQuery('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- pan / pinch (pointer events, multi-touch tracked by pointerId) ----
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const panRef = useRef<{
    startX: number;
    startY: number;
    camX: number;
    camY: number;
    samples: { t: number; x: number; y: number }[];
    pinchDist: number;
    pinchMid: { x: number; y: number };
    pinchZoom: number;
    pinchCam: { x: number; y: number };
  } | null>(null);

  const startInertia = useCallback(
    (vx: number, vy: number) => {
      cancelInertia();
      if (reducedMotion) {
        settleCam();
        return;
      }
      let v = { x: vx, y: vy };
      const step = () => {
        v.x *= 0.92;
        v.y *= 0.92;
        if (Math.abs(v.x) < 0.15 && Math.abs(v.y) < 0.15) {
          inertiaRaf.current = null;
          settleCam();
          return;
        }
        const c = clampCam(camRef.current.x + v.x, camRef.current.y + v.y, camRef.current.zoom);
        camRef.current = { ...camRef.current, x: c.x, y: c.y };
        applyCam();
        inertiaRaf.current = requestAnimationFrame(step);
      };
      inertiaRaf.current = requestAnimationFrame(step);
    },
    [applyCam, cancelInertia, clampCam, reducedMotion, settleCam],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelFly();
    cancelInertia();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragDistRef.current = 0;
    if (pointersRef.current.size === 1) {
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        camX: camRef.current.x,
        camY: camRef.current.y,
        samples: [{ t: performance.now(), x: e.clientX, y: e.clientY }],
        pinchDist: 0,
        pinchMid: { x: e.clientX, y: e.clientY },
        pinchZoom: camRef.current.zoom,
        pinchCam: { x: camRef.current.x, y: camRef.current.y },
      };
    } else if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        camX: camRef.current.x,
        camY: camRef.current.y,
        samples: [],
        pinchDist: dist,
        pinchMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
        pinchZoom: camRef.current.zoom,
        pinchCam: { x: camRef.current.x, y: camRef.current.y },
      };
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId) || !panRef.current) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pan = panRef.current;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (pan.pinchDist > 0 && dist > 0) {
        const nz = clamp(pan.pinchZoom * (dist / pan.pinchDist), minZoom, maxZoom);
        // Keep the world point under the pinch midpoint stationary, then
        // apply the midpoint travel as a pan.
        const mx = mid.x - rect.left;
        const my = mid.y - rect.top;
        const wx = (mx - pan.pinchCam.x) / pan.pinchZoom;
        const wy = (my - pan.pinchCam.y) / pan.pinchZoom;
        let nx = mx - wx * nz + (mid.x - pan.pinchMid.x);
        let ny = my - wy * nz + (mid.y - pan.pinchMid.y);
        const c = clampCam(nx, ny, nz);
        nx = c.x;
        ny = c.y;
        camRef.current = { x: nx, y: ny, zoom: nz };
        dragDistRef.current = Math.max(dragDistRef.current, Math.abs(mid.x - pan.pinchMid.x));
        applyCam();
      }
      return;
    }
    const dx = e.clientX - pan.startX;
    const dy = e.clientY - pan.startY;
    dragDistRef.current = Math.max(dragDistRef.current, Math.hypot(dx, dy));
    const now = performance.now();
    pan.samples.push({ t: now, x: e.clientX, y: e.clientY });
    while (pan.samples.length > 2 && now - pan.samples[0].t > 40) pan.samples.shift();
    const c = clampCam(pan.camX + dx, pan.camY + dy, camRef.current.zoom);
    camRef.current = { x: c.x, y: c.y, zoom: camRef.current.zoom };
    applyCam();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasPinch = pointersRef.current.size >= 2;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      const pan = panRef.current;
      panRef.current = null;
      if (pan && !wasPinch && dragDistRef.current > 6 && pan.samples.length >= 2) {
        const first = pan.samples[0];
        const last = pan.samples[pan.samples.length - 1];
        const dt = Math.max(1, last.t - first.t);
        const vx = ((last.x - first.x) / dt) * 16;
        const vy = ((last.y - first.y) / dt) * 16;
        if (Math.hypot(vx, vy) > 0.15) startInertia(vx, vy);
        else settleCam();
      } else if (!wasPinch) {
        settleCam();
      }
    } else if (pointersRef.current.size === 1) {
      // Pinch ended with one finger left: restart a single-finger pan.
      const remaining = [...pointersRef.current.values()][0];
      panRef.current = {
        startX: remaining.x,
        startY: remaining.y,
        camX: camRef.current.x,
        camY: camRef.current.y,
        samples: [{ t: performance.now(), x: remaining.x, y: remaining.y }],
        pinchDist: 0,
        pinchMid: { x: remaining.x, y: remaining.y },
        pinchZoom: camRef.current.zoom,
        pinchCam: { x: camRef.current.x, y: camRef.current.y },
      };
    }
  };

  const handleNodeClick = (p: CustomProduct) => {
    if (dragDistRef.current > 6) return; // it was a pan, not a tap
    focusProduct(p, true);
  };

  // ---- minimap interactions ----
  const minimapMapRef = useRef<HTMLDivElement>(null);
  const minimapDragRef = useRef<{ startX: number; startY: number; camX: number; camY: number } | null>(null);

  const minimapFlyTo = (clientX: number, clientY: number) => {
    const map = minimapMapRef.current;
    if (!map) return;
    const r = map.getBoundingClientRect();
    const wx = ((clientX - r.left) / r.width) * WORLD_W;
    const wy = ((clientY - r.top) / r.height) * WORLD_H;
    flyToWorldPoint(clamp(wx, 0, WORLD_W), clamp(wy, 0, WORLD_H), camRef.current.zoom, 480);
  };

  const onMinimapRectDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    minimapDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      camX: camRef.current.x,
      camY: camRef.current.y,
    };
  };
  const onMinimapRectMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = minimapDragRef.current;
    const map = minimapMapRef.current;
    if (!drag || !map) return;
    const r = map.getBoundingClientRect();
    const scale = r.width / WORLD_W; // map px per world px
    const dwx = (e.clientX - drag.startX) / scale;
    const dwy = (e.clientY - drag.startY) / scale;
    const c = clampCam(
      drag.camX - dwx * camRef.current.zoom,
      drag.camY - dwy * camRef.current.zoom,
      camRef.current.zoom,
    );
    camRef.current = { ...camRef.current, x: c.x, y: c.y };
    applyCam();
  };
  const onMinimapRectUp = () => {
    minimapDragRef.current = null;
    settleCam();
  };

  // ---- spotlight search ----
  const spotResults = useMemo(() => {
    const q = spotQuery.trim();
    if (!q) return { products: products.slice(0, 6), zones: SAFO_CONFIG.clusters };
    const hits = products.filter((p) => p.name.includes(q) || p.category.includes(q));
    const zones = SAFO_CONFIG.clusters.filter(
      (c) => c.nameAr.includes(q) || c.nameEn.toLowerCase().includes(q.toLowerCase()),
    );
    return { products: hits.slice(0, 6), zones };
  }, [spotQuery, products]);

  const runSpotProduct = (p: CustomProduct) => {
    setSpotlightOpen(false);
    focusProduct(p, true);
  };
  const runSpotZone = (zoneId: string) => {
    setSpotlightOpen(false);
    teleportToZone(zoneId);
  };

  // ---- COD orders ----
  const singleLines: CodLineInput[] = active
    ? [{ product: active, size: '', color: '', qty: 1, unitPrice: active.price }]
    : [];
  const singleTotal = active ? active.price + codShipping(active.price, freeShipAt, false, { governorate: codGovernorate, settings: merchantSettings }) : 0;
  const routineLines: CodLineInput[] = routineProducts.map((p) => ({
    product: p,
    size: '',
    color: '',
    qty: 1,
    unitPrice: p.price,
  }));
  const isRoutineProduct = active ? routineIds.includes(active.id) : false;
  const codLines = bundleChoice === 'routine' && isRoutineProduct ? routineLines : singleLines;
  const codTotal =
    bundleChoice === 'routine' && isRoutineProduct
      ? SAFO_CONFIG.bundlePrice // 1,080 — free shipping included
      : singleTotal;
  const codNote =
    bundleChoice === 'routine' && isRoutineProduct
      ? `روتين النضارة الكامل — وفر ${SAFO_CONFIG.bundleSave} ج.م + شحن مجاني`
      : undefined;

  const addRoutineToCart = () => {
    routineProducts.forEach((p) => onAddToCart(p));
  };
  const addSingleToCart = () => {
    if (active) onAddToCart(active);
  };

  const cartLines: CodLineInput[] = cart.map((c) => ({
    product: c,
    size: c.selectedSize ?? '',
    color: c.selectedColor ?? '',
    qty: c.quantity,
    unitPrice: c.price,
  }));

  const freeShipProgress = freeShipAt > 0 ? Math.min(1, cartSubtotal / freeShipAt) : 1;
  const freeShipRemaining = Math.max(0, freeShipAt - cartSubtotal);

  const listProducts = useMemo(() => {
    if (listFilter === 'الكل') return products;
    return products.filter((p) => {
      const c = clusterOf(p, posOf(p.id));
      return c.nameAr === listFilter;
    });
  }, [listFilter, posOf, products]);

  const bundleLit = bundleChoice === 'routine' && panelOpen && panelTab === 'detail' && isRoutineProduct;

  // ---- cluster SVG geometry ----
  const clusterPath = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2 - 70;
    return `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
  };

  // ---- shared panel body (desktop drawer + mobile bottom sheet) ----
  const renderPanelBody = () => {
    if (panelTab === 'cart') {
      return (
        <div className="safo-panel-scroll">
          <div className="safo-shipbar">
            <div className="safo-shipbar-label">
              {freeShipRemaining > 0 ? (
                <span>
                  أضف <b>{fmt(freeShipRemaining)}</b> واحصل على شحن مجاني
                </span>
              ) : (
                <span>مبروك — شحنك مجاني</span>
              )}
              <span>{Math.round(freeShipProgress * 100)}%</span>
            </div>
            <div className="safo-shipbar-track">
              <div
                className="safo-shipbar-fill"
                style={{ transform: `scaleX(${freeShipProgress})`, backgroundColor: emerald }}
              />
            </div>
          </div>

          {cart.length === 0 ? (
            <p className="safo-empty">حقيبتك فارغة — اسحب في اللوحة واختار منتج يعجبك.</p>
          ) : (
            <div className="safo-cart-list">
              {cart.map((item, i) => (
                <div key={`${item.id}-${i}`} className="safo-cart-row">
                  <SmartStoreImage src={item.imageUrl} alt={item.name} className="safo-cart-thumb" />
                  <div className="safo-cart-info">
                    <p className="safo-cart-name">{item.name}</p>
                    <p className="safo-cart-price">{fmt(item.price * item.quantity)}</p>
                  </div>
                  <div className="safo-stepper">
                    <button type="button" aria-label="تقليل الكمية" onClick={() => onUpdateQty(i, -1)}>
                      <Minus className="safo-ic-sm" />
                    </button>
                    <span>{item.quantity}</span>
                    <button type="button" aria-label="زيادة الكمية" onClick={() => onUpdateQty(i, 1)}>
                      <Plus className="safo-ic-sm" />
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="حذف من الحقيبة"
                    className="safo-icon-btn"
                    onClick={() => onRemoveFromCart(i)}
                  >
                    <Trash2 className="safo-ic-sm" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {bundleResult.applied && bundleResult.discount > 0 && (
            <div className="safo-discount-row">
              <span>{bundleResult.label ?? 'خصم الباقة'}</span>
              <span>− {fmt(bundleResult.discount)}</span>
            </div>
          )}

          {!towelInCart && (
            <button type="button" className="safo-upsell" onClick={() => onAddToCart(SAFO_CONFIG.towelUpsell)}>
              <SmartStoreImage src={SAFO_CONFIG.towelUpsell.imageUrl} alt={SAFO_CONFIG.towelUpsell.name} />
              <span className="safo-upsell-text">
                <b>أضف بضغطة واحدة: {SAFO_CONFIG.towelUpsell.name}</b>
                <span>{fmt(SAFO_CONFIG.towelUpsell.price)} — رفيق روتينك اليومي</span>
              </span>
              <span className="safo-upsell-add" style={{ backgroundColor: emerald, color: onAccText }}>
                <Plus className="safo-ic-sm" />
              </span>
            </button>
          )}

          {cart.length > 0 && (
            <div className="safo-totals">
              <div className="safo-total-row">
                <span>المجموع الفرعي</span>
                <span>{fmt(cartSubtotal)}</span>
              </div>
              <div className="safo-total-row">
                <span>الشحن</span>
                <span>{shippingFee === 0 ? 'مجاني' : fmt(shippingFee)}</span>
              </div>
              <div className="safo-total-row safo-total-row-grand">
                <span>الإجمالي</span>
                <span>{fmt(grandTotal)}</span>
              </div>
              {!checkoutOpen ? (
                <button
                  type="button"
                  className="safo-cta"
                  style={{ backgroundColor: emerald, color: onAccText }}
                  onClick={() => setCheckoutOpen(true)}
                >
                  إتمام الطلب — الدفع عند الاستلام ←
                </button>
              ) : (
                <SafoCodForm
                  governorate={codGovernorate}
                  onGovernorateChange={setCodGovernorate}
                  lines={cartLines}
                  total={grandTotal}
                  discountNote={bundleResult.label}
                  ctaLabel="تأكيد طلب الحقيبة"
                  accent={emerald}
                  onAccText={onAccText}
                  formatPrice={fmt}
                  onCodSubmit={onCodSubmit}
                  storeName={storeName}
                  onDone={() => {
                    setCheckoutOpen(false);
                    closePanel();
                  }}
                />
              )}
            </div>
          )}
        </div>
      );
    }

    if (!active) return <p className="safo-empty">لا توجد منتجات بعد.</p>;
    const cluster = clusterOf(active, posOf(active.id));
    return (
      <div className="safo-panel-scroll">
        <div className="safo-detail-head">
          <SmartStoreImage src={active.imageUrl} alt={active.name} className="safo-detail-thumb" />
          <div>
            <h3 className="safo-detail-title">{active.name}</h3>
            <p className="safo-detail-rating">
              <Star className="safo-ic-sm safo-star" /> {active.rating ?? 4.8} ({active.reviewsCount ?? 0} تقييم)
            </p>
            <p className="safo-detail-price">
              <CountUp value={bundleChoice === 'routine' && isRoutineProduct ? SAFO_CONFIG.bundlePrice : active.price} format={fmt} />
            </p>
          </div>
        </div>

        <div className="safo-pills">
          {(active.features ?? [active.category]).slice(0, 3).map((f) => (
            <span key={f} className="safo-micro-pill">
              {f}
            </span>
          ))}
        </div>

        {isRoutineProduct && routineProducts.length === 3 && (
          <div className="safo-bundle-picker">
            <button
              type="button"
              className={`safo-bundle-opt ${bundleChoice === 'single' ? 'safo-bundle-opt-active' : ''}`}
              onClick={() => setBundleChoice('single')}
            >
              <span>{active.name} فقط</span>
              <b>{fmt(active.price)}</b>
            </button>
            <button
              type="button"
              className={`safo-bundle-opt ${bundleChoice === 'routine' ? 'safo-bundle-opt-active' : ''}`}
              onClick={() => setBundleChoice('routine')}
            >
              <span>
                روتين النضارة الكامل (سيروم C + كريم + غوا شا)
                <span className="safo-save-pill">الأكثر توفيراً • وفر {SAFO_CONFIG.bundleSave} ج.م</span>
              </span>
              <b>
                {fmt(SAFO_CONFIG.bundlePrice)}
                <span className="safo-was">{fmt(routineListTotal)}</span> • شحن مجاني
              </b>
            </button>
          </div>
        )}

        <SafoCodForm
                  governorate={codGovernorate}
                  onGovernorateChange={setCodGovernorate}
          lines={codLines}
          total={codTotal}
          discountNote={codNote}
          ctaLabel={bundleChoice === 'routine' && isRoutineProduct ? 'تأكيد الطلب السريع' : 'تأكيد الطلب السريع'}
          accent={emerald}
          onAccText={onAccText}
          formatPrice={fmt}
          onCodSubmit={onCodSubmit}
          storeName={storeName}
          onDone={closePanel}
        />
        <button
          type="button"
          className="safo-btn-outline"
          onClick={() => {
            if (bundleChoice === 'routine' && isRoutineProduct) addRoutineToCart();
            else addSingleToCart();
            setPanelTab('cart');
          }}
        >
          + للحقيبة
        </button>
        <p className="safo-cluster-note">
          من روتين {cluster.id} // {cluster.nameAr} — اسحب في اللوحة لاستكشاف باقي الروتين.
        </p>
      </div>
    );
  };

  const zonePills = (
    <>
      {SAFO_CONFIG.clusters.map((c) => (
        <button
          key={c.id}
          type="button"
          className={`safo-zone-pill ${activeZone === c.id ? 'safo-zone-pill-active' : ''}`}
          style={activeZone === c.id ? { backgroundColor: emerald, color: onAccText } : undefined}
          onClick={() => teleportToZone(c.id)}
        >
          {c.id} {c.id === '03' ? 'ليلي' : c.nameAr}
        </button>
      ))}
    </>
  );

  const zoomControls = (
    <div className="safo-zoom-pill">
      <button
        type="button"
        aria-label="تصغير"
        onClick={() => {
          const { h } = viewportSize();
          zoomAt(visibleCenterX(), h / 2, 1 / 1.18);
        }}
      >
        <ZoomOut className="safo-ic" />
      </button>
      <span className="safo-zoom-readout">
        <span
          ref={(el) => {
            zoomLabelRefs.current[isMobile ? 1 : 0] = el;
          }}
        >
          100%
        </span>
      </span>
      <button
        type="button"
        aria-label="تكبير"
        onClick={() => {
          const { h } = viewportSize();
          zoomAt(visibleCenterX(), h / 2, 1.18);
        }}
      >
        <ZoomIn className="safo-ic" />
      </button>
      <button type="button" aria-label="العودة للعرض العام" onClick={goOverview}>
        <Crosshair className="safo-ic" />
      </button>
    </div>
  );

  return (
    <div
      className="@container safo-root"
      dir="rtl"
      data-lod={lod}
      style={{ backgroundColor: PAPER, color: INK }}
    >
      <style>{`
        .safo-root{position:relative;width:100%;height:100dvh;overflow:hidden;font-family:inherit}
        .safo-viewport{position:absolute;inset:0;overflow:hidden;touch-action:none;cursor:grab;background-image:radial-gradient(circle, rgba(20,25,22,0.14) 1.25px, transparent 1.26px);background-size:24px 24px}
        .safo-viewport:active{cursor:grabbing}
        .safo-world{position:absolute;top:0;left:0;width:2400px;height:1500px;transform-origin:0 0;will-change:transform}
        .safo-cluster-svg{position:absolute;inset:0;pointer-events:none}
        .safo-cluster-svg ellipse{fill:none;stroke:#BDBBB0;stroke-width:1.5;stroke-dasharray:5 5}
        .safo-cluster-svg path{fill:none;stroke:#BDBBB0;stroke-width:1.25;stroke-dasharray:5 5}
        .safo-cluster-svg.safo-lit ellipse,.safo-cluster-svg.safo-lit path{stroke:${EMERALD};stroke-width:2}
        .safo-cluster-label{position:absolute;transform:translate(-50%,-50%);text-align:center;pointer-events:none}
        .safo-cluster-label b{display:block;font-size:15px;font-weight:900;letter-spacing:.02em}
        .safo-cluster-label span{font-size:11px;font-weight:700;color:${SECONDARY}}
        .safo-root[data-lod="macro"] .safo-cluster-label b{font-size:22px}
        .safo-node{position:absolute;transform:translate(-50%,-50%);width:150px;background:transparent;border:0;padding:0;cursor:pointer;text-align:center}
        .safo-node-img{width:150px;height:150px;object-fit:cover;border-radius:18px;display:block;box-shadow:0 14px 30px rgba(20,25,22,.22);background:${CHALK};transition:transform .25s ease, box-shadow .25s ease}
        .safo-node-tag{margin-top:8px;display:inline-block;background:${CHALK};border:1px solid ${STONE};border-radius:999px;padding:4px 10px;font-size:11px;font-weight:800;color:${INK};box-shadow:0 4px 12px rgba(20,25,22,.10);white-space:nowrap}
        .safo-node-cta{display:none;margin-top:6px;font-size:11px;font-weight:900;color:${EMERALD}}
        .safo-node.safo-active .safo-node-img{transform:scale(1.05);box-shadow:0 22px 44px rgba(20,25,22,.30)}
        .safo-node.safo-active .safo-node-cta{display:block}
        .safo-node-ring{position:absolute;inset:-10px;border:1.5px dashed ${EMERALD};border-radius:26px;opacity:0;pointer-events:none}
        .safo-node.safo-active .safo-node-ring{opacity:1;background:rgba(28,107,76,.08)}
        .safo-root[data-lod="focus"] .safo-node.safo-active .safo-node-ring{animation:safo-spin-ring 28s linear infinite}
        @keyframes safo-spin-ring{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        .safo-root[data-lod="macro"] .safo-node-tag,.safo-root[data-lod="macro"] .safo-node-cta{display:none}
        .safo-root[data-lod="macro"] .safo-node-img{width:132px;height:132px}
        .safo-root[data-lod="focus"] .safo-cluster-connector{opacity:1}
        .safo-cluster-connector{opacity:0;transition:opacity .4s ease}
        .safo-cluster-connector.safo-lit{opacity:1}
        .safo-deal-badge{position:absolute;transform:translate(-50%,-50%);background:${CITRUS};color:${INK};border-radius:999px;padding:5px 12px;font-size:11px;font-weight:900;white-space:nowrap;box-shadow:0 6px 16px rgba(20,25,22,.14);pointer-events:none}
        .safo-hud{position:absolute;top:0;inset-inline:0;z-index:30;display:flex;align-items:flex-start;justify-content:space-between;gap:8px;padding:12px;pointer-events:none}
        .safo-hud>*{pointer-events:auto}
        .safo-pill{background:rgba(250,249,245,.88);backdrop-filter:blur(10px);border:1px solid ${SUBTLE};border-radius:999px;box-shadow:0 8px 24px rgba(20,25,22,.10);display:flex;align-items:center;gap:8px;padding:8px 14px;font-weight:900;font-size:13px;color:${INK}}
        .safo-pill button{background:none;border:0;cursor:pointer;font:inherit;color:inherit;display:flex;align-items:center;gap:6px;padding:0}
        .safo-live-dot{width:8px;height:8px;border-radius:50%;background:${EMERALD};box-shadow:0 0 0 0 rgba(28,107,76,.5);animation:safo-pulse 2s infinite}
        @keyframes safo-pulse{0%{box-shadow:0 0 0 0 rgba(28,107,76,.45)}70%{box-shadow:0 0 0 8px rgba(28,107,76,0)}100%{box-shadow:0 0 0 0 rgba(28,107,76,0)}}
        .safo-spot-pill{width:320px;justify-content:center;color:${SECONDARY};font-size:12px;cursor:pointer}
        .safo-cart-pill{background:${EMERALD};color:#fff;border-color:transparent}
        .safo-cart-count{background:rgba(255,255,255,.25);border-radius:999px;padding:1px 8px;font-size:12px}
        .safo-bottom{position:absolute;bottom:16px;inset-inline:0;z-index:30;display:flex;justify-content:center;pointer-events:none}
        .safo-bottom>*{pointer-events:auto}
        .safo-controls{display:flex;flex-direction:column;align-items:center;gap:8px}
        .safo-zoom-pill{display:flex;align-items:center;gap:4px;background:rgba(250,249,245,.92);backdrop-filter:blur(10px);border:1px solid ${SUBTLE};border-radius:999px;padding:4px 8px;box-shadow:0 8px 24px rgba(20,25,22,.12)}
        .safo-zoom-pill button{width:32px;height:32px;border-radius:50%;border:0;background:transparent;cursor:pointer;display:flex;align-items:center;justify-content:center;color:${INK}}
        .safo-zoom-readout{min-width:52px;text-align:center;font-weight:900;font-size:13px}
        .safo-zones{display:flex;gap:6px;background:rgba(250,249,245,.88);backdrop-filter:blur(10px);border:1px solid ${SUBTLE};border-radius:999px;padding:4px;box-shadow:0 8px 24px rgba(20,25,22,.10)}
        .safo-zone-pill{border:0;background:transparent;border-radius:999px;padding:7px 14px;font-weight:900;font-size:12px;cursor:pointer;color:${INK};white-space:nowrap}
        .safo-zone-pill-active{color:#fff}
        .safo-hint{font-size:11px;font-weight:700;color:${SECONDARY};text-shadow:0 1px 0 ${CHALK}}
        .safo-minimap{position:absolute;bottom:16px;right:16px;z-index:30;width:156px;background:rgba(250,249,245,.92);backdrop-filter:blur(10px);border:1px solid ${SUBTLE};border-radius:14px;box-shadow:0 10px 28px rgba(20,25,22,.16);padding:8px}
        .safo-minimap-head{font-size:10px;font-weight:900;color:${SECONDARY};margin-bottom:6px;white-space:nowrap}
        .safo-minimap-map{position:relative;width:100%;aspect-ratio:2400/1500;border-radius:8px;background:${PAPER};overflow:hidden;cursor:pointer}
        .safo-minimap-cluster{position:absolute;border:1px dashed #BDBBB0;border-radius:50%}
        .safo-minimap-dot{position:absolute;width:6px;height:6px;border-radius:50%;background:${EMERALD};transform:translate(-50%,-50%)}
        .safo-minimap-dot.safo-active{animation:safo-pulse 1.6s infinite}
        .safo-minimap-rect{position:absolute;border:2px solid ${EMERALD};background:rgba(28,107,76,.10);border-radius:4px;cursor:grab;touch-action:none}
        .safo-minimap-rect:active{cursor:grabbing}
        .safo-panel{position:absolute;top:0;bottom:0;inset-inline-end:0;width:clamp(420px,40cqw,560px);z-index:40;background:${CHALK};border-inline-start:1px solid ${STONE};box-shadow:-18px 0 44px rgba(20,25,22,.18);display:flex;flex-direction:column;transition:transform .38s cubic-bezier(.32,.72,.24,1)}
        .safo-panel-head{padding:14px 16px 10px;border-bottom:1px solid ${SUBTLE};display:flex;align-items:center;justify-content:space-between;gap:8px}
        .safo-panel-path{font-size:12px;font-weight:900;color:${SECONDARY}}
        .safo-tabs{display:flex;background:${SUBTLE};border-radius:999px;padding:3px;margin:0 16px 12px}
        .safo-tab{flex:1;border:0;background:transparent;border-radius:999px;padding:9px 6px;font-weight:900;font-size:12px;cursor:pointer;color:${SECONDARY}}
        .safo-tab-active{background:${INK};color:${CHALK}}
        .safo-panel-scroll{flex:1;overflow-y:auto;padding:0 16px 20px}
        .safo-detail-head{display:flex;gap:12px;align-items:flex-start;margin-bottom:10px}
        .safo-detail-thumb{width:92px;height:92px;object-fit:cover;border-radius:14px;box-shadow:0 8px 20px rgba(20,25,22,.16)}
        .safo-detail-title{font-size:16px;font-weight:900;line-height:1.4;margin:0}
        .safo-detail-rating{font-size:12px;font-weight:700;color:${SECONDARY};margin:4px 0;display:flex;align-items:center;gap:4px}
        .safo-detail-price{font-size:20px;font-weight:900;margin:0}
        .safo-star{color:#D9A441;fill:#D9A441}
        .safo-pills{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
        .safo-micro-pill{background:rgba(28,107,76,.12);color:${EMERALD};border-radius:999px;padding:5px 10px;font-size:11px;font-weight:900}
        .safo-bundle-picker{display:grid;gap:8px;margin-bottom:12px}
        .safo-bundle-opt{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:start;border:1.5px solid ${STONE};border-radius:14px;background:#fff;padding:12px;cursor:pointer;font-size:13px;font-weight:800;color:${INK}}
        .safo-bundle-opt-active{border-color:${EMERALD};background:rgba(28,107,76,.05)}
        .safo-save-pill{display:block;margin-top:4px;background:${CITRUS};border-radius:999px;padding:3px 8px;font-size:11px;font-weight:900;width:fit-content}
        .safo-was{text-decoration:line-through;opacity:.55;font-weight:700;margin-inline-start:4px}
        .safo-cod{background:#fff;border:1px solid ${SUBTLE};border-radius:16px;padding:12px;display:grid;gap:10px}
        .safo-cod-title{font-weight:900;font-size:14px;margin:0}
        .safo-cod-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
        .safo-field{display:block;font-size:11px;font-weight:800;color:${SECONDARY}}
        .safo-field input,.safo-field select,.safo-field .sketch-select-trigger{margin-top:4px;width:100%;padding:10px;border-radius:10px;border:1px solid ${STONE};background:${CHALK};font:inherit;font-weight:800;color:${INK};box-sizing:border-box}
        .safo-cod-total{display:flex;justify-content:space-between;font-size:13px;font-weight:800}
        .safo-cod-total-num{font-size:16px;font-weight:900}
        .safo-cta{width:100%;padding:13px;border:0;border-radius:999px;font-weight:900;font-size:14px;cursor:pointer;box-shadow:0 10px 22px rgba(28,107,76,.28)}
        .safo-cta:disabled{opacity:.5;cursor:default}
        .safo-trust{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;font-size:11px;font-weight:800;color:${SECONDARY};margin:0}
        .safo-error{color:#B3261E;font-size:12px;font-weight:800;margin:0}
        .safo-btn-outline{width:100%;margin-top:10px;padding:12px;border-radius:999px;border:1.5px solid ${INK};background:transparent;font-weight:900;font-size:13px;cursor:pointer;color:${INK}}
        .safo-btn-ghost{margin-top:8px;padding:10px 18px;border-radius:999px;border:1px solid ${STONE};background:#fff;font-weight:900;font-size:12px;cursor:pointer;color:${INK}}
        .safo-cluster-note{font-size:11px;font-weight:700;color:${SECONDARY};text-align:center}
        .safo-receipt{background:#fff;border:1px solid ${SUBTLE};border-radius:16px;padding:18px;text-align:center;display:grid;gap:6px;justify-items:center}
        .safo-receipt-icon{width:40px;height:40px}
        .safo-receipt-title{font-weight:900;font-size:16px;margin:0}
        .safo-receipt-line{font-size:12px;font-weight:700;color:${SECONDARY};margin:0}
        .safo-wa-link{display:inline-flex;align-items:center;gap:6px;background:${EMERALD};color:#fff;border-radius:999px;padding:10px 16px;font-size:12px;font-weight:900;text-decoration:none}
        .safo-shipbar{margin-bottom:12px}
        .safo-shipbar-label{display:flex;justify-content:space-between;font-size:12px;font-weight:800;margin-bottom:6px}
        .safo-shipbar-track{height:8px;border-radius:999px;background:${SUBTLE};overflow:hidden}
        .safo-shipbar-fill{height:100%;border-radius:999px;transform-origin:right;transition:transform .4s ease}
        .safo-empty{font-size:13px;font-weight:700;color:${SECONDARY};text-align:center;padding:24px 0}
        .safo-cart-list{display:grid;gap:10px;margin-bottom:12px}
        .safo-cart-row{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid ${SUBTLE};border-radius:14px;padding:8px}
        .safo-cart-thumb{width:52px;height:52px;object-fit:cover;border-radius:10px}
        .safo-cart-info{flex:1;min-width:0}
        .safo-cart-name{font-size:12px;font-weight:900;margin:0;line-height:1.4}
        .safo-cart-price{font-size:12px;font-weight:800;color:${SECONDARY};margin:2px 0 0}
        .safo-stepper{display:flex;align-items:center;gap:2px;border:1px solid ${STONE};border-radius:999px;padding:2px}
        .safo-stepper button{width:26px;height:26px;border:0;background:transparent;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;color:${INK}}
        .safo-stepper span{min-width:20px;text-align:center;font-weight:900;font-size:12px}
        .safo-icon-btn{border:0;background:transparent;cursor:pointer;color:${MUTED};display:flex;padding:6px}
        .safo-discount-row{display:flex;justify-content:space-between;background:rgba(28,107,76,.10);border-radius:12px;padding:10px 12px;font-size:12px;font-weight:900;color:${EMERALD};margin-bottom:10px}
        .safo-upsell{display:flex;align-items:center;gap:10px;width:100%;text-align:start;background:#fff;border:1px dashed ${EMERALD};border-radius:14px;padding:8px;cursor:pointer;margin-bottom:12px}
        .safo-upsell img{width:48px;height:48px;object-fit:cover;border-radius:10px}
        .safo-upsell-text{flex:1;display:grid;gap:2px;font-size:12px;color:${INK}}
        .safo-upsell-text span{font-weight:700;color:${SECONDARY}}
        .safo-upsell-add{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0}
        .safo-totals{display:grid;gap:6px}
        .safo-total-row{display:flex;justify-content:space-between;font-size:13px;font-weight:800}
        .safo-total-row-grand{font-size:16px;font-weight:900;border-top:1px solid ${SUBTLE};padding-top:8px}
        .safo-ic{width:18px;height:18px}
        .safo-ic-sm{width:14px;height:14px}
        .safo-spot{position:absolute;inset:0;z-index:60;background:rgba(20,25,22,.35);backdrop-filter:blur(3px);display:flex;align-items:flex-start;justify-content:center;padding-top:12vh}
        .safo-spot-card{width:min(520px,92vw);background:${CHALK};border-radius:18px;box-shadow:0 24px 60px rgba(20,25,22,.35);overflow:hidden}
        .safo-spot-input{display:flex;align-items:center;gap:8px;padding:14px;border-bottom:1px solid ${SUBTLE}}
        .safo-spot-input input{flex:1;border:0;background:transparent;outline:none;font:inherit;font-weight:800;color:${INK}}
        .safo-spot-list{max-height:46vh;overflow-y:auto;padding:8px}
        .safo-spot-item{display:flex;align-items:center;gap:10px;width:100%;text-align:start;border:0;background:transparent;padding:9px;border-radius:12px;cursor:pointer;font-weight:800;font-size:13px;color:${INK}}
        .safo-spot-item img{width:38px;height:38px;object-fit:cover;border-radius:9px}
        .safo-spot-item:hover{background:rgba(28,107,76,.08)}
        .safo-spot-sec{font-size:11px;font-weight:900;color:${SECONDARY};padding:8px 10px 2px}
        .safo-list{position:absolute;inset:0;z-index:20;background:${PAPER};overflow-y:auto;padding:76px 16px 110px}
        .safo-list-filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
        .safo-list-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
        .safo-list-card{background:${CHALK};border:1px solid ${SUBTLE};border-radius:16px;overflow:hidden;text-align:start;padding:0;cursor:pointer}
        .safo-list-card img{width:100%;aspect-ratio:1;object-fit:cover;display:block}
        .safo-list-card-body{padding:10px}
        .safo-list-card-name{font-size:13px;font-weight:900;margin:0;line-height:1.4}
        .safo-list-card-price{font-size:13px;font-weight:900;color:${EMERALD};margin:4px 0 0}
        .safo-mobile-head{position:absolute;top:12px;inset-inline:12px;z-index:30;display:flex;justify-content:space-between;align-items:center;pointer-events:none}
        .safo-mobile-head>*{pointer-events:auto}
        .safo-mobile-minimap{position:absolute;bottom:78px;right:12px;z-index:30;width:56px;height:56px;border-radius:14px;background:rgba(250,249,245,.92);border:1px solid ${SUBTLE};box-shadow:0 8px 20px rgba(20,25,22,.16);overflow:hidden;cursor:pointer;padding:0}
        .safo-mobile-minimap .safo-minimap-map{border-radius:0}
        .safo-mobile-zones{position:absolute;bottom:16px;inset-inline:12px;z-index:30;display:flex;justify-content:center;pointer-events:none}
        .safo-mobile-zones>*{pointer-events:auto}
        .safo-sheet{position:absolute;left:0;right:0;bottom:0;height:76dvh;z-index:40;background:#fff;border-radius:22px 22px 0 0;box-shadow:0 -16px 44px rgba(20,25,22,.25);display:flex;flex-direction:column;transition:transform .38s cubic-bezier(.32,.72,.24,1)}
        .safo-sheet-handle{width:44px;height:5px;border-radius:999px;background:${STONE};margin:10px auto 4px;flex-shrink:0;cursor:grab;touch-action:none}
        .safo-sheet-head{display:flex;align-items:center;justify-content:space-between;padding:6px 16px 10px;border-bottom:1px solid ${SUBTLE}}
        @media (hover:hover) and (pointer:fine){
          .safo-node:hover .safo-node-img{transform:scale(1.05)}
          .safo-zoom-pill button:hover{background:rgba(28,107,76,.10)}
          .safo-zone-pill:hover{background:rgba(28,107,76,.10)}
          .safo-pill button:hover{opacity:.75}
        }
        @container (max-width: 480px){
          .safo-list-grid{grid-template-columns:repeat(2,1fr)}
          .safo-spot-pill{display:none}
          .safo-cod-grid{grid-template-columns:1fr 1fr}
        }
      `}</style>

      {/* LAYER 2 — spatial canvas stage */}
      <div
        ref={viewportRef}
        className="safo-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="application"
        aria-label={`معرض ${storeName} المكاني — اسحب للتحرك، مرّر للتكبير`}
      >
        <div ref={worldRef} className="safo-world">
          <svg className={`safo-cluster-svg ${bundleLit ? 'safo-lit' : ''}`} width={WORLD_W} height={WORLD_H} viewBox={`0 0 ${WORLD_W} ${WORLD_H}`} aria-hidden="true">
            {SAFO_CONFIG.clusters.map((c) => (
              <ellipse key={c.id} cx={c.centerX} cy={c.centerY} rx={430} ry={300} />
            ))}
            {SAFO_CONFIG.clusters.map((c) => {
              const pts = c.productIds
                .map((id) => posOf(id))
                .filter(Boolean);
              return pts.map((a, i) =>
                pts.slice(i + 1).map((b, j) => (
                  <path
                    key={`${c.id}-${i}-${j}`}
                    className={`safo-cluster-connector ${bundleLit && c.id === '01' ? 'safo-lit' : ''}`}
                    d={clusterPath(a, b)}
                  />
                )),
              );
            })}
          </svg>

          {SAFO_CONFIG.clusters.map((c) => (
            <div
              key={`label-${c.id}`}
              className="safo-cluster-label"
              style={{ left: c.centerX, top: c.centerY - 330 }}
            >
              <b>
                {c.id} // {c.nameAr}
              </b>
              <span>{c.nameEn}</span>
            </div>
          ))}
          <div className="safo-deal-badge" style={{ left: 1150, top: 450 + 330 }}>
            روتين 3 قطع • وفر {SAFO_CONFIG.bundleSave} ج.م
          </div>

          {products.map((p) => {
            const pos = posOf(p.id);
            const isActive = p.id === activeId;
            return (
              <button
                key={p.id}
                type="button"
                className={`safo-node ${isActive ? 'safo-active' : ''}`}
                style={{ left: pos.x, top: pos.y }}
                onClick={() => handleNodeClick(p)}
                aria-label={`${p.name} — ${fmt(p.price)}`}
              >
                <span className="safo-node-ring" aria-hidden="true" />
                <SmartStoreImage
                  src={p.imageUrl}
                  alt={p.name}
                  className="safo-node-img"
                  loading="lazy"
                  draggable={false}
                />
                <span className="safo-node-tag">
                  {p.name} — {fmt(p.price)}
                </span>
                <span className="safo-node-cta">معاينة وطلب ←</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* LAYER 1 — floating top HUD (desktop) / compact mobile header */}
      {isMobile ? (
        <div className="safo-mobile-head">
          <MerchantLogoMark size={30} />
          <div className="safo-pill" data-paradigm-wordmark>
            <button type="button" onClick={goOverview}>
              صَفو // SAFO
            </button>
            {onBackToHome && (
              <button type="button" aria-label="العودة للرئيسية" onClick={onBackToHome}>
                <ArrowLeft className="safo-ic-sm" />
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="safo-pill"
              aria-label={st('بحث')}
              onClick={() => {
                setSpotQuery('');
                setSpotlightOpen(true);
              }}
            >
              <Search className="safo-ic-sm" />
            </button>
            <button type="button" className="safo-pill safo-cart-pill" onClick={openCart}>
              <ShoppingBag className="safo-ic-sm" />
              <span className="safo-cart-count">{String(cartCount).padStart(2, '0')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="safo-hud">
          <div style={{ display: 'flex', gap: 8 }}>
            <MerchantLogoMark size={34} />
            <div className="safo-pill" data-paradigm-wordmark>
              <button type="button" onClick={goOverview}>
                صَفو // SAFO <span className="safo-live-dot" aria-hidden="true" /> معرض مكاني
              </button>
              {onBackToHome && (
                <button type="button" aria-label="العودة للرئيسية" onClick={onBackToHome}>
                  <ArrowLeft className="safo-ic-sm" />
                </button>
              )}
            </div>
            <button
              type="button"
              className="safo-pill safo-spot-pill"
              onClick={() => {
                setSpotQuery('');
                setSpotlightOpen(true);
              }}
            >
              <Command className="safo-ic-sm" /> ⌘K ابحث أو انتقل لقسم...
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="safo-pill"
              onClick={() => setListMode((v) => !v)}
              aria-pressed={listMode}
            >
              {listMode ? (
                <>
                  <MapIcon className="safo-ic-sm" /> عرض اللوحة ✥
                </>
              ) : (
                <>
                  <LayoutGrid className="safo-ic-sm" /> عرض القائمة ▤
                </>
              )}
            </button>
            <button type="button" className="safo-pill safo-cart-pill" onClick={openCart}>
              <ShoppingBag className="safo-ic-sm" /> الحقيبة
              <span className="safo-cart-count">{String(cartCount).padStart(2, '0')}</span>
            </button>
          </div>
        </div>
      )}

      {/* List view (accessible fallback) */}
      {listMode && (
        <div className="safo-list" role="region" aria-label="عرض القائمة — كل المنتجات">
          <div className="safo-list-filters">
            {['الكل', ...SAFO_CONFIG.clusters.map((c) => c.nameAr)].map((f) => (
              <button
                key={f}
                type="button"
                className={`safo-zone-pill ${listFilter === f ? 'safo-zone-pill-active' : ''}`}
                style={
                  listFilter === f
                    ? { backgroundColor: emerald, color: onAccText, border: `1px solid ${emerald}` }
                    : { border: `1px solid ${STONE}`, background: CHALK }
                }
                onClick={() => setListFilter(f)}
              >
                {f}
              </button>
            ))}
            <button type="button" className="safo-zone-pill" style={{ border: `1px solid ${STONE}`, background: CHALK }} onClick={() => setListMode(false)}>
              <MapIcon className="safo-ic-sm" /> عودة للوحة ✥
            </button>
          </div>
          <div className="safo-list-grid">
            {listProducts.map((p) => (
              <button key={p.id} type="button" className="safo-list-card" onClick={() => focusProduct(p, true)}>
                <SmartStoreImage src={p.imageUrl} alt={p.name} loading="lazy" />
                <span className="safo-list-card-body" style={{ display: 'block' }}>
                  <span className="safo-list-card-name" style={{ display: 'block' }}>{p.name}</span>
                  <span className="safo-list-card-price" style={{ display: 'block' }}>{fmt(p.price)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* LAYER 3 — radar minimap + bottom controls (desktop) */}
      {!isMobile && !listMode && (
        <>
          <div className="safo-minimap" role="region" aria-label="خريطة المعرض">
            <div className="safo-minimap-head">
              <span ref={telemetryRef}>خريطة المعرض • X:0 Y:0</span>
            </div>
            <div
              ref={minimapMapRef}
              className="safo-minimap-map"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('.safo-minimap-rect')) return;
                minimapFlyTo(e.clientX, e.clientY);
              }}
            >
              {SAFO_CONFIG.clusters.map((c) => (
                <div
                  key={c.id}
                  className="safo-minimap-cluster"
                  style={{
                    left: `${((c.centerX - 430) / WORLD_W) * 100}%`,
                    top: `${((c.centerY - 300) / WORLD_H) * 100}%`,
                    width: `${(860 / WORLD_W) * 100}%`,
                    height: `${(600 / WORLD_H) * 100}%`,
                  }}
                />
              ))}
              {products.map((p) => {
                const pos = posOf(p.id);
                return (
                  <span
                    key={p.id}
                    className={`safo-minimap-dot ${p.id === activeId ? 'safo-active' : ''}`}
                    style={{ left: `${(pos.x / WORLD_W) * 100}%`, top: `${(pos.y / WORLD_H) * 100}%` }}
                  />
                );
              })}
              <div
                ref={minimapRectRef}
                className="safo-minimap-rect"
                style={{ left: '0%', top: '0%', width: '50%', height: '53%' }}
                onPointerDown={onMinimapRectDown}
                onPointerMove={onMinimapRectMove}
                onPointerUp={onMinimapRectUp}
                onPointerCancel={onMinimapRectUp}
              />
            </div>
          </div>
          <div className="safo-bottom">
            <div className="safo-controls">
              {zoomControls}
              <div className="safo-zones">{zonePills}</div>
              <p className="safo-hint">اسحب للتحرك بحرية في اللوحة ✥ مرّر للتكبير</p>
            </div>
          </div>
        </>
      )}

      {/* Mobile: mini radar + pinned zone bar */}
      {isMobile && !listMode && (
        <>
          <button
            type="button"
            className="safo-mobile-minimap"
            aria-label="خريطة المعرض — اضغط للتصغير وعرض كل الأقسام"
            onClick={() => {
              // Birds-eye zoom-out (0.72x floor is the mobile min 0.75x, so
              // use the minimum) then a tap on a zone flies back in.
              const { w, h } = viewportSize();
              flyTo(w / 2 - (WORLD_W / 2) * 0.75, h / 2 - (WORLD_H / 2) * 0.75, 0.75, 480);
            }}
          >
            <div className="safo-minimap-map" aria-hidden="true">
              {SAFO_CONFIG.clusters.map((c) => (
                <div
                  key={c.id}
                  className="safo-minimap-cluster"
                  style={{
                    left: `${((c.centerX - 430) / WORLD_W) * 100}%`,
                    top: `${((c.centerY - 300) / WORLD_H) * 100}%`,
                    width: `${(860 / WORLD_W) * 100}%`,
                    height: `${(600 / WORLD_H) * 100}%`,
                  }}
                />
              ))}
              {products.map((p) => {
                const pos = posOf(p.id);
                return (
                  <span
                    key={p.id}
                    className={`safo-minimap-dot ${p.id === activeId ? 'safo-active' : ''}`}
                    style={{ left: `${(pos.x / WORLD_W) * 100}%`, top: `${(pos.y / WORLD_H) * 100}%` }}
                  />
                );
              })}
              <div ref={minimapRectRef} className="safo-minimap-rect" style={{ left: '0%', top: '0%', width: '50%', height: '53%' }} />
            </div>
          </button>
          <div className="safo-mobile-zones">
            <div className="safo-controls" style={{ width: '100%' }}>
              <div className="safo-zones" style={{ width: '100%', justifyContent: 'space-between' }}>
                {zonePills}
                <button type="button" className="safo-zone-pill" aria-label="إعادة التمركز" onClick={goOverview}>
                  <Crosshair className="safo-ic-sm" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* LAYER 4 — desktop slide-over drawer */}
      {!isMobile && (
        <aside
          className="safo-panel"
          style={{ transform: panelOpen ? 'translateX(0)' : 'translateX(-105%)' }}
          aria-hidden={!panelOpen}
        >
          <div className="safo-panel-head">
            <span className="safo-panel-path">
              {active ? `${clusterOf(active, posOf(active.id)).id} // ${clusterOf(active, posOf(active.id)).nameAr}` : 'صَفو // SAFO'}
            </span>
            <button type="button" className="safo-icon-btn" aria-label={st('إغلاق')} onClick={closePanel}>
              <X className="safo-ic" /> إغلاق
            </button>
          </div>
          <div className="safo-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'detail'}
              className={`safo-tab ${panelTab === 'detail' ? 'safo-tab-active' : ''}`}
              onClick={() => setPanelTab('detail')}
            >
              تفاصيل وطلب سريع
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'cart'}
              className={`safo-tab ${panelTab === 'cart' ? 'safo-tab-active' : ''}`}
              onClick={() => setPanelTab('cart')}
            >
              الحقيبة ({cartCount})
            </button>
          </div>
          {panelOpen && renderPanelBody()}
        </aside>
      )}

      {/* Mobile: swipe-to-dismiss bottom sheet */}
      {isMobile && panelOpen && (
        <div
          className="safo-sheet"
          style={{ transform: `translateY(${sheetDrag}px)` }}
          role="dialog"
          aria-label={active?.name ?? 'المنتج'}
        >
          <div
            className="safo-sheet-handle"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const startY = e.clientY;
              const move = (ev: PointerEvent) => {
                setSheetDrag(Math.max(0, ev.clientY - startY));
              };
              const up = (ev: PointerEvent) => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                if (ev.clientY - startY > 80) closePanel();
                else setSheetDrag(0);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}
          />
          <div className="safo-sheet-head">
            <span className="safo-panel-path">
              {active ? `${clusterOf(active, posOf(active.id)).id} // ${clusterOf(active, posOf(active.id)).nameAr}` : 'صَفو // SAFO'}
            </span>
            <button type="button" className="safo-icon-btn" aria-label={st('إغلاق')} onClick={closePanel}>
              <X className="safo-ic" />
            </button>
          </div>
          <div className="safo-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'detail'}
              className={`safo-tab ${panelTab === 'detail' ? 'safo-tab-active' : ''}`}
              onClick={() => setPanelTab('detail')}
            >
              تفاصيل وطلب سريع
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'cart'}
              className={`safo-tab ${panelTab === 'cart' ? 'safo-tab-active' : ''}`}
              onClick={() => setPanelTab('cart')}
            >
              الحقيبة ({cartCount})
            </button>
          </div>
          {renderPanelBody()}
        </div>
      )}

      {/* ⌘K spatial spotlight */}
      {spotlightOpen && (
        <div className="safo-spot" onClick={() => setSpotlightOpen(false)}>
          <div className="safo-spot-card" onClick={(e) => e.stopPropagation()}>
            <div className="safo-spot-input">
              <Search className="safo-ic-sm" />
              <input
                autoFocus
                value={spotQuery}
                onChange={(e) => setSpotQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (spotResults.products[0]) runSpotProduct(spotResults.products[0]);
                    else if (spotResults.zones[0]) runSpotZone(spotResults.zones[0].id);
                  }
                }}
                placeholder="ابحث عن منتج أو انتقل لقسم... (كريم سيراميد، فيتامين C، واقي شمس)"
              />
              <button type="button" className="safo-icon-btn" aria-label={st('إغلاق البحث')} onClick={() => setSpotlightOpen(false)}>
                <X className="safo-ic-sm" />
              </button>
            </div>
            <div className="safo-spot-list">
              {spotResults.zones.length > 0 && (
                <>
                  <p className="safo-spot-sec">الأقسام</p>
                  {spotResults.zones.map((c) => (
                    <button key={c.id} type="button" className="safo-spot-item" onClick={() => runSpotZone(c.id)}>
                      <MapIcon className="safo-ic-sm" />
                      {c.id} // {c.nameAr} — {c.nameEn}
                    </button>
                  ))}
                </>
              )}
              <p className="safo-spot-sec">المنتجات</p>
              {spotResults.products.map((p) => (
                <button key={p.id} type="button" className="safo-spot-item" onClick={() => runSpotProduct(p)}>
                  <SmartStoreImage src={p.imageUrl} alt="" />
                  <span>
                    {p.name} — {fmt(p.price)}
                  </span>
                </button>
              ))}
              {spotResults.products.length === 0 && spotResults.zones.length === 0 && (
                <p className="safo-empty">لا نتائج مطابقة.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Trust / safety strip (desktop, bottom-left, hidden while drawer open) */}
      {!isMobile && !panelOpen && (
        <div
          style={{
            position: 'absolute',
            bottom: 16,
            left: 16,
            zIndex: 25,
            display: 'flex',
            gap: 14,
            fontSize: 11,
            fontWeight: 800,
            color: SECONDARY,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Truck className="safo-ic-sm" /> شحن 48 ساعة
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <ShieldCheck className="safo-ic-sm" /> أصلية 100%
          </span>
        </div>
      )}
    </div>
  );
};

export default SafoCanvas;
