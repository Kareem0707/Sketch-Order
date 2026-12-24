// ---------------------------------------------------------------------------
// M5 Merchant OS — pure inventory / COGS / customers engine (2026-12-13).
//
// No runtime imports (types only) so the math is fixture-testable in
// plain Node and identical in the portal, the live checkout and the
// SQL RPCs (supabase/merchant-os-schema.sql mirrors these rules).
//
// Stock model (backwards-compatible — live stores never break):
//   variant stock (variantStock["size|color"], else colour-variant
//   stock) -> product stockQuantity -> UNTRACKED (null = unlimited,
//   never blocks a sale). stockStatus 'sold-out' always blocks.
// Deduction happens in the portal status flow (confirm/ship/deliver),
// restore on cancel; order.stockApplied guards double-deduct.
// COGS is frozen onto order items at placement (unitCost snapshot), so
// later cost edits never rewrite a placed order's profit.
// ---------------------------------------------------------------------------

import type {
  CartItem,
  CustomProduct,
  MerchantStoreSettings,
  TenantCustomerOrder,
} from '../types';
import { formatCurrencyEGP, formatDateArLatin, formatNum } from '../utils/format-numbers';
import { cairoHour, parseOrderTimestamp, toIsoTimestamp } from './cairoTime';
import { defaultShippingFeeFor, normalizeGovernorate } from './governorates';
import { safeFiniteNonNeg, safePct } from './safe';
import { newsletterPromoDiscount } from '../../config/newsletter-promo';

export const LOW_STOCK_THRESHOLD = 5;

// ---- Strict order-status matrix (integrator, 2026-12-24) ------------------
// ONE matrix, mirrored by the portal UI, this guard, the merchant
// order-status API, and the tenant_orders BEFORE UPDATE trigger in
// supabase/dual-commerce-hardening.sql. 'new' is the stored
// spelling of pending:
//   pending(new) -> confirmed | shipped | cancelled
//   confirmed    -> shipped | delivered | cancelled
//   shipped      -> delivered | cancelled
//   delivered / cancelled -> terminal (no reopen, no step back:
//   a delivered COD order is collected money; a cancelled order
//   is replaced by a new order, never resurrected).
// Same-status is an idempotent no-op.
export type MerchantOrderStatus = TenantCustomerOrder['status'];
export const ORDER_STATUS_TRANSITIONS: Record<
  MerchantOrderStatus,
  readonly MerchantOrderStatus[]
> = {
  new: ['confirmed', 'shipped', 'cancelled'],
  confirmed: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};
export function canTransitionOrderStatus(
  from: MerchantOrderStatus,
  to: MerchantOrderStatus,
): boolean {
  return from === to || (ORDER_STATUS_TRANSITIONS[from]?.includes(to) ?? false);
}
export const allowedNextOrderStatuses = (
  from: MerchantOrderStatus,
): readonly MerchantOrderStatus[] => ORDER_STATUS_TRANSITIONS[from] ?? [];

export const variantKey = (size?: string, color?: string): string =>
  `${(size ?? '').trim()}|${(color ?? '').trim()}`;

/** Effective tracked stock for a product/variant, or null = untracked
 *  (unlimited). Sold-out status reads as 0. */
export function stockOf(
  product: CustomProduct,
  size?: string,
  color?: string,
): number | null {
  if (product.stockStatus === 'sold-out') return 0;
  const key = variantKey(size, color);
  const vs = product.variantStock?.[key];
  if (typeof vs === 'number' && Number.isFinite(vs)) return Math.max(0, Math.floor(vs));
  if (color) {
    const cv = product.colorVariants?.find(
      (v) => v.nameAr === color || v.hex.toLowerCase() === color.toLowerCase(),
    );
    if (cv && typeof cv.stock === 'number' && Number.isFinite(cv.stock)) {
      return Math.max(0, Math.floor(cv.stock));
    }
  }
  if (typeof product.stockQuantity === 'number' && Number.isFinite(product.stockQuantity)) {
    return Math.max(0, Math.floor(product.stockQuantity));
  }
  return null;
}

/** Clamp a requested quantity to tracked stock (min 1 unless stock 0). */
export function clampQtyToStock(
  product: CustomProduct,
  qty: number,
  size?: string,
  color?: string,
): number {
  const stock = stockOf(product, size, color);
  const q = Math.max(1, Math.floor(qty) || 1);
  return stock === null ? q : Math.min(q, Math.max(stock, 0));
}

