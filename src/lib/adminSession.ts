// ---------------------------------------------------------------------------
// Admin session helpers (Stage 1 M5, 2026-12-21) — cookie-only.
//
// The admin credential is the HttpOnly `sketch_admin_session`
// cookie minted by POST /api/admin/login. JS never reads, stores,
// or sends an admin token: there is NO localStorage/sessionStorage
// admin token any more (the legacy keys below are wiped on boot),
// no Authorization / x-admin-session header on admin calls, and no
// client-side email comparison (the owner email is server-env only;
// config/admin-auth.ts is client-safe naming only).
//
// Auth state comes exclusively from GET /api/admin/session
// (credentials:'include'), cached in memory only (30s TTL, deduped
// in-flight request) so the Navbar entry can render without a
// hardcoded email and without flashing for non-owners: the entry
// appears only after the server confirms the cookie session.
// A Google-signed-in owner WITHOUT an admin cookie therefore sees
// no Navbar admin entry yet — first entry is via #secret-admin
// (gate login mints the cookie), after which the entry shows.
// ---------------------------------------------------------------------------

import { ADMIN_SESSION_STORAGE_KEYS } from '../../config/admin-auth';

/** Fired (window) whenever the cached session state changes. */
export const ADMIN_SESSION_CHANGE_EVENT = 'sketch-admin-session-change';
/** Fired (window) when an admin API call answers 401 — back to gate. */
export const ADMIN_UNAUTHORIZED_EVENT = 'sketch-admin-unauthorized';

export interface AdminSessionState {
  authenticated: boolean;
  isOwner: boolean;
  /** Alias of isOwner: the cookie-session admin flag (Stage 1 G).
   *  This — never a client-side email comparison — is how UI
   *  surfaces recognise the platform admin. */
  isAdmin: boolean;
  /** Owner email ONLY if the server session payload carries it
   *  (B contract: session returns no email — normally null). */
  email: string | null;
  expiresAt: string | null;
  checkedAt: number;
}

const UNAUTHENTICATED: AdminSessionState = {
  authenticated: false,
  isOwner: false,
  isAdmin: false,
  email: null,
  expiresAt: null,
  checkedAt: 0,
};

const SESSION_CACHE_TTL_MS = 30_000;

// UX24 P0-1 (2026-12-24): anonymous visitors must make ZERO
// /api/admin/session (and /api/auth/roles) calls. The Navbar shield
// probe ran for every guest. Gate non-forced probes behind a
// non-sensitive auth hint: a stored Google profile, a Supabase auth
// key's mere presence (key name only, value never read), or the
// hint flag set on admin/Google sign-in. The hint grants nothing —
// every admin API still requires the HttpOnly cookie server-side.
// /secret-admin (and aliases) always probe: that is the first-entry
// path for an owner whose browser has no hint yet, and a successful
// gate login / SSO exchange writes the hint for later visits.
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
const isSecretAdminPath = (): boolean => {
  try {
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    return (
      path === '/secret-admin' || path === '/admin' || path === '/admin-vault' ||
      hash.includes('secret-admin') || hash.includes('admin-vault')
    );
  } catch { return false; }
};
let cachedSession: AdminSessionState | null = null;
let inflightSession: Promise<AdminSessionState> | null = null;

/**
 * Wipe every legacy admin-token storage key from BOTH storages.
 * Runs on module load (boot) and on account switch / logout.
 * Nothing reads these keys any more; this only deletes them so a
 * pre-Stage-1 token can never revive anything.
 */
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
        detail: cachedSession ?? UNAUTHENTICATED,
      }),
    );
  } catch {}
};

