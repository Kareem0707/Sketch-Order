// Sketch Order — Navbar identity chunk (Phase 1.6 bundle).
//
// Everything identity-heavy behind the header — useMyStores
// (supabase-js + userSync + realtime), the MyStoreCard lifecycle
// UI, unsynced-order notices, the Google sign-in button and the
// account menu — lives in this module so the Navbar shell paints
// without it. The shell (Navbar.tsx) renders logo / مواقعي /
// language / theme / account / CTA from localStorage hints
// (stored Google profile + badge-count hint below), then loads
// this chunk: immediately after mount when a signed-in hint
// exists, at idle when signed out, and instantly on first
// dropdown interaction either way. Signed-in behaviour (badge,
// dropdown, account menu, sign-out, account switch) is unchanged
// once loaded; before load the dropdowns show the same loading
// copy they already showed while fetching.
import React, { useEffect, useRef } from 'react';
import {
  ArrowLeftRight,
  LayoutDashboard,
  Loader2,
  LogOut,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useMyStores, type MyStoreEntry } from '../hooks/useMyStores';
import type { UnsyncedLocalOrder } from '../lib/userSync';
import type { GoogleUserProfile } from '../types';
import { useLanguage } from '../i18n';
import {
  fetchAccountRoles,
  useAccountRoles,
} from './ClientGoogleSignIn';

export { MyStoreCard } from './merchant/MyStoreLifecycle';
export { UnsyncedLocalOrderNotices } from './merchant/UnsyncedLocalOrderNotice';
export { fetchAccountRoles };
export {
  ClientGoogleSignIn,
  signOutClientGoogleAccount,
  switchGoogleAccount,
} from './ClientGoogleSignIn';

/**
 * Account menu content — shown in the header account dropdown.
 * Shows the actually signed-in Google account (avatar + name +
 * email), then the role rows, then switch-account / sign-out.
 *
 * Role rows come from GET /api/auth/roles (useAccountRoles in
 * ClientGoogleSignIn — server-verified admin cookie and/or Google
 * ID token; no client-side email comparison, no owner address in
 * the bundle):
 *   - «لوحة الأدمن» -> /secret-admin, when roles.isAdmin or the
 *     Navbar's own admin-session flag (isAdmin prop) is true.
 *     The click still goes through onOpenAdmin so the App gate
 *     flow decides panel-vs-gate; the href is the real route.
 *   - «أرباح الكوبون (بوابة الشركاء)» -> /partner, when
 *     roles.isPartner (active promo code owned by this account).
 * Both sit above «تبديل الحساب» / «تسجيل الخروج». Visibility is
 * the only thing these rows control — the panel and the partner
 * portal enforce their own server-side checks.
 *
 * The control-panel row is mobile-only (lg:hidden): on desktop
 * the header carries the LayoutDashboard icon instead. The
 * panel/border around the menu is the caller's job.
 */
