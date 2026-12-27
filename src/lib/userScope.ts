// Sketch Order — FIX1 (2026-12-13): user-scoped local state registry.
//
// ONE enumerated list of every localStorage/sessionStorage key that
// belongs to the signed-in client (stores / orders / favorites /
// drafts / identity), plus the pure prune logic that runs after a
// successful POST /api/user/sync.
//
// Rules this module encodes:
//  - Authenticated (Google / Supabase session email): displayed
//    stores/orders come ONLY from the /api/user/sync response
//    (in-memory overwrite in userSync.ts). Local store/order records
//    are NEVER merged into those lists.
//  - On sync ok, stale local store/order records for that email are
//    pruned from the keys below. The single exception is a local
//    PENDING order whose code is not in the cloud response: it is
//    quarantined in place and surfaced ONLY as the collapsible
//    «يوجد طلب محلي قديم (#CODE) لم يُرفع للسحابة بعد» notice
//    (upload via /api/orders/resend, or delete) — never as a
//    store/order card and never counted in the مواقعي badge.
//  - Sign-out / account switch wipes every key below (exact +
//    prefix) plus the in-memory cloud state (userSync.ts).
//  - Anonymous behavior is untouched: nothing here runs until an
//    authenticated sync succeeds or an explicit sign-out/switch.
//
// Deliberately NOT user-scoped (kept): device prefs (sketch-lang,
// sketch_order_theme), the anonymous visitor id (sketch-visitor-id,
// template-like dedupe), platform admin keys (sketch_admin_* — the
// admin panel has its own logout), template overrides / pricing
// plans (platform content), and the Supabase auth token itself
// (sb-*-auth-token, owned by supabase-js signOut).

import { queueBrandPreviewMediaWipe } from './brandPreviewLite';

/** This device's tenant-store record (Record<subdomain, store>). */
export const LOCAL_TENANT_STORES_KEY = 'sketch_tenant_stores';
/** This device's website-order requests (ClientOrderRequest[]). */
export const LOCAL_ORDER_REQUESTS_KEY = 'sketch_order_client_requests';
/** Portal candidate-store pointer (a slug, not data). */
export const LOGGED_MERCHANT_KEY = 'sketch_logged_merchant';
/** CODE-4: owner stamp for local favorites/draft. '' / absent =
 *  anonymous or legacy — never merged into a signed-in account. */
export const USER_STATE_OWNER_KEY = 'sketch_user_state_owner_email';
/** CODE-2: fired on sign-out AND account switch after the wipe, so
 *  mounted widgets (support chat) abort in-flight work and reset. */
export const ACCOUNT_SWITCHED_EVENT = 'sketch:account-switched';

/** Identity keys: cleared on sign-out, kept (then overwritten by the
 *  new account) on an account switch. */
export const USER_IDENTITY_LOCAL_KEYS = [
  'sketch_customer_google_account',
  'sketch_client_email',
] as const;

/** Every exact localStorage key owned by the signed-in client. */
export const USER_SCOPED_LOCAL_KEYS = [
  // Cloud-sync caches (overwritten from /api/user/sync; never read
  // back into an authenticated list — see userSync.ts).
  'sketch_user_stores_cache',
  'sketch_user_orders_cache',
  'sketch_user_purchased_templates_cache',
  'sketch_user_state_cache',
  // Identity.
  ...USER_IDENTITY_LOCAL_KEYS,
  // Store/order records + portal pointer.
  LOGGED_MERCHANT_KEY,
  LOCAL_TENANT_STORES_KEY,
  LOCAL_ORDER_REQUESTS_KEY,
  // Favorites (+ the template-like mirror of the same hearts).
  'sketch-favorites',
  'sketch-template-likes-v1',
  // Drafts / requests the client typed.
  'sketch_studio_draft_v1',
  // Universal Brand Preview profile («جرّب بيانات متجرك»): the next
  // account on a shared device must never inherit the previous
  // merchant's brand data. Its image blobs live in IndexedDB and
  // are wiped unconditionally in wipeUserScopedStorage below.
  'sketch_brand_preview_meta_v1',
  'sketch-custom-quotes-local',
  // Support thread identity (CODE-2): without wiping ALL THREE, the
  // next account on a shared device inherits the previous visitor's
  // conversation (conversation_id) and typed identity.
  'sketch_support_visitor_id',
  'sketch_support_conversation_id',
  'sketch_support_identity',
  'sketch_support_conversations_v1',
  USER_STATE_OWNER_KEY,
  // CODE-6 legacy admin caches that are pure re-derivable copies of
  // cloud data (pricing/settings/template overrides/customers): a
  // different account must never read the admin's cached copies.
  // Deliberately NOT wiped (zero-data-loss): sketch_admin_backups_v1,
  // sketch_admin_audit_v1, sketch_admin_offline_queue,
  // sketch_admin_presync_snapshot, sketch_admin_order_notes — those
  // can hold the only copy of real data and stay admin-gated.
  'sketch_admin_pricing_cache',
  'sketch_admin_settings_cache',
  'sketch_admin_template_overrides_cache',
  'sketch_admin_customers_v1',
  'sketch_admin_last_sync_at',
  // F6: remaining re-derivable admin mirrors (notification prefs /
  // notified markers / presync timestamp) also survive a switch
  // today. Zero-data-loss keys (backups/audit/offline queue/
  // presync snapshot/order notes/dead-letter) stay admin-gated.
  'sketch_admin_auto_notify',
  'sketch_admin_notification_email',
  'sketch_admin_email_notified',
  'sketch_admin_last_presync_backup_at',
] as const;

