import React, { useState, useEffect, Suspense } from 'react';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { FloatingBottomNav, type BottomNavTabId } from './components/FloatingBottomNav';
import { SupportChatWidget } from './components/support/SupportChatWidget';
import { PageScrollBar } from './components/ScrollBar';
import { FullPageStoreStudio, STUDIO_DRAFT_KEY, STUDIO_TEMPLATES } from './components/FullPageStoreStudio';
import { TemplatesShowcasePage } from './components/TemplatesShowcasePage';
// Admin OS is lazy: the shell + modules + admin-schema SQL text only
// load when Kareem opens #secret-admin, never for public visitors.
const OwnerAdminPage = React.lazy(() =>
  import('./components/OwnerAdminPage').then((m) => ({ default: m.OwnerAdminPage })),
);
import { ClientMerchantPortal } from './components/ClientMerchantPortal';
import { TenantLiveStore } from './components/TenantLiveStore';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { OrderTrackingPage } from './components/OrderTrackingPage';
import { initUserSync } from './lib/userSync';
import { SplitSimulator } from './components/SplitSimulator';
import { PricingPackages } from './components/PricingPackages';
import { FaqSection } from './components/FaqSection';
import { CoreFeaturesSection } from './components/CoreFeaturesSection';
import { Footer } from './components/Footer';
import { OrderModal } from './components/OrderModal';
import { DemoStorefront } from './components/DemoStorefront';
import { findTemplateBySlug } from './lib/templateLookup';
import { loadTenantStore } from './lib/storePersistence';
import { buildInitialStoreConfig, type StudioTemplateMeta } from './components/studioData';
import { SecretAdminGateModal, isDeviceAdminAuthenticated, setDeviceAdminAuthenticated } from './components/SecretAdminGateModal';
import { Hammer, ArrowLeft, Grid, Check } from 'lucide-react';
import type { CustomStoreConfig, TemplateId } from './types';
import { playClick, playPaperFlip } from './utils/soundEffects';
import { supabase } from './lib/supabase';
import { useDockOverlaySignal } from './lib/dockOverlay';
import { useNativeMobileLock } from './hooks/useNativeMobileLock';
import { useLanguage } from './i18n';
import { SketchButton } from './components/ui/SketchButton';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { DraftingScrollEngine } from './components/motion/DraftingScrollEngine';
import { BlueprintCanvasParallax } from './components/motion/BlueprintCanvasParallax';
import { DraftingSheetReveal } from './components/motion/DraftingSheetReveal';
import {
  BlueprintSectionSpine,
  MobileBackToTop,
  MobileSectionPill,
} from './components/motion/MobileScrollExperience';

