import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Store,
  Sun,
  Moon,
  Check,
  ChevronDown,
  Globe,
  ShieldCheck,
  CircleUserRound,
  Loader2,
} from 'lucide-react';
import { playClick } from '../utils/soundEffects';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
// Phase 1.6 Navbar-lite: the shell imports NO identity code
// (useMyStores / MyStoreCard / Google sign-in / account menu all
// drag supabase-js + userSync). It paints from localStorage hints
// (stored profile below + badge-count hint) and lazy-loads
// ./NavbarIdentity — immediately after mount when signed in, at
// idle when signed out, instantly on dropdown interaction.
import {
  CLIENT_GOOGLE_CHANGE_EVENT,
  getStoredGoogleProfile,
} from '../services/googleAuthService';
import type { GoogleUserProfile } from '../types';
import type { NavbarIdentityData } from './NavbarIdentity';

type NavbarIdentityModule = typeof import('./NavbarIdentity');

/** Badge hint written by the identity chunk (see NavbarIdentity). */
const readBadgeHint = (profileEmail: string): number => {
  try {
    const raw = localStorage.getItem('sketch_my_stores_badge_hint_v1');
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { email?: unknown; count?: unknown };
    const hintEmail =
      typeof parsed.email === 'string' ? parsed.email.trim().toLowerCase() : '';
    // A hint from a different signed-in account must never paint.
    if (profileEmail && hintEmail && hintEmail !== profileEmail) return 0;
    return typeof parsed.count === 'number' && parsed.count > 0
      ? Math.floor(parsed.count)
      : 0;
  } catch {
    return 0;
  }
};
import brushLogoBlack from '../assets/sketch-brush-logo-black.png';
import brushLogoWhite from '../assets/sketch-brush-logo-white.png';
import { useLanguage, LANGUAGES } from '../i18n';
import {
  ADMIN_SESSION_CHANGE_EVENT,
  fetchAdminSession,
  getCachedAdminSession,
  type AdminSessionState,
} from '../lib/adminSession';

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

