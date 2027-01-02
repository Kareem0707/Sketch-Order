import React, { useState, useEffect, useRef, Suspense } from 'react';
import type { BottomNavTabId } from './components/FloatingBottomNav';
// Pass B bundle: platform chrome (dock + custom scrollbar) is lazy —
// a store visitor never downloads it; platform routes stream it in
// right after first paint.
const FloatingBottomNav = React.lazy(() =>
  import('./components/FloatingBottomNav').then((m) => ({
    default: m.FloatingBottomNav,
  })),
);
const PageScrollBar = React.lazy(() =>
  import('./components/ScrollBar').then((m) => ({ default: m.PageScrollBar })),
);
import { safeJsonParse } from './lib/safe';
import { parseRoute } from './lib/routing';
import { isPreviewChromeEnabled } from './lib/previewChrome';
import { STUDIO_DRAFT_KEY } from './components/studioDataLite';
import type { GalleryCardData } from './components/galleryLite';
import {
  isDeviceAdminAuthenticated,
  setDeviceAdminAuthenticated,
} from './lib/adminSessionLite';
// FIX3: admin API (session probe / logout) dynamic-imports on the
// admin route/open/logout only — never in the entry/store chain.
const loadAdminSessionApi = () => import('./lib/adminSession');
import type { CustomStoreConfig, TemplateId } from './types';
import { playClick, playPaperFlip } from './utils/soundEffects';
import { useDockOverlaySignal } from './lib/dockOverlay';
import { wasOverlayPop } from './hooks/useOverlayHistory';
import { useLanguage } from './i18n';
import { usePlatformTheme } from './lib/platformTheme';
import {
  SITE_URL,
  adminGatePath,
  extractStoreSlug,
  getStoreUrl,
  legacyHashToCleanUrl,
  normalizeCleanPath,
  portalPath,
  storePath,
  studioPath,
  templatesPath,
} from './config/siteUrl';

// ---------------------------------------------------------------------------
// Task A code splitting (2026-12-16): App is a light routing shell.
// Every route is a lazy chunk — Landing / Templates / Studio / Portal /
// TenantLiveStore / Admin (+ Demo / Privacy / Track) — and heavy modals
// (OrderModal, admin gate, support chat) load on first open. A store
// visitor therefore never downloads the landing, studio, portal or
// admin code. The template catalog (studioData) is its own shared chunk
// pulled only by routes that need it (templates/studio/store/demo/
// order); see vite.config.ts manualChunks.
// ---------------------------------------------------------------------------
const LandingPage = React.lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const TemplatesShowcasePage = React.lazy(() =>
  import('./components/TemplatesShowcasePage').then((m) => ({ default: m.TemplatesShowcasePage })),
);
const FullPageStoreStudio = React.lazy(() =>
  import('./components/FullPageStoreStudio').then((m) => ({ default: m.FullPageStoreStudio })),
);
const ClientMerchantPortal = React.lazy(() =>
  import('./components/ClientMerchantPortal').then((m) => ({ default: m.ClientMerchantPortal })),
);
const loadTenantLiveStore = () =>
  import('./components/TenantLiveStore').then((m) => ({ default: m.TenantLiveStore }));
const TenantLiveStore = React.lazy(loadTenantLiveStore);
// Admin OS: shell + modules + admin-schema SQL text only load when
// Kareem opens #secret-admin, never for public visitors.
const OwnerAdminPage = React.lazy(() =>
  import('./components/OwnerAdminPage').then((m) => ({ default: m.OwnerAdminPage })),
);
const DemoStorefront = React.lazy(() =>
  import('./components/DemoStorefront').then((m) => ({ default: m.DemoStorefront })),
);
const PrivacyPolicyPage = React.lazy(() =>
  import('./components/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })),
);
const TermsPage = React.lazy(() =>
  import('./components/TermsPage').then((m) => ({ default: m.TermsPage })),
);
const PolicyPage = React.lazy(() =>
  import('./pages/PolicyPage').then((m) => ({ default: m.PolicyPage })),
);
const PartnerDashboardPage = React.lazy(() =>
  import('./pages/PartnerDashboardPage').then((m) => ({ default: m.PartnerDashboardPage })),
);
const OrderTrackingPage = React.lazy(() =>
  import('./components/OrderTrackingPage').then((m) => ({ default: m.OrderTrackingPage })),
);
const OrderModal = React.lazy(() =>
  import('./components/OrderModal').then((m) => ({ default: m.OrderModal })),
);
const SecretAdminGateModal = React.lazy(() =>
  import('./components/SecretAdminGateModal').then((m) => ({ default: m.SecretAdminGateModal })),
);
// Phase 1.6: light launcher shell streams in after first paint;
// the full widget chunk loads on launcher click (auto-open).
const SupportLauncher = React.lazy(() =>
  import('./components/support/SupportLauncher').then((m) => ({ default: m.SupportLauncher })),
);

/** Route loading shell: platform theme colours, no layout jump. */
/**
 * UX24 instant modal shell: paints in the same frame as the tap
 * (entry chunk, no lazy wait) while the modal chunk streams in —
 * skeleton sheet + backdrop instead of a dead tap / blank gap.
 */
const ModalShell: React.FC<{ label: string }> = ({ label }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-label={label}
    aria-busy="true"
    data-modal-shell
    className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center sm:p-4"
  >
    <div className="w-full max-w-lg space-y-3 rounded-3xl border-2 border-[#141517] bg-[#FAF9F6] p-5 shadow-2xl dark:border-[#333333] dark:bg-[#1C1C1C]">
      <div className="h-5 w-2/5 animate-pulse rounded-full bg-black/15 dark:bg-white/15" />
      <div className="h-11 animate-pulse rounded-2xl bg-black/10 dark:bg-white/10" />
      <div className="h-11 animate-pulse rounded-2xl bg-black/10 dark:bg-white/10" />
      <div className="h-12 animate-pulse rounded-2xl bg-[#C2410C]/70" />
      <span className="sr-only">{label}</span>
    </div>
  </div>
);

/**
 * STEP 2 BuyStoreModal shell (veto): entry-chunk skeleton that
 * paints in the SAME render as the buy tap (<250ms by
 * construction — no lazy chunk, no effect round-trip; the open
 * handlers stamp performance.now() and this shell records the
 * paint delta on data-buy-shell-ms). Shape mirrors the real
 * OrderModal first fold: header, template-picker grid, plan row,
 * and the STICKY footer (plan/total/CTA) pinned from frame one
 * so the lazy body swaps in with zero layout jump. The body
 * itself stays lazy; its picker renders the first 12 covers
 * only (TemplatePicker visibleCount) and pages the rest.
 */
const BuyModalShell: React.FC<{ label: string; pressedAt: number | null }> = ({
  label,
  pressedAt,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    // Measure tap -> shell paint for the <250ms budget evidence.
    const raf = requestAnimationFrame(() => {
      const el = rootRef.current;
      if (el && pressedAt != null) {
        el.dataset.buyShellMs = String(
          Math.max(0, Math.round(performance.now() - pressedAt)),
        );
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [pressedAt]);
  const b = 'animate-pulse rounded-2xl bg-black/10 dark:bg-white/10';
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-busy="true"
      data-modal-shell
      data-buy-modal-shell
      data-sketch-overlay="checkout"
      data-pressed="true"
      className="fixed inset-0 z-50 flex items-end justify-center overflow-hidden bg-black/60 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-[#141517] bg-[#FAF9F6] shadow-2xl dark:border-[#333333] dark:bg-[#1C1C1C]">
        <div className="space-y-3 overflow-hidden p-5 pb-3">
          <div className="mx-auto h-6 w-2/5 animate-pulse rounded-full bg-black/15 dark:bg-white/15" />
          <div className="mx-auto h-4 w-3/5 animate-pulse rounded-full bg-black/10 dark:bg-white/10" />
          <div className="h-11 animate-pulse rounded-2xl bg-black/10 dark:bg-white/10" />
          {/* Template-picker first page skeleton (body renders 12) */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className={`aspect-[4/3] ${b}`} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className={`h-16 ${b}`} />
            ))}
          </div>
        </div>
        {/* Sticky footer skeleton: same geometry as the real
            data-order-sticky-footer, pressed CTA state included. */}
        <div
          data-buy-shell-footer
          className="sticky bottom-0 z-20 mt-auto flex items-center gap-2 border-t-2 border-[#141517] bg-[#FAF9F6]/95 px-3 py-2.5 backdrop-blur dark:border-[#333333] dark:bg-[#1C1C1C]/95"
        >
          <div className="min-w-0 flex-1 space-y-1.5" aria-hidden="true">
            <div className="h-3 w-16 animate-pulse rounded-full bg-black/15 dark:bg-white/15" />
            <div className="h-5 w-24 animate-pulse rounded-full bg-[#C2410C]/50" />
          </div>
          <div
            aria-hidden="true"
            className="h-11 w-28 shrink-0 scale-95 animate-pulse rounded-2xl bg-[#C2410C]/80 shadow-inner"
          />
        </div>
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
};

const RouteShell: React.FC<{ label?: string }> = ({ label }) => (
  <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] dark:bg-[#0D0F12] text-[#141517] dark:text-white font-sans">
    <div className="text-center space-y-3">
      <div className="w-8 h-8 border-4 border-[#D9722B] border-t-transparent rounded-full animate-spin mx-auto" />
      {label ? <p className="font-bold text-sm">{label}</p> : null}
    </div>
  </div>
);

/**
 * BLOCK1 skeleton continuity: the store route shows ONE skeleton
 * geometry from first paint to content — inline index.html skeleton
 * -> this App shell (slug checking / Tenant chunk Suspense) ->
 * TenantLiveStore's own skeleton -> store. The old centered-spinner
 * checking state swapped the whole viewport twice (flash + CLS).
 * Geometry mirrors TenantLiveStore's skeleton exactly.
 */
const StoreRouteSkeleton: React.FC = () => {
  const b = 'animate-pulse bg-white/10';
  return (
    <div role="status" aria-busy="true" data-store-skeleton className="min-h-[100dvh] w-full bg-[#0D0F12] px-4 py-6 text-white [overflow-anchor:none]">
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <div className="flex h-16 items-center justify-between"><div className={`h-8 w-32 rounded-full ${b}`} /><div className={`h-11 w-11 rounded-full ${b}`} /></div>
        <div className={`min-h-[320px] rounded-3xl sm:min-h-[420px] ${b}`} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="space-y-2"><div className={`aspect-[4/5] rounded-2xl ${b}`} /><div className={`h-4 w-4/5 rounded-full ${b}`} /><div className={`h-4 w-2/5 rounded-full ${b}`} /></div>)}</div>
        <p className="pt-2 text-center text-sm font-black opacity-70">جاري تحميل المتجر المستقل...</p>
      </div>
    </div>
  );
};

