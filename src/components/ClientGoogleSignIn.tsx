import React, { useEffect, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import type { GoogleUserProfile } from '../types';
import {
  getActiveGoogleClientId,
  getStoredGoogleProfile,
  initGoogleIdentity,
  removeGoogleIdentityHandler,
  decodeGoogleCredentialJwt,
  renderGoogleOfficialButton,
  clearStoredGoogleProfile,
  disableGoogleAutoSelect,
  isGoogleSdkReady,
  loadGoogleIdentityScript,
  CLIENT_GOOGLE_CHANGE_EVENT,
} from '../services/googleAuthService';
import { supabase } from '../lib/supabase';
import {
  clearUserCache,
  hydrateUserState,
  queueSaveProfile,
  rememberGoogleCredential,
  switchGoogleAccount,
} from '../lib/userSync';
import { safeLocalSet } from '../lib/safe';
import {
  ADMIN_UNAUTHORIZED_EVENT,
  adminLogoutViaApi,
  exchangeGoogleSsoSession,
  hasAuthHint,
  setDeviceAdminAuthenticated,
} from '../lib/adminSession';
import {
  ACCOUNT_SWITCHED_EVENT,
  GOOGLE_CREDENTIAL_KEY,
  PARTNER_GOOGLE_CREDENTIAL_KEY,
  PARTNER_SESSION_HINT_KEY,
  PARTNER_SESSION_CHANGE_EVENT,
} from '../lib/userScope';

export { switchGoogleAccount };
export type { SwitchGoogleAccountResult } from '../lib/userSync';
import { playClick } from '../utils/soundEffects';
import { useLanguage } from '../i18n';

/**
 * Client Google sign-in (Fix 19/20).
 *
 * ANY Google account may sign in — there is deliberately NO email
 * restriction here (the owner-only restriction lives in the admin gate,
 * SecretAdminGateModal.tsx, and is NOT touched by this component).
 *
 * On sign-in the profile (name, email, picture) is stored in
 * localStorage under 'sketch_customer_google_account' and
 * 'sketch_client_email' is set to the Google email, so the "مواقعي"
 * dropdown can list the client's own stores (by owner_email) and the
 * order form can prefill name/email.
 *
 * NOTE: the Google OAuth consent screen is currently in TESTING mode with
 * a single test user — real clients will see "access blocked" until the
 * consent screen is published to Production (a Google Cloud console
 * step, done separately from code).
 */
export { CLIENT_GOOGLE_CHANGE_EVENT };

// ---------------------------------------------------------------------------
// Account roles (navbar dropdown rows: لوحة الأدمن / أرباح الكوبون)
//
// The ONLY source is GET /api/auth/roles — the server verifies the
// HttpOnly admin cookie and/or the Google ID token (sent as Bearer
// when this tab still holds one) and answers { isAdmin, isPartner }.
// There is deliberately NO client-side email comparison and no
// owner address anywhere in the bundle; the rows are visibility
// only, the panel/portal still enforce server-side.
//
// Fetched once per identity (sign-in / boot), cached in memory
// keyed by the signed-in email, deduped while in flight, and wiped
// on sign-out and on sketch:account-switched. A failed fetch is
// NOT cached, so opening the menu again retries instead of hiding
// the rows for the whole page load.
// ---------------------------------------------------------------------------

export interface AccountRoles {
  isAdmin: boolean;
  isPartner: boolean;
}

const NO_ROLES: AccountRoles = { isAdmin: false, isPartner: false };

let rolesCache: { identityKey: string; roles: AccountRoles } | null = null;
let rolesInflight: {
  identityKey: string;
  promise: Promise<AccountRoles>;
} | null = null;
let rolesEpoch = 0;
const rolesSubscribers = new Set<() => void>();

const partnerSessionPresent = (): boolean => {
  try {
    return Boolean(sessionStorage.getItem(PARTNER_GOOGLE_CREDENTIAL_KEY) || localStorage.getItem(PARTNER_SESSION_HINT_KEY));
  } catch { return false; }
};
const rolesIdentityKey = (): string =>
  `${getStoredGoogleProfile()?.email?.trim().toLowerCase() ?? ''}|partner:${partnerSessionPresent() ? '1' : '0'}`;

const notifyRolesSubscribers = (): void => {
  for (const subscriber of rolesSubscribers) {
    try {
      subscriber();
    } catch {
      // A broken subscriber must not break identity changes.
    }
  }
};

/** Drop the cached roles (sign-out / account switch / admin-session change). */
export const wipeAccountRoles = (): void => {
  rolesEpoch += 1;
  rolesCache = null;
  rolesInflight = null;
  exchangeDoneFor = null;
  exchangeInflight = null;
  notifyRolesSubscribers();
};

// ---------------------------------------------------------------------------
// Seamless SSO exchange (Worker D Module 2): once per identity per
// page load, present the tab's Google proof (GIS id_token and/or
// Supabase Google access token) to POST /api/auth/exchange-session.
// Owner -> HttpOnly admin cookie minted server-side (shield +
// «لوحة الأدمن» appear with no gate/Turnstile/password); non-owner
// -> stale admin cookie cleared server-side. The answer also seeds
// the roles cache, so the dropdown needs no second round-trip.
// ---------------------------------------------------------------------------

let exchangeDoneFor: string | null = null;
let exchangeInflight: Promise<void> | null = null;

export const runSsoExchange = (): Promise<void> => {
  const identityKey = rolesIdentityKey();
  if (!getStoredGoogleProfile()?.email || exchangeDoneFor === identityKey) {
    return Promise.resolve();
  }
  if (exchangeInflight) return exchangeInflight;
  const epoch = rolesEpoch;
  exchangeInflight = (async (): Promise<void> => {
    try {
      let idToken = '';
      try {
        idToken = sessionStorage.getItem(GOOGLE_CREDENTIAL_KEY) ?? '';
      } catch {
        idToken = '';
      }
      let accessToken = '';
      try {
        const { data } = (await supabase?.auth.getSession()) ?? {
          data: { session: null },
        };
        accessToken = data.session?.access_token ?? '';
      } catch {
        accessToken = '';
      }
      if (!idToken && !accessToken) return;
      const result = await exchangeGoogleSsoSession({ idToken, accessToken });
      if (epoch !== rolesEpoch || rolesIdentityKey() !== identityKey) return;
      if (result.ok) {
        exchangeDoneFor = identityKey;
        rolesCache = {
          identityKey,
          roles: { isAdmin: result.isAdmin, isPartner: result.isPartner },
        };
        notifyRolesSubscribers();
      }
      // Failure is NOT marked done: a later menu open / identity
      // event retries (roles self-heal is the second chance).
    } catch {
      // Exchange is best-effort UX; the gate path still exists.
    } finally {
      exchangeInflight = null;
    }
  })();
  return exchangeInflight;
};

/**
 * GET /api/auth/roles once per identity: credentials:'include'
 * (admin cookie) plus the tab's Google ID token as Bearer when one
 * is available. Fail-closed: anything unparseable is no roles.
 */
export const fetchAccountRoles = (): Promise<AccountRoles> => {
  const identityKey = rolesIdentityKey();
  // UX24 P0-1: anonymous visitors make zero /api/auth/roles calls.
  // A signed-in identity or an auth hint (admin cookie minted via
  // the secret gate, no Google profile) still probes.
  if (!getStoredGoogleProfile()?.email && !partnerSessionPresent() && !hasAuthHint()) return Promise.resolve(NO_ROLES);
  if (rolesCache?.identityKey === identityKey) {
    return Promise.resolve(rolesCache.roles);
  }
  if (rolesInflight?.identityKey === identityKey) {
    return rolesInflight.promise;
  }
  const epoch = rolesEpoch;
  let token = '';
  try {
    token = sessionStorage.getItem(GOOGLE_CREDENTIAL_KEY) ?? '';
  } catch {
    token = '';
  }
  const promise = (async (): Promise<AccountRoles> => {
    try {
      // Supabase Google session rides along too: roles self-heal
      // mints the admin cookie for the owner even when the GIS
      // credential is gone (portal OAuth sign-in, new tab).
      let accessToken = '';
      try {
        const { data } = (await supabase?.auth.getSession()) ?? {
          data: { session: null },
        };
        accessToken = data.session?.access_token ?? '';
      } catch {
        accessToken = '';
      }
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (accessToken) headers['x-supabase-access-token'] = accessToken;
      const profileEmail = getStoredGoogleProfile()?.email;
      if (profileEmail) headers['x-profile-email'] = profileEmail;
      try {
        const pc = sessionStorage.getItem(PARTNER_GOOGLE_CREDENTIAL_KEY);
        if (pc) headers['x-partner-google-credential'] = pc;
      } catch {}
      const res = await fetch('/api/auth/roles', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers,
      });
      const data = (await res.json().catch(() => null)) as {
        isAdmin?: unknown;
        isPartner?: unknown;
      } | null;
      if (!res.ok || !data) return NO_ROLES;
      const roles: AccountRoles = {
        isAdmin: data.isAdmin === true,
        isPartner: data.isPartner === true,
      };
      // Cache only if no wipe/switch happened mid-flight and the
      // identity this answer belongs to is still the current one.
      if (epoch === rolesEpoch && rolesIdentityKey() === identityKey) {
        rolesCache = { identityKey, roles };
        notifyRolesSubscribers();
      }
      return roles;
    } catch {
      return NO_ROLES;
    }
  })();
  rolesInflight = { identityKey, promise };
  void promise.finally(() => {
    if (rolesInflight?.promise === promise) rolesInflight = null;
  });
  return promise;
};

