// Sketch Order — M4 user cloud sync, frontend (2026-12-13, Worker C).
// FIX1 (2026-12-13): cloud-only مواقعي / track / dashboard when a
// Google account is signed in.
//
// On Google sign-in (navbar GIS or merchant-portal Supabase OAuth)
// hydrateUserState() POSTs the device's local profile / favorites /
// studio draft to /api/user/sync; the server merges them into the
// cloud user_state row (no empty overwrite) and returns the merged
// state + the owner's stores/orders by normalized email.
//
// FIX1 rules:
//  - The sync response OVERWRITES the in-memory cloud stores/orders
//    (cloudMemory below). Authenticated lists render ONLY that
//    memory — localStorage store/order records and the sync caches
//    are never merged back into a displayed list, not even for
//    first paint after a reload (empty + loading until sync lands).
//  - On sync ok, stale local store/order records for that email are
//    pruned (userScope.pruneLocalStoreOrderRecords). A local pending
//    order missing from the cloud response is quarantined and shown
//    ONLY as the collapsible unsynced notice (upload/delete).
//  - Sign-out and account switch wipe user-scoped memory +
//    localStorage (stores/orders/favorites/drafts — full key
//    enumeration in userScope.ts). An in-flight sync/save response
//    from the previous account is discarded via authEpoch.
//  - Anonymous behavior is unchanged: no profile/credential/session
//    means no sync, no prune, no wipe.
//
// saveUserState() is the write path for favorite toggles, studio
// draft saves and profile changes (debounced, fire-and-forget —
// local state is already saved; cloud failure never breaks the UI).
import { supabase } from './supabase';
import {
  clearAdminSessionStorage,
  clearGoogleIdentityCallback,
  decodeGoogleCredentialJwt,
  disableGoogleAutoSelect,
  getStoredGoogleProfile,
  revokeGoogleGrant,
  storeGoogleProfile,
  supabaseUserToGoogleProfile,
} from '../services/googleAuthService';
import type { GoogleUserProfile } from '../types';
import {
  ACCOUNT_SWITCHED_EVENT,
  GOOGLE_CREDENTIAL_KEY,
  LOCAL_ORDER_REQUESTS_KEY,
  LOCAL_TENANT_STORES_KEY,
  LOGGED_MERCHANT_KEY,
  USER_SCOPED_LOCAL_KEYS,
  USER_STATE_OWNER_KEY,
  localOrderCode,
  pruneLocalStoreOrderRecords,
  wipeUserScopedStorage,
  type UnsyncedLocalOrder,
} from './userScope';
import { isEmptyOverwrite } from './dataLossGuards';
import { stampLocalStateOwner } from './cloudQueue';
import { safeLocalSet, safeSessionSet, safeJsonParse } from './safe';
import { TURNSTILE_FAILED_AR } from '../utils/turnstile-loader';

export type { UnsyncedLocalOrder } from './userScope';

export const USER_STORES_CACHE_KEY = 'sketch_user_stores_cache';
export const USER_ORDERS_CACHE_KEY = 'sketch_user_orders_cache';
export const USER_PURCHASED_TEMPLATES_CACHE_KEY =
  'sketch_user_purchased_templates_cache';
export const USER_STATE_CACHE_KEY = 'sketch_user_state_cache';
// Phase 1.5: the constant lives in light userScope.ts (supportChat
// imports it there without dragging this module); re-exported here
// so existing importers keep working.
export { GOOGLE_CREDENTIAL_KEY } from './userScope';
export const USER_SYNCED_EVENT = 'sketch-user-synced';
export const STUDIO_DRAFT_HYDRATED_EVENT = 'sketch-studio-draft-hydrated';
/** MT-1: server refused this tab's draft as a stale-tab conflict. */
export const STUDIO_DRAFT_CONFLICT_EVENT = 'sketch-studio-draft-conflict';

const FAVORITES_KEY = 'sketch-favorites';
const STUDIO_DRAFT_KEY = 'sketch_studio_draft_v1';
const MAX_DRAFT_BYTES = 900_000;

/** localStorage keys cleared on sign-out (full enumeration: userScope). */
export const USER_CACHE_KEYS = USER_SCOPED_LOCAL_KEYS;

export interface SyncedStore {
  slug: string;
  brandName: string;
  status: string;
  isLive: boolean;
  plan: string;
  templateId: string;
  storeUrl: string | null;
  createdAt: string | null;
  approvedAt: string | null;
}

export interface SyncedOrder {
  orderCode: string;
  slug: string;
  brandName: string;
  status: 'pending' | 'approved' | 'rejected' | 'archived';
  plan: string;
  planName: string | null;
  templateId: string;
  templateName: string | null;
  amountEgp: number | null;
  paymentMethod: string;
  rejectionReason: string | null;
  createdAt: string | null;
  approvedAt: string | null;
  storeLive: boolean;
  storeUrl: string | null;
  timeline: { id: string; labelAr: string; state: string }[];
}

/** M5 purchased template (user_profiles.purchased_templates). */
export interface PurchasedTemplate {
  orderCode: string;
  storeSlug: string;
  storeName: string;
  templateSlug: string;
  planId: string;
  status: string;
  purchasedAt: string;
}

interface SyncResponse {
  ok: boolean;
  email?: string;
  cloudState?: boolean;
  saved?: boolean;
  profile?: Record<string, unknown>;
  favorites?: string[];
  drafts?: Record<string, Record<string, unknown>>;
  draftConflicts?: string[];
  serverUpdatedAt?: string;
  stores?: SyncedStore[];
  orders?: SyncedOrder[];
  purchasedTemplates?: PurchasedTemplate[];
  warnings?: string[];
  messageAr?: string;
}

