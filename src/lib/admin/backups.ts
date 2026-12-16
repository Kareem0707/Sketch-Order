// Sketch Order — Admin OS M9 backups (2026-12-13).
//
// A backup is one JSON snapshot, schemaVersion '2.0':
//   { schemaVersion, createdAt, label, trigger,
//     orders, customers, stores, pricingPlans, promoCodes,
//     templateOverrides, settings, counts }
// orders are the raw ClientOrderRequest records (so a restore feeds
// the exact order flow back), stores are TenantStoreAccount records,
// pricingPlans are the PUBLISHED plans only (nothing published =
// defaults live, an empty list restores to "no publish" as far as the
// registry allows), settings is the admin_settings key->value map.
//
// Persistence: admin_backups row (snapshot_data JSONB + size_bytes +
// tables_summary counts) when the schema exists; otherwise a capped
// localStorage mirror. The UI always offers an instant JSON download
// on create, so a backup exists as a file even pre-SQL.
//
// Restore contract (honest, no fake wipe): local registries are
// replaced exactly; cloud writes are upserts (orders -> admin_orders,
// customers -> admin_customers, stores -> tenant_stores, settings ->
// admin_settings, plans/promos/overrides via their registries).
// Promos/overrides absent from the snapshot are deleted/reset (true
// restore); orders/customers/stores/plans absent from the snapshot
// are NOT mass-deleted from the cloud — the safety modal says so.
// The caller takes an automatic pre-restore backup first.
import { supabase, isSupabaseConfigured } from '../supabase';
import type { ClientOrderRequest, TenantStoreAccount } from '../../types';
import {
  adminCustomerToRow,
  adminOrderToRow,
  mapLocalOrder,
} from './adminData';
import type {
  AdminBackupTrigger,
  AdminCustomer,
  AdminOrder,
} from './adminTypes';
import { loadCustomers, readLocalCustomers, replaceLocalCustomers } from './customers';
import { logAdminAction } from './auditLog';
import {
  deletePromo,
  getPricingState,
  loadPlansForAdmin,
  loadPromosForAdmin,
  publishPlan,
  sanitizePlan,
  sanitizePromo,
  savePromo,
  type PromoCode,
  type PublishedPlan,
} from '../pricingPlans';
import {
  fetchTemplateOverrides,
  getTemplateOverrides,
  publishTemplateOverride,
  resetTemplateOverride,
  sanitizeOverrideConfig,
  type TemplateOverride,
} from '../templateOverrides';
import {
  readLocalNotificationSettings,
  writeLocalNotificationSettings,
} from '../adminOrderNotify';
import { saveTenantStore, saveWebsiteOrdersLocal } from '../storePersistence';
import {
  BUILD_VERSION,
  markBuildVersionSeen,
  upgradeSnapshotState,
} from '../dataLossGuards';
import { safeLocalSet, safeJsonParse } from '../safe';
import { fetchAllPaginated } from '../paginated';

export const BACKUP_SCHEMA_VERSION = '2.2';
export const BACKUPS_STORAGE_KEY = 'sketch_admin_backups_v1';
const LOCAL_BACKUP_CAP = 10;
// cloudSyncEngine.SETTINGS_CACHE_KEY (literal to avoid an import cycle:
// the sync engine calls maybePreSyncBackup from here).
const SETTINGS_CACHE_KEY = 'sketch_admin_settings_cache';
const LAST_PRESYNC_BACKUP_KEY = 'sketch_admin_last_presync_backup_at';
const PRESYNC_BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface BackupCounts {
  orders: number;
  customers: number;
  stores: number;
  pricingPlans: number;
  promoCodes: number;
  templateOverrides: number;
  settings: number;
  supportConversations: number;
  supportMessages: number;
  rawTables: number;
  /** Wave 4: tables/buckets that failed to read (partial backup). */
  partialErrors: number;
  storageObjects: number;
  storeReferrals: number;
  merchantReferrals: number;
  referralTemplateClaims: number;
}

export interface BackupPartialError {
  /** Table name, or `storage:<bucket>` for the storage manifest. */
  table: string;
  code: string;
  message: string;
}

export interface StorageManifestEntry {
  bucket: string;
  path: string;
  size: number | null;
  updatedAt: string | null;
  contentType: string | null;
}

export interface AdminBackupSnapshot {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  createdAt: string;
  label: string | null;
  trigger: AdminBackupTrigger;
  orders: ClientOrderRequest[];
  customers: AdminCustomer[];
  stores: TenantStoreAccount[];
  pricingPlans: PublishedPlan[];
  promoCodes: PromoCode[];
  templateOverrides: TemplateOverride[];
  settings: Record<string, unknown>;
  /** Raw rows of EVERY platform table (except admin_backups
   *  itself) — support chats, website_orders, user_profiles,
   *  likes, quotes, audit, merchant OS… admin_credentials
   *  password hash is redacted. */
  rawTables: Record<string, Record<string, unknown>[]>;
  /** FLOW-55: per-table read failures. Non-empty = PARTIAL backup —
   *  an empty table in rawTables may mean "read failed", never
   *  silently presented as "table was empty". */
  partial_error: BackupPartialError[];
  /** Storage objects manifest (receipts/support buckets): path +
   *  size + timestamps. Object BYTES stay in storage; the manifest
   *  proves what existed and drives re-link verification. */
  storageManifest: StorageManifestEntry[];
  completeness: 'complete' | 'partial';
  counts: BackupCounts;
}

export interface BackupEntry {
  id: string;
  label: string | null;
  triggerType: AdminBackupTrigger;
  sizeBytes: number | null;
  counts: BackupCounts | null;
  createdBy: string | null;
  createdAt: string | null;
  source: 'cloud' | 'local';
}