/** Current roles for the signed-in identity; fetches once on mount. */
export const useAccountRoles = (): AccountRoles => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const subscriber = () => setTick((tick) => tick + 1);
    rolesSubscribers.add(subscriber);
    void fetchAccountRoles();
    return () => {
      rolesSubscribers.delete(subscriber);
    };
  }, []);
  return rolesCache?.identityKey === rolesIdentityKey()
    ? rolesCache.roles
    : NO_ROLES;
};

// Identity changes anywhere (navbar, order modal, portal) keep the
// cache honest even when this component is not mounted.
let rolesListenersInstalled = false;
const installRolesListeners = (): void => {
  if (rolesListenersInstalled || typeof window === 'undefined') return;
  rolesListenersInstalled = true;
  window.addEventListener(PARTNER_SESSION_CHANGE_EVENT, () => {
    wipeAccountRoles();
    void fetchAccountRoles();
  });
  window.addEventListener(ACCOUNT_SWITCHED_EVENT, () => {
    wipeAccountRoles();
  });
  // Admin API 401 (cookie expired/revoked): clean reauth state —
  // roles + exchange memo wiped so the shield hides and the next
  // identity event / menu open re-exchanges from the Google proof.
  window.addEventListener(ADMIN_UNAUTHORIZED_EVENT, () => {
    wipeAccountRoles();
  });
  window.addEventListener(CLIENT_GOOGLE_CHANGE_EVENT, () => {
    const identityKey = rolesIdentityKey();
    if (!identityKey) {
      wipeAccountRoles();
      return;
    }
    if (
      rolesCache?.identityKey !== identityKey &&
      rolesInflight?.identityKey !== identityKey
    ) {
      wipeAccountRoles();
      void runSsoExchange().then(() => fetchAccountRoles());
    }
  });
  // No admin-session listener on purpose: a gate login after the
  // roles fetch is already reflected by the Navbar's own
  // /api/admin/session flag (the menu ORs both), and the partner
  // half never depends on the admin cookie — refetching here would
  // only break the call-once rule at boot.
};
installRolesListeners();