export interface StockIssue {
  productId: string;
  name: string;
  requested: number;
  available: number;
  level: 'out' | 'low';
  messageAr: string;
}

/** Pre-checkout validation against the CURRENT catalog. Aggregates the
 *  same product+variant across lines. 'out' blocks checkout; 'low'
 *  (requested fits but leaves ≤ threshold, or partial) warns. */
export function validateCartStock(
  items: Array<Pick<CartItem, 'id' | 'name' | 'quantity' | 'selectedSize' | 'selectedColor'>>,
  products: CustomProduct[],
): StockIssue[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const wanted = new Map<string, { item: (typeof items)[number]; qty: number }>();
  for (const item of items) {
    const k = `${item.id}::${variantKey(item.selectedSize, item.selectedColor)}`;
    const prev = wanted.get(k);
    wanted.set(k, { item, qty: (prev?.qty ?? 0) + item.quantity });
  }
  const issues: StockIssue[] = [];
  for (const { item, qty } of wanted.values()) {
    const product = byId.get(item.id);
    if (!product) continue; // product removed since carting: not a stock issue
    const stock = stockOf(product, item.selectedSize, item.selectedColor);
    if (stock === null) continue;
    if (stock <= 0) {
      issues.push({
        productId: item.id, name: product.name, requested: qty, available: 0,
        level: 'out', messageAr: `«${product.name}» نفذت الكمية`,
      });
    } else if (qty > stock) {
      issues.push({
        productId: item.id, name: product.name, requested: qty, available: stock,
        level: 'out', messageAr: `«${product.name}» متبقي ${stock} فقط — قلّل الكمية`,
      });
    } else if (stock <= LOW_STOCK_THRESHOLD) {
      issues.push({
        productId: item.id, name: product.name, requested: qty, available: stock,
        level: 'low', messageAr: `«${product.name}» متبقي ${stock} فقط`,
      });
    }
  }
  return issues;
}

export const blockingStockIssues = (issues: StockIssue[]): StockIssue[] =>
  issues.filter((i) => i.level === 'out');

/** Freeze COGS/net-profit onto order items from the catalog costPrice.
 *  Items without a known cost get no freeze (profit unknown, never
 *  invented). Returns new items + totals (null totals when no item
 *  has a cost). */
export function freezeOrderCogs(
  items: CartItem[],
  products: CustomProduct[],
): { items: CartItem[]; cogsTotal: number | null; netProfit: number | null } {
  const byId = new Map(products.map((p) => [p.id, p]));
  let cogsTotal = 0;
  let netProfit = 0;
  let any = false;
  const frozen = items.map((item) => {
    const unitCost = item.unitCost ?? byId.get(item.id)?.costPrice ?? item.costPrice;
    if (typeof unitCost !== 'number' || !Number.isFinite(unitCost) || unitCost < 0) {
      return item;
    }
    any = true;
    const qty = Math.floor(safeFiniteNonNeg(item.quantity));
    const cogs = Math.round(safeFiniteNonNeg(unitCost) * qty);
    const profit = Math.round(safeFiniteNonNeg(item.price) * qty) - cogs;
    cogsTotal += cogs;
    netProfit += profit;
    return { ...item, unitCost, cogs, netProfit: profit };
  });
  return { items: frozen, cogsTotal: any ? cogsTotal : null, netProfit: any ? netProfit : null };
}

export interface InventoryLogEntry {
  id: string;
  at: string;
  productId: string;
  productName: string;
  variantKey?: string;
  /** Signed change: negative = deducted, positive = restored/added. */
  delta: number;
  /** Stock after the change (tracked level that changed). */
  balanceAfter: number | null;
  reason: 'order_deduct' | 'order_restore' | 'manual_adjust';
  orderId?: string;
}

