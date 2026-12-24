// Sketch Order — WAVE 1 money-integrity core (2026-12-16).
//
// Shared server-side engine for POST /api/store/checkout
// (handlers/store-checkout.ts, SEC-4) and POST
// /api/merchant/order-status (handlers/merchant-order-status.ts,
// FLOW-43/44/46). Everything money/stock-shaped is recomputed here
// from the tenant_stores row the service role reads — client-sent
// prices/totals are never trusted (they are not even read).
//
// The pure rules MIRROR the client engines so the total the shopper
// was shown is the total the server charges:
//   stockOf / applyOrderToProducts / shippingFeeFor / promoDiscountFor
//     -> src/lib/merchantOs.ts (+ src/lib/governorates.ts defaults)
//   payment settings resolution -> src/lib/merchantPayments.ts
//   prepaid round-half-down     -> prepaidPrice() in templateFeatures.ts
// They are re-implemented (not imported from src/) because api/ must
// stay bundleable on its own; keep the two sides in sync when a rule
// changes. ONE deliberate divergence: no hardcoded welcome promo
// (CODE-18) is honoured here — only promo codes the merchant
// actually defined in merchantSettings.promoCodes discount an order,
// plus the merchant-owned newsletter promo in
// store_config.newsletterPromo (absent = disabled; newsletter
// removed by Kareem 2026-12-16, D6-28).
//
// Stock lives inside tenant_stores.store_config.products (the
// store_products mirror is optional/pre-backfill), so the atomic
// deduct is a compare-and-swap conditional UPDATE on the store row:
// the PATCH only lands when orders_count AND
// store_config.configUpdatedAt still equal the values we read.
// Every checkout bumps orders_count and re-stamps configUpdatedAt,
// and every portal/Studio save re-stamps configUpdatedAt
// (saveTenantStore), so a concurrent checkout or merchant edit
// turns our PATCH into a 0-row conflict and the caller re-reads,
// re-validates stock against the fresh catalog, and retries —
// two shoppers can never both deduct the last unit, and a merchant
// edit is never silently clobbered by a checkout.
import { str, supabaseRest, type SupabaseConfig } from './server.ts';
import { safeFiniteNonNeg } from './order-validation.ts';
import { safePaymentUrl } from './payment-url-guard.ts';
import { newsletterPromoDiscount } from '../../config/newsletter-promo.ts';
import {
  applyBundlePricing,
  bundleRuleForTemplate,
  codQtyOptionsForTemplate,
  freeShippingThresholdForTemplate,
} from '../../config/bundle-pricing.ts';

export type Row = Record<string, unknown>;

export const obj = (v: unknown): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {};

export const num = (v: unknown): number | null => {
  // DB-16: owner config money must be a real JSON number. Strings
  // ("1e9", "Infinity", " 500 ") are rejected, never coerced.
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};

/** DB-16 money ceilings (EGP): sane caps, never 1e9/Infinity totals. */
export const MAX_UNIT_PRICE_EGP = 10_000_000;
export const MAX_SHIPPING_FEE_EGP = 100_000;
export const MAX_ORDER_TOTAL_EGP = 100_000_000;

/** Plan authority is the tenant_stores ROW, never store_config. */
export const isEconomyRow = (storeRow: Row): boolean => {
  const plan = str(storeRow.plan_tier, 40).toLowerCase();
  return plan !== 'pro' && plan !== 'custom' && plan !== 'custom_3d';
};

const roundMoney = (n: number): number => Math.round(n);

// ---------------------------------------------------------------------------
// Catalog / stock (mirror src/lib/merchantOs.ts)
// ---------------------------------------------------------------------------

export interface StoreProduct extends Row {
  id: string;
  name: string;
  price: number;
}

export const productsOf = (storeRow: Row): StoreProduct[] => {
  const config = obj(storeRow.store_config);
  const list = Array.isArray(config.products) ? config.products : [];
  return list.filter(
    (p): p is StoreProduct =>
      !!p && typeof p === 'object' && typeof (p as Row).id === 'string',
  );
};

export const variantKey = (size?: string, color?: string): string =>
  `${(size ?? '').trim()}|${(color ?? '').trim()}`;

/** Effective tracked stock, or null = untracked (unlimited).
 *  Sold-out status reads as 0. Mirrors merchantOs.stockOf. */
export function stockOf(
  product: Row,
  size?: string,
  color?: string,
): number | null {
  if (product.stockStatus === 'sold-out') return 0;
  const vs = obj(product.variantStock)[variantKey(size, color)];
  if (typeof vs === 'number' && Number.isFinite(vs)) {
    return Math.max(0, Math.floor(vs));
  }
  if (color && Array.isArray(product.colorVariants)) {
    const cv = (product.colorVariants as Row[]).find(
      (v) =>
        v.nameAr === color ||
        (typeof v.hex === 'string' &&
          v.hex.toLowerCase() === color.toLowerCase()),
    );
    if (cv && typeof cv.stock === 'number' && Number.isFinite(cv.stock)) {
      return Math.max(0, Math.floor(cv.stock));
    }
  }
  if (
    typeof product.stockQuantity === 'number' &&
    Number.isFinite(product.stockQuantity)
  ) {
    return Math.max(0, Math.floor(product.stockQuantity));
  }
  return null;
}

export interface OrderLineInput {
  productId: string;
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
}

export interface InventoryLog {
  productId: string;
  productName: string;
  variantKey?: string;
  delta: number;
  balanceAfter: number | null;
  reason: 'order_deduct' | 'order_restore';
  orderId: string;
}

