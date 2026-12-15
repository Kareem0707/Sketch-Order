// Sketch Order — Admin OS cloud sync engine (2026-12-13, Worker 1 M3).
//
// runCloudSync() walks 7 domains in order and reports progress per
// domain; a missing admin_* table (schema not applied yet) SKIPS its
// domain with an actionable Arabic error instead of crashing the run.
//
// Safety rules (non-negotiable):
//   * NEVER wipe cloud with empty local: sync only upserts/reads. It
//     issues no DELETE anywhere, and an empty source domain is
//     skipped/zero-count, never mirrored as "delete everything".
//   * Last-write-wins by updated_at for the orders mirror: an
//     admin_orders row edited in the panel after the source order
//     last changed is not overwritten by the mirror.
//   * Admin-only fields (notes, email_notified, discount) already on
//     an admin_orders row survive mirroring.
//   * A pre-sync snapshot of the local admin state lands in
//     localStorage (sketch_admin_presync_snapshot) before any domain
//     runs, so a bad sync can be inspected/rolled back by hand.
//   * Offline mutations queue in localStorage and flush on the
//     browser `online` event (and on demand via flushOfflineQueue).
//   * On completion a BroadcastChannel('sketch-order-sync') message
//     lets other admin tabs refresh.
import { supabase, isSupabaseConfigured } from '../supabase';
import {
  adminCustomerToRow,
  adminOrderToRow,
  loadAdminOrders,
  loadCustomersDerived,
  mapAdminCustomerRow,
  mergeDerivedCustomers,
  parseOrderDate,
} from './adminData';
import { logAdminAction } from './auditLog';
import { maybePreSyncBackup } from './backups';
import {
  SYNC_DOMAIN_LABELS_AR,
  isMissingTableError,
  isPermissionError,
  type AdminCustomerRow,
  type AdminOrder,
  type CloudSyncResult,
  type QueuedMutation,
  type SyncDomain,
  type SyncDomainResult,
  type SyncProgressEvent,
} from './adminTypes';
import { applyCloudPlans } from '../pricingPlans';
import { isEmptyOverwrite } from '../dataLossGuards';

export const PRE_SYNC_SNAPSHOT_KEY = 'sketch_admin_presync_snapshot';
export const LAST_SYNC_KEY = 'sketch_admin_last_sync_at';
export const OFFLINE_QUEUE_KEY = 'sketch_admin_offline_queue';
export const PRICING_CACHE_KEY = 'sketch_admin_pricing_cache';
export const TEMPLATE_OVERRIDES_CACHE_KEY = 'sketch_admin_template_overrides_cache';
export const SETTINGS_CACHE_KEY = 'sketch_admin_settings_cache';
export const SYNC_CHANNEL_NAME = 'sketch-order-sync';

const CHUNK_SIZE = 100;

// ---------------------------------------------------------------------------
// localStorage helpers (guarded: SSR/tests/private mode never throw)
// ---------------------------------------------------------------------------

