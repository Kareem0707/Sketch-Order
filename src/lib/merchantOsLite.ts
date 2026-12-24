// Merchant OS LITE (FIX3 bundle): stock / COGS-freeze / shipping /
// promo math the live storefront checkout needs, split from
// merchantOs.ts (customers, peak hours, invoices, CSV, WhatsApp
// templates, order-status matrix stay there for portal/admin).
// merchantOs.ts re-exports every name here, so existing importers
// are unchanged; TenantLiveStore imports this module directly.
// Pure functions, identical rules (see merchantOs.ts header).

import type {
  CartItem,
  CustomProduct,
  MerchantStoreSettings,
} from '../types';
import { defaultShippingFeeFor, normalizeGovernorate } from './governorates';
import { safeFiniteNonNeg, safePct } from './safe';
import { newsletterPromoDiscount } from '../../config/newsletter-promo';

export const LOW_STOCK_THRESHOLD = 5;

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

