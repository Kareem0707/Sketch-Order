// ---------------------------------------------------------------------------
// M5 Merchant OS — persistence bridge (2026-12-13).
//
// Source of truth TODAY (live stores): tenant_stores.store_config
// (products/categories/merchantSettings) + tenant_orders — unchanged.
// The merchant-os tables (supabase/merchant-os-schema.sql:
// store_products/store_categories/store_orders/inventory_logs/
// store_expenses) are OPTIONAL until Kareem runs that SQL: this module
// probes once, and when the tables are missing everything falls back
// to the config-based flow + localStorage logs/expenses, exactly as
// the portal works today. When the tables exist, stock movements also
// go through the atomic deduct_stock/restore_stock RPCs (best-effort:
// a failed RPC never blocks the portal status flow, it is reported).
//
// STEP5-6 (2026-12-24): the portal inventory log is no longer
// local-only. The server already writes inventory_logs at checkout
// and on status transitions (store-order-core / transition RPC,
// read-only for owners under Wave 0 RLS) — loadServerInventoryLogs
// reads those rows back and merges them with the local mirror
// (manual/local-mode entries), deduped, so a checkout deduction
// the merchant never touched in the portal still shows in the log
// on any device. Missing table / no session / RLS deny -> local
// only, exactly as before. Same best-effort read for the owner
// new-order email trace (owner_email_notifications, /tmp/step56.sql).
//
// Migration path (after SQL is run): backfill store_products /
// store_categories from each tenant_stores.store_config, then switch
// reads product-by-product; tenant_orders stays the order record and
// store_orders mirrors it. See REPORT.md (workerB).
// ---------------------------------------------------------------------------

import { supabase, isSupabaseConfigured } from './supabase';
import type { InventoryLogEntry } from './merchantOs';
import { safeLocalSet, safeJsonParse } from './safe';

export interface StoreExpense {
  id: string;
  at: string;
  label: string;
  amount: number;
}

