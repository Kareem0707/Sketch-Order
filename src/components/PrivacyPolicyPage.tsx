import React from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';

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
  const sectionTitle = 'text-lg font-black mb-2';
  const sectionText = 'text-sm font-bold leading-relaxed opacity-80';
  return (
    <div
      className={`min-h-screen font-sans antialiased ${
        isDarkMode ? 'bg-[#141416] text-white' : 'bg-[#FAF8F5] text-[#0F0F0F]'
      }`}
      dir="rtl"
    >
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <button
          onClick={onBackToHome}
          className="flex items-center gap-1.5 text-sm font-black mb-6 px-3 py-2 rounded-xl border-2 border-[#0F0F0F] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-neutral-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
          الرجوع للرئيسية
        </button>

        <div className="flex items-center gap-3 mb-2">
          <ShieldCheck className="w-8 h-8 text-[#D9722B]" />
          <h1 className="text-2xl sm:text-3xl font-black">سياسة الخصوصية</h1>
        </div>
        <p className="text-xs font-bold opacity-60 mb-8">
          سكتش أوردر (Sketch Order) — آخر تحديث: 1 ديسمبر 2026
        </p>

        <div className="space-y-7">
          <section>
            <h2 className={sectionTitle}>البيانات التي نجمعها</h2>
            <p className={sectionText}>
              عند طلب متجر من سكتش أوردر نجمع: الاسم، البريد الإلكتروني، رقم الواتساب،
              وتفاصيل المتجر (اسم العلامة التجارية، النطاق الفرعي، والمنتجات). وعند الدفع
              عبر إنستا باي نطلب صورة إيصال التحويل. وعند تسجيل الدخول بحساب جوجل نجمع
              الاسم والبريد الإلكتروني والصورة من حساب جوجل الخاص بك.
            </p>
          </section>

          <section>
            <h2 className={sectionTitle}>كيف نستخدم بياناتك</h2>
            <p className={sectionText}>
              نستخدم بياناتك لمعالجة طلبك، وإنشاء متجرك وتفعيله، وإرسال إيميل تأكيد
              برابط متجرك، وإشعارك بحالة الطلب عبر الواتساب، والرد على استفساراتك
              وتقديم الدعم الفني. لا نبيع بياناتك ولا نشاركها مع أي طرف لأغراض إعلانية.
            </p>
          </section>

          <section>
            <h2 className={sectionTitle}>الخدمات الخارجية</h2>
            <p className={sectionText}>
              نستخدم خدمات خارجية لتشغيل المنصة: Supabase لقاعدة البيانات وتخزين
              الملفات، وVercel لاستضافة الموقع، وEmailJS وGmail لإرسال الإيميلات،
              وGoogle لتسجيل الدخول. هذه الخدمات تعالج بياناتك وفق سياسات الخصوصية
              الخاصة بها.
            </p>
          </section>

          <section>
            <h2 className={sectionTitle}>التخزين المحلي على جهازك</h2>
            <p className={sectionText}>
              نحفظ مسودة تصميم متجرك وجلسة تسجيل الدخول في التخزين المحلي لمتصفحك
              فقط، ويمكنك مسحها في أي وقت من إعدادات المتصفح.
            </p>
          </section>

          <section>
            <h2 className={sectionTitle}>أمان بياناتك</h2>
            <p className={sectionText}>
              الوصول إلى لوحة الأدمن مقيّد بصاحب المنصة فقط، وصور إيصالات الدفع
              مخزّنة في مساحة خاصة لا يصل إليها إلا الأدمن. مع ذلك لا توجد وسيلة
              نقل أو تخزين عبر الإنترنت آمنة بنسبة 100%.
            </p>
          </section>

          <section>
            <h2 className={sectionTitle}>حقوقك</h2>
            <p className={sectionText}>
              يمكنك في أي وقت طلب نسخة من بياناتك أو تصحيحها أو حذفها، وذلك
              بالتواصل معنا على البريد الإلكتروني أدناه، وسنرد على طلبك في أقرب وقت.
            </p>
          </section>

          <section>
            <h2 className={sectionTitle}>تواصل معنا</h2>
            <p className={sectionText}>
              لأي سؤال عن هذه السياسة راسلنا على: karimo07zsc@gmail.com
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