const readJson = (key: string): unknown => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (safeJsonParse(raw) as unknown) : null;
  } catch {
    return null;
  }
};

const writeJson = (key: string, value: unknown): void => {
  try {
    safeLocalSet(key, JSON.stringify(value));
  } catch {
    // Private mode / full storage: cloud state still applies in-memory.
  }
};

const removeKey = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
};

const dispatch = (name: string, detail?: unknown): void => {
  try {
    window.dispatchEvent(new CustomEvent(name, detail === undefined ? undefined : { detail }));
  } catch {
    // Non-browser context.
  }
};

// ---------------------------------------------------------------------------
// In-memory cloud state (the ONLY authenticated list source)
// ---------------------------------------------------------------------------

interface CloudMemory {
  email: string;
  stores: SyncedStore[];
  orders: SyncedOrder[];
  purchasedTemplates: PurchasedTemplate[];
  syncedAt: number;
}

let cloudMemory: CloudMemory | null = null;
let unsyncedMemory: { email: string; orders: UnsyncedLocalOrder[] } | null = null;
/** Email whose local state currently lives on this device. Seeded
 *  from the sync cache so a switch that happened before a reload
 *  (profile B, cache A) still wipes A's favorites/drafts first. */
let knownEmail = ((): string => {
  const cache = readJson(USER_STATE_CACHE_KEY) as { email?: unknown } | null;
  return typeof cache?.email === 'string' ? cache.email.trim().toLowerCase() : '';
})();
/** Bumped on every wipe; responses captured under an older epoch are
 *  discarded so a previous account can never repopulate the UI. */
let authEpoch = 0;
let lastHydratedEmail = '';
let lastSyncAt = 0;
let lastSyncError: { email: string; status: number | null; messageAr: string } | null = null;

export function getLastSyncError(): typeof lastSyncError {
  return lastSyncError;
}

/** Email of the in-memory cloud state, '' before the first sync. */
export function getCloudMemoryEmail(): string {
  return cloudMemory?.email ?? '';
}

function memoryMatchesCurrentProfile(): boolean {
  if (!cloudMemory) return false;
  const profileEmail = getStoredGoogleProfile()?.email?.trim().toLowerCase() ?? '';
  return !profileEmail || profileEmail === cloudMemory.email;
}

/** Cached synced stores (memory only — never the localStorage cache). */
export function readSyncedStores(): SyncedStore[] {
  return memoryMatchesCurrentProfile() ? (cloudMemory?.stores ?? []) : [];
}

export function readSyncedOrders(): SyncedOrder[] {
  return memoryMatchesCurrentProfile() ? (cloudMemory?.orders ?? []) : [];
}

/**
 * Purchased templates — CLOUD-ONLY (M5): only the /api/user/sync
 * response populates this (in-memory overwrite); the localStorage
 * cache is never read back into a list and is wiped on sign-out /
 * account switch (userScope enumeration).
 */
export function readPurchasedTemplates(): PurchasedTemplate[] {
  return memoryMatchesCurrentProfile()
    ? (cloudMemory?.purchasedTemplates ?? [])
    : [];
}

/** Client-side dedupe by orderCode (server already dedupes). */
function dedupePurchasedTemplates(
  entries: PurchasedTemplate[] | undefined,
): PurchasedTemplate[] {
  if (!Array.isArray(entries)) return [];
  const byKey = new Map<string, PurchasedTemplate>();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const code = String(entry.orderCode ?? '').trim().toUpperCase();
    const key =
      code ||
      `${String(entry.storeSlug ?? '').trim().toLowerCase()}|${String(entry.templateSlug ?? '').trim().toLowerCase()}`;
    if (!key || key === '|') continue;
    if (!byKey.has(key)) byKey.set(key, entry);
  }
  return [...byKey.values()].filter(
    (entry) => String(entry.status ?? '').trim().toLowerCase() !== 'archived',
  );
}

/** Quarantined local pending orders for the signed-in email. */
export function getUnsyncedLocalOrders(email?: string): UnsyncedLocalOrder[] {
  if (!unsyncedMemory) return [];
  const wanted = (email ?? getStoredGoogleProfile()?.email ?? '').trim().toLowerCase();
  if (wanted && wanted !== unsyncedMemory.email) return [];
  return unsyncedMemory.orders;
}

// ---------------------------------------------------------------------------
// Credential / session identity
// ---------------------------------------------------------------------------

/** Remember the GIS ID token for this tab session only. */
export function rememberGoogleCredential(credential: string): void {
  try {
    safeSessionSet(GOOGLE_CREDENTIAL_KEY, credential);
  } catch {
    // Session storage unavailable: sync falls back to Supabase token.
  }
}

function storedCredential(): string {
  try {
    return sessionStorage.getItem(GOOGLE_CREDENTIAL_KEY) ?? '';
  } catch {
    return '';
  }
}

function credentialEmail(credential: string): string {
  if (!credential) return '';
  try {
    return decodeGoogleCredentialJwt(credential).email.trim().toLowerCase();
  } catch {
    return '';
  }
}

interface SessionIdentity {
  email: string;
  userId: string;
  accessToken: string;
}

