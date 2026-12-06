import React, { useState, useEffect, useRef } from 'react';
import {
  ShoppingBag,
  Menu,
  X,
  Grid,
  ShieldCheck,
  Store,
  Sun,
  Moon,
  Copy,
  Check,
  ExternalLink,
  KeyRound,
  ChevronDown,
  LayoutDashboard,
  Globe,
  LogOut,
  ArrowLeftRight,
} from 'lucide-react';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { playClick } from '../utils/soundEffects';
import { isDeviceAdminAuthenticated, AUTHORIZED_OWNER_EMAIL } from './SecretAdminGateModal';
import { loadTenantStoresByOwnerEmail } from '../lib/storePersistence';
import {
  ClientGoogleSignIn,
  CLIENT_GOOGLE_CHANGE_EVENT,
  signOutClientGoogleAccount,
  switchClientGoogleAccount,
} from './ClientGoogleSignIn';
import { getStoredGoogleProfile } from '../services/googleAuthService';
import type { GoogleUserProfile } from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { TenantStoreAccount } from '../types';
import brushLogoBlack from '../assets/sketch-brush-logo-black.png';
import brushLogoWhite from '../assets/sketch-brush-logo-white.png';
import { useLanguage, LANGUAGES } from '../i18n';

interface NavbarProps {
  onOpenOrderModal: () => void;
  onOpenStudio: () => void;
  onOpenTemplates: () => void;
  onOpenOwnerAdmin: () => void;
  onOpenMerchantPortal: (subdomain?: string) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  isAdminAuthenticated?: boolean;
}

interface MyStoreItem {
  subdomain: string;
  brandName: string;
}

// The two accounts that own the platform: the Google gate account and
// the Supabase admin-panel account (same list as PLATFORM_ADMIN_EMAILS
// in ClientMerchantPortal.tsx).
const ADMIN_EMAILS = [AUTHORIZED_OWNER_EMAIL.toLowerCase(), 'karimo07zsc@gmail.com'];
const isAdminEmail = (email?: string | null): boolean =>
  !!email && ADMIN_EMAILS.includes(email.trim().toLowerCase());

/**
 * Account menu content — shared by the desktop avatar dropdown, the
 * mobile avatar dropdown and the mobile hamburger menu. Shows the
 * actually signed-in Google account (avatar + name + email), the admin
 * entry when signed in as admin, sign-out, and switch-account (which
 * goes through the real Google sign-in flow — never an invented
 * account). The panel/border around it is the caller's job.
 */