/**
 * Sign the client out of Google (shared by this component's own
 * sign-out button and by the navbar account menu).
 *
 * Single identity: signing out of Google also ends the Supabase
 * session (the merchant portal signs in through Supabase Auth).
 * Without this, the portal would silently re-authenticate from the
 * still-live session on its next mount and the sign-out would look
 * broken. Note: this also ends the admin panel's Supabase session
 * if the admin signs out of Google in the same browser — the admin
 * just signs in to the admin panel again afterwards.
 *
 * Dispatches CLIENT_GOOGLE_CHANGE_EVENT so every listener (navbar,
 * "مواقعي", order form) refreshes. F3: plain sign-out ALSO clears
 * the admin device token — it must not survive 12h in localStorage
 * after the identity that minted it signed out.
 */
export const signOutClientGoogleAccount = (): void => {
  // SSO bridge: Google sign-out ends the admin session on THIS
  // device (cookie cleared server-side, keepalive) and wipes the
  // roles cache — the next account must not inherit the shield.
  // Device scope only: the owner's other devices stay signed in.
  void adminLogoutViaApi({ scope: 'device' }).catch(() => undefined);
  if (supabase) {
    void supabase.auth.signOut().catch(() => {});
  }
  clearStoredGoogleProfile();
  wipeAccountRoles();
  setDeviceAdminAuthenticated(false); // F3
  // FIX1: sign-out wipes user-scoped memory + localStorage
  // (stores/orders/favorites/drafts/identity/session credential —
  // enumerated in lib/userScope.ts). Cloud restores on next sign-in.
  clearUserCache();
  disableGoogleAutoSelect();
  window.dispatchEvent(new CustomEvent(CLIENT_GOOGLE_CHANGE_EVENT));
};