async function sessionIdentity(): Promise<SessionIdentity | null> {
  try {
    const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
    const session = data.session;
    if (!session?.user?.email || !session.access_token) return null;
    return {
      email: session.user.email.trim().toLowerCase(),
      userId: session.user.id,
      accessToken: session.access_token,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Wipes (sign-out / account switch)
// ---------------------------------------------------------------------------

function clearPendingSave(): void {
  pendingSave = {};
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
}

function wipeMemory(): void {
  cloudMemory = null;
  unsyncedMemory = null;
  lastHydratedEmail = '';
  lastSyncAt = 0;
  lastSyncError = null;
  clearPendingSave();
}

function dispatchWipeEvents(nextEmail = ''): void {
  dispatch('sketch-favorites-changed');
  dispatch('sketch-template-likes-changed');
  dispatch(USER_SYNCED_EVENT);
  // CODE-2: mounted widgets (support chat) abort + reset on this.
  dispatch(ACCOUNT_SWITCHED_EVENT, { email: nextEmail });
}

// BUN-02: stampLocalStateOwner moved to cloudQueue.ts (light, no
// supabase) so favorites/entry never statically import this module.
// Re-exported for existing importers; internal callers use the
// imported binding directly.
export { stampLocalStateOwner };

function localStateOwner(): string {
  try {
    return (localStorage.getItem(USER_STATE_OWNER_KEY) ?? '').trim().toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Sign-out: wipe user-scoped memory + every user-scoped
 * localStorage/sessionStorage key (stores/orders/favorites/drafts/
 * identity — userScope.ts enumerates them). Cloud state is untouched
 * and restores on next sign-in.
 */
export function clearUserCache(): void {
  clearGoogleIdentityCallback(); // F6 singleton
  authEpoch += 1;
  knownEmail = '';
  wipeMemory();
  wipeUserScopedStorage(false);
  dispatchWipeEvents('');
}

/**
 * Account switch: same wipe, but the identity keys survive for the
 * caller to overwrite with the new account immediately. The old
 * GIS credential is dropped; a credential already remembered for
 * the new account is preserved.
 */
export function wipeForAccountSwitch(nextEmail: string): void {
  clearGoogleIdentityCallback(); // F6 singleton
  authEpoch += 1;
  knownEmail = nextEmail.trim().toLowerCase();
  wipeMemory();
  // Preserve a GIS credential that already belongs to the NEW
  // account (sign-in handlers remember it before dispatching);
  // the previous account's credential is always dropped.
  const credential = storedCredential();
  const keepCredential =
    credential && credentialEmail(credential) === knownEmail ? credential : '';
  wipeUserScopedStorage(true);
  if (keepCredential) rememberGoogleCredential(keepCredential);
  dispatchWipeEvents(knownEmail);
}

// ---------------------------------------------------------------------------
// Account switch («تبديل الحساب») — real Google account chooser
// ---------------------------------------------------------------------------
//
// Architecture choice (2026-12-14): the navbar/order identity is a
// GIS ID token (VITE_GOOGLE_CLIENT_ID, JS origins only — no
// redirect_uri is registered for it), so a hand-built
// accounts.google.com/o/oauth2/v2/auth?id_token redirect would die
// with redirect_uri_mismatch. The merchant portal already signs in
// through Supabase Auth's Google provider (callback configured and
// live), /api/user/sync accepts the Supabase Bearer session, and
// portal RLS needs that session — so the switch is a full-page
// Supabase signInWithOAuth with queryParams prompt=select_account,
// which Supabase forwards to Google: the account chooser ALWAYS
// shows, even with a single Google session in the browser. The
// old behavior (sign out + GIS revoke, then hope the button popup
// offers another account) silently re-selected the same account.
//
// Sequence: save post_auth_return_hash → wipe user-scoped caches /
// identity / credential (clearUserCache) + admin token →
// disableAutoSelect → supabase signOut({scope:'local'}) → redirect.
// Cancelling the chooser therefore lands signed-out (the wipe is
// deliberate: the next account must never inherit this one's
// stores/orders/favorites/drafts or the admin device session).

export const POST_AUTH_RETURN_HASH_KEY = 'post_auth_return_hash';
const POST_AUTH_RETURN_TTL_MS = 30 * 60 * 1000;
let switchInFlight = false;

/** A hash route safe to restore after OAuth (never a token/error hash). */
function sanitizeReturnHash(raw: string | undefined): string {
  const hash = (raw ?? '').trim();
  if (
    !hash.startsWith('#') ||
    hash.length > 200 ||
    /[\s<>"']/.test(hash) ||
    hash.includes('access_token') ||
    hash.includes('error=') ||
    hash.includes('error_description') ||
    hash.includes('type=recovery')
  ) {
    return '#/';
  }
  return hash === '#' ? '#/' : hash;
}

function savePostAuthReturnHash(hash: string): void {
  try {
    safeSessionSet(
      POST_AUTH_RETURN_HASH_KEY,
      JSON.stringify({ hash, at: Date.now() }),
    );
  } catch {
    // Session storage unavailable: the switch still works, the
    // user just lands on home after choosing the account.
  }
}

/** Read + remove the saved return hash; '' when absent/stale. */
function consumePostAuthReturnHash(): string {
  try {
    const raw = sessionStorage.getItem(POST_AUTH_RETURN_HASH_KEY);
    sessionStorage.removeItem(POST_AUTH_RETURN_HASH_KEY);
    if (!raw) return '';
    const parsed = safeJsonParse(raw) as { hash?: unknown; at?: unknown };
    if (typeof parsed?.hash !== 'string') return '';
    if (typeof parsed.at === 'number' && Date.now() - parsed.at > POST_AUTH_RETURN_TTL_MS) {
      return '';
    }
    return sanitizeReturnHash(parsed.hash);
  } catch {
    return '';
  }
}

export interface SwitchGoogleAccountResult {
  /** True when the browser is navigating to Google's chooser. */
  ok: boolean;
  /** Supabase unconfigured: signed out + grant revoked; the GIS
   *  button (whose popup is Google's chooser) is the way back in. */
  fallback?: boolean;
  messageAr?: string;
}

/**
 * «تبديل الحساب»: wipe this account everywhere, then full-page
 * redirect to Google's account chooser (prompt=select_account).
 * `returnHash` defaults to the current hash route; the callback
 * (handlePostAuthReturn, wired in initUserSync) mirrors the new
 * session into sketch_customer_google_account, hydrates
 * /api/user/sync and restores the hash. Callers show the loading
 * state («جاري فتح حسابات Google...») until this resolves — on
 * success the page unloads, so it effectively never does.
 */
export async function switchGoogleAccount(opts?: {
  returnHash?: string;
}): Promise<SwitchGoogleAccountResult> {
  if (switchInFlight) return { ok: true };
  switchInFlight = true;
  const previousEmail = getStoredGoogleProfile()?.email ?? '';
  savePostAuthReturnHash(
    sanitizeReturnHash(opts?.returnHash ?? window.location.hash),
  );
  clearUserCache();
  clearAdminSessionStorage();
  disableGoogleAutoSelect();
  dispatch('sketch-client-google-change');

  if (!supabase) {
    revokeGoogleGrant(previousEmail);
    switchInFlight = false;
    consumePostAuthReturnHash();
    return {
      ok: false,
      fallback: true,
      messageAr: 'تم تسجيل الخروج — اختر الحساب الآخر من زر تسجيل الدخول بجوجل.',
    };
  }

  try {
    // Local scope: drop this device's Supabase session without
    // revoking the account's sessions on other devices. Awaited
    // (bounded) so the token is gone before the redirect unloads
    // the page and the chooser cannot bounce back into it.
    await Promise.race([
      supabase.auth.signOut({ scope: 'local' }).catch(() => undefined),
      new Promise((resolve) => window.setTimeout(resolve, 3000)),
    ]);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        // Bare origin+path: always an allowed redirect (the hash
        // route travels in post_auth_return_hash instead, because
        // Supabase overwrites the hash with #access_token=…).
        redirectTo: `${window.location.origin}${window.location.pathname || '/'}`,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
    return { ok: true };
  } catch (err) {
    switchInFlight = false;
    consumePostAuthReturnHash();
    const detail = err instanceof Error ? err.message : '';
    return {
      ok: false,
      messageAr: `تعذّر فتح حسابات Google${detail ? ` (${detail})` : ''} — سجّل دخولك من زر جوجل.`,
    };
  }
}

/**
 * OAuth callback for the account switch (runs once from
 * initUserSync). Triggered by a fresh post_auth_return_hash, not
 * by the URL hash: supabase-js (detectSessionInUrl) parses
 * #access_token=… itself and clears the hash, and an
 * #error=access_denied hash (chooser cancelled) is left behind —
 * both must end back on the saved route. On a session, mirror it
 * into sketch_customer_google_account (navbar/order identity),
 * hydrate /api/user/sync with the Bearer session, then restore
 * the return hash + fire hashchange so App routing follows.
 * A different real route already in the URL (back-button return
 * from the chooser) is never hijacked.
 */
async function handlePostAuthReturn(): Promise<void> {
  const returnHash = consumePostAuthReturnHash();
  if (!returnHash) return;
  if ((window.location.hash || '').includes('type=recovery')) return;
  let session: Awaited<
    ReturnType<NonNullable<typeof supabase>['auth']['getSession']>
  >['data']['session'] = null;
  try {
    const { data } = (await supabase?.auth.getSession()) ?? {
      data: { session: null },
    };
    session = data.session;
  } catch {
    session = null;
  }
  if (session?.user?.email) {
    const profile = supabaseUserToGoogleProfile(session.user);
    if (knownEmail && knownEmail !== profile.email) {
      wipeForAccountSwitch(profile.email);
    }
    knownEmail = profile.email;
    storeGoogleProfile(profile);
    try {
      safeLocalSet('sketch_client_email', profile.email);
    } catch {
      // Ignore.
    }
    dispatch('sketch-client-google-change', profile);
    void hydrateUserState(true);
  } else {
    // Chooser cancelled / OAuth error: already wiped + signed
    // out; just refresh the signed-out UI on the restored route.
    dispatch('sketch-client-google-change');
  }
  const currentHash = window.location.hash || '';
  const isAuthHash =
    currentHash.includes('access_token') ||
    currentHash.includes('error=') ||
    currentHash.includes('error_description');
  if (
    currentHash === '' ||
    currentHash === '#' ||
    isAuthHash ||
    currentHash === returnHash
  ) {
    try {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search + returnHash,
      );
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch {
      // Routing stays on home; identity + sync already applied.
    }
  }
}

// ---------------------------------------------------------------------------
// Apply a sync/save response
// ---------------------------------------------------------------------------

function localProfileFor(effectiveEmail: string): Record<string, unknown> {
  const profile = getStoredGoogleProfile();
  if (!profile || profile.email.trim().toLowerCase() !== effectiveEmail) return {};
  return {
    name: profile.name,
    email: profile.email,
    ...(profile.picture ? { picture: profile.picture } : {}),
  };
}

function localFavorites(): string[] {
  const raw = readJson(FAVORITES_KEY);
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
}

function localDrafts(): Record<string, Record<string, unknown>> {
  const draft = readJson(STUDIO_DRAFT_KEY);
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return {};
  // STEP1: a meta-only local record (quota-sized draft lives in
  // IndexedDB) must never reach the cloud — it would replace the
  // full cloud draft with a template stamp. The Studio autosave
  // queueSaveStudioDraft path carries the full draft instead.
  const cfg = (draft as Record<string, unknown>).storeConfig;
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return {};
  try {
    if (JSON.stringify(draft).length > MAX_DRAFT_BYTES) return {};
  } catch {
    return {};
  }
  return { studio: draft as Record<string, unknown> };
}

function applyMergedState(res: SyncResponse, sessionUserId = ''): void {
  const email = (res.email ?? '').trim().toLowerCase();
  // Favorites: union already applied server-side; write + notify.
  // Zero-data-loss: an empty cloud list never wipes non-empty local
  // favorites. A deliberate un-heart-all writes the empty list
  // locally first (favorites.ts) and sends favoritesAllowEmpty, so
  // by the time its response lands local is already empty and this
  // guard does not block it; account switch wipes local first too.
  if (
    Array.isArray(res.favorites) &&
    !isEmptyOverwrite(localFavorites().length, res.favorites.length)
  ) {
    writeJson(FAVORITES_KEY, res.favorites);
    dispatch('sketch-favorites-changed');
  }
  // Profile: refresh the stored Google profile. When the response
  // email differs from the stored profile (Supabase-session account),
  // never carry the old account's name/picture over.
  if (email) {
    const current = getStoredGoogleProfile();
    const sameAccount = current?.email.trim().toLowerCase() === email;
    const resName = typeof res.profile?.name === 'string' ? res.profile.name : '';
    const resPicture = typeof res.profile?.picture === 'string' ? res.profile.picture : '';
    const merged: GoogleUserProfile = {
      sub: sameAccount ? (current?.sub ?? email) : sessionUserId || email,
      email,
      name: resName || (sameAccount ? (current?.name ?? '') : '') || email.split('@')[0],
      picture: resPicture || (sameAccount ? current?.picture : undefined),
      email_verified: sameAccount ? (current?.email_verified ?? true) : true,
    };
    storeGoogleProfile(merged);
    try {
      safeLocalSet('sketch_client_email', email);
    } catch {
      // Ignore.
    }
  }
  // Studio draft: cloud wins only when it is real and newer (the
  // server merge already guarantees non-empty; compare savedAt so a
  // just-edited local draft is never clobbered by an older cloud one).
  const cloudDraft = res.drafts?.studio;
  if (res.draftConflicts?.includes('studio')) {
    // MT-1: this tab edited from a stale revision; the server kept
    // the newer draft. Never overwrite the local draft with it
    // silently — Studio shows the Arabic conflict banner and the
    // merchant chooses which copy wins.
    dispatch(STUDIO_DRAFT_CONFLICT_EVENT, {
      serverRevision:
        typeof cloudDraft?.revision === 'string' ? cloudDraft.revision : '',
    });
  } else if (cloudDraft && typeof cloudDraft === 'object') {
    const local = readJson(STUDIO_DRAFT_KEY) as Record<string, unknown> | null;
    const sameRevision =
      typeof cloudDraft.revision === 'string' &&
      cloudDraft.revision !== '' &&
      cloudDraft.revision === local?.revision;
    const cloudAt = Date.parse(String(cloudDraft.savedAt ?? '')) || 0;
    const localAt = Date.parse(String(local?.savedAt ?? '')) || 0;
    if (!sameRevision && (!local || cloudAt >= localAt)) {
      // STEP1: cloud draft lands in BOTH layers (local mirror/meta
      // + IndexedDB full copy) so a quota-sized cloud draft is not
      // lost to a failed localStorage write.
      void import('./studioDraftStore')
        .then((m) =>
          m.writeStudioDraft(
            cloudDraft as unknown as Parameters<
              typeof m.writeStudioDraft
            >[0],
          ),
        )
        .catch(() => writeJson(STUDIO_DRAFT_KEY, cloudDraft));
      dispatch(STUDIO_DRAFT_HYDRATED_EVENT);
    }
  }
  // Stores/orders: ONLY a /api/user/sync response carries them
  // (save-state omits them). Overwrite memory wholesale — no merge
  // with anything local — then prune stale local records.
  if (email && Array.isArray(res.stores) && Array.isArray(res.orders)) {
    const stores = res.stores.filter(
      (s) => (s.status ?? '').trim().toLowerCase() !== 'archived',
    );
    const orders = res.orders.filter((o) => o.status !== 'archived');
    const purchasedTemplates = dedupePurchasedTemplates(res.purchasedTemplates);
    cloudMemory = { email, stores, orders, purchasedTemplates, syncedAt: Date.now() };
    lastSyncAt = cloudMemory.syncedAt;
    lastSyncError = null;
    writeJson(USER_STORES_CACHE_KEY, stores);
    writeJson(USER_ORDERS_CACHE_KEY, orders);
    writeJson(USER_PURCHASED_TEMPLATES_CACHE_KEY, purchasedTemplates);

    const cloudOrderCodes = new Set(
      orders.map((o) => (o.orderCode ?? '').trim().toUpperCase()).filter(Boolean),
    );
    const cloudSlugs = new Set(
      [...stores.map((s) => s.slug), ...orders.map((o) => o.slug)]
        .map((slug) => (slug ?? '').trim().toLowerCase())
        .filter(Boolean),
    );
    let loggedMerchant = '';
    try {
      loggedMerchant = localStorage.getItem(LOGGED_MERCHANT_KEY) ?? '';
    } catch {
      // Ignore.
    }
    const pruned = pruneLocalStoreOrderRecords({
      email,
      cloudOrderCodes,
      cloudSlugs,
      ordersRaw: readJson(LOCAL_ORDER_REQUESTS_KEY),
      storesRaw: readJson(LOCAL_TENANT_STORES_KEY),
      loggedMerchant,
    });
    if (pruned.keptOrders.length > 0) writeJson(LOCAL_ORDER_REQUESTS_KEY, pruned.keptOrders);
    else removeKey(LOCAL_ORDER_REQUESTS_KEY);
    if (Object.keys(pruned.keptStores).length > 0) {
      writeJson(LOCAL_TENANT_STORES_KEY, pruned.keptStores);
    } else {
      removeKey(LOCAL_TENANT_STORES_KEY);
    }
    if (pruned.removeLoggedMerchant) removeKey(LOGGED_MERCHANT_KEY);
    unsyncedMemory = { email, orders: pruned.unsynced };
  }
  writeJson(USER_STATE_CACHE_KEY, {
    email: email || getStoredGoogleProfile()?.email || '',
    cloudState: res.cloudState === true,
    saved: res.saved === true,
    syncedAt: new Date().toISOString(),
    warnings: res.warnings ?? [],
  });
  dispatch(USER_SYNCED_EVENT, res);
  dispatch('sketch-client-google-change');
}

// ---------------------------------------------------------------------------
// Hydrate (POST /api/user/sync)
// ---------------------------------------------------------------------------

let hydrateInFlight: { email: string; promise: Promise<SyncResponse | null> } | null = null;

function syntheticFromMemory(email: string): SyncResponse | null {
  if (!cloudMemory || cloudMemory.email !== email) return null;
  return {
    ok: true,
    email,
    stores: cloudMemory.stores,
    orders: cloudMemory.orders,
    purchasedTemplates: cloudMemory.purchasedTemplates,
  };
}

/**
 * Hydrate from cloud on sign-in. Idempotent per email per page load
 * unless `force` (refresh buttons / polling). `throttleMs` lets the
 * 20s مواقعي poll reuse a just-landed sync instead of POSTing again.
 * Returns the sync response (or the in-memory overwrite when
 * throttled/already hydrated); null when signed out or unreachable —
 * authenticated lists then stay empty, never locally merged.
 */
export function hydrateUserState(
  force = false,
  opts?: { throttleMs?: number },
): Promise<SyncResponse | null> {
  const profileEmail = getStoredGoogleProfile()?.email?.trim().toLowerCase() ?? '';
  const credEmail = credentialEmail(storedCredential());
  // Dedupe by the credential account when present: mid-switch the
  // profile may already be the new account while an old-account
  // sync is still in flight (those must chain, not dedupe).
  const requestedEmail = credEmail || profileEmail;
  if (hydrateInFlight) {
    if (!requestedEmail || hydrateInFlight.email === requestedEmail) {
      return hydrateInFlight.promise;
    }
    // Account switched mid-flight: let the old sync settle (its
    // response is epoch-discarded), then sync the new account.
    return hydrateInFlight.promise.then(() => hydrateUserState(force, opts));
  }
  const promise = (async (): Promise<SyncResponse | null> => {
    try {
      const session = await sessionIdentity();
      const credential = storedCredential();
      const effectiveEmail =
        session?.email || credentialEmail(credential) || profileEmail;
      if (!effectiveEmail) return null;
      // Account switch: wipe the previous account's local state
      // BEFORE collecting favorites/drafts to send — they must never
      // merge into the new account.
      if (knownEmail && knownEmail !== effectiveEmail) {
        wipeForAccountSwitch(effectiveEmail);
      }
      // CODE-4: local favorites/draft merge ONLY when stamped as
      // this account's. Anonymous/legacy/other-account local state
      // is cleared here (before collecting the payload) so it can
      // never merge into — or display as — this account's.
      if (localStateOwner() !== effectiveEmail) {
        removeKey(FAVORITES_KEY);
        removeKey('sketch-template-likes-v1');
        removeKey(STUDIO_DRAFT_KEY);
        void import('./studioDraftStore')
          .then((m) => m.clearStudioDraftStore())
          .catch(() => undefined);
        dispatch('sketch-favorites-changed');
        dispatch('sketch-template-likes-changed');
      }
      try { safeLocalSet(USER_STATE_OWNER_KEY, effectiveEmail); } catch {}
      knownEmail = effectiveEmail;
      const epoch = authEpoch;
      if (!force && effectiveEmail === lastHydratedEmail) {
        return syntheticFromMemory(effectiveEmail);
      }
      if (
        opts?.throttleMs &&
        cloudMemory?.email === effectiveEmail &&
        Date.now() - lastSyncAt < opts.throttleMs
      ) {
        return syntheticFromMemory(effectiveEmail);
      }
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session) headers.Authorization = `Bearer ${session.accessToken}`;
      // Send the GIS credential only when it belongs to the effective
      // account (the server prefers the Bearer session anyway).
      const sendCredential =
        credential && credentialEmail(credential) === effectiveEmail ? credential : '';
      const res = await fetch('/api/user/sync', {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({
          ...(sendCredential ? { credential: sendCredential } : {}),
          profile: localProfileFor(effectiveEmail),
          favorites: localFavorites(),
          drafts: localDrafts(),
        }),
      });
      const data = (await res.json().catch(() => null)) as SyncResponse | null;
      if (epoch !== authEpoch) return null; // signed out / switched mid-flight
      if (!res.ok || !data?.ok) {
        lastSyncError = {
          email: effectiveEmail,
          status: res.status,
          messageAr:
            data?.messageAr ||
            'تعذّر تحميل متاجرك دلوقتي — اتأكد من الاتصال وجرّب «تحديث الحالة».',
        };
        return null;
      }
      lastHydratedEmail = (data.email ?? effectiveEmail).trim().toLowerCase();
      knownEmail = lastHydratedEmail;
      applyMergedState(data, session?.userId ?? '');
      return data;
    } catch {
      return null;
    } finally {
      // Safe unconditional clear: a chained switch-sync starts only
      // after this promise settles, i.e. after this finally runs.
      hydrateInFlight = null;
    }
  })();
  hydrateInFlight = { email: requestedEmail, promise };
  return promise;
}

// ---------------------------------------------------------------------------
// Save state (POST /api/user/save-state)
// ---------------------------------------------------------------------------

export interface SaveStateInput {
  profile?: Record<string, unknown>;
  favorites?: string[];
  favoritesReplace?: boolean;
  favoritesAllowEmpty?: boolean;
  drafts?: Record<string, Record<string, unknown>>;
}

let saveTimer: number | null = null;
let pendingSave: SaveStateInput = {};

/**
 * Debounced cloud save (favorite / studio / profile). Only when
 * signed in; merges multiple rapid calls into one request. The
 * response's merged state is applied so another device's additions
 * appear here too — except favorites during a deliberate replace,
 * where the local list is already the truth. A response landing
 * after sign-out/switch is discarded (authEpoch).
 */
export function queueSaveUserState(input: SaveStateInput): void {
  const profile = getStoredGoogleProfile();
  if (!profile?.email && !storedCredential()) return;
  // CODE-4: a save stamped for a different account never rides into
  // the current account's cloud state.
  const stamp = localStateOwner();
  const profileEmail = profile?.email?.trim().toLowerCase() ?? '';
  if (stamp && profileEmail && stamp !== profileEmail) return;
  pendingSave = {
    ...pendingSave,
    ...input,
    profile: { ...(pendingSave.profile ?? {}), ...(input.profile ?? {}) },
    drafts: { ...(pendingSave.drafts ?? {}), ...(input.drafts ?? {}) },
  };
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const payload = pendingSave;
    pendingSave = {};
    saveTimer = null;
    const epoch = authEpoch;
    void (async () => {
      try {
        const session = await sessionIdentity();
        const credential = storedCredential();
        const effectiveEmail =
          session?.email ||
          credentialEmail(credential) ||
          getStoredGoogleProfile()?.email?.trim().toLowerCase() ||
          '';
        if (!effectiveEmail) return;
        if (knownEmail && knownEmail !== effectiveEmail) return;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (session) headers.Authorization = `Bearer ${session.accessToken}`;
        const sendCredential =
          credential && credentialEmail(credential) === effectiveEmail ? credential : '';
        const res = await fetch('/api/user/save-state', {
          method: 'POST',
          headers,
          cache: 'no-store',
          body: JSON.stringify({ ...(sendCredential ? { credential: sendCredential } : {}), ...payload }),
        });
        const data = (await res.json().catch(() => null)) as SyncResponse | null;
        if (epoch !== authEpoch) return;
        if (res.ok && data?.ok) applyMergedState(data, session?.userId ?? '');
      } catch {
        // Local state is saved; cloud retries on next change/sign-in.
      }
    })();
  }, 1200);
}

/** Favorite toggle write path (replace = deliberate un-heart allowed). */
export function queueSaveFavorites(favorites: string[]): void {
  queueSaveUserState({
    favorites,
    favoritesReplace: true,
    favoritesAllowEmpty: favorites.length === 0,
  });
}

/** Studio draft write path (oversized drafts stay device-local). */
export function queueSaveStudioDraft(draft: Record<string, unknown>): void {
  stampLocalStateOwner();
  try {
    if (JSON.stringify(draft).length > MAX_DRAFT_BYTES) return;
  } catch {
    return;
  }
  queueSaveUserState({ drafts: { studio: draft } });
}

/** Profile write path. */
export function queueSaveProfile(profile: Record<string, unknown>): void {
  queueSaveUserState({ profile });
}

// ---------------------------------------------------------------------------
// Unsynced local pending order: upload / delete (notice actions)
// ---------------------------------------------------------------------------

function removeLocalOrderRecord(orderCode: string, email: string): void {
  const raw = readJson(LOCAL_ORDER_REQUESTS_KEY);
  if (!Array.isArray(raw)) return;
  const kept = (raw as unknown[]).filter((item) => {
    if (!item || typeof item !== 'object') return true;
    const row = item as Record<string, unknown>;
    const owner = String(row.customerEmail ?? row.customer_email ?? row.email ?? '')
      .trim()
      .toLowerCase();
    return !(localOrderCode(row) === orderCode && owner === email);
  });
  if (kept.length > 0) writeJson(LOCAL_ORDER_REQUESTS_KEY, kept);
  else removeKey(LOCAL_ORDER_REQUESTS_KEY);
}

/** «حذف» on the unsynced notice: drop the quarantined local record. */
export function deleteUnsyncedLocalOrder(orderCode: string): void {
  const code = orderCode.trim().toUpperCase();
  if (!unsyncedMemory) return;
  removeLocalOrderRecord(code, unsyncedMemory.email);
  unsyncedMemory = {
    ...unsyncedMemory,
    orders: unsyncedMemory.orders.filter((o) => o.orderCode !== code),
  };
  dispatch(USER_SYNCED_EVENT);
}

export interface UploadUnsyncedResult {
  ok: boolean;
  messageAr: string;
}

/**
 * «رفع للسحابة الآن»: replay the quarantined local pending order
 * into POST /api/orders/resend (full payload resurrects an order
 * that never reached the DB; SEC-3: the owner's Supabase session
 * JWT rides as an Authorization header — the handler 401s without
 * a verified owner/admin credential, same as the مواقعي resend
 * button). On success
 * the local record is deleted and lists re-overwrite from a fresh
 * /api/user/sync, where the order now appears as a normal cloud row.
 */
export async function uploadUnsyncedLocalOrder(
  orderCode: string,
  turnstileToken?: string,
): Promise<UploadUnsyncedResult> {
  if (!turnstileToken) {
    return { ok: false, messageAr: TURNSTILE_FAILED_AR };
  }
  const code = orderCode.trim().toUpperCase();
  const entry = unsyncedMemory?.orders.find((o) => o.orderCode === code);
  if (!entry) {
    return { ok: false, messageAr: 'الطلب المحلي ده مش موجود على الجهاز خلاص.' };
  }
  const raw = entry.raw;
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const amountNum =
    typeof raw.amount === 'number' ? raw.amount : Number(raw.amount);
  try {
    const session = await sessionIdentity();
    const res = await fetch('/api/orders/resend', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
      },
      body: JSON.stringify({
        turnstileToken,
        orderCode: entry.orderCode,
        storeName: entry.brandName,
        storeSlug: entry.slug,
        templateSlug: str(raw.templateId) || str(raw.template_id),
        planId: str(raw.selectedPlan) || str(raw.planId) || str(raw.plan_id),
        amountEgp: Number.isFinite(amountNum) ? amountNum : null,
        paymentMethod: str(raw.paymentMethod) || str(raw.payment_method) || 'instapay',
        customerName: str(raw.clientName) || str(raw.customerName) || entry.brandName,
        customerEmail: entry.customerEmail,
        customerPhone: str(raw.whatsappNumber) || str(raw.customerPhone),
        receiptUrl:
          str(raw.receiptPath) || str(raw.receiptImageUrl) || str(raw.receiptUrl),
        notes: str(raw.notes),
        studioConfig: raw.customStoreConfig ?? raw.store_config ?? null,
      }),
    });
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      messageAr?: string;
      errorAr?: string;
    } | null;
    if (!res.ok || !body?.ok) {
      return {
        ok: false,
        messageAr:
          body?.messageAr ||
          body?.errorAr ||
          `تعذّر تسجيل الطلب دلوقتي — جرّب تاني أو كلّمنا واتساب.`,
      };
    }
    deleteUnsyncedLocalOrder(code);
    await hydrateUserState(true);
    return { ok: true, messageAr: 'تم تسجيل الطلب ✓ هيظهر دلوقتي في طلباتك ومواقعي.' };
  } catch {
    return {
      ok: false,
      messageAr: 'تعذّر تسجيل الطلب — اتأكد من الاتصال وجرّب تاني.',
    };
  }
}