const parseSoldCount = (raw: unknown): number => {
  const n = parseInt(String(raw ?? '').replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
};

const LOW_STOCK_THRESHOLD = 5;

/**
 * Apply an order's lines to the catalog EXACTLY (FLOW-44: no
 * clamp-at-zero — a deduct that would go negative is an error the
 * caller surfaces, never phantom stock on a later restore; a
 * restore adds back precisely the deducted quantity). Pure:
 * returns new products + logs, or an Arabic error naming the
 * product that cannot cover the deduct. Untracked products only
 * move soldCount. Mirrors merchantOs.applyOrderToProducts minus
 * the clamping.
 */
export function applyStockExact(
  products: StoreProduct[],
  lines: Array<OrderLineInput & { name?: string }>,
  direction: 'deduct' | 'restore',
  orderId: string,
  opts: { economy?: boolean } = {},
): { products: StoreProduct[]; logs: InventoryLog[] } | { errorAr: string } {
  const sign = direction === 'deduct' ? -1 : 1;
  const logs: InventoryLog[] = [];
  const byId = new Map(products.map((p) => [p.id, { ...p }]));

  // Aggregate per product+variant first so two lines of the same
  // variant cannot each pass a stock check the sum would fail.
  const wanted = new Map<string, OrderLineInput & { name?: string }>();
  for (const line of lines) {
    const k = `${line.productId}::${variantKey(line.selectedSize, line.selectedColor)}`;
    const prev = wanted.get(k);
    wanted.set(k, { ...line, quantity: (prev?.quantity ?? 0) + line.quantity });
  }

  for (const line of wanted.values()) {
    const product = byId.get(line.productId);
    if (!product) continue; // product deleted since ordering: nothing to move
    const qty = line.quantity;
    if (qty <= 0) continue;

    if (direction === 'deduct') {
      // Economy (variant stock is Pro-only): priceOrder checks plain
      // stockQuantity, so the deduct must move plain stock too —
      // checking one pool and deducting another was the economy
      // variant-stock contradiction.
      const available = opts.economy
        ? stockOf(
            { ...product, variantStock: undefined, colorVariants: undefined },
            undefined,
            undefined,
          )
        : stockOf(product, line.selectedSize, line.selectedColor);
      if (available !== null && qty > available) {
        return {
          errorAr:
            available <= 0
              ? `«${str(product.name, 120)}» نفذت الكمية`
              : `«${str(product.name, 120)}» متبقي ${available} فقط — قلّل الكمية`,
        };
      }
    }

    const sold = Math.max(
      0,
      parseSoldCount(product.soldCount) + (direction === 'deduct' ? qty : -qty),
    );
    product.soldCount = sold > 0 ? String(sold) : undefined;

    const key = variantKey(line.selectedSize, line.selectedColor);
    const variantStock = obj(product.variantStock);
    const hasVariantKey = !opts.economy && typeof variantStock[key] === 'number';
    const colorVariants =
      !opts.economy && Array.isArray(product.colorVariants)
        ? (product.colorVariants as Row[])
        : null;
    const colorMatch = line.selectedColor
      ? colorVariants?.find(
          (v) =>
            v.nameAr === line.selectedColor ||
            (typeof v.hex === 'string' &&
              v.hex.toLowerCase() === line.selectedColor!.toLowerCase()),
        )
      : undefined;

    if (hasVariantKey) {
      const before = variantStock[key] as number;
      const after = before + sign * qty;
      product.variantStock = { ...variantStock, [key]: after };
      logs.push({
        productId: line.productId,
        productName: str(product.name, 120),
        variantKey: key,
        delta: after - before,
        balanceAfter: after,
        reason: direction === 'deduct' ? 'order_deduct' : 'order_restore',
        orderId,
      });
    } else if (colorMatch && typeof colorMatch.stock === 'number' && colorVariants) {
      product.colorVariants = colorVariants.map((v) => {
        if (v !== colorMatch) return v;
        const after = (v.stock as number) + sign * qty;
        logs.push({
          productId: line.productId,
          productName: str(product.name, 120),
          variantKey: key,
          delta: after - (v.stock as number),
          balanceAfter: after,
          reason: direction === 'deduct' ? 'order_deduct' : 'order_restore',
          orderId,
        });
        return { ...v, stock: after };
      });
    } else if (typeof product.stockQuantity === 'number') {
      const before = product.stockQuantity;
      const after = before + sign * qty;
      product.stockQuantity = after;
      logs.push({
        productId: line.productId,
        productName: str(product.name, 120),
        delta: after - before,
        balanceAfter: after,
        reason: direction === 'deduct' ? 'order_deduct' : 'order_restore',
        orderId,
      });
    }
    // stockStatus follows the TRACKED total after every move —
    // variant/color deducts used to leave a stale 'in-stock' badge
    // on a sold-out variant pool (and restores never cleared it).
    const tracked = ((): { total: number; complete: boolean } | null => {
      const vsMap = obj(product.variantStock);
      const vs = Object.values(vsMap).filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v),
      );
      if (!opts.economy && vs.length > 0) {
        // 'sold-out' only when EVERY size×colour combo is tracked:
        // a partially-tracked grid (∞ placeholders) must not block
        // untracked variants via the product-level status.
        const sizes = Array.isArray(product.sizes) && product.sizes.length
          ? (product.sizes as unknown[]).filter((v): v is string => typeof v === 'string')
          : [''];
        const colorNames = [
          ...(Array.isArray(product.colors)
            ? (product.colors as Row[]).map((c) => str(c.name, 80))
            : []),
          ...(Array.isArray(product.colorVariants)
            ? (product.colorVariants as Row[]).map((c) => str(c.nameAr, 80))
            : []),
        ].filter(Boolean);
        const colors = colorNames.length ? [...new Set(colorNames)] : [''];
        const complete = sizes.every((size) =>
          colors.every(
            (color) => typeof vsMap[variantKey(size, color)] === 'number',
          ),
        );
        return { total: vs.reduce((a, b) => a + Math.max(0, b), 0), complete };
      }
      const cvRows = Array.isArray(product.colorVariants)
        ? (product.colorVariants as Row[])
        : [];
      const cv = cvRows
        .map((v) => v.stock)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (!opts.economy && cv.length > 0) {
        return {
          total: cv.reduce((a, b) => a + Math.max(0, b), 0),
          complete: cv.length === cvRows.length,
        };
      }
      return typeof product.stockQuantity === 'number'
        ? { total: Math.max(0, product.stockQuantity), complete: true }
        : null;
    })();
    if (tracked !== null) {
      product.stockStatus =
        tracked.total <= 0 && tracked.complete
          ? 'sold-out'
          : tracked.total <= LOW_STOCK_THRESHOLD
            ? 'low-stock'
            : 'in-stock';
    }
    byId.set(line.productId, product);
  }

  return { products: products.map((p) => byId.get(p.id) ?? p), logs };
}

// ---------------------------------------------------------------------------
// Payment settings (mirror src/lib/merchantPayments.ts)
// ---------------------------------------------------------------------------

export type CheckoutMethod =
  | 'cash_on_delivery'
  | 'instapay'
  | 'vodafone_cash'
  | 'card';

export interface PaymentSettings {
  cod: { enabled: boolean; extraFeeEgp: number };
  instapay: {
    enabled: boolean;
    accountValue: string;
    /** Allowlisted ipn.eg/instapay.eg link only (Module 2). */
    paymentLink: string;
    requireReceipt: boolean;
    discountPct: number;
  };
  vodafoneCash: {
    enabled: boolean;
    walletNumber: string;
    requireReceipt: boolean;
    discountPct: number;
  };
  onlineGateway: {
    enabled: boolean;
    provider: string;
    checkoutUrl: string;
    publicKeyOrMerchantId: string;
  };
}

const clampNum = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = num(v);
  if (n === null) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

function normalizePaymentSettings(raw: unknown): PaymentSettings {
  const r = obj(raw);
  const cod = obj(r.cod);
  const ip = obj(r.instapay);
  const vc = obj(r.vodafoneCash);
  const og = obj(r.onlineGateway);
  return {
    cod: {
      enabled: cod.enabled !== false,
      extraFeeEgp: clampNum(cod.extraFeeEgp, 0, 100000, 0),
    },
    instapay: {
      enabled: ip.enabled === true,
      accountValue: str(ip.accountValue, 200),
      // Module 2: non-allowlisted payment links are stripped here
      // so checkout can never send a shopper to a phishing host,
      // even if a tampered client saved one straight to Supabase.
      paymentLink: safePaymentUrl(ip.paymentLink, 'instapay'),
      requireReceipt: ip.requireReceipt !== false,
      discountPct: clampNum(ip.discountPct, 0, 20, 0),
    },
    vodafoneCash: {
      enabled: vc.enabled === true,
      walletNumber: str(vc.walletNumber, 60),
      requireReceipt: vc.requireReceipt !== false,
      discountPct: clampNum(vc.discountPct, 0, 20, 0),
    },
    onlineGateway: {
      enabled: og.enabled === true,
      provider: str(og.provider, 40) || 'paymob',
      checkoutUrl: safePaymentUrl(og.checkoutUrl, 'gateway'),
      publicKeyOrMerchantId: str(og.publicKeyOrMerchantId, 200),
    },
  };
}