// Unified store link format: https://sketchorder.vercel.app/#/store/<subdomain>
// sketchorder.store is NOT our domain (no DNS / no Vercel config), so the old
// https://<subdomain>.sketchorder.store links were dead. sketchorder.vercel.app
// is the only domain connected to the Vercel project, and its #/store/<sub>
// hash route is the working per-store link.
const cleanStoreSubdomain = (subdomain: string) => {
  let s = subdomain.trim().toLowerCase();
  const hashIdx = s.indexOf('#/store/');
  if (hashIdx >= 0) s = s.slice(hashIdx + 8);
  s = s.replace(/^https?:\/\//, '').split('/')[0].split('?')[0].split('#')[0];
  return s.replace(/\.sketchorder\.(com|store)$/, '').replace(/\.store$/, '');
};
export const getStoreLink = (subdomain: string) =>
  `https://sketchorder.vercel.app/#/store/${cleanStoreSubdomain(subdomain)}`;

type ViewMode =
  | 'home'
  | 'templates'
  | 'studio'
  | 'privacy'
  | 'track'
  | 'owner_admin'
  | 'merchant_portal'
  | 'tenant_live_store'
  | 'demo_store';

export const App: React.FC = () => {
  // Module 4 native mobile lock: block iOS pinch-zoom gestures app-wide
  // (viewport meta + CSS halves live in index.html / index.css).
  useNativeMobileLock();
  const { t, lang } = useLanguage();

  // Global View Routing
  const [viewMode, setViewMode] = useState<ViewMode>('home');
  const [orderModalOpen, setOrderModalOpen] = useState<boolean>(false);
  const [selectedPlan, setSelectedPlan] = useState<'standard' | 'pro' | 'custom'>('pro');
  const [preselectedFeatures, setPreselectedFeatures] = useState<string[]>([]);
  const [activeCustomStore, setActiveCustomStore] = useState<CustomStoreConfig | null>(null);
  const [activeTenantSubdomain, setActiveTenantSubdomain] = useState<string>('kaira');
  // Module 5B demo route (#/demo/:templateSlug): the raw slug from the
  // URL + the template it resolves to (null = unknown slug -> not-found).
  const [activeDemoSlug, setActiveDemoSlug] = useState<string>('');
  const [activeDemoTemplate, setActiveDemoTemplate] = useState<StudioTemplateMeta | null>(null);
  // Module 5B #/store smart fallback: DB first, then the template
  // catalog, then not-found. Resolved by the effect below whenever the
  // tenant_live_store view (re)opens for a subdomain.
  const [storeRouteStatus, setStoreRouteStatus] = useState<'checking' | 'live' | 'demo' | 'not-found'>('checking');
  const [storeRouteTemplate, setStoreRouteTemplate] = useState<StudioTemplateMeta | null>(null);
  // Item 8 + 10 — favorites filter on the templates page, driven by the
  // '#/templates/favorites' hash so the bottom nav's احببته tab, the
  // templates page chip and a reloaded URL all agree.
  const [templatesFavoritesOnly, setTemplatesFavoritesOnly] = useState<boolean>(false);
  // The Studio autosaves its draft (template + config) to localStorage;
  // restore the saved template choice on reload so a returning user lands
  // on the template they were editing, not the default. An old draft may
  // reference a removed template id — fall back to Kaira.
  const [activeStudioTemplateId, setActiveStudioTemplateId] = useState<TemplateId>(() => {
    try {
      const raw = localStorage.getItem(STUDIO_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.templateId === 'string' && STUDIO_TEMPLATES.some((t) => t.id === parsed.templateId)) return parsed.templateId as TemplateId;
      }
    } catch {}
    return 'kaira-fashion';
  });

  // Secret Admin Vault & Authentication
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => isDeviceAdminAuthenticated());
  const [isSecretGateOpen, setIsSecretGateOpen] = useState<boolean>(false);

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
  useEffect(() => {
    initUserSync();
  }, []);

  // Comprehensive URL Routing (Hash & Query Params) for 100% Working Live Links
  useEffect(() => {
    const handleUrlRouteCheck = () => {
      const rawHash = window.location.hash || '';
      const cleanHash = rawHash.toLowerCase().trim();
      const params = new URLSearchParams(window.location.search);

      // 0. Supabase password recovery link: #access_token=...&type=recovery.
      // Let the client exchange the token from the URL first, then clear
      // the token out of the address bar and show the reset form.
      if (rawHash.includes('type=recovery')) {
        if (supabase) {
          supabase.auth.getSession().then(() => {
            try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch {}
            setIsPasswordRecovery(true);
          });
        } else {
          setIsPasswordRecovery(true);
        }
        return;
      }

      // 1. Direct Storefront Route: #/store/:subdomain or ?store=:subdomain or #store=:subdomain
      let detectedStoreSubdomain: string | null = null;
      if (cleanHash.startsWith('#/store/')) {
        detectedStoreSubdomain = rawHash.slice(8).split('/')[0].split('?')[0].trim();
      } else if (cleanHash.startsWith('#store=')) {
        detectedStoreSubdomain = rawHash.slice(7).split('&')[0].trim();
      } else if (params.has('store')) {
        detectedStoreSubdomain = params.get('store')?.trim() || null;
      }

      if (detectedStoreSubdomain) {
        setActiveTenantSubdomain(detectedStoreSubdomain);
        setViewMode('tenant_live_store');
        return;
      }

      // 1b. Demo storefront route: #/demo/:templateSlug (Module 5B).
      // Lookup is by slug OR id, case-insensitive, normalizing
      // spaces/hyphens ('sketch-order' <-> 'sketch') — see
      // findTemplateBySlug. An unknown slug still enters the demo view
      // so it can render its not-found state (never home, never blank).
      if (cleanHash.startsWith('#/demo/')) {
        const rawSlug = rawHash.slice(7).split('/')[0].split('?')[0].trim();
        let slug = rawSlug;
        try {
          slug = decodeURIComponent(rawSlug);
        } catch {}
        setActiveDemoSlug(slug);
        setActiveDemoTemplate(findTemplateBySlug(slug) ?? null);
        setViewMode('demo_store');
        return;
      }

      // Bare #/demo with no slug: browse the catalog instead.
      if (cleanHash === '#/demo' || cleanHash === '#demo') {
        setTemplatesFavoritesOnly(false);
        setViewMode('templates');
        return;
      }

      // 2. Merchant Portal Route: #/portal or #/portal/:subdomain or ?portal=:subdomain
      // A bare ?portal= param routes to the portal ONLY when no explicit hash
      // view is present. A stuck ?portal=kaira in the URL used to hijack
      // every hash navigation (#/studio, #/templates, #secret-admin, #/ …)
      // because this check ran before checks 3–5. Approval-email links
      // (?portal=<sub> with an empty hash) still reach the portal.
      const hasExplicitHashView = cleanHash !== '' && cleanHash !== '#';
      if (cleanHash.startsWith('#/portal') || (params.has('portal') && !hasExplicitHashView)) {
        let portalSub: string | null = null;
        if (cleanHash.startsWith('#/portal/')) {
          portalSub = rawHash.slice(9).split('/')[0].split('?')[0].trim();
        } else if (params.has('portal') && params.get('portal')) {
          portalSub = params.get('portal')!.trim();
        }
        if (portalSub) {
          setActiveTenantSubdomain(portalSub);
        } else {
          // Bare #/portal (or ?portal= with no subdomain): clear the
          // target so the portal opens its sign-in / store-picker gate
          // instead of falling through to the 'kaira' demo store
          // (activeTenantSubdomain defaults to 'kaira').
          setActiveTenantSubdomain('');
        }
        setViewMode('merchant_portal');
        return;
      }

      // 3a. Templates Showcase, favorites filter: #/templates/favorites
      // (bottom nav احببته tab). Checked before the plain #/templates
      // route below so the filter is not swallowed by it.
      if (cleanHash === '#/templates/favorites' || cleanHash === '#templates/favorites') {
        setTemplatesFavoritesOnly(true);
        setViewMode('templates');
        return;
      }

      // 3. Templates Showcase Route: #/templates
      if (cleanHash === '#/templates' || cleanHash === '#templates' || params.get('view') === 'templates') {
        setTemplatesFavoritesOnly(false);
        setViewMode('templates');
        return;
      }

      // 4. Studio Playground Route: #/studio
      if (cleanHash === '#/studio' || cleanHash === '#studio' || params.get('view') === 'studio') {
        setViewMode('studio');
        return;
      }

      // 4a. Order Tracking Route: #/track (optionally ?q=SK-XXXXXX
      // inside the hash — OrderTrackingPage parses it).
      if (
        cleanHash === '#/track' ||
        cleanHash === '#track' ||
        cleanHash.startsWith('#/track?') ||
        cleanHash.startsWith('#track?') ||
        params.get('view') === 'track'
      ) {
        setViewMode('track');
        return;
      }

      // 4b. Privacy Policy Route: #/privacy (public page; required by
      // Google for publishing the OAuth consent screen).
      if (cleanHash === '#/privacy' || cleanHash === '#privacy' || params.get('view') === 'privacy') {
        setViewMode('privacy');
        return;
      }

      // 5. Secret Admin Vault & Authentication: #secret-admin or
      // #/secret-admin, optionally with an in-hash deep link query
      // (#/secret-admin?tab=orders&order=SK-XXXXXX — OwnerAdminPage
      // parses tab/order; here only the path part routes).
      const hashPath = cleanHash.split('?')[0];
      const isSecretTriggered =
        hashPath === '#secret-admin' ||
        hashPath === '#/secret-admin' ||
        hashPath === '#admin-vault' ||
        hashPath === '#admin' ||
        params.get('admin') === 'secret' ||
        params.has('admin_key');

      if (isSecretTriggered) {
        if (isDeviceAdminAuthenticated()) {
          setIsAdminAuthenticated(true);
          setViewMode('owner_admin');
        } else {
          setIsSecretGateOpen(true);
        }
        return;
      }

      // If empty hash or #home on root, stay or return to home if not in modal
      // (#/ counts as the home hash too, so a stuck ?portal= can't strand
      // the user on the portal when they navigate to #/.)
      if (cleanHash === '' || cleanHash === '#' || cleanHash === '#/' || cleanHash === '#home') {
        // Only reset if currently showing a routed full-page view
        setViewMode((current) => {
          if (current === 'tenant_live_store' || current === 'merchant_portal' || current === 'templates' || current === 'studio' || current === 'privacy' || current === 'track' || current === 'owner_admin' || current === 'demo_store') {
            return 'home';
          }
          return current;
        });
      }
    };

    handleUrlRouteCheck();
    window.addEventListener('hashchange', handleUrlRouteCheck);
    window.addEventListener('popstate', handleUrlRouteCheck);
    return () => {
      window.removeEventListener('hashchange', handleUrlRouteCheck);
      window.removeEventListener('popstate', handleUrlRouteCheck);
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
    const resolveFallback = () => {
      const tmpl = findTemplateBySlug(sub);
      if (tmpl) {
        setStoreRouteTemplate(tmpl);
        setStoreRouteStatus('demo');
      } else {
        setStoreRouteStatus('not-found');
      }
    };
    loadTenantStore(sub)
      .then((found) => {
        if (cancelled) return;
        if (found) setStoreRouteStatus('live');
        else resolveFallback();
      })
      .catch(() => {
        if (cancelled) return;
        resolveFallback();
      });
    return () => {
      cancelled = true;
    };
  }, [viewMode, activeTenantSubdomain]);

  // A routed view change (e.g. the footer privacy link #/privacy) must
  // land at the top of the page — previously the scroll position stayed
  // where it was (usually the bottom), so the privacy page looked
  // broken. In-page anchors (#pricing-plans …) don't change viewMode,
  // so they keep working.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [viewMode]);

  // Backup: catch the Supabase PASSWORD_RECOVERY event if the token
  // arrives without the hash check above catching it.
  useEffect(() => {
    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
    });
    return () => { listener.subscription.unsubscribe(); };
  }, []);

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError('');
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
    window.location.hash = '#secret-admin';
  };

  // Dark Theme Management
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('sketch_order_theme');
      return saved === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      if (isDarkMode) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('sketch_order_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('sketch_order_theme', 'light');
      }
    } catch (e) {
      console.error(e);
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkMode((prev) => !prev);
  };

  const handleOpenOrderWithPlan = (plan: 'standard' | 'pro' | 'custom') => {
    setSelectedPlan(plan);
    setOrderModalOpen(true);
  };

  const handleBuyCustomStore = (config: CustomStoreConfig) => {
    setActiveCustomStore(config);
    setSelectedPlan('pro');
    setPreselectedFeatures(['f-core-store', 'f-core-domain', 'f-core-cart', 'f-ord-whatsapp']);
    setOrderModalOpen(true);
  };

  const openFullStudio = () => {
    playClick();
    window.location.hash = '#/studio';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('studio');
  };

  // Homepage template card click: open the Studio WITH that template loaded.
  const openStudioWithTemplate = (tId: TemplateId) => {
    playPaperFlip();
    setActiveStudioTemplateId(tId);
    setActiveCustomStore(null);
    window.location.hash = '#/studio';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('studio');
  };

  const openTemplatesShowcase = () => {
    playClick();
    setTemplatesFavoritesOnly(false);
    window.location.hash = '#/templates';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('templates');
  };

  // Item 10 — bottom nav احببته tab: templates page with the favorites
  // filter on (hash carries it, so a reload re-opens the same view).
  const openTemplatesFavorites = () => {
    playClick();
    setTemplatesFavoritesOnly(true);
    window.location.hash = '#/templates/favorites';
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
    window.location.hash = '#secret-admin';
    if (isDeviceAdminAuthenticated()) {
      setIsAdminAuthenticated(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setViewMode('owner_admin');
    } else {
      setIsSecretGateOpen(true);
    }
  };

  const handleLogoutAdmin = () => {
    playClick();
    setDeviceAdminAuthenticated(false);
    setIsAdminAuthenticated(false);
    window.location.hash = '';
    setViewMode('home');
  };

  const openMerchantPortal = (subdomain?: string) => {
    playClick();
    const targetSub = subdomain || activeTenantSubdomain || '';
    setActiveTenantSubdomain(targetSub);
    window.location.hash = targetSub ? `#/portal/${targetSub}` : '#/portal';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('merchant_portal');
  };

  const openTenantLiveStore = (subdomain?: string) => {
    playClick();
    const targetSub = subdomain || activeTenantSubdomain || 'kaira';
    setActiveTenantSubdomain(targetSub);
    window.location.hash = `#/store/${targetSub}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('tenant_live_store');
  };

  const handleBackToHome = () => {
    playClick();
    window.location.hash = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('home');
  };

  // ==========================================================
  // 1. FULL-PAGE TEMPLATES SHOWCASE VIEW (صفحة كاملة كواجهة)
  // ==========================================================
  if (viewMode === 'templates') {
    return (
      <>
        <TemplatesShowcasePage
          onBackToHome={handleBackToHome}
          onSelectTemplateToStudio={(tId) => {
            playPaperFlip();
            setActiveStudioTemplateId(tId);
            setActiveCustomStore(null);
            setViewMode('studio');
            window.location.hash = '#/studio';
          }}
          onOpenLiveStore={(tId) => {
            openTenantLiveStore(tId);
          }}
          onBuyTemplate={(_tId) => {
            setSelectedPlan('pro');
            setOrderModalOpen(true);
          }}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
          favoritesOnly={templatesFavoritesOnly}
          onFavoritesOnlyChange={(showFavorites) => {
            setTemplatesFavoritesOnly(showFavorites);
            window.location.hash = showFavorites ? '#/templates/favorites' : '#/templates';
          }}
        />

        {/* Item 10 — floating bottom nav (all screen sizes, Item E). */}
        <FloatingBottomNav
          activeTab={templatesFavoritesOnly ? 'favorites' : 'templates'}
          onSelectTab={handleSelectBottomTab}
        />

        {/* M7 mascot support chat (capsule/orb + panel). */}
        <SupportChatWidget />

        {/* Page scrollbar (right-edge progress thumb). Mounted once per
            view branch — App has no single wrapper; branches are
            exclusive, so exactly one instance is ever in the DOM. */}
        <PageScrollBar />

        {/* Order modal must be mounted in this branch too: without it the
        "Order this template now" buttons only set state and nothing opens. */}
        <OrderModal
          isOpen={orderModalOpen}
          onClose={() => setOrderModalOpen(false)}
          preselectedFeatures={preselectedFeatures}
          initialStoreConfig={activeCustomStore}
          initialPlan={selectedPlan}
        />
      </>
    );
  }

  // ==========================================================
  // 1b. PRIVACY POLICY PAGE (صفحة سياسة الخصوصية)
  // ==========================================================
  if (viewMode === 'track') {
    return <OrderTrackingPage onBackHome={handleBackToHome} />;
  }

  if (viewMode === 'privacy') {
    return (
      <PrivacyPolicyPage onBackToHome={handleBackToHome} isDarkMode={isDarkMode} />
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
        <FullPageStoreStudio
          onBackToHome={handleBackToHome}
          onBuyAndDeploy={handleBuyCustomStore}
          initialConfig={activeCustomStore}
          initialTemplateId={activeStudioTemplateId}
          onOpenTemplatesPage={openTemplatesShowcase}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
        />

        <OrderModal
          isOpen={orderModalOpen}
          onClose={() => setOrderModalOpen(false)}
          preselectedFeatures={preselectedFeatures}
          initialStoreConfig={activeCustomStore}
          initialPlan={selectedPlan}
        />

        {/* Page scrollbar (right-edge progress thumb). */}
        <PageScrollBar />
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
              <p className="text-base font-black text-green-600 dark:text-green-400 mb-6">{t('app.011')}</p>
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
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-[#141517] font-black text-sm">
              جارٍ تحميل لوحة التحكم…
            </div>
          }
        >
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
        <PageScrollBar />
      </>
    );
  }

  // ==========================================================
  // 4. CLIENT MERCHANT PORTAL (لوحة تحكم المتجر للتاجر المستقل)
  // ==========================================================
  if (viewMode === 'merchant_portal') {
    return (
      <>
        <ClientMerchantPortal
          onBackToHome={handleBackToHome}
          onOpenLiveStore={(sub) => openTenantLiveStore(sub)}
          initialSubdomain={activeTenantSubdomain}
          isDarkMode={isDarkMode}
          onToggleDarkMode={toggleDarkMode}
        />
        {/* Page scrollbar (right-edge progress thumb). */}
        <PageScrollBar />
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
          <DemoStorefront
            template={storeRouteTemplate}
            onEditInStudio={(tId) => openStudioWithTemplate(tId)}
            onOwnTemplate={(tId) => handleBuyCustomStore(buildInitialStoreConfig(tId))}
          />
          <OrderModal
            isOpen={orderModalOpen}
            onClose={() => setOrderModalOpen(false)}
            preselectedFeatures={preselectedFeatures}
            initialStoreConfig={activeCustomStore}
            initialPlan={selectedPlan}
          />
        </>
      );
    }
    if (storeRouteStatus === 'checking') {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white font-sans">
          <div className="text-center space-y-3">
            <div className="w-8 h-8 border-4 border-[var(--acc,#D9722B)] dark:border-[#D9722B]/60 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="font-bold">جاري تحميل المتجر المستقل...</p>
          </div>
        </div>
      );
    }
    return (
      <>
        <TenantLiveStore
          subdomain={activeTenantSubdomain}
          onBackToMerchantPortal={() => openMerchantPortal(activeTenantSubdomain)}
          onBackToHome={handleBackToHome}
        />
        {/* Page scrollbar (right-edge progress thumb). */}
        <PageScrollBar />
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
        <DemoStorefront
          template={activeDemoTemplate}
          onEditInStudio={(tId) => openStudioWithTemplate(tId)}
          onOwnTemplate={(tId) => handleBuyCustomStore(buildInitialStoreConfig(tId))}
        />

        {/* Order modal must be mounted in this branch too: the preview
            bar's 'امتلك هذا القالب' button only sets state otherwise. */}
        <OrderModal
          isOpen={orderModalOpen}
          onClose={() => setOrderModalOpen(false)}
          preselectedFeatures={preselectedFeatures}
          initialStoreConfig={activeCustomStore}
          initialPlan={selectedPlan}
        />
      </>
    );
  }

  // ==========================================================
  // 6. STANDARD SKETCH ORDER HOME LANDING PAGE
  // ==========================================================
  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      // Module 6 — NO bottom padding here anymore. The footer carries
      // the single-source clearance (88px mobile / 104px md+); the old
      // pb-32 on this root + pb-32 in the footer stacked to 256px of
      // dead void below the copyright row. The floating dock still
      // renders on every size, and the footer clearance covers it.
      className={`fx-ambient-bg min-h-screen transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#111111] text-[#F8FAFC]'
          : 'bg-white text-[#0F0F0F]'
      } font-body selection:bg-[#D9722B] selection:text-white antialiased`}
    >
      {/* Navbar with Dark Mode & Portal links */}
      <Navbar
        onOpenOrderModal={() => {
          setActiveCustomStore(null);
          setPreselectedFeatures([]);
          setSelectedPlan('pro');
          setOrderModalOpen(true);
        }}
        onOpenStudio={openFullStudio}
        onOpenTemplates={openTemplatesShowcase}
        onOpenOwnerAdmin={openOwnerAdmin}
        onOpenMerchantPortal={(sub) => openMerchantPortal(sub)}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
        isAdminAuthenticated={isAdminAuthenticated}
      />

      {/* Modules 4+5 — living drafting pen (landing only): blueprint
          dot-grid parallax, spine/ruler ink engine. LazyMotion +
          MotionConfig reducedMotion="user" feed the m components. */}
      <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
      <BlueprintCanvasParallax />
      <DraftingScrollEngine rtl={lang === 'ar'} />
      {/* Module 5 mobile scroll: section pill + quick-jump sheet
          (after 160px) and circular ink back-to-top (after 500px,
          opposite the support orb). Both render <768px only. */}
      <MobileSectionPill rtl={lang === 'ar'} />
      <MobileBackToTop />

      {/* Main Content Sections */}
      <main>
        {/* Section: Hero Doodle & Problem/Solution */}
        <HeroSection
          onOpenOrderModal={() => {
            setActiveCustomStore(null);
            setPreselectedFeatures([]);
            setSelectedPlan('pro');
            setOrderModalOpen(true);
          }}
          onExplorePlayground={openFullStudio}
          onOpenStudio={openFullStudio}
          onOpenStudioWithTemplate={openStudioWithTemplate}
          onOpenTemplates={openTemplatesShowcase}
          isDarkMode={isDarkMode}
          onOpenLiveStore={(tId) => {
            openTenantLiveStore(tId);
          }}
        />

        {/* Section: Core Guarantees & Features (3 Illustrations) */}
        <CoreFeaturesSection
          onOpenOrderModal={() => handleOpenOrderWithPlan('pro')}
          onOpenStudio={openFullStudio}
        />

        {/* Practical 3-Step Process Callout */}
        <section
          id="drafting-steps"
          className={`relative scroll-mt-28 py-12 border-y-2 select-none transition-colors ${
            isDarkMode
              ? 'bg-[#111111] border-[#333333]'
              : 'bg-[#FAF9F6] border-[#0F0F0F]'
          }`}
        >
          {/* Module 5: blueprint spine down the steps (mobile only) */}
          <BlueprintSectionSpine />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-10">
              <span className="text-xs font-mono font-bold bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white px-3 py-1 sketch-border-pill -rotate-1 inline-block mb-2">{t('app.015')}</span>
              <h2 className="text-2xl sm:text-4xl font-black font-heading">{t('app.016')}</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Step 1 */}
              <DraftingSheetReveal delay={0.0} rotateFrom={-1.2} mobileCardFocus className="h-full">
              <div
                className={`h-full p-5 border-2 rounded-2xl space-y-3 transition-transform hover:-translate-y-1 ${
                  isDarkMode
                    ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
                    : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
                } sketch-border-2`}
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black font-mono text-sm">
                    1
                  </span>
                  <span className="text-xs font-bold opacity-70">{t('app.017')}</span>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.018')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.019')}</p>
                <div className="text-[11px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
                  <Check className="w-3 h-3 inline" />{t('app.020')}</div>
              </div>
              </DraftingSheetReveal>

              {/* Step 2 */}
              <DraftingSheetReveal delay={0.07} rotateFrom={1.2} mobileCardFocus className="h-full">
              <div
                className={`h-full p-5 border-2 rounded-2xl space-y-3 transition-transform hover:-translate-y-1 ${
                  isDarkMode
                    ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
                    : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
                } sketch-border-1`}
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black font-mono text-sm">
                    2
                  </span>
                  <span className="text-xs font-bold opacity-70">{t('app.021')}</span>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.022')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.023')}</p>
                <div className="text-[11px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
                  <Check className="w-3 h-3 inline" />{t('app.024')}</div>
              </div>
              </DraftingSheetReveal>

              {/* Step 3 */}
              <DraftingSheetReveal delay={0.14} rotateFrom={-1.2} mobileCardFocus className="h-full">
              <div
                className={`h-full p-5 border-2 rounded-2xl space-y-3 transition-transform hover:-translate-y-1 ${
                  isDarkMode
                    ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
                    : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
                } sketch-border-3`}
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black font-mono text-sm">
                    3
                  </span>
                  <span className="text-xs font-bold opacity-70">{t('app.025')}</span>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.026')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.027')}</p>
                <div className="text-[11px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
                  <Check className="w-3 h-3 inline" />{t('app.028')}</div>
              </div>
              </DraftingSheetReveal>
            </div>

            {/* Launch Actions */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <SketchButton variant="primary" size="lg" onClick={openTemplatesShowcase} className="-rotate-1">
                <Grid className="w-5 h-5 text-zinc-400" />
                <span>{t('app.029')}</span>
                <ArrowLeft className="w-4 h-4 mr-1" />
              </SketchButton>

              <SketchButton variant="secondary" size="lg" onClick={openFullStudio}>
                <Hammer className="w-5 h-5 text-[#D9722B] dark:text-[#E88B4D]" />
                <span>{t('app.030')}</span>
              </SketchButton>
            </div>
          </div>
        </section>

        {/* Section: Split-Page Simulator (Before & After) */}
        <DraftingSheetReveal>
          <SplitSimulator />
        </DraftingSheetReveal>

        {/* Section: Official 3 Pricing Packages */}
        <PricingPackages onSelectPlan={handleOpenOrderWithPlan} />

        {/* Section: Live Mini Store Simulator */}
        

        {/* FAQs */}
        <FaqSection />
      </main>
      </MotionConfig>
      </LazyMotion>

      {/* Footer */}
      <Footer
        onOpenOrderModal={() => {
          setActiveCustomStore(null);
          setPreselectedFeatures([]);
          setSelectedPlan('pro');
          setOrderModalOpen(true);
        }}
        onOpenStudio={openFullStudio}
      />

      {/* Contract & Order Modal */}
      <OrderModal
        isOpen={orderModalOpen}
        onClose={() => setOrderModalOpen(false)}
        preselectedFeatures={preselectedFeatures}
        initialStoreConfig={activeCustomStore}
        initialPlan={selectedPlan}
      />

      {/* Secret Admin Vault Gate Modal */}
      <SecretAdminGateModal
        isOpen={isSecretGateOpen}
        onClose={() => {
          setIsSecretGateOpen(false);
          if (window.location.hash.includes('admin')) {
            window.location.hash = '';
          }
        }}
        onSuccess={() => {
          setIsSecretGateOpen(false);
          setIsAdminAuthenticated(true);
          setViewMode('owner_admin');
        }}
        isDarkMode={isDarkMode}
      />

      {/* Item 10 — floating bottom nav (all screen sizes, Item E);
          replaces the old dark pill dock that used to render inside
          HeroSection. */}
      <FloatingBottomNav activeTab="home" onSelectTab={handleSelectBottomTab} />

      {/* M7 mascot support chat (capsule/orb + panel). */}
      <SupportChatWidget />

      {/* Page scrollbar (right-edge progress thumb). */}
      <PageScrollBar />
    </div>
  );
};

export default App;
