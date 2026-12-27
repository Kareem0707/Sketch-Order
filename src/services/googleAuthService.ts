import type { GoogleUserProfile } from '../types';
import type { User } from '@supabase/supabase-js';
import { ADMIN_SESSION_STORAGE_KEYS } from '../../config/admin-auth';
import { adminLogoutViaApi, clearAuthHint, markAuthHint } from '../lib/adminSession';
import { safeLocalSet, safeSessionSet, safeJsonParse } from '../lib/safe';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string; select_by?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          prompt: (notification?: (notification: {
            isNotDisplayed: () => boolean;
            isSkippedMoment: () => boolean;
            getNotDisplayedReason: () => string;
            getSkippedReason: () => string;
          }) => void) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              type?: 'standard' | 'icon';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              logo_alignment?: 'left' | 'center';
              width?: number;
              locale?: string;
            }
          ) => void;
          disableAutoSelect: () => void;
          revoke?: (hint: string, callback: () => void) => void;
        };
      };
    };
  }
}

const STORAGE_KEY_USER_PROFILE = 'sketch_customer_google_account';
export const DEFAULT_GOOGLE_CLIENT_ID = ''; // TODO: Set VITE_GOOGLE_CLIENT_ID in env. No default Client ID in code.

/**
 * Get active Google Client ID from environment variable only
 */
 // TODO Phase 2: Google sign-in must be verified server-side. Client ID comes from env only.
export const getActiveGoogleClientId = (): string => {
  try {
    const envId = import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined;
    if (envId && envId.trim() && !envId.includes('your-google-client-id')) {
      return envId.trim();
    }
  } catch (err) {
    console.error('Error reading Google Client ID:', err);
  }
  return '';
};

/**
 * Save Google Client ID - disabled, env only
 */
 // TODO: Do not store Google Client ID in localStorage. Configure it via env only.
export const saveGoogleClientId = (_clientId: string): void => {
  console.warn('Saving Google Client ID in the browser is disabled. Use env only.');
};

/**
 * Safely parse a base64url encoded string
 */
const parseBase64Url = (input: string): string => {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return decodeURIComponent(
    atob(base64)
      .split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join('')
  );
};

/**
 * Decodes the JWT credential returned by Google Identity Services
 */
export const decodeGoogleCredentialJwt = (credential: string): GoogleUserProfile => {
  const parts = credential.split('.');
  if (parts.length < 2) {
    throw new Error('Invalid JWT format');
  }
  const payloadJson = parseBase64Url(parts[1]);
  const payload = safeJsonParse<{ sub?: string; email?: string; name?: string; given_name?: string; picture?: string; email_verified?: boolean }>(payloadJson, {}, (v): v is { sub?: string } => Boolean(v) && typeof v === 'object' && !Array.isArray(v));

  return {
    sub: payload.sub || String(Date.now()),
    email: (payload.email || '').toLowerCase().trim(),
    name: payload.name || payload.given_name || 'عميل جوجل',
    picture: payload.picture,
    email_verified: !!payload.email_verified,
  };
};

/**
 * Map a Supabase Auth user (signed in via Google OAuth in the merchant
 * portal) onto the GoogleUserProfile shape the rest of the app reads
 * from 'sketch_customer_google_account'. This keeps ONE identity: the
 * portal signs in through Supabase, and the navbar / "مواقعي" list /
 * order form keep reading the same stored profile — no second login.
 * Google's user_metadata from Supabase carries full_name + avatar_url.
 */
export const supabaseUserToGoogleProfile = (user: User): GoogleUserProfile => {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (meta.full_name as string) ||
    (meta.name as string) ||
    user.email?.split('@')[0] ||
    'عميل جوجل';
  const picture = (meta.avatar_url as string) || (meta.picture as string) || undefined;
  return {
    sub: user.id,
    email: (user.email || '').toLowerCase().trim(),
    name,
    picture,
    email_verified: Boolean(user.email_confirmed_at) || Boolean(meta.email_verified),
  };
};

/**
 * Fired whenever the signed-in Google account changes (sign-in,
 * sign-out, switch). Phase 1.6: the constant lives in this light
 * module so the Navbar shell can listen without importing the
 * sign-in component (and supabase-js behind it);
 * ClientGoogleSignIn re-exports it for existing importers.
 */
export const CLIENT_GOOGLE_CHANGE_EVENT = 'sketch-client-google-change';

/**
 * Retrieve the saved Google user profile from localStorage
 */
export const getStoredGoogleProfile = (): GoogleUserProfile | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USER_PROFILE);
    if (raw) {
      return safeJsonParse(raw) as GoogleUserProfile;
    }
  } catch {}
  return null;
};

