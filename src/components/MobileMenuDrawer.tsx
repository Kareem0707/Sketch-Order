// Module 6 (Phase 5) — Mobile Menu Drawer.
// Slide-over panel (<lg only) that holds every secondary nav item the
// 58px mobile header no longer shows: account / Google sign-in, My
// Sites, control-panel + admin entries, templates, merchant portal,
// language switcher, theme toggle, features/pricing links.
// Rendered OUTSIDE the sticky <header> (Navbar renders it as a
// sibling): the header's backdrop-blur would break fixed positioning
// of any descendant, so the drawer must not live inside it.
// AccountMenuContent lives here too (moved verbatim from Navbar.tsx)
// so the desktop avatar dropdowns and the drawer share one source.
import React, { useEffect, useState } from 'react';
import {
  X,
  Grid,
  Store,
  Sun,
  Moon,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  Globe,
  LogOut,
  ArrowLeftRight,
  ShieldCheck,
} from 'lucide-react';
import { playClick } from '../utils/soundEffects';
import {
  ClientGoogleSignIn,
} from './ClientGoogleSignIn';
import type { GoogleUserProfile } from '../types';
import { useLanguage, LANGUAGES } from '../i18n';
import brushLogoBlack from '../assets/sketch-brush-logo-black.png';
import brushLogoWhite from '../assets/sketch-brush-logo-white.png';

export interface MyStoreItem {
  subdomain: string;
  brandName: string;
}

/**
 * Account menu content — shared by the desktop avatar dropdown, the
 * mobile avatar dropdown and the mobile hamburger menu. Shows the
 * actually signed-in Google account (avatar + name + email), sign-out,
 * and switch-account (which goes through the real Google sign-in flow
 * — never an invented account). The admin row appears ONLY when
 * isAdmin is true (admin Google account, or this device passed the
 * #secret-admin gate) — a signed-out visitor or a non-admin account
 * never sees it. The panel/border around it is the caller's job.
 */
export const AccountMenuContent: React.FC<{
  profile: GoogleUserProfile;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onSignOut: () => void;
  onSwitchAccount: () => void;
}> = ({ profile, isAdmin, onOpenAdmin, onSignOut, onSwitchAccount }) => {
  const { t } = useLanguage();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2.5 px-2 pt-1.5 pb-2 border-b border-zinc-200 dark:border-zinc-700">
        {profile.picture ? (
          <img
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
          className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors"
          title={t('nav.010')}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span className="flex-1">{t('nav.011')}</span>
        </button>
      )}

      <button
        onClick={onSwitchAccount}
        className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        title={t('nav.053')}
      >
        <ArrowLeftRight className="w-4 h-4 text-[#D9722B] dark:text-[#E88B4D] shrink-0" />
        <span className="flex-1">{t('nav.052')}</span>
      </button>

      <button
        onClick={onSignOut}
        className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center gap-2 text-red-500 hover:bg-red-500/10 transition-colors"
        title={t('nav.051')}
      >
        <LogOut className="w-4 h-4 shrink-0" />
        <span>{t('nav.051')}</span>
      </button>
    </div>
  );
};

interface MobileMenuDrawerProps {
  open: boolean;
  onClose: () => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  clientProfile: GoogleUserProfile | null;
  isAdminSignedIn: boolean;
  myStores: MyStoreItem[];
  getStoreLink: (subdomain: string) => string;
  onOpenAdmin: () => void;
  onSignOut: () => void;
  onSwitchAccount: () => void;
  onAuthChange: (profile: GoogleUserProfile | null) => void;
  onOpenTemplates: () => void;
  onOpenMerchantPortal: () => void;
  onOpenOrderModal: () => void;
  onNavClick: (id: string) => void;
  onOpenStore: (subdomain: string) => void;
  onOpenStorePortal: (subdomain: string) => void;
}

