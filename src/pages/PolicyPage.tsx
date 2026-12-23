// UX24: /shipping + /returns — bilingual policy pages. Honest
// scope: Sketch Order sells storefronts; each merchant sets and
// publishes their own shipping/return terms inside their store.
// These pages explain that split and how a shopper finds the
// merchant's actual terms — they never invent a merchant policy.
import React from 'react';
import '../platform.css';
import { ArrowRight, RotateCcw, Truck } from 'lucide-react';
import { useLanguage } from '../i18n';

interface Section { titleAr: string; bodyAr: string; titleEn: string; bodyEn: string }

const SHIPPING: Section[] = [
  {
    titleAr: 'مين المسؤول عن الشحن؟',
    bodyAr: 'Sketch Order بتوفر للبائع متجرًا إلكترونيًا برابط خاص ولوحة تحكم لاستقبال الطلبات. تنفيذ الشحن نفسه — شركة الشحن، مدة التوصيل، ورسومه — مسؤولية صاحب المتجر اللي اشتريت منه، وهو اللي بيحددها وينشرها داخل متجره.',
    titleEn: 'Who is responsible for shipping?',
    bodyEn: 'Sketch Order provides the seller with an online storefront and an order panel. Shipping itself — the carrier, delivery time, and fees — is the responsibility of the store owner you bought from, who sets and publishes those terms inside their store.',
  },
  {
    titleAr: 'رسوم الشحن ومدته',
    bodyAr: 'رسوم الشحن بتظهر لك قبل تأكيد الطلب داخل صفحة إتمام الطلب في المتجر، وبتختلف حسب المحافظة وسياسة كل متجر. لو الرسوم أو المدة مش واضحين، اسأل صاحب المتجر على واتساب قبل ما تأكد الطلب.',
    titleEn: 'Shipping fees and timing',
    bodyEn: 'The shipping fee is shown before you confirm your order, on the store checkout page, and varies by governorate and by each store\u2019s policy. If the fee or timing is unclear, ask the store owner on WhatsApp before confirming.',
  },
  {
    titleAr: 'متابعة طلبك',
    bodyAr: 'بعد تأكيد الطلب بيوصلك رقم طلب. تقدر تتابع حالته من صفحة تتبع الطلب على المنصة برقم الطلب ورقم موبايلك، أو تتواصل مباشرة مع صاحب المتجر.',
    titleEn: 'Tracking your order',
    bodyEn: 'After confirming, you receive an order number. You can track its status on the platform order-tracking page with your order number and phone, or contact the store owner directly.',
  },
  {
    titleAr: 'مشكلة في التوصيل؟',
    bodyAr: 'لو الطلب اتأخر أو وصل ناقص أو تالف، تواصل الأول مع صاحب المتجر لأنه الطرف المنفذ للشحن. لو ما وصلتش لحل، كلمنا من محادثة الدعم داخل الموقع وهنراجع الحالة مع صاحب المتجر.',
    titleEn: 'A delivery problem?',
    bodyEn: 'If an order is late, incomplete, or damaged, contact the store owner first — they are the party fulfilling shipping. If that does not resolve it, message us through the in-site support chat and we will review the case with the store owner.',
  },
];

