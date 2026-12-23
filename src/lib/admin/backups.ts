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
import { adminDb } from './adminDataApi';
import { getCachedAdminSession } from '../adminSession';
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
import { saveTenantStoreViaAdminGateway, saveWebsiteOrdersLocal } from '../storePersistence';
import {
  BUILD_VERSION,
  markBuildVersionSeen,
  upgradeSnapshotState,
} from '../dataLossGuards';
import { safeLocalSet, safeJsonParse } from '../safe';
import { fetchAllPaginated } from '../paginated';
import { withCrossTabLock } from '../crossTabLock';

export const BACKUP_SCHEMA_VERSION = '2.2';
export const BACKUPS_STORAGE_KEY = 'sketch_admin_backups_v1';
const LOCAL_BACKUP_CAP = 10;
/** VER-03: snapshots larger than this are download-only — an
 *  unbounded JSONB insert / localStorage mirror write would fail
 *  opaquely (or evict everything else) instead of honestly. */
export const MAX_BACKUP_SNAPSHOT_BYTES = 8_000_000;
/** Import/restore hard cap (a bigger file is not a Sketch backup). */
export const MAX_BACKUP_IMPORT_BYTES = 16_000_000;
/** Overall collect deadline (BAK-4): expiry => partial, never hang. */
export const BACKUP_COLLECT_DEADLINE_MS = 90_000;
/** Overall restore deadline (VER-03). */
export const BACKUP_RESTORE_DEADLINE_MS = 180_000;
// cloudSyncEngine.SETTINGS_CACHE_KEY (literal to avoid an import cycle:
// the sync engine calls maybePreSyncBackup from here).
const SETTINGS_CACHE_KEY = 'sketch_admin_settings_cache';
const LAST_PRESYNC_BACKUP_KEY = 'sketch_admin_last_presync_backup_at';
const PRESYNC_BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** DB-08: security state is NEVER restored from a backup — restoring
 *  admin_credentials would roll back the admin password, restoring
 *  admin_session_version would resurrect revoked admin sessions.
 *  Both are redacted at collect/validate time and filtered again at
 *  restore time (client staged path + server RPC), so even an old
 *  backup file that still carries them cannot apply them. */
export const SECURITY_SETTING_KEYS = new Set([
  'admin_credentials',
  'admin_session_version',
]);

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
  if (isRecord(raw)) {
    try {
      if (JSON.stringify(raw).length > MAX_BACKUP_IMPORT_BYTES) {
        return {
          ok: false,
          errorAr: 'ملف النسخة الاحتياطية أكبر من الحد المسموح (16MB) — مش هيتستعاد.',
        };
      }
    } catch {
      return { ok: false, errorAr: 'الملف مش نسخة احتياطية صالحة.' };
    }
  }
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
    settings: Object.fromEntries(
      Object.entries(raw.settings).map(([k, v]) =>
        SECURITY_SETTING_KEYS.has(k) ? [k, { redacted: true }] : [k, v],
      ),
    ),
    rawTables: isRecord(raw.rawTables)
      ? Object.fromEntries(
          Object.entries(raw.rawTables)
            .filter(
              (e): e is [string, Record<string, unknown>[]] =>
                Array.isArray(e[1]) && e[1].every(isRecord),
            )
            .map(([table, rows]) => [
              table,
              table === 'admin_settings'
                ? rows.map((r) =>
                    SECURITY_SETTING_KEYS.has(String(r.key))
                      ? { ...r, value: { redacted: true } }
                      : r,
                  )
                : rows,
            ]),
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

interface CollectSettingsResult {
  settings: Record<string, unknown>;
  /** BAK-6: set when the cloud read failed/incomplete and local
   *  values were substituted — the snapshot is then PARTIAL, never
   *  silently labelled complete. */
  partialError: BackupPartialError | null;
}

async function collectSettings(
  signal?: AbortSignal,
): Promise<CollectSettingsResult> {
  let partialError: BackupPartialError | null = null;
  {
    const client = adminDb;
    const read = await fetchAllPaginated<{ key: string; value: unknown }>(
      (from, to, pageSignal) =>
        client
          .from('admin_settings')
          .select('key, value')
          .order('key', { ascending: true })
          .range(from, to)
          .abortSignal(pageSignal),
      { signal },
    );
    if (read.complete) {
      const map: Record<string, unknown> = {};
      for (const row of read.rows) {
        map[row.key] = SECURITY_SETTING_KEYS.has(row.key)
          ? { redacted: true }
          : row.value;
      }
      return { settings: map, partialError: null };
    }
    partialError = {
      table: 'admin_settings',
      code: read.error?.code ?? 'read_failed',
      message:
        read.error?.message ??
        'قراءة الإعدادات من السحابة فشلت — اتستخدمت القيم المحلية والنسخة جزئية.',
    };
  }
  const cached = storageJson<{ settings?: Record<string, unknown> }>(SETTINGS_CACHE_KEY, {});
  if (cached.settings && Object.keys(cached.settings).length > 0) {
    return { settings: cached.settings, partialError };
  }
  const local = readLocalNotificationSettings();
  return {
    settings: {
      notification_email: local.email,
      auto_notify_admin_email: local.autoNotify,
    },
    partialError,
  };
}


/** Every platform table except admin_backups (no recursion).
 *  Wave 4 (FLOW-55): referral tables + promo redemptions +
 *  inventory ledger + rate limits included — a backup that omits
 *  referral credit state is not a backup of everything.
 *  Phase 1.6 (2026-12-16, Kareem approved): store_abuse_reports
 *  added — it was the only user-data table missing (inventory of
 *  supabase/*.sql CREATE TABLEs vs this list: 31 created, the
 *  other absentee is admin_backups itself). Readable by the
 *  platform-admin authenticated client (select grant + "admin
 *  manages store_abuse_reports" policy in
 *  final-fortress-hardening.sql); a missing/unreadable table is a
 *  named partial_error via collectRawTables, never a failed or
 *  silently-complete backup. Restore counterpart:
 *  supabase/phase16-backup-abuse-reports.sql (RPC allowlist) —
 *  both sides must land together. */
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
  'promo_redemptions','api_rate_limits','store_abuse_reports',
  // Module 3 (2026-12-23): affiliate payout ledger. Read via the
  // service-role admin-data gateway (table must also be in its
  // ADMIN_DATA_TABLES allowlist); restore conflicts on uuid PK id.
  'promo_coupon_payouts',
] as const;

