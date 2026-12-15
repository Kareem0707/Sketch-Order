// PlanUpgradeModal (2026-12-15) — the ONE upgrade path in the
// merchant portal: «ترقية للباقة الاحترافية» -> this modal ->
// pay the price DIFFERENCE (published Pro − published Economy,
// 2,400 − 1,250 = 1,150 EGP with the live seed) by InstaPay /
// Vodafone Cash -> upload the transfer receipt -> submit to the
// admin (POST /api/plan-upgrade/submit, owner JWT verified
// server-side, receipt in the private order-receipts bucket).
// Admin approval flips the store to Pro; nothing here can.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Loader2,
  ReceiptText,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { effectivePlan, usePricingState } from '../../lib/pricingPlans';
import { MERCHANT_PLAN_PRICE_EGP } from '../../config/merchant-plans';
import { compressReceiptImage } from '../../utils/compress-receipt';
import { formatNum } from '../../utils/format-numbers';
import { useBodyScrollLock } from '../../utils/bodyScrollLock';

export const UPGRADE_INSTAPAY_NUMBER = '01116610361';
export const UPGRADE_VODAFONE_CASH_NUMBER = '01090678070';

type PaymentMethod = 'instapay' | 'vodafone_cash';

interface LatestUpgrade {
  requestCode: string;
  status: string;
  amountEgp: number | null;
  rejectionReason: string | null;
  createdAt: string;
}

interface ServerPricing {
  economyEgp: number;
  proEgp: number;
  diffEgp: number;
}

export interface PlanUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  storeSlug: string;
  storeName: string;
  /** Supabase session access token (owner identity for the API). */
  accessToken?: string | null;
  dark?: boolean;
  /** Called after a successful submit (portal can show a note). */
  onSubmitted?: (requestCode: string) => void;
}