function storageGet(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function storageJson<T>(key: string, fallback: T): T {
  const raw = storageGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Domain plumbing
// ---------------------------------------------------------------------------

class DomainSkip extends Error {
  readonly status: 'skipped' | 'error';
  constructor(status: 'skipped' | 'error', messageAr: string) {
    super(messageAr);
    this.status = status;
  }
}

interface DomainOutcome {
  count: number;
  detail?: Record<string, number | string>;
}

interface SyncContext {
  orders: AdminOrder[] | null;
  ordersErrorAr?: string;
}

function requireSupabase(domain: SyncDomain) {
  if (!isSupabaseConfigured || !supabase) {
    throw new DomainSkip(
      'skipped',
      `مزامنة ${SYNC_DOMAIN_LABELS_AR[domain]} اتخطّت: Supabase مش متوصّل (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).`,
    );
  }
  return supabase;
}

/** Translate a PostgREST error into a skipped/error domain outcome. */
function domainError(domain: SyncDomain, table: string, error: { code?: string; message?: string }): DomainSkip {
  const label = SYNC_DOMAIN_LABELS_AR[domain];
  if (isMissingTableError(error)) {
    return new DomainSkip(
      'skipped',
      `مزامنة ${label} اتخطّت: جدول ${table} لسه مش موجود — شغّل كود SQL بتاع Admin OS من Supabase SQL Editor وبعدين زامِن تاني.`,
    );
  }
  if (isPermissionError(error)) {
    return new DomainSkip(
      'error',
      `مزامنة ${label} فشلت: الجلسة الحالية ملهاش صلاحية على جدول ${table} — سجّل دخول بحساب الأدمن وحاول تاني.`,
    );
  }
  return new DomainSkip(
    'error',
    `مزامنة ${label} فشلت (${error.code ?? 'خطأ'}): ${error.message ?? 'خطأ غير معروف'}`,
  );
}

async function loadOrdersOnce(ctx: SyncContext): Promise<AdminOrder[]> {
  if (ctx.orders) return ctx.orders;
  const result = await loadAdminOrders();
  ctx.orders = result.orders;
  ctx.ordersErrorAr = result.errorAr;
  return ctx.orders;
}

async function upsertChunks(
  domain: SyncDomain,
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
): Promise<number> {
  // Zero-data-loss: an empty row set is a no-op, never a signal to
  // clear or shrink the cloud table (Module 5 guard, explicit).
  if (rows.length === 0) return 0;
  const client = requireSupabase(domain);
  let written = 0;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await client.from(table).upsert(chunk, { onConflict });
    if (error) throw domainError(domain, table, error);
    written += chunk.length;
  }
  return written;
}

// ---------------------------------------------------------------------------
// The 7 domains
// ---------------------------------------------------------------------------

/** 1. Orders: mirror website_orders (+ local-only) into admin_orders. */
async function syncOrders(ctx: SyncContext): Promise<DomainOutcome> {
  const client = requireSupabase('orders');
  const orders = await loadOrdersOnce(ctx);
  if (orders.length === 0) {
    // Empty source: nothing to mirror, and NEVER a reason to touch
    // (let alone clear) the cloud copy.
    return { count: 0, detail: { total: 0, upserted: 0, skippedNewer: 0 } };
  }

  const { data: existingRows, error: readError } = await client
    .from('admin_orders')
    .select('order_code, updated_at, admin_notes, email_notified, discount_pct, original_amount_egp');
  if (readError) throw domainError('orders', 'admin_orders', readError);
  const existing = new Map(
    ((existingRows ?? []) as Record<string, unknown>[]).map((row) => [
      String(row.order_code),
      row,
    ]),
  );

  const payloads: Record<string, unknown>[] = [];
  let skippedNewer = 0;
  for (const order of orders) {
    const prev = existing.get(order.orderCode);
    const sourceChangedAt =
      parseOrderDate(order.updatedAt)?.getTime() ??
      parseOrderDate(order.createdAt)?.getTime() ??
      0;
    const prevUpdatedAt = prev ? parseOrderDate(String(prev.updated_at))?.getTime() ?? 0 : 0;
    if (prev && prevUpdatedAt > sourceChangedAt) {
      // Last-write-wins: the admin copy was touched after the source
      // order last changed — the mirror must not clobber it.
      skippedNewer += 1;
      continue;
    }
    const payload = adminOrderToRow(order);
    if (prev) {
      // Preserve admin-only fields the source order knows nothing of.
      if (payload.admin_notes == null) payload.admin_notes = prev.admin_notes ?? null;
      if (!payload.email_notified) payload.email_notified = Boolean(prev.email_notified);
      if (payload.discount_pct == null) payload.discount_pct = prev.discount_pct ?? null;
      if (payload.original_amount_egp == null) {
        payload.original_amount_egp = prev.original_amount_egp ?? null;
      }
      // created_at is set on first mirror only; never rewrite history.
      delete payload.created_at;
    }
    payloads.push(payload);
  }

  const upserted = await upsertChunks('orders', 'admin_orders', payloads, 'order_code');
  return {
    count: upserted,
    detail: { total: orders.length, upserted, skippedNewer },
  };
}

/** 2. Stores: read tenant_stores (source of truth; sync never writes it). */
async function syncStores(): Promise<DomainOutcome> {
  const client = requireSupabase('stores');
  const { data, error } = await client
    .from('tenant_stores')
    .select('subdomain, status, plan_tier, owner_email, created_at');
  if (error) throw domainError('stores', 'tenant_stores', error);
  const rows = (data ?? []) as { status: string }[];
  return {
    count: rows.length,
    detail: { active: rows.filter((r) => r.status === 'active').length },
  };
}

/** 3. Customers: rebuild from orders, merge with admin_customers. */
async function syncCustomers(ctx: SyncContext): Promise<DomainOutcome> {
  const client = requireSupabase('customers');
  const orders = await loadOrdersOnce(ctx);
  const derived = loadCustomersDerived(orders);
  if (derived.length === 0) {
    throw new DomainSkip(
      'skipped',
      'مزامنة العملاء اتخطّت: مفيش طلبات يتبني منها عملاء — بيانات العملاء في السحابة زي ما هي، مش هتتمسح.',
    );
  }
  const { data: existingRows, error } = await client.from('admin_customers').select('*');
  if (error) throw domainError('customers', 'admin_customers', error);
  const existing = ((existingRows ?? []) as unknown as AdminCustomerRow[]).map(mapAdminCustomerRow);
  const merged = mergeDerivedCustomers(existing, derived);

  const withEmail = merged.filter((c) => c.email).map(adminCustomerToRow);
  const phoneOnly = merged.filter((c) => !c.email);
  let written = await upsertChunks('customers', 'admin_customers', withEmail, 'email');
  // Phone-only customers have no unique key to upsert on: update by
  // id when known, insert when new. Never delete the rest.
  for (const customer of phoneOnly) {
    const row = adminCustomerToRow(customer);
    if (customer.id) {
      const { error: updateError } = await client
        .from('admin_customers')
        .update(row)
        .eq('id', customer.id);
      if (updateError) throw domainError('customers', 'admin_customers', updateError);
    } else {
      const { error: insertError } = await client.from('admin_customers').insert(row);
      if (insertError) throw domainError('customers', 'admin_customers', insertError);
    }
    written += 1;
  }
  return {
    count: written,
    detail: { derived: derived.length, existing: existing.length, merged: merged.length },
  };
}

/** 4. Pricing: pull admin_pricing_plans into the local cache. */
async function syncPricing(): Promise<DomainOutcome> {
  const client = requireSupabase('pricing');
  const { data, error } = await client
    .from('admin_pricing_plans')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) throw domainError('pricing', 'admin_pricing_plans', error);
  const rows = data ?? [];
  if (rows.length === 0) {
    throw new DomainSkip(
      'skipped',
      'مزامنة باقات الأسعار اتخطّت: جدول admin_pricing_plans فاضي — شغّل كود SQL (فيه الباقات الأساسية 1250/2400/مخصص) وبعدين زامِن تاني.',
    );
  }
  storageSet(PRICING_CACHE_KEY, JSON.stringify({ fetchedAt: new Date().toISOString(), plans: rows }));
  // M8: keep the public pricing registry in step with the sync.
  applyCloudPlans(rows);
  return { count: rows.length };
}

