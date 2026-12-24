// Admin session LITE (FIX3 bundle): the synchronous shell state —
// events, auth hint, legacy-key wipe (runs on load, exactly as
// adminSession.ts did), in-memory session cache and the compat
// device check. The API surface (fetchAdminSession / login /
// logout / adminApiFetch / SSO) stays in adminSession.ts, which
// re-exports everything here; the App entry shell imports ONLY
// this module and dynamic-imports adminSession.ts on the admin
// route / open / logout, so a /store/:slug visitor never
// downloads the admin API code. Cookie-only rules unchanged:
// JS never reads/stores an admin token (see adminSession.ts).

import { ADMIN_SESSION_STORAGE_KEYS } from '../../config/admin-auth';

/** Fired (window) whenever the cached session state changes. */
export const ADMIN_SESSION_CHANGE_EVENT = 'sketch-admin-session-change';
/** Fired (window) when an admin API call answers 401 — back to gate. */
export const ADMIN_UNAUTHORIZED_EVENT = 'sketch-admin-unauthorized';

export interface AdminSessionState {
  authenticated: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  email: string | null;
  expiresAt: string | null;
  checkedAt: number;
}

export const UNAUTHENTICATED_ADMIN_SESSION: AdminSessionState = {
  authenticated: false,
  isOwner: false,
  isAdmin: false,
  email: null,
  expiresAt: null,
  checkedAt: 0,
};

export const ADMIN_SESSION_CACHE_TTL_MS = 30_000;

// UX24 P0-1: anonymous visitors must make ZERO /api/admin/session
// calls. Gate non-forced probes behind a non-sensitive auth hint
// (see adminSession.ts header). The hint grants nothing.
export const AUTH_HINT_KEY = 'sketch_auth_hint_v1';
export const hasAuthHint = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(AUTH_HINT_KEY) === '1') return true;
    if (window.localStorage.getItem('sketch_customer_google_account')) return true;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i) ?? '';
      if (key.startsWith('sb-') && key.endsWith('-auth-token')) return true;
    }
  } catch { /* storage unavailable: treat as anonymous */ }
  return false;
};
export const markAuthHint = (): void => {
  try { window.localStorage.setItem(AUTH_HINT_KEY, '1'); } catch {}
};
export const clearAuthHint = (): void => {
  try { window.localStorage.removeItem(AUTH_HINT_KEY); } catch {}
};

let cachedSession: AdminSessionState | null = null;

/** Wipe every legacy admin-token storage key from BOTH storages.
 *  Runs on module load (boot) and on account switch / logout. */
export const wipeLegacyAdminStorage = (): void => {
  if (typeof window === 'undefined') return;
  for (const key of [...ADMIN_SESSION_STORAGE_KEYS, 'sketch_admin_session']) {
    try {
      window.localStorage.removeItem(key);
    } catch {}
    try {
      window.sessionStorage.removeItem(key);
    } catch {}
  }
};

wipeLegacyAdminStorage();

const dispatchSessionChange = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(ADMIN_SESSION_CHANGE_EVENT, {
        detail: cachedSession ?? UNAUTHENTICATED_ADMIN_SESSION,
      }),
    );
  } catch {}
};

/** Internal: adminSession.ts records server-confirmed state here. */
export const setCachedAdminSession = (
  next: AdminSessionState,
): AdminSessionState => {
  const prev = cachedSession;
  cachedSession = next;
  if (
    !prev ||
    prev.authenticated !== next.authenticated ||
    prev.isOwner !== next.isOwner ||
    prev.email !== next.email
  ) {
    dispatchSessionChange();
  }
  return next;
};

/** Last known session state (null = never checked this page load). */
export const getCachedAdminSession = (): AdminSessionState | null =>
  cachedSession;

// The background probe is registered by adminSession.ts when that
// chunk loads; before that the device check is cache-only (the
// cache is empty at boot, so this matches the old first-render
// result without downloading the admin API code).
let sessionFetcher: (() => Promise<AdminSessionState>) | null = null;
export const registerAdminSessionFetcher = (
  fetcher: () => Promise<AdminSessionState>,
): void => {
  sessionFetcher = fetcher;
};

/** Synchronous compat check for the App shell route guard. */
export const isDeviceAdminAuthenticated = (): boolean => {
  if (
    sessionFetcher &&
    (!cachedSession ||
      Date.now() - cachedSession.checkedAt >= ADMIN_SESSION_CACHE_TTL_MS)
  ) {
    void sessionFetcher().catch(() => undefined);
  }
  return cachedSession?.authenticated === true;
};

/** Record a just-completed gate login (cookie already set by API). */
export const markAdminSessionAuthenticated = (
  email?: string | null,
): void => {
  wipeLegacyAdminStorage();
  markAuthHint();
  setCachedAdminSession({
    authenticated: true,
    isOwner: true,
    isAdmin: true,
    email: email?.trim().toLowerCase() || cachedSession?.email || null,
    expiresAt: cachedSession?.expiresAt ?? null,
    checkedAt: Date.now(),
  });
};

/** Clear the in-memory cache + legacy keys (logout / 401 / switch). */
export const clearAdminSessionCache = (): void => {
  wipeLegacyAdminStorage();
  setCachedAdminSession({
    ...UNAUTHENTICATED_ADMIN_SESSION,
    checkedAt: Date.now(),
  });
};

/** Compat shim: `false` clears; `true` records server-confirmed state. */
export const setDeviceAdminAuthenticated = (auth: boolean): void => {
  if (auth) {
    markAdminSessionAuthenticated();
    return;
  }
  clearAdminSessionCache();
};

/** Admin API answered 401: drop cache, tell shell/panel to gate. */
export const notifyAdminUnauthorized = (messageAr?: string): void => {
  clearAdminSessionCache();
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(ADMIN_UNAUTHORIZED_EVENT, {
        detail: messageAr ? { messageAr } : undefined,
      }),
    );
  } catch {}
};
