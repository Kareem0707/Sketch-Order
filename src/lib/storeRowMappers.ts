// Tenant store/order row mappers + local mirrors (moved out of
// storePersistence.ts, Pass B bundle BUN-01): the storefront lite
// data path (storefrontData.ts) needs these without pulling
// supabase-js / email / the whole persistence layer into every
// store visit. storePersistence re-exports them for existing
// callers. Row shapes mirror supabase/schema.sql.

import type {
  CartItem,
  CustomStoreConfig,
  TenantCustomerOrder,
  TenantStoreAccount,
  TemplateId,
} from '../types';
import { toIsoTimestamp } from './cairoTime';
import {
  normalizePaymentSettings,
  type MerchantPaymentSettings,
} from './merchantPayments';
import { safeFiniteNonNeg, safeJsonParse, safeLocalSet } from './safe';
import { normalizeStoreConfigContract } from '../../config/store-config-contract';

export const STORES_KEY = 'sketch_tenant_stores';
export const tenantOrdersKey = (subdomain: string) =>
  `sketch_tenant_orders_${subdomain}`;

export const formatStoredTimestamp = (iso: string | null): string =>
  iso ? toIsoTimestamp(iso) || iso : '';


export interface TenantStoreRow {
  // Owner-view only: the minimal public DTO (veto lockdown)
  // omits tenant_id/owner_name/plan_tier/created_at/sales_total/
  // orders_count/vercel_status entirely.
  tenant_id?: string;
  subdomain: string;
  brand_name: string;
  owner_name?: string;
  // Absent on public-column reads (SEC-18: owner_phone/owner_email
  // are owner-view-only after Wave 0); present on owner reads.
  owner_phone?: string | null;
  owner_email?: string | null;
  plan_tier?: 'standard' | 'pro' | 'custom';
  status: 'active' | 'pending' | 'suspended' | 'archived';
  template_id: string;
  store_config: CustomStoreConfig;
  created_at?: string;
  sales_total?: number;
  orders_count?: number;
  custom_domain?: string | null;
  vercel_status?: 'verified' | 'pending_dns' | 'not_registered' | null;
  /** Public DTO neutral capability caps (null = uncapped). The
   *  plan name never leaves the DB; caps keep economy gating and
   *  Pro headroom exact without it. */
  limits?: { products?: number | null; categories?: number | null } | null;
  // Module 2 (supabase/merchant-payments-migration.sql). Optional:
  // absent on rows read before that SQL runs.
  payment_settings_json?: MerchantPaymentSettings | null;
  // FLOW-41: merchant per-governorate shipping fees column. The
  // server checkout reads it (store-order-core.resolveShippingSettings);
  // the client must map it too or displayed != charged.
  shipping_rates_json?: Record<string, unknown> | null;
  /** MT-2 CAS token (master-cloud-sync / final-closure-pass-a). */
  updated_at?: string | null;
  store_epoch?: number | null;
}

export interface TenantOrderRow {
  id: string;
  display_id: string | null;
  tenant_subdomain: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  customer_governorate: string;
  customer_address: string;
  items: CartItem[];
  total_amount: number;
  payment_method: 'cash_on_delivery' | 'instapay' | 'vodafone_cash' | 'card';
  status: 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  notes: string | null;
  // Module 2 columns (merchant-payments-migration.sql), optional pre-SQL.
  payment_receipt_url?: string | null;
  payment_reference?: string | null;
  // WAVE 1 inventory columns (optional pre-SQL): checkout deducts at
  // placement and stamps stock_state='deducted'; cancel restores once.
  stock_applied?: boolean | null;
  stock_state?: string | null;
  store_epoch?: number | null;
  shipping_fee?: number | null;
  promo_code?: string | null;
  discount_amount?: number | null;
  cogs_total?: number | null;
  net_profit?: number | null;
}


/** Normalize shipping_rates_json (flat fee map or nested
 *  shippingFees/fees/rates + default/threshold) into merchantSettings
 *  fields, mirroring the server resolver exactly. Column wins. */