const setCachedSession = (next: AdminSessionState): AdminSessionState => {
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

const boolField = (
  data: Record<string, unknown> | null,
  keys: string[],
): boolean | null => {
  for (const key of keys) {
    if (typeof data?.[key] === 'boolean') return data[key] as boolean;
  }
  return null;
};

/**
 * GET /api/admin/session — the ONLY client auth-state source.
 * Accepts the contract shapes defensively (authenticated/isOwner,
 * with common aliases) but fails closed: anything unparseable or
 * non-2xx is unauthenticated. Cached 30s; concurrent callers share
 * one request. `force` bypasses the TTL (gate open, after login,
 * after change-password).
 */
export const fetchAdminSession = (
  force = false,
): Promise<AdminSessionState> => {
  // Anonymous + not the secret gate: no network at all, and do not
  // cache the negative (checkedAt stays 0) so a sign-in moments
  // later probes for real instead of waiting out a TTL.
  if (!force && !hasAuthHint() && !isSecretAdminPath()) {
    return Promise.resolve(cachedSession?.authenticated ? cachedSession : UNAUTHENTICATED);
  }
  if (
    !force &&
    cachedSession &&
    Date.now() - cachedSession.checkedAt < SESSION_CACHE_TTL_MS
  ) {
    return Promise.resolve(cachedSession);
  }
  if (inflightSession) return inflightSession;
  inflightSession = (async (): Promise<AdminSessionState> => {
    try {
      const res = await fetch('/api/admin/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
      if (!res.ok || !data) {
        return setCachedSession({ ...UNAUTHENTICATED, checkedAt: Date.now() });
      }
      const authenticated =
        boolField(data, ['authenticated', 'isAuthenticated', 'auth', 'signedIn']) ??
        // Last resort: an explicit ok:true with an owner flag.
        (data.ok === true &&
        boolField(data, ['isOwner', 'owner', 'isAdmin', 'admin']) === true);
      const isOwner =
        boolField(data, ['isOwner', 'owner', 'isAdmin', 'admin']) ??
        authenticated;
      const email =
        typeof data.email === 'string' && data.email.trim()
          ? data.email.trim().toLowerCase()
          : null;
      return setCachedSession({
        authenticated: authenticated === true,
        // B contract: { authenticated, isAdmin, expiresAt }.
        isOwner: authenticated === true && isOwner === true,
        isAdmin: authenticated === true && isOwner === true,
        email: authenticated === true ? email : null,
        expiresAt:
          authenticated === true && typeof data.expiresAt === 'string'
            ? data.expiresAt
            : null,
        checkedAt: Date.now(),
      });
    } catch {
      // Network failure: fail closed for entry visibility, but keep
      // the TTL short via checkedAt so the next mount retries.
      return setCachedSession({ ...UNAUTHENTICATED, checkedAt: Date.now() });
    } finally {
      inflightSession = null;
    }
  })();
  return inflightSession;
};

/**
 * Synchronous compat check for the App shell route guard: true
 * only when the server-confirmed cookie session is already cached
 * as authenticated. Unknown/stale triggers a background session
 * check (the gate modal also checks on open and auto-enters when
 * the cookie is valid, so Kareem is never locked out by the
 * async check). Never reads web storage.
 */
export const isDeviceAdminAuthenticated = (): boolean => {
  if (
    !cachedSession ||
    Date.now() - cachedSession.checkedAt >= SESSION_CACHE_TTL_MS
  ) {
    void fetchAdminSession().catch(() => undefined);
  }
  return cachedSession?.authenticated === true;
};

/** Record a just-completed gate login (cookie already set by API). */
export const markAdminSessionAuthenticated = (
  email?: string | null,
): void => {
  wipeLegacyAdminStorage();
  markAuthHint();
  setCachedSession({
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
  setCachedSession({ ...UNAUTHENTICATED, checkedAt: Date.now() });
};

/**
 * Compat shim for existing callers: `false` clears cache + legacy
 * keys; `true` only records the server-confirmed state (it grants
 * nothing by itself — every admin API call still needs the cookie).
 */
export const setDeviceAdminAuthenticated = (auth: boolean): void => {
  if (auth) {
    markAdminSessionAuthenticated();
    return;
  }
  clearAdminSessionCache();
};

/**
 * An admin API call answered 401: the cookie is gone/expired/
 * revoked. Drop the cache and tell the shell/panel to return to
 * the gate. No localStorage lockout counters are kept anywhere —
 * rate limiting/lockout is server-side only.
 */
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

/**
 * @deprecated The admin token is HttpOnly-cookie-only; JS has no
 * token to return. Kept returning '' so any stale caller sends no
 * header instead of breaking. New code must not call this.
 */
export const getAdminSessionToken = (): string => '';

/**
 * @deprecated Login no longer returns a token to store. Kept as a
 * no-storage shim: it only marks the server-confirmed state.
 */
export const storeAdminSession = (
  _token?: string,
  _expiresAt?: string,
  _rememberDevice?: boolean,
): void => {
  markAdminSessionAuthenticated();
};

/**
 * Shared admin API fetch: cookie credentials only. Any
 * Authorization / x-admin-session header a stale caller passes is
 * stripped — the HttpOnly cookie is the sole admin credential.
 * A 401 drops the cached session and fires ADMIN_UNAUTHORIZED_EVENT
 * so the UI returns to the gate.
 */
export const adminApiFetch = async (
  path: string,
  init: RequestInit = {},
): Promise<Response> => {
  const headers = new Headers(init.headers);
  headers.delete('Authorization');
  headers.delete('x-admin-session');
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers,
  });
  if (res.status === 401) {
    // Uniform admin_session_required.
    notifyAdminUnauthorized();
  } else if (res.status === 403) {
    // admin-orders / plan-upgrades legacy shape: 403
    // admin_required also means the cookie session is gone.
    try {
      const data = (await res.clone().json().catch(() => null)) as {
        code?: string;
        errorCode?: string;
      } | null;
      if (data?.code === 'admin_required' || data?.errorCode === 'admin_required') {
        notifyAdminUnauthorized();
      }
    } catch {}
  }
  return res;
};

/** adminApiFetch + JSON body/response convenience for admin modules. */
export const adminApiJson = async (
  path: string,
  init: { method?: string; body?: Record<string, unknown> } = {},
): Promise<{ status: number; data: Record<string, unknown> | null }> => {
  const res = await adminApiFetch(path, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const data = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  return { status: res.status, data };
};

/**
 * POST /api/admin/login — the ONLY frontend login path (Google
 * credential or email+password, each with a fresh admin_login
 * Turnstile token). The server sets the HttpOnly cookie and
 * returns NO token. Credential failures are a generic 401
 * (invalid_credentials): the UI shows one neutral message and
 * never reveals whether the email or the password was wrong.
 */
export interface AdminLoginResult {
  ok: boolean;
  status: number;
  messageAr: string;
  code?: string;
  /** Seconds from Retry-After on 429 (rate_limited / locked). */
  retryAfterSec?: number;
}

const GENERIC_LOGIN_FAIL_AR = 'بيانات الدخول غير صحيحة.';

const parseRetryAfterSec = (res: Response): number | undefined => {
  const raw = res.headers.get('Retry-After');
  if (!raw) return undefined;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs > 0) return Math.ceil(secs);
  const at = Date.parse(raw);
  if (Number.isFinite(at)) {
    const diff = Math.ceil((at - Date.now()) / 1000);
    return diff > 0 ? diff : undefined;
  }
  return undefined;
};

export const adminLoginViaApi = async (
  payload:
    | { email: string; password: string; turnstileToken?: string }
    | { credential: string; turnstileToken?: string },
): Promise<AdminLoginResult> => {
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    // 200 { ok, authenticated, isAdmin, method, expiresAt } —
    // no token, no email. 401 { code:'invalid_credentials',
    // messageAr } generic. 429 rate_limited|admin_login_locked
    // with Retry-After.
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      authenticated?: boolean;
      isAdmin?: boolean;
      code?: string;
      errorCode?: string;
      messageAr?: string;
    } | null;
    if (res.ok && data?.ok !== false && data?.authenticated !== false) {
      markAdminSessionAuthenticated(null);
      void fetchAdminSession(true).catch(() => undefined);
      return { ok: true, status: res.status, messageAr: '' };
    }
    return {
      ok: false,
      status: res.status,
      code: data?.code || data?.errorCode,
      retryAfterSec: res.status === 429 ? parseRetryAfterSec(res) : undefined,
      // Server message verbatim (401 generic copy included).
      messageAr:
        (typeof data?.messageAr === 'string' && data.messageAr) ||
        GENERIC_LOGIN_FAIL_AR,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      messageAr:
        'خدمة تسجيل دخول الأدمن مش متاحة دلوقتي — اتأكد من الاتصال وحاول تاني.',
    };
  }
};