const parseSoldCount = (raw: string | undefined): number => {
  const n = parseInt(String(raw ?? '').replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
};

/** Apply an order to the catalog: 'deduct' (confirm/ship/deliver) or
 *  'restore' (cancel). Pure — returns new products + log entries.
 *  Untracked products only get soldCount movement. Stock never goes
 *  below 0; soldCount never below 0. stockStatus flips to 'sold-out'
 *  at 0 tracked stock and back to 'in-stock' on restore above 0
 *  (only when it was the quantity that sold it out). */
export function applyOrderToProducts(
  products: CustomProduct[],
  order: Pick<TenantCustomerOrder, 'id' | 'items'>,
  direction: 'deduct' | 'restore',
  now: string = new Date().toISOString(),
): { products: CustomProduct[]; logs: InventoryLogEntry[] } {
  const sign = direction === 'deduct' ? -1 : 1;
  const logs: InventoryLogEntry[] = [];
  const byId = new Map(products.map((p) => [p.id, { ...p }]));

  for (const item of order.items) {
    const product = byId.get(item.id);
    if (!product) continue;
    const qty = Math.max(0, Math.floor(item.quantity) || 0);
    if (qty === 0) continue;

    // sold_count moves with the order in both directions.
    const sold = Math.max(0, parseSoldCount(product.soldCount) + (direction === 'deduct' ? qty : -qty));
    product.soldCount = sold > 0 ? String(sold) : undefined;

    const key = variantKey(item.selectedSize, item.selectedColor);
    const hasVariant =
      typeof product.variantStock?.[key] === 'number' ||
      (item.selectedColor
        ? product.colorVariants?.some(
            (v) =>
              (v.nameAr === item.selectedColor ||
                v.hex.toLowerCase() === item.selectedColor!.toLowerCase()) &&
              typeof v.stock === 'number',
          )
        : false);

    if (hasVariant && typeof product.variantStock?.[key] === 'number') {
      const before = product.variantStock[key];
      const after = Math.max(0, before + sign * qty);
      product.variantStock = { ...product.variantStock, [key]: after };
      logs.push({
        id: `log-${order.id}-${item.id}-${key}-${direction}`,
        at: now, productId: item.id, productName: product.name, variantKey: key,
        delta: after - before, balanceAfter: after,
        reason: direction === 'deduct' ? 'order_deduct' : 'order_restore',
        orderId: order.id,
      });
    } else if (hasVariant && product.colorVariants) {
      product.colorVariants = product.colorVariants.map((v) => {
        const match =
          v.nameAr === item.selectedColor ||
          v.hex.toLowerCase() === (item.selectedColor ?? '').toLowerCase();
        if (!match || typeof v.stock !== 'number') return v;
        const after = Math.max(0, v.stock + sign * qty);
        logs.push({
          id: `log-${order.id}-${item.id}-${key}-${direction}`,
          at: now, productId: item.id, productName: product.name, variantKey: key,
          delta: after - v.stock, balanceAfter: after,
          reason: direction === 'deduct' ? 'order_deduct' : 'order_restore',
          orderId: order.id,
        });
        return { ...v, stock: after };
      });
    } else if (typeof product.stockQuantity === 'number') {
      const before = product.stockQuantity;
      const after = Math.max(0, before + sign * qty);
      product.stockQuantity = after;
      if (after === 0 && direction === 'deduct') product.stockStatus = 'sold-out';
      if (after > 0 && direction === 'restore' && product.stockStatus === 'sold-out') {
        product.stockStatus = after <= LOW_STOCK_THRESHOLD ? 'low-stock' : 'in-stock';
      } else if (direction === 'deduct' && after > 0 && after <= LOW_STOCK_THRESHOLD) {
        product.stockStatus = 'low-stock';
      }
      logs.push({
        id: `log-${order.id}-${item.id}-${direction}`,
        at: now, productId: item.id, productName: product.name,
        delta: after - before, balanceAfter: after,
        reason: direction === 'deduct' ? 'order_deduct' : 'order_restore',
        orderId: order.id,
      });
    }
    byId.set(item.id, product);
  }

  return { products: products.map((p) => byId.get(p.id) ?? p), logs };
}

export type InventoryHealth = 'out' | 'low' | 'ok' | 'untracked';

export function inventoryHealth(product: CustomProduct): {
  health: InventoryHealth;
  stock: number | null;
  labelAr: string;
} {
  const stock = stockOf(product);
  if (stock === null) return { health: 'untracked', stock, labelAr: 'غير متتبّع' };
  if (stock <= 0) return { health: 'out', stock, labelAr: 'نفذت الكمية' };
  if (stock <= LOW_STOCK_THRESHOLD) return { health: 'low', stock, labelAr: `متبقي ${stock}` };
  return { health: 'ok', stock, labelAr: `متاح ${stock}` };
}

// ---- Customers (derived from real orders only) -----------------------------

export interface MerchantCustomer {
  /** Canonical phone: Egyptian mobiles always '+20 1xxxxxxxxx'
   *  (no spaces); other numbers keep their international digits. */
  phone: string;
  name: string;
  governorate: string;
  /** Non-cancelled orders (any fulfilment state). */
  ordersCount: number;
  deliveredOrdersCount: number;
  /** LTV: DELIVERED (collected) orders only. A new/confirmed/
   *  shipped COD order is not money yet and must not inflate LTV
   *  (STEP5-6 audit: «LTV قبل الدفع»). */
  totalSpent: number;
  /** Non-cancelled, not-yet-delivered value still in flight. */
  pendingAmount: number;
  lastOrderAt: string;
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EAST_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Canonical customer phone for CRM grouping. The same Egyptian
 * customer written 010…, +20 10…, 002010…, 2010…, 10… (Arabic
 * digits/spaces/dashes included) is ONE customer — the raw string
 * used to split them into several CRM rows. Non-Egyptian numbers
 * group by their full international digits; anything unparseable
 * groups by its trimmed raw spelling (never dropped, never merged
 * into a stranger). Mirrors api/_lib/normalize.ts normalizePhoneEg
 * for the Egyptian case.
 */
export function normalizeCustomerPhone(raw: string | null | undefined): string {
  const text = String(raw ?? '')
    .replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String(EAST_DIGITS.indexOf(c)))
    .trim();
  if (!text) return '';
  let digits = text.replace(/\D/g, '');
  if (!digits) return text;
  if (digits.startsWith('0020')) digits = digits.slice(2); // -> 20…
  let local = '';
  if (digits.startsWith('20') && digits.length === 12) local = `0${digits.slice(2)}`;
  else if (digits.startsWith('01') && digits.length === 11) local = digits;
  else if (digits.startsWith('1') && digits.length === 10) local = `0${digits}`;
  if (/^01[0125]\d{8}$/.test(local)) return `+20${local.slice(1)}`;
  // International (explicit +/00) non-EG: keep full digits.
  if (text.startsWith('+') || text.startsWith('00')) {
    const intl = digits.startsWith('00') ? digits.slice(2) : digits;
    return intl ? `+${intl}` : text;
  }
  return digits.length >= 7 ? digits : text;
}

export function customersFromOrders(orders: TenantCustomerOrder[]): MerchantCustomer[] {
  const byPhone = new Map<string, MerchantCustomer>();
  const seenOrders = new Set<string>();
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    // CODE-22: same order id twice must not double-count LTV.
    if (o.id) {
      if (seenOrders.has(o.id)) continue;
      seenOrders.add(o.id);
    }
    const phone = normalizeCustomerPhone(o.customerPhone);
    if (!phone) continue;
    const prev = byPhone.get(phone);
    const amount = safeFiniteNonNeg(o.totalAmount);
    const delivered = o.status === 'delivered';
    byPhone.set(phone, {
      phone,
      name: o.customerName || prev?.name || '',
      governorate: o.customerGovernorate || prev?.governorate || '',
      ordersCount: (prev?.ordersCount ?? 0) + 1,
      deliveredOrdersCount: (prev?.deliveredOrdersCount ?? 0) + (delivered ? 1 : 0),
      totalSpent: (prev?.totalSpent ?? 0) + (delivered ? amount : 0),
      pendingAmount: (prev?.pendingAmount ?? 0) + (delivered ? 0 : amount),
      // TZ-2: compare instants, store ISO (legacy Arabic strings
      // compared lexicographically and sorted wrong).
      lastOrderAt:
        prev &&
        (parseOrderTimestamp(prev.lastOrderAt)?.getTime() ?? 0) >=
          (parseOrderTimestamp(o.createdAt)?.getTime() ?? 0)
          ? prev.lastOrderAt
          : toIsoTimestamp(o.createdAt) || o.createdAt,
    });
  }
  return [...byPhone.values()].sort(
    (a, b) =>
      b.totalSpent - a.totalSpent ||
      b.deliveredOrdersCount - a.deliveredOrdersCount ||
      b.ordersCount - a.ordersCount,
  );
}

