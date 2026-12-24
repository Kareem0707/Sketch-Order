// Landing page (Task A code splitting, 2026-12-16).
//
// The home route's JSX, extracted verbatim from App.tsx so App is a
// light routing shell and this whole tree (Navbar, Hero, sections,
// footer, motion) is a lazy route chunk: store / templates / studio /
// portal / admin visitors never download it. App owns all state and
// handlers and passes them down; the OrderModal + admin gate stay in
// App (lazy, mounted on first open) because other routes share them.

import '../platform.css';
import '../storefront.css';
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Navbar } from './Navbar';
import { HeroSection } from './HeroSection';
import { FloatingBottomNav, type BottomNavTabId } from './FloatingBottomNav';
// Bundle trim (2026-12-19): the decorative right-edge scrollbar
// overlay lazy-loads off the home first-paint chunk (same pattern
// as the mobile scroll companions below); it mounts immediately
// after its chunk arrives, with no layout or behavior change.
const PageScrollBar = React.lazy(() =>
  import('./ScrollBar').then((m) => ({ default: m.PageScrollBar })),
);
import { CoreFeaturesSection } from './CoreFeaturesSection';
// Phase 1.6: below-fold sections load away from first paint —
// mounted when they approach the viewport (800px margin), at
// idle, or immediately when their anchor is targeted, whichever
// comes first. The persistent wrapper keeps the section id (the
// mobile pill's IntersectionObserver target + anchor jumps) and
// reserves approximate height so mounting never shifts layout.
const SplitSimulator = React.lazy(() =>
  import('./SplitSimulator').then((m) => ({ default: m.SplitSimulator })),
);
const PricingPackages = React.lazy(() =>
  import('./PricingPackages').then((m) => ({ default: m.PricingPackages })),
);
const FaqSection = React.lazy(() =>
  import('./FaqSection').then((m) => ({ default: m.FaqSection })),
);
const Footer = React.lazy(() =>
  import('./Footer').then((m) => ({ default: m.Footer })),
);

const LazyBelowFold: React.FC<{
  id?: string;
  placeholderClassName: string;
  children: React.ReactNode;
}> = ({ id, placeholderClassName, children }) => {
  const [mounted, setMounted] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (mounted) return;
    const mount = () => setMounted(true);
    if (id && window.location.hash === `#${id}`) {
      mount();
      return;
    }
    const onHash = () => {
      if (id && window.location.hash === `#${id}`) mount();
    };
    window.addEventListener('hashchange', onHash);
    let observer: IntersectionObserver | null = null;
    if (wrapRef.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) mount();
        },
        { rootMargin: '800px 0px' },
      );
      observer.observe(wrapRef.current);
    } else {
      mount();
    }
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | undefined;
    let timeoutId: number | undefined;
    if (idleWindow.requestIdleCallback) {
      idleId = idleWindow.requestIdleCallback(mount, { timeout: 2500 });
    } else {
      timeoutId = window.setTimeout(mount, 1200);
    }
    return () => {
      window.removeEventListener('hashchange', onHash);
      observer?.disconnect();
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [mounted, id]);
  return (
    <div ref={wrapRef} id={id} className={id ? 'scroll-mt-28' : undefined}>
      {mounted ? (
        <Suspense
          fallback={<div aria-hidden="true" className={placeholderClassName} />}
        >
          {children}
        </Suspense>
      ) : (
        <div aria-hidden="true" className={placeholderClassName} />
      )}
    </div>
  );
};
import { Hammer, ArrowLeft, Grid, Check } from 'lucide-react';
import type { TemplateId } from '../types';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { SketchBadge } from './ui/SketchBadge';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { DraftingScrollEngine } from './motion/DraftingScrollEngine';
import { BlueprintCanvasParallax } from './motion/BlueprintCanvasParallax';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
// Mobile scroll companions are scroll-triggered (pill after 160px,
// back-to-top after 500px, spine in the below-fold steps section),
// so they lazy-load off the home first-paint chunk. PricingPackages
// (already lazy) shares the same chunk for its spine.
const MobileSectionPill = React.lazy(() =>
  import('./motion/MobileScrollExperience').then((m) => ({
    default: m.MobileSectionPill,
  })),
);
const MobileBackToTop = React.lazy(() =>
  import('./motion/MobileScrollExperience').then((m) => ({
    default: m.MobileBackToTop,
  })),
);
const BlueprintSectionSpine = React.lazy(() =>
  import('./motion/MobileScrollExperience').then((m) => ({
    default: m.BlueprintSectionSpine,
  })),
);

// Mascot support chat: light launcher shell streams in after first
// paint; the full widget chunk loads on launcher click (Phase 1.6).
const SupportLauncher = React.lazy(() =>
  import('./support/SupportLauncher').then((m) => ({ default: m.SupportLauncher })),
);