export function shippingSettingsFromColumn(
  column: Record<string, unknown> | null | undefined,
): { shippingFees?: Record<string, number>; shippingFeeDefault?: number; freeShippingThreshold?: number } {
  if (!column || typeof column !== 'object') return {};
  const nested = column.shippingFees ?? column.fees ?? column.rates;
  const source =
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? (nested as Record<string, unknown>)
      : column;
  const fees: Record<string, number> = {};
  for (const [gov, fee] of Object.entries(source)) {
    if (['shippingFeeDefault', 'defaultFee', 'default', 'freeShippingThreshold', 'freeThreshold'].includes(gov)) continue;
    const n = typeof fee === 'number' || typeof fee === 'string' ? Number(fee) : NaN;
    if (Number.isFinite(n) && n >= 0) fees[gov] = safeFiniteNonNeg(n);
  }
  const out: ReturnType<typeof shippingSettingsFromColumn> = {};
  if (Object.keys(fees).length) out.shippingFees = fees;
  const defRaw = column.shippingFeeDefault ?? column.defaultFee ?? column.default;
  if (typeof defRaw === 'number' || typeof defRaw === 'string') {
    const def = Number(defRaw);
    if (Number.isFinite(def) && def >= 0) out.shippingFeeDefault = safeFiniteNonNeg(def);
  }
  const thrRaw = column.freeShippingThreshold ?? column.freeThreshold;
  if (typeof thrRaw === 'number' || typeof thrRaw === 'string') {
    const thr = Number(thrRaw);
    if (Number.isFinite(thr) && thr > 0) out.freeShippingThreshold = safeFiniteNonNeg(thr);
  }
  return out;
}

export function tenantStoreRowToAccount(row: TenantStoreRow): TenantStoreAccount {
  // Module 2: payment_settings_json column wins over the
  // store_config.paymentSettings mirror; either may be absent pre-SQL.
  const columnSettings =
    row.payment_settings_json && Object.keys(row.payment_settings_json).length > 0
      ? normalizePaymentSettings(row.payment_settings_json)
      : undefined;
  const shippingFromColumn = shippingSettingsFromColumn(row.shipping_rates_json);
  // Public DTO: no plan name on the wire. Internal gating keys
  // off the neutral caps instead — capped catalog = economy
  // behaviour, uncapped = Pro headroom.
  // Owner rows keep their real plan_tier untouched.
  const dtoPlanTier: TenantStoreAccount['planTier'] =
    row.plan_tier ??
    (row.limits && row.limits.products == null && row.limits.categories == null
      ? 'pro'
      : 'standard');
  return {
    tenantId: row.tenant_id ?? '',
    subdomain: row.subdomain,
    brandName: row.brand_name,
    ownerName: row.owner_name ?? '',
    ownerPhone: row.owner_phone ?? '',
    ownerEmail: row.owner_email ?? undefined,
    planTier: dtoPlanTier,
    status: row.status,
    templateId: row.template_id as TemplateId,
    // STEP1-2 media bridge: a public DTO may carry logoUrl without
    // images.logo (or vice versa) — normalize mirrors them so the
    // live header/footer always finds the merchant logo.
    storeConfig: normalizeStoreConfigContract({
      ...row.store_config,
      ...(columnSettings ? { paymentSettings: columnSettings } : {}),
      ...(Object.keys(shippingFromColumn).length
        ? {
            merchantSettings: {
              ...row.store_config?.merchantSettings,
              ...shippingFromColumn,
            },
          }
        : {}),
    }) as CustomStoreConfig,
    paymentSettingsJson: columnSettings ?? row.store_config?.paymentSettings,
    createdAt: row.created_at ?? '',
    salesTotal: row.sales_total ?? 0,
    ordersCount: row.orders_count ?? 0,
    customDomain: row.custom_domain ?? undefined,
    vercelStatus: row.vercel_status ?? undefined,
    updatedAt: row.updated_at ?? undefined,
    storeEpoch:
      typeof row.store_epoch === 'number' && row.store_epoch >= 1
        ? row.store_epoch
        : undefined,
  };
}