export const BACKUP_TRIGGER_LABELS_AR: Record<AdminBackupTrigger, string> = {
  manual: 'يدوية',
  auto: 'تلقائية',
  pre_sync: 'قبل المزامنة',
  pre_restore: 'قبل الاستعادة',
  auto_upgrade_guard: 'قبل الترقية (حماية تلقائية)',
};

export const BACKUP_DOMAIN_LABELS_AR: Record<keyof BackupCounts, string> = {
  orders: 'طلبات',
  customers: 'عملاء',
  stores: 'متاجر',
  pricingPlans: 'باقات أسعار',
  promoCodes: 'أكواد خصم',
  templateOverrides: 'تعديلات قوالب',
  settings: 'إعدادات',
  supportConversations: 'محادثات دعم',
  supportMessages: 'رسائل دعم',
  rawTables: 'صفوف كل الجداول',
  partialErrors: 'أخطاء قراءة جزئية',
  storageObjects: 'ملفات التخزين',
  storeReferrals: 'إحالات المتاجر',
  merchantReferrals: 'إحالات التجار',
  referralTemplateClaims: 'مطالبات قوالب الإحالة',
};

// ---------------------------------------------------------------------------
// Pure snapshot build / validate (fixture-tested)
// ---------------------------------------------------------------------------

export interface SnapshotInput {
  orders: ClientOrderRequest[];
  customers: AdminCustomer[];
  stores: TenantStoreAccount[];
  pricingPlans: PublishedPlan[];
  promoCodes: PromoCode[];
  templateOverrides: TemplateOverride[];
  settings: Record<string, unknown>;
  rawTables?: Record<string, Record<string, unknown>[]>;
  partial_error?: BackupPartialError[];
  storageManifest?: StorageManifestEntry[];
  label?: string | null;
  trigger?: AdminBackupTrigger;
  createdAt?: string;
}

export function snapshotCounts(snapshot: Omit<AdminBackupSnapshot, 'counts'>): BackupCounts {
  return {
    orders: snapshot.orders.length,
    customers: snapshot.customers.length,
    stores: snapshot.stores.length,
    pricingPlans: snapshot.pricingPlans.length,
    promoCodes: snapshot.promoCodes.length,
    templateOverrides: snapshot.templateOverrides.length,
    settings: Object.keys(snapshot.settings).length,
    supportConversations: snapshot.rawTables.support_conversations?.length ?? 0,
    supportMessages: snapshot.rawTables.support_messages?.length ?? 0,
    rawTables: Object.values(snapshot.rawTables).reduce((n, rows) => n + rows.length, 0),
    partialErrors: snapshot.partial_error.length,
    storageObjects: snapshot.storageManifest.length,
    storeReferrals: snapshot.rawTables.store_referrals?.length ?? 0,
    merchantReferrals: snapshot.rawTables.merchant_referrals?.length ?? 0,
    referralTemplateClaims: snapshot.rawTables.referral_template_claims?.length ?? 0,
  };
}

export function buildSnapshot(input: SnapshotInput): AdminBackupSnapshot {
  const base = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    createdAt: input.createdAt ?? new Date().toISOString(),
    label: input.label ?? null,
    trigger: input.trigger ?? 'manual',
    orders: input.orders,
    customers: input.customers,
    stores: input.stores,
    pricingPlans: input.pricingPlans,
    promoCodes: input.promoCodes,
    templateOverrides: input.templateOverrides,
    settings: input.settings,
    rawTables: input.rawTables ?? {},
    partial_error: input.partial_error ?? [],
    storageManifest: input.storageManifest ?? [],
    completeness: (input.partial_error?.length ? 'partial' : 'complete') as
      | 'complete'
      | 'partial',
  } satisfies Omit<AdminBackupSnapshot, 'counts'>;
  return { ...base, counts: snapshotCounts(base) };
}

export function snapshotSizeBytes(snapshot: AdminBackupSnapshot): number {
  return new TextEncoder().encode(JSON.stringify(snapshot)).length;
}

export function backupFileName(snapshot: AdminBackupSnapshot): string {
  const stamp = snapshot.createdAt.replace(/[:.]/g, '-').slice(0, 19);
  return `sketch-order-backup-${stamp}.json`;
}

const REQUIRED_ARRAY_KEYS = [
  'orders',
  'customers',
  'stores',
  'pricingPlans',
  'promoCodes',
  'templateOverrides',
] as const;