export const MobileMenuDrawer: React.FC<MobileMenuDrawerProps> = ({
  open,
  onClose,
  isDarkMode,
  onToggleDarkMode,
  clientProfile,
  isAdminSignedIn,
  myStores,
  getStoreLink,
  onOpenAdmin,
  onSignOut,
  onSwitchAccount,
  onAuthChange,
  onOpenTemplates,
  onOpenMerchantPortal,
  onOpenOrderModal,
  onNavClick,
  onOpenStore,
  onOpenStorePortal,
}) => {
  const { t, lang, setLang } = useLanguage();

  // Entry slide-in (CSS transition; the panel mounts translated fully
  // off-screen to the left and eases in on the next frame). Closing
  // unmounts immediately — same as the old inline dropdown.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!open) return;
    setVisible(false);
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setVisible(true)),
    );
    return () => cancelAnimationFrame(raf);
  }, [open ]);

  // Lock background scroll while the drawer is open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open ]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] lg:hidden" aria-hidden={false}>
      {/* Backdrop — tap closes. */}
      <div
        data-mobile-menu-backdrop
        className={`absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-300 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={() => {
          playClick();
          onClose();
        }}
        aria-hidden="true"
      />
      {/* Panel — slides in from the physical left (the trigger side in
          RTL, where the hamburger sits). Full height, scrollable. */}
      <aside
        data-mobile-menu-drawer
        role="dialog"
        aria-label={t('nav.019')}
        className={`absolute inset-y-0 left-0 w-[320px] max-w-[85vw] overflow-y-auto border-e-2 py-3 px-3 space-y-2 transition-transform duration-300 ease-out ${
          visible ? 'translate-x-0' : '-translate-x-full'
        } ${
          isDarkMode
            ? 'bg-[#18181B] border-zinc-700 text-white'
            : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
        }`}
      >
        <div className="flex items-center justify-between px-1 pb-2">
          <img
            src={isDarkMode ? brushLogoWhite : brushLogoBlack}
            alt="SKETCH ORDER"
            className="h-7 w-auto object-contain"
          />
          <button
            onClick={() => {
              playClick();
              onClose();
            }}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              isDarkMode
                ? 'border-[#262626] bg-[#1C1C1C] text-white'
                : 'border-[#E6E3DC] bg-white text-[#141517]'
            }`}
            aria-label={t('gallery.modalClose')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className={`rounded-xl border p-2 ${isDarkMode ? 'bg-zinc-900/60 border-zinc-700' : 'bg-zinc-50 border-zinc-200'}`}>
          <p className="px-1 pt-0.5 text-[11px] font-black opacity-60">{t('nav.018')}</p>
          {clientProfile ? (
            <div className="py-1.5">
              <AccountMenuContent
                profile={clientProfile}
                isAdmin={isAdminSignedIn}
                onOpenAdmin={onOpenAdmin}
                onSignOut={onSignOut}
                onSwitchAccount={onSwitchAccount}
              />
            </div>
          ) : (
            <div className="py-1.5">
              <ClientGoogleSignIn width={260} onAuthChange={onAuthChange} />
            </div>
          )}
        </div>

        <div className={`rounded-xl border p-2 space-y-1.5 ${isDarkMode ? 'bg-zinc-900/60 border-zinc-700' : 'bg-zinc-50 border-zinc-200'}`}>
          <p className="px-1 pt-0.5 text-[11px] font-black opacity-60">{t('nav.047', { count: myStores.length })}</p>
          {!clientProfile && (
            <div className="px-1 py-2 text-center space-y-2">
              <p className="text-[11px] font-bold opacity-70 leading-relaxed">{t('nav.029')}</p>
              <div className="flex justify-center py-1">
                <ClientGoogleSignIn width={240} onAuthChange={onAuthChange} />
              </div>
            </div>
          )}
          {clientProfile && myStores.length === 0 && (
            <p className="px-1 py-2 text-[11px] font-bold opacity-70 leading-relaxed text-center">{t('nav.033')}</p>
          )}
          {myStores.map((store) => (
            <div
              key={store.subdomain}
              className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700"
            >
              <div className="flex-1 min-w-0 text-right">
                <p className="text-xs font-black truncate">{store.brandName}</p>
                <p className="text-[10px] font-bold opacity-60 truncate" dir="ltr">
                  {getStoreLink(store.subdomain)}
                </p>
              </div>
              <button
                onClick={() => {
                  playClick();
                  onClose();
                  onOpenStore(store.subdomain);
                }}
                className="p-2 rounded-lg border-2 border-[#D9722B] text-[#D9722B] shrink-0"
                title={t('nav.020')}
                aria-label={t('nav.043', { name: store.brandName })}
              >
                <ExternalLink className="w-4 h-4" />
              </button>
              <button
                onClick={() => onOpenStorePortal(store.subdomain)}
                className="p-2 rounded-lg bg-[#D9722B] text-white shrink-0"
                title={t('nav.021')}
                aria-label={t('nav.045', { name: store.brandName })}
              >
                <KeyRound className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Control-panel entry — same as the top-bar icon: one store
            -> its portal; no store -> order; several -> the مواقعي list
            above has a portal button per store. */}
        {clientProfile && (
          <button
            onClick={() => {
              playClick();
              if (myStores.length === 1) {
                onClose();
                onOpenStorePortal(myStores[0].subdomain);
              } else if (myStores.length === 0) {
                onClose();
                onOpenOrderModal();
              }
            }}
            className={`w-full text-right p-2.5 text-xs font-black border rounded-xl flex items-center justify-between ${
              isDarkMode
                ? 'bg-zinc-800 text-zinc-200 border-zinc-700'
                : 'bg-zinc-50 text-zinc-800 border-zinc-300'
            }`}
          >
            <span className="flex items-center gap-2">
              <LayoutDashboard className="w-4 h-4 text-[#D9722B]" />
              <span>{t('nav.034')}</span>
            </span>
            <span className="text-[10px] bg-[#D9722B]/15 text-[#D9722B] px-2 py-0.5 rounded-full font-bold">
              {myStores.length === 1 ? t('nav.022') : myStores.length > 1 ? t('nav.048', { count: myStores.length }) : t('nav.023')}
            </span>
          </button>
        )}

        {/* Admin entry — same gate as the top-bar shield and the
            account-menu row: admin Google account, or this device
            passed the #secret-admin gate. */}
        {isAdminSignedIn && (
          <button
            onClick={onOpenAdmin}
            className={`w-full text-right p-2.5 text-xs font-black border rounded-xl flex items-center justify-between ${
              isDarkMode
                ? 'bg-amber-400/10 text-amber-300 border-amber-400/40'
                : 'bg-amber-50 text-amber-700 border-amber-300'
            }`}
            title={t('nav.010')}
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#D9722B]" />
              <span>{t('nav.011')}</span>
            </span>
          </button>
        )}

        <button
          onClick={() => {
            playClick();
            onClose();
            onOpenTemplates();
          }}
          className="w-full text-right p-3 text-xs font-black bg-[#D9722B] text-white flex items-center justify-between rounded-xl shadow-xs"
        >
          <span className="flex items-center gap-2">
            <Grid className="w-4 h-4" />
            <span>{t('nav.035')}</span>
          </span>
          <span className="text-[10px] bg-black/40 text-white px-2 py-0.5 rounded-full font-bold">{t('nav.036')}</span>
        </button>

        <button
          onClick={() => {
            playClick();
            onClose();
            onOpenMerchantPortal();
          }}
          className={`w-full text-right p-2.5 text-xs font-black border rounded-xl flex items-center justify-between ${
            isDarkMode
              ? 'bg-zinc-800 text-zinc-200 border-zinc-700'
              : 'bg-zinc-50 text-zinc-800 border-zinc-300'
          }`}
        >
          <span className="flex items-center gap-2">
            <Store className="w-4 h-4 text-[#D9722B]" />
            <span>{t('nav.037')}</span>
          </span>
          <span className="text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-full font-bold">{t('nav.038')}</span>
        </button>

        <div className="pt-2 border-t border-zinc-700/30 space-y-1">
          <button
            onClick={() => {
              playClick();
              onToggleDarkMode();
            }}
            className="w-full text-right p-2 text-xs font-bold hover:bg-neutral-500/10 rounded-lg flex items-center justify-between"
            aria-label={t('nav.014')}
          >
            <span className="flex items-center gap-2">
              <span className={`w-8 h-8 shrink-0 border-2 sketch-border-circle sketch-shadow-sm flex items-center justify-center ${isDarkMode ? 'border-[#3A3A3A] bg-[#1C1C1C]' : 'border-[#0F0F0F] bg-white'}`}>
                {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#0F0F0F]" />}
              </span>
              <span>{isDarkMode ? t('nav.024') : t('nav.025')}</span>
            </span>
          </button>
          {/* Language — the globe lives in the top bar from md up;
              below md the switcher lives here instead. */}
          <div className="w-full text-right p-2">
            <p className="text-[11px] font-black opacity-60 pb-1.5 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              {t('nav.049')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  onClick={() => {
                    playClick();
                    setLang(l.code);
                    onClose();
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-colors ${
                    l.code === lang
                      ? 'bg-[#D9722B] text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {l.nativeName}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={() => onNavClick('core-features')}
            className="w-full text-right p-2 text-xs font-bold hover:bg-neutral-500/10 rounded-lg"
          >{t('nav.040')}</button>
          <button
            onClick={() => onNavClick('pricing-plans')}
            className="w-full text-right p-2 text-xs font-black text-[#D9722B] dark:text-[#E88B4D] hover:bg-neutral-500/10 rounded-lg"
          >{t('nav.041')}</button>
        </div>
      </aside>
    </div>
  );
};
