import type { GoogleUserProfile } from '../types';
import type { User } from '@supabase/supabase-js';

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
    const envId = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID;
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
  const payload = JSON.parse(payloadJson);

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
 * Retrieve the saved Google user profile from localStorage
 */
export const getStoredGoogleProfile = (): GoogleUserProfile | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USER_PROFILE);
    if (raw) {
      return JSON.parse(raw) as GoogleUserProfile;
    }
  } catch {}
  return null;
};

/**
 * Save the verified Google user profile to localStorage
 */
export const storeGoogleProfile = (profile: GoogleUserProfile): void => {
  try {
    localStorage.setItem(STORAGE_KEY_USER_PROFILE, JSON.stringify(profile));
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
 * Wipe the platform-admin device session (the /api/admin/login
 * HMAC token + its flags — key names mirror SecretAdminGateModal,
 * which owns minting them). Account switch MUST clear these: the
 * token alone re-opens #secret-admin while no Google account (or
 * the next, non-admin account) is signed in. Plain client
 * sign-out deliberately keeps them (the admin panel has its own
 * logout); switching identity does not.
 */
export const clearAdminSessionStorage = (): void => {
  try {
    localStorage.removeItem('sketch_admin_token');
    localStorage.removeItem('sketch_admin_authenticated');
    localStorage.removeItem('sketch_admin_email');
    localStorage.removeItem('sketch_admin_auth_expires');
  } catch {}
  try {
    sessionStorage.removeItem('sketch_admin_token');
  } catch {}
};

/**
 * Check whether the Google Identity Services SDK is loaded in the browser
 */
export const isGoogleSdkReady = (): boolean => {
  return typeof window !== 'undefined' && !!window.google?.accounts?.id;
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
let gsiOnSuccess:
  | ((profile: GoogleUserProfile, rawCredential: string) => void)
  | null = null;

export const initGoogleIdentity = (
  onSuccess: (profile: GoogleUserProfile, rawCredential: string) => void,
  clientIdOverride?: string
): boolean => {
  const clientId = clientIdOverride || getActiveGoogleClientId();
  if (!clientId) {
    return false;
  }

  if (!isGoogleSdkReady()) {
    console.warn('Google Identity Services SDK not yet loaded in window.');
    return false;
  }

  // Latest surface wins the credential; the SDK itself is untouched.
  gsiOnSuccess = onSuccess;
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
            storeGoogleProfile(profile);
            // M4: keep the ID token for this tab session so
            // /api/user/sync can verify it server-side (never
            // localStorage — it must die with the tab/sign-out).
            try {
              sessionStorage.setItem('sketch_google_credential', response.credential);
            } catch {}
            gsiOnSuccess?.(profile, response.credential);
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