/** 5. Template overrides: pull into the local cache (admin sees hidden too). */
async function syncTemplateOverrides(): Promise<DomainOutcome> {
  const client = requireSupabase('template_overrides');
  const { data, error } = await client.from('admin_template_overrides').select('*');
  if (error) throw domainError('template_overrides', 'admin_template_overrides', error);
  const rows = data ?? [];
  // Zero-data-loss (reverse direction): an empty cloud read must not
  // wipe a non-empty local cache — a transient RLS/empty-table read
  // would otherwise erase the admin's known overrides on this device.
  const cachedOverrides = storageJson<{ overrides?: unknown[] }>(
    TEMPLATE_OVERRIDES_CACHE_KEY,
    {},
  );
  if (isEmptyOverwrite(cachedOverrides.overrides?.length ?? 0, rows.length)) {
    throw new DomainSkip(
      'skipped',
      'مزامنة تعديلات القوالب اتخطّت: الجدول السحابي فاضي والكاش المحلي فيه تعديلات — الكاش اتساب زي ما هو ومش هيتمسح.',
    );
  }
  storageSet(
    TEMPLATE_OVERRIDES_CACHE_KEY,
    JSON.stringify({ fetchedAt: new Date().toISOString(), overrides: rows }),
  );
  return { count: rows.length };
}