export type ValidateBackupResult =
  | { ok: true; snapshot: AdminBackupSnapshot }
  | { ok: false; errorAr: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validate an imported backup file. Rejects (Arabic error) anything
 * that is not a schemaVersion '2.0' snapshot with every required key;
 * sanitises plan/promo/override entries through their registries'
 * sanitisers and drops malformed order/customer/store records.
 */
export function validateBackupSnapshot(raw: unknown): ValidateBackupResult {
  if (!isRecord(raw)) {
    return { ok: false, errorAr: 'الملف مش نسخة احتياطية صالحة — لازم يكون ملف JSON صادر من لوحة الأدمن.' };
  }
  if (![BACKUP_SCHEMA_VERSION, '2.1', '2.0'].includes(String(raw.schemaVersion))) {
    return {
      ok: false,
      errorAr: `إصدار النسخة الاحتياطية مش مدعوم (${String(raw.schemaVersion ?? 'غير معروف')}) — المطلوب schemaVersion ${BACKUP_SCHEMA_VERSION}.`,
    };
  }
  for (const key of REQUIRED_ARRAY_KEYS) {
    if (!Array.isArray(raw[key])) {
      return { ok: false, errorAr: `النسخة الاحتياطية ناقصة: مفتاح ${key} مش موجود أو مش قائمة.` };
    }
  }
  if (!isRecord(raw.settings)) {
    return { ok: false, errorAr: 'النسخة الاحتياطية ناقصة: مفتاح settings مش موجود أو مش كائن.' };
  }
  const orders = (raw.orders as unknown[]).filter(
    (o): o is ClientOrderRequest =>
      isRecord(o) && typeof o.id === 'string' && typeof o.clientName === 'string',
  );
  const customers = (raw.customers as unknown[]).filter(
    (c): c is AdminCustomer => isRecord(c) && typeof c.fullName === 'string',
  );
  const stores = (raw.stores as unknown[]).filter(
    (s): s is TenantStoreAccount =>
      isRecord(s) && typeof s.subdomain === 'string' && isRecord(s.storeConfig),
  );
  const pricingPlans = (raw.pricingPlans as unknown[])
    .map(sanitizePlan)
    .filter((p): p is PublishedPlan => p !== null);
  const promoCodes = (raw.promoCodes as unknown[])
    .map(sanitizePromo)
    .filter((p): p is PromoCode => p !== null);
  const templateOverrides = (raw.templateOverrides as unknown[])
    .filter(isRecord)
    .filter((o) => typeof o.templateSlug === 'string')
    .map(
      (o): TemplateOverride => ({
        templateSlug: o.templateSlug as string,
        displayOrder: typeof o.displayOrder === 'number' ? o.displayOrder : null,
        isVisible: o.isVisible !== false,
        isFeatured: Boolean(o.isFeatured),
        customNicheAr: typeof o.customNicheAr === 'string' ? o.customNicheAr : null,
        layoutConfig: sanitizeOverrideConfig(o.layoutConfig),
        updatedBy: typeof o.updatedBy === 'string' ? o.updatedBy : null,
        updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : null,
        source: 'local',
      }),
    );
  const trigger: AdminBackupTrigger =
    raw.trigger === 'auto' ||
    raw.trigger === 'pre_sync' ||
    raw.trigger === 'pre_restore' ||
    raw.trigger === 'auto_upgrade_guard'
      ? raw.trigger
      : 'manual';
  const partial_error: BackupPartialError[] = Array.isArray(raw.partial_error)
    ? raw.partial_error.filter(isRecord).map((e) => ({
        table: typeof e.table === 'string' ? e.table : 'unknown',
        code: typeof e.code === 'string' ? e.code : 'error',
        message: typeof e.message === 'string' ? e.message : '',
      }))
    : [];
  const storageManifest: StorageManifestEntry[] = Array.isArray(raw.storageManifest)
    ? raw.storageManifest.filter(isRecord).map((e) => ({
        bucket: typeof e.bucket === 'string' ? e.bucket : '',
        path: typeof e.path === 'string' ? e.path : '',
        size: typeof e.size === 'number' && Number.isFinite(e.size) ? e.size : null,
        updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : null,
        contentType: typeof e.contentType === 'string' ? e.contentType : null,
      })).filter((e) => e.bucket && e.path)
    : [];
  const snapshot = buildSnapshot({
    orders,
    customers,
    stores,
    pricingPlans,
    promoCodes,
    templateOverrides,
    settings: raw.settings,
    rawTables: isRecord(raw.rawTables)
      ? Object.fromEntries(
          Object.entries(raw.rawTables).filter(
            (e): e is [string, Record<string, unknown>[]] =>
              Array.isArray(e[1]) && e[1].every(isRecord),
          ),
        )
      : {},
    partial_error,
    storageManifest,
    label: typeof raw.label === 'string' ? raw.label : null,
    trigger,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  });
  return { ok: true, snapshot };
}

// ---------------------------------------------------------------------------
// Collect current state
// ---------------------------------------------------------------------------

function storageJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    const parsed = safeJsonParse<unknown>(raw, null);
    if (Array.isArray(fallback)) return (Array.isArray(parsed) ? parsed : fallback) as T;
    if (fallback && typeof fallback === 'object') return (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback) as T;
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

async function collectSettings(): Promise<Record<string, unknown>> {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.from('admin_settings').select('key, value');
      if (!error && data && data.length > 0) {
        const map: Record<string, unknown> = {};
        for (const row of data as { key: string; value: unknown }[]) map[row.key] = row.key === 'admin_credentials' ? { redacted: true } : row.value;
        return map;
      }
    } catch {
      // Pre-SQL: local settings below.
    }
  }
  const cached = storageJson<{ settings?: Record<string, unknown> }>(SETTINGS_CACHE_KEY, {});
  if (cached.settings && Object.keys(cached.settings).length > 0) return cached.settings;
  const local = readLocalNotificationSettings();
  return {
    notification_email: local.email,
    auto_notify_admin_email: local.autoNotify,
  };
}


/** Every platform table except admin_backups (no recursion).
 *  Wave 4 (FLOW-55): referral tables + promo redemptions +
 *  inventory ledger + rate limits included — a backup that omits
 *  referral credit state is not a backup of everything. */
export const BACKUP_RAW_TABLES = [
  'website_orders','tenant_stores','tenant_orders','admin_orders',
  'admin_customers','admin_pricing_plans','admin_promo_codes',
  'admin_template_overrides','admin_settings','admin_custom_quotes',
  'plan_upgrade_requests',
  'admin_audit_logs','support_conversations','support_messages',
  'user_profiles','user_state','template_likes_stats',
  'template_like_events','store_products','store_categories',
  'store_orders','inventory_logs','inventory_ledger','store_expenses',
  'store_referrals','merchant_referrals','referral_template_claims',
  'promo_redemptions','api_rate_limits',
] as const;

export const BACKUP_STORAGE_BUCKETS = [
  'receipts',
  'order-receipts',
  'support-attachments',
] as const;