/** Column (payment_settings_json) wins, then the store_config
 *  mirror, then the legacy merchantSettings.payments shape
 *  (flat -5% prepaid, numberless methods migrate disabled). */
export function resolvePaymentSettings(storeRow: Row): PaymentSettings {
  const column = obj(storeRow.payment_settings_json);
  if (Object.keys(column).length > 0) return normalizePaymentSettings(column);
  const config = obj(storeRow.store_config);
  if (config.paymentSettings) return normalizePaymentSettings(config.paymentSettings);
  const legacy = obj(obj(config.merchantSettings).payments);
  const out = normalizePaymentSettings(null);
  if (Object.keys(legacy).length === 0) return out;
  out.cod.enabled = legacy.cod !== false;
  out.instapay.accountValue = str(legacy.instapayNumber, 200);
  out.instapay.enabled = legacy.instapay === true && out.instapay.accountValue.length > 0;
  out.instapay.discountPct = 5;
  out.vodafoneCash.walletNumber = str(legacy.vodafoneNumber, 60);
  out.vodafoneCash.enabled =
    legacy.vodafoneCash === true && out.vodafoneCash.walletNumber.length > 0;
  out.vodafoneCash.discountPct = 5;
  if (!out.cod.enabled && !out.instapay.enabled && !out.vodafoneCash.enabled) {
    out.cod.enabled = true;
  }
  return out;
}

/** Enabled methods; never empty (COD fallback, as on the client). */
export function enabledMethods(s: PaymentSettings): CheckoutMethod[] {
  const out: CheckoutMethod[] = [];
  if (s.cod.enabled) out.push('cash_on_delivery');
  if (s.instapay.enabled && s.instapay.accountValue) out.push('instapay');
  if (s.vodafoneCash.enabled && s.vodafoneCash.walletNumber) out.push('vodafone_cash');
  // Card only with a real gateway checkout URL: a public key /
  // merchant id alone cannot collect payment, and offering it
  // created 'confirmed' orders nobody could pay (fake card).
  if (s.onlineGateway.enabled && s.onlineGateway.checkoutUrl) {
    out.push('card');
  }
  return out.length > 0 ? out : ['cash_on_delivery'];
}

export const discountPctFor = (s: PaymentSettings, method: CheckoutMethod): number =>
  method === 'instapay'
    ? s.instapay.discountPct
    : method === 'vodafone_cash'
      ? s.vodafoneCash.discountPct
      : 0;

/** Prepaid price, round-half-down (templateFeatures.prepaidPrice). */
export const prepaidPrice = (total: number, pct: number): number =>
  Math.floor((total * (100 - pct) + 49) / 100);

// ---------------------------------------------------------------------------
// Shipping (mirror merchantOs.shippingFeeFor + governorates defaults)
// ---------------------------------------------------------------------------

const GOVERNORATE_FEES: Record<string, number> = {
  'القاهرة': 50, 'الجيزة': 50, 'القليوبية': 60, 'الإسكندرية': 65,
  'البحيرة': 70, 'مطروح': 110, 'الغربية': 70, 'المنوفية': 65,
  'الدقهلية': 70, 'كفر الشيخ': 75, 'دمياط': 75, 'بورسعيد': 75,
  'الإسماعيلية': 70, 'السويس': 70, 'الشرقية': 65, 'شمال سيناء': 120,
  'جنوب سيناء': 120, 'الفيوم': 70, 'بني سويف': 75, 'المنيا': 85,
  'أسيوط': 90, 'سوهاج': 95, 'قنا': 100, 'الأقصر': 105, 'أسوان': 110,
  'البحر الأحمر': 120, 'الوادي الجديد': 130,
};

const GOVERNORATE_ALIASES: Record<string, string> = {
  'المنصورة': 'الدقهلية',
  'طنطا': 'الغربية',
  'القاهرة والجيزة': 'القاهرة',
};

export const normalizeGovernorate = (name: string): string =>
  GOVERNORATE_ALIASES[name.trim()] ?? name.trim();

export interface ShippingSettings {
  shippingFees: Record<string, number>;
  shippingFeeDefault?: number;
  freeShippingThreshold?: number;
}

const feeMap = (raw: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj(raw))) {
    const fee = num(value);
    if (fee !== null && fee >= 0 && fee <= MAX_SHIPPING_FEE_EGP)
      out[normalizeGovernorate(key)] = Math.round(fee);
  }
  return out;
};

/**
 * Merchant shipping config. The tenant_stores.shipping_rates_json
 * column (WAVE 1 SQL) wins when present — accepted shapes: a flat
 * {governorate: fee} map, or {shippingFees|fees|rates: {...},
 * shippingFeeDefault|defaultFee|default, freeShippingThreshold|
 * freeThreshold}. Otherwise store_config.merchantSettings, exactly
 * what the checkout UI priced with.
 */
const cappedFee = (v: number | null): number | undefined =>
  v !== null && v >= 0 && v <= MAX_SHIPPING_FEE_EGP ? Math.round(v) : undefined;
const cappedThreshold = (v: number | null): number | undefined =>
  v !== null && v > 0 && v <= MAX_ORDER_TOTAL_EGP ? Math.round(v) : undefined;

export function resolveShippingSettings(storeRow: Row): ShippingSettings {
  const merchant = obj(obj(storeRow.store_config).merchantSettings);
  const out: ShippingSettings = {
    shippingFees: feeMap(merchant.shippingFees),
    shippingFeeDefault: cappedFee(num(merchant.shippingFeeDefault)),
    freeShippingThreshold: cappedThreshold(num(merchant.freeShippingThreshold)),
  };
  const column = obj(storeRow.shipping_rates_json);
  if (Object.keys(column).length > 0) {
    const nested = column.shippingFees ?? column.fees ?? column.rates;
    const fees = feeMap(nested ?? column);
    if (Object.keys(fees).length > 0) out.shippingFees = fees;
    const def = cappedFee(num(column.shippingFeeDefault ?? column.defaultFee ?? column.default));
    if (def !== undefined) out.shippingFeeDefault = def;
    const threshold = cappedThreshold(num(column.freeShippingThreshold ?? column.freeThreshold));
    if (threshold !== undefined) out.freeShippingThreshold = threshold;
  }
  return out;
}

export function shippingFeeFor(
  settings: ShippingSettings,
  governorate: string,
  subtotal: number,
): number {
  const safeSubtotal = safeFiniteNonNeg(subtotal);
  if (safeSubtotal <= 0) return 0;
  const threshold = safeFiniteNonNeg(settings.freeShippingThreshold);
  if (threshold > 0 && safeSubtotal >= threshold) return 0;
  const per = settings.shippingFees[normalizeGovernorate(governorate)];
  if (typeof per === 'number' && Number.isFinite(per) && per >= 0) return Math.round(per);
  if (
    typeof settings.shippingFeeDefault === 'number' &&
    settings.shippingFeeDefault >= 0
  ) {
    return Math.round(settings.shippingFeeDefault);
  }
  return GOVERNORATE_FEES[normalizeGovernorate(governorate)] ?? 50;
}

// ---------------------------------------------------------------------------
// Promo (merchant-defined codes only — no hardcoded welcome code, CODE-18)
// ---------------------------------------------------------------------------