export const BACKUP_STORAGE_BUCKETS = [
  'receipts',
  'order-receipts',
  'support-attachments',
] as const;

/** DB-08: restore conflict keys, aligned 1:1 with the server RPC in
 *  supabase/phase16-backup-abuse-reports.sql (Phase 1.6 successor of
 *  final-closure-pass-a.sql Pass A section 2; store_abuse_reports
 *  conflicts on its uuid PK id). Every key is
 *  a real PK/UNIQUE in the schema — the old map pointed
 *  template_likes_stats at the non-existent template_slug (real PK:
 *  slug) and api_rate_limits at id (real PK: key), so those tables
 *  silently skipped while restore reported ok. Nullable-unique
 *  natural keys (admin_orders.order_code, admin_customers.email,
 *  merchant_referrals.referred_slug) use the PK id instead: an
 *  ON CONFLICT on a NULL key never matches and would duplicate rows
 *  on every restore. template_like_events conflicts on its
 *  UNIQUE(slug, visitor_id); its identity id is generated (below). */
export const RAW_CONFLICT_KEYS: Record<string, string> = {
  website_orders: 'id',
  tenant_stores: 'subdomain',
  tenant_orders: 'id',
  admin_orders: 'id',
  admin_customers: 'id',
  admin_pricing_plans: 'id',
  admin_promo_codes: 'code',
  admin_template_overrides: 'template_slug',
  admin_settings: 'key',
  admin_custom_quotes: 'id',
  plan_upgrade_requests: 'request_code',
  admin_audit_logs: 'id',
  support_conversations: 'id',
  support_messages: 'id',
  user_profiles: 'email',
  user_state: 'email',
  template_likes_stats: 'slug',
  template_like_events: 'slug,visitor_id',
  store_products: 'id',
  store_categories: 'id',
  store_orders: 'id',
  inventory_logs: 'id',
  inventory_ledger: 'id',
  store_expenses: 'id',
  store_referrals: 'referred_slug',
  merchant_referrals: 'id',
  referral_template_claims: 'owner_email',
  promo_redemptions: 'id',
  api_rate_limits: 'key',
  store_abuse_reports: 'id',
  promo_coupon_payouts: 'id',
};

/** BAK-3: deterministic collect order per table = its real PK
 *  (range pagination without ORDER BY duplicates/skips rows past
 *  1000). tenant_stores' PK is tenant_id, not subdomain. */
export const RAW_TABLE_ORDER_KEYS: Record<string, string> = {
  website_orders: 'id',
  tenant_stores: 'tenant_id',
  tenant_orders: 'id',
  admin_orders: 'id',
  admin_customers: 'id',
  admin_pricing_plans: 'id',
  admin_promo_codes: 'id',
  admin_template_overrides: 'template_slug',
  admin_settings: 'key',
  admin_custom_quotes: 'id',
  plan_upgrade_requests: 'id',
  admin_audit_logs: 'id',
  support_conversations: 'id',
  support_messages: 'id',
  user_profiles: 'email',
  user_state: 'email',
  template_likes_stats: 'slug',
  template_like_events: 'id',
  store_products: 'id',
  store_categories: 'id',
  store_orders: 'id',
  inventory_logs: 'id',
  inventory_ledger: 'id',
  store_expenses: 'id',
  store_referrals: 'id',
  merchant_referrals: 'id',
  referral_template_claims: 'id',
  promo_redemptions: 'id',
  api_rate_limits: 'key',
  store_abuse_reports: 'id',
  promo_coupon_payouts: 'id',
};