const RAW_CONFLICT_KEYS: Record<string, string> = {
  admin_settings: 'key', admin_promo_codes: 'code',
  admin_template_overrides: 'template_slug', user_profiles: 'email',
  user_state: 'email', template_likes_stats: 'template_slug',
  tenant_stores: 'subdomain', admin_orders: 'order_code',
  plan_upgrade_requests: 'request_code',
  admin_customers: 'email',
  store_referrals: 'referred_slug',
  merchant_referrals: 'referred_slug',
  referral_template_claims: 'owner_email',
};

interface CollectRawResult {
  rawTables: Record<string, Record<string, unknown>[]>;
  partial_error: BackupPartialError[];
  storageManifest: StorageManifestEntry[];
}

async function collectRawTables(): Promise<CollectRawResult> {
  const out: Record<string, Record<string, unknown>[]> = {};
  const partial_error: BackupPartialError[] = [];
  if (!isSupabaseConfigured || !supabase) {
    return {
      rawTables: out,
      partial_error: [{ table: '*', code: 'not_configured', message: 'Supabase مش متوصّل — النسخة محلية بس.' }],
      storageManifest: [],
    };
  }
  const client = supabase;
  await Promise.all(BACKUP_RAW_TABLES.map(async (table) => {
    // SEC-18: tenant_stores full rows (owner_email included) are
    // readable only through owner_tenant_stores after Wave 0.
    let source: string = table === 'tenant_stores' ? 'owner_tenant_stores' : table;
    let result = await fetchAllPaginated<Record<string, unknown>>((from, to) =>
      client.from(source).select('*').range(from, to),
    );
    if (!result.complete && source === 'owner_tenant_stores' && result.rows.length === 0) {
      source = 'tenant_stores';
      result = await fetchAllPaginated<Record<string, unknown>>((from, to) =>
        client.from(source).select('*').range(from, to),
      );
    }
    const rows = result.rows;
    if (!result.complete) {
      // FLOW-55: NEVER silent — a failed table is named, with the
      // exact code/message, and the snapshot is marked partial.
      partial_error.push({
        table,
        code: result.error?.code ?? 'read_failed',
        message: result.error?.message ?? 'قراءة الجدول فشلت',
      });
    }
    if (table === 'admin_settings') {
      for (const row of rows) {
        if (row.key === 'admin_credentials') row.value = { redacted: true };
      }
    }
    out[table] = rows;
  }));

  // Storage manifest: BFS list of every private bucket. Listing
  // failures are partial errors too (manifest may be incomplete).
  const storageManifest: StorageManifestEntry[] = [];
  for (const bucket of BACKUP_STORAGE_BUCKETS) {
    const queue: string[] = [''];
    let guard = 0;
    while (queue.length && guard < 500) {
      guard += 1;
      const prefix = queue.shift() as string;
      let listed: { name: string; id: string | null; updated_at?: string | null; metadata?: Record<string, unknown> | null }[] = [];
      let listError: { message?: string } | null = null;
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await client.storage
          .from(bucket)
          .list(prefix, { limit: 1000, offset });
        if (error) { listError = error; break; }
        const page = (data ?? []) as typeof listed;
        listed.push(...page);
        if (page.length < 1000) break;
      }
      if (listError) {
        partial_error.push({
          table: `storage:${bucket}${prefix ? `/${prefix}` : ''}`,
          code: 'storage_list_failed',
          message: listError.message ?? 'قائمة ملفات التخزين فشلت',
        });
        continue;
      }
      for (const entry of listed) {
        const path = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (!entry.id) {
          queue.push(path); // folder placeholder
        } else {
          const meta = entry.metadata ?? {};
          storageManifest.push({
            bucket,
            path,
            size: typeof meta.size === 'number' ? meta.size : null,
            updatedAt: entry.updated_at ?? null,
            contentType: typeof meta.mimetype === 'string' ? meta.mimetype : null,
          });
        }
      }
    }
  }
  partial_error.sort((a, b) => a.table.localeCompare(b.table));
  return { rawTables: out, partial_error, storageManifest };
}

export interface CollectInput {
  orders?: ClientOrderRequest[];
  adminOrders?: AdminOrder[];
  stores?: Record<string, TenantStoreAccount>;
  label?: string | null;
  trigger?: AdminBackupTrigger;
}

/** Gather every domain from cloud registries + local mirrors. */
export async function collectSnapshot(input: CollectInput = {}): Promise<AdminBackupSnapshot> {
  const orders =
    input.orders ?? storageJson<ClientOrderRequest[]>('sketch_order_client_requests', []);
  const storesRecord =
    input.stores ?? storageJson<Record<string, TenantStoreAccount>>('sketch_tenant_stores', {});
  const customers = input.adminOrders
    ? (await loadCustomers(input.adminOrders)).customers
    : readLocalCustomers();
  // Registries: cloud refresh attempts are graceful; local mirrors win
  // on failure, so the snapshot is whatever the admin currently sees.
  await loadPlansForAdmin().catch(() => undefined);
  const { promos } = await loadPromosForAdmin().catch(() => ({
    promos: getPricingState().promos,
  }));
  await fetchTemplateOverrides().catch(() => undefined);
  const settings = await collectSettings();
  const { rawTables, partial_error, storageManifest } = await collectRawTables();
  return buildSnapshot({
    orders,
    customers,
    stores: Object.values(storesRecord),
    pricingPlans: Object.values(getPricingState().plans).filter(
      (p): p is PublishedPlan => Boolean(p),
    ),
    promoCodes: promos,
    templateOverrides: [...getTemplateOverrides().values()],
    settings,
    rawTables,
    partial_error,
    storageManifest,
    label: input.label ?? null,
    trigger: input.trigger ?? 'manual',
  });
}

// ---------------------------------------------------------------------------
// Local mirror + cloud persistence
// ---------------------------------------------------------------------------

interface LocalBackupRecord {
  entry: BackupEntry;
  snapshot: AdminBackupSnapshot;
}

