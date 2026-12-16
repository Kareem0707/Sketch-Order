// Header cleanup (2026-12-12) — the slide-over drawer and its
// hamburger trigger are retired: the header is one calm row at every
// width (مواقعي + language + theme + account + CTA), so nothing needs
// a drawer any more. Every item the drawer used to carry has a home:
//   account / Google sign-in -> header account button + panel
//   My Sites                 -> header مواقعي dropdown
//   control panel            -> desktop header icon + account-menu
//                               row below (mobile) + مواقعي buttons
//   admin                    -> desktop header shield + account-menu
//                               admin row below (mobile); same gate
//   templates / portal       -> floating bottom dock tabs
//   theme / language         -> header utility group
//   features / pricing       -> home sections (pricing also footer)
// This file now hosts only AccountMenuContent, shared by the header
// account dropdown at every width.
import React from 'react';
import {
  LayoutDashboard,
  LogOut,
  ArrowLeftRight,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import type { GoogleUserProfile } from '../types';
import { useLanguage } from '../i18n';

export interface MyStoreItem {
  subdomain: string;
  brandName: string;
}

/**
 * Account menu content — shown in the header account dropdown.
 * Shows the actually signed-in Google account (avatar + name +
 * email), sign-out, and switch-account (which goes through the real
 * Google sign-in flow — never an invented account). The admin row
 * appears ONLY when isAdmin is true (admin Google account, or this
 * device passed the #secret-admin gate) — a signed-out visitor or a
 * non-admin account never sees it; on mobile this row is Kareem's
 * admin entry (the shield icon is desktop-only). The control-panel
 * row is mobile-only (lg:hidden): on desktop the header carries the
 * LayoutDashboard icon instead. The panel/border around it is the
 * caller's job.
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
  const { t } = useLanguage();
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
          <span className="w-10 h-10 rounded-full bg-[#D9722B] text-white text-sm font-black flex items-center justify-center shrink-0">
            {profile.name.charAt(0)}
          </span>
        )}
        <div className="min-w-0">
          <p className="text-sm font-black truncate">{profile.name}</p>
          <p className="text-[11px] font-bold opacity-60 truncate" dir="ltr">{profile.email}</p>
        </div>
      </div>

      {isAdmin && (
        <button
          onClick={onOpenAdmin}
          className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 text-[#C2410C] dark:text-[#E88B4D] hover:bg-[#F97316]/10 transition-colors"
          title={t('nav.010')}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span className="flex-1">{t('nav.011')}</span>
        </button>
      )}

      {onOpenDashboard && (
        <button
          onClick={onOpenDashboard}
          className="lg:hidden w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          title={t('nav.009')}
        >
          <LayoutDashboard className="w-4 h-4 text-[#D9722B] dark:text-[#E88B4D] shrink-0" />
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
          <Loader2 className="w-4 h-4 text-[#D9722B] dark:text-[#E88B4D] shrink-0 animate-spin" />
        ) : (
          <ArrowLeftRight className="w-4 h-4 text-[#D9722B] dark:text-[#E88B4D] shrink-0" />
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