const RETURNS: Section[] = [
  {
    titleAr: 'مين المسؤول عن الاستبدال والاسترجاع؟',
    bodyAr: 'سياسة الاستبدال والاسترجاع بيحددها صاحب المتجر اللي اشتريت منه وبينشرها داخل متجره. Sketch Order بتوفر المتجر ولوحة الطلبات، ومش طرف في عملية البيع بين صاحب المتجر وعميله.',
    titleEn: 'Who is responsible for exchanges and returns?',
    bodyEn: 'The exchange and return policy is set by the store owner you bought from and published inside their store. Sketch Order provides the storefront and order panel and is not a party to the sale between the merchant and their customer.',
  },
  {
    titleAr: 'قبل ما تطلب',
    bodyAr: 'راجع سياسة الاستبدال والاسترجاع داخل المتجر قبل تأكيد الطلب، خصوصًا المدة المسموحة وحالة المنتج المطلوبة ومين بيتحمل رسوم الشحن في حالة الاسترجاع. لو السياسة مش معلنة، اسأل صاحب المتجر على واتساب وخد تأكيد واضح قبل الدفع.',
    titleEn: 'Before you order',
    bodyEn: 'Check the store\u2019s exchange/return policy before confirming — especially the allowed period, required product condition, and who covers return shipping. If no policy is published, ask the store owner on WhatsApp and get a clear confirmation before paying.',
  },
  {
    titleAr: 'إزاي تطلب استبدال أو استرجاع؟',
    bodyAr: 'تواصل مع صاحب المتجر برقم طلبك وسبب الاستبدال أو الاسترجاع، واتفق معاه على طريقة الإرجاع وموعدها. احتفظ بصورة إيصال التحويل ورقم الطلب لحد ما الموضوع يخلص.',
    titleEn: 'How do you request an exchange or return?',
    bodyEn: 'Contact the store owner with your order number and the reason, and agree on the return method and timing. Keep your transfer receipt and order number until the case is closed.',
  },
  {
    titleAr: 'لو صاحب المتجر ما ردش؟',
    bodyAr: 'لو ما وصلتش لرد أو لحل عادل، كلمنا من محادثة الدعم داخل الموقع برقم الطلب وتفاصيل المشكلة، وهنراجع الحالة مع صاحب المتجر. وفي حالة وجود مخالفة، تقدر تبلّغ من رابط «إبلاغ عن مخالفة» أسفل صفحة المتجر.',
    titleEn: 'If the store owner does not respond?',
    bodyEn: 'If you get no response or no fair resolution, message us through the in-site support chat with your order number and the details, and we will review the case with the store owner. For violations, use the “Report abuse” link at the bottom of the store page.',
  },
];

export const PolicyPage: React.FC<{
  kind: 'shipping' | 'returns';
  onBackToHome: () => void;
  isDarkMode: boolean;
}> = ({ kind, onBackToHome, isDarkMode }) => {
  const { lang } = useLanguage();
  const isAr = lang === 'ar';
  const sections = kind === 'shipping' ? SHIPPING : RETURNS;
  const Icon = kind === 'shipping' ? Truck : RotateCcw;
  const title = kind === 'shipping'
    ? (isAr ? 'الشحن والتوصيل' : 'Shipping & Delivery')
    : (isAr ? 'الاستبدال والاسترجاع' : 'Exchanges & Returns');
  return (
    <div
      className={`min-h-screen font-sans antialiased ${isDarkMode ? 'bg-[#111111] text-white' : 'bg-[#FAF8F5] text-[#0F0F0F]'}`}
      dir={isAr ? 'rtl' : 'ltr'}
      data-policy-page={kind}
    >
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <button
          onClick={onBackToHome}
          className="mb-6 flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-[#0F0F0F] bg-white px-3 py-2 text-sm font-black transition-colors hover:bg-neutral-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
        >
          <ArrowRight className={`h-4 w-4 ${isAr ? '' : 'rotate-180'}`} />
          {isAr ? 'رجوع' : 'Back'}
        </button>
        <div className="mb-2 flex items-center gap-3">
          <Icon className="h-8 w-8 text-[#C2410C] dark:text-[#FB923C]" />
          <h1 className="text-2xl font-black sm:text-3xl">{title}</h1>
        </div>
        <p className="mb-8 text-xs font-bold opacity-60">
          {isAr ? 'آخر تحديث: 24 ديسمبر 2026' : 'Last updated: 24 December 2026'}
        </p>
        <div className="space-y-7">
          {sections.map((section) => (
            <section key={section.titleEn}>
              <h2 className="mb-2 text-lg font-black">{isAr ? section.titleAr : section.titleEn}</h2>
              <p className="text-sm font-bold leading-relaxed opacity-80">{isAr ? section.bodyAr : section.bodyEn}</p>
            </section>
          ))}
        </div>
        <p className="mt-10 flex flex-wrap gap-x-4 gap-y-2 text-xs font-bold opacity-70">
          <a href="/shipping" className="underline underline-offset-2">{isAr ? 'الشحن والتوصيل' : 'Shipping & Delivery'}</a>
          <a href="/returns" className="underline underline-offset-2">{isAr ? 'الاستبدال والاسترجاع' : 'Exchanges & Returns'}</a>
          <a href="/terms" className="underline underline-offset-2">{isAr ? 'الشروط والأحكام' : 'Terms & Conditions'}</a>
          <a href="/privacy" className="underline underline-offset-2">{isAr ? 'سياسة الخصوصية' : 'Privacy Policy'}</a>
        </p>
      </div>
    </div>
  );
};