function readLocalBackups(): LocalBackupRecord[] {
  const parsed = storageJson<unknown>(BACKUPS_STORAGE_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (r): r is LocalBackupRecord =>
      isRecord(r) && isRecord(r.entry) && isRecord(r.snapshot),
  );
}

function writeLocalBackups(records: LocalBackupRecord[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    safeLocalSet(BACKUPS_STORAGE_KEY, JSON.stringify(records.slice(0, LOCAL_BACKUP_CAP)));
    return true;
  } catch {
    return false;
  }
}

async function actorEmail(): Promise<string | null> {
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.user?.email) return data.session.user.email;
    } catch {
      // Fall through.
    }
  }
  try {
    return typeof localStorage === 'undefined'
      ? null
      : localStorage.getItem('sketch_admin_email');
  } catch {
    return null;
  }
}

export interface CreateBackupResult {
  entry: BackupEntry;
  snapshot: AdminBackupSnapshot;
  /** Arabic warning when persistence fell back (local-only / quota). */
  warningAr?: string;
}

/**
 * Create + persist a backup. Cloud row first; on any failure the
 * local mirror; on quota failure the snapshot is still returned so
 * the UI can download it as a file (nothing silently lost).
 */
export async function createBackup(input: CollectInput = {}): Promise<CreateBackupResult> {
  const snapshot = await collectSnapshot(input);
  const sizeBytes = snapshotSizeBytes(snapshot);
  const createdBy = await actorEmail();
  let entry: BackupEntry = {
    id: `local-${Date.now()}`,
    label: snapshot.label,
    triggerType: snapshot.trigger,
    sizeBytes,
    counts: snapshot.counts,
    createdBy,
    createdAt: snapshot.createdAt,
    source: 'local',
  };
  let warningAr: string | undefined;

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('admin_backups')
        .insert({
          label: snapshot.label,
          // admin_backups.trigger_type check predates
          // 'auto_upgrade_guard' (see supabase/non-destructive-guard.sql);
          // the row stores 'auto', the snapshot JSON keeps the precise
          // trigger. Widening the check needs separate approval.
          trigger_type:
            snapshot.trigger === 'auto_upgrade_guard' || snapshot.trigger === 'pre_restore'
              ? 'auto'
              : snapshot.trigger,
          size_bytes: sizeBytes,
          tables_summary: snapshot.counts,
          snapshot_data: snapshot,
          created_by: createdBy,
        })
        .select('id, created_at')
        .single();
      if (error) throw error;
      entry = {
        ...entry,
        id: data.id,
        createdAt: data.created_at ?? snapshot.createdAt,
        source: 'cloud',
      };
    } catch (err) {
      warningAr = `الحفظ على السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — النسخة اتحفظت محلياً على الجهاز ده، وشغّل كود SQL عشان النسخ تتخزن في admin_backups.`;
    }
  } else {
    warningAr = 'Supabase مش متوصّل — النسخة اتحفظت محلياً على الجهاز ده بس.';
  }

  if (entry.source === 'local') {
    const saved = writeLocalBackups([{ entry, snapshot }, ...readLocalBackups()]);
    if (!saved) {
      warningAr =
        'مساحة التخزين المحلية مليانة — النسخة مش هتفضل محفوظة هنا، نزّل ملف JSON دلوقتي عشان ما تضيعش.';
    }
  }

  if (snapshot.partial_error.length) {
    const names = snapshot.partial_error.map((e) => e.table).join('، ');
    const partialWarning = `⚠️ نسخة جزئية: ${snapshot.partial_error.length} جدول/مصدر فشل يقرأ (${names}) — النسخة محفوظة بس مش كاملة، راجع partial_error قبل أي استعادة.`;
    warningAr = warningAr ? `${partialWarning} ${warningAr}` : partialWarning;
  }
  void logAdminAction(
    'BACKUP_CREATED',
    'backup',
    `إنشاء نسخة احتياطية (${BACKUP_TRIGGER_LABELS_AR[snapshot.trigger]})${snapshot.label ? ` — ${snapshot.label}` : ''}: ${snapshot.counts.orders} طلب، ${snapshot.counts.customers} عميل، ${snapshot.counts.stores} متجر`,
    { counts: snapshot.counts, sizeBytes, trigger: snapshot.trigger, source: entry.source },
    entry.id,
  );
  return { entry, snapshot, warningAr };
}

/** History: cloud rows merged with local-only entries, newest first. */
export async function listBackups(): Promise<{ entries: BackupEntry[]; errorAr?: string }> {
  const local = readLocalBackups().map((r) => r.entry);
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('admin_backups')
        .select('id, label, trigger_type, size_bytes, tables_summary, created_by, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      const cloud: BackupEntry[] = ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        label: typeof row.label === 'string' ? row.label : null,
        triggerType: (row.trigger_type as AdminBackupTrigger) ?? 'manual',
        sizeBytes: typeof row.size_bytes === 'number' ? row.size_bytes : null,
        counts: isRecord(row.tables_summary)
          ? (row.tables_summary as unknown as BackupCounts)
          : null,
        createdBy: typeof row.created_by === 'string' ? row.created_by : null,
        createdAt: typeof row.created_at === 'string' ? row.created_at : null,
        source: 'cloud',
      }));
      const cloudIds = new Set(cloud.map((e) => e.id));
      const merged = [...cloud, ...local.filter((e) => !cloudIds.has(e.id))].sort((a, b) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
      );
      return { entries: merged };
    } catch (err) {
      return {
        entries: local,
        errorAr: `تحميل النسخ من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — المعروض النسخ المحلية على الجهاز ده. شغّل كود SQL وسجّل دخول الأدمن.`,
      };
    }
  }
  return { entries: local, errorAr: 'Supabase مش متوصّل — المعروض النسخ المحلية على الجهاز ده بس.' };
}