/**
 * Save the verified Google user profile to localStorage
 */
export const storeGoogleProfile = (profile: GoogleUserProfile): void => {
  try {
    safeLocalSet(STORAGE_KEY_USER_PROFILE, JSON.stringify(profile));
    markAuthHint();
  } catch (err) {
    console.error('Failed to store Google profile:', err);
  }
};

/**
 * Clear the stored Google profile ONLY. This is not a full
 * sign-out: the complete wipe (user-scoped memory + localStorage
 * stores/orders/favorites/drafts + session credential) lives in
 * lib/userSync.ts clearUserCache() to avoid an import cycle, and
 * every sign-out surface must call it (ClientGoogleSignIn
 * signOutClientGoogleAccount, ClientMerchantPortal handleLogout).
 */
export const clearStoredGoogleProfile = (): void => {
  try {
    localStorage.removeItem(STORAGE_KEY_USER_PROFILE);
    clearAuthHint();
  } catch {}
};

/**
 * Stop GIS auto-selecting the just-signed-out account on the next
 * prompt (sign-out / account switch).
 */
export const disableGoogleAutoSelect = (): void => {
  try {
    window.google?.accounts?.id?.disableAutoSelect?.();
  } catch {}
};

/**
 * Revoke the GIS grant for `email` so Google cannot silently
 * re-select that account (account-switch fallback when Supabase
 * OAuth is not configured; the primary switch path is the
 * full-page prompt=select_account redirect in lib/userSync.ts).
 */
export const revokeGoogleGrant = (email?: string): void => {
  try {
    if (email) window.google?.accounts?.id?.revoke?.(email, () => {});
  } catch {}
};

/**
 * End the platform-admin session on account switch (Stage 1 M5):
 * the credential is the HttpOnly cookie, so wiping web storage
 * alone would leave it alive for the next Google account on this
 * browser. POST /api/admin/logout {scope:'device'} clears this
 * browser's cookie server-side (keepalive, so it survives the
 * account-chooser redirect; other devices keep their sessions —
 * the panel's own logout is the sign-out-all), the in-memory
 * session cache drops, and the legacy token-era keys are wiped
 * from BOTH storages. Plain Google sign-out does the same device
 * logout (ClientGoogleSignIn.signOutClientGoogleAccount).
 */
export const clearAdminSessionStorage = (): void => {
  void adminLogoutViaApi({ scope: 'device' }).catch(() => undefined);
  for (const key of ADMIN_SESSION_STORAGE_KEYS) {
    try { localStorage.removeItem(key); } catch {}
    try { sessionStorage.removeItem(key); } catch {}
  }
};

/**
 * Check whether the Google Identity Services SDK is loaded in the browser
 */
export const isGoogleSdkReady = (): boolean => {
  return typeof window !== 'undefined' && !!window.google?.accounts?.id;
};

// ---------------------------------------------------------------------------
// LAZY GSI LOADER (Task C): the GSI script used to load eagerly from
// index.html on EVERY route — including customer storefronts
// (#/store/…, #/demo/…) that never show a Google sign-in. It is now
// injected dynamically, only when a platform/auth surface actually
// needs it (navbar sign-in, admin gate, order modal, merchant portal
// One Tap), and the loader itself refuses on store/demo routes so no
// future component can pull Google into a customer's store by accident.
// Singleton promise: concurrent callers share one <script>; a failed
// load clears the promise so a later surface can retry.
// ---------------------------------------------------------------------------
let gsiScriptPromise: Promise<boolean> | null = null;

const isStoreRoute = (): boolean => {
  try {
    const hash = window.location.hash.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    return (
      hash.startsWith('#/store/') ||
      hash.startsWith('#/demo/') ||
      path.startsWith('/store/') ||
      path.startsWith('/demo/')
    );
  } catch {
    return false;
  }
};

export const loadGoogleIdentityScript = (): Promise<boolean> => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (isGoogleSdkReady()) return Promise.resolve(true);
  if (isStoreRoute()) return Promise.resolve(false);
  if (gsiScriptPromise) return gsiScriptPromise;
  gsiScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    const script = existing ?? document.createElement('script');
    const done = (ok: boolean) => {
      if (!ok) gsiScriptPromise = null; // allow a later retry
      resolve(ok && isGoogleSdkReady());
    };
    script.addEventListener('load', () => done(true), { once: true });
    script.addEventListener('error', () => done(false), { once: true });
    if (!existing) {
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    } else if (isGoogleSdkReady()) {
      done(true);
    }
  });
  return gsiScriptPromise;
};

