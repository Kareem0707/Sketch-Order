import React from 'react';
import { ArrowUp, Hammer, ShieldCheck, CheckCircle2, Zap } from 'lucide-react';
import { HandDrawnDivider } from './common/HandDrawnDivider';
import { playClick } from '../utils/soundEffects';
import logoImg from '../assets/sketch-order-logo.png';
import { useLanguage } from '../i18n';

interface FooterProps {
  onOpenOrderModal: () => void;
  onOpenStudio: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  onOpenStudio,
}) => {
  const { t } = useLanguage();

  const scrollToTop = () => {
    playClick();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-white dark:bg-[#111111] border-t-3 border-[#0F0F0F] dark:border-[#262626] pt-12 pb-32 paper-grid text-[#0F0F0F] dark:text-white select-none transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Main Footer Grid: two columns even on mobile — text right, sections left */}
        <div className="grid grid-cols-2 md:grid-cols-12 gap-4 md:gap-8 items-start mb-8 md:mb-12">

          {/* Brand Info & Mission (right column) */}
          <div className="col-span-1 md:col-span-7 space-y-3 md:space-y-4">
            <img src={logoImg} alt="SKETCH ORDER" className="h-8 sm:h-9 object-contain dark:invert" />

            <p className="text-xs sm:text-sm font-bold text-[#0F0F0F]/80 dark:text-slate-300 max-w-sm leading-relaxed">{t('footer.002')}</p>

            <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-[#0F0F0F] dark:text-slate-300">
              <span className="flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t('footer.003')}</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('footer.004')}</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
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
                <a href="#pricing-plans" className="hover:underline text-[#D9722B] dark:text-[#E88B4D] font-black">{t('footer.009')}</a>
              </li>
              <li>
                <a href="#store-playground" className="hover:underline">{t('footer.010')}</a>
              </li>
              <li>
                <button
                  onClick={() => {
                    playClick();
                    onOpenStudio();
                  }}
                  className="hover:underline text-right font-black flex items-center gap-1.5 mt-1 text-[#D9722B] dark:text-[#E88B4D]"
                >
                  <Hammer className="w-3.5 h-3.5 text-[#D9722B] dark:text-[#E88B4D]" />
                  <span>{t('footer.011')}</span>
                </button>
              </li>
            </ul>
          </div>

        </div>

        <HandDrawnDivider variant="pencil" height={4} className="my-6 opacity-30" />

        {/* Bottom Bar: Copyright & Back to Top */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-bold text-[#0F0F0F]/70 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {t('footer.014', { year: new Date().getFullYear() })}
            </span>
            <a href="#/privacy" className="underline underline-offset-2 hover:text-[#D9722B] transition-colors">{t('footer.012')}</a>
          </div>

          <button
            onClick={scrollToTop}
            className="flex items-center gap-1.5 p-2 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-pill bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white hover:bg-neutral-100 dark:hover:bg-[#262626] transition-all font-mono"
            title={t('footer.001')}
          >
            <span>{t('footer.013')}</span>
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        </div>

      </div>
    </footer>
  );
};