// Unified store link format (Stage 3 M3): <SITE_URL>/store/<slug>
// — clean path on the configured origin (src/config/siteUrl.ts).
// Legacy hash links (#/store/<slug>) still work: the boot
// canonicalizer below rewrites them to the clean twin.
export const getStoreLink = (subdomain: string) =>
  getStoreUrl(extractStoreSlug(subdomain) || subdomain);

/**
 * Stage 3 M3 URL canonicalizer: legacy hash routes and legacy
 * query-param routes (?store= ?portal= ?view= ?admin=secret) become
 * clean paths via replaceState (no history entry, no loop — the
 * clean URL has no hash route left to rewrite), preserving search +
 * in-hash query params (preview/lang/tab/order/…). Clean paths are
 * case/trailing-slash normalized the same way. Auth hashes and
 * in-page anchors are left untouched.
 */
function canonicalizeUrl(): void {
  try {
    const { hash, pathname } = window.location;
    let { search } = window.location;
    // Expired OAuth callbacks land as ?error=...&error_code=... on
    // clean routes (e.g. /secret-admin). Strip only those params so
    // the admin gate renders cleanly; other params are preserved.
    const oauthParams = new URLSearchParams(search);
    if (oauthParams.has('error') || oauthParams.has('error_code') || oauthParams.has('error_description')) {
      oauthParams.delete('error');
      oauthParams.delete('error_code');
      oauthParams.delete('error_description');
      const rest = oauthParams.toString();
      search = rest ? `?${rest}` : '';
      window.history.replaceState(window.history.state, '', pathname + search + hash);
    }
    const fromHash = legacyHashToCleanUrl(hash, search, pathname);
    if (fromHash) {
      if (fromHash !== pathname + search) {
        window.history.replaceState(window.history.state, '', fromHash);
      }
      return;
    }
    if (hash) return; // anchor / auth / unknown hash: parser decides
    // STEP1 deep link: /studio?template=<id> folds into the
    // canonical /studio/<id> path (other params preserved).
    if (pathname.replace(/\/+$/, '').toLowerCase() === '/studio') {
      const params = new URLSearchParams(search);
      const templateId = params.get('template');
      if (templateId) {
        params.delete('template');
        const rest = params.toString();
        window.history.replaceState(
          window.history.state,
          '',
          studioPath(templateId) + (rest ? `?${rest}` : ''),
        );
        return;
      }
    }
    const normalized = normalizeCleanPath(pathname);
    if (normalized) {
      window.history.replaceState(window.history.state, '', normalized + search);
      return;
    }
    if (pathname !== '/') return;
    const params = new URLSearchParams(search);
    const take = (key: string): string | null => {
      const value = params.get(key);
      if (value !== null) params.delete(key);
      return value;
    };
    let clean: string | null = null;
    const storeParam = params.get('store')?.trim();
    if (storeParam) {
      take('store');
      clean = storePath(storeParam);
    } else if (params.has('portal')) {
      clean = portalPath(take('portal') ?? '');
    } else if (params.get('admin') === 'secret' || params.has('admin_key')) {
      take('admin');
      clean = adminGatePath();
    } else {
      const view = params.get('view');
      const viewPaths: Record<string, string> = {
        templates: '/templates',
        studio: studioPath(params.get('template') ?? undefined),
        track: '/track',
      partner: '/partner',
        privacy: '/privacy',
        terms: '/terms',
        shipping: '/shipping',
        returns: '/returns',
      };
      if (view && viewPaths[view]) {
        take('view');
        if (view === 'studio') take('template');
        clean = viewPaths[view];
      }
    }
    if (clean) {
      const rest = params.toString();
      window.history.replaceState(window.history.state, '', clean + (rest ? `?${rest}` : ''));
    }
  } catch {
    // Canonicalization is cosmetic; routing below still runs.
  }
}

