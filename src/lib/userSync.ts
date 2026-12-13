// Sketch Order — M4 user cloud sync, frontend (2026-12-13, Worker C).
//
// On Google sign-in (navbar GIS or merchant-portal Supabase OAuth)
// hydrateUserState() POSTs the device's local profile / favorites /
// studio draft to /api/user/sync; the server merges them into the
// cloud user_state row (no empty overwrite) and returns the merged
// state + the owner's stores/orders by normalized email. We apply
// the result locally so مواقعي, favorites, studio and the dashboard
// all light up from the cloud on any device.
//
// saveUserState() is the write path for favorite toggles, studio
// draft saves and profile changes (debounced, fire-and-forget —
// local state is already saved; cloud failure never breaks the UI).
//
// Sign-out clears every user cache key below (cloud state restores
// on next sign-in); device order records (sketch_order_client_
// requests / sketch_tenant_stores) stay — they are email-filtered
// in every list and may hold local-only orders not yet in cloud.
import { supabase } from './supabase';
import { getStoredGoogleProfile, storeGoogleProfile } from '../services/googleAuthService';
import type { GoogleUserProfile } from '../types';

export const USER_STORES_CACHE_KEY = 'sketch_user_stores_cache';
export const USER_ORDERS_CACHE_KEY = 'sketch_user_orders_cache';
export const USER_STATE_CACHE_KEY = 'sketch_user_state_cache';
export const GOOGLE_CREDENTIAL_KEY = 'sketch_google_credential';
export const USER_SYNCED_EVENT = 'sketch-user-synced';
export const STUDIO_DRAFT_HYDRATED_EVENT = 'sketch-studio-draft-hydrated';

const FAVORITES_KEY = 'sketch-favorites';
const STUDIO_DRAFT_KEY = 'sketch_studio_draft_v1';
const MAX_DRAFT_BYTES = 900_000;

/** localStorage keys cleared on sign-out (user cache + user state). */
export const USER_CACHE_KEYS = [
  USER_STORES_CACHE_KEY,
  USER_ORDERS_CACHE_KEY,
  USER_STATE_CACHE_KEY,
  'sketch_customer_google_account',
  'sketch_client_email',
  FAVORITES_KEY,
  STUDIO_DRAFT_KEY,
] as const;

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

interface SyncResponse {
  ok: boolean;
  email?: string;
  cloudState?: boolean;
  saved?: boolean;
  profile?: Record<string, unknown>;
  favorites?: string[];
  drafts?: Record<string, Record<string, unknown>>;
  stores?: SyncedStore[];
  orders?: SyncedOrder[];
  warnings?: string[];
  messageAr?: string;
}

const readJson = (key: string): unknown => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
};

const writeJson = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode / full storage: cloud state still applies in-memory.
  }
};

/** Remember the GIS ID token for this tab session only. */
export function rememberGoogleCredential(credential: string): void {
  try {
    sessionStorage.setItem(GOOGLE_CREDENTIAL_KEY, credential);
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

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
    if (data.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
    }
  } catch {
    // No Supabase session: the Google credential in the body is used.
  }
  return headers;
}

function localProfile(): Record<string, unknown> {
  const profile = getStoredGoogleProfile();
  if (!profile) return {};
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
  try {
    if (JSON.stringify(draft).length > MAX_DRAFT_BYTES) return {};
  } catch {
    return {};
  }
  return { studio: draft as Record<string, unknown> };
}

function applyMergedState(res: SyncResponse): void {
  // Favorites: union already applied server-side; write + notify.
  if (Array.isArray(res.favorites)) {
    writeJson(FAVORITES_KEY, res.favorites);
    try {
      window.dispatchEvent(new CustomEvent('sketch-favorites-changed'));
    } catch {
      // Non-browser context.
    }
  }
  // Profile: refresh the stored Google profile fields we know.
  const current = getStoredGoogleProfile();
  if (current && res.profile && typeof res.profile === 'object') {
    const merged: GoogleUserProfile = {
      ...current,
      name: typeof res.profile.name === 'string' && res.profile.name ? res.profile.name : current.name,
      picture:
        typeof res.profile.picture === 'string' && res.profile.picture
          ? res.profile.picture
          : current.picture,
      email:
        typeof res.profile.email === 'string' && res.profile.email
          ? res.profile.email
          : current.email,
    };
    storeGoogleProfile(merged);
    try {
      localStorage.setItem('sketch_client_email', merged.email);
    } catch {
      // Ignore.
    }
  }
  // Studio draft: cloud wins only when it is real and newer (the
  // server merge already guarantees non-empty; compare savedAt so a
  // just-edited local draft is never clobbered by an older cloud one).
  const cloudDraft = res.drafts?.studio;
  if (cloudDraft && typeof cloudDraft === 'object') {
    const local = readJson(STUDIO_DRAFT_KEY) as Record<string, unknown> | null;
    const cloudAt = Date.parse(String(cloudDraft.savedAt ?? '')) || 0;
    const localAt = Date.parse(String(local?.savedAt ?? '')) || 0;
    if (!local || cloudAt >= localAt) {
      writeJson(STUDIO_DRAFT_KEY, cloudDraft);
      try {
        window.dispatchEvent(new CustomEvent(STUDIO_DRAFT_HYDRATED_EVENT));
      } catch {
        // Non-browser context.
      }
    }
  }
  if (Array.isArray(res.stores)) writeJson(USER_STORES_CACHE_KEY, res.stores);
  if (Array.isArray(res.orders)) writeJson(USER_ORDERS_CACHE_KEY, res.orders);
  writeJson(USER_STATE_CACHE_KEY, {
    email: res.email ?? current?.email ?? '',
    cloudState: res.cloudState === true,
    saved: res.saved === true,
    syncedAt: new Date().toISOString(),
    warnings: res.warnings ?? [],
  });
  try {
    window.dispatchEvent(new CustomEvent(USER_SYNCED_EVENT, { detail: res }));
    window.dispatchEvent(new CustomEvent('sketch-client-google-change'));
  } catch {
    // Non-browser context.
  }
}