/** Per-store / per-order key families owned by the signed-in client. */
export const USER_SCOPED_LOCAL_PREFIXES = [
  'sketch_tenant_orders_', // sketch_tenant_orders_<subdomain>
  'sketch_merchant_os_logs_', // sketch_merchant_os_logs_<subdomain>
  'sketch_merchant_os_expenses_', // sketch_merchant_os_expenses_<subdomain>
  'sketch_order_resend_at_', // sketch_order_resend_at_<orderCode|slug>
  // CODE-6 legacy key families (pre-canonical spellings the boot
  // migrator unions into canonical keys): the canonical copies are
  // wiped above, so the legacy sources must go too or the migrator
  // resurrects the previous account's records on next boot.
  // sketch_backups*/sketch_admin_backups* are NOT here: backups are
  // zero-data-loss and never wiped by an account switch.
  'sketch_orders',
  'sketch_order_requests',
  'sketch_client_requests',
  'sketch_stores',
  'sketch_tenant_stores_',
  'sketch_support_',
] as const;

/** Session-storage key for the Google ID credential (JWT). Lives in
 *  this light module (Phase 1.5) so supportChat can read it without
 *  dragging userSync — and its supabase/auth graph — into the
 *  support chunk. userSync re-exports it for existing importers. */
export const GOOGLE_CREDENTIAL_KEY = 'sketch_google_credential';
/** Partner-only Google proof: never the platform/admin identity. */
export const PARTNER_GOOGLE_CREDENTIAL_KEY = 'sketch_partner_google_credential';
export const PARTNER_SESSION_HINT_KEY = 'sketch_partner_session_hint';
export const PARTNER_SESSION_CHANGE_EVENT = 'sketch-partner-session-change';

/** Session keys owned by the signed-in client. ATOM07:
 *  'sketch_partner_token' is the LEGACY partner PIN token key —
 *  the token is memory-only now, but any stored copy from an
 *  older build must die on sign-out/account switch too. */
export const USER_SCOPED_SESSION_KEYS = [
  GOOGLE_CREDENTIAL_KEY,
  'sketch_partner_token',
] as const;

/**
 * Which of `allKeys` a wipe must remove. Pure so fixtures can assert
 * the exact enumeration. `keepIdentity` is the account-switch path:
 * the new account's profile/email keys survive (the caller overwrites
 * them immediately); everything else user-scoped goes.
 */
export function userScopedKeysPresent(
  allKeys: readonly string[],
  keepIdentity: boolean,
): string[] {
  const exact = new Set<string>(USER_SCOPED_LOCAL_KEYS);
  if (keepIdentity) {
    for (const key of USER_IDENTITY_LOCAL_KEYS) exact.delete(key);
  }
  return allKeys.filter(
    (key) =>
      exact.has(key) ||
      USER_SCOPED_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix)),
  );
}

/**
 * Remove every user-scoped local/session key. Returns the removed
 * localStorage keys (evidence/diagnostics). In-memory state is the
 * caller's job (userSync.clearUserCache / wipeForAccountSwitch).
 */