/**
 * POST /api/admin/logout. Default = sign-out-all (panel logout):
 * clears the cookie and bumps the server session version so
 * every device's cookie is revoked. { scope:'device' } (Google
 * sign-out / account switch) clears this browser's cookie only.
 * Local cache/legacy keys are cleared either way; the result
 * says whether the server call landed.
 */
export const adminLogoutViaApi = async (
  opts: { signOutAll?: boolean; scope?: 'device' | 'all' } = {},
): Promise<{ serverRevoked: boolean }> => {
  let serverRevoked = false;
  try {
    const res = await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(opts.scope === 'device' ? { scope: 'device' } : {}),
      // Survive the account-switch redirect that may follow.
      keepalive: true,
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
    } | null;
    serverRevoked = res.ok && data?.ok !== false;
  } catch {
    serverRevoked = false;
  }
  clearAdminSessionCache();
  try {
    if (!window.localStorage.getItem('sketch_customer_google_account')) clearAuthHint();
  } catch { clearAuthHint(); }
  return { serverRevoked };
};

export interface SsoExchangeResult {
  ok: boolean;
  isAdmin: boolean;
  isPartner: boolean;
  minted: boolean;
}

/**
 * Seamless Google SSO -> admin bridge (Worker D Module 2):
 * POST /api/auth/exchange-session with the tab's GIS id_token
 * and/or Supabase Google access token. The server verifies the
 * proof and, for the owner only, mints the HttpOnly admin cookie
 * (JS never sees a token); for a non-owner it clears any stale
 * admin cookie. The in-memory session cache follows the answer:
 * isAdmin marks authenticated (shield/dropdown light up with no
 * gate), non-admin clears it. Fail-closed: any error = no roles
 * change beyond clearing nothing — the gate path still exists.
 */