export function promoDiscountFor(
  storeRow: Row,
  code: string,
  subtotal: number,
): { discount: number; code: string } | null {
  const wanted = code.trim().toUpperCase();
  if (!wanted) return null;
  // DB-16: merchant promo codes are Pro-only — plan from the ROW.
  // An economy store_config claiming promoCodes honours nothing
  // (newsletter promo below is the all-plan exception).
  if (isEconomyRow(storeRow)) {
    return newsletterPromoDiscount(storeRow.store_config, code, subtotal);
  }
  const merchant = obj(obj(storeRow.store_config).merchantSettings);
  const codes = Array.isArray(merchant.promoCodes) ? merchant.promoCodes : [];
  const promo = (codes as Row[]).find(
    (c) => c.active === true && str(c.code, 60).toUpperCase() === wanted,
  );
  if (!promo) return newsletterPromoDiscount(storeRow.store_config, code, subtotal);
  const pctRaw = num(promo.discountPct);
  const pct = pctRaw === null ? 0 : Math.min(Math.max(pctRaw, 0), 90);
  if (pct <= 0) return null;
  const safeSubtotal = safeFiniteNonNeg(subtotal);
  const min = Math.min(safeFiniteNonNeg(num(promo.minSubtotal) ?? 0), MAX_ORDER_TOTAL_EGP);
  if (min > 0 && safeSubtotal < min) return null;
  return {
    discount: Math.round((safeSubtotal * pct) / 100),
    code: str(promo.code, 60).toUpperCase(),
  };
}

// ---------------------------------------------------------------------------
// Pricing an order from the catalog (client prices ignored)
// ---------------------------------------------------------------------------

export interface PricedLine extends OrderLineInput {
  name: string;
  price: number;
  imageUrl?: string;
  category?: string;
  originalPrice?: number;
  unitCost?: number;
  cogs?: number;
  netProfit?: number;
}

export interface PricedOrder {
  lines: PricedLine[];
  /** Bundle-discounted goods subtotal (what promo/shipping see). */
  subtotal: number;
  bundleDiscount: number;
  bundleLabel?: string;
  freeShipping: boolean;
  promoCode?: string;
  promoDiscount: number;
  shippingFee: number;
  prepaidDiscountPct: number;
  prepaidDiscount: number;
  codFee: number;
  total: number;
  cogsTotal: number | null;
  netProfit: number | null;
}

export type PriceResult =
  | { ok: true; priced: PricedOrder }
  | { ok: false; errorCode: string; messageAr: string };

/**
 * Validate + price a cart against the store row. Every line must
 * name a product that exists in THIS store (hidden products are
 * not orderable), quantity is an integer 1–99, and tracked stock
 * must cover the aggregated quantity. Money: catalog price × qty,
 * merchant promo, governorate shipping, prepaid % on the
 * discounted goods subtotal, COD extra fee — the same order of
 * operations as TenantLiveStore's checkoutTotal.
 */