export function wipeUserScopedStorage(keepIdentity: boolean): string[] {
  const removed: string[] = [];
  try {
    const allKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key) allKeys.push(key);
    }
    for (const key of userScopedKeysPresent(allKeys, keepIdentity)) {
      try {
        localStorage.removeItem(key);
        removed.push(key);
      } catch {
        // Private mode: nothing persisted to remove.
      }
    }
  } catch {
    // localStorage unavailable.
  }
  for (const key of USER_SCOPED_SESSION_KEYS) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Session storage unavailable.
    }
  }
  // Brand-preview image blobs (IndexedDB) are wiped UNCONDITIONALLY
  // on sign-out/switch — even when the meta key was already absent
  // (blobs can outlive meta) and even when the preview context
  // never booted this session to hear the account-switched event.
  // Serialized on the registry wipe chain: uploads await it, so a
  // late clear cannot delete the new account's fresh images. The
  // dynamic import keeps the media/uploader chunk out of every
  // bundle that merely imports this registry.
  void queueBrandPreviewMediaWipe(async () => {
    const media = await import('../utils/previewMediaIdb');
    await media.clearAllPreviewMedia();
  });
  // STEP1: the Studio draft's IndexedDB copy is user-scoped too —
  // wiping only the localStorage mirror would resurrect the
  // previous account's draft on the next Studio mount. Dynamic
  // import keeps the draft store out of light bundles; its clear
  // epoch invalidates any in-flight autosave put.
  void import('./studioDraftStore')
    .then((m) => m.clearStudioDraftStore())
    .catch(() => undefined);
  return removed;
}

// ---------------------------------------------------------------------------
// Sync-ok prune: stale local store/order records vs quarantined pending
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const PENDING_STATUSES = new Set([
  'pending',
  'pending_review',
  'pending_approval',
  'under_review',
  'review',
  'new',
]);

/** SK order code of a local order record, upper-cased; '' when absent. */
export function localOrderCode(row: Row): string {
  const raw =
    str(row.orderCode) ||
    str(row.order_code) ||
    str(row.display_id) ||
    str(row.code) ||
    str(row.id);
  return /^SK-/i.test(raw) ? raw.toUpperCase() : '';
}

const localOrderEmail = (row: Row): string =>
  (str(row.customerEmail) || str(row.customer_email) || str(row.email)).toLowerCase();

