import React from 'react';
import '../platform.css';
import { ArrowRight, ScrollText } from 'lucide-react';
import { useLanguage } from '../i18n';

interface TermsPageProps {
  onBackToHome: () => void;
  isDarkMode: boolean;
}

interface TermsSection {
  titleAr: string;
  bodyAr: string;
  titleEn: string;
  bodyEn: string;
}

const SECTIONS: TermsSection[] = [
  {
    titleAr: 'طبيعة الخدمة',
    bodyAr:
      'Sketch Order منصة بتجهّز للبائعين على السوشيال ميديا متجراً إلكترونياً برابط خاص ولوحة تحكم لاستقبال الطلبات وإدارتها، حسب الباقة المختارة والقالب المتفق عليه وقت الطلب.',
    titleEn: 'Nature of the service',
    bodyEn:
      'Sketch Order prepares an online storefront with its own link and a control panel for receiving and managing orders, according to the plan and template chosen at checkout.',
  },
  {
    titleAr: 'الطلب والدفع والتفعيل',
    bodyAr:
      'الدفع بيتم بالتحويل عبر InstaPay أو Vodafone Cash مع رفع صورة إيصال التحويل وقت الطلب. الطلب بيتراجع يدوياً، والمتجر بيتفعّل بعد التأكد من وصول التحويل واكتمال البيانات. لو التحويل ما اتأكدش أو البيانات ناقصة، ممكن نطلب استكمالها أو نرفض الطلب مع توضيح السبب.',
    titleEn: 'Orders, payment and activation',
    bodyEn:
      'Payment is made by transfer via InstaPay or Vodafone Cash, with a transfer receipt uploaded at checkout. Orders are reviewed manually and the store is activated after the transfer and the order details are verified. If the transfer cannot be confirmed or details are incomplete, we may ask for completion or reject the order with a stated reason.',
  },
  {
    titleAr: 'مسؤولية صاحب المتجر',
    bodyAr:
      'صاحب المتجر مسؤول بالكامل عن منتجاته وأسعاره وصوره ووصفه وسياسات الشحن والاستبدال والاسترجاع اللي بيعلنها لعملائه، وعن تنفيذ الطلبات اللي بتوصله عبر متجره والتعامل مع عملائه. Sketch Order بتوفّر المتجر ولوحة التحكم، ومش طرف في عملية البيع بين صاحب المتجر وعميله.',
    titleEn: 'Merchant responsibility',
    bodyEn:
      'The store owner is fully responsible for their products, prices, images, descriptions, and the shipping/exchange/return policies they publish to their customers, as well as fulfilling orders received through the store. Sketch Order provides the storefront and panel and is not a party to the sale between the merchant and their customer.',
  },
  {
    titleAr: 'الاستخدام الممنوع وإيقاف المتجر',
    bodyAr:
      'ممنوع استخدام المتجر في بيع منتجات محظورة قانوناً، أو الاحتيال، أو بيع منتجات مقلدة على إنها أصلية، أو انتهاك حقوق الغير، أو إرسال رسائل مزعجة. لو وصلنا بلاغ مخالفة واتأكدنا منه، أو ظهر استخدام مخالف للشروط دي، يحق لنا إيقاف المتجر مؤقتاً أو نهائياً لحد ما تتضح الصورة، مع إمكانية إعادة التفعيل بعد مراجعة الحالة.',
    titleEn: 'Prohibited use and store suspension',
    bodyEn:
      'Stores must not be used to sell legally prohibited goods, commit fraud, pass counterfeit goods as original, infringe third-party rights, or send spam. If an abuse report is verified, or use violating these terms is found, we may suspend the store temporarily or permanently pending review, with reactivation possible after the case is reviewed.',
  },
  {
    titleAr: 'البلاغات',
    bodyAr:
      'أي زائر يقدر يبلّغ عن مخالفة في متجر من رابط «إبلاغ عن مخالفة» أسفل صفحة المتجر. البلاغات بتتراجع يدوياً، وبيانات المُبلِّغ مش بتظهر لصاحب المتجر.',
    titleEn: 'Abuse reports',
    bodyEn:
      'Any visitor can report a violation through the “Report abuse” link at the bottom of a store page. Reports are reviewed manually and reporter details are never shown to the store owner.',
  },
  {
    titleAr: 'القوالب والمحتوى',
    bodyAr:
      'القالب المختار بيُستخدم داخل متجرك على المنصة. الصور والنصوص اللي بترفعها بتفضل ملكك، وإنت مسؤول إن ليك حق استخدامها. ممنوع نسخ قوالب المنصة أو إعادة بيعها كمنتج مستقل.',
    titleEn: 'Templates and content',
    bodyEn:
      'The chosen template is used within your store on the platform. Images and text you upload remain yours, and you are responsible for having the right to use them. Copying platform templates or reselling them as a standalone product is not allowed.',
  },
  {
    titleAr: 'التوافر والتعديلات',
    bodyAr:
      'بنحاول نخلي الخدمة متاحة باستمرار، لكن ممكن تحصل فترات صيانة أو أعطال خارجة عن إرادتنا. ممكن نحدّث الشروط دي من وقت للتاني، والنسخة المنشورة هنا هي المعتمدة، واستمرار استخدامك للخدمة بعد التحديث معناه موافقتك عليها.',
    titleEn: 'Availability and changes',
    bodyEn:
      'We aim to keep the service continuously available, but maintenance windows or faults beyond our control may occur. These terms may be updated from time to time; the version published here applies, and continued use after an update means you accept it.',
  },
  {
    titleAr: 'التواصل',
    bodyAr:
      'لأي استفسار عن الشروط دي أو عن طلبك، كلّمنا على sketchorder.eg@gmail.com أو عبر واتساب المنصة أو محادثة الدعم داخل الموقع.',
    titleEn: 'Contact',
    bodyEn:
      'For questions about these terms or your order, contact us at sketchorder.eg@gmail.com, via the platform WhatsApp, or through the in-site support chat.',
  },
];