/**
 * Initialize Google Identity Services with active Client ID.
 *
 * GSI singleton (2026-12-13): google.accounts.id.initialize() must run
 * ONCE per page — GIS warns ("initialize() is called multiple times")
 * and each extra call silently replaces the credential callback, so a
 * button rendered by an earlier surface (navbar / order modal / admin
 * gate) would fire the LATEST surface's handler. The SDK is therefore
 * initialized exactly once behind `gsiInitialized`, with a dispatcher
 * callback that routes the credential to whichever surface most
 * recently asked (the one whose button the user is looking at).
 * renderButton/prompt stay per-surface and are unaffected.
 */
let gsiInitialized = false;
let gsiClientId = '';
type GsiHandler = {
  onSuccess: (profile: GoogleUserProfile, rawCredential: string) => void;
  persistIdentity: boolean;
};
const gsiHandlers: GsiHandler[] = [];

/**
 * F6: drop the GSI singleton credential callback. Sign-out/switch
 * must clear it, otherwise a stale surface handler (navbar / order
 * modal / admin gate from the previous identity) receives the next
 * credential. initGoogleIdentity re-registers on next surface.
 */
export const clearGoogleIdentityCallback = (): void => {
  gsiHandlers.length = 0;
};


export const removeGoogleIdentityHandler = (
  onSuccess: (profile: GoogleUserProfile, rawCredential: string) => void,
): void => {
  for (let i = gsiHandlers.length - 1; i >= 0; i -= 1) {
    if (gsiHandlers[i].onSuccess === onSuccess) gsiHandlers.splice(i, 1);
  }
};

export const initGoogleIdentity = (
  onSuccess: (profile: GoogleUserProfile, rawCredential: string) => void,
  clientIdOverride?: string,
  options?: { persistIdentity?: boolean },
): boolean => {
  const clientId = clientIdOverride || getActiveGoogleClientId();
  if (!clientId) {
    return false;
  }

  if (!isGoogleSdkReady()) {
    console.warn('Google Identity Services SDK not yet loaded in window.');
    return false;
  }

  // Latest mounted surface wins; admin/partner surfaces opt out of
  // persisting into the shared platform profile/credential, so a
  // partner sign-in cannot overwrite the owner's identity (or a
  // failed non-owner admin attempt overwrite either).
  const handler: GsiHandler = {
    onSuccess,
    persistIdentity: options?.persistIdentity !== false,
  };
  gsiHandlers.push(handler);
  if (gsiInitialized && gsiClientId === clientId) {
    return true;
  }

  try {
    window.google!.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response && response.credential) {
          try {
            const profile = decodeGoogleCredentialJwt(response.credential);
            const handler = gsiHandlers[gsiHandlers.length - 1];
            if (handler?.persistIdentity) {
              storeGoogleProfile(profile);
              try {
                safeSessionSet('sketch_google_credential', response.credential);
              } catch {}
            }
            handler?.onSuccess(profile, response.credential);
          } catch (e) {
            console.error('Failed to decode Google JWT:', e);
          }
        }
      },
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    gsiInitialized = true;
    gsiClientId = clientId;
    return true;
  } catch (err) {
    console.error('Failed to initialize Google accounts:', err);
    return false;
  }
};

/**
 * Render Google Official Sign-In Button into a specific container
 */
export const renderGoogleOfficialButton = (
  container: HTMLElement,
  options?: {
    theme?: 'outline' | 'filled_blue' | 'filled_black';
    size?: 'large' | 'medium' | 'small';
    text?: 'signin_with' | 'signup_with' | 'continue_with';
    width?: number;
    locale?: string;
  }
): boolean => {
  if (!isGoogleSdkReady()) return false;
  try {
    window.google!.accounts.id.renderButton(container, {
      theme: options?.theme || 'outline',
      size: options?.size || 'large',
      type: 'standard',
      shape: 'pill',
      text: options?.text || 'signin_with',
      logo_alignment: 'left',
      width: options?.width || 280,
      locale: options?.locale || 'ar',
    });
    return true;
  } catch (err) {
    console.error('Failed to render Google button:', err);
    return false;
  }
};

/**
 * Prompt Google One Tap
 */
export const promptGoogleOneTap = (
  onNotification?: (reason: string) => void
): void => {
  if (!isGoogleSdkReady()) return;
  try {
    window.google!.accounts.id.prompt((notification) => {
      if (notification.isNotDisplayed()) {
        onNotification?.(notification.getNotDisplayedReason());
      } else if (notification.isSkippedMoment()) {
        onNotification?.(notification.getSkippedReason());
      }
    });
  } catch (err) {
    console.error('Error triggering Google One Tap:', err);
  }
};
