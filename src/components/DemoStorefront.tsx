// ---------------------------------------------------------------------------
// Demo storefront (Phase 5 Module 5B) — the #/demo/:templateSlug route and
// the #/store/:slug template fallback.
//
// Renders the SAME interactive runtime as the Module 4 preview modal:
// TemplateLiveStorefront (interactive) inside the local StoreCartProvider,
// with the QuickViewDrawer + CartCheckoutSheet + demo toast. The checkout
// is the modal's simulation — it NEVER writes to Supabase, never sends
// EmailJS, never charges anyone; submitting shows
// 'محاكاة طلب تجريبي ناجحة ✓' and clears the local cart only (see
// DemoStoreContext — this file imports nothing from storePersistence /
// supabase / emailjs; keep it that way).
//
// Full-viewport shell: the sleek preview bar is a fixed-height strip at
// the top and the storefront scrolls in the flex-1 container below it,
// so the storefront's own sticky header parks exactly under the bar
// instead of sliding underneath it.
// ---------------------------------------------------------------------------

import React from 'react';
import { ArrowLeft, Hammer } from 'lucide-react';
import type { StudioTemplateMeta } from './studioData';
import {
  formatTemplateDisplayTitle,
  templateCardTheme,
  TemplateLiveStorefront,
} from './templateCardComposition';
import { StoreCartProvider, useDemoStore } from './storefront/DemoStoreContext';
import { QuickViewDrawer } from './storefront/QuickViewDrawer';
import { CartCheckoutSheet } from './storefront/CartCheckoutSheet';
import { useLanguage } from '../i18n';
import { playClick } from '../utils/soundEffects';
import type { TemplateId } from '../types';

interface DemoStorefrontProps {
  template: StudioTemplateMeta;
  onEditInStudio: (templateId: TemplateId) => void;
  onOwnTemplate: (templateId: TemplateId) => void;
}

/** Demo toast — same markup/copy as the preview modal's (Module 4). */
const DemoToast: React.FC = () => {
  const demo = useDemoStore();
  if (!demo?.toast) return null;
  return (
    <div
      role="status"
      className="absolute bottom-5 left-1/2 z-[95] -translate-x-1/2 rounded-full bg-[#16A34A] px-5 py-3 text-sm font-black whitespace-nowrap text-white shadow-2xl"
      data-demo-toast
    >
      {demo.toast}
    </div>
  );
};

export const DemoStorefront: React.FC<DemoStorefrontProps> = ({
  template,
  onEditInStudio,
  onOwnTemplate,
}) => {
  const { t, lang } = useLanguage();
  const theme = templateCardTheme(template);
  const title = formatTemplateDisplayTitle(template.name, template.nameEn);
  return (
    <StoreCartProvider theme={theme}>
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="relative flex h-dvh flex-col overflow-hidden bg-white font-body text-[#0F0F0F]"
      >
        {/* Floating top preview bar — always dark charcoal so it reads as
            platform chrome, never part of the template's own palette. */}
        <div
          data-demo-preview-bar
          className="flex h-12 shrink-0 items-center gap-2 border-b border-white/10 bg-[#141517] px-3 text-white sm:gap-3 sm:px-4"
        >
          <p className="min-w-0 flex-1 truncate text-xs font-black sm:text-sm">
            <span className="hidden sm:inline">{t('demo.001', { name: title })}</span>
            <span className="sm:hidden">{t('demo.008', { name: title })}</span>
          </p>
          <button
            type="button"
            data-demo-edit-studio
            onClick={() => {
              playClick();
              onEditInStudio(template.id);
            }}
            className="fx-btn flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 px-3 py-1.5 text-xs font-black whitespace-nowrap text-white transition-colors hover:border-white/60 active:scale-95"
          >
            <Hammer className="h-3.5 w-3.5" />
            <span>{t('demo.002')}</span>
          </button>
          <button
            type="button"
            data-demo-own-template
            onClick={() => {
              playClick();
              onOwnTemplate(template.id);
            }}
            className="fx-btn flex shrink-0 items-center gap-1.5 rounded-full bg-[#F97316] px-3 py-1.5 text-xs font-black whitespace-nowrap text-white transition-colors hover:bg-[#EA580C] active:scale-95"
          >
            <span>{t('demo.003')}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>

        {/* The interactive storefront scrolls in this container; its own
            sticky header sticks at the top of THIS box, right under the
            preview bar. */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TemplateLiveStorefront template={template} interactive />
        </div>

        <QuickViewDrawer />
        <CartCheckoutSheet />
        <DemoToast />
      </div>
    </StoreCartProvider>
  );
};