/** Fetch one backup's snapshot (cloud row or local mirror). */
export async function getBackupSnapshot(
  entry: BackupEntry,
): Promise<{ snapshot: AdminBackupSnapshot | null; errorAr?: string }> {
  if (entry.source === 'local') {
    const record = readLocalBackups().find((r) => r.entry.id === entry.id);
    return record
      ? { snapshot: record.snapshot }
      : { snapshot: null, errorAr: 'النسخة المحلية دي مش موجودة على الجهاز ده — ممكن تكون اتمسحت أو التخزين اتصفّر.' };
  }
  if (!isSupabaseConfigured || !supabase) {
    return { snapshot: null, errorAr: 'Supabase مش متوصّل — مش قادر أجيب النسخة من السحابة.' };
  }
  try {
    const { data, error } = await supabase
      .from('admin_backups')
      .select('snapshot_data')
      .eq('id', entry.id)
      .single();
    if (error) throw error;
    const validated = validateBackupSnapshot(data?.snapshot_data);
    return validated.ok
      ? { snapshot: validated.snapshot }
      : { snapshot: null, errorAr: validated.errorAr };
  } catch (err) {
    return {
      snapshot: null,
      errorAr: `جلب النسخة من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}).`,
    };
  }
}

export async function deleteBackup(
  entry: BackupEntry,
): Promise<{ ok: boolean; errorAr?: string }> {
  writeLocalBackups(readLocalBackups().filter((r) => r.entry.id !== entry.id));
  let cloudOk = entry.source === 'local';
  let errorAr: string | undefined;
  if (entry.source === 'cloud') {
    if (isSupabaseConfigured && supabase) {
      try {
        const { error } = await supabase.from('admin_backups').delete().eq('id', entry.id);
        if (error) throw error;
        cloudOk = true;
      } catch (err) {
        errorAr = `حذف النسخة من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}).`;
      }
    } else {
      errorAr = 'Supabase مش متوصّل — مش قادر أمسح النسخة من السحابة.';
    }
  }
  if (cloudOk) {
    void logAdminAction(
      'BACKUP_DELETED',
      'backup',
      `حذف نسخة احتياطية${entry.label ? ` — ${entry.label}` : ''} (${entry.createdAt ?? ''})`,
      { trigger: entry.triggerType, source: entry.source },
      entry.id,
    );
  }
  return { ok: cloudOk, errorAr };
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

export interface RestoreResult {
  counts: BackupCounts;
  /** Domains that reached the cloud. */
  cloudDomains: string[];
  /** Arabic per-domain warnings (local-only / partial). */
  warningsAr: string[];
  /** pre_restore snapshot taken before any mutation (FLOW-56). */
  preRestoreEntryId?: string;
  /** True when the server RPC applied raw tables transactionally. */
  serverRpc?: boolean;
}

export interface RestoreOptions {
  /** Explicit admin confirmation to restore a PARTIAL backup. */
  allowPartial?: boolean;
  /** Internal/test only — never from the admin UI. */
  skipPreRestore?: boolean;
}

async function upsertChunks(
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || rows.length === 0) return rows.length === 0;
  try {
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await supabase
        .from(table)
        .upsert(rows.slice(i, i + 100), { onConflict });
      if (error) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Restore a validated snapshot into local registries (exact replace)
 * + cloud tables (upserts; see header contract). Never throws; the
 * caller is responsible for the automatic pre-restore backup.
 */
async function restoreSnapshotStaged(
  snapshot: AdminBackupSnapshot,
  sourceLabel: string,
  opts: { skipRawTables?: boolean } = {},
): Promise<RestoreResult> {
  const warningsAr: string[] = [];
  const cloudDomains: string[] = [];
  const counts = snapshotCounts(snapshot);

  // Orders: local exact replace + admin_orders cloud mirror upsert.
  // allowEmpty: a deliberate restore (pre-restore backup already
  // taken by the caller) is the one path allowed to replace a
  // non-empty local list with an empty snapshot list.
  saveWebsiteOrdersLocal(snapshot.orders, { allowEmpty: true });
  const orderRows = snapshot.orders.map((o) =>
    adminOrderToRow(
      mapLocalOrder({
        id: o.id,
        uuid: o.uuid,
        createdAt: o.createdAt,
        clientName: o.clientName,
        customerEmail: o.customerEmail,
        whatsappNumber: o.whatsappNumber,
        brandName: o.brandName,
        subdomain: o.subdomain,
        selectedPlan: o.selectedPlan,
        planName: o.planName,
        amount: o.amount,
        templateId: o.templateId,
        templateName: o.templateName,
        paymentMethod: o.paymentMethod,
        transactionRef: o.transactionRef,
        receiptImageUrl: o.receiptImageUrl,
        receiptPath: o.receiptPath,
        governorate: o.governorate,
        notes: o.notes,
        promoCode: o.promoCode,
        originalAmount: o.originalAmount,
        discountPct: o.discountPct,
        status: o.status,
        approvedAt: o.approvedAt,
      }),
    ),
  );
  if (await upsertChunks('admin_orders', orderRows, 'order_code')) {
    if (orderRows.length) cloudDomains.push('الطلبات');
  } else {
    warningsAr.push('الطلبات اترجعت محلياً بس — رفعها لجدول admin_orders فشل (SQL/جلسة الأدمن).');
  }

  // Customers: local exact replace + admin_customers upsert.
  replaceLocalCustomers(snapshot.customers);
  const withEmail = snapshot.customers.filter((c) => c.email).map(adminCustomerToRow);
  const customersCloud = await upsertChunks('admin_customers', withEmail, 'email');
  if (customersCloud) {
    if (withEmail.length) cloudDomains.push('العملاء');
  } else {
    warningsAr.push('العملاء اترجعوا محلياً بس — رفعهم لجدول admin_customers فشل.');
  }

  // Stores: local exact replace + tenant_stores upsert per store.
  const storesRecord: Record<string, TenantStoreAccount> = {};
  for (const store of snapshot.stores) storesRecord[store.subdomain] = store;
  try {
    if (typeof localStorage !== 'undefined') {
      safeLocalSet('sketch_tenant_stores', JSON.stringify(storesRecord));
    }
  } catch {
    warningsAr.push('حفظ المتاجر محلياً فشل (مساحة التخزين) — الرفع السحابي لسه هيتحاول.');
  }
  // saveTenantStore also returns true for a local-only save when
  // Supabase is unconfigured — only claim cloud when configured.
  let storesCloud = snapshot.stores.length > 0 && isSupabaseConfigured;
  for (const store of snapshot.stores) {
    if (!(await saveTenantStore(store).catch(() => false))) storesCloud = false;
  }
  if (storesCloud) cloudDomains.push('المتاجر');
  else if (snapshot.stores.length) {
    warningsAr.push('بعض المتاجر ما اترفعتش لجدول tenant_stores — اترجعت محلياً على الجهاز ده.');
  }

  // Pricing plans: publish each snapshot plan (registry local+cloud).
  let plansCloud = snapshot.pricingPlans.length > 0;
  for (const plan of snapshot.pricingPlans) {
    const result = await publishPlan(plan).catch(() => ({ cloud: false }));
    if (!result.cloud) plansCloud = false;
  }
  if (plansCloud) cloudDomains.push('باقات الأسعار');
  else if (snapshot.pricingPlans.length) {
    warningsAr.push('باقات الأسعار اترجعت محلياً بس — النشر السحابي فشل.');
  }
  const stillPublished = Object.values(getPricingState().plans).filter(
    (p): p is PublishedPlan => Boolean(p),
  );
  const extraPlans = stillPublished.filter(
    (p) => !snapshot.pricingPlans.some((sp) => sp.id === p.id),
  );
  if (extraPlans.length) {
    warningsAr.push(
      `باقات منشورة حالياً ومش في النسخة (${extraPlans.map((p) => p.nameAr).join('، ')}) فضلت زي ما هي — مفيش إلغاء نشر للباقات.`,
    );
  }

  // Promo codes: save snapshot codes, delete codes absent from it.
  const snapshotCodes = new Set(snapshot.promoCodes.map((p) => p.code));
  let promosCloud = true;
  for (const promo of snapshot.promoCodes) {
    const result = await savePromo(promo).catch(() => ({ cloud: false }));
    if (!result.cloud) promosCloud = false;
  }
  for (const current of [...getPricingState().promos]) {
    if (!snapshotCodes.has(current.code)) {
      const result = await deletePromo(current.code).catch(() => ({ cloud: false }));
      if (!result.cloud) promosCloud = false;
    }
  }
  if (promosCloud && (snapshot.promoCodes.length || getPricingState().promos.length)) {
    cloudDomains.push('أكواد الخصم');
  } else if (!promosCloud) {
    warningsAr.push('أكواد الخصم اترجعت محلياً بس — المزامنة السحابية فشلت.');
  }

  // Template overrides: publish snapshot overrides, reset absent ones.
  const snapshotSlugs = new Set(snapshot.templateOverrides.map((o) => o.templateSlug));
  let overridesCloud = true;
  for (const override of snapshot.templateOverrides) {
    const result = await publishTemplateOverride(override, { force: true }).catch(() => ({ source: 'local' as const }));
    if (result.source !== 'cloud') overridesCloud = false;
  }
  for (const slug of [...getTemplateOverrides().keys()]) {
    if (!snapshotSlugs.has(slug)) {
      const result = await resetTemplateOverride(slug, { force: true }).catch(() => ({ source: 'local' as const }));
      if (result.source !== 'cloud') overridesCloud = false;
    }
  }
  if (overridesCloud && snapshot.templateOverrides.length) cloudDomains.push('تعديلات القوالب');
  else if (!overridesCloud) {
    warningsAr.push('تعديلات القوالب اترجعت محلياً بس — النشر السحابي فشل.');
  }

  // Settings: admin_settings upsert + local notification mirror.
  const settingRows = Object.entries(snapshot.settings).filter(([key]) => key !== 'admin_credentials').map(([key, value]) => ({ key, value }));
  if (await upsertChunks('admin_settings', settingRows, 'key')) {
    if (settingRows.length) cloudDomains.push('الإعدادات');
  } else {
    warningsAr.push('الإعدادات اترجعت محلياً بس — رفعها لجدول admin_settings فشل.');
  }
  const notifEmail = snapshot.settings.notification_email;
  const autoNotify = snapshot.settings.auto_notify_admin_email;
  if (typeof notifEmail === 'string' && notifEmail) {
    writeLocalNotificationSettings(notifEmail, autoNotify !== false);
  }


  // Raw tables (support chats, website_orders, profiles, likes,
  // quotes, audit, merchant OS…): upsert-only, never wipe.
  let rawOk = 0;
  for (const [table, rows] of Object.entries(opts.skipRawTables ? {} : snapshot.rawTables)) {
    if (!rows.length || !(BACKUP_RAW_TABLES as readonly string[]).includes(table)) continue;
    const clean = table === 'admin_settings'
      ? rows.filter((r) => r.key !== 'admin_credentials')
      : rows;
    if (await upsertChunks(table, clean, RAW_CONFLICT_KEYS[table] ?? 'id')) rawOk += 1;
    else warningsAr.push(`استعادة جدول ${table} فشلت جزئياً أو كلياً.`);
  }
  if (rawOk) cloudDomains.push('محادثات الدعم وكل الجداول');

  void logAdminAction(
    'BACKUP_RESTORED',
    'backup',
    `استعادة نسخة احتياطية (${sourceLabel}): ${counts.orders} طلب، ${counts.customers} عميل، ${counts.stores} متجر، ${counts.pricingPlans} باقة، ${counts.promoCodes} كود خصم، ${counts.templateOverrides} تعديل قالب`,
    { counts, sourceLabel, cloudDomains, warnings: warningsAr.length },
  );
  return { counts, cloudDomains, warningsAr };
}

/**
 * FLOW-56 staged restore: (1) validate the snapshot shape,
 * (2) refuse PARTIAL backups without explicit allowPartial,
 * (3) take a pre_restore snapshot and ABORT if it cannot persist,
 * (4) apply raw tables via the server RPC
 * (supabase/wave4-data-safety.sql restore_backup_snapshot,
 * transactional, allowlisted) when available, else staged client
 * upserts with per-table warnings. Local registries always restore
 * through the staged path. Never hard-deletes absent rows.
 */
export async function restoreSnapshot(
  snapshot: AdminBackupSnapshot,
  sourceLabel: string,
  opts: RestoreOptions = {},
): Promise<RestoreResult> {
  const validation = validateBackupSnapshot(snapshot);
  if (!validation.ok) {
    throw new Error(`النسخة غير صالحة للاستعادة: ${validation.errorAr}`);
  }
  const valid = validation.snapshot;
  if (valid.partial_error.length && !opts.allowPartial) {
    const names = valid.partial_error.map((e) => e.table).join('، ');
    throw new Error(
      `دي نسخة جزئية (${valid.partial_error.length} مصدر فشل: ${names}) — الاستعادة موقوفة لحد ما تأكد صراحة إنك عايز تستعيد نسخة ناقصة.`,
    );
  }
  let preRestoreEntryId: string | undefined;
  const preWarnings: string[] = [];
  if (!opts.skipPreRestore) {
    const pre = await createBackup({
      trigger: 'pre_restore',
      label: `قبل استعادة: ${sourceLabel}`,
    });
    if (!pre.entry.id) {
      throw new Error('ما قدرناش ناخد نسخة قبل الاستعادة — الاستعادة اتلغت من غير أي تغيير.');
    }
    preRestoreEntryId = pre.entry.id;
    if (pre.warningAr) preWarnings.push(`نسخة ما قبل الاستعادة: ${pre.warningAr}`);
  }

  let serverRpc = false;
  let skipRawTables = false;
  if (isSupabaseConfigured && supabase && Object.keys(valid.rawTables).length) {
    try {
      const { data, error } = await supabase.rpc('restore_backup_snapshot', {
        p_snapshot: valid,
        p_allow_partial: Boolean(opts.allowPartial),
      });
      if (!error && isRecord(data) && data.ok === true) {
        serverRpc = true;
        skipRawTables = true;
      } else if (error) {
        preWarnings.push(
          `الاستعادة الخادمية (RPC) مش متاحة (${error.message}) — اتطبقت الاستعادة المرحلية من المتصفح. شغّل supabase/wave4-data-safety.sql للاستعادة الذرية.`,
        );
      }
    } catch (err) {
      preWarnings.push(
        `الاستعادة الخادمية فشلت (${err instanceof Error ? err.message : 'خطأ'}) — اتطبقت الاستعادة المرحلية.`,
      );
    }
  }

  const result = await restoreSnapshotStaged(valid, sourceLabel, { skipRawTables });
  return {
    ...result,
    warningsAr: [...preWarnings, ...result.warningsAr],
    preRestoreEntryId,
    serverRpc,
  };
}

// ---------------------------------------------------------------------------
// Pre-sync automatic backup (throttled; called by the sync engine)
// ---------------------------------------------------------------------------

/**
 * Take a 'pre_sync' backup at most once per 6 hours. Fire-and-forget
 * from runCloudSync so a bad sync always has a recent snapshot to
 * roll back to, without a backup row per background sync.
 */
export async function maybePreSyncBackup(): Promise<boolean> {
  try {
    const last = Number(
      typeof localStorage === 'undefined' ? 0 : localStorage.getItem(LAST_PRESYNC_BACKUP_KEY),
    );
    if (Number.isFinite(last) && Date.now() - last < PRESYNC_BACKUP_INTERVAL_MS) return false;
    await createBackup({ trigger: 'pre_sync', label: 'قبل المزامنة السحابية' });
    if (typeof localStorage !== 'undefined') {
      safeLocalSet(LAST_PRESYNC_BACKUP_KEY, String(Date.now()));
    }
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Pre-upgrade automatic snapshot (Module 5 zero-data-loss; boot path)
// ---------------------------------------------------------------------------

/**
 * On the first boot after BUILD_VERSION changes, take an automatic
 * snapshot (trigger 'auto_upgrade_guard') BEFORE the new build's
 * sync/migration code gets a chance to touch anything — but only
 * when this device actually holds data worth protecting. First-ever
 * boot and no-data upgrades just record the version. Non-blocking
 * and never throws: main.tsx fire-and-forgets this. The version
 * marker is only advanced after a successful snapshot, so a failed
 * attempt retries on the next boot instead of being forgotten.
 * Reuses createBackup, so the snapshot lands in admin_backups when
 * reachable and in the local mirror otherwise.
 */
export async function maybePreUpgradeBackup(): Promise<boolean> {
  try {
    const { state, previousVersion } = upgradeSnapshotState();
    if (state === 'current') return false;
    if (state === 'first-boot' || state === 'upgrade-no-data') {
      markBuildVersionSeen();
      return false;
    }
    await createBackup({
      trigger: 'auto_upgrade_guard',
      label: `قبل الترقية (${previousVersion ?? '?'} ← ${BUILD_VERSION})`,
    });
    markBuildVersionSeen();
    return true;
  } catch {
    return false;
  }
}