export const AccountMenuContent: React.FC<{
  profile: GoogleUserProfile;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onOpenDashboard?: () => void;
  onSignOut: () => void;
  onSwitchAccount: () => void;
  /** «جاري فتح حسابات Google...» while the chooser redirect runs. */
  switchingAccount?: boolean;
  switchAccountError?: string | null;
}> = ({ profile, isAdmin, onOpenAdmin, onOpenDashboard, onSignOut, onSwitchAccount, switchingAccount = false, switchAccountError = null }) => {
  const { t, lang } = useLanguage();
  const roles = useAccountRoles();
  // Strict: cookie/device flag (isAdmin prop) never suffices;
  // only server-verified owner Google identity shows the row.
  void isAdmin;
  const showAdminRow = roles.isAdmin;
  const showPartnerRow = roles.isPartner;
  const adminLabel = lang === 'ar' ? 'لوحة الأدمن' : 'Admin panel';
  const partnerLabel =
    lang === 'ar'
      ? 'أرباح الكوبون (بوابة الشركاء)'
      : 'Coupon earnings (partner portal)';
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2.5 px-2 pt-1.5 pb-2 border-b border-zinc-200 dark:border-zinc-700">
        {profile.picture ? (
          <img loading="lazy" decoding="async"
            src={profile.picture}
            alt={profile.name}
            className="w-10 h-10 rounded-full border-2 border-[#D9722B] object-cover shrink-0"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="w-10 h-10 rounded-full bg-[#C2410C] text-white text-sm font-black flex items-center justify-center shrink-0">
            {profile.name.charAt(0)}
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-black truncate">{profile.name}</p>
          <p className="text-[11px] font-bold opacity-60 truncate" dir="ltr">{profile.email}</p>
        </div>
      </div>

      {showAdminRow && (
        <a
          href="/secret-admin"
          onClick={(event) => {
            event.preventDefault();
            if (!switchingAccount) onOpenAdmin();
          }}
          aria-disabled={switchingAccount || undefined}
          className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 text-[#C2410C] dark:text-[#E88B4D] hover:bg-[#F97316]/10 transition-colors"
          title={t('nav.010')}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span className="flex-1">{adminLabel}</span>
        </a>
      )}

      {showPartnerRow && (
        <a
          href="/partner"
          onClick={(event) => {
            if (switchingAccount) event.preventDefault();
          }}
          aria-disabled={switchingAccount || undefined}
          className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 text-[#C2410C] dark:text-[#E88B4D] hover:bg-[#F97316]/10 transition-colors"
          title={partnerLabel}
        >
          <Wallet className="w-4 h-4 shrink-0" />
          <span className="flex-1">{partnerLabel}</span>
        </a>
      )}

      {onOpenDashboard && (
        <button
          onClick={onOpenDashboard}
          className="lg:hidden w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          title={t('nav.009')}
        >
          <LayoutDashboard className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D] shrink-0" />
          <span className="flex-1">{t('nav.034')}</span>
        </button>
      )}

      <button
        onClick={onSwitchAccount}
        disabled={switchingAccount}
        aria-busy={switchingAccount}
        className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-70 disabled:cursor-wait"
        title={t('nav.053')}
      >
        {switchingAccount ? (
          <Loader2 className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D] shrink-0 animate-spin" />
        ) : (
          <ArrowLeftRight className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D] shrink-0" />
        )}
        <span className="flex-1">{switchingAccount ? t('auth.005') : t('nav.052')}</span>
      </button>
      {switchAccountError && (
        <p className="px-2.5 pb-1 text-[11px] font-bold text-red-500 leading-relaxed">{switchAccountError}</p>
      )}

      <button
        onClick={onSignOut}
        disabled={switchingAccount}
        className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 text-red-500 hover:bg-red-500/10 transition-colors disabled:opacity-50"
        title={t('nav.051')}
      >
        <LogOut className="w-4 h-4 shrink-0" />
        <span>{t('nav.051')}</span>
      </button>
    </div>
  );
};

export interface NavbarIdentityData {
  entries: MyStoreEntry[];
  unsyncedLocalOrders: UnsyncedLocalOrder[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** Badge-count hint the shell paints before this chunk loads. */
export const MY_STORES_BADGE_HINT_KEY = 'sketch_my_stores_badge_hint_v1';

/**
 * Mounts the real useMyStores hook and reports its state up to the
 * shell. Renders nothing. Also persists the badge hint (keyed by
 * identity email) so the next visit's shell paints the right count
 * immediately instead of flashing 0.
 */
export const MyStoresBridge: React.FC<{
  onData: (data: NavbarIdentityData) => void;
}> = ({ onData }) => {
  const { entries, unsyncedLocalOrders, loading, error, identity, refresh } =
    useMyStores();

  // Boot: resolve the dropdown role rows once for this identity
  // (fetchAccountRoles dedupes/caches; sign-in and account-switch
  // refetch through its own listeners).
  useEffect(() => {
    void fetchAccountRoles();
  }, []);

  // Stable refresh identity for the shell (the hook's own callback
  // may change identity; the shell compares reported fields).
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const stableRefreshRef = useRef<() => Promise<void>>(() =>
    refreshRef.current(),
  );

  const onDataRef = useRef(onData);
  onDataRef.current = onData;
  useEffect(() => {
    onDataRef.current({
      entries,
      unsyncedLocalOrders,
      loading,
      error,
      refresh: stableRefreshRef.current,
    });
  }, [entries, unsyncedLocalOrders, loading, error]);

  useEffect(() => {
    if (loading) return;
    try {
      localStorage.setItem(
        MY_STORES_BADGE_HINT_KEY,
        JSON.stringify({ email: identity.email ?? '', count: entries.length }),
      );
    } catch {
      // Hint is best-effort paint only.
    }
  }, [loading, entries.length, identity.email]);

  return null;
};