/** Orders per hour of day (0–23) in Africa/Cairo (TZ-1 — was the
 *  viewer's local hour), cancelled excluded. createdAt may be ISO
 *  UTC or the legacy Arabic display string (Cairo wall time);
 *  unparseable rows are skipped, never guessed. */
export function peakHours(orders: TenantCustomerOrder[]): Array<{ hour: number; orders: number }> {
  const counts = new Array<number>(24).fill(0);
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    const d = parseOrderTimestamp(o.createdAt);
    if (!d) continue;
    counts[cairoHour(d)] += 1;
  }
  return counts.map((n, hour) => ({ hour, orders: n }));
}

// ---- Merchant settings resolution (checkout) -------------------------------

export const LEGACY_SHIPPING_FEE = 50;

export function shippingFeeFor(
  settings: MerchantStoreSettings | undefined,
  governorate: string,
  subtotal: number,
  freeThreshold?: number,
): number {
  const safeSubtotal = safeFiniteNonNeg(subtotal);
  if (safeSubtotal <= 0) return 0;
  const thresholdRaw = settings?.freeShippingThreshold ?? freeThreshold;
  const threshold = thresholdRaw == null ? 0 : safeFiniteNonNeg(thresholdRaw);
  if (threshold > 0 && safeSubtotal >= threshold) return 0;
  const fees = settings?.shippingFees;
  const per = fees?.[governorate] ?? fees?.[normalizeGovernorate(governorate)];
  if (typeof per === 'number' && Number.isFinite(per) && per >= 0) return per;
  const def = settings?.shippingFeeDefault;
  if (typeof def === 'number' && Number.isFinite(def) && def >= 0) return def;
  // No merchant override: sensible per-governorate default (Cairo 50 …
  // الوادي الجديد 130) instead of one flat fee for the whole country.
  return defaultShippingFeeFor(governorate) ?? LEGACY_SHIPPING_FEE;
}