export function priceOrder(
  storeRow: Row,
  lines: OrderLineInput[],
  opts: { governorate: string; paymentMethod: CheckoutMethod; promoCode: string },
): PriceResult {
  const products = productsOf(storeRow);
  const byId = new Map(products.map((p) => [p.id, p]));
  // Plan cap (server backstop): economy sells at most the first 40
  // visible catalog products (portal quota is client-side only; a
  // direct-DB catalog must not sell past the plan). TenantLiveStore
  // mirrors this exact rule at add-to-cart.
  const economy = isEconomyRow(storeRow);
  const sellableIds = economy
    ? new Set(
        products
          .filter((prod) => prod.visible !== false)
          .slice(0, 40)
          .map((prod) => prod.id),
      )
    : null;

  const aggregated = new Map<string, OrderLineInput>();
  for (const line of lines) {
    const k = `${line.productId}::${variantKey(line.selectedSize, line.selectedColor)}`;
    const prev = aggregated.get(k);
    aggregated.set(k, {
      ...line,
      quantity: (prev?.quantity ?? 0) + line.quantity,
    });
  }

  const pricedLines: PricedLine[] = [];
  let cogsTotal = 0;
  let netProfit = 0;
  let anyCost = false;

  for (const line of aggregated.values()) {
    line.quantity = Math.floor(safeFiniteNonNeg(line.quantity));
    if (line.quantity < 1 || line.quantity > 99) {
      return {
        ok: false,
        errorCode: 'quantity_invalid',
        messageAr: 'كمية منتج في السلة مش صالحة — حدّث الصفحة وحاول تاني.',
      };
    }
    const product = byId.get(line.productId);
    if (!product || product.visible === false || (sellableIds && !sellableIds.has(product.id))) {
      return {
        ok: false,
        errorCode: 'product_not_in_store',
        messageAr: 'في منتج في السلة مش موجود في المتجر ده — حدّث الصفحة وحاول تاني.',
      };
    }
    const price = num(product.price);
    if (price === null || price < 0 || price > MAX_UNIT_PRICE_EGP) {
      return {
        ok: false,
        errorCode: 'product_price_invalid',
        messageAr: `سعر «${str(product.name, 120)}» مش مظبوط في المتجر — كلّم صاحب المتجر.`,
      };
    }
    // DB-17: invented variants are refused when the product defines
  // sizes/colors; they must not bypass variant stock by naming a
  // variant that does not exist.
  const sizes = Array.isArray(product.sizes)
    ? (product.sizes as unknown[]).filter((v): v is string => typeof v === 'string')
    : [];
  const colorNames = [
    ...(Array.isArray(product.colors)
      ? (product.colors as Row[]).map((c) => str(c.name, 80))
      : []),
    ...(Array.isArray(product.colorVariants)
      ? (product.colorVariants as Row[]).flatMap((c) => [
          str(c.nameAr, 80),
          str(c.hex, 40),
        ])
      : []),
  ].filter(Boolean);
  if (
    (sizes.length > 0 && line.selectedSize && !sizes.includes(line.selectedSize)) ||
    (colorNames.length > 0 &&
      line.selectedColor &&
      !colorNames.some(
        (c) => c.toLowerCase() === (line.selectedColor ?? '').toLowerCase(),
      ))
  ) {
    return {
      ok: false,
      errorCode: 'variant_invalid',
      messageAr: 'اختيار المقاس/اللون مش متاح للمنتج ده — حدّث الصفحة وحاول تاني.',
    };
  }
  // DB-16: variant stock is Pro-only (row plan). Economy stores
  // price against plain stockQuantity only.
  const available = isEconomyRow(storeRow)
    ? stockOf(
        { ...product, variantStock: undefined, colorVariants: undefined },
        undefined,
        undefined,
      )
    : stockOf(product, line.selectedSize, line.selectedColor);
    if (available !== null && line.quantity > available) {
      return {
        ok: false,
        errorCode: 'insufficient_stock',
        messageAr:
          available <= 0
            ? `«${str(product.name, 120)}» نفذت الكمية`
            : `«${str(product.name, 120)}» متبقي ${available} فقط — قلّل الكمية`,
      };
    }
    const unitPrice = roundMoney(safeFiniteNonNeg(price));
    // COGS/profit is Pro-only: economy orders store no cost figures
    // even when a stale costPrice rides in the config.
    const cost = economy ? null : num(product.costPrice);
    const hasCost = cost !== null && cost >= 0 && cost <= MAX_UNIT_PRICE_EGP;
    const cogs = hasCost ? Math.round(cost * line.quantity) : undefined;
    // Legacy COGS freeze semantics (merchantOs.freezeOrderCogs):
    // line profit = catalog price × qty − cogs, before promo/prepaid.
    const profit = hasCost ? unitPrice * line.quantity - (cogs ?? 0) : undefined;
    if (hasCost) {
      anyCost = true;
      cogsTotal += cogs ?? 0;
      netProfit += profit ?? 0;
    }
    pricedLines.push({
      ...line,
      name: str(product.name, 200),
      price: unitPrice,
      imageUrl: str(product.imageUrl, 1000) || undefined,
      category: str(product.category, 120) || undefined,
      originalPrice: num(product.originalPrice) ?? undefined,
      unitCost: hasCost ? cost : undefined,
      cogs,
      netProfit: profit,
    });
  }

  // DB-12: bundle + template free-shipping parity. The storefront
  // displays applyBundlePricing(cart, templateRule) lines and free
  // shipping at the template threshold (or a bundle freeShip deal);
  // the server now charges exactly that, from the store row's
  // template_id — never from client-sent prices/totals. Promo and
  // the merchant free-shipping threshold see the bundle-discounted
  // subtotal, same order of operations as TenantLiveStore.
  const templateId = str(storeRow.template_id, 80);
  const bundle = applyBundlePricing(
    pricedLines.map((line) => ({
      ...line,
      name: line.name,
      category: line.category ?? '',
    })),
    bundleRuleForTemplate(templateId),
    codQtyOptionsForTemplate(templateId),
  );
  const bundleLines = bundle.lines;
  const subtotal = bundleLines.reduce(
    (sum, line) => sum + line.price * line.quantity,
    0,
  );
  const templateThreshold = freeShippingThresholdForTemplate(templateId);
  const freeShipping =
    bundle.freeShipping === true ||
    (templateThreshold !== undefined &&
      templateThreshold > 0 &&
      subtotal >= templateThreshold);
  const promo = promoDiscountFor(storeRow, opts.promoCode, subtotal);
  const promoDiscount = promo?.discount ?? 0;
  const discountedSubtotal = Math.max(0, subtotal - promoDiscount);
  const shippingFee = freeShipping
    ? 0
    : shippingFeeFor(
        resolveShippingSettings(storeRow),
        opts.governorate,
        subtotal,
      );
  const payment = resolvePaymentSettings(storeRow);
  const prepaidDiscountPct = discountPctFor(payment, opts.paymentMethod);
  const prepaidDiscount =
    prepaidDiscountPct > 0
      ? discountedSubtotal - prepaidPrice(discountedSubtotal, prepaidDiscountPct)
      : 0;
  const codFee =
    opts.paymentMethod === 'cash_on_delivery'
      ? Math.round(safeFiniteNonNeg(payment.cod.extraFeeEgp))
      : 0;
  const total = discountedSubtotal - prepaidDiscount + shippingFee + codFee;
  if (
    !Number.isFinite(total) ||
    total < 0 ||
    total > MAX_ORDER_TOTAL_EGP ||
    subtotal > MAX_ORDER_TOTAL_EGP
  ) {
    return {
      ok: false,
      errorCode: 'total_invalid',
      messageAr: 'إجمالي الطلب خارج الحدود المسموحة — كلّم صاحب المتجر.',
    };
  }

  return {
    ok: true,
    priced: {
      lines: bundleLines,
      subtotal,
      bundleDiscount: bundle.discount,
      bundleLabel: bundle.label,
      freeShipping,
      promoCode: promo?.code,
      promoDiscount,
      shippingFee,
      prepaidDiscountPct,
      prepaidDiscount,
      codFee,
      total,
      cogsTotal: anyCost ? cogsTotal : null,
      netProfit: anyCost ? netProfit : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Store row fetch + CAS config update
// ---------------------------------------------------------------------------

export async function fetchStoreRow(
  cfg: SupabaseConfig,
  subdomain: string,
): Promise<Row | null> {
  const res = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}&select=*&limit=1`,
  );
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
  return res.data[0] as Row;
}

export interface CasResult {
  ok: boolean;
  /** True when the conditional update matched 0 rows (someone else
   *  wrote first) — caller re-reads and retries. */
  conflict: boolean;
  row: Row | null;
  errorAr?: string;
  /** True when the PATCH may have COMMITTED but its response was
   *  lost (transport failure / gateway 5xx). Caller must PROBE for
   *  `stamp` before compensating — blind compensation of a landed
   *  write corrupts stock/counters. */
  ambiguous?: boolean;
  /** configUpdatedAt stamp this write carried (probe marker). */
  stamp?: string;
}

/** A PostgREST failure that may still have committed. */
export const isAmbiguousRestFailure = (status: number): boolean =>
  status === 0 || status >= 500;

const configStampOf = (row: Row): string =>
  str(obj(row.store_config).configUpdatedAt, 80);

/**
 * Conditional store_config write (the atomicity primitive above).
 * `nextConfig` must already carry a fresh configUpdatedAt marker.
 * Counters move by the given deltas from the READ values, and the
 * orders_count equality condition makes a concurrent checkout
 * (which also bumps it) conflict instead of double-deducting.
 */
export async function casUpdateStore(
  cfg: SupabaseConfig,
  prevRow: Row,
  nextConfig: Row,
  counters: { salesDelta: number; ordersDelta: number },
  opts: { requireActive?: boolean } = {},
): Promise<CasResult> {
  const subdomain = str(prevRow.subdomain, 80);
  const prevStamp = configStampOf(prevRow);
  const stampFilter = prevStamp
    ? `${encodeURIComponent('store_config->>configUpdatedAt')}=eq.${encodeURIComponent(prevStamp)}`
    : `${encodeURIComponent('store_config->>configUpdatedAt')}=is.null`;
  const prevOrders = num(prevRow.orders_count) ?? 0;
  const prevSales = num(prevRow.sales_total) ?? 0;
  const path =
    `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}` +
    `&orders_count=eq.${prevOrders}&${stampFilter}` +
    (opts.requireActive ? '&status=eq.active' : '');
  const body: Row = {
    store_config: nextConfig,
    sales_total: Math.max(0, prevSales + counters.salesDelta),
    orders_count: Math.max(0, prevOrders + counters.ordersDelta),
    updated_at: new Date().toISOString(),
  };
  let res = await supabaseRest(cfg, path, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body),
  });
  // Pre-migration DB without updated_at: retry without it (the CAS
  // conditions are unchanged, atomicity is preserved).
  if (!res.ok && /updated_at/.test(JSON.stringify(res.data ?? ''))) {
    delete body.updated_at;
    res = await supabaseRest(cfg, path, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body),
    });
  }
  const stamp = str(nextConfig.configUpdatedAt, 120);
  if (!res.ok) {
    return {
      ok: false,
      conflict: false,
      row: null,
      errorAr: 'حفظ مخزون المتجر فشل — حاول تاني.',
      ambiguous: isAmbiguousRestFailure(res.status),
      stamp,
    };
  }
  const rows = Array.isArray(res.data) ? (res.data as Row[]) : [];
  if (rows.length === 0) return { ok: false, conflict: true, row: null, stamp };
  return { ok: true, conflict: false, row: rows[0] ?? null, stamp };
}

/** Fresh unique configUpdatedAt marker for a CAS write. */
export const freshConfigStamp = (): string =>
  `${new Date().toISOString()}#${Math.random().toString(36).slice(2, 10)}`;

// ---------------------------------------------------------------------------
// Tenant order row helpers
// ---------------------------------------------------------------------------

/** Columns that may not exist until the WAVE 1 SQL runs. They are
 *  stripped one-by-one on a schema error so checkout keeps working
 *  pre-SQL — EXCEPT the stock columns: without stock_applied /
 *  stock_state the portal cannot tell a checkout-deducted order
 *  from a legacy one and would deduct twice on confirm, so those
 *  fail closed (the caller rolls the deduction back). */
const OPTIONAL_ORDER_COLUMNS = new Set([
  'shipping_fee', 'promo_code', 'discount_amount', 'subtotal_amount',
  'cogs_total', 'net_profit', 'payment_receipt_url', 'payment_reference',
  'idempotency_key_hash', 'store_epoch',
]);

/**
 * Slug-reuse epoch guard (zero-break): an order belongs to the
 * current store incarnation unless BOTH epochs are present and
 * differ. NULL/missing on either side is legacy (pre-epoch SQL or
 * pre-stamp row) and stays visible to its owner — rejecting it
 * would orphan real orders; a present-and-different epoch is a
 * previous owner's order under a reused slug and must never be
 * read or mutated by the new owner.
 */
export function orderEpochMatchesStore(
  orderRow: Row | null,
  storeRow: Row | null,
): boolean {
  if (!orderRow || !storeRow) return true;
  const orderEpoch = Math.floor(Number(orderRow.store_epoch)) || 0;
  const storeEpoch = Math.floor(Number(storeRow.store_epoch)) || 0;
  if (orderEpoch <= 0 || storeEpoch <= 0) return true;
  return orderEpoch === storeEpoch;
}

const missingColumnOf = (data: unknown): string => {
  const message = str(obj(data).message, 500);
  return (
    /Could not find the '([^']+)' column/i.exec(message)?.[1] ??
    /column "([^"]+)"/i.exec(message)?.[1] ??
    ''
  );
};