/** DB-08/BAK-7: FK-safe restore order (parents before children):
 *  tenant_stores before tenant_orders/store_*; tenant_orders before
 *  store_orders; support_conversations before support_messages.
 *  Same order as the server RPC. */
export const RESTORE_TABLE_ORDER = [
  'user_profiles', 'user_state',
  'admin_pricing_plans', 'admin_promo_codes', 'admin_template_overrides',
  'template_likes_stats', 'template_like_events',
  'tenant_stores', 'website_orders',
  'admin_orders', 'admin_customers', 'admin_custom_quotes',
  'plan_upgrade_requests', 'admin_settings',
  'tenant_orders', 'store_categories', 'store_products', 'store_orders',
  'inventory_logs', 'inventory_ledger', 'store_expenses',
  'support_conversations', 'support_messages',
  // Phase 1.6: no FK (store_subdomain is plain text), any slot is
  // FK-safe; kept with the other admin-triage tables.
  'store_abuse_reports',
  'store_referrals', 'merchant_referrals', 'referral_template_claims',
  'promo_redemptions', 'api_rate_limits', 'admin_audit_logs',
  // Module 3: payout ledger (no FK — promo_code is plain text),
  // any slot is FK-safe; kept last with the other admin ledgers.
  'promo_coupon_payouts',
] as const;

/** DB-08: generated/identity columns must never be written by a
 *  restore (Postgres rejects the whole insert): the generated
 *  tenant_stores.owner_canonical_email and the identity
 *  template_like_events.id. The RPC excludes generated/identity
 *  columns dynamically via information_schema; the staged client
 *  path strips this known set. */
export const GENERATED_COLUMNS: Record<string, readonly string[]> = {
  tenant_stores: ['owner_canonical_email'],
  template_like_events: ['id'],
};

/** Strip generated columns + security rows from a raw restore row.
 *  Returns null for a row that must not be restored at all
 *  (admin_settings security keys). */
export function cleanRawRestoreRow(
  table: string,
  row: Record<string, unknown>,
): Record<string, unknown> | null {
  if (table === 'admin_settings' && SECURITY_SETTING_KEYS.has(String(row.key))) {
    return null;
  }
  const generated = GENERATED_COLUMNS[table];
  if (!generated?.length) return row;
  const out = { ...row };
  for (const col of generated) delete out[col];
  return out;
}

interface CollectRawResult {
  rawTables: Record<string, Record<string, unknown>[]>;
  partial_error: BackupPartialError[];
  storageManifest: StorageManifestEntry[];
}