interface LandingPageProps {
  isDarkMode: boolean;
  isAdminAuthenticated: boolean;
  /** Reset plan/features/store, then open the order modal (pro). */
  onOpenOrder: () => void;
  onOpenOrderWithPlan: (plan: 'standard' | 'pro' | 'custom') => void;
  openFullStudio: () => void;
  openStudioWithTemplate: (templateId: TemplateId) => void;
  openTemplatesShowcase: () => void;
  openOwnerAdmin: () => void;
  openMerchantPortal: (subdomain?: string) => void;
  openTenantLiveStore: (subdomain?: string) => void;
  toggleDarkMode: () => void;
  onSelectBottomTab: (tab: BottomNavTabId) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  isDarkMode,
  isAdminAuthenticated,
  onOpenOrder,
  onOpenOrderWithPlan: handleOpenOrderWithPlan,
  openFullStudio,
  openStudioWithTemplate,
  openTemplatesShowcase,
  openOwnerAdmin,
  openMerchantPortal,
  openTenantLiveStore,
  toggleDarkMode,
  onSelectBottomTab: handleSelectBottomTab,
}) => {
  const { t, lang } = useLanguage();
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
      } font-body selection:bg-[#C2410C] selection:text-white antialiased`}
    >
      {/* Navbar with Dark Mode & Portal links */}
      <Navbar
        onOpenOrderModal={onOpenOrder}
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
      <Suspense fallback={null}>
        <MobileSectionPill rtl={lang === 'ar'} />
        <MobileBackToTop />
      </Suspense>

      {/* Main Content Sections */}
      <main>
        {/* Section: Hero Doodle & Problem/Solution */}
        <HeroSection
          onOpenOrderModal={onOpenOrder}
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
          <Suspense fallback={null}>
            <BlueprintSectionSpine />
          </Suspense>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-10">
              <SketchBadge variant="accent" className="-rotate-1 mb-2">{t('app.015')}</SketchBadge>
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
                  <span className="w-9 h-9 rounded-full bg-[#C2410C] text-white dark:bg-[#D9722B] dark:text-[#0F0F0F] flex items-center justify-center font-black text-sm">
                    1
                  </span>
                  <SketchBadge variant="subtle" size="compact">{t('app.017')}</SketchBadge>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.018')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.019')}</p>
                <div className="text-[11px] font-bold text-[#C2410C] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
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
                  <span className="w-9 h-9 rounded-full bg-[#C2410C] text-white dark:bg-[#D9722B] dark:text-[#0F0F0F] flex items-center justify-center font-black text-sm">
                    2
                  </span>
                  <SketchBadge variant="subtle" size="compact">{t('app.021')}</SketchBadge>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.022')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.023')}</p>
                <div className="text-[11px] font-bold text-[#C2410C] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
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
                  <span className="w-9 h-9 rounded-full bg-[#C2410C] text-white dark:bg-[#D9722B] dark:text-[#0F0F0F] flex items-center justify-center font-black text-sm">
                    3
                  </span>
                  <SketchBadge variant="subtle" size="compact">{t('app.025')}</SketchBadge>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.026')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.027')}</p>
                <div className="text-[11px] font-bold text-[#C2410C] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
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
                <Hammer className="w-5 h-5 text-[#C2410C] dark:text-[#E88B4D]" />
                <span>{t('app.030')}</span>
              </SketchButton>
            </div>
          </div>
        </section>

        {/* Section: Split-Page Simulator (Before & After) */}
        <LazyBelowFold
          id="split-simulator"
          placeholderClassName="min-h-[980px] lg:min-h-[820px]"
        >
          <DraftingSheetReveal>
            <SplitSimulator />
          </DraftingSheetReveal>
        </LazyBelowFold>

        {/* Section: Official 3 Pricing Packages */}
        <LazyBelowFold
          id="pricing-plans"
          placeholderClassName="min-h-[1680px] lg:min-h-[940px]"
        >
          <PricingPackages onSelectPlan={handleOpenOrderWithPlan} />
        </LazyBelowFold>

        {/* Section: Live Mini Store Simulator */}


        {/* FAQs */}
        <LazyBelowFold placeholderClassName="min-h-[720px] lg:min-h-[620px]">
          <FaqSection />
        </LazyBelowFold>
      </main>
      </MotionConfig>
      </LazyMotion>

      {/* Footer */}
      <LazyBelowFold placeholderClassName="min-h-[520px] md:min-h-[420px]">
        <Footer
          onOpenOrderModal={onOpenOrder}
          onOpenStudio={openFullStudio}
        />
      </LazyBelowFold>

      {/* Item 10 — floating bottom nav (all screen sizes, Item E);
          replaces the old dark pill dock that used to render inside
          HeroSection. */}
      <FloatingBottomNav activeTab="home" onSelectTab={handleSelectBottomTab} />

      {/* M7 mascot support chat (light launcher shell; widget on click). */}
      <Suspense fallback={null}>
        <SupportLauncher />
      </Suspense>

      {/* Page scrollbar (right-edge progress thumb). */}
      <Suspense fallback={null}>
        <PageScrollBar />
      </Suspense>
    </div>
  );
};