export interface InsertOrderResult {
  ok: boolean;
  row: Row | null;
  duplicate: boolean;
  stockSchemaMissing: boolean;
  strippedColumns: string[];
  errorAr?: string;
  /** Insert may have committed but response was lost — probe for
   *  the row before compensating the stock deduction. */
  ambiguous?: boolean;
}

export async function insertTenantOrderRow(
  cfg: SupabaseConfig,
  row: Row,
): Promise<InsertOrderResult> {
  const body: Row = { ...row };
  const stripped: string[] = [];
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const res = await supabaseRest(cfg, 'tenant_orders', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const rows = Array.isArray(res.data) ? (res.data as Row[]) : [];
      return {
        ok: true,
        row: rows[0] ?? body,
        duplicate: false,
        stockSchemaMissing: false,
        strippedColumns: stripped,
      };
    }
    const code = str(obj(res.data).code, 40);
    if (code === '23505') {
      return { ok: false, row: null, duplicate: true, stockSchemaMissing: false, strippedColumns: stripped };
    }
    const column = missingColumnOf(res.data);
    if (column === 'stock_applied' || column === 'stock_state') {
      return {
        ok: false,
        row: null,
        duplicate: false,
        stockSchemaMissing: true,
        strippedColumns: stripped,
        errorAr:
          'أعمدة المخزون (stock_applied/stock_state) لسه ما اتطبقتش على قاعدة البيانات — الطلب ما اتسجلش والمخزون رجع زي ما كان.',
      };
    }
    if (column && OPTIONAL_ORDER_COLUMNS.has(column) && column in body) {
      delete body[column];
      stripped.push(column);
      continue;
    }
    return {
      ok: false,
      row: null,
      duplicate: false,
      stockSchemaMissing: false,
      strippedColumns: stripped,
      errorAr: 'تسجيل الطلب فشل — حاول تاني.',
      ambiguous: isAmbiguousRestFailure(res.status),
    };
  }
  return {
    ok: false, row: null, duplicate: false, stockSchemaMissing: false,
    strippedColumns: stripped, errorAr: 'تسجيل الطلب فشل — حاول تاني.',
  };
}