async function collectRawTables(signal?: AbortSignal): Promise<CollectRawResult> {
  const out: Record<string, Record<string, unknown>[]> = {};
  const partial_error: BackupPartialError[] = [];
  // Stage 1 G: raw tables via POST /api/admin/data only. A
  // gateway failure is a named partial_error per table — never a
  // direct anon/authenticated read fallback.
  const client = adminDb;
  await Promise.all(BACKUP_RAW_TABLES.map(async (table) => {
    // SEC-18: tenant_stores full rows (owner_email included) are
    // readable only through owner_tenant_stores after Wave 0.
    const source: string = table === 'tenant_stores' ? 'owner_tenant_stores' : table;
    const orderKey = RAW_TABLE_ORDER_KEYS[table] ?? 'id';
    const readTable = (src: string) =>
      fetchAllPaginated<Record<string, unknown>>(
        (from, to, pageSignal) =>
          client
            .from(src)
            .select('*')
            .order(orderKey, { ascending: true })
            .range(from, to)
            .abortSignal(pageSignal),
        { signal },
      );
    const result = await readTable(source);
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
        if (SECURITY_SETTING_KEYS.has(String(row.key))) {
          row.value = { redacted: true };
        }
      }
    }
    out[table] = rows;
  }));

  // Storage manifest BFS via POST /api/admin/data op
  // 'storage-list' (Stage 1 K) — never direct anon/authenticated
  // storage listing. Folder entries (id/metadata null) enqueue
  // their prefix; files land in the manifest. A bucket that
  // lists cleanly contributes NO partial_error; any failed
  // page/prefix (or the collect deadline aborting) names the
  // bucket in partial_error and keeps whatever entries were
  // already collected — honestly partial, never fake-complete.
  const storageManifest: StorageManifestEntry[] = [];
  const STORAGE_LIST_PAGE = 1000;
  // Runaway guards: a pathological bucket must end as a named
  // partial, not an unbounded collect.
  const STORAGE_MANIFEST_MAX_ENTRIES = 50_000;
  const STORAGE_MANIFEST_MAX_PREFIXES = 10_000;
  await Promise.all(
    BACKUP_STORAGE_BUCKETS.map(async (bucket) => {
      const queue: string[] = [''];
      const seenPrefixes = new Set<string>(queue);
      let failure: { code: string; message: string } | null = null;
      while (queue.length > 0 && !failure) {
        const prefix = queue.shift() as string;
        let offset = 0;
        for (;;) {
          const { data: entries, error } = await client.storageList(
            bucket,
            prefix,
            STORAGE_LIST_PAGE,
            offset,
            signal,
          );
          if (error || !entries) {
            failure = {
              code: error?.code ?? 'storage_list_failed',
              message:
                error?.message ??
                `قائمة ملفات ${bucket} فشلت — قائمة التخزين في النسخة دي ناقصة والنسخة جزئية.`,
            };
            break;
          }
          for (const entry of entries) {
            if (entry.name === '.emptyFolderPlaceholder') continue;
            const path = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.id === null && entry.metadata === null) {
              if (!seenPrefixes.has(path)) {
                if (seenPrefixes.size >= STORAGE_MANIFEST_MAX_PREFIXES) {
                  failure = {
                    code: 'storage_list_truncated',
                    message: `قائمة ملفات ${bucket} عدّت حد الفحص (${STORAGE_MANIFEST_MAX_PREFIXES} مجلد) — قائمة التخزين ناقصة والنسخة جزئية.`,
                  };
                  break;
                }
                seenPrefixes.add(path);
                queue.push(path);
              }
              continue;
            }
            if (storageManifest.length >= STORAGE_MANIFEST_MAX_ENTRIES) {
              failure = {
                code: 'storage_list_truncated',
                message: `قائمة ملفات ${bucket} عدّت حد الفحص (${STORAGE_MANIFEST_MAX_ENTRIES} ملف) — قائمة التخزين ناقصة والنسخة جزئية.`,
              };
              break;
            }
            const meta = entry.metadata ?? {};
            storageManifest.push({
              bucket,
              path,
              size:
                typeof meta.size === 'number' && Number.isFinite(meta.size)
                  ? meta.size
                  : null,
              updatedAt: entry.updated_at,
              contentType:
                typeof meta.mimetype === 'string' ? meta.mimetype : null,
            });
          }
          // Page until an empty page (not "short page"): if the
          // gateway caps limit below what we asked, a short page
          // is not the end. Offset runaway (gateway ignoring
          // offset) ends as a named truncation partial.
          if (failure || entries.length === 0) break;
          offset += entries.length;
          if (offset > STORAGE_MANIFEST_MAX_ENTRIES + STORAGE_LIST_PAGE) {
            failure = {
              code: 'storage_list_truncated',
              message: `قائمة ملفات ${bucket} عدّت حد الفحص (${STORAGE_MANIFEST_MAX_ENTRIES} ملف) — قائمة التخزين ناقصة والنسخة جزئية.`,
            };
            break;
          }
        }
      }
      if (failure) {
        partial_error.push({
          table: `storage:${bucket}`,
          code: failure.code,
          message: failure.message,
        });
      }
    }),
  );
  storageManifest.sort(
    (a, b) =>
      a.bucket.localeCompare(b.bucket) || a.path.localeCompare(b.path),
  );
  partial_error.sort((a, b) => a.table.localeCompare(b.table));
  return { rawTables: out, partial_error, storageManifest };
}

export interface CollectInput {
  orders?: ClientOrderRequest[];
  adminOrders?: AdminOrder[];
  stores?: Record<string, TenantStoreAccount>;
  label?: string | null;
  trigger?: AdminBackupTrigger;
  /** BAK-1: also dispatch a JSON file download (downloadedLocal). */
  download?: boolean;
  /** Progress stage label (VER-03). */
  onProgress?: (stageAr: string) => void;
}