let hydrateInFlight: Promise<SyncResponse | null> | null = null;
let lastHydratedEmail = '';

/**
 * Hydrate from cloud on sign-in. Idempotent per email per page load
 * unless `force` (tracking/dashboard refresh buttons). Returns null
 * when signed out or the endpoint is unreachable — local data stays.
 */
export function hydrateUserState(force = false): Promise<SyncResponse | null> {
  const profile = getStoredGoogleProfile();
  const credential = storedCredential();
  if (!profile?.email && !credential && !supabase) return Promise.resolve(null);
  if (!force && profile?.email && profile.email === lastHydratedEmail) {
    return Promise.resolve(null);
  }
  if (hydrateInFlight) return hydrateInFlight;
  hydrateInFlight = (async () => {
    try {
      const res = await fetch('/api/user/sync', {
        method: 'POST',
        headers: await authHeaders(),
        cache: 'no-store',
        body: JSON.stringify({
          ...(credential ? { credential } : {}),
          profile: localProfile(),
          favorites: localFavorites(),
          drafts: localDrafts(),
        }),
      });
      const data = (await res.json().catch(() => null)) as SyncResponse | null;
      if (!res.ok || !data?.ok) return null;
      lastHydratedEmail = data.email ?? profile?.email ?? '';
      applyMergedState(data);
      return data;
    } catch {
      return null;
    } finally {
      hydrateInFlight = null;
    }
  })();
  return hydrateInFlight;
}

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
 * where the local list is already the truth.
 */
export function queueSaveUserState(input: SaveStateInput): void {
  const profile = getStoredGoogleProfile();
  if (!profile?.email && !storedCredential()) return;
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
    void (async () => {
      try {
        const credential = storedCredential();
        const res = await fetch('/api/user/save-state', {
          method: 'POST',
          headers: await authHeaders(),
          cache: 'no-store',
          body: JSON.stringify({ ...(credential ? { credential } : {}), ...payload }),
        });
        const data = (await res.json().catch(() => null)) as SyncResponse | null;
        if (res.ok && data?.ok) applyMergedState(data);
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

/** Cached synced stores/orders (tracking + dashboard first paint). */
export function readSyncedStores(): SyncedStore[] {
  const raw = readJson(USER_STORES_CACHE_KEY);
  return Array.isArray(raw) ? (raw as SyncedStore[]) : [];
}

export function readSyncedOrders(): SyncedOrder[] {
  const raw = readJson(USER_ORDERS_CACHE_KEY);
  return Array.isArray(raw) ? (raw as SyncedOrder[]) : [];
}

/**
 * Sign-out: clear every user cache/state key + the session Google
 * credential. Cloud state is untouched and restores on next sign-in.
 */
export function clearUserCache(): void {
  lastHydratedEmail = '';
  pendingSave = {};
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  for (const key of USER_CACHE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore.
    }
  }
  try {
    sessionStorage.removeItem(GOOGLE_CREDENTIAL_KEY);
  } catch {
    // Ignore.
  }
  try {
    window.dispatchEvent(new CustomEvent('sketch-favorites-changed'));
    window.dispatchEvent(new CustomEvent(USER_SYNCED_EVENT));
  } catch {
    // Non-browser context.
  }
}

let syncInitialized = false;

/**
 * App-level wiring (call once): hydrate when a stored profile or
 * Supabase session already exists, and on every later sign-in
 * (Google change event / Supabase SIGNED_IN).
 */
export function initUserSync(): void {
  if (syncInitialized || typeof window === 'undefined') return;
  syncInitialized = true;
  const maybeHydrate = () => {
    if (getStoredGoogleProfile()?.email || storedCredential()) {
      void hydrateUserState();
    }
  };
  maybeHydrate();
  window.addEventListener('sketch-client-google-change', maybeHydrate);
  try {
    supabase?.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session?.user?.email) {
        void hydrateUserState();
      }
    });
  } catch {
    // Supabase unconfigured: GIS path still hydrates.
  }
}