export async function fetchTenantOrder(
  cfg: SupabaseConfig,
  subdomain: string,
  orderRef: { displayId?: string; uuid?: string },
  storeRow?: Row | null,
): Promise<Row | null> {
  const filter = orderRef.uuid
    ? `id=eq.${encodeURIComponent(orderRef.uuid)}`
    : `display_id=eq.${encodeURIComponent(orderRef.displayId ?? '')}`;
  const res = await supabaseRest(
    cfg,
    `tenant_orders?tenant_subdomain=eq.${encodeURIComponent(subdomain)}&${filter}&select=*&limit=1`,
  );
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
  const row = res.data[0] as Row;
  // Epoch guard when the caller already holds the store row;
  // without one, fetch just the epoch (narrow select, fail-open
  // only when the column/row is unreadable pre-SQL).
  let store = storeRow ?? null;
  if (!store) {
    const epochRes = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}&select=store_epoch&limit=1`,
    ).catch(() => null);
    if (epochRes?.ok && Array.isArray(epochRes.data) && epochRes.data.length) {
      store = epochRes.data[0] as Row;
    }
  }
  return orderEpochMatchesStore(row, store) ? row : null;
}

/** Best-effort inventory_logs mirror (merchant-os table; absent
 *  pre-SQL is fine — the config stock + order stock_state are the
 *  source of truth). Never blocks the order flow. */
export async function appendInventoryLogs(
  cfg: SupabaseConfig,
  subdomain: string,
  logs: InventoryLog[],
): Promise<void> {
  if (logs.length === 0) return;
  await supabaseRest(cfg, 'inventory_logs', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(
      logs.map((log) => ({
        store_subdomain: subdomain,
        product_key: log.productId,
        variant_key: log.variantKey ?? '',
        delta: log.delta,
        balance_after: log.balanceAfter,
        reason: log.reason,
        order_display_id: log.orderId,
      })),
    ),
  }).catch(() => undefined);
}

/** Client-shaped order (TenantCustomerOrder) from a tenant_orders
 *  row + the money breakdown envelope in payment_reference. */
export function orderRowToClient(row: Row): Row {
  let envelope: Row = {};
  const rawRef = str(row.payment_reference, 4000);
  if (rawRef.startsWith('{')) {
    try {
      envelope = obj(JSON.parse(rawRef) as unknown);
    } catch {
      envelope = {};
    }
  }
  const pick = (column: string, key: string): number | undefined => {
    const v = num(row[column]) ?? num(envelope[key]);
    return v === null ? undefined : v;
  };
  return {
    id: str(row.display_id, 60) || str(row.id, 60),
    uuid: str(row.id, 60) || undefined,
    tenantSubdomain: str(row.tenant_subdomain, 80),
    createdAt: str(row.created_at, 60),
    customerName: str(row.customer_name, 160),
    customerPhone: str(row.customer_phone, 60),
    customerGovernorate: str(row.customer_governorate, 80),
    customerAddress: str(row.customer_address, 400),
    items: Array.isArray(row.items) ? row.items : [],
    totalAmount: num(row.total_amount) ?? 0,
    paymentMethod: str(row.payment_method, 40) || 'cash_on_delivery',
    status: str(row.status, 40) || 'new',
    notes: str(row.notes, 1000) || undefined,
    paymentReceiptUrl: str(row.payment_receipt_url, 1000) || undefined,
    paymentReference: str(envelope.ref, 500) || undefined,
    paymentDiscountAmount: pick('payment_discount_amount', 'discount'),
    codFee: pick('cod_fee', 'codFee'),
    shippingFee: pick('shipping_fee', 'shippingFee'),
    promoCode: str(row.promo_code, 60) || str(envelope.promoCode, 60) || undefined,
    discountAmount: pick('discount_amount', 'discountAmount'),
    cogsTotal: pick('cogs_total', 'cogsTotal'),
    netProfit: pick('net_profit', 'netProfit'),
    stockApplied: row.stock_applied === true,
    stockState: str(row.stock_state, 20) || undefined,
    // Prepaid/card orders are NEVER 'paid' at placement: receipt or
    // gateway payment still needs merchant verification.
    paymentStatus:
      str(envelope.paymentStatus, 40) ||
      paymentStatusFor(str(row.payment_method, 40), str(row.payment_receipt_url, 1000)),
  };
}

/** Honest payment state at placement. COD collects on delivery;
 *  prepaid with a receipt and card-gateway orders wait for merchant
 *  verification; prepaid without a receipt is still unpaid. */
export function paymentStatusFor(
  method: string,
  receiptUrl?: string,
): 'cod' | 'pending_verification' | 'awaiting_receipt' {
  if (method === 'instapay' || method === 'vodafone_cash') {
    return receiptUrl ? 'pending_verification' : 'awaiting_receipt';
  }
  if (method === 'card') return 'pending_verification';
  return 'cod';
}

/** Idempotency payload fingerprint stored in the payment_reference
 *  envelope (idemFp). A retry with the same key but a DIFFERENT
 *  payload is a key reuse, not a duplicate. */
export function envelopeIdempotencyFingerprint(row: Row): string {
  const rawRef = str(row.payment_reference, 4000);
  if (!rawRef.startsWith('{')) return '';
  try {
    return str(obj(JSON.parse(rawRef) as unknown).idemFp, 128);
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// DB-02/04/05/06 (Pass A): shopper-safe views, receipt claim checks,
// atomic order creation RPC.
// ---------------------------------------------------------------------------

/** Shopper-facing order: NO COGS/net-profit/unit-cost anywhere
 *  (orderRowToClient is the merchant/portal shape and carries them).
 *  Used for the checkout success response. */
export function orderRowToShopperClient(row: Row): Row {
  const full = orderRowToClient(row);
  const items = (Array.isArray(full.items) ? (full.items as Row[]) : []).map(
    (item) => {
      const { unitCost, cogs, netProfit, costPrice, ...rest } = item;
      void unitCost; void cogs; void netProfit; void costPrice;
      return rest;
    },
  );
  const { cogsTotal, netProfit, paymentReceiptUrl, ...rest } = full;
  void cogsTotal; void netProfit; void paymentReceiptUrl;
  return { ...rest, items };
}

/** DB-02: the ONLY duplicate response. An idempotent retry proves
 *  possession of the secret idempotency key, and even then gets no
 *  PII, no receipt path, no COGS — just enough to render «طلبك
 *  مسجل» with its number and total. */
export function minimalDuplicateOrder(row: Row): Row {
  return {
    id: str(row.display_id, 60) || str(row.id, 60),
    tenantSubdomain: str(row.tenant_subdomain, 80),
    createdAt: str(row.created_at, 60),
    totalAmount: num(row.total_amount) ?? 0,
    paymentMethod: str(row.payment_method, 40) || 'cash_on_delivery',
    status: str(row.status, 40) || 'new',
    paymentStatus:
      str(obj(safeParseEnvelope(row)).paymentStatus, 40) ||
      paymentStatusFor(str(row.payment_method, 40), str(row.payment_receipt_url, 1000)),
  };
}

function safeParseEnvelope(row: Row): Row {
  const rawRef = str(row.payment_reference, 4000);
  if (!rawRef.startsWith('{')) return {};
  try {
    return obj(JSON.parse(rawRef) as unknown);
  } catch {
    return {};
  }
}

/** Existing order for this idempotency hash, or null. Pre-SQL (no
 *  idempotency_key_hash column) the query fails and reads as null —
 *  the unique index + RPC take over once Pass A SQL runs. */
export async function fetchTenantOrderByIdempotency(
  cfg: SupabaseConfig,
  subdomain: string,
  idempotencyKeyHash: string,
): Promise<Row | null> {
  if (!idempotencyKeyHash) return null;
  const res = await supabaseRest(
    cfg,
    `tenant_orders?tenant_subdomain=eq.${encodeURIComponent(subdomain)}` +
      `&idempotency_key_hash=eq.${encodeURIComponent(idempotencyKeyHash)}&select=*&limit=1`,
  );
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
  return res.data[0] as Row;
}

/** DB-04 single-claim probe: an order already carrying this exact
 *  receipt path (any store — the path embeds the slug). */
export async function fetchTenantOrderByReceipt(
  cfg: SupabaseConfig,
  receiptPath: string,
): Promise<Row | null> {
  if (!receiptPath) return null;
  const res = await supabaseRest(
    cfg,
    `tenant_orders?payment_receipt_url=eq.${encodeURIComponent(receiptPath)}&select=*&limit=1`,
  );
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return null;
  return res.data[0] as Row;
}

export interface ReceiptVerdict {
  ok: boolean;
  /** 'namespace' | 'not_found' | 'stale' | 'unverifiable' */
  reason?: string;
}

/**
 * DB-04: a receipt path is proof only when the object EXISTS in the
 * private bucket, under THIS store's namespace
 * (tenant-orders/<slug>/<uuid>.<ext>, minted by
 * /api/orders/upload-receipt), and was uploaded recently (24h —
 * a checkout session, not a recycled screenshot from last month).
 * Legacy `receipts:` paths check the legacy bucket the same way.
 * Fail closed: an unverifiable receipt never satisfies a
 * receipt-required prepaid method.
 */
export async function verifyReceiptObject(
  cfg: SupabaseConfig,
  subdomain: string,
  receiptPath: string,
): Promise<ReceiptVerdict> {
  const legacy = receiptPath.startsWith('receipts:');
  const bucket = legacy ? 'receipts' : 'order-receipts';
  const path = legacy ? receiptPath.slice('receipts:'.length) : receiptPath;
  const match = new RegExp(
    `^tenant-orders/${subdomain.replace(/[.*+?^${'{}'}()|[\\]\\\\]/g, '\\$&')}/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(?:jpg|jpeg|png|webp|pdf))$`,
    'i',
  ).exec(path);
  if (!match) return { ok: false, reason: 'namespace' };
  try {
    const res = await fetch(`${cfg.url}/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      headers: {
        apikey: cfg.serviceKey,
        Authorization: `Bearer ${cfg.serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prefix: `tenant-orders/${subdomain}`,
        search: match[1] ?? '',
        limit: 5,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, reason: 'unverifiable' };
    const rows = (await res.json().catch(() => null)) as Row[] | null;
    const hit = Array.isArray(rows)
      ? rows.find((r) => str(r.name, 200).toLowerCase() === (match[1] ?? '').toLowerCase())
      : undefined;
    if (!hit) return { ok: false, reason: 'not_found' };
    const createdMs = Date.parse(str(hit.created_at, 60));
    if (!Number.isFinite(createdMs)) return { ok: false, reason: 'unverifiable' };
    const ageMs = Date.now() - createdMs;
    if (ageMs < -5 * 60_000 || ageMs > 24 * 60 * 60_000) {
      return { ok: false, reason: 'stale' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'unverifiable' };
  }
}

export type AtomicOrderOutcome =
  | { kind: 'created'; row: Row }
  | { kind: 'duplicate'; row: Row }
  | { kind: 'conflict' }
  | { kind: 'receipt_claimed' }
  | { kind: 'display_collision' }
  | { kind: 'store_not_live' }
  | { kind: 'rpc_missing' }
  | {
      kind: 'failed';
      errorAr: string;
      /** True when the RPC may have COMMITTED but the response was
       *  lost (transport timeout/status 0, gateway 5xx, or an
       *  unrecognized 200 outcome). The caller must NOT fall back
       *  to the legacy saga then — it would double-deduct and, with
       *  no idempotency key, remint the display_id and insert a
       *  second order. False only for a deterministic DB error
       *  (PostgREST 4xx carrying a PG/PostgREST code), which proves
       *  the transaction rolled back and legacy fallback is safe. */
      ambiguous: boolean;
    };

/**
 * DB-05: single-transaction checkout via
 * public.create_tenant_order_atomic (Pass A SQL, service-role
 * only): locks the store row, re-checks idempotency + receipt
 * single-claim + CAS stamp, deducts stock (next_config), bumps
 * counters and inserts the order — all or nothing, so a timeout
 * can never double-deduct or phantom-restore. `rpc_missing`
 * (pre-SQL) lets the caller fall back to the legacy CAS saga with
 * the DB-02/04 guards still applied in-process.
 */
export async function createTenantOrderAtomic(
  cfg: SupabaseConfig,
  args: {
    subdomain: string;
    orderRow: Row;
    nextConfig: Row;
    expectedOrdersCount: number;
    expectedConfigStamp: string;
    salesDelta: number;
  },
): Promise<AtomicOrderOutcome> {
  const res = await supabaseRest(cfg, 'rpc/create_tenant_order_atomic', {
    method: 'POST',
    body: JSON.stringify({
      p_subdomain: args.subdomain,
      p_order: args.orderRow,
      p_next_config: args.nextConfig,
      p_expected_orders_count: args.expectedOrdersCount,
      p_expected_config_stamp: args.expectedConfigStamp,
      p_sales_delta: args.salesDelta,
    }),
  });
  if (!res.ok) {
    const code = str(obj(res.data).code, 40);
    const message = str(obj(res.data).message, 300);
    if (
      code === 'PGRST202' ||
      code === '42883' ||
      /create_tenant_order_atomic/.test(message)
    ) {
      return { kind: 'rpc_missing' };
    }
    const deterministic =
      res.status >= 400 && res.status < 500 && code !== '';
    console.error(
      `[store/checkout] atomic RPC failed status=${res.status} code=${code} ambiguous=${!deterministic} message=${message}`,
    );
    return {
      kind: 'failed',
      errorAr: 'تسجيل الطلب فشل — حاول تاني.',
      ambiguous: !deterministic,
    };
  }
  const payload = obj(res.data);
  const outcome = str(payload.outcome, 40);
  const row = obj(payload.order);
  if (outcome === 'created') return { kind: 'created', row };
  if (outcome === 'duplicate') return { kind: 'duplicate', row };
  if (outcome === 'conflict') return { kind: 'conflict' };
  if (outcome === 'receipt_claimed') return { kind: 'receipt_claimed' };
  if (outcome === 'display_collision') return { kind: 'display_collision' };
  if (outcome === 'store_not_live') return { kind: 'store_not_live' };
  // 200 with an outcome this build does not know: the RPC ran and
  // may have committed — never treat as a safe legacy fallback.
  console.error(
    `[store/checkout] atomic RPC unknown outcome=${outcome || '(empty)'}`,
  );
  return {
    kind: 'failed',
    errorAr: 'تسجيل الطلب فشل — حاول تاني.',
    ambiguous: true,
  };
}


// ---------------------------------------------------------------------------
// Probe-before-compensate reads (STEP3-4): unlike the fetch* helpers
// above (null = absent OR unreadable), probes distinguish a
// definitively-absent row from an unreadable one, so an ambiguous
// write is never compensated on a guess.
// ---------------------------------------------------------------------------

export interface RowProbe {
  row: Row | null;
  /** False when the read itself failed — outcome unknown. */
  readable: boolean;
}

async function probeOne(cfg: SupabaseConfig, path: string): Promise<RowProbe> {
  const res = await supabaseRest(cfg, path);
  if (!res.ok || !Array.isArray(res.data)) return { row: null, readable: false };
  return { row: (res.data[0] as Row) ?? null, readable: true };
}

export const probeStoreRow = (
  cfg: SupabaseConfig,
  subdomain: string,
): Promise<RowProbe> =>
  probeOne(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}&select=*&limit=1`,
  );