export type MerchantPaymentMethod = 'cash_on_delivery' | 'instapay' | 'vodafone_cash';

/** Enabled payment methods from merchant settings. Absent settings =
 *  all three (today). Never returns empty: if the merchant disabled
 *  everything, COD stays so checkout can never dead-end. */
export function enabledPaymentMethods(
  settings: MerchantStoreSettings | undefined,
): MerchantPaymentMethod[] {
  const p = settings?.payments;
  if (!p) return ['cash_on_delivery', 'instapay', 'vodafone_cash'];
  const out: MerchantPaymentMethod[] = [];
  if (p.cod) out.push('cash_on_delivery');
  if (p.instapay) out.push('instapay');
  if (p.vodafoneCash) out.push('vodafone_cash');
  return out.length > 0 ? out : ['cash_on_delivery'];
}

/** Promo discount (EGP) for a code, 0 when invalid/inactive/below min. */
export function promoDiscountFor(
  settings: MerchantStoreSettings | undefined,
  code: string,
  subtotal: number,
  storeConfig?: unknown,
): { discount: number; code: string } | null {
  const wanted = code.trim().toUpperCase();
  if (!wanted) return null;
  const promo = settings?.promoCodes?.find(
    (c) => c.active && c.code.trim().toUpperCase() === wanted,
  );
  // CODE-18 (Wave 1): no hardcoded platform promo. A code discounts
  // ONLY when this merchant configured it active in their own store
  // settings — a deactivated/never-configured code (incl. the old
  // universal welcome code) is simply invalid.
  if (!promo) {
    // Stored newsletter promo only (absent = disabled, D6-28).
    return newsletterPromoDiscount(storeConfig ?? { merchantSettings: settings }, code, subtotal);
  }
  const pct = Math.min(safePct(promo.discountPct), 90);
  if (pct <= 0) return null;
  const safeSubtotal = safeFiniteNonNeg(subtotal);
  if (promo.minSubtotal && safeSubtotal < safeFiniteNonNeg(promo.minSubtotal)) return null;
  return {
    discount: Math.round((safeSubtotal * pct) / 100),
    code: promo.code.trim().toUpperCase(),
  };
}

// ---- WhatsApp templates + invoice + export ---------------------------------

export type WhatsAppTemplateKind = 'confirmed' | 'shipped' | 'delivered' | 'reminder';

export function whatsappTemplateAr(
  kind: WhatsAppTemplateKind,
  order: TenantCustomerOrder,
  storeName: string,
): string {
  const total = formatNum(order.totalAmount);
  switch (kind) {
    case 'confirmed':
      return `أهلاً ${order.customerName} 👋 تم تأكيد طلبك #${order.id} من ${storeName} بمبلغ ${total} ج.م، وجاري تجهيزه للشحن إلى ${order.customerGovernorate}. شكراً لثقتك!`;
    case 'shipped':
      return `أهلاً ${order.customerName} 🚚 طلبك #${order.id} من ${storeName} خرج للشحن وهيوصلك قريب. المبلغ المستحق عند الاستلام: ${total} ج.م.`;
    case 'delivered':
      return `أهلاً ${order.customerName} ✅ تم تسليم طلبك #${order.id} من ${storeName}. نتمنى يعجبك، ولو احتجت أي حاجة إحنا موجودين!`;
    case 'reminder':
      return `أهلاً ${order.customerName}، بنفكّرك بطلبك #${order.id} من ${storeName} بمبلغ ${total} ج.م. لو حابب تأكّد الطلب رد علينا هنا 🙏`;
  }
}