/**
 * الشروط والأحكام — صفحة عامة على الرابط #/terms.
 * العميل بيأكد موافقته عليها بcheckbox إجباري وقت إتمام طلب
 * شراء المتجر، ووقت الموافقة بيتسجل في
 * website_orders.terms_accepted_at.
 */
export const TermsPage: React.FC<TermsPageProps> = ({
  onBackToHome,
  isDarkMode,
}) => {
  const { t, lang } = useLanguage();
  const isAr = lang === 'ar';

  const sectionTitle = 'text-lg font-black mb-2';
  const sectionText = 'text-sm font-bold leading-relaxed opacity-80';
  return (
    <div
      className={`min-h-screen font-sans antialiased ${
        isDarkMode ? 'bg-[#111111] text-white' : 'bg-[#FAF8F5] text-[#0F0F0F]'
      }`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <button
          onClick={onBackToHome}
          className="flex items-center gap-1.5 text-sm font-black mb-6 px-3 py-2 rounded-xl border-2 border-[#0F0F0F] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <ArrowRight className="w-4 h-4" />{t('studio.080')}</button>

        <div className="flex items-center gap-3 mb-2">
          <ScrollText className="w-8 h-8 text-[#D9722B]" />
          <h1 className="text-2xl sm:text-3xl font-black">
            {isAr ? 'الشروط والأحكام' : 'Terms & Conditions'}
          </h1>
        </div>
        <p className="text-xs font-bold opacity-60 mb-8">
          {isAr
            ? 'آخر تحديث: 16 ديسمبر 2026 — باستخدامك Sketch Order أو طلب متجر منها، إنت موافق على الشروط دي.'
            : 'Last updated: 16 December 2026 — by using Sketch Order or ordering a store, you agree to these terms.'}
        </p>

        <div className="space-y-7">
          {SECTIONS.map((section) => (
            <section key={section.titleEn}>
              <h2 className={sectionTitle}>
                {isAr ? section.titleAr : section.titleEn}
              </h2>
              <p className={sectionText}>
                {isAr ? section.bodyAr : section.bodyEn}
              </p>
            </section>
          ))}
        </div>

        <p className="mt-10 text-xs font-bold opacity-60">
          <a href="#/privacy" className="underline underline-offset-2">
            {isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}
          </a>
        </p>
      </div>
    </div>
  );
};
