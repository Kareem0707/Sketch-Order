import React, { useState, useEffect, useRef } from 'react';
import {
  ShoppingBag,
  Menu,
  Grid,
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
  ShieldCheck,
} from 'lucide-react';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { AccountMenuContent, MobileMenuDrawer } from './MobileMenuDrawer';
import { playClick } from '../utils/soundEffects';
import { loadTenantStoresByOwnerEmail } from '../lib/storePersistence';
import {
  ClientGoogleSignIn,
  CLIENT_GOOGLE_CHANGE_EVENT,
  signOutClientGoogleAccount,
  switchClientGoogleAccount,
} from './ClientGoogleSignIn';
import { getStoredGoogleProfile } from '../services/googleAuthService';
import type { GoogleUserProfile } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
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

export const Navbar: React.FC<NavbarProps> = ({
  onOpenOrderModal,
  onOpenStudio: _onOpenStudio,
  onOpenTemplates,
  onOpenOwnerAdmin,
  onOpenMerchantPortal,
  isDarkMode,
  onToggleDarkMode,
  isAdminAuthenticated = false,
}) => {
  const { t, lang, setLang } = useLanguage();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Signed-in client (Google, any account — no email restriction).
  const [clientProfile, setClientProfile] = useState<GoogleUserProfile | null>(() => getStoredGoogleProfile());

  // Admin entry gating — the entry (top-bar shield, account-menu row,
  // hamburger row) shows ONLY when the visitor is the admin, via either
  // signal: (a) the live signed-in Google account is an admin email
  // (kelshafie8743 / karimo07zsc — the moment Kareem signs in with his
  // admin Google account the entry appears), or (b) this device already
  // passed the #secret-admin gate (remembered session, via the
  // isAdminAuthenticated prop from App). Signed-out visitors and
  // non-admin signed-in users get neither signal and never see it.
  // No auto-navigation: the entry appearing is the requirement; opening
  // the panel stays a tap on the entry.
  const ADMIN_EMAILS = ['karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'];
  const isAdminEmail = (email?: string | null) =>
    !!email && ADMIN_EMAILS.includes(email.trim().toLowerCase());
  const isAdminSignedIn = isAdminEmail(clientProfile?.email) || isAdminAuthenticated === true;

  // Admin entry tap from a menu: close the menus, then open the panel
  // through the existing gate flow (App opens the panel directly when
  // the device flag is set, otherwise the secret gate modal).
  const handleOpenAdminFromMenu = () => {
    playClick();
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    onOpenOwnerAdmin();
  };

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
      if (accountMenuOpen && !accountMenuRef.current?.contains(target)) {
        setAccountMenuOpen(false);
      }
      // The mobile drawer lives OUTSIDE the header (sibling): clicks
      // inside its panel must not close it — only the backdrop, the
      // drawer's own close button, Escape, or the trigger toggle do.
      if (
        mobileMenuOpen &&
        headerRef.current &&
        !headerRef.current.contains(target) &&
        !(target as HTMLElement).closest?.('[data-mobile-menu-drawer]')
      ) {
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

  const handleNavClick = (id: string) => {
    playClick();
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Module 6 — the drawer lives outside <header> (fragment sibling):
  // the header's backdrop-blur would break the drawer's fixed
  // positioning if it were a descendant.
  return (
    <>
    <header
      ref={headerRef}
      className={`sticky top-0 z-40 select-none border-b transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#111111]/92 lg:bg-[#111111]/95 border-[#262626] text-white shadow-md'
          : 'bg-[#FAF9F6]/92 lg:bg-[#FAF8F5]/95 border-[#E6E3DC] lg:border-[#0F0F0F]/15 text-[#0F0F0F] shadow-xs'
      } backdrop-blur-md`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        {/* Desktop row — lg+ ONLY, byte-identical to the old single row
            at lg (h-15, gap-2, same children). Below lg the mobile
            58px row below renders instead. */}
        <div className="hidden lg:flex items-center justify-between h-15 gap-2">
          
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
          <div className="flex items-center gap-1 sm:gap-2 shrink-0 min-w-0">
            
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
                details + admin row when the account is an admin +
                switch account + sign-out). */}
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

            {/* Admin entry — amber shield. Visible ONLY when the visitor
                is the admin: the signed-in Google account is an admin
                email (kelshafie8743 / karimo07zsc), or this device
                passed the #secret-admin gate. (Module 6) Desktop bar
                only — on mobile it lives in the slide-over drawer, so
                the 58px header keeps just CTA + menu trigger. Opens
                the panel via the existing gate flow; never auto-opens
                on sign-in. */}
            {isAdminSignedIn && (
              <button
                onClick={() => {
                  playClick();
                  onOpenOwnerAdmin();
                }}
                className={`flex p-1.5 sm:p-2 border-2 sketch-border-circle items-center justify-center transition-all ${
                  isDarkMode
                    ? 'border-amber-400/60 bg-amber-400/10 text-amber-400 hover:bg-amber-400/20'
                    : 'border-[#D9722B] bg-amber-50 text-[#D9722B] hover:bg-amber-100 sketch-shadow-sm'
                }`}
                title={t('nav.010')}
                aria-label={t('nav.010')}
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
            )}

            {/* Language switcher — globe + dropdown (same pattern as مواقعي).
                Top bar from md up; below md it lives in the hamburger menu. */}
            <div className="relative hidden md:block" ref={langMenuRef}>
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

            {/* Sketch-Styled Theme Toggle Button — top bar from md up;
                below md it lives in the hamburger menu (same toggle). */}
            <button
              onClick={() => {
                playClick();
                onToggleDarkMode();
              }}
              className={`p-2 border-2 sketch-border-circle sketch-shadow-sm hidden md:flex items-center justify-center transition-all hover:rotate-12 ${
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
              className="btn-sketch btn-sketch-primary text-xs sm:text-sm py-1.5 px-3 sm:px-4 max-sm:px-2.5! whitespace-nowrap -rotate-1 active:scale-95"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{t('nav.032')}</span>
            </button>

            {/* (Module 6) The signed-in avatar and the hamburger used to
                live here in the mobile bar — both moved out: the
                avatar/sign-in now lives in the slide-over drawer, and
                the mobile row below has its own 36×36 menu trigger.
                The desktop row keeps only lg-visible controls. */}
          </div>
        </div>

        {/* (Module 6) The old inline dropdown lived here; its content
            moved verbatim into <MobileMenuDrawer /> (sibling below). */}
      </div>

      {/* Module 6 — mobile 58px header (<lg only). Symmetrical two-sided
          bar: right = brush wordmark (h-7), left = ONLY the compact CTA
          pill + the 36x36 menu trigger. Everything else (language,
          portal, account, admin, links) lives in the drawer.
          Row is h-[57px] because the header's 1px border-b sits on top
          of it — measured bar height is exactly 58px. */}
      <div className="flex lg:hidden items-center justify-between h-[57px] px-4 gap-3">
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            playClick();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center group shrink-0 focus:outline-hidden"
          title={t('nav.001')}
        >
          <img
            src={isDarkMode ? brushLogoWhite : brushLogoBlack}
            alt="SKETCH ORDER"
            className="h-7 w-auto object-contain transition-transform group-hover:scale-105"
          />
        </a>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => {
              playClick();
              onOpenOrderModal();
            }}
            className={`h-9 px-3.5 rounded-full text-[12px] font-black whitespace-nowrap flex items-center justify-center active:scale-95 transition-transform ${
              isDarkMode ? 'bg-[#FAF9F6] text-[#141517]' : 'bg-[#141517] text-white'
            }`}
          >
            {t('nav.032')}
          </button>
          <button
            onClick={() => {
              playClick();
              setMobileMenuOpen((prev) => !prev);
            }}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 active:scale-95 transition-all ${
              isDarkMode
                ? 'border-[#262626] bg-[#1C1C1C] text-white'
                : 'border-[#E6E3DC] bg-white text-[#141517]'
            }`}
            aria-label={t('nav.019')}
            aria-expanded={mobileMenuOpen}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Squiggly divider — desktop only now. It used to sit inside the
          sticky header on mobile too, adding ~41px to the 93px bar. */}
      <div className="hidden lg:block">
        <HandDrawnDivider variant="squiggly" height={8} className="my-0" />
      </div>
    </header>

    <MobileMenuDrawer
      open={mobileMenuOpen}
      onClose={() => setMobileMenuOpen(false)}
      isDarkMode={isDarkMode}
      onToggleDarkMode={onToggleDarkMode}
      clientProfile={clientProfile}
      isAdminSignedIn={isAdminSignedIn}
      myStores={myStores}
      getStoreLink={getStoreLink}
      onOpenAdmin={handleOpenAdminFromMenu}
      onSignOut={handleAccountSignOut}
      onSwitchAccount={handleSwitchAccount}
      onAuthChange={setClientProfile}
      onOpenTemplates={onOpenTemplates}
      onOpenMerchantPortal={() => onOpenMerchantPortal()}
      onOpenOrderModal={onOpenOrderModal}
      onNavClick={handleNavClick}
      onOpenStore={handleOpenStore}
      onOpenStorePortal={handleOpenStorePortal}
    />
    </>
  );
};