export const whatsappLinkFor = (phone: string, text: string): string => {
  const digits = normalizeCustomerPhone(phone).replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
};

/** SEC20: escape EVERY interpolated invoice field (text + attrs). */
export const escapeHtml = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const esc = escapeHtml;

/** Standalone printable invoice HTML (opened in a print window).
 * F5: NO inline <script> — CSP script-src has no 'unsafe-inline', so
 * the opener window calls print() from its load handler instead. */
export function invoiceHtml(order: TenantCustomerOrder, storeName: string): string {
  const rows = order.items
    .map(
      (i) =>
        `<tr><td>${esc(i.name)}${i.selectedSize ? ` (${esc(i.selectedSize)})` : ''}${i.selectedColor ? ` — ${esc(i.selectedColor)}` : ''}</td><td>${esc(i.quantity)}</td><td>${esc(formatNum(i.price))}</td><td>${esc(formatNum(i.price * i.quantity))}</td></tr>`,
    )
    .join('');
  const pay =
    order.paymentMethod === 'cash_on_delivery'
      ? 'الدفع عند الاستلام'
      : order.paymentMethod === 'instapay'
        ? 'إنستاباي'
        : 'فودافون كاش';
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>فاتورة #${esc(order.id)}</title><style>body{font-family:system-ui,sans-serif;padding:32px;color:#111;font-variant-numeric:tabular-nums}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #ccc;padding:8px;text-align:right}.total{font-size:20px;font-weight:900}</style></head><body><h1>${esc(storeName)}</h1><p>فاتورة طلب #${esc(order.id)} — ${esc(formatDateArLatin(order.createdAt))}</p><p>العميل: ${esc(order.customerName)} — ${esc(order.customerPhone)}<br>${esc(order.customerGovernorate)} — ${esc(order.customerAddress)}</p><table><thead><tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>${rows}</tbody></table>${order.shippingFee != null ? `<p>الشحن: ${esc(formatCurrencyEGP(order.shippingFee))}</p>` : ''}${order.discountAmount ? `<p>خصم (${esc(order.promoCode ?? '')}): −${esc(formatCurrencyEGP(order.discountAmount))}</p>` : ''}<p class="total">الإجمالي: ${esc(formatCurrencyEGP(order.totalAmount))} (${esc(pay)})</p></body></html>`;
}

/** Orders CSV (UTF-8 BOM so Excel reads Arabic). */
export function ordersToCsv(orders: TenantCustomerOrder[]): string {
  const head = 'رقم الطلب,التاريخ,العميل,الهاتف,المحافظة,العنوان,المنتجات,الإجمالي,الدفع,الحالة';
  const cell = (v: string | number): string => {
    let text = String(v);
    if (/^[\s\u0000-\u001f]*[=+\-@|%]/.test(text)) text = `'${text}`; // F7: space/control-prefixed + |/% triggers too // formula-injection guard
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = orders.map((o) =>
    [
      o.id, formatDateArLatin(o.createdAt), o.customerName, o.customerPhone, o.customerGovernorate,
      o.customerAddress,
      o.items.map((i) => `${i.name} ×${i.quantity}`).join(' + '),
      o.totalAmount, o.paymentMethod, o.status,
    ].map(cell).join(','),
  );
  return `﻿${head}\n${lines.join('\n')}`;
}

/** Customers CSV (UTF-8 BOM so Excel reads Arabic). */
export function customersToCsv(customers: MerchantCustomer[]): string {
  const head = 'العميل,الهاتف,المحافظة,عدد الطلبات,طلبات مستلمة,إجمالي المستلم فعلياً,قيمة لسه في الطريق,آخر طلب';
  const cell = (v: string | number): string => {
    let text = String(v);
    if (/^[\s\u0000-\u001f]*[=+\-@|%]/.test(text)) text = `'${text}`; // F7: space/control-prefixed + |/% triggers too // formula-injection guard
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = customers.map((c) =>
    [c.name, c.phone, c.governorate, c.ordersCount, c.deliveredOrdersCount, c.totalSpent, c.pendingAmount, formatDateArLatin(c.lastOrderAt)]
      .map(cell)
      .join(','),
  );
  return `﻿${head}\n${lines.join('\n')}`;
}
