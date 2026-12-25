// PlanUpgradeModal (2026-12-15) — the ONE upgrade path in the
// merchant portal: «ترقية للباقة الاحترافية» -> this modal ->
// pay the price DIFFERENCE (published Pro − published Economy,
// 4,800 − 3,500 = 1,300 EGP with the live seed) by InstaPay /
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
import { compressReceiptImage, isImageFile } from '../../utils/compress-receipt';
import { formatNum } from '../../utils/format-numbers';
import { useBodyScrollLock } from '../../utils/bodyScrollLock';
import { AccessibleModal } from '../ui/AccessibleModal';
import { usePlatformPaymentSettings } from '../../lib/platformPaymentSettings';

// M2: platform numbers from GET /api/platform/payment-settings
// (server env) — never hardcoded in the bundle.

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
  const pricingState = usePricingState(); // re-render when published pricing lands
  const platformPayment = usePlatformPaymentSettings(open);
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
    3500;
  const proEgp =
    serverPricing?.proEgp ??
    effectivePlan('pro').currentPriceEgp ??
    MERCHANT_PLAN_PRICE_EGP.pro ??
    4800;
  const diffEgp = serverPricing?.diffEgp ?? proEgp - economyEgp;
  const pricingReady = Boolean(serverPricing) || pricingState.status === 'ready';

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
    method === 'vodafone_cash'
      ? (platformPayment.settings?.vodafoneCashNumber ?? '')
      : (platformPayment.settings?.instapayNumber ?? '');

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
    if (!isImageFile(file) && file.type !== 'application/pdf') {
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
    } catch (err) {
      setErrorAr(
        err instanceof Error && err.name === 'ImageConversionError'
          ? err.message
          : 'تعذّرت قراءة صورة الإيصال — جرّب صورة تانية.',
      );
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

  // Checkout 3-token system (same as OrderModal step 3): solid
  // canvas (#FAF9F6 / #111111, no dot-grid), neutral surface
  // (white / #1C1C1C), ink (#0F0F0F / white) + ONE orange accent.
  const card = dark
    ? 'bg-[#111111] border-[#333333] text-white'
    : 'bg-[#FAF9F6] border-[#0F0F0F] text-[#0F0F0F]';
  const muted = dark ? 'text-white/60' : 'text-[#0F0F0F]/60';
  const inner = dark ? 'border-[#333333] bg-[#1C1C1C]' : 'border-black/15 bg-white';

  return (
    <AccessibleModal
      label="ترقية للباقة الاحترافية"
      onClose={() => { if (!submitting) onClose(); }}
      closeOnEscape={!submitting}
      closeOnBackdrop={!submitting}
      dir="rtl"
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      dataAttrs={{ 'data-plan-upgrade-modal': '' }}
      panelClassName={`max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-2 p-5 shadow-2xl [font-family:Cairo,sans-serif] sm:rounded-3xl ${card}`}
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
            <CheckCircle2 className="mx-auto h-14 w-14 text-[#C2410C] dark:text-[#E88B4D]" />
            <h3 className="font-heading text-base font-black">طلب الترقية اتبعت للإدارة ✓</h3>
            <p className={`text-sm font-bold leading-relaxed ${muted}`}>
              رقم طلبك{' '}
              <span className="tabular-nums font-black text-[#C2410C] dark:text-[#E88B4D]" dir="ltr">
                {successCode}
              </span>
              . أول ما إيصال التحويل يتراجع ويُعتمد، متجرك هيبقى على الباقة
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
        ) : !pricingReady ? (
          <div className="space-y-4 py-2 text-center" data-upgrade-pricing-loading>
            <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#C2410C]" />
            <p className="text-sm font-black">جار تحميل أسعار الباقات الحالية…</p>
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
            <ReceiptText className="mx-auto h-12 w-12 text-[#C2410C] dark:text-[#E88B4D]" />
            <h3 className="font-heading text-base font-black">طلب ترقيتك بانتظار المراجعة</h3>
            <p className={`text-sm font-bold leading-relaxed ${muted}`}>
              طلب{' '}
              <span className="tabular-nums font-black text-[#C2410C] dark:text-[#E88B4D]" dir="ltr">
                {latest?.requestCode}
              </span>{' '}
              ({formatNum(latest?.amountEgp ?? diffEgp)} ج.م) وصل للإدارة وبيتراجع.
              أول ما يُعتمد، باقتك هتبقى الاحترافية Pro تلقائياً — مش محتاج تبعت تاني.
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
                className="rounded-2xl border border-red-300 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs font-bold leading-relaxed text-red-700 dark:text-red-300"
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
                <span className="tabular-nums font-black">{formatNum(proEgp)} ج.م</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-sm font-bold">
                <span className={muted}>باقتك الاقتصادية الحالية (مدفوعة)</span>
                <span className="font-black tabular-nums text-[#0F0F0F] dark:text-white">
                  − {formatNum(economyEgp)} ج.م
                </span>
              </div>
              <div
                className={`mt-3 flex items-center justify-between border-t pt-3 ${dark ? 'border-[#333333]' : 'border-black/10'}`}
              >
                <span className="text-sm font-black">فرق الترقية اللي هتدفعه</span>
                <span className="tabular-nums text-2xl font-black text-[#C2410C] dark:text-[#E88B4D]" data-upgrade-diff>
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
                    { id: 'instapay', label: 'إنستاباي — InstaPay', subtitle: 'تحويل فوري لحظي' },
                    { id: 'vodafone_cash', label: 'فودافون كاش — Vodafone Cash', subtitle: 'محفظة إلكترونية' },
                  ] as const
                ).map((option) => {
                  const isSelected = method === option.id;
                  return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    data-upgrade-method={option.id}
                    onClick={() => setMethod(option.id)}
                    className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-right transition-colors ${
                      isSelected
                        ? 'border-[#D9722B] bg-[#D9722B]/[0.07] ring-2 ring-[#D9722B]/40'
                        : dark
                          ? 'border-[#333333] bg-[#1C1C1C] hover:border-white/40'
                          : 'border-black/20 bg-white hover:border-[#0F0F0F]/60'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        isSelected ? 'border-[#D9722B]' : dark ? 'border-white/40' : 'border-[#0F0F0F]/40'
                      }`}
                    >
                      {isSelected && <span className="h-2.5 w-2.5 rounded-full bg-[#D9722B]" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-black leading-snug">{option.label}</span>
                      <span className={`block text-[11px] font-bold leading-snug ${muted}`}>{option.subtitle}</span>
                    </span>
                  </button>
                  );
                })}
              </div>
              <div className={`space-y-3 rounded-2xl border-2 px-4 py-3.5 ${inner}`}>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0">
                    <div className={`text-[11px] font-bold ${muted}`}>
                      {method === 'vodafone_cash' ? 'رقم فودافون كاش للتحويل:' : 'رقم إنستاباي للتحويل:'}
                    </div>
                    <div className="text-2xl font-black tracking-wider tabular-nums sm:text-3xl" dir="ltr">
                      {payNumber || (platformPayment.status === 'loading' ? '…' : '—')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!payNumber}
                    onClick={() => void copyNumber(payNumber)}
                    data-upgrade-copy
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-black transition-colors ${
                      copied === payNumber
                        ? 'bg-[#0F0F0F] text-white dark:bg-white dark:text-[#0F0F0F]'
                        : dark
                          ? 'border-2 border-white/40 bg-[#262626] text-white hover:bg-white/[0.06]'
                          : 'border-2 border-[#0F0F0F] bg-white text-[#0F0F0F] hover:bg-black/[0.04]'
                    }`}
                  >
                    {copied === payNumber ? (
                      <>
                        <Check className="h-4 w-4" /> اتنسخ
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" /> نسخ الرقم
                      </>
                    )}
                  </button>
                </div>
                {platformPayment.status === 'loading' ? (
                  <p className={`text-center text-[11px] font-bold ${muted}`} aria-live="polite">
                    جاري تحميل رقم الدفع…
                  </p>
                ) : platformPayment.unavailable ? (
                  <p className="text-center text-[11px] font-bold text-red-600 dark:text-red-400" aria-live="polite">
                    رقم الدفع مش متاح دلوقتي —{' '}
                    <button type="button" onClick={platformPayment.retry} className="font-black underline">
                      حاول تاني
                    </button>
                  </p>
                ) : null}
                {method === 'instapay' ? (
                  <a
                    href="https://www.instapay.eg/"
                    target="_blank"
                    rel="noreferrer"
                    data-upgrade-instapay-open
                    className="flex items-center justify-center gap-2 rounded-xl border-2 border-[#0F0F0F] bg-[#0F0F0F] p-2.5 text-xs font-black text-white transition-opacity hover:opacity-90 dark:border-white/40 dark:bg-white dark:text-[#0F0F0F]"
                  >
                    فتح إنستاباي ↗
                  </a>
                ) : (
                  <p className={`text-center text-[11px] font-bold ${muted}`}>
                    افتح محفظة فودافون كاش وحوّل على الرقم اللي فوق
                  </p>
                )}
              </div>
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
                <div className={`flex items-center gap-3 rounded-2xl border-2 border-[#D9722B] p-3 ${inner}`}>
                  {receiptDataUrl.startsWith('data:image/') ? (
                    <img loading="lazy" decoding="async"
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
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/15 dark:border-white/20 bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-white"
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
                  className={`flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-5 text-center transition-colors hover:border-[#D9722B] hover:bg-[#D9722B]/[0.07] disabled:opacity-60 ${dark ? 'border-white/30 bg-[#1C1C1C]' : 'border-[#0F0F0F]/50 bg-white'}`}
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
                className="rounded-2xl border border-red-300 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs font-bold leading-relaxed text-red-700 dark:text-red-300"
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
      </AccessibleModal>
  );
};
