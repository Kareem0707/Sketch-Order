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

export function appendInventoryLogs(sub: string, entries: InventoryLogEntry[]): InventoryLogEntry[] {
  if (entries.length === 0) return loadInventoryLogs(sub);
  const next = [...entries, ...loadInventoryLogs(sub)].slice(0, 500);
  try {
    safeLocalSet(logsKey(sub), JSON.stringify(next));
  } catch {}
  return next;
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