/** In-app navigation on clean paths (search params ride along). */
function pushCleanPath(path: string): void {
  try {
    let search = window.location.search;
    if (path === '/studio' || path.startsWith('/studio/')) {
      const params = new URLSearchParams(search);
      if (params.has('template')) {
        params.delete('template');
        const rest = params.toString();
        search = rest ? `?${rest}` : '';
      }
    }
    const target = path + search;
    if (window.location.pathname + window.location.search !== target) {
      window.history.pushState(null, '', target);
    }
  } catch {
    window.location.hash = `#${path}`;
  }
}

type ViewMode =
  | 'home'
  | 'templates'
  | 'studio'
  | 'privacy'
  | 'terms'
  | 'shipping'
  | 'returns'
  | 'track'
  | 'partner'
  | 'owner_admin'
  | 'merchant_portal'
  | 'tenant_live_store'
  | 'demo_store'
  | 'not_found';

/** FIX3: resolve the landing route synchronously for the first
 *  render. The old 'home' default mounted LandingPage (and with it
 *  motion + platform chrome) for one frame on every /store/:slug
 *  landing before the routing effect ran — those chunks were
 *  transferred even though the store replaced them immediately.
 *  The routing effect below still canonicalizes + handles later
 *  hash/popstate navigation exactly as before. */
