import React, { useState, useEffect, useRef } from 'react';
import {
  ShoppingBag,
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
  CircleUserRound,
} from 'lucide-react';
import { AccountMenuContent } from './MobileMenuDrawer';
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
  // Kept in the interface (App passes it) even though the cleaned-up
  // header no longer renders a templates link — templates live in the
  // floating bottom dock + the home gallery. No App.tsx edit needed.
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

// Header cleanup (2026-12-12): ONE calm responsive row, two balanced
// ends, zero middle clutter. Removed from the header DOM: قوالب
// المتاجر, بوابة التاجر, المميزات والضمان, الباقات والأسعار, the
// hamburger + slide-over drawer, and every thick comic border /
// offset shadow. Access mapping for everything removed/moved:
//   templates      -> floating bottom dock tab + home gallery
//   merchant portal-> dock حسابي/portal tab + مواقعي per-store portal
//                     button + control-panel icon/row below
//   features       -> home section (scroll); pricing -> footer link
//                     #pricing-plans + home section
//   Google sign-in -> account icon button (signed out) opens a panel
//                     with the official Google button; also inside
//                     the مواقعي dropdown (unchanged)
//   account menu   -> avatar Tier A circle (signed in)
//   admin          -> desktop shield (gated, unchanged) + account-menu
//                     admin row (the mobile path)
//   control panel  -> desktop icon (signed in) + account-menu row on
//                     mobile + مواقعي per-store buttons
//   theme/language -> icon/pill in the utility group at every width
// No mascot system exists in Navbar, so no mascot trigger was added.
// The squiggly HandDrawnDivider was dropped from the header: the
// shell is exactly 64px desktop / 56px mobile including the 1px
// hairline border-b (row 63px/55px + border).
export const Navbar: React.FC<NavbarProps> = ({
  onOpenOrderModal,
  onOpenStudio: _onOpenStudio,
  onOpenTemplates: _onOpenTemplates,
  onOpenOwnerAdmin,
  onOpenMerchantPortal,
  isDarkMode,
  onToggleDarkMode,
  isAdminAuthenticated = false,
}) => {
  const { t, lang, setLang } = useLanguage();

  // Signed-in client (Google, any account — no email restriction).
  const [clientProfile, setClientProfile] = useState<GoogleUserProfile | null>(() => getStoredGoogleProfile());

  // Admin entry gating — the entry (desktop shield, account-menu row)
  // shows ONLY when the visitor is the admin, via either signal:
  // (a) the live signed-in Google account is an admin email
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

  const mySitesRef = useRef<HTMLDivElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  // Close the dropdowns on outside click or Escape.
  // (A dropdown's fixed backdrop alone does not cover the page: the
  // header's backdrop-blur makes fixed descendants relative to the header.)
  useEffect(() => {
    if (!mySitesOpen && !langMenuOpen && !accountMenuOpen) return;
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
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMySitesOpen(false);
        setLangMenuOpen(false);
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mySitesOpen, langMenuOpen, accountMenuOpen]);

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
    setAccountMenuOpen(false);
    onOpenMerchantPortal(subdomain);
  };

  // Control-panel entry (shows the moment the client signs in with
  // Google): one store -> straight to its portal; several stores (or
  // none yet) -> open the مواقعي dropdown to pick a store / order one.
  // Desktop: Tier A icon in the utility group. Mobile: account-menu
  // row (same handler) — the 390px bar has no room for a second icon.
  const handleDashboardClick = () => {
    playClick();
    setAccountMenuOpen(false);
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
  // navbar then shows the account icon again.
  const handleAccountSignOut = () => {
    playClick();
    setAccountMenuOpen(false);
    signOutClientGoogleAccount();
    setClientProfile(null);
  };

  const handleSwitchAccount = () => {
    playClick();
    const email = clientProfile?.email;
    setAccountMenuOpen(false);
    switchClientGoogleAccount(email);
    setClientProfile(null);
  };

  // ---- Unified header control system (2026-12-12) ----
  // Every control: h-[34px] mobile / h-[38px] desktop, rounded-full,
  // text-[13px] font-semibold, icons 15px stroke 1.75, hairline
  // borders only — zero comic 2px borders / offset shadows.
  const tierA = `h-[34px] lg:h-[38px] rounded-full text-[13px] font-semibold tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] border ${
    isDarkMode
      ? 'bg-[#1C1C1C]/90 hover:bg-[#262626] text-white border-[#262626] hover:border-[#3A3A3A]'
      : 'bg-white/90 hover:bg-white text-[#141517] border-[#E6E3DC] hover:border-[#CBC7BE] shadow-[0_1px_2px_rgba(20,21,23,0.04)]'
  }`;
  const tierAIcon = `${tierA} w-[34px] lg:w-[38px] shrink-0`;
  const tierB = `h-[34px] lg:h-[38px] px-3.5 lg:px-4 rounded-full text-[12px] lg:text-[13px] font-bold tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] ${
    isDarkMode
      ? 'bg-[#FAF9F6] hover:bg-white text-[#141517] shadow-[0_6px_16px_-6px_rgba(0,0,0,0.5)]'
      : 'bg-[#141517] hover:bg-[#26282E] text-white shadow-[0_6px_16px_-6px_rgba(20,21,23,0.35)]'
  }`;
  const panel = `absolute top-full mt-2 end-0 z-50 max-w-[90vw] rounded-2xl border p-2 shadow-[0_16px_40px_-12px_rgba(20,21,23,0.25)] ${
    isDarkMode
      ? 'bg-[#18181B] border-[#262626] text-white'
      : 'bg-white border-[#E6E3DC] text-[#141517]'
  }`;
  const countPill = `min-w-[20px] h-[20px] px-1 rounded-full text-[11px] font-bold tabular-nums flex items-center justify-center ${
    isDarkMode ? 'bg-[#F97316]/15 text-[#FB923C]' : 'bg-[#F97316]/12 text-[#EA580C]'
  }`;
  const langShort = lang === 'ar' ? 'ع' : lang.toUpperCase();

  return (
    <header
      className={`sticky top-0 z-40 select-none border-b backdrop-blur-xl transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#111111]/85 border-[#262626] text-white'
          : 'bg-[#FAF9F6]/85 border-[#E6E3DC] text-[#141517]'
      }`}
    >
      {/* Row 55px/63px + 1px border-b = 56px mobile / 64px desktop. */}
      <div className="max-w-7xl mx-auto px-3.5 md:px-6 h-[55px] lg:h-[63px] flex items-center justify-between gap-4">
        {/* Start: brush logo -> home */}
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
            className="h-7 lg:h-8 w-auto object-contain transition-transform group-hover:scale-105"
          />
        </a>

        {/* End: one calm utility group + one charcoal CTA */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0 min-w-0">
          {/* مواقعي — dropdown listing every store the client owns.
              Mobile: icon + count pill. Desktop: label + count pill.
              Count logic + dropdown content unchanged. */}
          <div className="relative" ref={mySitesRef}>
            <button
              onClick={() => {
                playClick();
                setLangMenuOpen(false);
                setAccountMenuOpen(false);
                setMySitesOpen((prev) => !prev);
              }}
              className={`${tierA} px-2.5 lg:px-3.5`}
              title={t('nav.004')}
              aria-label={t('nav.005')}
              aria-expanded={mySitesOpen}
            >
              <Store className="w-[15px] h-[15px]" strokeWidth={1.75} />
              <span className="hidden lg:inline">{t('nav.005')}</span>
              <span className={countPill}>{myStores.length}</span>
              <ChevronDown
                className={`hidden lg:block w-3.5 h-3.5 transition-transform ${mySitesOpen ? 'rotate-180' : ''}`}
                strokeWidth={1.75}
              />
            </button>

            {mySitesOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMySitesOpen(false)} aria-hidden="true" />
                <div className={`${panel} w-72 max-h-96 overflow-y-auto space-y-1.5`}>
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

          {/* Control-panel icon — desktop, signed-in only. Mobile path
              is the account-menu row (same handler). */}
          {clientProfile && (
            <button
              onClick={handleDashboardClick}
              className={`${tierAIcon} hidden lg:flex`}
              title={t('nav.009')}
              aria-label={t('nav.009')}
            >
              <LayoutDashboard className="w-[15px] h-[15px]" strokeWidth={1.75} />
            </button>
          )}

          {/* Admin entry — desktop shield, Tier A. Visible ONLY when
              the visitor is the admin (admin Google email, or this
              device passed the #secret-admin gate) — gating unchanged.
              Mobile path is the account-menu admin row. */}
          {isAdminSignedIn && (
            <button
              onClick={() => {
                playClick();
                onOpenOwnerAdmin();
              }}
              className={`${tierAIcon} hidden lg:flex ${
                isDarkMode ? 'text-amber-400' : 'text-[#D9722B]'
              }`}
              title={t('nav.010')}
              aria-label={t('nav.010')}
            >
              <ShieldCheck className="w-[15px] h-[15px]" strokeWidth={1.75} />
            </button>
          )}

          {/* Language pill — globe + native label (desktop) / short
              label (mobile) + chevron; dropdown keeps all 5 languages. */}
          <div className="relative" ref={langMenuRef}>
            <button
              onClick={() => {
                playClick();
                setMySitesOpen(false);
                setAccountMenuOpen(false);
                setLangMenuOpen((prev) => !prev);
              }}
              className={`${tierA} px-2.5 lg:px-3.5`}
              title={t('nav.049')}
              aria-label={t('nav.050')}
              aria-expanded={langMenuOpen}
            >
              <Globe className="w-[15px] h-[15px]" strokeWidth={1.75} />
              <span className="lg:hidden">{langShort}</span>
              <span className="hidden lg:inline">
                {LANGUAGES.find((l) => l.code === lang)?.nativeName}
              </span>
              <ChevronDown
                className={`hidden lg:block w-3.5 h-3.5 transition-transform ${langMenuOpen ? 'rotate-180' : ''}`}
                strokeWidth={1.75}
              />
            </button>

            {langMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setLangMenuOpen(false)} aria-hidden="true" />
                <div className={`${panel} w-48 space-y-0.5`}>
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

          {/* Theme toggle — Tier A circle at every width. */}
          <button
            onClick={() => {
              playClick();
              onToggleDarkMode();
            }}
            className={tierAIcon}
            title={isDarkMode ? t('nav.012') : t('nav.013')}
            aria-label={t('nav.014')}
          >
            {isDarkMode ? (
              <Sun className="w-[15px] h-[15px] text-amber-400" strokeWidth={1.75} />
            ) : (
              <Moon className="w-[15px] h-[15px]" strokeWidth={1.75} />
            )}
          </button>

          {/* Account — signed in: avatar Tier A circle opening the
              account menu (details + admin row when admin + control
              panel row on mobile + switch + sign-out). Signed out:
              account icon opening a panel with the official Google
              sign-in button. Reachable at every width. */}
          <div className="relative" ref={accountMenuRef}>
            <button
              type="button"
              onClick={() => {
                playClick();
                setMySitesOpen(false);
                setLangMenuOpen(false);
                setAccountMenuOpen((prev) => !prev);
              }}
              className={`${tierAIcon} overflow-hidden`}
              title={clientProfile ? t('nav.046', { name: clientProfile.name }) : t('nav.018')}
              aria-label={t('nav.018')}
              aria-expanded={accountMenuOpen}
              aria-haspopup="menu"
            >
              {clientProfile ? (
                clientProfile.picture ? (
                  <img
                    src={clientProfile.picture}
                    alt={clientProfile.name}
                    className="w-full h-full rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="w-full h-full rounded-full bg-[#D9722B] text-white text-xs font-black flex items-center justify-center">
                    {clientProfile.name.charAt(0)}
                  </span>
                )
              ) : (
                <CircleUserRound className="w-[15px] h-[15px]" strokeWidth={1.75} />
              )}
            </button>

            {accountMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} aria-hidden="true" />
                <div className={`${panel} w-72`}>
                  {clientProfile ? (
                    <AccountMenuContent
                      profile={clientProfile}
                      isAdmin={isAdminSignedIn}
                      onOpenAdmin={handleOpenAdminFromMenu}
                      onOpenDashboard={handleDashboardClick}
                      onSignOut={handleAccountSignOut}
                      onSwitchAccount={handleSwitchAccount}
                    />
                  ) : (
                    <div className="px-2 py-2 text-center space-y-2">
                      <p className="text-[11px] font-black opacity-60">{t('nav.018')}</p>
                      <div className="flex justify-center py-1">
                        <ClientGoogleSignIn width={260} onAuthChange={setClientProfile} />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <span
            aria-hidden="true"
            className={`hidden lg:block h-5 w-px ${isDarkMode ? 'bg-[#262626]' : 'bg-[#E6E3DC]'}`}
          />

          {/* Primary CTA — solid charcoal pill (light pill in dark). */}
          <button
            onClick={() => {
              playClick();
              onOpenOrderModal();
            }}
            className={tierB}
          >
            <ShoppingBag className="hidden lg:block w-[15px] h-[15px]" strokeWidth={1.75} />
            <span>{t('nav.032')}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