/**
 * Switch Google accounts («تبديل الحساب»): full-page redirect to
 * Google's real account chooser (prompt=select_account via Supabase
 * OAuth — see switchGoogleAccount in lib/userSync.ts for the wipe
 * sequence and why GIS alone cannot force the chooser). Kept as a
 * named alias for existing callers; new surfaces call
 * switchGoogleAccount directly and show its loading state.
 */
export const switchClientGoogleAccount = (): void => {
  void switchGoogleAccount();
};

export const ClientGoogleSignIn: React.FC<{
  compact?: boolean;
  width?: number;
  onAuthChange?: (profile: GoogleUserProfile | null) => void;
  /**
   * Avatar-only mode (navbar): renders just the avatar button — no
   * username text, no sign-out icon. The avatar opens the account
   * menu, which holds the account details, sign-out and
   * switch-account. When signed out it still renders the official
   * Google button, exactly like the default mode.
   */
  avatarOnly?: boolean;
  onAvatarClick?: () => void;
  /** Whether the account menu opened from the avatar is currently open. */
  menuOpen?: boolean;
  /** Partner gate: identity stays in partner-only session storage. */
  isolatedPartner?: boolean;
}> = ({ compact = false, width = 200, onAuthChange, avatarOnly = false, onAvatarClick, menuOpen = false, isolatedPartner = false }) => {
  const { t, lang } = useLanguage();
  const [profile, setProfile] = useState<GoogleUserProfile | null>(() => {
    if (!isolatedPartner) return getStoredGoogleProfile();
    try {
      const credential = sessionStorage.getItem(PARTNER_GOOGLE_CREDENTIAL_KEY);
      return credential ? decodeGoogleCredentialJwt(credential) : null;
    } catch { return null; }
  });
  const [ready, setReady] = useState(false);
  const buttonRef = useRef<HTMLDivElement>(null);
  const initTriedRef = useRef(false);

  const handleSignedIn = (p: GoogleUserProfile, credential?: string) => {
    if (isolatedPartner) {
      try {
        if (credential) sessionStorage.setItem(PARTNER_GOOGLE_CREDENTIAL_KEY, credential);
      } catch {}
      try { localStorage.setItem(PARTNER_SESSION_HINT_KEY, '1'); } catch {}
      window.dispatchEvent(new CustomEvent(PARTNER_SESSION_CHANGE_EVENT));
      setProfile(p);
      onAuthChange?.(p);
      return;
    }
    // FIX1 ordering: remember the NEW credential before dispatching
    // the identity change, so the account-switch wipe (triggered by
    // listeners/hydrate) drops the old account's state while
    // preserving this credential, then sync overwrites from cloud.
    if (credential) rememberGoogleCredential(credential);
    try {
      safeLocalSet('sketch_client_email', p.email);
    } catch {}
    // Roles belong to the previous identity until proven otherwise:
    // wipe, then exchange the fresh Google proof (owner gets the
    // admin cookie minted seamlessly) and ask for roles once.
    wipeAccountRoles();
    void runSsoExchange().then(() => fetchAccountRoles());
    setProfile(p);
    window.dispatchEvent(new CustomEvent(CLIENT_GOOGLE_CHANGE_EVENT, { detail: p }));
    onAuthChange?.(p);
    // M4: hydrate مواقعي/favorites/studio/dashboard from cloud and
    // save the fresh profile. Fire-and-forget — local UI already set.
    void hydrateUserState(true);
    queueSaveProfile({
      name: p.name,
      email: p.email,
      ...(p.picture ? { picture: p.picture } : {}),
    });
  };

  const handleSignOut = () => {
    playClick();
    if (isolatedPartner) {
      try { sessionStorage.removeItem(PARTNER_GOOGLE_CREDENTIAL_KEY); localStorage.removeItem(PARTNER_SESSION_HINT_KEY); } catch {}
      window.dispatchEvent(new CustomEvent(PARTNER_SESSION_CHANGE_EVENT));
      void fetch('/api/partner/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
      setProfile(null);
      onAuthChange?.(null);
      return;
    }
    signOutClientGoogleAccount();
    setProfile(null);
    onAuthChange?.(null);
  };

  // Boot: exchange any surviving Google proof once (owner cookie
  // re-minted if it lapsed), then ask which dropdown rows show.
  useEffect(() => {
    if (!isolatedPartner) void runSsoExchange().then(() => fetchAccountRoles());
  }, [isolatedPartner]);

  // Initialise GIS once and render the official Google button.
  // The GIS script loads async, so retry a few times if it is not ready yet.
  useEffect(() => {
    if (profile) return;
    // Lazy GSI (Task C): inject the script now that a platform/auth
    // surface is actually showing the sign-in button; the poll below
    // picks it up once loaded. Never loads on store routes (the
    // loader refuses there).
    void loadGoogleIdentityScript();
    let attempts = 0;
    const timer = window.setInterval(() => {
      // Hidden tab: don't burn the bounded attempts (the SDK may
      // still be loading); resume counting when visible again.
      if (document.visibilityState !== 'visible') return;
      attempts += 1;
      if (initTriedRef.current || attempts > 20) {
        window.clearInterval(timer);
        return;
      }
      if (!getActiveGoogleClientId() || !isGoogleSdkReady()) return;
      initTriedRef.current = true;
      window.clearInterval(timer);
      const ok = initGoogleIdentity(handleSignedIn, undefined, { persistIdentity: !isolatedPartner });
      if (ok && buttonRef.current) {
        renderGoogleOfficialButton(buttonRef.current, { theme: 'outline', size: 'medium', text: 'signin_with', width, locale: lang });
        setReady(true);
      }
    }, 500);
    return () => { window.clearInterval(timer); removeGoogleIdentityHandler(handleSignedIn); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // Re-render the official Google button in the current site language
  // when the language changes: the GIS renderButton locale is a
  // render-time option only — the button does not follow the page
  // language by itself (it stayed Arabic because renderButton was
  // hardcoded to locale 'ar').
  useEffect(() => {
    if (profile || !ready || !buttonRef.current || !isGoogleSdkReady()) return;
    buttonRef.current.innerHTML = '';
    renderGoogleOfficialButton(buttonRef.current, { theme: 'outline', size: 'medium', text: 'signin_with', width, locale: lang });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  // Keep in sync when sign-in/out happens elsewhere (e.g. another tab).
  useEffect(() => {
    if (isolatedPartner) return;
    const refresh = () => setProfile(getStoredGoogleProfile());
    window.addEventListener('storage', refresh);
    window.addEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refresh);
    };
  }, [isolatedPartner]);

  if (profile) {
    // Avatar-only mode (navbar): the avatar alone opens the account
    // menu — no username text, no sign-out icon in the bar itself.
    if (avatarOnly) {
      return (
        <button
          type="button"
          onClick={() => onAvatarClick?.()}
          className="shrink-0 focus:outline-hidden"
          title={t('nav.046', { name: profile.name })}
          aria-label={t('nav.018')}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
        >
          {profile.picture ? (
            <img
              src={profile.picture}
              alt={profile.name}
              className="w-7 h-7 rounded-full border-2 border-[#D9722B] object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="w-7 h-7 rounded-full bg-[#C2410C] text-white text-xs font-black flex items-center justify-center">
              {profile.name.charAt(0)}
            </span>
          )}
        </button>
      );
    }
    return (
      <div className="flex items-center gap-1.5 shrink-0" title={t('auth.004', { email: profile.email })}>
        {profile.picture ? (
          <img
            src={profile.picture}
            alt={profile.name}
            className="w-7 h-7 rounded-full border-2 border-[#D9722B] object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="w-7 h-7 rounded-full bg-[#C2410C] text-white text-xs font-black flex items-center justify-center">
            {profile.name.charAt(0)}
          </span>
        )}
        {!compact && (
          <span className="hidden sm:block text-xs font-black max-w-24 truncate">{profile.name}</span>
        )}
        <button
          onClick={handleSignOut}
          className="p-1.5 rounded-lg border-2 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-red-500 hover:border-red-400 transition-colors"
          title={t('auth.001')}
          aria-label={t('auth.001')}
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // No Google Client ID configured — the button cannot work; hide it
  // quietly instead of showing a broken sign-in.
  if (!getActiveGoogleClientId()) return null;

  return (
    <div className="flex min-w-0 max-w-full items-center overflow-hidden" title={t('auth.002')}>
      <div ref={buttonRef} className="flex max-w-full items-center overflow-hidden" />
      {!ready && (
        <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 px-2">{t('auth.003')}</span>
      )}
    </div>
  );
};