// Module 1 (2026-12-13): compact unified header. EVERY control wears
// the .sketch-nav-ctrl token (index.css: 1.75px ink border, asymmetric
// hand-drawn radius, 2px hard shadow, hover-lift / active-press; ink
// flips to warm cream in dark mode). Desktop: h-[60px] 3-zone grid
// (grid-cols-[1fr_auto_1fr]) — zone 1 (inline start) = logo h-8 +
// مواقعي pill [orange count badge]; zone 2 (centre, NO grey oval/tray)
// = language button (Globe + native name + chevron, all 5 languages)
// + theme icon, gap-2; zone 3 (inline end) = account avatar + admin
// shield (gated, see below) + compact امتلك متجرك CTA. Mobile (<lg):
// h-[54px] px-3 justify-between — logo h-7, then gap-1.5 h-[32px]
// controls: مواقعي (store icon + count), Globe icon button (the plain
// ع letter is deleted), theme, account, compact CTA. The desktop
// control-panel icon is gone (redundant): the account menu carries the
// control-panel row at every width, and مواقعي lists per-store portal
// buttons. Item mapping from the header-cleanup audit below still
// holds; every control lives in exactly one zone now:
//   مواقعي -> zone 1 | language + theme -> zone 2 |
//   account + shield + CTA -> zone 3.
//
// Header cleanup (2026-12-12): ONE calm responsive row, two balanced
// ends, zero middle clutter. Removed from the header DOM: قوالب
// المتاجر, بوابة التاجر, المميزات والضمان, الباقات والأسعار, the
// hamburger + slide-over drawer, and every thick comic border /
// offset shadow. Access mapping for everything removed/moved:
//   templates      -> floating bottom dock tab + home gallery
//   merchant portal-> dock حسابي/portal tab + مواقعي per-store portal
//                     button + account-menu control-panel row below
//   features       -> home section (scroll); pricing -> footer link
//                     #pricing-plans + home section
//   Google sign-in -> account icon button (signed out) opens a panel
//                     with the official Google button; also inside
//                     the مواقعي dropdown (unchanged)
//   account menu   -> avatar .sketch-nav-ctrl button (signed in)
//   admin          -> desktop shield (gated, unchanged) + account-menu
//                     admin row (the mobile path)
//   control panel  -> account-menu row (signed in, every width) +
//                     مواقعي per-store buttons
//   theme/language -> zone-2 buttons (desktop) / icon buttons (mobile)
// No mascot system exists in Navbar, so no mascot trigger was added.
// The shell is the h-[60px] desktop / h-[54px] mobile row plus the
// 1px hairline border-b.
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

  // Admin entry gating (Stage 1 M5/S3): NO hardcoded owner email
  // and no client email comparison. The لوحة تحكم المنصة entry is
  // ABSENT FROM THE DOM until GET /api/admin/session confirms the
  // HttpOnly admin cookie (in-memory cache in lib/adminSession,
  // 30s TTL, deduped) or the App shell reports a just-completed
  // gate login via isAdminAuthenticated. UX: a Google-signed-in
  // owner WITHOUT an admin cookie yet sees no entry — first entry
  // is via #secret-admin, whose gate login mints the cookie; from
  // then on the entry shows on every platform page. Visibility is
  // the only leak: the panel and every admin API still require
  // the cookie server-side.
  const profileEmail = clientProfile?.email?.trim().toLowerCase() ?? '';
  const [adminSession, setAdminSession] = useState<AdminSessionState | null>(
    () => getCachedAdminSession(),
  );
  useEffect(() => {
    let mounted = true;
    void fetchAdminSession()
      .then((session) => {
        if (mounted) setAdminSession(session);
      })
      .catch(() => undefined);
    const onSessionChange = (e: Event) => {
      const detail = (e as CustomEvent<AdminSessionState>).detail;
      if (detail) setAdminSession(detail);
    };
    window.addEventListener(ADMIN_SESSION_CHANGE_EVENT, onSessionChange);
    return () => {
      mounted = false;
      window.removeEventListener(ADMIN_SESSION_CHANGE_EVENT, onSessionChange);
    };
  }, []);
  // Entry keyed on the session endpoint's isAdmin flag
  // (adminSession.isOwner mirrors it), never an email compare.
  const isAdminSignedIn =
    adminSession?.isOwner === true || isAdminAuthenticated === true;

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
    window.addEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refreshClient);
    return () => {
      window.removeEventListener('storage', refreshClient);
      window.removeEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refreshClient);
    };
  }, []);

  // "مواقعي" (My Sites): every store this client owns, full M4
  // lifecycle (pending + approved + rejected; badge counts all).
  // FIX1: signed-in Google = /api/user/sync response only (no
  // localStorage merge); a local pending order missing from cloud
  // shows only as the collapsible unsynced notice below, never as a
  // card and never in the badge. Anonymous = legacy local+direct.
  const [identityMod, setIdentityMod] = useState<NavbarIdentityModule | null>(null);
  const [identityData, setIdentityData] = useState<NavbarIdentityData | null>(null);
  const identityLoadStartedRef = useRef(false);
  const loadIdentity = useCallback(() => {
    if (identityLoadStartedRef.current) return;
    identityLoadStartedRef.current = true;
    void import('./NavbarIdentity')
      .then((m) => setIdentityMod(m))
      .catch(() => {
        identityLoadStartedRef.current = false;
      });
  }, []);
  // Signed-in hint: load right after mount (chunk streams in
  // parallel with first paint; avatar/name/badge already painted
  // from hints). Signed out: idle (2s cap, same as App's identity
  // boot) so first paint never contends with supabase-js; any
  // dropdown interaction loads instantly via loadIdentity below.
  const hasProfileHint = Boolean(clientProfile?.email);
  useEffect(() => {
    if (hasProfileHint) {
      loadIdentity();
      return;
    }
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const idleId = idleWindow.requestIdleCallback(loadIdentity, { timeout: 2000 });
      return () => idleWindow.cancelIdleCallback?.(idleId);
    }
    const timeoutId = window.setTimeout(loadIdentity, 200);
    return () => window.clearTimeout(timeoutId);
  }, [hasProfileHint, loadIdentity]);
  const handleIdentityData = useCallback((data: NavbarIdentityData) => {
    setIdentityData((prev) =>
      prev &&
      prev.entries === data.entries &&
      prev.unsyncedLocalOrders === data.unsyncedLocalOrders &&
      prev.loading === data.loading &&
      prev.error === data.error
        ? prev
        : data,
    );
  }, []);
  const myStores = identityData?.entries ?? [];
  const unsyncedLocalOrders = identityData?.unsyncedLocalOrders ?? [];
  const myStoresLoading = identityData ? identityData.loading : true;
  const myStoresError = identityData?.error ?? null;
  const refreshMyStores = useCallback(async () => {
    loadIdentity();
    await identityData?.refresh().catch(() => undefined);
  }, [identityData, loadIdentity]);
  const badgeCount = identityData
    ? identityData.entries.length
    : readBadgeHint(profileEmail);
  const [mySitesOpen, setMySitesOpen] = useState(false);
  useEffect(() => {
    const open = () => { loadIdentity(); setMySitesOpen(true); void refreshMyStores(); };
    window.addEventListener('sketch_open_my_sites', open);
    return () => window.removeEventListener('sketch_open_my_sites', open);
  }, [loadIdentity, refreshMyStores]);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  // Prompt2 back: phone/browser Back closes an open header menu
  // (incl. empty «متاجري») instead of leaving the page. One entry
  // for the menu group — switching menus keeps it, Back closes all.
  useOverlayHistory(mySitesOpen || langMenuOpen || accountMenuOpen, () => {
    setMySitesOpen(false);
    setLangMenuOpen(false);
    setAccountMenuOpen(false);
  });
  // «تبديل الحساب» loading/error: the menu stays open showing
  // «جاري فتح حسابات Google...» until the chooser redirect unloads
  // the page (or the switch fails and the error shows in-menu).
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [switchAccountError, setSwitchAccountError] = useState<string | null>(null);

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

  // Small phones (<640px): popovers render through a portal to
  // document.body as a fixed sheet. Inside the header they were
  // clipped on the left even with inset-x-3 — the header's
  // backdrop-blur (and any transformed ancestor) becomes the
  // containing block for fixed descendants, so inset-x resolved
  // against the header box, not the viewport. The portal escapes
  // every ancestor containing block. >=640px keeps the anchored
  // dropdown (collision-capped widths below).
  const [isSmall, setIsSmall] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsSmall(e.matches);
    setIsSmall(mq.matches);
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
      // Portalled (<640px) panels live under document.body, outside
      // the trigger refs — a mousedown inside one is not "outside".
      if (target instanceof Element && target.closest('[data-nav-popover]')) return;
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

  const handleOpenStorePortal = (subdomain: string) => {
    playClick();
    setMySitesOpen(false);
    setAccountMenuOpen(false);
    onOpenMerchantPortal(subdomain);
  };

  // Control-panel entry (account-menu row at every width): one store
  // -> straight to its portal; several stores (or none yet) -> open
  // the مواقعي dropdown to pick a store / order one.
  const handleDashboardClick = () => {
    playClick();
    setAccountMenuOpen(false);
    if (myStores.length === 1) {
      handleOpenStorePortal(myStores[0].slug);
    } else {
      setMySitesOpen(true);
    }
  };

  // Account menu actions: sign-out goes through the shared Google
  // sign-out helper; switch («تبديل الحساب») wipes the account and
  // full-page redirects to Google's real account chooser
  // (prompt=select_account — switchGoogleAccount in lib/userSync).
  // The menu stays open with the loading label until the redirect
  // unloads the page; on failure/fallback it shows why, and the
  // signed-out menu (GIS button) is already underneath.
  const handleAccountSignOut = () => {
    playClick();
    setAccountMenuOpen(false);
    setClientProfile(null);
    void import('./NavbarIdentity')
      .then((m) => m.signOutClientGoogleAccount())
      .catch(() => undefined);
  };

  const handleSwitchAccount = () => {
    if (switchingAccount) return;
    playClick();
    setSwitchingAccount(true);
    setSwitchAccountError(null);
    void import('./NavbarIdentity')
      .then((m) => m.switchGoogleAccount())
      .then((result) => {
        if (result.ok) return; // navigating to Google's chooser
        setSwitchingAccount(false);
        setClientProfile(null);
        setSwitchAccountError(result.messageAr ?? null);
      })
      .catch(() => {
        setSwitchingAccount(false);
        setSwitchAccountError(null);
      });
  };

  // ---- Compact unified header controls (Module 1, 2026-12-13) ----
  // Every control: .sketch-nav-ctrl token (index.css) on white
  // (charcoal in dark mode), h-[38px] at every width (Module 7:
  // latest spec 38px wins over stage-1 34px desktop / 32px mobile;
  // measured at 393px: controls span 283px + logo 30px + padding
  // ~= 343px of 393px, no overflow — 38 fits cleanly on mobile),
  // icons 15px strokeWidth 1.9.
  const navCtrl = `sketch-nav-ctrl h-11 min-h-11 min-w-11 whitespace-nowrap flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
    isDarkMode
      ? 'bg-[#1C1C1C] hover:bg-[#262626] text-white'
      : 'bg-white hover:bg-[#FAF9F6] text-[#141517]'
  }`;
  const navCtrlIcon = `${navCtrl} w-11 px-0`;
  const panel = `absolute top-full mt-2 z-50 max-w-[calc(100vw-24px)] rounded-2xl border p-2 shadow-[0_16px_40px_-12px_rgba(20,21,23,0.25)] ${
    isDarkMode
      ? 'bg-[#18181B] border-[#262626] text-white'
      : 'bg-white border-[#E6E3DC] text-[#141517]'
  }`;
  // <640px portalled sheet (see isSmall above): fixed under the bar,
  // inset-x-3 with a 369px cap centred by mx-auto, own scroll.
  const sheetPanel = `fixed top-[60px] inset-x-3 z-[90] mx-auto w-auto max-w-[369px] max-h-[75dvh] overflow-y-auto overscroll-contain rounded-[20px] border p-2 shadow-[0_16px_40px_-12px_rgba(20,21,23,0.25)] ${
    isDarkMode
      ? 'bg-[#18181B] border-[#262626] text-white'
      : 'bg-white border-[#E6E3DC] text-[#141517]'
  }`;

  // One popover, two homes: <640px -> portal sheet + full-viewport
  // backdrop (z-[89], click closes); >=640px -> anchored dropdown
  // under its trigger (collision-safe via the capped widths at each
  // call site) + the header-local backdrop. Content is identical.
  const renderPopover = (
    onClose: () => void,
    anchoredClass: string,
    content: React.ReactNode,
    dataAttr: Record<string, string> = {},
  ) =>
    isSmall
      ? createPortal(
          <>
            <div
              className="fixed inset-0 z-[89]"
              onClick={onClose}
              aria-hidden="true"
            />
            <div data-nav-popover="" {...dataAttr} className={sheetPanel}>
              {content}
            </div>
          </>,
          document.body,
        )
      : (
          <>
            <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
            <div data-nav-popover="" {...dataAttr} className={`${panel} ${anchoredClass}`}>
              {content}
            </div>
          </>
        );
  const countPill = `min-w-[18px] h-[18px] px-1 rounded-full bg-[#F97316]/15 text-[11px] font-bold tabular-nums flex items-center justify-center ${
    isDarkMode ? 'text-[#FB923C]' : 'text-[#9A3412]'
  }`;

  // ---- Header controls (Module 1 zones) ----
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
      className="relative flex min-h-11 min-w-11 items-center justify-center group shrink-0 focus:outline-hidden"
      title={t('nav.001')}
    >
      <img loading="eager" decoding="async"
        src={isDarkMode ? brushLogoWhite : brushLogoBlack}
        alt="SKETCH ORDER"
        className="h-6 min-[480px]:h-7 lg:h-8 w-auto object-contain transition-transform group-hover:scale-105"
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
          loadIdentity();
          setLangMenuOpen(false);
          setAccountMenuOpen(false);
          setMySitesOpen((prev) => !prev);
        }}
        className={`${navCtrl} min-h-11 px-2 lg:px-3 text-[11.5px] lg:text-[12px] font-bold`}
        title={t('nav.004')}
        aria-label={t('nav.005')}
        aria-expanded={mySitesOpen}
      >
        <Store className="w-[15px] h-[15px] shrink-0" strokeWidth={1.9} />
        <span className="inline">{t('nav.005')}</span>
        {badgeCount > 0 && <span className={countPill}>{badgeCount}</span>}
      </button>

      {mySitesOpen &&
        renderPopover(
          () => setMySitesOpen(false),
          'start-0 w-[340px] max-h-[80vh] overflow-y-auto overscroll-contain',
          <div className="space-y-1.5">
            <p className="px-2 pt-1 pb-0.5 text-[11px] font-black opacity-60">
              {clientProfile ? t('nav.042', { count: myStores.length }) : t('nav.005')}
            </p>
            {!clientProfile && (
              <div className="px-2 py-3 text-center space-y-2">
                <p className="text-xs font-bold opacity-70 leading-relaxed">{t('nav.029')}</p>
                <div className="flex justify-center py-1">
                  {identityMod ? (
                    <identityMod.ClientGoogleSignIn width={240} onAuthChange={setClientProfile} />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-[#C2410C] dark:text-[#E88B4D]" aria-hidden="true" />
                  )}
                </div>
              </div>
            )}
            {myStoresLoading && myStores.length === 0 && (
              <p className="px-2 py-3 text-center text-xs font-bold opacity-70">{t('nav.901')}</p>
            )}
            {myStoresError && (
              <div className="px-2 py-2 text-center space-y-2">
                <p className="text-xs font-bold text-red-700 dark:text-red-400 leading-relaxed">{myStoresError}</p>
                <button
                  onClick={() => { playClick(); void refreshMyStores(); }}
                  className="inline-flex min-h-11 items-center px-3 rounded-xl border-2 border-[#C2410C] dark:border-[#E88B4D] text-[#C2410C] dark:text-[#E88B4D] text-[11px] font-black"
                >{t('nav.902')}</button>
              </div>
            )}
            {clientProfile && !myStoresLoading && myStores.length === 0 && unsyncedLocalOrders.length === 0 && (
              <div className="px-2 py-3 text-center space-y-2">
                <p className="text-xs font-bold opacity-70 leading-relaxed">{t('nav.030')}</p>
                <button
                  onClick={() => {
                    playClick();
                    setMySitesOpen(false);
                    onOpenOrderModal();
                  }}
                  className="w-full min-h-11 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-black transition-colors"
                >{t('nav.031')}</button>
              </div>
            )}
            {identityMod &&
              myStores.map((entry) => (
                <identityMod.MyStoreCard
                  key={entry.key}
                  entry={entry}
                  isDarkMode={isDarkMode}
                  onOpenPortal={(slug) => handleOpenStorePortal(slug)}
                  onChanged={() => void refreshMyStores()}
                />
              ))}
            {identityMod && (
              <identityMod.UnsyncedLocalOrderNotices
                orders={unsyncedLocalOrders}
                isDarkMode={isDarkMode}
                onChanged={() => void refreshMyStores()}
              />
            )}
            <a
              href="#/track"
              onClick={() => { playClick(); setMySitesOpen(false); }}
              className="flex min-h-11 items-center justify-center px-2 text-center text-xs font-black text-[#C2410C] dark:text-[#E88B4D] hover:underline border-t border-zinc-200 dark:border-zinc-700"
            >{t('nav.903')}</a>
          </div>,
          { 'data-my-stores-dropdown': '' },
        )}
    </div>
  );

  // Language button — Globe icon at every width (the plain ع letter is
  // deleted); desktop adds the native name + chevron. Dropdown keeps
  // Arabic + English only (L1; LANGUAGES is the source of truth).
  const langEl = (
    <div className="relative" ref={langMenuRef}>
      <button
        onClick={() => {
          playClick();
          setMySitesOpen(false);
          setAccountMenuOpen(false);
          setLangMenuOpen((prev) => !prev);
        }}
        className={`${navCtrl} w-11 px-0 lg:w-auto lg:px-3 text-[12.5px] font-bold`}
        title={t('nav.049')}
        aria-label={t('nav.050')}
        aria-expanded={langMenuOpen}
      >
        <Globe className="w-[15px] h-[15px] shrink-0" strokeWidth={1.9} />
        <span className="hidden lg:inline">
          {lang === 'en' ? 'English' : LANGUAGES.find((l) => l.code === lang)?.nativeName}
        </span>
        <ChevronDown
          className={`hidden lg:block w-3.5 h-3.5 transition-transform ${langMenuOpen ? 'rotate-180' : ''}`}
          strokeWidth={1.9}
        />
      </button>

      {langMenuOpen &&
        renderPopover(
          () => setLangMenuOpen(false),
          'end-0 w-56 max-h-[80vh] overflow-y-auto overscroll-contain',
          <div className="space-y-0.5">
            <p className="px-2 pt-1 pb-0.5 text-[11px] font-black opacity-60">{t('nav.049')}</p>
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                onClick={() => {
                  playClick();
                  setLang(l.code);
                  setLangMenuOpen(false);
                }}
                className={`w-full min-h-11 text-start px-2.5 py-2 rounded-lg text-xs font-black flex items-center justify-between transition-colors ${
                  l.code === lang
                    ? 'bg-[#D9722B]/15 text-[#9A3412] dark:text-[#E88B4D]'
                    : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>{lang === 'en' ? (l.code === 'ar' ? 'Arabic' : 'English') : l.nativeName}</span>
                  <span className="rounded-full border border-current px-1.5 py-px text-[11px] font-black uppercase opacity-60" dir="ltr">{l.code}</span>
                </span>
                {l.code === lang && <Check className="w-4 h-4" />}
              </button>
            ))}
          </div>,
          { 'data-lang-dropdown': '' },
        )}
    </div>
  );

  // Theme toggle — icon only (zone 2 on desktop, no tray/oval).
  const themeEl = (
    <button
      onClick={() => {
        playClick();
        onToggleDarkMode();
      }}
      className={navCtrlIcon}
      title={isDarkMode ? t('nav.012') : t('nav.013')}
      aria-label={t('nav.014')}
    >
      {isDarkMode ? (
        <Sun className="w-[15px] h-[15px] text-[#E88B4D]" strokeWidth={1.9} />
      ) : (
        <Moon className="w-[15px] h-[15px]" strokeWidth={1.9} />
      )}
    </button>
  );

  // Admin entry — desktop shield, .sketch-nav-ctrl, zone 3. Rendered
  // ONLY for the platform admin (M3 lock above); otherwise null —
  // absent from the DOM, not CSS-hidden. Mobile path is the
  // account-menu admin row (same isAdminSignedIn gate).
  const shieldEl = isAdminSignedIn ? (
    <button
      onClick={() => {
        playClick();
        onOpenOwnerAdmin();
      }}
      className={`${navCtrlIcon} hidden lg:flex ${
        isDarkMode ? 'text-[#E88B4D]' : 'text-[#C2410C]'
      }`}
      title={t('nav.010')}
      aria-label={t('nav.010')}
    >
      <ShieldCheck className="w-[15px] h-[15px]" strokeWidth={1.9} />
    </button>
  ) : null;

  // Account — signed in: avatar in the .sketch-nav-ctrl ring (1.75px
  // ink border + 2px micro-shadow) opening the account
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
          loadIdentity();
          setMySitesOpen(false);
          setLangMenuOpen(false);
          setAccountMenuOpen((prev) => !prev);
        }}
        className={`${navCtrlIcon} p-0`}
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
              className="w-full h-full object-cover [border-radius:inherit]"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="w-full h-full bg-[#C2410C] text-white text-xs font-black flex items-center justify-center [border-radius:inherit]">
              {clientProfile.name.charAt(0)}
            </span>
          )
        ) : (
          <CircleUserRound className="w-[15px] h-[15px]" strokeWidth={1.9} />
        )}
      </button>

      {accountMenuOpen &&
        renderPopover(
          () => setAccountMenuOpen(false),
          'end-0 w-72 max-h-[80vh] overflow-y-auto overscroll-contain',
          <>
            {switchingAccount ? (
              // The wipe already cleared the profile, so the loading
              // state owns the panel until Google's chooser loads.
              <div className="px-2 py-4 text-center space-y-2" aria-busy="true">
                <Loader2 className="w-5 h-5 mx-auto animate-spin text-[#C2410C] dark:text-[#E88B4D]" />
                <p className="text-xs font-black">{t('auth.005')}</p>
              </div>
            ) : clientProfile && identityMod ? (
              <identityMod.AccountMenuContent
                profile={clientProfile}
                isAdmin={isAdminSignedIn}
                onOpenAdmin={handleOpenAdminFromMenu}
                onOpenDashboard={handleDashboardClick}
                onSignOut={handleAccountSignOut}
                onSwitchAccount={handleSwitchAccount}
                switchingAccount={switchingAccount}
                switchAccountError={switchAccountError}
              />
            ) : clientProfile ? (
              <div className="px-2 py-4 text-center" aria-busy="true">
                <Loader2 className="w-5 h-5 mx-auto animate-spin text-[#C2410C] dark:text-[#E88B4D]" />
              </div>
            ) : (
              <div className="px-2 py-2 text-center space-y-2">
                <p className="text-[11px] font-black opacity-60">{t('nav.018')}</p>
                {switchAccountError && (
                  <p className="text-[11px] font-bold text-red-700 dark:text-red-400 leading-relaxed">{switchAccountError}</p>
                )}
                <div className="flex justify-center py-1">
                  {identityMod ? (
                    <identityMod.ClientGoogleSignIn width={260} onAuthChange={setClientProfile} />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-[#C2410C] dark:text-[#E88B4D]" aria-hidden="true" />
                  )}
                </div>
              </div>
            )}
          </>,
        )}
    </div>
  );

  // Primary CTA — امتلك متجرك, compact .sketch-nav-ctrl button:
  // h-[38px] both widths, desktop px-3.5 text-[12.5px], mobile px-3
  // text-[11.5px]; ink fill + white text in both modes (the token's
  // border/shadow ink flips to cream in dark mode).
  const ctaEl = (
    <button
      type="button"
      onClick={() => {
        playClick();
        onOpenOrderModal();
      }}
      className="sketch-nav-ctrl h-11 min-h-11 min-w-11 max-[479px]:basis-full max-[479px]:order-last px-2 text-[11px] min-[480px]:px-2.5 min-[480px]:text-[11.5px] lg:px-3.5 lg:text-[12.5px] font-bold bg-[#141517] hover:bg-[#26282B] text-white whitespace-nowrap flex items-center justify-center shrink cursor-pointer"
    >
      <span className="truncate">{t('nav.032')}</span>
    </button>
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
        /* Desktop 3-zone header (Module 1): logo+مواقعي | language +
           theme (no grey oval) | avatar + shield + compact CTA. */
        <div className="max-w-7xl mx-auto h-[60px] px-6 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="justify-self-start flex items-center gap-3 min-w-0">
            {logoEl}
            {mySitesEl}
          </div>

          <div className="justify-self-center flex items-center gap-2">
            {langEl}
            {themeEl}
          </div>

          <div className="justify-self-end flex items-center gap-2">
            {accountEl}
            {shieldEl}
            {ctaEl}
          </div>
        </div>
      ) : (
        /* Mobile (<lg): logo + h-[38px] controls, gap-1.5. */
        <div data-nav-mobile-row className="max-w-7xl mx-auto px-2 min-[480px]:px-3 h-auto min-[480px]:h-[56px] py-1.5 min-[480px]:py-0 flex flex-nowrap items-center justify-between gap-1 min-[480px]:gap-1.5 overflow-hidden">
          {logoEl}
          <div className="flex flex-1 flex-wrap min-[480px]:flex-nowrap items-center justify-end gap-1 min-[480px]:gap-1.5 min-w-0">
            {mySitesEl}
            {langEl}
            {themeEl}
            {accountEl}
            {ctaEl}
          </div>
        </div>
      )}
      {identityMod ? (
        <identityMod.MyStoresBridge onData={handleIdentityData} />
      ) : null}
    </header>
  );
};