/** 6. Settings: pull admin_settings into the local cache as a map. */
async function syncSettings(): Promise<DomainOutcome> {
  const client = requireSupabase('settings');
  const { data, error } = await client.from('admin_settings').select('key, value, updated_at');
  if (error) throw domainError('settings', 'admin_settings', error);
  const rows = (data ?? []) as { key: string; value: unknown }[];
  // Zero-data-loss (reverse direction, same as template overrides):
  // never replace a non-empty settings cache with an empty cloud read.
  const cachedSettings = storageJson<{ settings?: Record<string, unknown> }>(
    SETTINGS_CACHE_KEY,
    {},
  );
  if (
    isEmptyOverwrite(
      Object.keys(cachedSettings.settings ?? {}).length,
      rows.length,
    )
  ) {
    throw new DomainSkip(
      'skipped',
      'مزامنة الإعدادات اتخطّت: جدول admin_settings فاضي والكاش المحلي فيه إعدادات — الكاش اتساب زي ما هو ومش هيتمسح.',
    );
  }
  const map: Record<string, unknown> = {};
  for (const row of rows) map[row.key] = row.value;
  storageSet(
    SETTINGS_CACHE_KEY,
    JSON.stringify({ fetchedAt: new Date().toISOString(), settings: map }),
  );
  return { count: rows.length };
}

/** 7. Audit + backups: counts only (rows stay server-side). */
async function syncAuditBackups(): Promise<DomainOutcome> {
  const client = requireSupabase('audit_backups');
  const audit = await client
    .from('admin_audit_logs')
    .select('*', { count: 'exact', head: true });
  if (audit.error) throw domainError('audit_backups', 'admin_audit_logs', audit.error);
  const backups = await client
    .from('admin_backups')
    .select('*', { count: 'exact', head: true });
  if (backups.error) throw domainError('audit_backups', 'admin_backups', backups.error);
  const auditLogs = audit.count ?? 0;
  const backupCount = backups.count ?? 0;
  return {
    count: auditLogs + backupCount,
    detail: { auditLogs, backups: backupCount },
  };
}

const DOMAIN_RUNNERS: Record<SyncDomain, (ctx: SyncContext) => Promise<DomainOutcome>> = {
  orders: syncOrders,
  stores: () => syncStores(),
  customers: syncCustomers,
  pricing: () => syncPricing(),
  template_overrides: () => syncTemplateOverrides(),
  settings: () => syncSettings(),
  audit_backups: () => syncAuditBackups(),
};

export const SYNC_DOMAIN_ORDER: SyncDomain[] = [
  'orders',
  'stores',
  'customers',
  'pricing',
  'template_overrides',
  'settings',
  'audit_backups',
];

// ---------------------------------------------------------------------------
// Pre-sync snapshot + last-sync bookkeeping
// ---------------------------------------------------------------------------

const SNAPSHOT_KEYS = [
  'sketch_order_client_requests',
  'sketch_tenant_stores',
  PRICING_CACHE_KEY,
  TEMPLATE_OVERRIDES_CACHE_KEY,
  SETTINGS_CACHE_KEY,
  OFFLINE_QUEUE_KEY,
  LAST_SYNC_KEY,
];

/** Snapshot local admin state before a sync. Returns false on quota. */
export function takePreSyncSnapshot(): boolean {
  const snapshot: Record<string, unknown> = { takenAt: new Date().toISOString(), keys: {} };
  const keys = snapshot.keys as Record<string, string | null>;
  for (const key of SNAPSHOT_KEYS) keys[key] = storageGet(key);
  return storageSet(PRE_SYNC_SNAPSHOT_KEY, JSON.stringify(snapshot));
}

export function getLastSyncAt(): string | null {
  return storageGet(LAST_SYNC_KEY);
}

// ---------------------------------------------------------------------------
// Offline mutation queue
// ---------------------------------------------------------------------------