export function tenantOrderRowToCustomerOrder(row: TenantOrderRow): TenantCustomerOrder {
  const envelope = parsePaymentReference(row.payment_reference);
  return {
    id: row.display_id || row.id,
    // Keep the row uuid: status updates match on it, never on the
    // display id alone (2026-12-10 — 4-digit display ids collided).
    uuid: row.id,
    tenantSubdomain: row.tenant_subdomain,
    createdAt: formatStoredTimestamp(row.created_at),
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerGovernorate: row.customer_governorate,
    customerAddress: row.customer_address,
    items: row.items ?? [],
    totalAmount: row.total_amount,
    paymentMethod: row.payment_method,
    status: row.status,
    notes: row.notes ?? undefined,
    paymentReceiptUrl: row.payment_receipt_url ?? undefined,
    ...envelope,
    // Dedicated WAVE 1 columns win over the envelope when present.
    shippingFee: row.shipping_fee ?? envelope.shippingFee,
    promoCode: row.promo_code ?? envelope.promoCode,
    discountAmount: row.discount_amount ?? envelope.discountAmount,
    cogsTotal: row.cogs_total ?? envelope.cogsTotal,
    netProfit: row.net_profit ?? envelope.netProfit,
    stockApplied: row.stock_applied === true,
    stockState:
      row.stock_state === 'deducted' || row.stock_state === 'restored' || row.stock_state === 'none'
        ? row.stock_state
        : undefined,
  };
}

/** payment_reference carries a small JSON envelope ({ref, discount,
 *  codFee}) so discount/COD-fee survive the DB round-trip without
 *  extra columns; a plain string stays a plain reference. */
function parsePaymentReference(raw: string | null | undefined): {
  paymentReference?: string;
  paymentDiscountAmount?: number;
  codFee?: number;
  shippingFee?: number;
  promoCode?: string;
  discountAmount?: number;
  cogsTotal?: number;
  netProfit?: number;
} {
  if (!raw) return {};
  try {
    const parsed = safeJsonParse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      const numOrUndef = (v: unknown): number | undefined =>
        typeof v === 'number' && Number.isFinite(v) ? v : undefined;
      return {
        paymentReference: typeof parsed.ref === 'string' && parsed.ref ? parsed.ref : undefined,
        paymentDiscountAmount:
          typeof parsed.discount === 'number' && parsed.discount > 0 ? parsed.discount : undefined,
        codFee: typeof parsed.codFee === 'number' && parsed.codFee > 0 ? parsed.codFee : undefined,
        // WAVE 1 server-checkout breakdown envelope.
        shippingFee: numOrUndef(parsed.shippingFee),
        promoCode: typeof parsed.promoCode === 'string' && parsed.promoCode ? parsed.promoCode : undefined,
        discountAmount: numOrUndef(parsed.discountAmount) || undefined,
        cogsTotal: numOrUndef(parsed.cogsTotal),
        netProfit: numOrUndef(parsed.netProfit),
      };
    }
  } catch { /* plain reference string */ }
  return { paymentReference: raw };
}


export function readLocalStores(): Record<string, TenantStoreAccount> {
  try {
    const raw = localStorage.getItem(STORES_KEY);
    return safeJsonParse<Record<string, TenantStoreAccount>>(raw, {}, (v): v is Record<string, TenantStoreAccount> => Boolean(v) && typeof v === 'object' && !Array.isArray(v));
  } catch {
    return {};
  }
}

export function writeLocalStores(stores: Record<string, TenantStoreAccount>): void {
  try {
    safeLocalSet(STORES_KEY, JSON.stringify(stores));
  } catch (e) {
    console.error(e);
  }
}

export function readLocalTenantOrders(subdomain: string): TenantCustomerOrder[] {
  try {
    const raw = localStorage.getItem(tenantOrdersKey(subdomain));
    return safeJsonParse<TenantCustomerOrder[]>(raw, [], Array.isArray);
  } catch {
    return [];
  }
}

export function writeLocalTenantOrders(
  subdomain: string,
  orders: TenantCustomerOrder[],
): void {
  try {
    safeLocalSet(tenantOrdersKey(subdomain), JSON.stringify(orders));
  } catch (e) {
    console.error(e);
  }
}