function initialRouteState(): {
  viewMode: ViewMode;
  storeSlug: string;
  demoSlug: string;
  favoritesOnly: boolean;
  studioTemplateId: string;
} {
  const fallback = {
    viewMode: 'home' as ViewMode,
    storeSlug: 'kaira',
    demoSlug: '',
    favoritesOnly: false,
    studioTemplateId: '',
  };
  try {
    const route = parseRoute(
      window.location.hash || '',
      window.location.search || '',
      window.location.pathname || '/',
    );
    switch (route.kind) {
      case 'store':
        return { ...fallback, viewMode: 'tenant_live_store', storeSlug: route.slug };
      case 'demo':
        return { ...fallback, viewMode: 'demo_store', demoSlug: route.slug };
      case 'portal':
        return { ...fallback, viewMode: 'merchant_portal', storeSlug: route.slug || 'kaira' };
      case 'templates':
        return { ...fallback, viewMode: 'templates', favoritesOnly: route.favoritesOnly };
      case 'studio':
        return {
          ...fallback,
          viewMode: 'studio',
          studioTemplateId: route.templateId,
        };
      case 'track':
        return { ...fallback, viewMode: 'track' };
      case 'partner':
        return { ...fallback, viewMode: 'partner' };
      case 'privacy':
        return { ...fallback, viewMode: 'privacy' };
      case 'terms':
        return { ...fallback, viewMode: 'terms' };
      case 'shipping':
        return { ...fallback, viewMode: 'shipping' };
      case 'returns':
        return { ...fallback, viewMode: 'returns' };
      case 'not_found':
        return { ...fallback, viewMode: 'not_found' };
      default:
        // home / anchor / admin (gate probe in effect) / recovery
        return fallback;
    }
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  const { t, lang } = useLanguage();

  // Global View Routing (FIX3: synchronous landing route, above)
  const [initialRoute] = useState(initialRouteState);
  const [viewMode, setViewMode] = useState<ViewMode>(initialRoute.viewMode);
  const [orderModalOpen, setOrderModalOpen] = useState<boolean>(false);
  // STEP 2 pressed state: stamped synchronously in every buy-open
  // handler so the shell can prove tap->paint <250ms.
  const [buyPressedAt, setBuyPressedAt] = useState<number | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<'standard' | 'pro' | 'custom'>('pro');
  const [preselectedFeatures, setPreselectedFeatures] = useState<string[]>([]);
  const [activeCustomStore, setActiveCustomStore] = useState<CustomStoreConfig | null>(null);
  const [activeTenantSubdomain, setActiveTenantSubdomain] = useState<string>(initialRoute.storeSlug);
  // Module 5B demo route (#/demo/:templateSlug): the raw slug from the
  // URL + the template it resolves to (null = unknown slug -> not-found).
  const [activeDemoSlug, setActiveDemoSlug] = useState<string>(initialRoute.demoSlug);
  const [activeDemoTemplate, setActiveDemoTemplate] = useState<GalleryCardData | null>(null);
  // Task A: slug -> template resolution is async (catalog chunk), so
  // the demo branch shows the route shell, never a not-found flash.
  const [demoResolving, setDemoResolving] = useState<boolean>(initialRoute.viewMode === 'demo_store');
  // Module 5B #/store smart fallback: DB first, then the template
  // catalog, then not-found. Resolved by the effect below whenever the
  // tenant_live_store view (re)opens for a subdomain.
  const [storeRouteStatus, setStoreRouteStatus] = useState<'checking' | 'live' | 'demo' | 'not-found' | 'error'>('checking');
  const [storeRouteRetry, setStoreRouteRetry] = useState(0);
  const [storeRouteTemplate, setStoreRouteTemplate] = useState<GalleryCardData | null>(null);
  // Item 8 + 10 — favorites filter on the templates page, driven by the
  // '#/templates/favorites' hash so the bottom nav's احببته tab, the
  // templates page chip and a reloaded URL all agree.
  const [templatesFavoritesOnly, setTemplatesFavoritesOnly] = useState<boolean>(initialRoute.favoritesOnly);
  // M1: preview chrome (plan switcher / upsell / demo toolbar) is
  // hidden on public store + demo URLs; only an explicit ?preview=1
  // (search or hash query) turns it on. Recomputed on every route
  // check below so hash navigation flips it without a reload. The
  // Studio has its own live-preview shell and is unaffected.
  const [previewChrome, setPreviewChrome] = useState<boolean>(() =>
    isPreviewChromeEnabled(),
  );
  // The Studio autosaves its draft (template + config) to localStorage;
  // restore the saved template choice on reload so a returning user lands
  // on the template they were editing, not the default. An old draft may
  // reference a removed template id — fall back to Kaira.
  const [activeStudioTemplateId, setActiveStudioTemplateId] = useState<TemplateId>(() => {
    // STEP1 deep link (/studio/<templateId>) wins over the saved
    // draft's template; Studio still falls back for unknown ids and
    // only restores the draft when it matches the requested template.
    if (initialRoute.studioTemplateId) {
      return initialRoute.studioTemplateId as TemplateId;
    }
    try {
      const raw = localStorage.getItem(STUDIO_DRAFT_KEY);
      if (raw) {
        const parsed = safeJsonParse<{ templateId?: unknown } | null>(raw, null, (v): v is { templateId?: unknown } => Boolean(v) && typeof v === 'object' && !Array.isArray(v));
        // Task A: no catalog import in the shell just to validate the
        // id — FullPageStoreStudio already falls back for unknown ids
        // (isValidTemplate) and buildInitialStoreConfig defaults too.
        if (parsed && typeof parsed.templateId === 'string' && parsed.templateId) return parsed.templateId as TemplateId;
      }
    } catch {}
    return 'kaira-fashion';
  });

  // Secret Admin Vault & Authentication
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => isDeviceAdminAuthenticated());
  const [isSecretGateOpen, setIsSecretGateOpen] = useState<boolean>(false);
  // Task A: heavy modals mount on FIRST open only (chunk on demand),
  // then stay mounted so close animations/state behave as before.
  const [orderModalMounted, setOrderModalMounted] = useState<boolean>(false);
  const [secretGateMounted, setSecretGateMounted] = useState<boolean>(false);
  useEffect(() => { if (orderModalOpen) setOrderModalMounted(true); }, [orderModalOpen]);
  useEffect(() => { if (isSecretGateOpen) setSecretGateMounted(true); }, [isSecretGateOpen]);

  // Supabase password recovery: the reset email link lands here as
  // #access_token=...&type=recovery (Site URL must be the live site,
  // not localhost, or the link breaks on the user's phone).
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryDone, setRecoveryDone] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  // Split dock (Worker F, 2026-12-10): while a fullscreen modal is open
  // the dock retracts so it never collides with checkout CTAs. The dock
  // counts open/close signals, so both modals can overlap safely.
  // useDockOverlaySignal (Worker 3, 2026-12-11) signals exactly once per
  // transition and balances the count if the page unmounts or navigates
  // away while a modal is open, so the dock never stays retracted — the
  // old inline effect fired the close signal twice per close.
  useDockOverlaySignal(orderModalOpen);
  useDockOverlaySignal(isSecretGateOpen);

  // M4: hydrate مواقعي/favorites/studio/dashboard from cloud when a
  // Google profile / Supabase session exists or signs in.
  // Bundle step 1 (2026-12-16): platform identity boot (userSync +
  // supabase-js auth, ~63KB gz) is gated by route. A customer store
  // landing (#/store/<slug>, ?store=, /store/<slug>) never downloads
  // it — TenantLiveStore checkout/support import what they need
  // themselves (REST storefrontData, Turnstile loader; no supabase-js
  // / userSync) and no user-scoped data is shown there. Navigating
  // from a store to any platform surface boots it then; once booted
  // it stays booted (listeners are never torn down), so cross-tab
  // sign-out wipe etc. behave exactly as before. Platform landings
  // defer to idle (2s cap) so identity work never contends with
  // first paint; surfaces that need identity sooner (Navbar My
  // Stores, portal, order modal) statically import userSync and call
  // hydrateUserState themselves, so signed-in state is not delayed
  // where it is actually displayed. Two landings boot immediately,
  // as before: password recovery (type=recovery) and the account-
  // switch OAuth callback (post_auth_return_hash pending, or an
  // access_token/error hash), whose return-hash restore and session
  // mirroring live in initUserSync.
  const identityBootStartedRef = useRef(false);
  const onStoreRoute = viewMode === 'tenant_live_store';
  useEffect(() => {
    if (identityBootStartedRef.current) return;
    // Parse the URL directly: on first mount viewMode is still the
    // 'home' default even for a store landing (routing effect below
    // has not run yet), so viewMode alone would mis-gate the boot.
    const route = parseRoute(window.location.hash || '', window.location.search || '', window.location.pathname || '/');
    if (route.kind === 'store') return;
    const startIdentityBoot = () => {
      if (identityBootStartedRef.current) return;
      identityBootStartedRef.current = true;
      void import('./lib/userSync')
        .then((m) => m.initUserSync())
        .catch(() => undefined);
      // Backup: catch the Supabase PASSWORD_RECOVERY event if the
      // token arrives without the routing hash check catching it.
      void import('./lib/supabase')
        .then(({ supabase }) => {
          supabase?.auth.onAuthStateChange((event) => {
            if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
          });
        })
        .catch(() => undefined);
    };
    const hash = window.location.hash || '';
    let authCallbackPending =
      hash.includes('access_token') ||
      hash.includes('error=') ||
      hash.includes('error_description');
    if (!authCallbackPending) {
      try {
        authCallbackPending = Boolean(sessionStorage.getItem('post_auth_return_hash'));
      } catch {
        authCallbackPending = false;
      }
    }
    if (route.kind === 'recovery' || authCallbackPending) {
      startIdentityBoot();
      return;
    }
    // Platform route: idle-defer (cancelled if the user navigates
    // into a store before idle fires; rescheduled on the way back).
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const idleId = idleWindow.requestIdleCallback(startIdentityBoot, { timeout: 2000 });
      return () => idleWindow.cancelIdleCallback?.(idleId);
    }
    const timeoutId = window.setTimeout(startIdentityBoot, 200);
    return () => window.clearTimeout(timeoutId);
    // onStoreRoute flip is the navigation signal; the URL parse
    // inside decides. Platform-to-platform navigation does not
    // reschedule (and cannot starve) a pending idle boot.
  }, [onStoreRoute]);

  // Comprehensive URL Routing (Hash & Query Params) for 100% Working Live Links
  useEffect(() => {
    const handleUrlRouteCheck = () => {
      // Stage 3 M3: legacy hash/query URLs canonicalize to clean
      // paths first (replaceState, params preserved), then the
      // single parser routes the clean URL. Unknown paths 404.
      canonicalizeUrl();
      const route = parseRoute(window.location.hash || '', window.location.search || '', window.location.pathname || '/');
      setPreviewChrome(isPreviewChromeEnabled());
      switch (route.kind) {
        case 'recovery': {
          void import('./lib/supabase')
            .then(({ supabase }) => {
              if (supabase) {
                return supabase.auth.getSession().then(() => {
                  try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch {}
                  setIsPasswordRecovery(true);
                });
              }
              setIsPasswordRecovery(true);
              return undefined;
            })
            .catch(() => setIsPasswordRecovery(true));
          return;
        }
        case 'store':
          setActiveTenantSubdomain(route.slug);
          setViewMode('tenant_live_store');
          return;
        case 'demo':
          setActiveDemoSlug(route.slug);
          setActiveDemoTemplate(null);
          setDemoResolving(true);
          setViewMode('demo_store');
          return;
        case 'portal':
          setActiveTenantSubdomain(route.slug);
          setViewMode('merchant_portal');
          return;
        case 'templates':
          setTemplatesFavoritesOnly(route.favoritesOnly);
          setViewMode('templates');
          return;
        case 'studio':
          if (route.templateId) {
            setActiveStudioTemplateId(route.templateId as TemplateId);
          }
          setViewMode('studio');
          return;
        case 'track':
          setViewMode('track');
          return;
        case 'partner':
          setViewMode('partner');
          return;
        case 'privacy':
          setViewMode('privacy');
          return;
        case 'terms':
          setViewMode('terms');
          return;
        case 'shipping':
          setViewMode('shipping');
          return;
        case 'returns':
          setViewMode('returns');
          return;
        case 'admin':
          if (isDeviceAdminAuthenticated()) {
            setIsAdminAuthenticated(true);
            setViewMode('owner_admin');
          } else {
            // Instant entry: a live HttpOnly cookie (gate login or
            // Google SSO bridge) enters directly — probe the
            // session endpoint before showing the gate. 401 (no /
            // expired / revoked cookie) falls to the gate modal,
            // whose Turnstile + rate-limit + generic-error flow is
            // untouched. Guarded so a fast navigation away from
            // /secret-admin is never hijacked by the late answer.
            void loadAdminSessionApi().then((m) => m.fetchAdminSession(true))
              .then((session) => {
                if (window.location.pathname !== adminGatePath()) return;
                if (session.authenticated) {
                  setIsAdminAuthenticated(true);
                  setViewMode('owner_admin');
                } else {
                  setIsSecretGateOpen(true);
                }
              })
              .catch(() => {
                if (window.location.pathname === adminGatePath()) {
                  setIsSecretGateOpen(true);
                }
              });
          }
          return;
        case 'anchor':
          setViewMode((current) => (current === 'home' ? current : 'home'));
          return;
        case 'not_found':
          setViewMode('not_found');
          return;
        case 'home':
          setViewMode((current) => (current === 'home' ? current : 'home'));
          return;
      }
    };

    try {
      const promoParam = new URLSearchParams(window.location.search).get('promo');
      if (promoParam && ['/', '/templates'].includes(window.location.pathname)) {
        window.sessionStorage.setItem('sketch_promo_code', promoParam.trim().toUpperCase());
      }
    } catch { /* sessionStorage unavailable */ }
    handleUrlRouteCheck();
    // UX24: a Back press that closed an overlay (same URL) must not
    // re-route the page beneath it.
    const onPopState = () => {
      if (wasOverlayPop()) return;
      handleUrlRouteCheck();
    };
    window.addEventListener('hashchange', handleUrlRouteCheck);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('hashchange', handleUrlRouteCheck);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  // Module 5B — #/store/:slug smart fallback (DB FIRST, then the template
  // catalog, then not-found). TenantLiveStore is NOT edited: App resolves
  // the slug before mounting anything, and only mounts the live store
  // when the DB actually holds an activated store for it — so a template
  // id like 'sketch-order' renders the interactive demo instead of
  // 'المتجر غير موجود'. Real activated stores are untouched: a DB hit
  // always wins over a same-named template. (Cost: one extra
  // loadTenantStore round-trip before TenantLiveStore does its own load;
  // both show the same spinner copy while resolving.)
  useEffect(() => {
    if (viewMode !== 'tenant_live_store') return;
    const sub = activeTenantSubdomain;
    let cancelled = false;
    setStoreRouteStatus('checking');
    setStoreRouteTemplate(null);
    // Pass B: lite store loader (REST + hashed sanitize index, no
    // supabase-js/catalog) resolves the slug; FIX3: templateLookup
    // is catalog-free (slug index + per-template galleryLite) and
    // loads only on a DB miss for the demo fallback.
    const resolveFallback = () => {
      void import('./lib/templateLookup')
        .then(({ loadTemplateBySlug }) => loadTemplateBySlug(sub))
        .then((tmpl) => {
          if (cancelled) return;
          if (tmpl) {
            setStoreRouteTemplate(tmpl);
            setStoreRouteStatus('demo');
          } else {
            setStoreRouteStatus('not-found');
          }
        })
        .catch(() => {
          if (!cancelled) setStoreRouteStatus('not-found');
        });
    };
    void import('./lib/storefrontData')
      .then(({ loadTenantStoreLite }) => loadTenantStoreLite(sub))
      .then((found) => {
        if (cancelled) return;
        if (found) setStoreRouteStatus('live');
        else resolveFallback();
      })
      .catch(() => {
        // RPC/REST failure (500/network): NEVER mask a real store
        // as a template demo or not-found. Honest error + retry.
        if (cancelled) return;
        setStoreRouteStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [viewMode, activeTenantSubdomain, storeRouteRetry]);

  // FIX3: #/demo/:slug resolution (slug index + one galleryLite
  // module on demand — never the catalog).
  useEffect(() => {
    if (viewMode !== 'demo_store') return;
    let cancelled = false;
    void import('./lib/templateLookup')
      .then(({ loadTemplateBySlug }) => loadTemplateBySlug(activeDemoSlug))
      .then((tmpl) => {
        if (cancelled) return;
        setActiveDemoTemplate(tmpl);
        setDemoResolving(false);
      })
      .catch(() => {
        if (cancelled) return;
        setActiveDemoTemplate(null);
        setDemoResolving(false);
      });
    return () => {
      cancelled = true;
    };
  }, [viewMode, activeDemoSlug]);

  // BUN-03/Pass B: NO English-dictionary prewarm. The old effect
  // downloaded en (+43KB gz) on every store/demo/studio/templates
  // visit, including Arabic stores that never use it. An English
  // storefront's forced LanguageProvider (storeLanguage.tsx) loads
  // en on mount; its few t() strings fall back to Arabic for the
  // brief chunk fetch, while st() strings are already English.

  // A routed view change (e.g. the footer privacy link #/privacy) must
  // land at the top of the page — previously the scroll position stayed
  // where it was (usually the bottom), so the privacy page looked
  // broken. In-page anchors (#pricing-plans …) don't change viewMode,
  // so they keep working.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [viewMode]);

  // SEO-1/2: canonical + og:url follow the REAL path for this view
  // (hash twins canonicalize to it); private/unknown views are
  // noindex instead of soft-404/home duplicates.
  useEffect(() => {
    const pathByView: Record<string, string> = {
      home: '/',
      templates: templatesPath(templatesFavoritesOnly),
      studio: studioPath(activeStudioTemplateId),
      privacy: '/privacy',
      terms: '/terms',
      shipping: '/shipping',
      returns: '/returns',
      track: '/track',
      owner_admin: adminGatePath(),
      merchant_portal: portalPath(activeTenantSubdomain),
      tenant_live_store: storePath(activeTenantSubdomain),
      demo_store: `/demo/${activeDemoSlug.toLowerCase()}`,
      not_found: window.location.pathname || '/',
    };
    // Unauthenticated admin gate: viewMode stays 'home' behind the
    // modal, but the URL is /secret-admin — canonical/noindex must
    // follow the URL, not the background view.
    const onAdminGate =
      window.location.pathname === adminGatePath() || isSecretGateOpen;
    const canonical = `${SITE_URL}${
      onAdminGate && viewMode === 'home'
        ? adminGatePath()
        : pathByView[viewMode] ?? '/'
    }`;
    document
      .querySelector('link[rel="canonical"]')
      ?.setAttribute('href', canonical);
    document
      .querySelector('meta[property="og:url"]')
      ?.setAttribute('content', canonical);
    const noindex =
      onAdminGate ||
      ['not_found', 'owner_admin', 'merchant_portal', 'track', 'partner'].includes(viewMode);
    document
      .querySelector('meta[name="robots"]')
      ?.setAttribute(
        'content',
        noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large',
      );
  }, [viewMode, activeTenantSubdomain, activeDemoSlug, templatesFavoritesOnly, isSecretGateOpen, activeStudioTemplateId]);

  // (The backup PASSWORD_RECOVERY auth listener is registered by
  // the route-gated identity boot above — immediately on recovery /
  // auth-callback landings, at idle on platform routes, and never
  // on a customer store landing, where no recovery flow exists.)

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError('');
    const { supabase } = await import('./lib/supabase').catch(() => ({ supabase: null }));
    if (!supabase) {
      setRecoveryError(t('app.001'));
      return;
    }
    if (recoveryPassword.trim().length < 6) {
      setRecoveryError(t('app.002'));
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setRecoveryError(t('app.003'));
      return;
    }
    setRecoveryBusy(true);
    const { error } = await supabase.auth.updateUser({ password: recoveryPassword });
    setRecoveryBusy(false);
    if (error) {
      const msg = (error.message || '').toLowerCase();
      if (msg.includes('expired') || msg.includes('invalid') || msg.includes('session')) {
        setRecoveryError(t('app.004'));
      } else {
        setRecoveryError(t('app.031', { error: error.message }));
      }
      return;
    }
    setRecoveryPassword('');
    setRecoveryConfirm('');
    setRecoveryDone(true);
  };

  const handleRecoveryGoToAdmin = () => {
    setIsPasswordRecovery(false);
    pushCleanPath(adminGatePath());
  };

  // Single global platform theme (main-header toggle only).
  const { isDarkMode, toggleTheme: toggleDarkMode } = usePlatformTheme();

  const handleOpenOrderWithPlan = (plan: 'standard' | 'pro' | 'custom') => {
    setSelectedPlan(plan);
    setBuyPressedAt(performance.now()); setOrderModalOpen(true);
  };

  const handleBuyCustomStore = (config: CustomStoreConfig) => {
    setActiveCustomStore(config);
    setSelectedPlan('pro');
    setPreselectedFeatures(['f-core-store', 'f-core-domain', 'f-core-cart', 'f-ord-whatsapp']);
    setBuyPressedAt(performance.now()); setOrderModalOpen(true);
  };

  // Task A: buildInitialStoreConfig lives in the catalog chunk; load
  // it on the click, then open the order modal exactly as before.
  const handleBuyTemplateById = (tId: TemplateId) => {
    void import('./components/studioData')
      .then(({ buildInitialStoreConfig }) => handleBuyCustomStore(buildInitialStoreConfig(tId)))
      .catch(() => undefined);
  };

  const handleOpenOrderReset = () => {
    setActiveCustomStore(null);
    setPreselectedFeatures([]);
    setSelectedPlan('pro');
    setBuyPressedAt(performance.now()); setOrderModalOpen(true);
  };

  const openFullStudio = () => {
    playClick();
    pushCleanPath(studioPath(activeStudioTemplateId));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('studio');
  };

  // Homepage template card click: open the Studio WITH that template loaded.
  const openStudioWithTemplate = (tId: TemplateId) => {
    playPaperFlip();
    setActiveStudioTemplateId(tId);
    setActiveCustomStore(null);
    pushCleanPath(studioPath(tId));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('studio');
  };

  const openTemplatesShowcase = () => {
    playClick();
    setTemplatesFavoritesOnly(false);
    pushCleanPath(templatesPath());
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('templates');
  };

  // Item 10 — bottom nav احببته tab: templates page with the favorites
  // filter on (hash carries it, so a reload re-opens the same view).
  const openTemplatesFavorites = () => {
    playClick();
    setTemplatesFavoritesOnly(true);
    pushCleanPath(templatesPath(true));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('templates');
  };

  const handleSelectBottomTab = (tab: BottomNavTabId) => {
    switch (tab) {
      case 'home':
        handleBackToHome();
        break;
      case 'templates':
        openTemplatesShowcase();
        break;
      case 'favorites':
        openTemplatesFavorites();
        break;
      case 'studio':
        openFullStudio();
        break;
      case 'portal':
        openMerchantPortal();
        break;
    }
  };

  const openOwnerAdmin = () => {
    playClick();
    pushCleanPath(adminGatePath());
    if (isDeviceAdminAuthenticated()) {
      setIsAdminAuthenticated(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setViewMode('owner_admin');
    } else {
      // Same instant-entry probe as the /secret-admin route: a
      // live cookie (incl. SSO-bridge minted) skips the gate.
      void loadAdminSessionApi().then((m) => m.fetchAdminSession(true))
        .then((session) => {
          if (window.location.pathname !== adminGatePath()) return;
          if (session.authenticated) {
            setIsAdminAuthenticated(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            setViewMode('owner_admin');
          } else {
            setIsSecretGateOpen(true);
          }
        })
        .catch(() => {
          if (window.location.pathname === adminGatePath()) {
            setIsSecretGateOpen(true);
          }
        });
    }
  };

  const handleLogoutAdmin = () => {
    playClick();
    // SEC-7/29: server-side revocation (session_version bump),
    // local keys cleared by the helper either way.
    void loadAdminSessionApi().then((m) => m.adminLogoutViaApi()).catch(() => undefined);
    setDeviceAdminAuthenticated(false);
    setIsAdminAuthenticated(false);
    pushCleanPath('/');
    setViewMode('home');
  };

  const openMerchantPortal = (subdomain?: string) => {
    playClick();
    const targetSub = subdomain || activeTenantSubdomain || '';
    setActiveTenantSubdomain(targetSub);
    pushCleanPath(portalPath(targetSub));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('merchant_portal');
  };

  const openTenantLiveStore = (subdomain?: string) => {
    playClick();
    const targetSub = subdomain || activeTenantSubdomain || 'kaira';
    setActiveTenantSubdomain(targetSub);
    pushCleanPath(storePath(targetSub));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('tenant_live_store');
  };

  const handleBackToHome = () => {
    playClick();
    pushCleanPath('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('home');
  };

  // Task A: shared lazy modal nodes (mounted on first open, then kept
  // mounted). Branches below render these instead of importing the
  // modal code into the shell.
  // Shell paints in the SAME render as the open tap (no effect
  // round-trip), so the buy modal shell is on screen immediately
  // while its chunk streams in.
  const orderModalNode = orderModalMounted || orderModalOpen ? (
    <Suspense fallback={orderModalOpen ? <BuyModalShell label={lang === 'ar' ? 'جاري فتح نموذج الطلب' : 'Opening order form'} pressedAt={buyPressedAt} /> : null}>
      <OrderModal
        isOpen={orderModalOpen}
        onClose={() => setOrderModalOpen(false)}
        preselectedFeatures={preselectedFeatures}
        initialStoreConfig={activeCustomStore}
        initialPlan={selectedPlan}
      />
    </Suspense>
  ) : null;
  const secretGateNode = secretGateMounted ? (
    <Suspense fallback={isSecretGateOpen ? <ModalShell label={lang === 'ar' ? 'جاري فتح بوابة الأدمن' : 'Opening admin gate'} /> : null}>
      <SecretAdminGateModal
        isOpen={isSecretGateOpen}
        onClose={() => {
          setIsSecretGateOpen(false);
          if (
            window.location.hash.includes('admin') ||
            window.location.pathname === adminGatePath()
          ) {
            pushCleanPath('/');
          }
        }}
        onSuccess={() => {
          setIsSecretGateOpen(false);
          setIsAdminAuthenticated(true);
          setViewMode('owner_admin');
        }}
        isDarkMode={isDarkMode}
      />
    </Suspense>
  ) : null;

  // ==========================================================
  // 1. FULL-PAGE TEMPLATES SHOWCASE VIEW (صفحة كاملة كواجهة)
  // ==========================================================
  if (viewMode === 'not_found') {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-[#FAF9F6] dark:bg-[#111111] text-[#0F0F0F] dark:text-white" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <p className="text-6xl font-black" dir="ltr">404</p>
        <h1 className="text-2xl font-black">{({ ar: 'الصفحة دي مش موجودة', en: 'This page does not exist', fr: "Cette page n'existe pas", de: 'Diese Seite existiert nicht', es: 'Esta página no existe' } as const)[lang]}</h1>
        <p className="text-sm font-bold opacity-70">{({ ar: 'الرابط اللي فتحته مش معروف — ممكن يكون اتكتب غلط أو الصفحة اتنقلت.', en: 'The link you opened is unknown — it may be mistyped or the page moved.', fr: 'Le lien ouvert est inconnu — faute de frappe ou page déplacée.', de: 'Der geöffnete Link ist unbekannt — Tippfehler oder Seite verschoben.', es: 'El enlace abierto es desconocido — puede estar mal escrito o la página se movió.' } as const)[lang]}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={handleBackToHome} className="px-5 py-2.5 rounded-full bg-[#D9722B] text-white font-black text-sm">{t('demo.007')}</button>
          <button type="button" onClick={openTemplatesShowcase} className="px-5 py-2.5 rounded-full border-2 border-current font-black text-sm">{t('demo.006')}</button>
        </div>
      </main>
    );
  }

  if (viewMode === 'templates') {
    return (
      <>
        <Suspense fallback={<RouteShell />}>
        <TemplatesShowcasePage
          onBackToHome={handleBackToHome}
          onSelectTemplateToStudio={(tId) => {
            playPaperFlip();
            setActiveStudioTemplateId(tId);
            setActiveCustomStore(null);
            setViewMode('studio');
            pushCleanPath(studioPath(tId));
          }}
          onOpenLiveStore={(tId) => {
            openTenantLiveStore(tId);
          }}
          onBuyTemplate={(_tId) => {
            setSelectedPlan('pro');
            setBuyPressedAt(performance.now()); setOrderModalOpen(true);
          }}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
          favoritesOnly={templatesFavoritesOnly}
          onFavoritesOnlyChange={(showFavorites) => {
            setTemplatesFavoritesOnly(showFavorites);
            pushCleanPath(templatesPath(showFavorites));
          }}
        />
        </Suspense>

        {/* Item 10 — floating bottom nav (all screen sizes, Item E). */}
        <Suspense fallback={null}>
          <FloatingBottomNav
            activeTab={templatesFavoritesOnly ? 'favorites' : 'templates'}
            onSelectTab={handleSelectBottomTab}
          />
        </Suspense>

        {/* M7 mascot support chat (light launcher shell; widget on click). */}
        <Suspense fallback={null}>
          <SupportLauncher />
        </Suspense>

        {/* Page scrollbar (right-edge progress thumb). Mounted once per
            view branch — App has no single wrapper; branches are
            exclusive, so exactly one instance is ever in the DOM. */}
        <Suspense fallback={null}><PageScrollBar /></Suspense>

        {/* Order modal must be mounted in this branch too: without it the
        "Order this template now" buttons only set state and nothing opens. */}
        {orderModalNode}
        {secretGateNode}
      </>
    );
  }

  // ==========================================================
  // 1b. PRIVACY POLICY PAGE (صفحة سياسة الخصوصية)
  // ==========================================================
  if (viewMode === 'track') {
    return (
      <Suspense fallback={<RouteShell />}>
        <OrderTrackingPage onBackHome={handleBackToHome} />
      </Suspense>
    );
  }

  if (viewMode === 'partner') {
    return (
      <Suspense fallback={<RouteShell />}>
        <PartnerDashboardPage onBackToHome={handleBackToHome} />
      </Suspense>
    );
  }

  if (viewMode === 'privacy') {
    return (
      <Suspense fallback={<RouteShell />}>
        <PrivacyPolicyPage onBackToHome={handleBackToHome} isDarkMode={isDarkMode} />
      </Suspense>
    );
  }

  if (viewMode === 'shipping' || viewMode === 'returns') {
    return (
      <Suspense fallback={<RouteShell />}>
        <PolicyPage kind={viewMode} onBackToHome={handleBackToHome} isDarkMode={isDarkMode} />
      </Suspense>
    );
  }

  if (viewMode === 'terms') {
    return (
      <Suspense fallback={<RouteShell />}>
        <TermsPage onBackToHome={handleBackToHome} isDarkMode={isDarkMode} />
      </Suspense>
    );
  }

  // ==========================================================
  // 2. FULL-PAGE STORE STUDIO (iPhone 13 Pro Preview & Builder)
  // ==========================================================
  if (viewMode === 'studio') {
    return (
      <div className="min-h-screen bg-[#FAF8F5] font-sans text-[#0F0F0F] antialiased selection:bg-[#D9722B] selection:text-white">
        {/* No global bottom dock in the Studio route (split-screen
            owns the full dvh); FullPageStoreStudio also holds the
            dock-overlay signal so any dock mounted around it
            retracts for the whole route. */}
        <Suspense fallback={<RouteShell />}>
        <FullPageStoreStudio
          onBackToHome={handleBackToHome}
          onBuyAndDeploy={handleBuyCustomStore}
          initialConfig={activeCustomStore}
          initialTemplateId={activeStudioTemplateId}
          onOpenTemplatesPage={openTemplatesShowcase}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
        />
        </Suspense>

        {orderModalNode}

        {/* Page scrollbar (right-edge progress thumb). */}
        <Suspense fallback={null}><PageScrollBar /></Suspense>
      </div>
    );
  }

  // ==========================================================
  // 2b. SUPABASE PASSWORD RECOVERY (reset link from email)
  // ==========================================================
  if (isPasswordRecovery) {
    return (
      <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen flex items-center justify-center bg-white dark:bg-[#111111] p-4 font-body">
        <div className="w-full max-w-md bg-white dark:bg-[#111111] border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl p-6 sm:p-8 shadow-xl">
          <h1 className="text-2xl font-black font-heading text-[#0F0F0F] dark:text-white text-center mb-2">{t('app.009')}</h1>
          <p className="text-sm font-bold text-[#0F0F0F]/70 dark:text-slate-300 text-center mb-6">{t('app.010')}</p>
          {recoveryDone ? (
            <div className="text-center">
              <p className="text-base font-black text-emerald-700 dark:text-emerald-400 mb-6">{t('app.011')}</p>
              <button
                onClick={handleRecoveryGoToAdmin}
                className="w-full py-3 px-6 bg-[#D9722B] text-white font-black rounded-xl hover:opacity-90 transition active:scale-95"
              >{t('app.012')}</button>
            </div>
          ) : (
            <form onSubmit={handleRecoverySubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-black text-[#0F0F0F] dark:text-white mb-1">{t('app.013')}</label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={recoveryPassword}
                  onChange={(e) => setRecoveryPassword(e.target.value)}
                  placeholder={t('app.005')}
                  className="w-full p-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] rounded-xl bg-white dark:bg-[#262626]"
                />
              </div>
              <div>
                <label className="block text-sm font-black text-[#0F0F0F] dark:text-white mb-1">{t('app.014')}</label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={recoveryConfirm}
                  onChange={(e) => setRecoveryConfirm(e.target.value)}
                  placeholder={t('app.006')}
                  className="w-full p-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] rounded-xl bg-white dark:bg-[#262626]"
                />
              </div>
              {recoveryError && (
                <p className="text-sm font-bold text-red-600 dark:text-red-400">{recoveryError}</p>
              )}
              <button
                type="submit"
                disabled={recoveryBusy}
                className="w-full py-3 px-6 bg-[#D9722B] text-white font-black rounded-xl hover:opacity-90 transition active:scale-95 disabled:opacity-50"
              >
                {recoveryBusy ? t('app.007') : t('app.008')}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ==========================================================
  // 3. FULL-PAGE OWNER ADMIN DASHBOARD (In Sketch Theme)
  // ==========================================================
  if (viewMode === 'owner_admin') {
    return (
      <>
        <Suspense fallback={<RouteShell label="جارٍ تحميل لوحة التحكم…" />}>
          <OwnerAdminPage
            onBackToHome={handleBackToHome}
            onLogoutAdmin={handleLogoutAdmin}
            onOpenStoreLive={(sub) => openTenantLiveStore(sub)}
            onOpenMerchantPortal={(sub) => openMerchantPortal(sub)}
            isDarkMode={isDarkMode}
            onToggleDarkMode={toggleDarkMode}
          />
        </Suspense>
        {/* Page scrollbar (right-edge progress thumb). */}
        <Suspense fallback={null}><PageScrollBar /></Suspense>
      </>
    );
  }

  // ==========================================================
  // 4. CLIENT MERCHANT PORTAL (لوحة تحكم المتجر للتاجر المستقل)
  // ==========================================================
  if (viewMode === 'merchant_portal') {
    return (
      <>
        <Suspense fallback={<RouteShell />}>
        <ClientMerchantPortal
          onBackToHome={handleBackToHome}
          onOpenLiveStore={(sub) => openTenantLiveStore(sub)}
          initialSubdomain={activeTenantSubdomain}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
        />
        </Suspense>
        {/* Page scrollbar (right-edge progress thumb). */}
        <Suspense fallback={null}><PageScrollBar /></Suspense>
      </>
    );
  }

  // ==========================================================
  // 5. TENANT LIVE STOREFRONT (المتجر المستقل الفعلي للزبائن)
  // Module 5B: while the slug resolves, show the same loading copy
  // TenantLiveStore shows; a template slug renders the interactive
  // demo instead of 'المتجر غير موجود'; only a slug matching neither
  // an activated store NOR a template reaches TenantLiveStore's own
  // not-found state.
  // ==========================================================
  if (viewMode === 'tenant_live_store') {
    if (storeRouteStatus === 'demo' && storeRouteTemplate) {
      return (
        <>
          <Suspense fallback={<RouteShell label="جاري تحميل المتجر المستقل..." />}>
            <DemoStorefront
              template={storeRouteTemplate.meta}
              cardData={storeRouteTemplate}
              showPreviewChrome={previewChrome}
              onEditInStudio={(tId) => openStudioWithTemplate(tId)}
              onOwnTemplate={handleBuyTemplateById}
            />
          </Suspense>
        {orderModalNode}
        </>
      );
    }
    if (storeRouteStatus === 'checking') {
      // Same skeleton as inline HTML + TenantLiveStore (no spinner swap).
      return <StoreRouteSkeleton />;
    }
    if (storeRouteStatus === 'error') {
      return (
        <div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-950 text-white font-sans p-6">
          <div className="text-center space-y-4 max-w-md">
            <p className="text-2xl font-black">المتجر ما اتحمّلش دلوقتي</p>
            <p className="font-bold text-slate-300">
              حصلت مشكلة مؤقتة في الاتصال — ده مش معناه إن المتجر مش موجود. اتأكد من النت وحاول تاني.
            </p>
            <button
              type="button"
              onClick={() => setStoreRouteRetry((n) => n + 1)}
              className="min-h-11 rounded-full bg-[#C2410C] px-6 py-2.5 font-black text-white hover:bg-[#9A3412]"
            >
              حاول تاني
            </button>
          </div>
        </div>
      );
    }
    return (
      <>
        <Suspense fallback={<StoreRouteSkeleton />}>
        <TenantLiveStore
          subdomain={activeTenantSubdomain}
          onBackToMerchantPortal={() => openMerchantPortal(activeTenantSubdomain)}
          onBackToHome={handleBackToHome}
        />
        </Suspense>
      </>
    );
  }

  // ==========================================================
  // 5b. DEMO STOREFRONT (Module 5B — #/demo/:templateSlug)
  // Full-page interactive demo of a catalog template + the floating
  // preview bar. Unknown slug -> a real not-found state, never home,
  // never a blank page.
  // ==========================================================
  if (viewMode === 'demo_store') {
    if (demoResolving) {
      return <RouteShell label="جاري تحميل المتجر المستقل..." />;
    }
    if (!activeDemoTemplate) {
      return (
        <div
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          className="min-h-screen flex items-center justify-center bg-slate-950 text-white font-sans p-6"
        >
          <div className="text-center space-y-4 max-w-md">
            <p className="text-5xl font-black">{t('demo.004')}</p>
            <p className="font-bold text-slate-300">{t('demo.005', { slug: activeDemoSlug })}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => {
                  playClick();
                  handleBackToHome();
                }}
                className="px-4 py-2.5 rounded-xl bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)] font-black text-xs"
              >
                {t('demo.007')}
              </button>
              <button
                onClick={() => {
                  playClick();
                  openTemplatesShowcase();
                }}
                className="px-4 py-2.5 rounded-xl bg-white text-slate-900 font-black text-xs"
              >
                {t('demo.006')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <>
        <Suspense fallback={<RouteShell label="جاري تحميل المتجر المستقل..." />}>
        <DemoStorefront
          template={activeDemoTemplate.meta}
          cardData={activeDemoTemplate}
          showPreviewChrome={previewChrome}
          onEditInStudio={(tId) => openStudioWithTemplate(tId)}
          onOwnTemplate={handleBuyTemplateById}
        />
        </Suspense>

        {/* Order modal must be mounted in this branch too: the preview
            bar's 'امتلك هذا القالب' button only sets state otherwise. */}
        {orderModalNode}
      </>
    );
  }

  // ==========================================================
  // 6. STANDARD SKETCH ORDER HOME LANDING PAGE (lazy route chunk)
  // ==========================================================
  return (
    <>
      <Suspense fallback={<RouteShell />}>
        <LandingPage
          isDarkMode={isDarkMode}
          isAdminAuthenticated={isAdminAuthenticated}
          onOpenOrder={handleOpenOrderReset}
          onOpenOrderWithPlan={handleOpenOrderWithPlan}
          openFullStudio={openFullStudio}
          openStudioWithTemplate={openStudioWithTemplate}
          openTemplatesShowcase={openTemplatesShowcase}
          openOwnerAdmin={openOwnerAdmin}
          openMerchantPortal={openMerchantPortal}
          openTenantLiveStore={openTenantLiveStore}
          toggleDarkMode={toggleDarkMode}
          onSelectBottomTab={handleSelectBottomTab}
        />
      </Suspense>
      {orderModalNode}
      {secretGateNode}
    </>
  );
};

export default App;
