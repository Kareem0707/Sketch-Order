import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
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
import { SketchButton } from './ui/SketchButton';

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

// Module 9 (2026-12-12): desktop header is a 3-zone grid
// (grid-cols-[1fr_auto_1fr], h-[68px]): zone 1 (inline start) =
// logo + divider + مواقعي [count] pill; zone 2 (centre) = frosted
// tray with the language pill (all 5 languages) + theme icon only
// (grid icon / stray duplicate circles deleted — none existed in
// this Navbar, verified by audit); zone 3 (inline end) = admin
// shield (gated, see below) + control-panel icon + account
// avatar/icon + امتلك متجرك ← SketchButton. Mobile (<lg) keeps the
// previous single-row layout with the same controls. Item mapping
// from the header-cleanup audit below still holds; every control
// that was in the old utility group lives in exactly one zone now:
//   مواقعي -> zone 1 | language + theme -> zone 2 tray |
//   shield + dashboard + account + CTA -> zone 3.
//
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

  // Desktop 3-zone vs mobile single-row (Module 9). Rendered
  // conditionally (not CSS-hidden twins) so each dropdown ref
  // points at the one visible copy and outside-click close works.
  const [isDesktop, setIsDesktop] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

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
  const panel = `absolute top-full mt-2 z-50 max-w-[90vw] rounded-2xl border p-2 shadow-[0_16px_40px_-12px_rgba(20,21,23,0.25)] ${
    isDarkMode
      ? 'bg-[#18181B] border-[#262626] text-white'
      : 'bg-white border-[#E6E3DC] text-[#141517]'
  }`;
  const countPill = `min-w-[20px] h-[20px] px-1 rounded-full text-[11px] font-bold tabular-nums flex items-center justify-center ${
    isDarkMode ? 'bg-[#F97316]/15 text-[#FB923C]' : 'bg-[#F97316]/12 text-[#EA580C]'
  }`;
  const langShort = lang === 'ar' ? 'ع' : lang.toUpperCase();

  // Zone-2 frosted tray controls (language pill + theme icon):
  // borderless pills inside the tray, hover wash only.
  const trayBtn = `h-9 rounded-full text-[13px] font-semibold tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] ${
    isDarkMode ? 'text-white hover:bg-white/10' : 'text-[#141517] hover:bg-[#141517]/5'
  }`;

  // ---- Header controls (Module 9 zones) ----
  // Each control is built once and placed in its zone; the mobile
  // row reuses the same elements (only one row renders per width,
  // via hidden lg:grid / lg:hidden, so dropdown refs stay unique in
  // the visible tree — both rows are in the DOM, but the hidden
  // row's panels can never open because its buttons are unreachable;
  // refs point at the last-mounted copy, which is the mobile row.
  // Outside-click close therefore checks the mobile copy's subtree:
  // a click inside the DESKTOP dropdown would read as "outside" and
  // close it before the click lands. To avoid that, the rows are
  // rendered conditionally by width instead — see isDesktop below.)

  const logoEl = (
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
        className="h-7 lg:h-9 w-auto object-contain transition-transform group-hover:scale-105"
      />
    </a>
  );

  // مواقعي — dropdown listing every store the client owns.
  // Mobile: icon + count pill. Desktop: label + count pill.
  // Count logic + dropdown content unchanged.
  const mySitesEl = (
    <div className="relative" ref={mySitesRef}>
      <button
        onClick={() => {
          playClick();
          setLangMenuOpen(false);
          setAccountMenuOpen(false);
          setMySitesOpen((prev) => !prev);
        }}
        className={`${tierA} px-2 lg:px-3.5`}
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
          <div className={`${panel} start-0 w-72 max-h-96 overflow-y-auto space-y-1.5`}>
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
  );

  // Language pill — globe + native label (desktop) / short label
  // (mobile) + chevron; dropdown keeps all 5 languages.
  const langEl = (
    <div className="relative" ref={langMenuRef}>
      <button
        onClick={() => {
          playClick();
          setMySitesOpen(false);
          setAccountMenuOpen(false);
          setLangMenuOpen((prev) => !prev);
        }}
        className={`${trayBtn} px-2 lg:px-3`}
        title={t('nav.049')}
        aria-label={t('nav.050')}
        aria-expanded={langMenuOpen}
      >
        <Globe className="hidden lg:block w-[15px] h-[15px]" strokeWidth={1.75} />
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
          <div className={`${panel} end-0 w-48 space-y-0.5`}>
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
  );

  // Theme toggle — icon only (zone-2 tray on desktop).
  const themeEl = (
    <button
      onClick={() => {
        playClick();
        onToggleDarkMode();
      }}
      className={`${trayBtn} w-8 lg:w-9 shrink-0`}
      title={isDarkMode ? t('nav.012') : t('nav.013')}
      aria-label={t('nav.014')}
    >
      {isDarkMode ? (
        <Sun className="w-[15px] h-[15px] text-amber-400" strokeWidth={1.75} />
      ) : (
        <Moon className="w-[15px] h-[15px]" strokeWidth={1.75} />
      )}
    </button>
  );

  // Control-panel icon — desktop, signed-in only. Mobile path is
  // the account-menu row (same handler).
  const dashboardEl = clientProfile ? (
    <button
      onClick={handleDashboardClick}
      className={`${tierAIcon} hidden lg:flex`}
      title={t('nav.009')}
      aria-label={t('nav.009')}
    >
      <LayoutDashboard className="w-[15px] h-[15px]" strokeWidth={1.75} />
    </button>
  ) : null;

  // Admin entry — desktop shield, Tier A, zone 3. Visible ONLY when
  // the visitor is the admin (admin Google email, or this device
  // passed the #secret-admin gate) — gating unchanged. Mobile path
  // is the account-menu admin row.
  const shieldEl = isAdminSignedIn ? (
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
  ) : null;

  // Account — signed in: avatar Tier A circle opening the account
  // menu (details + admin row when admin + control panel row on
  // mobile + switch + sign-out). Signed out: account icon opening
  // a panel with the official Google sign-in button, so sign-in is
  // never stranded. Reachable at every width.
  const accountEl = (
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
          <div className={`${panel} end-0 w-72`}>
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
  );

  // Primary CTA — امتلك متجرك ← (SketchButton primary sm).
  const ctaEl = (
    <SketchButton
      variant="primary"
      size="sm"
      onClick={() => {
        playClick();
        onOpenOrderModal();
      }}
      className="shrink-0"
      style={isDesktop ? undefined : { paddingInline: 12 }}
    >
      <span>{t('nav.032')}</span>
      <ArrowLeft className="w-[15px] h-[15px] shrink-0 rotate-180 rtl:rotate-0" strokeWidth={2} />
    </SketchButton>
  );

  return (
    <header
      className={`sticky top-0 z-40 select-none border-b backdrop-blur-xl transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#111111]/88 border-[#262626] text-white'
          : 'bg-[#FAF9F6]/88 border-[#E6E3DC] text-[#141517]'
      }`}
    >
      {isDesktop ? (
        /* Desktop 3-zone header (Module 9): brand+مواقعي | frosted
           tray (language + theme) | shield/dashboard/account/CTA. */
        <div className="max-w-7xl mx-auto h-[68px] px-6 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="justify-self-start flex items-center gap-3 min-w-0">
            {logoEl}
            <span
              aria-hidden="true"
              className={`h-5 w-px shrink-0 ${isDarkMode ? 'bg-[#262626]' : 'bg-[#E6E3DC]'}`}
            />
            {mySitesEl}
          </div>

          <div
            className={`justify-self-center flex items-center gap-1.5 rounded-full border px-2 py-1 shadow-sm backdrop-blur-md ${
              isDarkMode
                ? 'bg-[#1C1C1C]/80 border-[#262626]'
                : 'bg-white/80 border-[#E6E3DC]'
            }`}
          >
            {langEl}
            {themeEl}
          </div>

          <div className="justify-self-end flex items-center gap-2.5">
            {shieldEl}
            {dashboardEl}
            {accountEl}
            {ctaEl}
          </div>
        </div>
      ) : (
        /* Mobile (<lg): previous single-row layout, same controls. */
        <div className="max-w-7xl mx-auto px-3 h-[55px] flex items-center justify-between gap-1.5">
          {logoEl}
          <div className="flex items-center gap-1 shrink-0 min-w-0">
            {mySitesEl}
            {langEl}
            {themeEl}
            {accountEl}
            {ctaEl}
          </div>
        </div>
      )}
    </header>
  );
};
