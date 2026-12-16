import React from 'react';
import '../platform.css';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../i18n';

interface PrivacyPolicyPageProps {
  onBackToHome: () => void;
  isDarkMode: boolean;
}

/**
 * سياسة الخصوصية — صفحة عامة على الرابط #/privacy.
 * مطلوبة لنشر تطبيق OAuth في Google Cloud Console (حقل
 * "Application privacy policy link") حتى يعمل تسجيل دخول العملاء بجوجل.
 */
export const PrivacyPolicyPage: React.FC<PrivacyPolicyPageProps> = ({
  onBackToHome,
  isDarkMode,
}) => {
  const { t, lang } = useLanguage();

  const sectionTitle = 'text-lg font-black mb-2';
  const sectionText = 'text-sm font-bold leading-relaxed opacity-80';
  return (
    <div
      className={`min-h-screen font-sans antialiased ${
        isDarkMode ? 'bg-[#111111] text-white' : 'bg-[#FAF8F5] text-[#0F0F0F]'
      }`}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <button
          onClick={onBackToHome}
          className="flex items-center gap-1.5 text-sm font-black mb-6 px-3 py-2 rounded-xl border-2 border-[#0F0F0F] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <ArrowRight className="w-4 h-4" />{t('studio.080')}</button>

        <div className="flex items-center gap-3 mb-2">
          <ShieldCheck className="w-8 h-8 text-[#D9722B]" />
          <h1 className="text-2xl sm:text-3xl font-black">{t('footer.012')}</h1>
        </div>
        <p className="text-xs font-bold opacity-60 mb-8">{t('privacy.001')}</p>

        <div className="space-y-7">
          <section>
            <h2 className={sectionTitle}>{t('privacy.002')}</h2>
            <p className={sectionText}>{t('privacy.003')}</p>
          </section>

          <section>
            <h2 className={sectionTitle}>{t('privacy.004')}</h2>
            <p className={sectionText}>{t('privacy.005')}</p>
          </section>

          <section>
            <h2 className={sectionTitle}>{t('privacy.006')}</h2>
            <p className={sectionText}>{t('privacy.007')}</p>
          </section>

          <section>
            <h2 className={sectionTitle}>{t('privacy.008')}</h2>
            <p className={sectionText}>{t('privacy.009')}</p>
          </section>

          <section>
            <h2 className={sectionTitle}>{t('privacy.010')}</h2>
            <p className={sectionText}>{t('privacy.011')}</p>
          </section>

          <section>
            <h2 className={sectionTitle}>{t('privacy.012')}</h2>
            <p className={sectionText}>{t('privacy.013')}</p>
          </section>

          <section>
            <h2 className={sectionTitle}>{t('privacy.014')}</h2>
            <p className={sectionText}>{t('privacy.015')}</p>
          </section>
        </div>
      </div>
    </div>
  );
};