const logsKey = (sub: string) => `sketch_merchant_os_logs_${sub}`;
const expensesKey = (sub: string) => `sketch_merchant_os_expenses_${sub}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    const parsed = safeJsonParse<unknown>(raw, null);
    if (Array.isArray(fallback)) return (Array.isArray(parsed) ? parsed : fallback) as T;
    if (fallback && typeof fallback === 'object') return (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback) as T;
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export const loadInventoryLogs = (sub: string): InventoryLogEntry[] =>
  readJson<InventoryLogEntry[]>(logsKey(sub), []);

const inventoryLogKey = (e: InventoryLogEntry): string =>
  [
    e.orderId ?? '', e.productId, e.variantKey ?? '', e.reason,
    e.delta, e.balanceAfter ?? 'null',
  ].join('|');

/** Merge local + server log entries: dedupe by movement identity
 *  (the same deduction mirrored locally AND written server-side is
 *  ONE movement; the local copy wins — it carries the product
 *  name), newest first, capped. */
export function mergeInventoryLogs(
  local: InventoryLogEntry[],
  server: InventoryLogEntry[],
): InventoryLogEntry[] {
  const seen = new Set<string>();
  const out: InventoryLogEntry[] = [];
  for (const entry of [...local, ...server]) {
    const key = inventoryLogKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
    .slice(0, 500);
}

export function appendInventoryLogs(sub: string, entries: InventoryLogEntry[]): InventoryLogEntry[] {
  if (entries.length === 0) return loadInventoryLogs(sub);
  const next = mergeInventoryLogs(entries, loadInventoryLogs(sub));
  try {
    safeLocalSet(logsKey(sub), JSON.stringify(next));
  } catch {}
  return next;
}

interface InventoryLogRow {
  id: string;
  product_key: string;
  variant_key: string | null;
  delta: number;
  balance_after: number | null;
  reason: string;
  order_display_id: string | null;
  created_at: string;
}

/** Server inventory_logs for this store (owner RLS read). Returns
 *  [] when unconfigured / table absent / denied — never throws,
 *  the local mirror stays authoritative for display then. */
export async function loadServerInventoryLogs(
  sub: string,
  productNameOf?: (productId: string) => string | undefined,
): Promise<InventoryLogEntry[]> {
  if (!isSupabaseConfigured || !supabase || !sub) return [];
  try {
    const { data, error } = await supabase
      .from('inventory_logs')
      .select('id,product_key,variant_key,delta,balance_after,reason,order_display_id,created_at')
      .eq('store_subdomain', sub)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return [];
    return (data as InventoryLogRow[]).map((row) => ({
      id: `srv-${row.id}`,
      at: row.created_at,
      productId: row.product_key,
      productName: productNameOf?.(row.product_key) || row.product_key,
      variantKey: row.variant_key || undefined,
      delta: Number(row.delta) || 0,
      balanceAfter:
        typeof row.balance_after === 'number' ? row.balance_after : null,
      reason:
        row.reason === 'order_restore' || row.reason === 'manual_adjust'
          ? row.reason
          : 'order_deduct',
      orderId: row.order_display_id || undefined,
    }));
  } catch {
    return [];
  }
}

// ---- Owner new-order email trace (log + retry state) -----------------------

export interface OwnerEmailTrace {
  orderDisplayId: string;
  status: 'queued' | 'sent' | 'failed';
  attempts: number;
  lastErrorCode: string | null;
  nextRetryAt: string | null;
  sentAt: string | null;
  updatedAt: string;
}

/** Latest owner-email notification trace per order for this store
 *  (owner_email_notifications; see /tmp/step56.sql). [] when the
 *  table is not applied yet / denied — the portal then simply
 *  shows no trace chip, never an error. */
export async function loadOwnerEmailTraces(
  sub: string,
): Promise<OwnerEmailTrace[]> {
  if (!isSupabaseConfigured || !supabase || !sub) return [];
  try {
    const { data, error } = await supabase
      .from('owner_email_notifications')
      .select('order_display_id,status,attempts,last_error_code,next_retry_at,sent_at,updated_at')
      .eq('store_subdomain', sub)
      .order('updated_at', { ascending: false })
      .limit(200);
    if (error || !Array.isArray(data)) return [];
    return data.map((row: Record<string, unknown>): OwnerEmailTrace => ({
      orderDisplayId: String(row.order_display_id ?? ''),
      status:
        row.status === 'sent' || row.status === 'failed' ? row.status : 'queued',
      attempts: Number(row.attempts) || 0,
      lastErrorCode:
        typeof row.last_error_code === 'string' ? row.last_error_code : null,
      nextRetryAt:
        typeof row.next_retry_at === 'string' ? row.next_retry_at : null,
      sentAt: typeof row.sent_at === 'string' ? row.sent_at : null,
      updatedAt: String(row.updated_at ?? ''),
    })).filter((t) => t.orderDisplayId);
  } catch {
    return [];
  }
}

export const loadExpenses = (sub: string): StoreExpense[] =>
  readJson<StoreExpense[]>(expensesKey(sub), []);

export function saveExpenses(sub: string, expenses: StoreExpense[]): void {
  try {
    safeLocalSet(expensesKey(sub), JSON.stringify(expenses.slice(0, 500)));
  } catch {}
}

// ---- Supabase merchant-os tables probe (cached per session) ---------------

let probeCache: boolean | null = null;

/** True when supabase/merchant-os-schema.sql has been applied.
 *  Missing table / unconfigured / any error -> false (local fallback). */
export async function merchantOsTablesAvailable(): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;
  if (probeCache !== null) return probeCache;
  try {
    const { error } = await supabase.from('store_products').select('id').limit(1);
    probeCache = !error;
  } catch {
    probeCache = false;
  }
  return probeCache;
}

/** Best-effort atomic stock movement via RPC when the tables exist.
 *  Returns 'rpc' | 'local' (fallback) | 'failed' — never throws. */
export async function syncStockMovement(
  subdomain: string,
  direction: 'deduct' | 'restore',
  orderId: string,
  items: Array<{ productId: string; variantKey?: string; qty: number; unitCost?: number; unitPrice: number }>,
): Promise<'rpc' | 'local' | 'failed'> {
  if (!(await merchantOsTablesAvailable()) || !supabase) return 'local';
  try {
    const { error } = await supabase.rpc(
      direction === 'deduct' ? 'deduct_stock' : 'restore_stock',
      {
        p_store_subdomain: subdomain,
        p_order_display_id: orderId,
        p_items: items.map((i) => ({
          product_id: i.productId,
          variant_key: i.variantKey ?? '',
          qty: i.qty,
          unit_cost: i.unitCost ?? null,
          unit_price: i.unitPrice,
        })),
      },
    );
    return error ? 'failed' : 'rpc';
  } catch {
    return 'failed';
  }
}