export function getQueuedMutations(): QueuedMutation[] {
  const queue = storageJson<QueuedMutation[]>(OFFLINE_QUEUE_KEY, []);
  return Array.isArray(queue) ? queue : [];
}

function saveQueue(queue: QueuedMutation[]): void {
  storageSet(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
}

async function executeMutation(mutation: QueuedMutation): Promise<{ error?: { code?: string; message?: string } }> {
  if (!supabase) return { error: { message: 'Supabase not configured' } };
  // Zero-data-loss: a queued update/delete with no (or an empty)
  // match scope would hit EVERY row. Refuse to execute it — it stays
  // in the queue, visible and unexecuted, instead of wiping a table.
  // (queueMutation rejects these at enqueue time; this also covers
  // queues persisted by older builds.)
  if (
    (mutation.op === 'update' || mutation.op === 'delete') &&
    (!mutation.match || Object.keys(mutation.match).length === 0)
  ) {
    return { error: { message: 'Refused unscoped update/delete (no match)' } };
  }
  if (
    (mutation.op === 'upsert' || mutation.op === 'insert' || mutation.op === 'update') &&
    (!mutation.payload || Object.keys(mutation.payload).length === 0)
  ) {
    return { error: { message: 'Refused empty-payload mutation' } };
  }
  const table = supabase.from(mutation.table);
  switch (mutation.op) {
    case 'upsert': {
      const { error } = await table.upsert(mutation.payload ?? {}, {
        onConflict: mutation.onConflict,
      });
      return { error: error ?? undefined };
    }
    case 'insert': {
      const { error } = await table.insert(mutation.payload ?? {});
      return { error: error ?? undefined };
    }
    case 'update': {
      let query = table.update(mutation.payload ?? {});
      for (const [column, value] of Object.entries(mutation.match ?? {})) {
        query = query.eq(column, value);
      }
      const { error } = await query;
      return { error: error ?? undefined };
    }
    case 'delete': {
      let query = table.delete();
      for (const [column, value] of Object.entries(mutation.match ?? {})) {
        query = query.eq(column, value);
      }
      const { error } = await query;
      return { error: error ?? undefined };
    }
  }
}

/**
 * Flush queued mutations in order. Successes leave the queue;
 * failures stay with attempts+1. Stops early when offline/unconfigured.
 * Returns how many flushed and how many remain. Never throws.
 */
export async function flushOfflineQueue(): Promise<{ flushed: number; remaining: number }> {
  const queue = getQueuedMutations();
  if (queue.length === 0) return { flushed: 0, remaining: 0 };
  if (!isSupabaseConfigured || !supabase) return { flushed: 0, remaining: queue.length };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { flushed: 0, remaining: queue.length };
  }
  const remaining: QueuedMutation[] = [];
  let flushed = 0;
  for (const mutation of queue) {
    try {
      const { error } = await executeMutation(mutation);
      if (error) {
        remaining.push({ ...mutation, attempts: mutation.attempts + 1 });
      } else {
        flushed += 1;
      }
    } catch {
      remaining.push({ ...mutation, attempts: mutation.attempts + 1 });
    }
  }
  saveQueue(remaining);
  return { flushed, remaining: remaining.length };
}

/**
 * Queue an admin mutation for the cloud. When online it is attempted
 * immediately (via flush); offline it waits for the `online` event.
 * Returns the queued mutation, or null for an invalid empty payload
 * (an empty upsert/update must never reach the cloud).
 */