// ---------------------------------------------------------------------------
// App-level wiring
// ---------------------------------------------------------------------------

let syncInitialized = false;

/**
 * App-level wiring (call once): hydrate when a stored profile or
 * Supabase session already exists, and on every later sign-in
 * (Google change event / Supabase SIGNED_IN). Sign-out in another
 * tab (profile key removed) wipes this tab's user-scoped memory too.
 */
export function initUserSync(): void {
  if (syncInitialized || typeof window === 'undefined') return;
  syncInitialized = true;
  // Account-switch OAuth callback: mirror the new session, hydrate
  // /api/user/sync, restore post_auth_return_hash (no-op without a
  // fresh saved return hash — portal sign-in/recovery untouched).
  void handlePostAuthReturn();
  const onIdentitySignal = () => {
    const profileEmail = getStoredGoogleProfile()?.email?.trim().toLowerCase() ?? '';
    if (!profileEmail) {
      // Signed out (here or another tab): wipe memory + storage.
      // A live Supabase session re-mirrors its profile via the
      // portal before hydrating, so this never strands it.
      if (knownEmail) clearUserCache();
      return;
    }
    void hydrateUserState(true, { throttleMs: 5000 });
  };
  if (getStoredGoogleProfile()?.email || storedCredential()) {
    void hydrateUserState();
  } else {
    // Session-only identity (portal OAuth, profile mirror gone) or a
    // stale cache from a previous user with no identity at all.
    void sessionIdentity().then((session) => {
      if (session) void hydrateUserState();
      else if (knownEmail) clearUserCache();
    });
  }
  window.addEventListener('sketch-client-google-change', onIdentitySignal);
  window.addEventListener('storage', (e) => {
    if (e.key === 'sketch_customer_google_account' || e.key === null) {
      onIdentitySignal();
    }
  });
  try {
    supabase?.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session?.user?.email) {
        const email = session.user.email.trim().toLowerCase();
        if (knownEmail && knownEmail !== email) wipeForAccountSwitch(email);
        void hydrateUserState(true, { throttleMs: 5000 });
      } else if (event === 'SIGNED_OUT') {
        // Boot-time SIGNED_OUT with a live GIS profile must not wipe
        // the Google identity; a real sign-out clears the profile
        // first, so profile-absent here means wipe.
        if (!getStoredGoogleProfile()?.email && knownEmail) clearUserCache();
      }
    });
  } catch {
    // Supabase unconfigured: GIS path still hydrates.
  }
}