export const PlanUpgradeModal: React.FC<PlanUpgradeModalProps> = ({
  open,
  onClose,
  storeSlug,
  storeName,
  accessToken,
  dark,
  onSubmitted,
}) => {
  usePricingState(); // re-render when published pricing lands
  const [method, setMethod] = useState<PaymentMethod>('instapay');
  const [copied, setCopied] = useState<string | null>(null);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState('');
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [transactionRef, setTransactionRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorAr, setErrorAr] = useState('');
  const [successCode, setSuccessCode] = useState<string | null>(null);
  const [latest, setLatest] = useState<LatestUpgrade | null>(null);
  const [serverPricing, setServerPricing] = useState<ServerPricing | null>(null);
  const [alreadyPro, setAlreadyPro] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useBodyScrollLock(open);

  // Display pricing from the published plans (admin_pricing_plans
  // mirror); the server re-derives and its figure wins once loaded.
  const economyEgp =
    serverPricing?.economyEgp ??
    effectivePlan('economy').currentPriceEgp ??
    MERCHANT_PLAN_PRICE_EGP.economy ??
    1250;
  const proEgp =
    serverPricing?.proEgp ??
    effectivePlan('pro').currentPriceEgp ??
    MERCHANT_PLAN_PRICE_EGP.pro ??
    2400;
  const diffEgp = serverPricing?.diffEgp ?? proEgp - economyEgp;

  const authHeaders = useCallback((): Record<string, string> => {
    if (accessToken) return { Authorization: `Bearer ${accessToken}` };
    try {
      const credential = sessionStorage.getItem('sketch_google_credential') ?? '';
      if (credential) return { 'x-google-credential': credential };
    } catch {
      // No stored credential — submit will ask for sign-in.
    }
    return {};
  }, [accessToken]);

  // On open: real server pricing + pending/rejected state for THIS
  // store (owner-only endpoint). Failure keeps the published-price
  // display; submit still surfaces the exact server error.
  useEffect(() => {
    if (!open) return;
    setSuccessCode(null);
    setLatest(null);
    setServerPricing(null);
    setAlreadyPro(false);
    setReceiptDataUrl(null);
    setReceiptName('');
    setTransactionRef('');
    setErrorAr('');
  }, [open, storeSlug]);

  useEffect(() => {
    if (!open || !storeSlug) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/plan-upgrade/submit?storeSlug=${encodeURIComponent(storeSlug)}`,
          { headers: authHeaders() },
        );
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          pricing?: ServerPricing;
          latest?: LatestUpgrade | null;
          alreadyPro?: boolean;
        } | null;
        if (cancelled || !data?.ok) return;
        if (data.pricing) setServerPricing(data.pricing);
        setLatest(data.latest ?? null);
        setAlreadyPro(Boolean(data.alreadyPro));
      } catch {
        // Offline/API down: published pricing stays, submit reports.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, storeSlug, authHeaders]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const pending = latest?.status === 'pending' && !successCode;
  const payNumber =
    method === 'vodafone_cash' ? UPGRADE_VODAFONE_CASH_NUMBER : UPGRADE_INSTAPAY_NUMBER;

  const copyNumber = async (number: string) => {
    try {
      await navigator.clipboard.writeText(number);
      setCopied(number);
      window.setTimeout(() => setCopied((c) => (c === number ? null : c)), 1800);
    } catch {
      setCopied(null);
    }
  };

  const handleReceiptFile = async (file: File) => {
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      setErrorAr('الإيصال لازم يكون صورة (سكرين شوت التحويل) أو PDF.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorAr('حجم صورة التحويل أكبر من 15MB — اختر سكرين شوت أصغر وحاول تاني.');
      return;
    }
    setErrorAr('');
    if (file.type === 'application/pdf') {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(file);
      }).catch(() => '');
      if (!dataUrl || dataUrl.length > 3_000_000) {
        setErrorAr('ملف الـPDF كبير — ارفع سكرين شوت التحويل كصورة بدلاً منه.');
        return;
      }
      setReceiptDataUrl(dataUrl);
      setReceiptName(file.name);
      return;
    }
    setReceiptBusy(true);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed.dataUrl);
      setReceiptName(compressed.file.name);
    } catch {
      setErrorAr('تعذّرت قراءة صورة الإيصال — جرّب صورة تانية.');
    } finally {
      setReceiptBusy(false);
    }
  };

  const submit = async () => {
    if (submitting || pending || alreadyPro) return;
    if (Object.keys(authHeaders()).length === 0) {
      setErrorAr('سجّل دخول بحساب جوجل صاحب المتجر عشان تبعت طلب الترقية.');
      return;
    }
    if (!receiptDataUrl) {
      setErrorAr('ارفع صورة إيصال التحويل الأول — بنتحقق منها قبل التفعيل.');
      return;
    }
    setSubmitting(true);
    setErrorAr('');
    try {
      const res = await fetch('/api/plan-upgrade/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          storeSlug,
          paymentMethod: method,
          transactionRef: transactionRef.trim() || undefined,
          receiptDataUrl,
          receiptName: receiptName || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        requestCode?: string;
        messageAr?: string;
        latest?: LatestUpgrade | null;
        pricing?: ServerPricing;
      } | null;
      if (data?.pricing) setServerPricing(data.pricing);
      if (!res.ok || !data?.ok) {
        if (data?.latest) setLatest(data.latest);
        setErrorAr(
          data?.messageAr ||
            'إرسال طلب الترقية فشل — حاول تاني، ولو استمرت المشكلة كلّم الدعم.',
        );
        return;
      }
      const code = data.requestCode ?? '';
      setSuccessCode(code);
      setLatest(data.latest ?? latest);
      onSubmitted?.(code);
    } catch {
      setErrorAr('الاتصال بالسيرفر فشل — اتأكد من النت وحاول تاني. طلبك ما اتبعتش.');
    } finally {
      setSubmitting(false);
    }
  };

  const card = dark
    ? 'bg-[#1C1C1C] border-[#333333] text-white'
    : 'bg-white border-[#0F0F0F] text-[#141517]';
  const muted = dark ? 'text-white/60' : 'text-[#5A5E68]';
  const inner = dark ? 'border-[#333333] bg-[#262626]' : 'border-[#E6E3DC] bg-[#FAF9F6]';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ترقية للباقة الاحترافية"
      data-plan-upgrade-modal
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        dir="rtl"
        className={`max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-2 p-5 shadow-2xl sm:rounded-3xl ${card}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#D9722B]/15 text-[#C2410C] dark:text-[#E88B4D]">
              <Crown className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-heading text-lg font-black">ترقية للباقة الاحترافية</h2>
              <p className={`text-xs font-bold ${muted}`}>
                متجر «{storeName}» — ادفع فرق الباقة بس، وباقتك الحالية محسوبة.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="إغلاق"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${inner} disabled:opacity-50`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {successCode ? (
          <div className="space-y-4 py-2 text-center" data-upgrade-success>
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
            <h3 className="font-heading text-base font-black">طلب الترقية اتبعت للإدارة ✓</h3>
            <p className={`text-sm font-bold leading-relaxed ${muted}`}>
              رقم طلبك{' '}
              <span className="font-mono font-black text-[#C2410C] dark:text-[#E88B4D]" dir="ltr">
                {successCode}
              </span>
              . أول ما إيصال التحويل يتراجع ويتعتمد، متجرك هيبقى على الباقة
              الاحترافية Pro بكل أدواتها — من غير ما تدفع تمن الباقة كله من الأول.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl bg-[#C2410C] py-3 text-sm font-black text-white transition-transform active:scale-95"
            >
              تمام، فهمت
            </button>
          </div>
        ) : alreadyPro ? (
          <div className="space-y-4 py-2 text-center" data-upgrade-already-pro>
            <Crown className="mx-auto h-12 w-12 text-[#C2410C] dark:text-[#E88B4D]" />
            <p className="text-sm font-black leading-relaxed">
              متجرك على الباقة الاحترافية أصلاً — كل الأدوات مفعّلة، مفيش ترقية مطلوبة.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl bg-[#C2410C] py-3 text-sm font-black text-white transition-transform active:scale-95"
            >
              إغلاق
            </button>
          </div>
        ) : diffEgp <= 0 ? (
          <div className="space-y-4 py-2 text-center" data-upgrade-no-diff>
            <Crown className="mx-auto h-12 w-12 text-[#C2410C] dark:text-[#E88B4D]" />
            <p className="text-sm font-black leading-relaxed">
              أسعار الباقات الحالية مفيهاش فرق ترقية — كلّمنا واتساب وهنفعّل لك
              الباقة الاحترافية.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl bg-[#C2410C] py-3 text-sm font-black text-white transition-transform active:scale-95"
            >
              إغلاق
            </button>
          </div>
        ) : pending ? (
          <div className="space-y-4 py-2 text-center" data-upgrade-pending>
            <ReceiptText className="mx-auto h-12 w-12 text-amber-500" />
            <h3 className="font-heading text-base font-black">طلب ترقيتك بانتظار المراجعة</h3>
            <p className={`text-sm font-bold leading-relaxed ${muted}`}>
              طلب{' '}
              <span className="font-mono font-black text-[#C2410C] dark:text-[#E88B4D]" dir="ltr">
                {latest?.requestCode}
              </span>{' '}
              ({formatNum(latest?.amountEgp ?? diffEgp)} ج.م) وصل للإدارة وبيتراجع.
              أول ما يتعتمد، باقتك هتبقى الاحترافية Pro تلقائياً — مش محتاج تبعت تاني.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl bg-[#C2410C] py-3 text-sm font-black text-white transition-transform active:scale-95"
            >
              تمام
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {latest?.status === 'rejected' ? (
              <p
                className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold leading-relaxed text-rose-800"
                data-upgrade-rejected-note
              >
                طلب الترقية اللي فات ({latest.requestCode}) اترفض
                {latest.rejectionReason ? `: ${latest.rejectionReason}` : ''}. تقدر
                تحوّل من جديد وترفع إيصال جديد تحت.
              </p>
            ) : null}

            {/* Price difference — published Pro minus Economy */}
            <div className={`rounded-2xl border-2 p-4 ${inner}`} data-upgrade-pricing>
              <div className="flex items-center justify-between text-sm font-bold">
                <span className={muted}>الباقة الاحترافية Pro</span>
                <span className="font-mono font-black">{formatNum(proEgp)} ج.م</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-sm font-bold">
                <span className={muted}>باقتك الاقتصادية الحالية (مدفوعة)</span>
                <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                  − {formatNum(economyEgp)} ج.م
                </span>
              </div>
              <div
                className={`mt-3 flex items-center justify-between border-t pt-3 ${dark ? 'border-[#333333]' : 'border-[#E6E3DC]'}`}
              >
                <span className="text-sm font-black">فرق الترقية اللي هتدفعه</span>
                <span className="font-mono text-2xl font-black text-[#C2410C] dark:text-[#E88B4D]" data-upgrade-diff>
                  {formatNum(diffEgp)} ج.م
                </span>
              </div>
              <p className={`mt-2 text-[11px] font-bold leading-relaxed ${muted}`}>
                دفعة واحدة بس، من غير أي مصاريف متكررة — وبعد الاعتماد كل أدوات
                Pro تتفعّل: منتجات وأقسام بلا حدود، تحليلات وأرباح، أكواد خصم،
                مخزون مقاسات وألوان، وتصدير البيانات.
              </p>
            </div>

            {/* Payment method + number */}
            <div className="space-y-2">
              <p className="text-xs font-black">1 — حوّل {formatNum(diffEgp)} ج.م على:</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="طريقة الدفع">
                {(
                  [
                    { id: 'instapay', label: 'إنستاباي InstaPay', number: UPGRADE_INSTAPAY_NUMBER },
                    { id: 'vodafone_cash', label: 'فودافون كاش', number: UPGRADE_VODAFONE_CASH_NUMBER },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={method === option.id}
                    data-upgrade-method={option.id}
                    onClick={() => setMethod(option.id)}
                    className={`rounded-2xl border-2 p-3 text-right transition-colors ${
                      method === option.id
                        ? 'border-[#D9722B] bg-[#D9722B]/10'
                        : dark
                          ? 'border-[#333333] bg-[#262626]'
                          : 'border-[#E6E3DC] bg-white'
                    }`}
                  >
                    <span className="block text-xs font-black">{option.label}</span>
                    <span className="mt-1 block font-mono text-sm font-black" dir="ltr">
                      {option.number}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void copyNumber(payNumber)}
                data-upgrade-copy
                className={`flex w-full items-center justify-between rounded-2xl border-2 border-dashed px-4 py-3 ${inner}`}
              >
                <span className="font-mono text-base font-black tracking-wider" dir="ltr">
                  {payNumber}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#C2410C] dark:text-[#E88B4D]">
                  {copied === payNumber ? (
                    <>
                      <Check className="h-4 w-4" /> اتنسخ
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" /> انسخ الرقم
                    </>
                  )}
                </span>
              </button>
            </div>

            {/* Receipt upload */}
            <div className="space-y-2">
              <p className="text-xs font-black">2 — ارفع صورة إيصال التحويل:</p>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                data-upgrade-receipt-input
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleReceiptFile(file);
                }}
              />
              {receiptDataUrl ? (
                <div className={`flex items-center gap-3 rounded-2xl border-2 p-3 ${inner}`}>
                  {receiptDataUrl.startsWith('data:image/') ? (
                    <img
                      src={receiptDataUrl}
                      alt="إيصال التحويل"
                      className="h-14 w-14 shrink-0 rounded-xl border object-cover"
                    />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border bg-white text-[#C2410C] dark:text-[#E88B4D]">
                      <ReceiptText className="h-6 w-6" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black">{receiptName || 'إيصال التحويل'}</p>
                    <p className={`text-[11px] font-bold ${muted}`}>
                      جاهز — هيوصل للإدارة بشكل خاص للتحقق من التحويل.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="حذف الإيصال"
                    onClick={() => {
                      setReceiptDataUrl(null);
                      setReceiptName('');
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={receiptBusy}
                  onClick={() => fileRef.current?.click()}
                  data-upgrade-receipt-pick
                  className={`flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-5 text-center disabled:opacity-60 ${inner}`}
                >
                  {receiptBusy ? (
                    <Loader2 className="h-6 w-6 animate-spin text-[#C2410C] dark:text-[#E88B4D]" />
                  ) : (
                    <Upload className="h-6 w-6 text-[#C2410C] dark:text-[#E88B4D]" />
                  )}
                  <span className="text-xs font-black">
                    {receiptBusy ? 'جاري تجهيز الصورة…' : 'اضغط لرفع سكرين شوت التحويل'}
                  </span>
                  <span className={`text-[11px] font-bold ${muted}`}>
                    الإيصال مطلوب — من غيره مش هنقدر نتحقق من الدفع.
                  </span>
                </button>
              )}
              <input
                type="text"
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="رقم العملية (اختياري — بيسرّع المراجعة)"
                data-upgrade-transaction-ref
                className={`w-full rounded-2xl border-2 px-4 py-3 text-sm font-bold outline-none focus:border-[#D9722B] ${inner}`}
              />
            </div>

            {errorAr ? (
              <p
                className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold leading-relaxed text-rose-800"
                data-upgrade-error
                role="alert"
              >
                {errorAr}
              </p>
            ) : null}

            <button
              type="button"
              disabled={submitting || receiptBusy}
              onClick={() => void submit()}
              data-upgrade-submit
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#C2410C] py-3.5 text-sm font-black text-white shadow-sm transition-transform active:scale-95 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> جاري إرسال طلب الترقية…
                </>
              ) : (
                <>
                  <Crown className="h-4 w-4" /> إرسال طلب الترقية
                </>
              )}
            </button>
            <p className={`text-center text-[11px] font-bold leading-relaxed ${muted}`}>
              التفعيل بيتم بعد مراجعة الإيصال واعتماد الإدارة — باقتك وبيانات متجرك
              زي ما هي، الترقية بتفتح الأدوات بس.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
