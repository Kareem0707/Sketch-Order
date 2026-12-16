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
import { queryOwnerTenantStores } from '../tenantStoreReads';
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
import { safeLocalSet, safeJsonParse } from '../safe';
import { fetchAllPaginated, mayReplaceWithRead } from '../paginated';
import { withCrossTabLock } from '../crossTabLock';

export const PRE_SYNC_SNAPSHOT_KEY = 'sketch_admin_presync_snapshot';
export const LAST_SYNC_KEY = 'sketch_admin_last_sync_at';
export const OFFLINE_QUEUE_KEY = 'sketch_admin_offline_queue';
export const DEAD_LETTER_QUEUE_KEY = 'sketch_admin_dead_letter_queue';
export const QUEUE_MAX_ATTEMPTS = 8;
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
    safeLocalSet(key, value);
    return true;
  } catch {
    return false;
  }
}

function storageJson<T>(key: string, fallback: T): T {
  const raw = storageGet(key);
  if (!raw) return fallback;
  try {
    const parsed = safeJsonParse<unknown>(raw, null);
    if (Array.isArray(fallback)) return (Array.isArray(parsed) ? parsed : fallback) as T;
    if (fallback && typeof fallback === 'object') return (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback) as T;
    return (parsed ?? fallback) as T;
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

  const existingRead = await fetchAllPaginated<Record<string, unknown>>((from, to, signal) =>
    client
      .from('admin_orders')
      .select('id, order_code, updated_at, admin_notes, email_notified, discount_pct, original_amount_egp')
      .order('id', { ascending: true })
      .range(from, to)
      .abortSignal(signal),
  );
  if (!existingRead.complete) {
    // Partial read: mirroring blind could clobber admin-only fields
    // on rows we failed to see. Skip loudly instead.
    throw domainError('orders', 'admin_orders', existingRead.error ?? { message: 'قراءة جزئية' });
  }
  const existing = new Map(
    existingRead.rows.map((row) => [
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
  requireSupabase('stores');
  // SEC-18: owner_email is owner-view-only after Wave 0 (admin sees
  // every store through the view); base-table fallback pre-SQL.
  const read = await fetchAllPaginated<{ status: string }>(async (from, to) => {
    const { data, error } = await queryOwnerTenantStores(
      (q) => q.order('subdomain', { ascending: true }).range(from, to),
      {
        columns: 'subdomain,status,plan_tier,owner_email,created_at',
        coreColumns: 'subdomain,status,plan_tier,owner_email,created_at',
      },
    );
    return { data: (data ?? null) as { status: string }[] | null, error };
  });
  if (!read.complete) throw domainError('stores', 'tenant_stores', read.error ?? { message: 'قراءة جزئية' });
  const rows = read.rows;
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
  const existingRead = await fetchAllPaginated<AdminCustomerRow>((from, to, signal) =>
    client.from('admin_customers').select('*').order('id', { ascending: true }).range(from, to).abortSignal(signal),
  );
  if (!existingRead.complete) {
    throw domainError('customers', 'admin_customers', existingRead.error ?? { message: 'قراءة جزئية' });
  }
  const existing = existingRead.rows.map(mapAdminCustomerRow);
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
  const read = await fetchAllPaginated<Record<string, unknown>>((from, to, signal) =>
    client.from('admin_pricing_plans').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }).range(from, to).abortSignal(signal),
  );
  if (!read.complete) throw domainError('pricing', 'admin_pricing_plans', read.error ?? { message: 'قراءة جزئية' });
  const rows = read.rows;
  const cachedPlans = storageJson<{ plans?: unknown[] }>(PRICING_CACHE_KEY, {});
  if (!mayReplaceWithRead(cachedPlans.plans?.length ?? 0, rows.length, read.complete)) {
    throw new DomainSkip('skipped', 'مزامنة باقات الأسعار اتخطّت: قراءة جزئية أصغر من الكاش — الكاش اتساب زي ما هو.');
  }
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
  const read = await fetchAllPaginated<Record<string, unknown>>((from, to, signal) =>
    client.from('admin_template_overrides').select('*').order('template_slug', { ascending: true }).range(from, to).abortSignal(signal),
  );
  if (!read.complete && read.rows.length === 0) {
    throw domainError('template_overrides', 'admin_template_overrides', read.error ?? { message: 'قراءة جزئية' });
  }
  const rows = read.rows;
  // Zero-data-loss (reverse direction): an empty cloud read must not
  // wipe a non-empty local cache — a transient RLS/empty-table read
  // would otherwise erase the admin's known overrides on this device.
  const cachedOverrides = storageJson<{ overrides?: unknown[] }>(
    TEMPLATE_OVERRIDES_CACHE_KEY,
    {},
  );
  if (
    isEmptyOverwrite(cachedOverrides.overrides?.length ?? 0, rows.length) ||
    !mayReplaceWithRead(cachedOverrides.overrides?.length ?? 0, rows.length, read.complete)
  ) {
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
  const read = await fetchAllPaginated<{ key: string; value: unknown }>((from, to, signal) =>
    client.from('admin_settings').select('key, value, updated_at').order('key', { ascending: true }).range(from, to).abortSignal(signal),
  );
  if (!read.complete && read.rows.length === 0) {
    throw domainError('settings', 'admin_settings', read.error ?? { message: 'قراءة جزئية' });
  }
  const rows = read.rows;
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
    ) ||
    !mayReplaceWithRead(
      Object.keys(cachedSettings.settings ?? {}).length,
      rows.length,
      read.complete,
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

export function getDeadLetterMutations(): QueuedMutation[] {
  const queue = storageJson<QueuedMutation[]>(DEAD_LETTER_QUEUE_KEY, []);
  return Array.isArray(queue) ? queue : [];
}

function saveQueue(queue: QueuedMutation[]): void {
  storageSet(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
}

function saveDeadLetters(queue: QueuedMutation[]): void {
  storageSet(DEAD_LETTER_QUEUE_KEY, JSON.stringify(queue.slice(-100)));
}

/** Stable idempotency key from the mutation's identity + payload. */
export function mutationIdempotencyKey(
  input: Pick<QueuedMutation, 'table' | 'op' | 'payload' | 'onConflict' | 'match'>,
): string {
  const stable = (v: unknown): string => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
    const rec = v as Record<string, unknown>;
    return `{${Object.keys(rec).sort().map((k) => `${JSON.stringify(k)}:${stable(rec[k])}`).join(',')}}`;
  };
  const raw = stable({
    table: input.table,
    op: input.op,
    onConflict: input.onConflict ?? null,
    match: input.match ?? null,
    payload: input.payload ?? null,
  });
  let hash = 5381;
  for (let i = 0; i < raw.length; i += 1) hash = ((hash << 5) + hash + raw.charCodeAt(i)) >>> 0;
  return `qm-${input.table}-${input.op}-${hash.toString(36)}-${raw.length}`;
}

/** Exponential backoff: 30s, 1m, 2m … capped at 30m, + jitter. */
export function queueBackoffMs(attempts: number): number {
  const base = Math.min(30 * 60 * 1000, 30 * 1000 * 2 ** Math.max(0, attempts - 1));
  return base + Math.floor(Math.random() * 5000);
}

async function executeMutation(mutation: QueuedMutation): Promise<{ error?: { code?: string; message?: string } }> {
  if (!supabase) return { error: { message: 'Supabase not configured' } };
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
      // Idempotent replay: a duplicate-key means an earlier attempt
      // already landed this row — that is success, not a retry loop.
      if (error?.code === '23505') return {};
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

let flushInFlight: Promise<{ flushed: number; remaining: number; deadLettered: number }> | null =
  null;

const QUEUE_LOCK_NAME = 'sketch-admin-offline-queue';

/**
 * CODE-26/MT-3: flush is mutex-guarded per tab AND cross-tab
 * (Web Locks; localStorage-lease fallback) — two admin tabs can no
 * longer double-flush, resurrect, or drop each other's mutations.
 * Respects per-mutation backoff, moves exhausted mutations to the
 * visible dead-letter list, merges mutations enqueued mid-flush.
 * Never throws.
 */
export function flushOfflineQueue(): Promise<{
  flushed: number;
  remaining: number;
  deadLettered: number;
}> {
  if (flushInFlight) return flushInFlight;
  flushInFlight = withCrossTabLock(QUEUE_LOCK_NAME, () => flushOfflineQueueLocked()).finally(
    () => {
      flushInFlight = null;
    },
  );
  return flushInFlight;
}

async function flushOfflineQueueLocked(): Promise<{
  flushed: number;
  remaining: number;
  deadLettered: number;
}> {
    try {
      const queue = getQueuedMutations();
      if (queue.length === 0) return { flushed: 0, remaining: 0, deadLettered: 0 };
      if (!isSupabaseConfigured || !supabase) {
        return { flushed: 0, remaining: queue.length, deadLettered: 0 };
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { flushed: 0, remaining: queue.length, deadLettered: 0 };
      }
      const now = Date.now();
      const remaining: QueuedMutation[] = [];
      const dead: QueuedMutation[] = [];
      let flushed = 0;
      for (const mutation of queue) {
        const dueAt = mutation.nextAttemptAt ? Date.parse(mutation.nextAttemptAt) : 0;
        if (Number.isFinite(dueAt) && dueAt > now) {
          remaining.push(mutation);
          continue;
        }
        let error: { code?: string; message?: string } | undefined;
        try {
          ({ error } = await executeMutation(mutation));
        } catch (err) {
          error = { message: err instanceof Error ? err.message : 'flush failed' };
        }
        if (!error) {
          flushed += 1;
          continue;
        }
        const attempts = mutation.attempts + 1;
        const failed: QueuedMutation = {
          ...mutation,
          attempts,
          lastError: error.message ?? error.code ?? 'خطأ غير معروف',
        };
        if (attempts >= QUEUE_MAX_ATTEMPTS) {
          dead.push({ ...failed, deadLetterAt: new Date().toISOString() });
        } else {
          remaining.push({
            ...failed,
            nextAttemptAt: new Date(Date.now() + queueBackoffMs(attempts)).toISOString(),
          });
        }
      }
      // Merge anything enqueued while we were flushing (by id) —
      // the old saveQueue(remaining) silently lost those mutations.
      const seenIds = new Set(queue.map((m) => m.id));
      const enqueuedDuring = getQueuedMutations().filter((m) => !seenIds.has(m.id));
      const finalQueue = [...remaining, ...enqueuedDuring];
      saveQueue(finalQueue);
      if (dead.length) saveDeadLetters([...getDeadLetterMutations(), ...dead]);
      return { flushed, remaining: finalQueue.length, deadLettered: dead.length };
    } catch {
      return { flushed: 0, remaining: getQueuedMutations().length, deadLettered: 0 };
    }
}

/** Move a dead-letter mutation back to the live queue (attempts
 *  reset). MT-3: read-modify-write + flush under the cross-tab lock. */
export function retryDeadLetter(id: string): Promise<boolean> {
  return withCrossTabLock(QUEUE_LOCK_NAME, async () => {
    const dead = getDeadLetterMutations();
    const target = dead.find((m) => m.id === id);
    if (!target) return false;
    saveDeadLetters(dead.filter((m) => m.id !== id));
    const revived: QueuedMutation = {
      ...target,
      attempts: 0,
      nextAttemptAt: undefined,
      deadLetterAt: undefined,
    };
    saveQueue([...getQueuedMutations(), revived]);
    await flushOfflineQueueLocked();
    return true;
  });
}

export function discardDeadLetter(id: string): Promise<boolean> {
  return withCrossTabLock(QUEUE_LOCK_NAME, async () => {
    const dead = getDeadLetterMutations();
    if (!dead.some((m) => m.id === id)) return false;
    saveDeadLetters(dead.filter((m) => m.id !== id));
    return true;
  });
}

/**
 * Queue an admin mutation for the cloud. When online it is attempted
 * immediately (via flush); offline it waits for the `online` event.
 * Returns the queued mutation, or null for an invalid empty payload
 * (an empty upsert/update must never reach the cloud).
 */
export async function queueMutation(
  input: Omit<QueuedMutation, 'id' | 'queuedAt' | 'attempts'>,
): Promise<QueuedMutation | null> {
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
  const idempotencyKey = input.idempotencyKey ?? mutationIdempotencyKey(input);
  const mutation: QueuedMutation = {
    ...input,
    id: `qm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    idempotencyKey,
    queuedAt: new Date().toISOString(),
    attempts: 0,
  };
  // MT-3: enqueue + immediate flush under ONE cross-tab lock
  // acquisition (nested same-name Web Locks would deadlock).
  await withCrossTabLock(QUEUE_LOCK_NAME, async () => {
    // Idempotent enqueue: same key replaces the pending copy.
    const existing = getQueuedMutations().filter(
      (m) => (m.idempotencyKey ?? mutationIdempotencyKey(m)) !== idempotencyKey,
    );
    saveQueue([...existing, mutation]);
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      await flushOfflineQueueLocked();
    }
  });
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

export interface SyncCompleteMessage {
  type: 'cloud-sync-complete';
  at: string;
  ok: boolean;
  partial: boolean;
  domains: { domain: string; status: string; count: number }[];
}

/**
 * MT-4: subscribe to sync completions from OTHER admin tabs
 * (BroadcastChannel never fires in the sending tab). Returns an
 * unsubscribe function.
 */
export function subscribeSyncComplete(
  callback: (message: SyncCompleteMessage) => void,
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  const handler = (event: MessageEvent) => {
    const data = event.data as Partial<SyncCompleteMessage> | null;
    if (!data || data.type !== 'cloud-sync-complete') return;
    callback({
      type: 'cloud-sync-complete',
      at: typeof data.at === 'string' ? data.at : '',
      ok: Boolean(data.ok),
      partial: Boolean(data.partial),
      domains: Array.isArray(data.domains) ? data.domains : [],
    });
  };
  channel.addEventListener('message', handler);
  return () => {
    channel.removeEventListener('message', handler);
    channel.close();
  };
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