/** Gather every domain from cloud registries + local mirrors. */
export async function collectSnapshot(input: CollectInput = {}): Promise<AdminBackupSnapshot> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BACKUP_COLLECT_DEADLINE_MS);
  try {
    return await collectSnapshotWithin(input, ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function collectSnapshotWithin(
  input: CollectInput,
  signal: AbortSignal,
): Promise<AdminBackupSnapshot> {
  input.onProgress?.('جمع البيانات المحلية والسحابية…');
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
  const { settings, partialError: settingsPartial } = await collectSettings(signal);
  input.onProgress?.('قراءة كل الجداول وقائمة ملفات التخزين…');
  const { rawTables, partial_error, storageManifest } = await collectRawTables(signal);
  if (settingsPartial && !partial_error.some((e) => e.table === 'admin_settings')) {
    partial_error.push(settingsPartial);
    partial_error.sort((a, b) => a.table.localeCompare(b.table));
  }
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
    const capped = records.slice(0, LOCAL_BACKUP_CAP);
    // BAK-1: safeLocalSet reports quota failure as false (it never
    // throws) — the old code ignored it and claimed local persistence
    // that never happened. Verify by readback: the newest entry id
    // must actually be in storage before we call this persisted.
    if (!safeLocalSet(BACKUPS_STORAGE_KEY, JSON.stringify(capped))) return false;
    if (!capped.length) return true;
    return readLocalBackups().some((r) => r.entry.id === capped[0].entry.id);
  } catch {
    return false;
  }
}

/**
 * BAK-1: trigger a JSON file download of a snapshot. Returns true
 * only when the download was actually dispatched (document present,
 * click fired) — the last-resort rollback copy when neither cloud
 * nor localStorage persistence worked.
 */
export function downloadBackupSnapshot(snapshot: AdminBackupSnapshot): boolean {
  try {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = backupFileName(snapshot);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

async function actorEmail(): Promise<string | null> {
  // Stage 1 G: server-confirmed cookie-session cache only.
  return getCachedAdminSession()?.email ?? null;
}

export interface CreateBackupResult {
  entry: BackupEntry;
  snapshot: AdminBackupSnapshot;
  /** Arabic warning when persistence fell back (local-only / quota). */
  warningAr?: string;
  /** BAK-1: the admin_backups cloud row was actually written. */
  persistedCloud: boolean;
  /** BAK-1: the localStorage mirror write verified by readback. */
  persistedLocal: boolean;
  /** BAK-1: a JSON file download was dispatched to the device. */
  downloadedLocal: boolean;
  /** BAK-2: every source read cleanly (no partial_error). Markers
   *  (presync/pre-upgrade) may only advance on complete+persisted. */
  complete: boolean;
}

/**
 * Create + persist a backup. Cloud row first; on any failure the
 * local mirror; on quota failure the snapshot is still returned so
 * the UI can download it as a file (nothing silently lost).
 */
export function createBackup(input: CollectInput = {}): Promise<CreateBackupResult> {
  // MT-3/VER-03: one backup creation at a time across tabs (two
  // presync backups racing would double-write admin_backups).
  return withCrossTabLock('sketch-backup-create', () => createBackupLocked(input));
}

async function createBackupLocked(input: CollectInput = {}): Promise<CreateBackupResult> {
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
  let persistedCloud = false;
  let persistedLocal = false;
  let downloadedLocal = false;
  // VER-03 size guard: oversized snapshots are download-only.
  const oversized = sizeBytes > MAX_BACKUP_SNAPSHOT_BYTES;
  if (oversized) {
    warningAr = `حجم النسخة ${(sizeBytes / 1_000_000).toFixed(1)}MB عدّى حد الحفظ السحابي/المحلي (8MB) — النسخة هتنزل كملف JSON بس، احتفظ بيه.`;
  }

  if (!oversized) {
    try {
      const { data, error } = await adminDb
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
        .abortSignal(AbortSignal.timeout(30_000))
        .single();
      if (error) throw error;
      entry = {
        ...entry,
        id: data.id,
        createdAt: data.created_at ?? snapshot.createdAt,
        source: 'cloud',
      };
      persistedCloud = true;
    } catch (err) {
      warningAr = `الحفظ على السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — النسخة اتحفظت محلياً على الجهاز ده، واتأكد من جلسة الأدمن عشان النسخ تتخزن في admin_backups.`;
    }
  }

  if (!oversized && entry.source === 'local') {
    persistedLocal = writeLocalBackups([
      { entry, snapshot },
      ...readLocalBackups(),
    ]);
    if (!persistedLocal) {
      warningAr =
        'مساحة التخزين المحلية مليانة — النسخة مش هتفضل محفوظة هنا، نزّل ملف JSON دلوقتي عشان ما تضيعش.';
    }
  }
  if (input.download || oversized) {
    downloadedLocal = downloadBackupSnapshot(snapshot);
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
    {
      counts: snapshot.counts,
      sizeBytes,
      trigger: snapshot.trigger,
      source: entry.source,
      persistedCloud,
      persistedLocal,
      downloadedLocal,
    },
    entry.id,
  );
  return {
    entry,
    snapshot,
    warningAr,
    persistedCloud,
    persistedLocal,
    downloadedLocal,
    complete: snapshot.completeness === 'complete' && snapshot.partial_error.length === 0,
  };
}

/** History: cloud rows merged with local-only entries, newest first. */
export async function listBackups(): Promise<{ entries: BackupEntry[]; errorAr?: string }> {
  const local = readLocalBackups().map((r) => r.entry);
  {
    try {
      const client = adminDb;
      const read = await fetchAllPaginated<Record<string, unknown>>(
        (from, to, signal) =>
          client
            .from('admin_backups')
            .select('id, label, trigger_type, size_bytes, tables_summary, created_by, created_at')
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to)
            .abortSignal(signal),
      );
      if (!read.complete && read.rows.length === 0) {
        throw new Error(read.error?.message ?? 'backups read failed');
      }
      const cloud: BackupEntry[] = read.rows.map((row) => ({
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
        errorAr: `تحميل النسخ من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — المعروض النسخ المحلية على الجهاز ده. اتأكد من جلسة الأدمن.`,
      };
    }
  }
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
  try {
    const { data, error } = await adminDb
      .from('admin_backups')
      .select('snapshot_data')
      .eq('id', entry.id)
      .abortSignal(AbortSignal.timeout(30_000))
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
  // Cloud first: a failed cloud delete must not also erase the
  // local mirror copy (VER-03 ordering).
  let cloudOk = entry.source === 'local';
  let errorAr: string | undefined;
  if (entry.source === 'cloud') {
    try {
      const { error } = await adminDb.from('admin_backups').delete().eq('id', entry.id).abortSignal(AbortSignal.timeout(15_000));
      if (error) throw error;
      cloudOk = true;
    } catch (err) {
      errorAr = `حذف النسخة من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}).`;
    }
  }
  if (cloudOk) {
    writeLocalBackups(readLocalBackups().filter((r) => r.entry.id !== entry.id));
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
  /** BAK-1: where the pre-restore rollback copy actually lives. */
  preRestorePersisted?: 'cloud' | 'local' | 'download';
  /** True when the server RPC applied raw tables transactionally. */
  serverRpc?: boolean;
  /** VER-03: restore stopped at its deadline (partially applied). */
  deadlineExceeded?: boolean;
}

export interface RestoreOptions {
  /** Explicit admin confirmation to restore a PARTIAL backup. */
  allowPartial?: boolean;
  /** Internal/test only — never from the admin UI. */
  skipPreRestore?: boolean;
  /** Progress stage label (VER-03). */
  onProgress?: (stageAr: string) => void;
}

async function upsertChunks(
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
  signal?: AbortSignal,
): Promise<boolean> {
  if (rows.length === 0) return true;
  try {
    for (let i = 0; i < rows.length; i += 100) {
      if (signal?.aborted) return false;
      const query = adminDb
        .from(table)
        .upsert(rows.slice(i, i + 100), { onConflict });
      const { error } = await (signal ? query.abortSignal(signal) : query);
      if (error) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** BAK-7: children skipped when their FK parent failed to restore,
 *  instead of half-applying into FK errors. */
const RESTORE_DEPENDENCIES: Record<string, readonly string[]> = {
  tenant_orders: ['tenant_stores'],
  store_categories: ['tenant_stores'],
  store_products: ['tenant_stores'],
  store_orders: ['tenant_stores', 'tenant_orders'],
  inventory_logs: ['tenant_stores'],
  inventory_ledger: ['tenant_stores'],
  store_expenses: ['tenant_stores'],
  support_messages: ['support_conversations'],
};

/**
 * Restore a validated snapshot into local registries (exact replace)
 * + cloud tables (upserts; see header contract). Never throws; the
 * caller is responsible for the automatic pre-restore backup.
 */
async function restoreSnapshotStaged(
  snapshot: AdminBackupSnapshot,
  sourceLabel: string,
  opts: {
    skipRawTables?: boolean;
    signal?: AbortSignal;
    onProgress?: (stageAr: string) => void;
  } = {},
): Promise<RestoreResult> {
  const warningsAr: string[] = [];
  const cloudDomains: string[] = [];
  const counts = snapshotCounts(snapshot);
  const deadlineHit = () => Boolean(opts.signal?.aborted);
  const deadlineResult = (): RestoreResult => {
    warningsAr.push(
      'انتهت مهلة الاستعادة قبل اكتمالها — اللي اتطبق قبل المهلة فضل مطبق، والباقي ما اتلمسش. نسخة ما قبل الاستعادة موجودة للرجوع.',
    );
    return { counts, cloudDomains, warningsAr, deadlineExceeded: true };
  };

  // Raw tables (support chats, website_orders, profiles, likes,
  // quotes, audit, merchant OS…): upsert-only, never wipe.
  opts.onProgress?.('استعادة الجداول السحابية…');
  let rawOk = 0;
  const failedTables = new Set<string>();
  // DB-08/BAK-7: FK order, aligned conflict keys, generated columns
  // and security rows stripped — never the snapshot's arbitrary
  // object order with mismatched keys.
  for (const table of RESTORE_TABLE_ORDER) {
    if (opts.skipRawTables) break;
    const rows = snapshot.rawTables[table];
    if (!rows?.length) continue;
    const clean = rows
      .map((r) => cleanRawRestoreRow(table, r))
      .filter((r): r is Record<string, unknown> => r !== null);
    if (!clean.length) continue;
    const failedParent = (RESTORE_DEPENDENCIES[table] ?? []).find((parent) =>
      failedTables.has(parent),
    );
    if (failedParent) {
      failedTables.add(table);
      warningsAr.push(
        `جدول ${table} اتخطى لأن الجدول الأب ${failedParent} فشل — منعاً لاستعادة نصف مطبقة.`,
      );
      continue;
    }
    if (await upsertChunks(table, clean, RAW_CONFLICT_KEYS[table] ?? 'id', opts.signal)) rawOk += 1;
    else {
      failedTables.add(table);
      warningsAr.push(`استعادة جدول ${table} فشلت جزئياً أو كلياً.`);
    }
  }
  for (const table of Object.keys(opts.skipRawTables ? {} : snapshot.rawTables)) {
    if (
      snapshot.rawTables[table]?.length &&
      !(RESTORE_TABLE_ORDER as readonly string[]).includes(table)
    ) {
      warningsAr.push(`جدول ${table} مش في قائمة الاستعادة المسموحة — ما اتستعادش.`);
    }
  }
  if (rawOk) cloudDomains.push('محادثات الدعم وكل الجداول');


  if (deadlineHit()) return deadlineResult();
  opts.onProgress?.('استعادة الطلبات والعملاء والمتاجر…');

  // Orders: local exact replace + admin_orders cloud mirror upsert.
  // allowEmpty: a deliberate restore (pre-restore backup already
  // taken by the caller) is the one path allowed to replace a
  // non-empty local list with an empty snapshot list.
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
  if (await upsertChunks('admin_orders', orderRows, 'order_code', opts.signal)) {
    if (orderRows.length) cloudDomains.push('الطلبات');
  } else {
    warningsAr.push('الطلبات اترجعت محلياً بس — رفعها لجدول admin_orders فشل (SQL/جلسة الأدمن).');
  }
  // VER-03: local exact replace LAST, after the cloud attempt.
  saveWebsiteOrdersLocal(snapshot.orders, { allowEmpty: true });

  // Customers: cloud upsert first, local exact replace last.
  const withEmail = snapshot.customers.filter((c) => c.email).map(adminCustomerToRow);
  const customersCloud = await upsertChunks('admin_customers', withEmail, 'email', opts.signal);
  replaceLocalCustomers(snapshot.customers);
  if (customersCloud) {
    if (withEmail.length) cloudDomains.push('العملاء');
  } else {
    warningsAr.push('العملاء اترجعوا محلياً بس — رفعهم لجدول admin_customers فشل.');
  }

  // Stores: tenant_stores upsert per store first, local exact
  // replace last (VER-03).
  const storesRecord: Record<string, TenantStoreAccount> = {};
  for (const store of snapshot.stores) storesRecord[store.subdomain] = store;
  // Gateway save: only a landed tenant_stores upsert claims cloud.
  let storesCloud = snapshot.stores.length > 0;
  for (const store of snapshot.stores) {
    if (deadlineHit()) return deadlineResult();
    if (!(await saveTenantStoreViaAdminGateway(store).catch(() => false))) storesCloud = false;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      safeLocalSet('sketch_tenant_stores', JSON.stringify(storesRecord));
    }
  } catch {
    warningsAr.push('حفظ المتاجر محلياً فشل (مساحة التخزين).');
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
  const settingRows = Object.entries(snapshot.settings).filter(([key]) => !SECURITY_SETTING_KEYS.has(key)).map(([key, value]) => ({ key, value }));
  if (await upsertChunks('admin_settings', settingRows, 'key', opts.signal)) {
    if (settingRows.length) cloudDomains.push('الإعدادات');
  } else {
    warningsAr.push('الإعدادات اترجعت محلياً بس — رفعها لجدول admin_settings فشل.');
  }
  const notifEmail = snapshot.settings.notification_email;
  const autoNotify = snapshot.settings.auto_notify_admin_email;
  if (typeof notifEmail === 'string' && notifEmail) {
    writeLocalNotificationSettings(notifEmail, autoNotify !== false);
  }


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
export function restoreSnapshot(
  snapshot: AdminBackupSnapshot,
  sourceLabel: string,
  opts: RestoreOptions = {},
): Promise<RestoreResult> {
  // MT-3/VER-03: one restore at a time across tabs, bounded by an
  // overall deadline with progress stages.
  return withCrossTabLock('sketch-backup-restore', async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), BACKUP_RESTORE_DEADLINE_MS);
    try {
      return await restoreSnapshotLocked(snapshot, sourceLabel, opts, ctrl.signal);
    } finally {
      clearTimeout(timer);
    }
  });
}

async function restoreSnapshotLocked(
  snapshot: AdminBackupSnapshot,
  sourceLabel: string,
  opts: RestoreOptions,
  signal: AbortSignal,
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
  let preRestorePersisted: RestoreResult['preRestorePersisted'];
  const preWarnings: string[] = [];
  if (!opts.skipPreRestore) {
    opts.onProgress?.('أخذ نسخة ما قبل الاستعادة…');
    const pre = await createBackup({
      trigger: 'pre_restore',
      label: `قبل استعادة: ${sourceLabel}`,
      onProgress: opts.onProgress,
    });
    // BAK-1: entry.id is always minted locally, even when BOTH the
    // cloud insert and the localStorage mirror failed — checking it
    // (the old gate) let a restore overwrite everything with no
    // rollback copy anywhere. Gate on actual persistence; a
    // dispatched file download is the last-resort rollback copy.
    if (pre.persistedCloud) preRestorePersisted = 'cloud';
    else if (pre.persistedLocal) preRestorePersisted = 'local';
    else if (pre.downloadedLocal || downloadBackupSnapshot(pre.snapshot)) {
      preRestorePersisted = 'download';
      preWarnings.push(
        'نسخة ما قبل الاستعادة ما اتحفظتش لا سحابياً ولا محلياً — نزلت كملف JSON على جهازك، ودي نسخة الرجوع الوحيدة. احتفظ بيها.',
      );
    }
    if (!preRestorePersisted) {
      throw new Error(
        'ما قدرناش نحفظ نسخة قبل الاستعادة (لا سحابة، لا تخزين محلي، لا تنزيل ملف) — الاستعادة اتلغت من غير أي تغيير عشان ما تضيعش البيانات الحالية.',
      );
    }
    if (!pre.complete) {
      preWarnings.push(
        `نسخة ما قبل الاستعادة جزئية (${pre.snapshot.partial_error.map((e) => e.table).join('، ')}) — الرجوع الكامل مش مضمون لو الاستعادة باظت.`,
      );
    }
    preRestoreEntryId = pre.entry.id;
    if (pre.warningAr) preWarnings.push(`نسخة ما قبل الاستعادة: ${pre.warningAr}`);
  }

  let serverRpc = false;
  let skipRawTables = false;
  if (Object.keys(valid.rawTables).length) {
    try {
      opts.onProgress?.('الاستعادة الخادمية الذرية…');
      // Stage 1 G: RPC via POST /api/admin/data (allowlisted
      // restore_backup_snapshot p_snapshot/p_allow_partial).
      const { data, error } = await adminDb.rpc(
        'restore_backup_snapshot',
        { p_snapshot: valid, p_allow_partial: Boolean(opts.allowPartial) },
        signal,
      );
      if (!error && isRecord(data) && data.ok === true) {
        serverRpc = true;
        skipRawTables = true;
      } else if (!error && isRecord(data) && data.ok === false) {
        // DB-08: the RPC rolled EVERYTHING back and said so. Falling
        // through to staged client upserts here (the old behaviour)
        // would half-apply exactly what the server refused. Abort
        // with local registries untouched; the pre-restore copy is
        // already persisted above.
        throw new Error(
          `الاستعادة الخادمية اترفضت واتلغت بالكامل من غير أي تغيير (${String(data.error ?? 'restore_failed')}${data.message ? `: ${String(data.message)}` : ''}) — البيانات الحالية زي ما هي.`,
        );
      } else if (error) {
        const missingFn =
          error.code === 'PGRST202' ||
          error.code === '42883' ||
          /could not find the function|function .* does not exist/i.test(
            error.message ?? '',
          );
        if (!missingFn) {
          throw new Error(
            `الاستعادة الخادمية فشلت (${error.message}) — الاستعادة اتلغت من غير أي تغيير.`,
          );
        }
        preWarnings.push(
          `الاستعادة الخادمية (RPC) مش متاحة (${error.message}) — اتطبقت الاستعادة المرحلية من المتصفح. شغّل supabase/phase16-backup-abuse-reports.sql للاستعادة الذرية (تشمل store_abuse_reports).`,
        );
      }
    } catch (err) {
      // Our own abort errors above must propagate, not degrade into
      // a staged half-restore.
      if (err instanceof Error && /اتلغت|اترفضت/.test(err.message)) throw err;
      preWarnings.push(
        `الاستعادة الخادمية فشلت (${err instanceof Error ? err.message : 'خطأ'}) — اتطبقت الاستعادة المرحلية.`,
      );
    }
  }

  const result = await restoreSnapshotStaged(valid, sourceLabel, {
    skipRawTables,
    signal,
    onProgress: opts.onProgress,
  });
  opts.onProgress?.('اكتملت الاستعادة.');
  return {
    ...result,
    warningsAr: [...preWarnings, ...result.warningsAr],
    preRestoreEntryId,
    preRestorePersisted,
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
    const result = await createBackup({
      trigger: 'pre_sync',
      label: 'قبل المزامنة السحابية',
    });
    // BAK-2: stamp the 6h marker ONLY on a complete + persisted
    // backup. The old code stamped after partial/failed backups too,
    // so a broken backup path was never retried for 6 hours.
    if (
      !result.complete ||
      (!result.persistedCloud && !result.persistedLocal)
    ) {
      return false;
    }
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
    const result = await createBackup({
      trigger: 'auto_upgrade_guard',
      label: `قبل الترقية (${previousVersion ?? '?'} ← ${BUILD_VERSION})`,
    });
    // BAK-2: advance the build marker ONLY on a complete + persisted
    // snapshot; otherwise the next boot retries instead of the
    // upgrade proceeding with no rollback copy.
    if (
      !result.complete ||
      (!result.persistedCloud && !result.persistedLocal)
    ) {
      return false;
    }
    markBuildVersionSeen();
    return true;
  } catch {
    return false;
  }
}