const AccountMenuContent: React.FC<{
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
          className="w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center justify-between gap-2 bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 transition-colors"
        >
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{t('nav.011')}</span>
          </span>
          <span className="text-[10px] bg-amber-500 text-slate-950 font-black px-2 py-0.5 rounded-full shrink-0">Admin</span>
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

export const Navbar: React.FC<NavbarProps> = ({
  onOpenOrderModal,
  onOpenStudio: _onOpenStudio,
  onOpenTemplates,
  onOpenOwnerAdmin,
  onOpenMerchantPortal,
  isDarkMode,
  onToggleDarkMode,
  isAdminAuthenticated: propIsAdmin,
}) => {
  const { t, lang, setLang } = useLanguage();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => isDeviceAdminAuthenticated());

  // Listen for admin auth updates and storage events
  useEffect(() => {
    if (typeof propIsAdmin !== 'undefined') {
      setIsAdminAuthenticated(propIsAdmin);
    }
  }, [propIsAdmin]);

  useEffect(() => {
    const handleStorageChange = () => {
      setIsAdminAuthenticated(isDeviceAdminAuthenticated());
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Signed-in client (Google, any account — no email restriction).
  const [clientProfile, setClientProfile] = useState<GoogleUserProfile | null>(() => getStoredGoogleProfile());

  // Admin sign-in, checked live: the gate's device flag (set only
  // after a verified Google sign-in as AUTHORIZED_OWNER_EMAIL or the
  // master password, cleared on admin logout) OR a live admin identity
  // right now — the admin Google account signed in as a client, or a
  // live Supabase session for the admin panel. A regular visitor, or a
  // client signed in with any other Google account, never sees the
  // admin entry. (The gate still guards the panel itself when the
  // entry is opened, so the badge is an entry point, not a bypass.)
  const [supabaseAdminSession, setSupabaseAdminSession] = useState(false);
  const isAdminSignedIn =
    isAdminAuthenticated ||
    supabaseAdminSession ||
    isAdminEmail(clientProfile?.email);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;
    const checkSession = async () => {
      try {
        const { data } = await client.auth.getSession();
        if (!cancelled) setSupabaseAdminSession(isAdminEmail(data.session?.user?.email));
      } catch {
        if (!cancelled) setSupabaseAdminSession(false);
      }
    };
    void checkSession();
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      setSupabaseAdminSession(isAdminEmail(session?.user?.email));
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const refreshClient = () => setClientProfile(getStoredGoogleProfile());
    window.addEventListener('storage', refreshClient);
    window.addEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refreshClient as any);
    return () => {
      window.removeEventListener('storage', refreshClient);
      window.removeEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refreshClient as any);
    };
  }, []);

  // "مواقعي" (My Sites): every store this client owns.
  // Supabase path: load by the stored client email (owner_email).
  // Local fallback: the local stores record, filtered to the logged
  // merchant when one is set, else every store on this device.
  const [myStores, setMyStores] = useState<MyStoreItem[]>([]);
  const [mySitesOpen, setMySitesOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [copiedSubdomain, setCopiedSubdomain] = useState<string | null>(null);

  const headerRef = useRef<HTMLElement | null>(null);
  const mySitesRef = useRef<HTMLDivElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileAccountMenuRef = useRef<HTMLDivElement | null>(null);

  // Close the "مواقعي" dropdown / account menu / mobile menu on
  // outside click or Escape.
  // (The dropdown's fixed backdrop alone does not cover the page: the
  // header's backdrop-blur makes fixed descendants relative to the header.)
  useEffect(() => {
    if (!mySitesOpen && !mobileMenuOpen && !langMenuOpen && !accountMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (mySitesOpen && mySitesRef.current && !mySitesRef.current.contains(target)) {
        setMySitesOpen(false);
      }
      if (langMenuOpen && langMenuRef.current && !langMenuRef.current.contains(target)) {
        setLangMenuOpen(false);
      }
      if (
        accountMenuOpen &&
        !(accountMenuRef.current?.contains(target) || mobileAccountMenuRef.current?.contains(target))
      ) {
        setAccountMenuOpen(false);
      }
      if (mobileMenuOpen && headerRef.current && !headerRef.current.contains(target)) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMySitesOpen(false);
        setLangMenuOpen(false);
        setMobileMenuOpen(false);
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mySitesOpen, mobileMenuOpen, langMenuOpen, accountMenuOpen]);

  useEffect(() => {
    let cancelled = false;
    const loadMyStores = async () => {
      try {
        const email = localStorage.getItem('sketch_client_email');
        if (isSupabaseConfigured && email) {
          const stores = await loadTenantStoresByOwnerEmail(email);
          if (cancelled) return;
          setMyStores(
            Object.values(stores).map((s) => ({ subdomain: s.subdomain, brandName: s.brandName })),
          );
          return;
        }
        const raw = localStorage.getItem('sketch_tenant_stores');
        const parsed: Record<string, TenantStoreAccount> = raw ? JSON.parse(raw) : {};
        const all = Object.values(parsed);
        // Prefer stores owned by the stored client email (set at order
        // time); otherwise show every store on this device so a second
        // purchase is not hidden behind the first login.
        const emailNorm = (email || '').trim().toLowerCase();
        const byEmail = emailNorm
          ? all.filter((s) => (s.ownerEmail || '').trim().toLowerCase() === emailNorm)
          : [];
        const filtered = byEmail.length > 0 ? byEmail : all;
        if (cancelled) return;
        setMyStores(filtered.map((s) => ({ subdomain: s.subdomain, brandName: s.brandName })));
      } catch {
        if (!cancelled) setMyStores([]);
      }
    };
    void loadMyStores();
    window.addEventListener('storage', loadMyStores);
    window.addEventListener('sketch_tenant_store_activated', loadMyStores as any);
    window.addEventListener(CLIENT_GOOGLE_CHANGE_EVENT, loadMyStores as any);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', loadMyStores);
      window.removeEventListener('sketch_tenant_store_activated', loadMyStores as any);
      window.removeEventListener(CLIENT_GOOGLE_CHANGE_EVENT, loadMyStores as any);
    };
  }, []);

  const cleanStoreSubdomain = (subdomain: string) => {
    let s = subdomain.trim().toLowerCase();
    const hashIdx = s.indexOf('#/store/');
    if (hashIdx >= 0) s = s.slice(hashIdx + 8);
    s = s.replace(/^https?:\/\//, '').split('/')[0].split('?')[0].split('#')[0];
    return s.replace(/\.sketchorder\.(com|store)$/, '').replace(/\.store$/, '');
  };
  const getStoreLink = (subdomain: string) =>
    `https://sketchorder.vercel.app/#/store/${cleanStoreSubdomain(subdomain)}`;
  const handleCopyStoreLink = (subdomain: string) => {
    try { navigator.clipboard.writeText(getStoreLink(subdomain)); } catch {}
    playClick();
    setCopiedSubdomain(subdomain);
    setTimeout(() => setCopiedSubdomain((prev) => (prev === subdomain ? null : prev)), 2500);
  };
  const handleOpenStore = (subdomain: string) => {
    playClick();
    window.open(getStoreLink(subdomain), '_blank');
  };
  const handleOpenStorePortal = (subdomain: string) => {
    playClick();
    setMySitesOpen(false);
    setMobileMenuOpen(false);
    onOpenMerchantPortal(subdomain);
  };

  // Control-panel icon (shows the moment the client signs in with
  // Google): one store -> straight to its portal; several stores (or
  // none yet) -> open the مواقعي dropdown to pick a store / order one.
  const handleDashboardClick = () => {
    playClick();
    if (myStores.length === 1) {
      handleOpenStorePortal(myStores[0].subdomain);
    } else {
      setMySitesOpen(true);
    }
  };

  // Account menu actions: sign-out and switch-account both go
  // through the shared Google sign-out helper (Supabase session +
  // stored profile + event); switch additionally revokes the old
  // account's grant so Google shows the account chooser, and the
  // navbar then shows the official Google button again.
  const handleAccountSignOut = () => {
    playClick();
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    signOutClientGoogleAccount();
    setClientProfile(null);
  };

  const handleSwitchAccount = () => {
    playClick();
    const email = clientProfile?.email;
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    switchClientGoogleAccount(email);
    setClientProfile(null);
  };

  const handleOpenAdminFromMenu = () => {
    playClick();
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    onOpenOwnerAdmin();
  };

  const handleNavClick = (id: string) => {
    playClick();
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-40 select-none border-b transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#111111]/95 border-[#262626] text-white shadow-md'
          : 'bg-[#FAF8F5]/95 border-[#0F0F0F]/15 text-[#0F0F0F] shadow-xs'
      } backdrop-blur-md`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        {/* Single-Row Clean Navigation Bar - Mobile First & Compact */}
        <div className="flex items-center justify-between h-13 sm:h-15 gap-2">
          
          {/* 1. Official Brush Typography Logo */}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              playClick();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-1.5 group shrink-0 focus:outline-hidden"
            title={t('nav.001')}
          >
            <img
              src={isDarkMode ? brushLogoWhite : brushLogoBlack}
              alt="SKETCH ORDER"
              className="h-8 sm:h-10 md:h-11 object-contain transition-transform group-hover:scale-105"
            />
          </a>

          {/* 2. Desktop Navigation Links (Clean & Streamlined) */}
          <nav className="hidden lg:flex items-center gap-3.5 text-xs font-bold">
            {/* Dedicated Templates Showcase Link */}
            <button
              onClick={() => {
                playClick();
                if (onOpenTemplates) onOpenTemplates();
              }}
              className="font-black px-3.5 py-1.5 border-2 border-[#D9722B] dark:border-[#D9722B]/60 sketch-border-tag bg-[#D9722B]/10 hover:bg-[#D9722B] text-[#D9722B] dark:text-[#E88B4D] hover:text-white transition-all flex items-center gap-1.5 sketch-shadow-sm -rotate-1 active:scale-95"
              title={t('nav.002')}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>{t('app.029')}</span>
            </button>

            <button
              onClick={() => handleNavClick('core-features')}
              className="hover:underline underline-offset-4 transition-all text-zinc-700 dark:text-zinc-300 hover:text-[#D9722B] dark:hover:text-[#E88B4D]"
            >{t('nav.026')}</button>

            <button
              onClick={() => handleNavClick('pricing-plans')}
              className="font-black hover:underline underline-offset-4 transition-all text-[#D9722B] dark:text-[#E88B4D]"
            >{t('nav.027')}</button>
          </nav>

          {/* 3. Action Buttons (Clean, Mobile-Optimized, No Overcrowding) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            
            {/* Merchant Portal (Desktop/Tablet visible, inside drawer on mobile) */}
            <button
              onClick={() => {
                playClick();
                onOpenMerchantPortal();
              }}
              className={`hidden md:flex relative p-2 sm:px-3 sm:py-1.5 border-2 sketch-border-2 items-center gap-1.5 text-xs font-black transition-all ${
                isDarkMode
                  ? 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-[#D9722B] hover:text-zinc-100'
                  : 'border-[#0F0F0F] bg-white text-[#0F0F0F] hover:bg-neutral-50 sketch-shadow-sm'
              }`}
              title={t('nav.003')}
            >
              <Store className="w-3.5 h-3.5 text-[#D9722B] dark:text-[#E88B4D]" />
              <span>{t('nav.028')}</span>
              {myStores.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D9722B] opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#D9722B]"></span>
                </span>
              )}
            </button>

            {/* Client Google sign-in (any Google account) — desktop.
                Signed out: the official Google button. Signed in: the
                avatar alone — it opens the account menu (account
                details + admin entry + switch account + sign-out). */}
            <div className="hidden md:block relative" ref={accountMenuRef}>
              <ClientGoogleSignIn
                avatarOnly
                menuOpen={accountMenuOpen}
                onAvatarClick={() => {
                  playClick();
                  setAccountMenuOpen((prev) => !prev);
                }}
                onAuthChange={setClientProfile}
              />
              {accountMenuOpen && clientProfile && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} aria-hidden="true" />
                  <div
                    className={`absolute top-full mt-2 end-0 z-50 w-72 max-w-[90vw] rounded-xl border-2 p-2 shadow-xl ${
                      isDarkMode ? 'bg-[#18181B] border-zinc-700 text-white' : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
                    }`}
                  >
                    <AccountMenuContent
                      profile={clientProfile}
                      isAdmin={isAdminSignedIn}
                      onOpenAdmin={handleOpenAdminFromMenu}
                      onSignOut={handleAccountSignOut}
                      onSwitchAccount={handleSwitchAccount}
                    />
                  </div>
                </>
              )}
            </div>

            {/* مواقعي — dropdown listing every store the client owns.
                Appears for a signed-in client even with 0 stores (empty
                state + order CTA), so the client always finds their sites. */}
            <div className="hidden md:block relative" ref={mySitesRef}>
                <button
                  onClick={() => {
                    playClick();
                    setMySitesOpen((prev) => !prev);
                  }}
                  className="relative p-2 sm:px-3 sm:py-1.5 border-2 sketch-border-2 items-center gap-1.5 text-xs font-black transition-all bg-[#D9722B] text-white border-[#D9722B] hover:bg-[#C25E1D] flex"
                  title={t('nav.004')}
                  aria-label={t('nav.005')}
                  aria-expanded={mySitesOpen}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{t('nav.005')}</span>
                  <span className="min-w-4 h-4 px-1 rounded-full bg-white text-[#D9722B] text-[10px] font-black flex items-center justify-center">
                    {myStores.length}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${mySitesOpen ? 'rotate-180' : ''}`} />
                </button>

                {mySitesOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMySitesOpen(false)} aria-hidden="true" />
                    <div
                      className={`absolute top-full mt-2 start-0 z-50 w-72 max-w-[90vw] max-h-96 overflow-y-auto rounded-xl border-2 p-2 space-y-1.5 shadow-xl ${
                        isDarkMode ? 'bg-[#18181B] border-zinc-700 text-white' : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
                      }`}
                    >
                      <p className="px-2 pt-1 pb-0.5 text-[11px] font-black opacity-60">
                        {clientProfile ? t('nav.042', { count: myStores.length }) : t('nav.005')}
                      </p>
                      {!clientProfile && (
                        <div className="px-2 py-3 text-center space-y-2">
                          <p className="text-xs font-bold opacity-70 leading-relaxed">{t('nav.029')}</p>
                          <div className="flex justify-center py-1">
                            <ClientGoogleSignIn width={240} onAuthChange={setClientProfile} />
                          </div>
                        </div>
                      )}
                      {clientProfile && myStores.length === 0 && (
                        <div className="px-2 py-3 text-center space-y-2">
                          <p className="text-xs font-bold opacity-70 leading-relaxed">{t('nav.030')}</p>
                          <button
                            onClick={() => {
                              playClick();
                              setMySitesOpen(false);
                              onOpenOrderModal();
                            }}
                            className="w-full py-2 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white text-xs font-black transition-colors"
                          >{t('nav.031')}</button>
                        </div>
                      )}
                      {myStores.map((store) => (
                        <div
                          key={store.subdomain}
                          className={`flex items-center gap-2 p-2 rounded-lg border ${
                            isDarkMode ? 'border-zinc-700 bg-zinc-900/60' : 'border-zinc-200 bg-zinc-50'
                          }`}
                        >
                          <div className="flex-1 min-w-0 text-right">
                            <p className="text-xs font-black truncate">{store.brandName}</p>
                            <p className="text-[10px] font-bold opacity-60 truncate" dir="ltr">
                              {getStoreLink(store.subdomain)}
                            </p>
                          </div>
                          <button
                            onClick={() => handleOpenStore(store.subdomain)}
                            className="p-1.5 rounded-lg border-2 border-[#D9722B] text-[#D9722B] hover:bg-[#D9722B]/10 shrink-0"
                            title={t('nav.006')}
                            aria-label={t('nav.043', { name: store.brandName })}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleCopyStoreLink(store.subdomain)}
                            className="p-1.5 rounded-lg border-2 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
                            title={t('nav.007')}
                            aria-label={t('nav.044', { name: store.brandName })}
                          >
                            {copiedSubdomain === store.subdomain ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            onClick={() => handleOpenStorePortal(store.subdomain)}
                            className="p-1.5 rounded-lg bg-[#D9722B] text-white hover:bg-[#C25E1D] shrink-0"
                            title={t('nav.008')}
                            aria-label={t('nav.045', { name: store.brandName })}
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
            </div>

            {/* Control-panel icon — appears the moment the client signs
                in with Google, next to the avatar / مواقعي. */}
            {clientProfile && (
              <button
                onClick={handleDashboardClick}
                className={`hidden md:flex p-1.5 sm:p-2 border-2 sketch-border-circle items-center justify-center transition-all ${
                  isDarkMode
                    ? 'border-zinc-700 bg-zinc-900 text-[#E88B4D] hover:bg-zinc-800'
                    : 'border-[#0F0F0F] bg-white text-[#D9722B] hover:bg-neutral-50 sketch-shadow-sm'
                }`}
                title={t('nav.009')}
                aria-label={t('nav.009')}
              >
                <LayoutDashboard className="w-4 h-4" />
              </button>
            )}

            {/* Owner Admin badge: ONLY visible when actually signed in
                as admin (gate device flag, live admin Google account,
                or live admin Supabase session — see isAdminSignedIn).
                Opens #secret-admin via onOpenOwnerAdmin (the gate
                still guards the panel itself). */}
            {isAdminSignedIn && (
              <button
                onClick={() => {
                  playClick();
                  onOpenOwnerAdmin();
                }}
                className={`relative p-1.5 sm:p-2 sm:px-3 border-2 sketch-border-circle flex items-center justify-center gap-1.5 transition-all animate-in fade-in zoom-in-90 ${
                  isDarkMode
                    ? 'border-amber-500/80 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25'
                    : 'border-amber-600 bg-amber-50 text-amber-700 hover:bg-amber-100 sketch-shadow-sm'
                }`}
                title={t('nav.010')}
                aria-label={t('nav.011')}
              >
                <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="hidden sm:inline text-[11px] font-black">Admin</span>
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-500 rounded-full border-2 border-slate-900"></span>
              </button>
            )}

            {/* Language switcher — globe + dropdown (same pattern as مواقعي) */}
            <div className="relative" ref={langMenuRef}>
              <button
                onClick={() => {
                  playClick();
                  setLangMenuOpen((prev) => !prev);
                }}
                className={`p-2 border-2 sketch-border-circle sketch-shadow-sm flex items-center justify-center gap-1 transition-all ${
                  isDarkMode
                    ? 'border-[#3A3A3A] bg-[#1C1C1C] text-amber-400'
                    : 'border-[#0F0F0F] bg-white text-[#0F0F0F]'
                }`}
                title={t('nav.049')}
                aria-label={t('nav.050')}
                aria-expanded={langMenuOpen}
              >
                <Globe className="w-4 h-4" />
                <span className="hidden sm:inline text-[11px] font-black">
                  {LANGUAGES.find((l) => l.code === lang)?.nativeName}
                </span>
                <ChevronDown className={`w-3 h-3 transition-transform ${langMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {langMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setLangMenuOpen(false)} aria-hidden="true" />
                  <div
                    className={`absolute top-full mt-2 start-0 z-50 w-48 rounded-xl border-2 p-1.5 space-y-0.5 shadow-xl ${
                      isDarkMode ? 'bg-[#18181B] border-zinc-700 text-white' : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
                    }`}
                  >
                    <p className="px-2 pt-1 pb-0.5 text-[11px] font-black opacity-60">{t('nav.049')}</p>
                    {LANGUAGES.map((l) => (
                      <button
                        key={l.code}
                        onClick={() => {
                          playClick();
                          setLang(l.code);
                          setLangMenuOpen(false);
                        }}
                        className={`w-full text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center justify-between transition-colors ${
                          l.code === lang
                            ? 'bg-[#D9722B]/15 text-[#D9722B] dark:text-[#E88B4D]'
                            : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span>{l.nativeName}</span>
                        {l.code === lang && <Check className="w-4 h-4" />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Sketch-Styled Theme Toggle Button */}
            <button
              onClick={() => {
                playClick();
                onToggleDarkMode();
              }}
              className={`p-2 border-2 sketch-border-circle sketch-shadow-sm flex items-center justify-center transition-all hover:rotate-12 ${
                isDarkMode
                  ? 'border-[#3A3A3A] bg-[#1C1C1C] text-amber-400'
                  : 'border-[#0F0F0F] bg-white text-[#0F0F0F]'
              }`}
              title={isDarkMode ? t('nav.012') : t('nav.013')}
              aria-label={t('nav.014')}
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#0F0F0F]" />}
            </button>

            {/* Main Order CTA Button */}
            <button
              onClick={() => {
                playClick();
                onOpenOrderModal();
              }}
              className="btn-sketch btn-sketch-primary text-xs sm:text-sm py-1.5 px-3 sm:px-4 whitespace-nowrap -rotate-1 active:scale-95"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{t('nav.032')}</span>
            </button>

            {/* Signed-in Google avatar (mobile top bar). Avatar alone —
                tap opens the account menu (account details + admin
                entry + switch account + sign-out). When signed out
                there is no avatar; sign-in lives in the hamburger
                menu. Avatar-only (28px) so the bar still fits at
                390px. */}
            {clientProfile && (
              <div className="md:hidden relative shrink-0" ref={mobileAccountMenuRef}>
                <ClientGoogleSignIn
                  avatarOnly
                  menuOpen={accountMenuOpen}
                  onAvatarClick={() => {
                    playClick();
                    setAccountMenuOpen((prev) => !prev);
                  }}
                  onAuthChange={setClientProfile}
                />
                {accountMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} aria-hidden="true" />
                    <div
                      className={`absolute top-full mt-2 end-0 z-50 w-72 max-w-[90vw] rounded-xl border-2 p-2 shadow-xl ${
                        isDarkMode ? 'bg-[#18181B] border-zinc-700 text-white' : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
                      }`}
                    >
                      <AccountMenuContent
                        profile={clientProfile}
                        isAdmin={isAdminSignedIn}
                        onOpenAdmin={handleOpenAdminFromMenu}
                        onSignOut={handleAccountSignOut}
                        onSwitchAccount={handleSwitchAccount}
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Mobile Menu Hamburger Button */}
            <button
              onClick={() => {
                playClick();
                setMobileMenuOpen(!mobileMenuOpen);
              }}
              className={`lg:hidden p-1.5 sm:p-2 border-2 sketch-border-1 transition-all ${
                isDarkMode ? 'border-zinc-700 bg-zinc-900 text-white' : 'border-[#0F0F0F] bg-white text-[#0F0F0F] sketch-shadow-sm'
              }`}
              aria-label={t('nav.019')}
            >
              {mobileMenuOpen ? <X className="w-4 h-4 sm:w-5 sm:h-5" /> : <Menu className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu (Clean, Warm Dark Mode, Fast Actions) */}
        {mobileMenuOpen && (
          <div
            className={`lg:hidden border-2 py-3 px-3 space-y-2 sketch-border-2 my-2 sketch-shadow transition-colors ${
              isDarkMode ? 'bg-[#18181B] border-zinc-700 text-white' : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
            }`}
          >
            <div className={`rounded-xl border p-2 ${isDarkMode ? 'bg-zinc-900/60 border-zinc-700' : 'bg-zinc-50 border-zinc-200'}`}>
              <p className="px-1 pt-0.5 text-[11px] font-black opacity-60">{t('nav.018')}</p>
              {clientProfile ? (
                <div className="py-1.5">
                  <AccountMenuContent
                    profile={clientProfile}
                    isAdmin={isAdminSignedIn}
                    onOpenAdmin={handleOpenAdminFromMenu}
                    onSignOut={handleAccountSignOut}
                    onSwitchAccount={handleSwitchAccount}
                  />
                </div>
              ) : (
                <div className="py-1.5">
                  <ClientGoogleSignIn width={260} onAuthChange={setClientProfile} />
                </div>
              )}
            </div>

            <div className={`rounded-xl border p-2 space-y-1.5 ${isDarkMode ? 'bg-zinc-900/60 border-zinc-700' : 'bg-zinc-50 border-zinc-200'}`}>
              <p className="px-1 pt-0.5 text-[11px] font-black opacity-60">{t('nav.047', { count: myStores.length })}</p>
              {!clientProfile && (
                <div className="px-1 py-2 text-center space-y-2">
                  <p className="text-[11px] font-bold opacity-70 leading-relaxed">{t('nav.029')}</p>
                  <div className="flex justify-center py-1">
                    <ClientGoogleSignIn width={240} onAuthChange={setClientProfile} />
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
                        setMobileMenuOpen(false);
                        handleOpenStore(store.subdomain);
                      }}
                      className="p-2 rounded-lg border-2 border-[#D9722B] text-[#D9722B] shrink-0"
                      title={t('nav.020')}
                      aria-label={t('nav.043', { name: store.brandName })}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleOpenStorePortal(store.subdomain)}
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
                    setMobileMenuOpen(false);
                    handleOpenStorePortal(myStores[0].subdomain);
                  } else if (myStores.length === 0) {
                    setMobileMenuOpen(false);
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

            <button
              onClick={() => {
                playClick();
                setMobileMenuOpen(false);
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
                setMobileMenuOpen(false);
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

            {isAdminSignedIn && (
              <button
                onClick={() => {
                  playClick();
                  setMobileMenuOpen(false);
                  onOpenOwnerAdmin();
                }}
                className="w-full text-right p-2.5 text-xs font-black bg-amber-500/15 text-amber-400 border border-amber-500/40 rounded-xl flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span>{t('nav.039')}</span>
                </span>
                <span className="text-[10px] bg-amber-500 text-slate-950 font-black px-2 py-0.5 rounded-full">
                  Admin
                </span>
              </button>
            )}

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
              <button
                onClick={() => handleNavClick('core-features')}
                className="w-full text-right p-2 text-xs font-bold hover:bg-neutral-500/10 rounded-lg"
              >{t('nav.040')}</button>
              <button
                onClick={() => handleNavClick('pricing-plans')}
                className="w-full text-right p-2 text-xs font-black text-[#D9722B] dark:text-[#E88B4D] hover:bg-neutral-500/10 rounded-lg"
              >{t('nav.041')}</button>
            </div>
          </div>
        )}
      </div>

      <HandDrawnDivider variant="squiggly" height={8} className="my-0" />
    </header>
  );
};