export function queueMutation(
  input: Omit<QueuedMutation, 'id' | 'queuedAt' | 'attempts'>,
): QueuedMutation | null {
  if (
    (input.op === 'upsert' || input.op === 'insert' || input.op === 'update') &&
    (!input.payload || Object.keys(input.payload).length === 0)
  ) {
    return null;
  }
  if (
    (input.op === 'update' || input.op === 'delete') &&
    (!input.match || Object.keys(input.match).length === 0)
  ) {
    // An unscoped update/delete would hit every row — refuse it.
    // (An empty match object is just as unscoped as a missing one.)
    return null;
  }
  const mutation: QueuedMutation = {
    ...input,
    id: `qm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
    attempts: 0,
  };
  saveQueue([...getQueuedMutations(), mutation]);
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    void flushOfflineQueue();
  }
  return mutation;
}

// Flush automatically when connectivity returns (registered once).
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushOfflineQueue();
  });
}

// ---------------------------------------------------------------------------
// runCloudSync
// ---------------------------------------------------------------------------

function broadcastSyncComplete(result: CloudSyncResult): void {
  try {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    channel.postMessage({
      type: 'cloud-sync-complete',
      at: result.finishedAt,
      ok: result.ok,
      partial: result.partial,
      domains: result.domains.map((d) => ({ domain: d.domain, status: d.status, count: d.count })),
    });
    channel.close();
  } catch {
    // Broadcast is best-effort; other tabs just will not auto-refresh.
  }
}

/**
 * Run the full 7-domain cloud sync. Never throws: every domain
 * reports ok/skipped/error with an Arabic message, and the result
 * carries per-domain counts + latency. `onProgress` fires
 * running -> ok/skipped/error per domain.
 */
export async function runCloudSync(
  onProgress?: (event: SyncProgressEvent) => void,
): Promise<CloudSyncResult> {
  const startedAt = new Date();
  const emit = (event: SyncProgressEvent) => {
    try {
      onProgress?.(event);
    } catch {
      // A broken progress listener must not break the sync.
    }
  };

  takePreSyncSnapshot();
  // M9: throttled 'pre_sync' backup row (max once per 6h) so a bad
  // sync always has a recent snapshot; fire-and-forget, never blocks.
  void maybePreSyncBackup();
  // Anything queued while offline goes first, so domains read fresh.
  await flushOfflineQueue();

  const ctx: SyncContext = { orders: null };
  const domains: SyncDomainResult[] = [];
  for (const domain of SYNC_DOMAIN_ORDER) {
    emit({ domain, status: 'running', count: 0 });
    const domainStart = Date.now();
    try {
      const outcome = await DOMAIN_RUNNERS[domain](ctx);
      const result: SyncDomainResult = {
        domain,
        status: 'ok',
        count: outcome.count,
        latencyMs: Date.now() - domainStart,
        detail: outcome.detail,
      };
      domains.push(result);
      emit({ domain, status: 'ok', count: result.count, latencyMs: result.latencyMs });
    } catch (err) {
      const status = err instanceof DomainSkip ? err.status : 'error';
      const errorAr =
        err instanceof Error
          ? err.message
          : `مزامنة ${SYNC_DOMAIN_LABELS_AR[domain]} فشلت بخطأ غير معروف.`;
      const result: SyncDomainResult = {
        domain,
        status,
        count: 0,
        errorAr,
        latencyMs: Date.now() - domainStart,
      };
      domains.push(result);
      emit({ domain, status, count: 0, errorAr, latencyMs: result.latencyMs });
    }
  }

  const finishedAt = new Date();
  const ok = domains.every((d) => d.status === 'ok');
  const partial = domains.some((d) => d.status === 'ok');
  const result: CloudSyncResult = {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    latencyMs: finishedAt.getTime() - startedAt.getTime(),
    domains,
    ok,
    partial,
  };

  if (partial) storageSet(LAST_SYNC_KEY, result.finishedAt);
  broadcastSyncComplete(result);

  // Audit attempt — graceful: a missing audit table just returns false.
  const summaryAr = ok
    ? `مزامنة سحابية كاملة نجحت (${domains.map((d) => `${SYNC_DOMAIN_LABELS_AR[d.domain]}: ${d.count}`).join('، ')})`
    : `مزامنة سحابية ${partial ? 'جزئية' : 'فشلت'} — ${domains
        .filter((d) => d.status !== 'ok')
        .map((d) => SYNC_DOMAIN_LABELS_AR[d.domain])
        .join('، ')} محتاجة مراجعة`;
  void logAdminAction('CLOUD_SYNC_COMPLETED', 'cloud_sync', summaryAr, {
    ok,
    partial,
    latencyMs: result.latencyMs,
    domains: domains.map((d) => ({ domain: d.domain, status: d.status, count: d.count })),
  });

  return result;
}
