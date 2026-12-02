import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { FullPageStoreStudio, STUDIO_DRAFT_KEY, STUDIO_TEMPLATES } from './components/FullPageStoreStudio';
import { TemplatesShowcasePage } from './components/TemplatesShowcasePage';
import { OwnerAdminPage } from './components/OwnerAdminPage';
import { ClientMerchantPortal } from './components/ClientMerchantPortal';
import { TenantLiveStore } from './components/TenantLiveStore';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { SplitSimulator } from './components/SplitSimulator';
import { PricingPackages } from './components/PricingPackages';
import { FaqSection } from './components/FaqSection';
import { CoreFeaturesSection } from './components/CoreFeaturesSection';
import { Footer } from './components/Footer';
import { OrderModal } from './components/OrderModal';
import { SecretAdminGateModal, isDeviceAdminAuthenticated, setDeviceAdminAuthenticated } from './components/SecretAdminGateModal';
import { Hammer, ArrowLeft, Grid } from 'lucide-react';
import type { CustomStoreConfig, TemplateId } from './types';
import { playClick, playPaperFlip } from './utils/soundEffects';
import { supabase } from './lib/supabase';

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
  | 'owner_admin'
  | 'merchant_portal'
  | 'tenant_live_store';

export const App: React.FC = () => {
  // Global View Routing
  const [viewMode, setViewMode] = useState<ViewMode>('home');
  const [orderModalOpen, setOrderModalOpen] = useState<boolean>(false);
  const [selectedPlan, setSelectedPlan] = useState<'standard' | 'pro' | 'custom'>('pro');
  const [preselectedFeatures, setPreselectedFeatures] = useState<string[]>([]);
  const [activeCustomStore, setActiveCustomStore] = useState<CustomStoreConfig | null>(null);
  const [activeTenantSubdomain, setActiveTenantSubdomain] = useState<string>('kaira');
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

      // 2. Merchant Portal Route: #/portal or #/portal/:subdomain or ?portal=:subdomain
      if (cleanHash.startsWith('#/portal') || params.has('portal')) {
        let portalSub: string | null = null;
        if (cleanHash.startsWith('#/portal/')) {
          portalSub = rawHash.slice(9).split('/')[0].split('?')[0].trim();
        } else if (params.has('portal') && params.get('portal')) {
          portalSub = params.get('portal')!.trim();
        }
        if (portalSub) {
          setActiveTenantSubdomain(portalSub);
        }
        setViewMode('merchant_portal');
        return;
      }

      // 3. Templates Showcase Route: #/templates
      if (cleanHash === '#/templates' || cleanHash === '#templates' || params.get('view') === 'templates') {
        setViewMode('templates');
        return;
      }

      // 4. Studio Playground Route: #/studio
      if (cleanHash === '#/studio' || cleanHash === '#studio' || params.get('view') === 'studio') {
        setViewMode('studio');
        return;
      }

      // 4b. Privacy Policy Route: #/privacy (public page; required by
      // Google for publishing the OAuth consent screen).
      if (cleanHash === '#/privacy' || cleanHash === '#privacy' || params.get('view') === 'privacy') {
        setViewMode('privacy');
        return;
      }

      // 5. Secret Admin Vault & Authentication: #secret-admin or #/secret-admin
      const isSecretTriggered =
        cleanHash === '#secret-admin' ||
        cleanHash === '#/secret-admin' ||
        cleanHash === '#admin-vault' ||
        cleanHash === '#admin' ||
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
      if (cleanHash === '' || cleanHash === '#' || cleanHash === '#home') {
        // Only reset if currently showing a routed full-page view
        setViewMode((current) => {
          if (current === 'tenant_live_store' || current === 'merchant_portal' || current === 'templates' || current === 'studio' || current === 'privacy' || current === 'owner_admin') {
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
      setRecoveryError('الباك إند غير متوصل. تأكد من إعدادات Supabase.');
      return;
    }
    if (recoveryPassword.trim().length < 6) {
      setRecoveryError('كلمة السر لازم تكون 6 حروف على الأقل.');
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setRecoveryError('كلمتا السر غير متطابقتين.');
      return;
    }
    setRecoveryBusy(true);
    const { error } = await supabase.auth.updateUser({ password: recoveryPassword });
    setRecoveryBusy(false);
    if (error) {
      const msg = (error.message || '').toLowerCase();
      if (msg.includes('expired') || msg.includes('invalid') || msg.includes('session')) {
        setRecoveryError('اللينك منتهي أو غير صالح. اطلب إيميل إعادة تعيين جديد من لوحة Supabase.');
      } else {
        setRecoveryError(`حصل خطأ: ${error.message}`);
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
    window.location.hash = '#/templates';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setViewMode('templates');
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
    const targetSub = subdomain || activeTenantSubdomain || 'kaira';
    setActiveTenantSubdomain(targetSub);
    window.location.hash = `#/portal/${targetSub}`;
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
      />
    );
  }

  // ==========================================================
  // 1b. PRIVACY POLICY PAGE (صفحة سياسة الخصوصية)
  // ==========================================================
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
      </div>
    );
  }

  // ==========================================================
  // 2b. SUPABASE PASSWORD RECOVERY (reset link from email)
  // ==========================================================
  if (isPasswordRecovery) {
    return (
      <div dir="rtl" className="min-h-screen flex items-center justify-center bg-white dark:bg-[#141416] p-4 font-body">
        <div className="w-full max-w-md bg-white dark:bg-[#0F172A] border-2 border-[#0F0F0F] dark:border-slate-700 rounded-2xl p-6 sm:p-8 shadow-xl">
          <h1 className="text-2xl font-black font-heading text-[#0F0F0F] dark:text-white text-center mb-2">
            تعيين كلمة سر جديدة
          </h1>
          <p className="text-sm font-bold text-[#0F0F0F]/70 dark:text-slate-300 text-center mb-6">
            دي صفحة إعادة تعيين باسورد حساب الأدمن (karimo07zsc@gmail.com).
          </p>
          {recoveryDone ? (
            <div className="text-center">
              <p className="text-base font-black text-green-600 dark:text-green-400 mb-6">
                تم تغيير كلمة السر بنجاح.
              </p>
              <button
                onClick={handleRecoveryGoToAdmin}
                className="w-full py-3 px-6 bg-[#D9722B] text-white font-black rounded-xl hover:opacity-90 transition active:scale-95"
              >
                الذهاب للوحة الأدمن
              </button>
            </div>
          ) : (
            <form onSubmit={handleRecoverySubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-black text-[#0F0F0F] dark:text-white mb-1">كلمة السر الجديدة</label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={recoveryPassword}
                  onChange={(e) => setRecoveryPassword(e.target.value)}
                  placeholder="6 حروف على الأقل"
                  className="w-full p-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-sm font-black text-[#0F0F0F] dark:text-white mb-1">تأكيد كلمة السر</label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={recoveryConfirm}
                  onChange={(e) => setRecoveryConfirm(e.target.value)}
                  placeholder="اكتبها تاني"
                  className="w-full p-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800"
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
                {recoveryBusy ? 'جاري الحفظ...' : 'حفظ كلمة السر الجديدة'}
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
      <OwnerAdminPage
        onBackToHome={handleBackToHome}
        onLogoutAdmin={handleLogoutAdmin}
        onOpenStoreLive={(sub) => openTenantLiveStore(sub)}
        onOpenMerchantPortal={(sub) => openMerchantPortal(sub)}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
      />
    );
  }

  // ==========================================================
  // 4. CLIENT MERCHANT PORTAL (لوحة تحكم المتجر للتاجر المستقل)
  // ==========================================================
  if (viewMode === 'merchant_portal') {
    return (
      <ClientMerchantPortal
        onBackToHome={handleBackToHome}
        onOpenLiveStore={(sub) => openTenantLiveStore(sub)}
        initialSubdomain={activeTenantSubdomain}
        isDarkMode={isDarkMode}
        onToggleDarkMode={toggleDarkMode}
      />
    );
  }

  // ==========================================================
  // 5. TENANT LIVE STOREFRONT (المتجر المستقل الفعلي للزبائن)
  // ==========================================================
  if (viewMode === 'tenant_live_store') {
    return (
      <TenantLiveStore
        subdomain={activeTenantSubdomain}
        onBackToMerchantPortal={() => openMerchantPortal(activeTenantSubdomain)}
        onBackToHome={handleBackToHome}
      />
    );
  }

  // ==========================================================
  // 6. STANDARD SKETCH ORDER HOME LANDING PAGE
  // ==========================================================
  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#141416] text-[#F8FAFC]'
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
          onOpenMerchantPortal={() => openMerchantPortal()}
        />

        {/* Section: Core Guarantees & Features (3 Illustrations) */}
        <CoreFeaturesSection
          onOpenOrderModal={() => handleOpenOrderWithPlan('pro')}
          onOpenStudio={openFullStudio}
        />

        {/* Practical 3-Step Process Callout */}
        <section
          className={`py-12 border-y-2 select-none transition-colors ${
            isDarkMode
              ? 'bg-[#0F172A] border-slate-700'
              : 'bg-[#FAF9F6] border-[#0F0F0F]'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-10">
              <span className="text-xs font-mono font-bold bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white px-3 py-1 sketch-border-pill -rotate-1 inline-block mb-2">
                HOW IT WORKS • ببساطة وبدون تعقيد
              </span>
              <h2 className="text-2xl sm:text-4xl font-black font-heading">
                إزاي بتمتلك متجرك المستقل في 3 خطوات عملية؟
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Step 1 */}
              <div
                className={`p-5 border-2 rounded-2xl space-y-3 transition-transform hover:-translate-y-1 ${
                  isDarkMode
                    ? 'bg-[#111827] border-slate-700 shadow-[4px_4px_0px_#1E293B]'
                    : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
                } sketch-border-2`}
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black font-mono text-sm">
                    1
                  </span>
                  <span className="text-xs font-bold opacity-70">الخطوة الأولى</span>
                </div>
                <h3 className="text-lg font-black font-heading">
                  ادخل الاستوديو واختار التيمبليت
                </h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">
                  اختار المظهر اللي يعجبك (متجر سبورتك الرياضي، صفحة كوتشيات نايكي تفصيلية، مطاعم دارك فاخر، أو ستايل كوميكس مرسوم). عدّل الاسم واللينك والأقسام فورياً.
                </p>
                <div className="text-[11px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
                  ✓ تجربة مجانية فورية في صفحة كاملة
                </div>
              </div>

              {/* Step 2 */}
              <div
                className={`p-5 border-2 rounded-2xl space-y-3 transition-transform hover:-translate-y-1 ${
                  isDarkMode
                    ? 'bg-[#111827] border-slate-700 shadow-[4px_4px_0px_#1E293B]'
                    : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
                } sketch-border-1`}
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black font-mono text-sm">
                    2
                  </span>
                  <span className="text-xs font-bold opacity-70">الخطوة الثانية</span>
                </div>
                <h3 className="text-lg font-black font-heading">
                  جرّب لوحة تحكم التاجر بنفسك
                </h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">
                  جرب تضيف منتجك الخاص وصورك، تتحكم في الأقسام، وتشوف سيستم تحليل المبيعات وصافي الربح الحقيقي شغال قدام عينك بالجنيه المصري.
                </p>
                <div className="text-[11px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
                  ✓ لوحة تحكم متكاملة + تحليلات الأرباح
                </div>
              </div>

              {/* Step 3 */}
              <div
                className={`p-5 border-2 rounded-2xl space-y-3 transition-transform hover:-translate-y-1 ${
                  isDarkMode
                    ? 'bg-[#111827] border-slate-700 shadow-[4px_4px_0px_#1E293B]'
                    : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
                } sketch-border-3`}
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black font-mono text-sm">
                    3
                  </span>
                  <span className="text-xs font-bold opacity-70">الخطوة الثالثة</span>
                </div>
                <h3 className="text-lg font-black font-heading">
                  اشتري واستلم متجرك في خلال دقايق
                </h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">
                  دفع مرة واحدة بإنستاباي أو فودافون كاش أو فيزا. بنسلمك متجرك المستقل بلينكك الخاص على sketchorder.vercel.app ملكك مدى الحياة بدون أي اشتراكات أو نسب مبيعات.
                </p>
                <div className="text-[11px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
                  ✓ تملك كامل 100% بدون نسب مبيعات
                </div>
              </div>
            </div>

            {/* Launch Actions */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <button
                onClick={openTemplatesShowcase}
                className="btn-sketch btn-sketch-primary text-sm sm:text-base py-3 px-6 -rotate-1 font-heading inline-flex items-center gap-2"
              >
                <Grid className="w-5 h-5 text-zinc-400" />
                <span>قوالب المتاجر</span>
                <ArrowLeft className="w-4 h-4 mr-1" />
              </button>

              <button
                onClick={openFullStudio}
                className={`text-sm sm:text-base py-3 px-6 rounded-2xl border-2 font-heading font-black inline-flex items-center gap-2 transition-transform active:scale-95 ${
                  isDarkMode
                    ? 'bg-slate-900 border-slate-700 text-white hover:bg-slate-800'
                    : 'bg-white border-[#0F0F0F] text-[#0F0F0F] hover:bg-slate-100'
                }`}
              >
                <Hammer className="w-5 h-5 text-[#D9722B] dark:text-[#E88B4D]" />
                <span>استوديو تخصيص المتجر (لايف)</span>
              </button>
            </div>
          </div>
        </section>

        {/* Section: Split-Page Simulator (Before & After) */}
        <SplitSimulator />

        {/* Section: Official 3 Pricing Packages */}
        <PricingPackages onSelectPlan={handleOpenOrderWithPlan} />

        {/* Section: Live Mini Store Simulator */}
        

        {/* FAQs */}
        <FaqSection />
      </main>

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
    </div>
  );
};

export default App;
