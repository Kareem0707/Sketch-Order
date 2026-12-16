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
import React, { Suspense } from 'react';
import { Navbar } from './Navbar';
import { HeroSection } from './HeroSection';
import { FloatingBottomNav, type BottomNavTabId } from './FloatingBottomNav';
import { PageScrollBar } from './ScrollBar';
import { SplitSimulator } from './SplitSimulator';
import { PricingPackages } from './PricingPackages';
import { FaqSection } from './FaqSection';
import { CoreFeaturesSection } from './CoreFeaturesSection';
import { Footer } from './Footer';
import { Hammer, ArrowLeft, Grid, Check } from 'lucide-react';
import type { TemplateId } from '../types';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { SketchBadge } from './ui/SketchBadge';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { DraftingScrollEngine } from './motion/DraftingScrollEngine';
import { BlueprintCanvasParallax } from './motion/BlueprintCanvasParallax';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
import {
  BlueprintSectionSpine,
  MobileBackToTop,
  MobileSectionPill,
} from './motion/MobileScrollExperience';

// Mascot support chat: lazy (capsule streams in after first paint;
// the panel code never blocks the landing chunk).
const SupportChatWidget = React.lazy(() =>
  import('./support/SupportChatWidget').then((m) => ({ default: m.SupportChatWidget })),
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
      } font-body selection:bg-[#D9722B] selection:text-white antialiased`}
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
      <MobileSectionPill rtl={lang === 'ar'} />
      <MobileBackToTop />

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
          <BlueprintSectionSpine />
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
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black text-sm">
                    1
                  </span>
                  <SketchBadge variant="subtle" size="compact">{t('app.017')}</SketchBadge>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.018')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.019')}</p>
                <div className="text-[11px] font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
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
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black text-sm">
                    2
                  </span>
                  <SketchBadge variant="subtle" size="compact">{t('app.021')}</SketchBadge>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.022')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.023')}</p>
                <div className="text-[11px] font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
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
                  <span className="w-9 h-9 rounded-full bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white flex items-center justify-center font-black text-sm">
                    3
                  </span>
                  <SketchBadge variant="subtle" size="compact">{t('app.025')}</SketchBadge>
                </div>
                <h3 className="text-lg font-black font-heading">{t('app.026')}</h3>
                <p className="text-xs font-bold opacity-80 leading-relaxed">{t('app.027')}</p>
                <div className="text-[11px] font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 p-1.5 rounded-md border border-[#D9722B]/30">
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
        onOpenOrderModal={onOpenOrder}
        onOpenStudio={openFullStudio}
      />

      {/* Item 10 — floating bottom nav (all screen sizes, Item E);
          replaces the old dark pill dock that used to render inside
          HeroSection. */}
      <FloatingBottomNav activeTab="home" onSelectTab={handleSelectBottomTab} />

      {/* M7 mascot support chat (capsule/orb + panel). */}
      <Suspense fallback={null}>
        <SupportChatWidget />
      </Suspense>

      {/* Page scrollbar (right-edge progress thumb). */}
      <PageScrollBar />
    </div>
  );
};
