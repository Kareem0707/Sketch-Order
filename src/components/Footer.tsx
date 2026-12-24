import React from 'react';
import { Hammer, ShieldCheck, CheckCircle2, Zap, MessageCircle } from 'lucide-react';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { playClick } from '../utils/soundEffects';
import logoImg from '../assets/sketch-order-logo.png';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';

interface FooterProps {
  onOpenOrderModal: () => void;
  onOpenStudio: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onOpenStudio,
}) => {
  const { t, lang } = useLanguage();


  // Module 6 — SINGLE-SOURCE bottom clearance: the footer carries ALL
  // of it (M4 2026-12-13: 96px mobile / 104px md+, + safe-area), so the copyright ends ~20px above the floating dock with zero dead void.
  // The old pb-32 here + pb-32 on the App root stacked to 256px of
  // blank. Do NOT add clearance anywhere else on this path (no root
  // padding, no spacer below the button). Phase 4's platform
  // signature-footer variant was never wired, so this clearance
  // assumes no seal.
  return (
    <footer className="relative z-10 w-full shrink-0 bg-white dark:bg-[#111111] border-t-3 border-[#0F0F0F] dark:border-[#262626] pt-8 md:pt-12 pb-[calc(96px+env(safe-area-inset-bottom))] md:pb-[calc(104px+env(safe-area-inset-bottom))] paper-grid text-[#0F0F0F] dark:text-white select-none transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Main Footer Grid: two columns even on mobile — text right, sections left */}
        <div className="grid grid-cols-2 md:grid-cols-12 gap-4 md:gap-8 items-start mb-8 md:mb-12">

          {/* Brand Info & Mission (right column) */}
          <div className="col-span-1 md:col-span-7 space-y-3 md:space-y-4">
            <img loading="lazy" decoding="async" src={logoImg} alt="SKETCH ORDER" className="h-8 sm:h-9 object-contain dark:invert" />

            <p className="text-xs sm:text-sm font-bold text-[#0F0F0F]/80 dark:text-slate-300 max-w-sm leading-relaxed">{t('footer.002')}</p>

            <a href="https://wa.me/201090678070" target="_blank" rel="noreferrer" data-whatsapp-contact className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-[#0F0F0F] bg-[#25D366] px-4 py-2 text-sm font-black text-[#0F0F0F] shadow-[3px_3px_0_#0F0F0F] transition-transform hover:-translate-y-0.5 dark:border-[#333333]">
              <MessageCircle className="h-5 w-5" strokeWidth={2} />
              <span>{lang === 'ar' ? 'كلمنا واتساب قبل ما تدفع' : 'Chat on WhatsApp before you pay'}</span>
            </a>

            <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-[#0F0F0F] dark:text-slate-300">
              <span className="flex items-center gap-1 text-[#C2410C] dark:text-[#E88B4D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t('footer.003')}</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 text-[#C2410C] dark:text-[#E88B4D]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('footer.004')}</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 text-[#C2410C] dark:text-[#E88B4D]">
                <Zap className="w-3.5 h-3.5" />
                <span>{t('footer.005')}</span>
              </span>
            </div>
          </div>

          {/* Quick Links (left column) */}
          <div className="col-span-1 md:col-span-5 space-y-2 md:space-y-3">
            <h4 className="text-sm sm:text-base font-black font-heading border-b-2 border-[#0F0F0F] dark:border-[#333333] pb-1 inline-block text-[#0F0F0F] dark:text-white">{t('footer.006')}</h4>
            <ul className="space-y-2 text-xs font-bold text-[#0F0F0F]/80 dark:text-slate-300">
              <li>
                <a href="#story-chaos" className="hover:underline">{t('footer.007')}</a>
              </li>
              <li>
                <a href="#split-simulator" className="hover:underline">{t('footer.008')}</a>
              </li>
              <li>
                <a href="#pricing-plans" className="hover:underline text-[#C2410C] dark:text-[#E88B4D] font-black">{t('footer.009')}</a>
              </li>
              <li>
                <a href="#store-playground" className="hover:underline">{t('footer.010')}</a>
              </li>
              <li>
                <SketchButton
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    playClick();
                    onOpenStudio();
                  }}
                  className="mt-2 w-full sm:w-auto"
                >
                  <Hammer className="w-3.5 h-3.5 shrink-0 text-[#C2410C]" />
                  <span>{t('footer.011')}</span>
                </SketchButton>
              </li>
            </ul>
          </div>

        </div>

        {/* Module 6: divider margin collapsed (was my-6) — the grid's
            own mb-8/md:mb-12 already spaces it from above. */}
        <HandDrawnDivider variant="pencil" height={4} className="my-0 opacity-30" />

        {/* Bottom Bar: copyright only — back-to-top is the floating
            circular MobileBackToTop button, no centered duplicate. */}
        <div className="flex items-center justify-center text-center gap-4 text-xs font-bold text-[#0F0F0F]/70 dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>
              {t('footer.014', { year: new Date().getFullYear() })}
            </span>
            <a href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-[#C2410C] transition-colors">{t('footer.012')}</a>
            <a href="/shipping" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-[#C2410C] transition-colors">{lang === 'ar' ? 'الشحن والتوصيل' : 'Shipping & Delivery'}</a>
            <a href="/returns" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-[#C2410C] transition-colors">{lang === 'ar' ? 'الاستبدال والاسترجاع' : 'Exchanges & Returns'}</a>
            <a href="#/terms" className="underline underline-offset-2 hover:text-[#C2410C] transition-colors">{lang === 'ar' ? 'الشروط والأحكام' : 'Terms & Conditions'}</a>
          </div>

        </div>

      </div>
    </footer>
  );
};