const localOrderSlug = (row: Row): string =>
  (str(row.subdomain) || str(row.slug) || str(row.store_slug) || str(row.storeSlug))
    .toLowerCase()
    .replace(/^#\/store\//, '')
    .replace(/\/$/, '');

const localStoreOwnerEmail = (row: Row): string =>
  (str(row.ownerEmail) || str(row.owner_email) || str(row.email)).toLowerCase();

/** A local pending order that is NOT in the cloud response. Shown
 *  ONLY as the collapsible notice; `raw` is the original record so
 *  «رفع للسحابة الآن» can replay it into /api/orders/resend. */
export interface UnsyncedLocalOrder {
  orderCode: string;
  slug: string;
  brandName: string;
  customerEmail: string;
  createdAt?: string;
  raw: Row;
}

export interface PruneLocalResult {
  /** Records kept in sketch_order_client_requests (quarantined
   *  unsynced pending for this email + other accounts' records,
   *  which this user's sync must not destroy). */
  keptOrders: Row[];
  /** Stores kept in sketch_tenant_stores (other owners / unowned
   *  legacy rows; this email's stores are cloud-owned now). */
  keptStores: Record<string, Row>;
  /** This email's unsynced pending orders (notice-only). */
  unsynced: UnsyncedLocalOrder[];
  /** True when sketch_logged_merchant points outside the cloud set. */
  removeLoggedMerchant: boolean;
  removedOrderCount: number;
  removedStoreCount: number;
}

/**
 * Pure prune decision after a successful /api/user/sync for `email`.
 * `cloudOrderCodes` / `cloudSlugs` come from the sync response only.
 */
export function pruneLocalStoreOrderRecords(input: {
  email: string;
  cloudOrderCodes: ReadonlySet<string>;
  cloudSlugs: ReadonlySet<string>;
  ordersRaw: unknown;
  storesRaw: unknown;
  loggedMerchant: string;
}): PruneLocalResult {
  const email = input.email.trim().toLowerCase();
  const keptOrders: Row[] = [];
  const unsynced: UnsyncedLocalOrder[] = [];
  let removedOrderCount = 0;

  if (Array.isArray(input.ordersRaw)) {
    for (const item of input.ordersRaw as unknown[]) {
      if (!item || typeof item !== 'object') {
        removedOrderCount += 1;
        continue;
      }
      const row = item as Row;
      const owner = localOrderEmail(row);
      if (!email || owner !== email) {
        // Another account's (or unattributable) record: not this
        // user's stale data — this sync must not destroy it. It is
        // never displayed to the authenticated user either.
        keptOrders.push(row);
        continue;
      }
      const orderCode = localOrderCode(row);
      const status = str(row.status).toLowerCase();
      const isUnsyncedPending =
        PENDING_STATUSES.has(status) &&
        orderCode !== '' &&
        !input.cloudOrderCodes.has(orderCode);
      if (isUnsyncedPending) {
        keptOrders.push(row);
        unsynced.push({
          orderCode,
          slug: localOrderSlug(row),
          brandName: str(row.brandName) || str(row.brand_name) || localOrderSlug(row),
          customerEmail: owner,
          createdAt: str(row.createdAt) || str(row.created_at) || undefined,
          raw: row,
        });
      } else {
        // Synced (code in cloud), already decided (approved/rejected/
        // cancelled), or codeless: stale for this email — the cloud
        // response is the only displayed truth now.
        removedOrderCount += 1;
      }
    }
  }

  const keptStores: Record<string, Row> = {};
  let removedStoreCount = 0;
  if (input.storesRaw && typeof input.storesRaw === 'object' && !Array.isArray(input.storesRaw)) {
    for (const [slug, item] of Object.entries(input.storesRaw as Record<string, unknown>)) {
      if (!item || typeof item !== 'object') {
        removedStoreCount += 1;
        continue;
      }
      const row = item as Row;
      if (email && localStoreOwnerEmail(row) === email) {
        // Owned by the authenticated email: cloud owns it now,
        // whether or not it appears in the response (a local-only
        // "approved" store must not resurrect in مواقعي/dashboard).
        removedStoreCount += 1;
        continue;
      }
      keptStores[slug] = row;
    }
  }

  const logged = input.loggedMerchant.trim().toLowerCase();
  return {
    keptOrders,
    keptStores,
    unsynced,
    removeLoggedMerchant: logged !== '' && !input.cloudSlugs.has(logged),
    removedOrderCount,
    removedStoreCount,
  };
}

// ---------------------------------------------------------------------------
// Cloud sync response -> lifecycle entry rows (authenticated lists)
// ---------------------------------------------------------------------------

export interface CloudStoreLike {
  slug: string;
  brandName: string;
  status: string;
  isLive: boolean;
  plan: string;
  templateId: string;
  createdAt: string | null;
}

export interface CloudOrderLike {
  orderCode: string;
  slug: string;
  brandName: string;
  status: 'pending' | 'approved' | 'rejected' | 'archived';
  plan: string;
  templateId: string;
  templateName: string | null;
  amountEgp: number | null;
  paymentMethod: string;
  rejectionReason: string | null;
  createdAt: string | null;
}

/**
 * Map the /api/user/sync stores+orders onto row shapes the existing
 * lifecycle normalizer (useMyStores.rowToMyStoreEntry) consumes.
 * Archived rows never surface. This is the ONLY source an
 * authenticated مواقعي/dashboard list may render.
 */
export function cloudSyncEntryRows(
  stores: readonly CloudStoreLike[],
  orders: readonly CloudOrderLike[],
): { row: Row; source: 'tenant_stores' | 'website_orders' }[] {
  const out: { row: Row; source: 'tenant_stores' | 'website_orders' }[] = [];
  for (const order of orders) {
    if (order.status === 'archived') continue;
    out.push({
      source: 'website_orders',
      row: {
        subdomain: order.slug,
        display_id: order.orderCode,
        brand_name: order.brandName,
        status:
          order.status === 'approved'
            ? 'deployed_live'
            : order.status === 'rejected'
              ? 'rejected'
              : 'pending_review',
        selected_plan: order.plan,
        template_id: order.templateId,
        template_name: order.templateName ?? undefined,
        amount: order.amountEgp ?? undefined,
        payment_method: order.paymentMethod,
        rejection_reason: order.rejectionReason ?? undefined,
        created_at: order.createdAt ?? undefined,
      },
    });
  }
  for (const store of stores) {
    if (str(store.status).toLowerCase() === 'archived') continue;
    out.push({
      source: 'tenant_stores',
      row: {
        subdomain: store.slug,
        brand_name: store.brandName,
        // A live cloud store is approved; a pending tenant row stays
        // pending; anything else (suspended/…) normalizes to hidden.
        status: store.isLive ? 'active' : store.status,
        plan_tier: store.plan,
        template_id: store.templateId,
        created_at: store.createdAt ?? undefined,
      },
    });
  }
  return out;
}
