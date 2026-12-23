// Sketch Order — customer lifecycle (M4): "مواقعي" data layer.
//
// One hook feeds every customer-facing lifecycle surface: the header
// مواقعي badge/dropdown (Navbar), the merchant-portal pending screen
// (ClientMerchantPortal) and the #/store/:slug holding page
// (TenantLiveStore, via fetchPendingStoreBySlug below).
//
// FIX1 (2026-12-13) — cloud-only when Google is signed in:
//  - AUTHENTICATED identity (Supabase session email, else the stored
//    Google profile email): entries come ONLY from the
//    POST /api/user/sync response (in-memory overwrite in
//    userSync.ts). localStorage store/order records, the sync
//    caches and direct table reads are NEVER merged into the list.
//    A local pending order missing from the cloud response surfaces
//    ONLY as unsyncedLocalOrders (collapsible notice, not a card,
//    not in the badge). Sync failure = empty list + error note.
//  - ANONYMOUS (FLOW-24, Wave 2): مواقعي is auth-only for cloud
//    data. A typed sketch_client_email hint NEVER queries remote
//    tables (anyone could type someone else's email and enumerate
//    their stores/orders) and never opens a realtime subscription.
//    Anonymous sees only this device's own local records; the
//    navbar prompts Google sign-in for the cloud list.
//
// Freshness: 20s visibility-aware polling (authenticated polls are
// throttled syncs; manual/realtime refreshes sync immediately),
// immediate refresh on visibility/focus return, and Supabase
// realtime postgres_changes as a refresh trigger when available.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { whatsappDigitsOf } from '../lib/storeContact';
import { notifyAdminNewOrder } from '../lib/adminOrderNotify';
import { isImageFile, processImageForSlot } from '../utils/high-res-uploader';
import { getStoredGoogleProfile } from '../services/googleAuthService';
import {
  getLastSyncError,
  getUnsyncedLocalOrders,
  hydrateUserState,
  type UnsyncedLocalOrder,
} from '../lib/userSync';
import { cloudSyncEntryRows } from '../lib/userScope';
import {
  queryOwnerTenantStores,
  queryPublicTenantStores,
  type TenantStoreQueryBuilder,
} from '../lib/tenantStoreReads';

/** Structural PostgREST update builder (TS-2: was any). */
interface UpdateQueryBuilder
  extends PromiseLike<{ error: { message?: string } | null; count: number | null }> {
  eq: (column: string, value: string) => UpdateQueryBuilder;
}
import { safeJsonParse } from '../lib/safe';
import { getStoreUrl } from '../config/siteUrl';

export type { UnsyncedLocalOrder } from '../lib/userSync';

// ---------------------------------------------------------------------------
// Types + pure normalization (exported for headless fixtures)
// ---------------------------------------------------------------------------

export type MyStoreStatus = 'pending' | 'approved' | 'rejected';

export type MyStoreSource =
  | 'admin_orders'
  | 'tenant_stores'
  | 'website_orders'
  | 'local_store'
  | 'local_order';

export interface MyStoreEntry {
  /** Stable React key: source + slug + order code. */
  key: string;
  slug: string;
  brandName: string;
  status: MyStoreStatus;
  /** Client-facing order code, e.g. SK-123456 (shown as #SK-123456). */
  orderCode?: string;
  templateId?: string;
  /** Raw template name as stored — may be Arabic; UI resolves English. */
  templateNameRaw?: string;
  /** Raw plan id/name as stored (standard/pro/custom/economy/…). */
  plan?: string;
  rejectionReason?: string;
  createdAt?: string;
  source: MyStoreSource;
  /** Row uuid when known (receipt re-upload matching). */
  rowId?: string;
  amount?: number | string;
  paymentMethod?: string;
  customerName?: string;
  customerEmail?: string;
  whatsapp?: string;
  /** Stored receipt reference (https URL, storage path or data URL)
   *  for «إعادة إرسال الطلب للأدمن»; absent = prompt to attach one. */
  receiptUrl?: string;
  notes?: string;
  /** Ordered Studio config (store_config) when the source row has it. */
  studioConfig?: unknown;
}

type Row = Record<string, unknown>;

const str = (v: unknown): string | undefined => {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
};

const pick = (row: Row, keys: string[]): string | undefined => {
  for (const k of keys) {
    const v = str(row[k]);
    if (v) return v;
  }
  return undefined;
};

