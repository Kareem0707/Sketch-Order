// ---------------------------------------------------------------------------
// Admin session helpers (Task A code splitting, 2026-12-16).
//
// Moved verbatim out of SecretAdminGateModal.tsx so the App shell can
// check device admin auth / log out WITHOUT statically importing the
// gate modal UI (which is now lazy, loaded only when the gate opens).
// SecretAdminGateModal re-exports these names, so existing imports
// from '../SecretAdminGateModal' (admin modules) keep working.
// ---------------------------------------------------------------------------

import {
  ADMIN_AUTH_EXPIRES_STORAGE_KEY,
  ADMIN_AUTH_FLAG_STORAGE_KEY,
  ADMIN_EMAIL_STORAGE_KEY,
  ADMIN_SESSION_STORAGE_KEY,
  LEGACY_ADMIN_SESSION_STORAGE_KEYS,
  PLATFORM_ADMIN_EMAIL,
  isPlatformAdminEmail,
} from '../../config/admin-auth';
import { safeLocalSet, safeJsonParse } from './safe';

const STORAGE_ADMIN_AUTH = ADMIN_AUTH_FLAG_STORAGE_KEY;
const STORAGE_ADMIN_EMAIL = ADMIN_EMAIL_STORAGE_KEY;
// M4: the HMAC session token minted by POST /api/admin/login. The
// password itself is NEVER stored or checked in the browser —
// login is an API call only, against the cloud credential.
const STORAGE_ADMIN_TOKEN = ADMIN_SESSION_STORAGE_KEY;
const STORAGE_ADMIN_AUTH_EXPIRES = ADMIN_AUTH_EXPIRES_STORAGE_KEY;

/** M3 single-admin lock (config/admin-auth.ts). Compat alias. */
export const AUTHORIZED_OWNER_EMAIL = PLATFORM_ADMIN_EMAIL;

/** Decode (NOT verify — the server verifies) the token payload. */
const decodeAdminTokenClaims = (
  token: string,
): { email: string; exp: number } | null => {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return null;
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    const claims = safeJsonParse(json) as { email?: unknown; exp?: unknown };
    if (typeof claims.email !== 'string' || typeof claims.exp !== 'number') return null;
    return { email: claims.email.trim().toLowerCase(), exp: claims.exp };
  } catch {
    return null;
  }
};

/** Email of the Google account currently signed in on this device. */
const currentGoogleEmail = (): string => {
  try {
    const raw = localStorage.getItem('sketch_customer_google_account');
    if (!raw) return '';
    const profile = safeJsonParse(raw) as { email?: unknown };
    return typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
  } catch {
    return '';
  }
};

/** The stored HMAC admin session token ('' when none/expired). */
export const getAdminSessionToken = (): string => {
  try {
    const token =
      localStorage.getItem(STORAGE_ADMIN_TOKEN) ||
      sessionStorage.getItem(STORAGE_ADMIN_TOKEN) ||
      '';
    if (!token) return '';
    const claims = decodeAdminTokenClaims(token);
    if (!claims || !isPlatformAdminEmail(claims.email) || Date.now() > claims.exp) {
      return '';
    }
    return token;
  } catch {
    return '';
  }
};

/**
 * Device admin session check (M3+M4): true ONLY with a live
 * /api/admin/login token for kelshafie8743@gmail.com, and never
 * while a DIFFERENT Google account is signed in on this device
 * (no auto access for other Google emails — the لوحة تحكم المنصة
 * entry stays out of the DOM for them). A legacy remembered flag
 * without a token grants nothing.
 */
export const isDeviceAdminAuthenticated = (): boolean => {
  try {
    if (!getAdminSessionToken()) {
      // Legacy flag / expired token: clear so it can never revive.
      localStorage.removeItem(STORAGE_ADMIN_AUTH);
      localStorage.removeItem(STORAGE_ADMIN_AUTH_EXPIRES);
      localStorage.removeItem(STORAGE_ADMIN_TOKEN);
      sessionStorage.removeItem(STORAGE_ADMIN_TOKEN);
      return false;
    }
    const googleEmail = currentGoogleEmail();
    if (googleEmail && !isPlatformAdminEmail(googleEmail)) return false;
    return true;
  } catch {
    return false;
  }
};

/** Persist a login-minted token (remember = local, else session). */
export const storeAdminSession = (
  token: string,
  expiresAt: string,
  rememberDevice = true,
): void => {
  try {
    const claims = decodeAdminTokenClaims(token);
    if (!claims || !isPlatformAdminEmail(claims.email)) return;
    const store = rememberDevice ? localStorage : sessionStorage;
    const other = rememberDevice ? sessionStorage : localStorage;
    other.removeItem(STORAGE_ADMIN_TOKEN);
    store.setItem(STORAGE_ADMIN_TOKEN, token);
    safeLocalSet(STORAGE_ADMIN_AUTH, 'true');
    safeLocalSet(STORAGE_ADMIN_EMAIL, PLATFORM_ADMIN_EMAIL);
    safeLocalSet(
      STORAGE_ADMIN_AUTH_EXPIRES,
      String(Date.parse(expiresAt) || claims.exp),
    );
  } catch {}
};

export const setDeviceAdminAuthenticated = (auth: boolean): void => {
  if (auth) return; // access is granted only via storeAdminSession()
  try {
    for (const key of [
      STORAGE_ADMIN_AUTH,
      STORAGE_ADMIN_AUTH_EXPIRES,
      STORAGE_ADMIN_EMAIL,
      STORAGE_ADMIN_TOKEN,
      ...LEGACY_ADMIN_SESSION_STORAGE_KEYS,
    ]) {
      try { localStorage.removeItem(key); } catch {}
      try { sessionStorage.removeItem(key); } catch {}
    }
  } catch {}
};

/**
 * POST /api/admin/login — the ONLY frontend login path. The server
 * enforces the single admin email and verifies the password
 * against the cloud credential (admin_settings.admin_credentials);
 * no password is stored or compared in the browser.
 */
export interface AdminLoginResult {
  ok: boolean;
  messageAr: string;
  token?: string;
  expiresAt?: string;
}

export const adminLoginViaApi = async (
  payload:
    | { email: string; password: string; turnstileToken?: string }
    | { credential: string; turnstileToken?: string },
): Promise<AdminLoginResult> => {
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      token?: string;
      expiresAt?: string;
      messageAr?: string;
    } | null;
    if (!res.ok || !data?.ok || !data.token) {
      return {
        ok: false,
        messageAr: data?.messageAr || 'تسجيل دخول الأدمن فشل — حاول تاني.',
      };
    }
    return { ok: true, messageAr: '', token: data.token, expiresAt: data.expiresAt || '' };
  } catch {
    return {
      ok: false,
      messageAr: 'خدمة تسجيل دخول الأدمن مش متاحة دلوقتي — اتأكد من الاتصال وحاول تاني.',
    };
  }
};

/**
 * SEC-7/29 (Wave 2): server logout — bumps admin session_version so
 * EVERY outstanding admin token (this device + any other) is revoked,
 * then clears the local keys. Best-effort network: local keys are
 * cleared even when the call fails, and the result says whether the
 * server revocation landed.
 */
export const adminLogoutViaApi = async (): Promise<{ serverRevoked: boolean }> => {
  const token = getAdminSessionToken();
  let serverRevoked = false;
  if (token) {
    try {
      const res = await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
        cache: 'no-store',
        body: '{}',
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      serverRevoked = res.ok && data?.ok === true;
    } catch {
      serverRevoked = false;
    }
  }
  setDeviceAdminAuthenticated(false);
  return { serverRevoked };
};

