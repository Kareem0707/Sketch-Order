// Sketch Order — «إبلاغ عن مخالفة» (Module 3, 2026-12-16).
// Storefront footer button (live stores only) opens this modal;
// the report goes to POST /api/stores/report-abuse (rate-limited,
// honeypot + Turnstile-guarded server-side) and lands in
// store_abuse_reports for admin triage. Reporter contact fields
// are optional and never shown to the merchant.
import React, { useRef, useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { AccessibleModal } from '../ui/AccessibleModal';
import { SketchSelect } from '../ui/SketchSelect';
import { useStoreLanguage } from './storeLanguage';
import { TurnstileWidget } from '../security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../../utils/turnstile-loader';

export const ABUSE_CATEGORY_OPTIONS = [
  { value: 'fraud', labelAr: 'احتيال / نصب', labelEn: 'Fraud / scam' },
  { value: 'counterfeit', labelAr: 'منتجات مقلدة', labelEn: 'Counterfeit goods' },
  { value: 'prohibited_goods', labelAr: 'منتجات محظورة', labelEn: 'Prohibited goods' },
  { value: 'harassment', labelAr: 'إساءة أو تحرش', labelEn: 'Harassment / abuse' },
  { value: 'spam', labelAr: 'رسائل مزعجة', labelEn: 'Spam' },
  { value: 'privacy', labelAr: 'انتهاك خصوصية', labelEn: 'Privacy violation' },
  { value: 'other', labelAr: 'مخالفة أخرى', labelEn: 'Other violation' },
] as const;

interface ReportAbuseModalProps {
  storeSlug: string;
  storeName: string;
  onClose: () => void;
}

export const ReportAbuseModal: React.FC<ReportAbuseModalProps> = ({
  storeSlug,
  storeName,
  onClose,
}) => {
  const { st, lang } = useStoreLanguage();
  const [category, setCategory] = useState<string>('fraud');
  const [details, setDetails] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  // Module 1 Turnstile (abuse_report).
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);

  const inputCls =
    'w-full px-3 py-2.5 text-sm font-bold rounded-xl border-2 border-black/15 dark:border-white/20 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white outline-none focus:border-[#D9722B] placeholder:font-normal placeholder:opacity-50';

  const submit = async () => {
    if (sending) return;
    if (details.trim().length < 10) {
      setError(st('اكتب تفاصيل المخالفة في 10 حروف على الأقل.'));
      return;
    }
    if (turnstileLocalBlock('abuse_report', turnstileTokenRef.current)) {
      setError(st(TURNSTILE_WAIT_AR));
      return;
    }
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/stores/report-abuse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subdomain: storeSlug,
          category,
          details: details.trim(),
          reporterName: reporterName.trim() || undefined,
          reporterEmail: reporterEmail.trim() || undefined,
          reporterPhone: reporterPhone.trim() || undefined,
          sk_hp_website: honeypot,
          turnstileToken: turnstileTokenRef.current ?? undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        messageAr?: string;
      } | null;
      if (!res.ok || data?.ok !== true) {
        setError(
          data?.messageAr ??
            st('حفظ البلاغ فشل — حاول تاني بعد شوية.'),
        );
        return;
      }
      setSent(true);
    } catch {
      setError(st('تعذّر إرسال البلاغ — اتأكد من الاتصال وحاول تاني.'));
    } finally {
      // Single-use token: fresh one for the next attempt.
      turnstileResetRef.current?.();
      setSending(false);
    }
  };

  return (
    <AccessibleModal
      label={st('إبلاغ عن مخالفة')}
      onClose={onClose}
      className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm p-4 flex justify-center overflow-y-auto overscroll-contain"
      panelClassName="max-w-md w-full m-auto bg-[#FAF8F5] dark:bg-zinc-950 border-2 border-black/70 dark:border-white/25 rounded-3xl p-5 text-zinc-900 dark:text-white shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3 mb-1">
        <h2 className="text-lg font-black flex items-center gap-2">
          <Flag className="w-5 h-5 text-[#D9722B]" aria-hidden="true" />
          {st('إبلاغ عن مخالفة')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={st('إغلاق')}
          className="p-1.5 rounded-lg border border-black/15 dark:border-white/20 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <p className="text-xs font-bold opacity-70 leading-relaxed mb-4">
        {st('بلّغنا عن أي مخالفة في متجر')} {storeName}
        {st(' — هنراجع البلاغ يدوياً، وبياناتك مش هتظهر لصاحب المتجر.')}
      </p>

      {sent ? (
        <div className="space-y-4">
          <p
            role="status"
            className="text-sm font-black p-3.5 rounded-xl border-2 border-emerald-600/50 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 leading-relaxed"
          >
            {st('وصلنا بلاغك — هنراجع المتجر ونتخذ الإجراء المناسب. شكراً ليك.')}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-[#D9722B] text-white text-sm font-black hover:bg-[#C2410C] transition-colors"
          >
            {st('تمام')}
          </button>
        </div>
      ) : (
        <div className="@container space-y-3">
          <div>
            <label className="block text-xs font-black mb-1.5" htmlFor="abuse-category">
              {st('نوع المخالفة')}
            </label>
            <SketchSelect
              id="abuse-category"
              value={category}
              onChange={setCategory}
              options={ABUSE_CATEGORY_OPTIONS.map((o) => ({
                value: o.value,
                label: lang === 'en' ? o.labelEn : o.labelAr,
              }))}
            />
          </div>
          <div>
            <label className="block text-xs font-black mb-1.5" htmlFor="abuse-details">
              {st('تفاصيل المخالفة')} *
            </label>
            <textarea
              id="abuse-details"
              rows={4}
              maxLength={2000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder={st('اشرح اللي حصل بالتفصيل — المنتج، التاريخ، وأي دليل عندك…')}
              className={`${inputCls} resize-none`}
            />
          </div>
          <div className="grid grid-cols-1 @[24rem]:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="abuse-name">
                {st('اسمك (اختياري)')}
              </label>
              <input
                id="abuse-name"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                maxLength={120}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="abuse-phone">
                {st('موبايلك (اختياري)')}
              </label>
              <input
                id="abuse-phone"
                value={reporterPhone}
                onChange={(e) => setReporterPhone(e.target.value)}
                maxLength={32}
                dir="ltr"
                inputMode="tel"
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-black mb-1.5" htmlFor="abuse-email">
              {st('إيميلك (اختياري — لو احتجنا نتواصل معاك)')}
            </label>
            <input
              id="abuse-email"
              value={reporterEmail}
              onChange={(e) => setReporterEmail(e.target.value)}
              maxLength={200}
              dir="ltr"
              inputMode="email"
              className={inputCls}
            />
          </div>
          {/* Honeypot: humans never see/fill this. */}
          <input
            type="text"
            name="sk_hp_website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden opacity-0"
          />
          <TurnstileWidget
            action="abuse_report"
            onToken={(token) => {
              turnstileTokenRef.current = token;
              setTurnstileReady(Boolean(token));
            }}
            resetRef={turnstileResetRef}
            theme="auto"
            language={lang}
            className="flex justify-center"
          />
          {error ? (
            <p
              role="alert"
              className="text-xs font-black p-3 rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 leading-relaxed"
            >
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={sending || !turnstileReady}
            className="w-full py-3 rounded-xl bg-[#D9722B] text-white text-sm font-black hover:bg-[#C2410C] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Flag className="w-4 h-4" aria-hidden="true" />
            )}
            {sending ? st('جاري إرسال البلاغ…') : st('إرسال البلاغ')}
          </button>
        </div>
      )}
    </AccessibleModal>
  );
};