export const probeTenantOrder = (
  cfg: SupabaseConfig,
  subdomain: string,
  orderRef: { displayId?: string; uuid?: string },
): Promise<RowProbe> => {
  const filter = orderRef.uuid
    ? `id=eq.${encodeURIComponent(orderRef.uuid)}`
    : `display_id=eq.${encodeURIComponent(orderRef.displayId ?? '')}`;
  return probeOne(
    cfg,
    `tenant_orders?tenant_subdomain=eq.${encodeURIComponent(subdomain)}&${filter}&select=*&limit=1`,
  );
};

export const probeTenantOrderByIdempotency = (
  cfg: SupabaseConfig,
  subdomain: string,
  idempotencyKeyHash: string,
): Promise<RowProbe> =>
  idempotencyKeyHash
    ? probeOne(
        cfg,
        `tenant_orders?tenant_subdomain=eq.${encodeURIComponent(subdomain)}` +
          `&idempotency_key_hash=eq.${encodeURIComponent(idempotencyKeyHash)}&select=*&limit=1`,
      )
    : Promise.resolve({ row: null, readable: true });

export const probeTenantOrderByReceipt = (
  cfg: SupabaseConfig,
  receiptPath: string,
): Promise<RowProbe> =>
  receiptPath
    ? probeOne(
        cfg,
        `tenant_orders?payment_receipt_url=eq.${encodeURIComponent(receiptPath)}&select=*&limit=1`,
      )
    : Promise.resolve({ row: null, readable: true });

/** Did OUR CAS write land? The unique configUpdatedAt stamp is the
 *  marker: 'landed' = stamp present, 'absent' = previous stamp
 *  still there (write definitively did not land), 'unknown' =
 *  unreadable or a third party wrote since. */
export async function probeCasStamp(
  cfg: SupabaseConfig,
  subdomain: string,
  stamp: string,
  prevStamp: string,
): Promise<'landed' | 'absent' | 'unknown'> {
  if (!stamp) return 'unknown';
  const probe = await probeStoreRow(cfg, subdomain);
  if (!probe.readable || !probe.row) return 'unknown';
  const current = str(obj(probe.row.store_config).configUpdatedAt, 120);
  if (current === stamp) return 'landed';
  if (current === prevStamp) return 'absent';
  return 'unknown';
}

export const configStampOfRow = (row: Row): string =>
  str(obj(row.store_config).configUpdatedAt, 120);