export const exchangeGoogleSsoSession = async (proof: {
  idToken?: string | null;
  accessToken?: string | null;
}): Promise<SsoExchangeResult> => {
  const idToken = (proof.idToken ?? '').trim();
  const accessToken = (proof.accessToken ?? '').trim();
  if (!idToken && !accessToken) {
    return { ok: false, isAdmin: false, isPartner: false, minted: false };
  }
  try {
    const res = await fetch('/api/auth/exchange-session', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        ...(idToken ? { idToken } : {}),
        ...(accessToken ? { accessToken } : {}),
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: unknown;
      isAdmin?: unknown;
      isPartner?: unknown;
      minted?: unknown;
      expiresAt?: unknown;
    } | null;
    if (!res.ok || !data || data.ok !== true) {
      return { ok: false, isAdmin: false, isPartner: false, minted: false };
    }
    const result: SsoExchangeResult = {
      ok: true,
      isAdmin: data.isAdmin === true,
      isPartner: data.isPartner === true,
      minted: data.minted === true,
    };
    if (result.isAdmin) {
      wipeLegacyAdminStorage();
      setCachedSession({
        authenticated: true,
        isOwner: true,
        isAdmin: true,
        email: null,
        expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : null,
        checkedAt: Date.now(),
      });
    } else {
      // Server cleared any stale cookie; mirror it in memory so
      // the shield/dropdown row disappear immediately.
      clearAdminSessionCache();
    }
    return result;
  } catch {
    return { ok: false, isAdmin: false, isPartner: false, minted: false };
  }
};