/**
 * Map any source's status vocabulary onto the 3 lifecycle states.
 * Returns null for rows that must not surface (cancelled/archived/
 * suspended/unknown) — the customer never sees a phantom store.
 */
export function normalizeLifecycleStatus(
  raw: unknown,
  source: MyStoreSource,
): MyStoreStatus | null {
  const s = (str(raw) ?? '').toLowerCase();
  if (!s) {
    // tenant_stores rows are created on approval; a status-less local
    // store is a live store. Order rows without status are unusable.
    return source === 'tenant_stores' || source === 'local_store'
      ? 'approved'
      : null;
  }
  if (
    ['pending', 'pending_review', 'pending_approval', 'under_review', 'review', 'new'].includes(s)
  ) {
    return 'pending';
  }
  if (
    ['approved', 'approved_building', 'deployed_live', 'live', 'active', 'published'].includes(s)
  ) {
    return 'approved';
  }
  if (['rejected', 'declined', 'payment_rejected', 'receipt_rejected'].includes(s)) {
    return 'rejected';
  }
  return null; // cancelled / archived / suspended / anything unknown (archived = excluded from customer lists)
}

/** Normalize one row from any source. Null = not a lifecycle entry. */
export function rowToMyStoreEntry(row: Row, source: MyStoreSource): MyStoreEntry | null {
  const status = normalizeLifecycleStatus(row.status, source);
  if (!status) return null;
  const slug = (
    pick(row, ['slug', 'store_slug', 'subdomain', 'storeSlug']) ?? ''
  )
    .toLowerCase()
    .replace(/^#\/store\//, '')
    .replace(/\/$/, '');
  if (!slug) return null;
  const orderCode =
    pick(row, ['order_code', 'display_id', 'orderCode', 'code']) ??
    // Local order requests carry the SK code as their id.
    (str(row.id) && /^SK-/i.test(str(row.id)!) ? str(row.id) : undefined);
  const rowId = pick(row, ['id', 'tenant_id', 'uuid']);
  const amountRaw = row.amount ?? row.amount_egp ?? row.total_amount;
  return {
    key: `${source}:${slug}:${orderCode ?? rowId ?? status}`,
    slug,
    brandName:
      pick(row, ['brand_name', 'store_name', 'brandName', 'storeName', 'name']) ?? slug,
    status,
    orderCode,
    templateId: pick(row, ['template_id', 'template_slug', 'templateId']),
    templateNameRaw: pick(row, ['template_name', 'templateName']),
    plan: pick(row, ['plan_id', 'selected_plan', 'plan_tier', 'planTier', 'plan_name', 'planName', 'plan']),
    rejectionReason: pick(row, [
      'rejection_reason',
      'rejectionReason',
      'reject_reason',
      'admin_notes',
    ]),
    createdAt: pick(row, ['created_at', 'createdAt']),
    source,
    rowId,
    amount:
      typeof amountRaw === 'number' || typeof amountRaw === 'string'
        ? amountRaw
        : undefined,
    paymentMethod: pick(row, ['payment_method', 'paymentMethod']),
    customerName: pick(row, ['customer_name', 'client_name', 'owner_name', 'customerName', 'clientName']),
    customerEmail: pick(row, ['customer_email', 'owner_email', 'email', 'customerEmail', 'ownerEmail']),
    whatsapp: pick(row, ['whatsapp_number', 'customer_phone', 'owner_phone', 'whatsappNumber']),
    receiptUrl: pick(row, [
      'receipt_url',
      'receipt_path',
      'receiptImageUrl',
      'receiptUrl',
      'receiptPath',
    ]),
    notes: pick(row, ['notes']),
    studioConfig:
      row.store_config ?? row.customStoreConfig ?? row.studioConfig ?? undefined,
  };
}

const SOURCE_RANK: Record<MyStoreSource, number> = {
  admin_orders: 4,
  tenant_stores: 3,
  website_orders: 2,
  local_store: 1,
  local_order: 0,
};

/**
 * Merge entries from every source into one row per slug.
 * Rules (fixture-covered):
 *  - an APPROVED entry always wins for its slug (the store is live;
 *    an older rejected/pending order for the same slug is history);
 *  - otherwise the NEWEST entry wins (a receipt re-submission flips
 *    rejected -> pending; a fresh rejection beats an older pending);
 *  - ties break toward the higher-ranked source.
 * Result is newest-first.
 */
export function mergeMyStoreEntries(entries: MyStoreEntry[]): MyStoreEntry[] {
  const bySlug = new Map<string, MyStoreEntry>();
  const time = (e: MyStoreEntry) => {
    const t = e.createdAt ? Date.parse(e.createdAt) : NaN;
    return Number.isFinite(t) ? t : 0;
  };
  // Same-status rows enrich each other: the pending tenant_stores
  // row has template/plan but no SK code, the local/admin order row
  // has the code — the merged card shows both.
  const enrich = (winner: MyStoreEntry, loser: MyStoreEntry): MyStoreEntry => ({
    ...winner,
    orderCode: winner.orderCode ?? loser.orderCode,
    templateId: winner.templateId ?? loser.templateId,
    templateNameRaw: winner.templateNameRaw ?? loser.templateNameRaw,
    plan: winner.plan ?? loser.plan,
    rejectionReason: winner.rejectionReason ?? loser.rejectionReason,
    amount: winner.amount ?? loser.amount,
    paymentMethod: winner.paymentMethod ?? loser.paymentMethod,
    customerName: winner.customerName ?? loser.customerName,
    customerEmail: winner.customerEmail ?? loser.customerEmail,
    whatsapp: winner.whatsapp ?? loser.whatsapp,
    receiptUrl: winner.receiptUrl ?? loser.receiptUrl,
    notes: winner.notes ?? loser.notes,
    studioConfig: winner.studioConfig ?? loser.studioConfig,
  });
  for (const entry of entries) {
    const prev = bySlug.get(entry.slug);
    if (!prev) {
      bySlug.set(entry.slug, entry);
      continue;
    }
    if (entry.status === 'approved' && prev.status !== 'approved') {
      bySlug.set(entry.slug, entry);
      continue;
    }
    if (prev.status === 'approved' && entry.status !== 'approved') continue;
    const dt = time(entry) - time(prev);
    if (dt > 0 || (dt === 0 && SOURCE_RANK[entry.source] > SOURCE_RANK[prev.source])) {
      bySlug.set(entry.slug, entry.status === prev.status ? enrich(entry, prev) : entry);
    } else if (entry.status === prev.status) {
      bySlug.set(entry.slug, enrich(prev, entry));
    }
  }
  return [...bySlug.values()].sort((a, b) => time(b) - time(a));
}

/** Header badge count: pending stores count too (M4 requirement). */
export function myStoresBadgeCount(entries: MyStoreEntry[]): number {
  return entries.length;
}

/** The 3-step pending tracker, as data so fixtures can assert it. */
export function pendingTrackerSteps(): { label: string; state: 'done' | 'current' | 'todo' }[] {
  return [
    { label: 'تم إرسال الطلب والإيصال ✓', state: 'done' },
    { label: 'جاري مراجعة التحويل من الإدارة...', state: 'current' },
    { label: 'تفعيل الرابط وفتح لوحة التاجر', state: 'todo' },
  ];
}

/** WhatsApp reminder link to the platform admin for one entry. */
export function whatsappReminderLink(
  entry: MyStoreEntry,
  platformWhatsappNumber?: string | null,
): string {
  const code = entry.orderCode ? `#${entry.orderCode}` : entry.slug;
  const text =
    entry.status === 'rejected'
      ? `أهلاً Sketch Order، أنا صاحب متجر «${entry.brandName}» (طلب ${code}). رفعت صورة إيصال جديدة وأعدت الإرسال، ممكن مراجعة التحويل؟`
      : `أهلاً Sketch Order، أنا صاحب متجر «${entry.brandName}» (طلب ${code}). الطلب قيد المراجعة، ممكن تأكيد حالة التفعيل؟`;
  const digits = whatsappDigitsOf(platformWhatsappNumber);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : '#';
}

/** Live store URL for an approved entry. */
export function liveStoreLink(slug: string): string {
  return getStoreUrl(slug);
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

export interface MyStoresIdentity {
  email: string;
  userId?: string;
  /**
   * True only for a real Google identity (Supabase session email or
   * stored Google profile). A typed sketch_client_email hint is NOT
   * authenticated and keeps the anonymous local+direct behavior.
   */
  authenticated?: boolean;
}

export interface MyStoresResult {
  entries: MyStoreEntry[];
  /** Quarantined local pending orders (authenticated only, notice-only). */
  unsyncedLocalOrders: UnsyncedLocalOrder[];
  /** Arabic error note when every remote source failed; null otherwise. */
  error: string | null;
  /** Sources that errored (missing table/column/RLS) — diagnostics. */
  failedSources: string[];
}

const TABLE_SPECS: {
  table: string;
  source: MyStoreSource;
  emailCols: string[];
  userCols: string[];
}[] = [
  {
    table: 'admin_orders',
    source: 'admin_orders',
    emailCols: ['customer_email'],
    userCols: ['user_id'],
  },
  {
    table: 'tenant_stores',
    source: 'tenant_stores',
    emailCols: ['owner_email'],
    userCols: ['user_id', 'owner_id'],
  },
  {
    table: 'website_orders',
    source: 'website_orders',
    emailCols: ['customer_email'],
    userCols: ['user_id'],
  },
];

/** Missing table/column = source not deployed yet, not a user error. */
function readLocalJson(key: string): unknown {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? safeJsonParse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * ANONYMOUS path only (FIX1): this device's real records — tenant
 * stores + website-order requests (+ any legacy sync cache). With a
 * typed-email hint, only rows owned by that email surface; with no
 * hint at all, device stores keep the legacy مواقعي behavior.
 * Authenticated identities NEVER call this — their list is the
 * /api/user/sync response only (see fetchMyStores).
 */
export function localMyStoreEntries(identity: MyStoresIdentity): MyStoreEntry[] {
  const email = identity.email.trim().toLowerCase();
  const entries: MyStoreEntry[] = [];
  const stores = readLocalJson('sketch_tenant_stores');
  if (stores && typeof stores === 'object') {
    for (const store of Object.values(stores as Record<string, Row>)) {
      if (!store || typeof store !== 'object') continue;
      const owner = (str(store.ownerEmail) ?? '').toLowerCase();
      if (email && owner && owner !== email) continue;
      if (email && !owner) continue; // unowned legacy row: not provably theirs
      const entry = rowToMyStoreEntry(store, 'local_store');
      if (entry) entries.push(entry);
    }
  }
  const orders = readLocalJson('sketch_order_client_requests');
  if (Array.isArray(orders)) {
    for (const order of orders as Row[]) {
      if (!order || typeof order !== 'object') continue;
      const owner = (str(order.customerEmail) ?? '').toLowerCase();
      if (!email || owner !== email) continue;
      const entry = rowToMyStoreEntry(order, 'local_order');
      if (entry) entries.push(entry);
    }
  }
  // FLOW-24: the /api/user/sync caches belong to a signed-in
  // identity and are wiped on sign-out — anonymous local entries
  // never resurrect them by typed-email match.
  return entries;
}

/**
 * Fetch the مواقعي list for one identity.
 * Authenticated: POST /api/user/sync overwrite ONLY (throttled when
 * `throttleSyncMs` is set — the 20s poll). No localStorage merge, no
 * direct table merge; unsynced local pending orders ride along as
 * notice-only data. Anonymous: unchanged local + direct-table merge.
 */
export async function fetchMyStores(
  identity: MyStoresIdentity,
  opts?: { throttleSyncMs?: number },
): Promise<MyStoresResult> {
  const email = identity.email.trim().toLowerCase();

  if (identity.authenticated && email) {
    const sync = await hydrateUserState(true, { throttleMs: opts?.throttleSyncMs });
    if (sync?.ok && Array.isArray(sync.stores) && Array.isArray(sync.orders)) {
      const entries = cloudSyncEntryRows(sync.stores, sync.orders)
        .map(({ row, source }) => rowToMyStoreEntry(row, source))
        .filter((e): e is MyStoreEntry => e !== null);
      return {
        entries: mergeMyStoreEntries(entries),
        unsyncedLocalOrders: getUnsyncedLocalOrders(email),
        error: null,
        failedSources: [],
      };
    }
    const syncError = getLastSyncError();
    return {
      entries: [],
      unsyncedLocalOrders: getUnsyncedLocalOrders(email),
      error:
        syncError?.email === email
          ? syncError.messageAr
          : 'تعذّر تحميل متاجرك دلوقتي — اتأكد من الاتصال وجرّب «تحديث الحالة».',
      failedSources: ['/api/user/sync'],
    };
  }

  // FLOW-24: anonymous = this device's local records only. No
  // remote typed-email queries, ever.
  const entries = localMyStoreEntries({ ...identity, email });
  return {
    entries: mergeMyStoreEntries(entries),
    unsyncedLocalOrders: [],
    error: null,
    failedSources: [],
  };
}

/**
 * Holding-page lookup for #/store/:slug — returns the pending store
 * for EXACTLY this slug, or null (unknown/approved/rejected slugs
 * keep the existing demo / not-found behavior). Readable today via
 * tenant_stores (owner session) + this device's order requests;
 * admin_orders/website_orders join automatically once a
 * customer/anon read policy exists for them.
 */
export async function fetchPendingStoreBySlug(
  slugRaw: string,
): Promise<{ slug: string; brandName: string } | null> {
  const slug = slugRaw.trim().toLowerCase();
  if (!slug) return null;

  // FIX1: a signed-in Google user gets cloud truth only — an
  // unsynced local pending order must not resurrect as a holding
  // page (it lives in the مواقعي/track notice instead). Anonymous
  // buyers keep the local lookup below, unchanged.
  let authenticated = Boolean(getStoredGoogleProfile()?.email);
  if (!authenticated && isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      authenticated = Boolean(data.session?.user?.email);
    } catch {
      // No session: anonymous path.
    }
  }

  // Local device records first (works signed-out on the buyer's phone).
  if (!authenticated) {
  const localOrders = readLocalJson('sketch_order_client_requests');
  if (Array.isArray(localOrders)) {
    for (const order of localOrders as Row[]) {
      const entry = order && typeof order === 'object'
        ? rowToMyStoreEntry(order, 'local_order')
        : null;
      if (entry && entry.slug === slug && entry.status === 'pending') {
        return { slug, brandName: entry.brandName };
      }
    }
  }
  const localStores = readLocalJson('sketch_tenant_stores');
  if (localStores && typeof localStores === 'object') {
    for (const store of Object.values(localStores as Record<string, Row>)) {
      const entry = store && typeof store === 'object'
        ? rowToMyStoreEntry(store, 'local_store')
        : null;
      if (entry && entry.slug === slug && entry.status === 'pending') {
        return { slug, brandName: entry.brandName };
      }
    }
  }

  }
  if (!isSupabaseConfigured || !supabase) return null;
  const slugCols: Record<string, string[]> = {
    admin_orders: ['store_slug'],
    website_orders: ['subdomain'],
    tenant_stores: ['subdomain'],
  };
  for (const spec of TABLE_SPECS) {
    // FLOW-24: anonymous holding-page lookup touches only the
    // public tenant-store view; order tables (select '*') are
    // authenticated-owner reads under RLS.
    if (!authenticated && spec.table !== 'tenant_stores') continue;
    for (const col of slugCols[spec.table]) {
      try {
        // SEC-18: tenant_stores via owner view (a signed-in owner
        // sees their pending store) with a public-columns fallback;
        // never select('*') on the base table.
        const build = (q: TenantStoreQueryBuilder) =>
          q.ilike(col, slug.replace(/[%_\\]/g, (c) => `\\${c}`)).limit(5);
        // L7: anon touches ONLY the sanitized public view; the
        // owner view (owner_email columns) is session-only.
        let { data, error } =
          spec.table === 'tenant_stores'
            ? authenticated
              ? await queryOwnerTenantStores(build)
              : await queryPublicTenantStores(build)
            : await build(
                supabase.from(spec.table).select('*') as unknown as TenantStoreQueryBuilder,
              );
        if (spec.table === 'tenant_stores' && authenticated && error) {
          ({ data, error } = await queryPublicTenantStores(build));
        }
        if (error || !data) continue;
        for (const row of data as Row[]) {
          const entry = rowToMyStoreEntry(row, spec.source);
          if (entry && entry.slug === slug && entry.status === 'pending') {
            return { slug, brandName: entry.brandName };
          }
        }
      } catch {
        // Source unavailable — try the next one.
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Receipt re-submission (rejected -> pending)
// ---------------------------------------------------------------------------

export interface ResubmitResult {
  ok: boolean;
  errorAr?: string;
}

/**
 * Upload a fresh receipt for a rejected entry and flip it back to
 * pending, then notify the admin through the existing notify path.
 * Compression reuses the Studio upload pipeline (downscale + WebP).
 * Success is only reported when the receipt is uploaded AND at least
 * one order row was actually updated — otherwise the caller shows
 * the error + WhatsApp fallback instead of a fake "تم".
 */
export async function resubmitReceipt(
  entry: MyStoreEntry,
  file: File,
  templateNameEn: string,
  turnstileToken?: string,
): Promise<ResubmitResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, errorAr: 'الخدمة مش متاحة دلوقتي — ابعت الإيصال واتساب للإدارة.' };
  }
  if (!isImageFile(file)) {
    return { ok: false, errorAr: 'اختار صورة إيصال (JPG أو PNG).' };
  }
  try {
    const processed = await processImageForSlot(file, 'receipt');
    // WAVE 3 (SEC11/21/34): upload through the server endpoint
    // (magic-byte validated, private order-receipts bucket) — the
    // anon storage-insert policy is gone. The endpoint keys the
    // object by order code, so a code-less entry cannot resubmit
    // here and falls back to WhatsApp honestly.
    if (!entry.orderCode) {
      return {
        ok: false,
        errorAr: 'مش لاقيين رقم الطلب (SK-XXXXXX) عشان نربط الإيصال بيه — ابعته واتساب للإدارة مع اسم المتجر.',
      };
    }
    // Task A: storePersistence (and the catalog chunk behind it) loads
    // on demand — this hook also feeds the Navbar on the landing route.
    const { uploadWebsiteOrderReceipt } = await import('../lib/storePersistence');
    const orderCode = entry.orderCode;
    const receiptPath = await uploadWebsiteOrderReceipt(orderCode, processed.blob, turnstileToken);
    if (!receiptPath) {
      return {
        ok: false,
        errorAr: 'تعذّر رفع الإيصال دلوقتي — اتأكد من الاتصال أو ابعته واتساب للإدارة.',
      };
    }

    const nowIso = new Date().toISOString();
    // FLOW-21/22: match strictly by order_code (display_id /
    // order_code), never subdomain. Success requires BOTH the
    // receipt linked AND a status flip rejected -> pending.
    let receiptLinked = false;
    let statusFlipped = false;
    const tryUpdate = async (
      table: string,
      patch: Row,
      match: (q: UpdateQueryBuilder) => PromiseLike<{
        error: { message?: string } | null;
        count: number | null;
      }>,
    ): Promise<boolean> => {
      try {
        const { error, count } = await match(
          supabase!.from(table).update(patch, { count: 'exact' }) as unknown as UpdateQueryBuilder,
        );
        return !error && (count ?? 0) > 0;
      } catch {
        return false;
      }
    };
    const websiteMatch = (q: UpdateQueryBuilder) => {
      const byCode = q.eq('display_id', orderCode);
      return entry.rowId && entry.source === 'website_orders'
        ? byCode.eq('id', entry.rowId)
        : byCode;
    };
    receiptLinked = await tryUpdate(
      'website_orders',
      {
        receipt_path: receiptPath,
        receipt_name: processed.name,
        receipt_uploaded_at: nowIso,
      },
      websiteMatch,
    );
    statusFlipped = await tryUpdate(
      'website_orders',
      { status: 'pending_review', rejection_reason: null },
      websiteMatch,
    );
    if (!statusFlipped) {
      statusFlipped = await tryUpdate(
        'website_orders',
        { status: 'pending_review' },
        websiteMatch,
      );
    }

    const adminMatch = (q: UpdateQueryBuilder) => q.eq('order_code', orderCode);
    const adminFlipped = await tryUpdate(
      'admin_orders',
      { status: 'pending', receipt_url: receiptPath, rejection_reason: null },
      adminMatch,
    );
    if (adminFlipped) {
      statusFlipped = true;
      receiptLinked = true;
    } else {
      const retry = await tryUpdate(
        'admin_orders',
        { status: 'pending', receipt_url: receiptPath },
        adminMatch,
      );
      if (retry) {
        statusFlipped = true;
        receiptLinked = true;
      }
    }

    if (!receiptLinked || !statusFlipped) {
      return {
        ok: false,
        errorAr:
          'الإيصال اترفع بس تعذّر ربطه بالطلب وإرجاعه للمراجعة تلقائياً — ابعته واتساب للإدارة مع كود الطلب.',
      };
    }

    // Existing admin notify path (fire-and-forget safe, never throws).
    await notifyAdminNewOrder({
      orderCode: entry.orderCode ?? entry.slug,
      customerName: entry.customerName ?? entry.brandName,
      customerEmail: entry.customerEmail,
      whatsapp: entry.whatsapp ?? '',
      storeName: entry.brandName,
      storeSlug: entry.slug,
      planName: entry.plan ?? '',
      templateName: templateNameEn || entry.templateId || '',
      paymentMethod: entry.paymentMethod ?? 'instapay',
      amount: entry.amount ?? '',
      receiptName: processed.name,
      notes: 'إعادة إرسال إيصال بعد رفض التحقق من التحويل.',
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      errorAr:
        err instanceof Error && err.name === 'ImageConversionError'
          ? err.message
          : 'تعذّر رفع الإيصال دلوقتي — اتأكد من الاتصال أو ابعته واتساب للإدارة.',
    };
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseMyStores {
  entries: MyStoreEntry[];
  /** Quarantined local pending orders (authenticated, notice-only). */
  unsyncedLocalOrders: UnsyncedLocalOrder[];
  loading: boolean;
  error: string | null;
  identity: MyStoresIdentity;
  refresh: () => Promise<void>;
}

const POLL_MS = 20_000;
const SYNC_THROTTLE_MS = 10_000;
const GOOGLE_CHANGE_EVENT = 'sketch-client-google-change';

function storedEmail(): string {
  try {
    return (localStorage.getItem('sketch_client_email') ?? '').trim().toLowerCase();
  } catch {
    return '';
  }
}

/** Identity without a Supabase session: Google profile = authenticated,
 *  sketch_client_email alone = anonymous typed-email hint. */
function localIdentity(): MyStoresIdentity {
  const profileEmail = getStoredGoogleProfile()?.email?.trim().toLowerCase() ?? '';
  if (profileEmail) return { email: profileEmail, authenticated: true };
  return { email: storedEmail(), authenticated: false };
}

const sameIdentity = (a: MyStoresIdentity, b: MyStoresIdentity): boolean =>
  a.email === b.email && a.userId === b.userId && Boolean(a.authenticated) === Boolean(b.authenticated);

export function useMyStores(): UseMyStores {
  const [entries, setEntries] = useState<MyStoreEntry[]>([]);
  const [unsyncedLocalOrders, setUnsyncedLocalOrders] = useState<UnsyncedLocalOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [identity, setIdentity] = useState<MyStoresIdentity>(() => localIdentity());
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const inFlight = useRef<Promise<void> | null>(null);
  const queuedThrottle = useRef<number | undefined>(undefined);
  const hasQueued = useRef(false);

  const runRefresh = useCallback(async (throttleSyncMs?: number): Promise<void> => {
    const forIdentity = identityRef.current;
    try {
      const result = await fetchMyStores(forIdentity, { throttleSyncMs });
      // Identity switched mid-flight: never paint the old account.
      if (!sameIdentity(identityRef.current, forIdentity)) return;
      setEntries(result.entries);
      setUnsyncedLocalOrders(result.unsyncedLocalOrders);
      setError(result.error);
    } catch {
      if (sameIdentity(identityRef.current, forIdentity)) {
        setError('تعذّر تحميل متاجرك دلوقتي — جرّب «تحديث الحالة».');
      }
    } finally {
      if (sameIdentity(identityRef.current, forIdentity)) setLoading(false);
    }
  }, []);

  const refreshInternal = useCallback(
    (throttleSyncMs?: number): Promise<void> => {
      if (inFlight.current) {
        // Queue one trailing refresh (identity may have switched);
        // an unthrottled request upgrades the queued one.
        hasQueued.current = true;
        queuedThrottle.current =
          queuedThrottle.current === undefined || throttleSyncMs === undefined
            ? undefined
            : Math.min(queuedThrottle.current, throttleSyncMs);
        return inFlight.current;
      }
      const promise = (async () => {
        try {
          await runRefresh(throttleSyncMs);
          while (hasQueued.current) {
            hasQueued.current = false;
            const queued = queuedThrottle.current;
            queuedThrottle.current = undefined;
            await runRefresh(queued);
          }
        } finally {
          inFlight.current = null;
        }
      })();
      inFlight.current = promise;
      return promise;
    },
    [runRefresh],
  );

  /** Manual refresh: sync now (no throttle). */
  const refresh = useCallback(() => refreshInternal(undefined), [refreshInternal]);

  // Identity: authenticated Supabase session wins (email + user_id);
  // else the stored Google profile (authenticated); else the
  // anonymous typed-email hint. Any identity change wipes the
  // displayed list immediately — the previous account's stores must
  // never paint under the new identity, even for one frame.
  useEffect(() => {
    let cancelled = false;
    const applyIdentity = (next: MyStoresIdentity) => {
      if (cancelled) return;
      if (sameIdentity(identityRef.current, next)) return;
      identityRef.current = next;
      setEntries([]);
      setUnsyncedLocalOrders([]);
      setError(null);
      setLoading(true);
      setIdentity(next);
    };
    const applySession = (email?: string | null, userId?: string) => {
      const sessionEmail = (email ?? '').trim().toLowerCase();
      if (sessionEmail) {
        applyIdentity({ email: sessionEmail, userId, authenticated: true });
      } else {
        applyIdentity(localIdentity());
      }
    };
    const onLocalIdentity = () => {
      // A live Supabase session outranks the local mirror; only
      // recompute locally when there is no session identity.
      if (!identityRef.current.userId) applyIdentity(localIdentity());
    };
    if (isSupabaseConfigured && supabase) {
      void supabase.auth
        .getSession()
        .then(({ data }) => applySession(data.session?.user?.email, data.session?.user?.id))
        .catch(() => applySession(null));
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        applySession(session?.user?.email, session?.user?.id);
      });
      window.addEventListener(GOOGLE_CHANGE_EVENT, onLocalIdentity);
      window.addEventListener('storage', onLocalIdentity);
      return () => {
        cancelled = true;
        listener.subscription.unsubscribe();
        window.removeEventListener(GOOGLE_CHANGE_EVENT, onLocalIdentity);
        window.removeEventListener('storage', onLocalIdentity);
      };
    }
    window.addEventListener(GOOGLE_CHANGE_EVENT, onLocalIdentity);
    window.addEventListener('storage', onLocalIdentity);
    return () => {
      cancelled = true;
      window.removeEventListener(GOOGLE_CHANGE_EVENT, onLocalIdentity);
      window.removeEventListener('storage', onLocalIdentity);
    };
  }, []);

  // Fetch on identity change + order/activation/sync events.
  // sketch-user-synced also fires on sign-out wipe / unsynced
  // delete+upload: re-reading memory then yields the wiped state.
  useEffect(() => {
    void refreshInternal(SYNC_THROTTLE_MS);
    const onEvent = () => void refreshInternal(SYNC_THROTTLE_MS);
    window.addEventListener('sketch_tenant_store_activated', onEvent);
    window.addEventListener('sketch-user-synced', onEvent);
    window.addEventListener('storage', onEvent);
    return () => {
      window.removeEventListener('sketch_tenant_store_activated', onEvent);
      window.removeEventListener('sketch-user-synced', onEvent);
      window.removeEventListener('storage', onEvent);
    };
  }, [identity, refreshInternal]);

  // 20s visibility-aware polling + instant refresh when the tab
  // becomes visible / regains focus (the approval-while-away case).
  // Authenticated polls are throttled syncs (see userSync).
  // Anonymous identity is local-records-only (FLOW-24, no network),
  // so it gets NO interval at all — local changes already arrive
  // via the storage / sketch-* events above, and the visibility /
  // focus refresh below still re-reads local records on return.
  // An unauthenticated visitor therefore runs zero polling timers
  // from this hook (the interval arms only once signed in).
  useEffect(() => {
    const tick = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshInternal(SYNC_THROTTLE_MS);
      }
    };
    const interval = identity.authenticated
      ? window.setInterval(tick, POLL_MS)
      : undefined;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refreshInternal(SYNC_THROTTLE_MS);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);
    return () => {
      if (interval !== undefined) window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
    };
  }, [refreshInternal, identity.authenticated]);

  // Realtime when available: any lifecycle-table change for this
  // identity triggers an immediate (unthrottled) sync refresh.
  // Subscription failure is silent — polling covers it.
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    // FLOW-24: no anonymous realtime subscription on a typed email.
    if (!identity.authenticated) return;
    if (!identity.email && !identity.userId) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase.channel(`my-stores-${identity.userId ?? identity.email}`);
      const emailFilter = identity.email
        ? (col: string) => `${col}=eq.${identity.email}`
        : undefined;
      const subs: { table: string; filter?: string }[] = [
        { table: 'admin_orders', filter: emailFilter?.('customer_email') },
        { table: 'tenant_stores', filter: emailFilter?.('owner_email') },
        { table: 'website_orders', filter: emailFilter?.('customer_email') },
      ];
      for (const sub of subs) {
        channel.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: sub.table,
            ...(sub.filter ? { filter: sub.filter } : {}),
          },
          () => void refresh(),
        );
      }
      channel.subscribe();
    } catch {
      channel = null;
    }
    return () => {
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [identity, refresh]);

  return { entries, unsyncedLocalOrders, loading, error, identity, refresh };
}
