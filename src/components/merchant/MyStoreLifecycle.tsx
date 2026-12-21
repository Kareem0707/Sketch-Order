// Sketch Order — customer lifecycle UI (M4): one card per store in
// مواقعي (Navbar dropdown) + the merchant-portal pending screen.
// States: pending ⏳ (tracker + template preview + WhatsApp reminder
// + locked dashboard), approved ✓ (live link + portal + studio),
// rejected ✕ (reason + fresh receipt upload -> back to pending).
// Template names render English one-word only (Kareem 2026-12-12):
// resolved from the catalog by template id; a stored Arabic name is
// never displayed.
import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  liveStoreLink,
  pendingTrackerSteps,
  resubmitReceipt,
  whatsappReminderLink,
  type MyStoreEntry,
} from '../../hooks/useMyStores';
import { templateDisplayNameForSlug } from '../templateNamesLite';
import { templateDisplayName } from '../studioDataLite';
import { playClick } from '../../utils/soundEffects';
import { compressReceiptImage, isImageFile } from '../../utils/compress-receipt';
import { supabase } from '../../lib/supabase';
import { usePlatformPaymentSettings } from '../../lib/platformPaymentSettings';
import { safeLocalSet } from '../../lib/safe';
import { startVisibilityPoll } from '../../lib/visibilityPoll';
import { TurnstileWidget } from '../security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../../utils/turnstile-loader';

/** English one-word template name for an entry, never Arabic. */
export function entryTemplateNameEn(entry: MyStoreEntry): string {
  // Task A: lite id->display-name map instead of the full catalog
  // (this card renders in the Navbar on the landing route).
  const displayName = templateDisplayNameForSlug(entry.templateId ?? entry.templateNameRaw);
  if (displayName) return displayName;
  const raw = (entry.templateNameRaw ?? '').trim();
  // Stored name is already Latin (English display name) — first word.
  if (raw && !/[\u0600-\u06FF]/.test(raw)) return templateDisplayName(raw);
  if (entry.templateId) return templateDisplayName(entry.templateId);
  return '';
}

const PLAN_LABEL_AR: Record<string, string> = {
  standard: 'الباقة الاقتصادية',
  economy: 'الباقة الاقتصادية',
  pro: 'باقة المحترفين والنمو',
  custom: 'الباقة المخصصة',
  custom_3d: 'الباقة المخصصة',
};

export function entryPlanLabelAr(entry: MyStoreEntry): string {
  if (!entry.plan) return '';
  return PLAN_LABEL_AR[entry.plan.trim().toLowerCase()] ?? entry.plan;
}

const STATUS_META = {
  pending: {
    badge: '⏳ قيد المراجعة والموافقة',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/40',
  },
  approved: {
    badge: '✓ مفعّل ونشط',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/40',
  },
  rejected: {
    badge: '✕ تعذّر التحقق من التحويل',
    cls: 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/40',
  },
} as const;

export const PendingTracker: React.FC = () => (
  <ol className="space-y-1.5" aria-label="حالة طلب المتجر">
    {pendingTrackerSteps().map((step) => (
      <li key={step.label} className="flex items-center gap-2 text-[11px] font-bold">
        <span
          aria-hidden="true"
          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center text-[11px] shrink-0 ${
            step.state === 'done'
              ? 'bg-emerald-500 border-emerald-500 text-white'
              : step.state === 'current'
                ? 'border-amber-500 text-amber-500 animate-pulse'
                : 'border-zinc-300 dark:border-zinc-600 text-transparent'
          }`}
        >
          {step.state === 'done' ? '✓' : '●'}
        </span>
        <span className={step.state === 'todo' ? 'opacity-50' : ''}>{step.label}</span>
      </li>
    ))}
  </ol>
);

// ---------------------------------------------------------------------------
// M2 (2026-12-13) — «إعادة إرسال الطلب للأدمن» for a pending order.
// POST /api/orders/resend with the stored order details and the
// owner's Supabase session JWT (SEC-3: the handler 401s without a
// verified owner/admin credential — an order code alone grants
// nothing); contract:
//   { orderCode, storeName, storeSlug, templateSlug, planId, amountEgp,
//     paymentMethod, customerName, customerEmail, customerPhone,
//     receiptUrl, notes, studioConfig }
//   -> { ok, resendCount, email:{notified,...}, emailSent, messageAr,
//        warnings[] }  (ok = re-synced; email.notified = email sent)
// 60s cooldown after a successful resend (persisted per order code so
// closing/reopening مواقعي cannot bypass it). No stored receipt ->
// prompt to attach one; the picked image is compressed and sent as a
// data URL in receiptUrl, then the resend fires automatically.
// ---------------------------------------------------------------------------

const RESEND_COOLDOWN_MS = 60_000;
const resendCooldownKey = (entry: MyStoreEntry) =>
  `sketch_order_resend_at_${entry.orderCode ?? entry.slug}`;

function resendCooldownLeftMs(entry: MyStoreEntry): number {
  try {
    const at = Number(localStorage.getItem(resendCooldownKey(entry)) ?? 0);
    if (!Number.isFinite(at) || at <= 0) return 0;
    return Math.max(0, at + RESEND_COOLDOWN_MS - Date.now());
  } catch {
    return 0;
  }
}

interface ResendResponse {
  ok?: boolean;
  resendCount?: number;
  email?: { notified?: boolean; receiptAttached?: boolean };
  /** Alias of email.notified; read notified first, this as fallback. */
  emailSent?: boolean;
  messageAr?: string;
  warnings?: string[];
  errorAr?: string;
  /** FIX4 exact DB error, verbatim from the server. */
  stage?: string;
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  detail?: Record<string, unknown>;
}

/** Exact detail lines for the «تفاصيل إضافية عن الخطأ» collapsible. */
function resendTechnicalDetail(body: ResendResponse | null, status: number): string {
  if (!body) return `رمز الاستجابة: ${status}`;
  const lines = [`رمز الاستجابة: ${status}`];
  for (const key of ['stage', 'code', 'message', 'details', 'hint'] as const) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) lines.push(`${key}: ${value.trim()}`);
  }
  if (body.detail && typeof body.detail === 'object') {
    for (const [k, v] of Object.entries(body.detail)) {
      if (v !== null && v !== undefined && String(v).trim()) {
        lines.push(`${k}: ${String(v).trim()}`);
      }
    }
  }
  for (const warning of body.warnings ?? []) {
    if (warning.trim()) lines.push(`warning: ${warning.trim()}`);
  }
  return lines.join('\n');
}

export const ResendOrderButton: React.FC<{
  entry: MyStoreEntry;
  isDarkMode: boolean;
}> = ({ entry, isDarkMode }) => {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string; detail?: string } | null>(null);
  const [needReceipt, setNeedReceipt] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(() =>
    Math.ceil(resendCooldownLeftMs(entry) / 1000),
  );
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  // Stage 1 Turnstile (order_resend), fail-closed.
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    // MT-5: ticker pauses hidden; recomputes from wall clock on return.
    return startVisibilityPoll(() => {
      setCooldownSec(Math.ceil(resendCooldownLeftMs(entry) / 1000));
    }, 500);
    // entry identity is stable per card; cooldownSec>0 arms the ticker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cooldownSec > 0]);

  const doResend = async (receiptUrl: string) => {
    if (busy) return;
    if (turnstileLocalBlock('order_resend', turnstileTokenRef.current)) {
      setNote({ ok: false, text: TURNSTILE_WAIT_AR });
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const amountNum =
        typeof entry.amount === 'number' ? entry.amount : Number(entry.amount);
      // SEC-3: attach the signed-in owner's Supabase JWT; without it
      // the handler answers 401 (its Arabic message surfaces below).
      let accessToken = '';
      try {
        const { data } = (await supabase?.auth.getSession()) ?? {
          data: { session: null },
        };
        accessToken = data.session?.access_token ?? '';
      } catch {
        accessToken = '';
      }
      const res = await fetch('/api/orders/resend', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          turnstileToken: turnstileTokenRef.current ?? undefined,
          orderCode: entry.orderCode ?? '',
          storeName: entry.brandName,
          storeSlug: entry.slug,
          templateSlug: entry.templateId ?? '',
          planId: entry.plan ?? '',
          amountEgp: Number.isFinite(amountNum) ? amountNum : null,
          paymentMethod: entry.paymentMethod ?? 'instapay',
          customerName: entry.customerName ?? entry.brandName,
          customerEmail: entry.customerEmail ?? '',
          customerPhone: entry.whatsapp ?? '',
          receiptUrl,
          notes: entry.notes ?? '',
          studioConfig: entry.studioConfig ?? null,
        }),
      });
      turnstileResetRef.current?.();
      const body = (await res.json().catch(() => null)) as ResendResponse | null;
      if (!res.ok || !body?.ok) {
        const failure = new Error(
          body?.messageAr ||
            body?.errorAr ||
            'تعذّرت إعادة إرسال الطلب — جرّب تاني أو كلّمنا واتساب.',
        ) as Error & { detail?: string };
        failure.detail = resendTechnicalDetail(body, res.status);
        throw failure;
      }
      try {
        safeLocalSet(resendCooldownKey(entry), String(Date.now()));
      } catch {}
      setCooldownSec(Math.ceil(RESEND_COOLDOWN_MS / 1000));
      setNeedReceipt(false);
      // ok:true means re-synced; the email itself is email.notified
      // (emailSent is the flat alias / older-backend fallback).
      const emailSent = body.email?.notified ?? body.emailSent;
      const countText = body.resendCount ? ` (مرة رقم ${body.resendCount})` : '';
      if (emailSent === false) {
        setNote({
          ok: false,
          text:
            body.messageAr ||
            `طلبك اتسجل${countText}، بس إشعار الإدارة ما وصلش — جرّب تاني بعد شوية أو كلّمنا واتساب.`,
        });
      } else {
        setNote({
          ok: true,
          text: `تمت إعادة إرسال الطلب للإدارة بنجاح ✓${countText}`,
          ...(body.warnings?.length
            ? { detail: resendTechnicalDetail(body, res.status) }
            : {}),
        });
      }
    } catch (err) {
      turnstileResetRef.current?.();
      const detail =
        err instanceof Error && 'detail' in err
          ? String((err as Error & { detail?: string }).detail ?? '')
          : '';
      setNote({
        ok: false,
        text:
          err instanceof Error && err.message
            ? err.message
            : 'تعذّرت إعادة إرسال الطلب — اتأكد من الاتصال وجرّب تاني.',
        ...(detail ? { detail } : {}),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClick = () => {
    playClick();
    if (busy || cooldownSec > 0) return;
    if (!entry.receiptUrl) {
      // Receipt-missing prompt: attach first, resend after the pick.
      setNeedReceipt(true);
      setNote({ ok: false, text: 'أرفق صورة إيصال التحويل لإعادة الإرسال' });
      return;
    }
    void doResend(entry.receiptUrl);
  };

  const handleReceiptPick = async (file: File | undefined) => {
    if (!file || busy) return;
    if (!isImageFile(file)) {
      setNote({ ok: false, text: 'أرفق صورة إيصال التحويل لإعادة الإرسال' });
      return;
    }
    try {
      const compressed = await compressReceiptImage(file);
      await doResend(compressed.dataUrl);
    } catch (err) {
      setNote({
        ok: false,
        text:
          err instanceof Error && err.name === 'ImageConversionError'
            ? err.message
            : 'تعذّر تجهيز صورة الإيصال — جرّب صورة تانية.',
      });
    }
  };

  const cooling = cooldownSec > 0;
  return (
    <div className="space-y-1.5">
      <input
        ref={receiptInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="أرفق صورة إيصال التحويل لإعادة الإرسال"
        onChange={(e) => {
          void handleReceiptPick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <TurnstileWidget
        action="order_resend"
        onToken={(token) => {
          turnstileTokenRef.current = token;
          setTurnstileReady(Boolean(token));
        }}
        resetRef={turnstileResetRef}
        theme={isDarkMode ? 'dark' : 'light'}
        language="ar"
        className="flex justify-center"
      />
      <button
        type="button"
        disabled={busy || cooling || !turnstileReady}
        onClick={handleClick}
        aria-live="polite"
        className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black transition-colors ${
          note?.ok
            ? 'bg-emerald-500 text-white'
            : 'bg-[#C2410C] hover:bg-[#9A3412] text-white'
        } disabled:opacity-70 ${busy || cooling ? 'cursor-not-allowed' : 'cursor-pointer'}`}
      >
        {busy ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            جاري إعادة إرسال الطلب للإدارة…
          </>
        ) : cooling ? (
          <>إعادة الإرسال متاحة بعد {cooldownSec} ثانية</>
        ) : (
          <>
            <RefreshCw className="w-3.5 h-3.5" />
            إعادة إرسال الطلب للإدارة
          </>
        )}
      </button>
      {needReceipt && !busy && (
        <button
          type="button"
          onClick={() => {
            playClick();
            receiptInputRef.current?.click();
          }}
          className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black border-2 border-dashed transition-colors cursor-pointer ${
            isDarkMode
              ? 'border-zinc-600 text-zinc-200 hover:bg-zinc-800'
              : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          أرفق صورة إيصال التحويل لإعادة الإرسال
        </button>
      )}
      {note && (
        <div role="status" className="space-y-1">
          <p
            className={`text-[11px] font-bold leading-relaxed ${
              note.ok
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {note.text}
          </p>
        </div>
      )}
    </div>
  );
};

interface MyStoreCardProps {
  entry: MyStoreEntry;
  isDarkMode: boolean;
  onOpenPortal: (slug: string) => void;
  /** Called after a successful receipt re-submission (refetch). */
  onChanged?: () => void;
}

export const MyStoreCard: React.FC<MyStoreCardProps> = ({
  entry,
  isDarkMode,
  onOpenPortal,
  onChanged,
}) => {
  const platformPayment = usePlatformPaymentSettings();
  const [copied, setCopied] = useState(false);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptNote, setReceiptNote] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  // Stage 1 Turnstile (receipt_upload) for the rejected-receipt
  // re-upload mint, fail-closed.
  const receiptTurnstileTokenRef = useRef<string | null>(null);
  const receiptTurnstileResetRef = useRef<(() => void) | null>(null);
  const [receiptTurnstileReady, setReceiptTurnstileReady] = useState(false);

  const templateEn = entryTemplateNameEn(entry);
  const planAr = entryPlanLabelAr(entry);
  const meta = STATUS_META[entry.status];
  const link = liveStoreLink(entry.slug);

  const handleCopy = () => {
    playClick();
    void navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }).catch(() => setCopied(false));
  };

  const handleReceiptFile = async (file: File | undefined) => {
    if (!file || receiptBusy) return;
    if (turnstileLocalBlock('receipt_upload', receiptTurnstileTokenRef.current)) {
      setReceiptNote({ ok: false, text: TURNSTILE_WAIT_AR });
      return;
    }
    setReceiptBusy(true);
    setReceiptNote(null);
    const result = await resubmitReceipt(
      entry,
      file,
      templateEn,
      receiptTurnstileTokenRef.current ?? undefined,
    );
    receiptTurnstileResetRef.current?.();
    setReceiptBusy(false);
    if (result.ok) {
      setReceiptNote({
        ok: true,
        text: 'تم رفع الإيصال الجديد وإعادة الإرسال — الطلب رجع قيد المراجعة ⏳',
      });
      onChanged?.();
    } else {
      setReceiptNote({ ok: false, text: result.errorAr ?? 'تعذّر رفع الإيصال.' });
    }
  };

  const btn =
    'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black transition-colors cursor-pointer';
  const btnGhost = `${btn} border-2 ${
    isDarkMode
      ? 'border-zinc-700 text-zinc-200 hover:bg-zinc-800'
      : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
  }`;
  const btnPrimary = `${btn} bg-[#C2410C] hover:bg-[#9A3412] text-white`;

  return (
    <div
      className={`p-3 rounded-xl border space-y-2.5 ${
        isDarkMode ? 'border-zinc-700 bg-zinc-900/60' : 'border-zinc-200 bg-zinc-50'
      }`}
      dir="rtl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-black truncate">{entry.brandName}</p>
          <p className="text-[11px] font-bold opacity-60 truncate" dir="ltr">
            {link}
          </p>
          {(templateEn || planAr || entry.orderCode) && (
            <p className="text-[11px] font-bold opacity-70 mt-0.5">
              {entry.orderCode && (
                <span dir="ltr" className="">{`#${entry.orderCode}`}</span>
              )}
              {entry.orderCode && (templateEn || planAr) ? ' · ' : ''}
              {templateEn && <span dir="ltr">{templateEn}</span>}
              {templateEn && planAr ? ' · ' : ''}
              {planAr}
            </p>
          )}
        </div>
        <span
          className={`shrink-0 px-2 py-1 rounded-full border text-[11px] font-black ${meta.cls}`}
        >
          {meta.badge}
        </span>
      </div>

      {entry.status === 'pending' && (
        <>
          <PendingTracker />
          <div className="grid grid-cols-2 gap-1.5">
            {entry.templateId ? (
              <a
                href={`#/demo/${entry.templateId}`}
                onClick={() => playClick()}
                className={btnGhost}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                معاينة القالب
              </a>
            ) : (
              <span />
            )}
            <a
              href={whatsappReminderLink(entry, platformPayment.settings?.whatsappNumber)}
              target="_blank"
              rel="noreferrer"
              onClick={() => playClick()}
              className={btnGhost}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              إرسال تذكير واتساب
            </a>
            <button
              type="button"
              disabled
              title="لوحة التحكم تتفتح بعد موافقة الإدارة — عادةً خلال أقل من 15 دقيقة"
              aria-label="لوحة التحكم مقفولة حتى الموافقة — عادةً خلال أقل من 15 دقيقة"
              className={`${btn} col-span-2 border-2 border-dashed ${
                isDarkMode ? 'border-zinc-700 text-zinc-500' : 'border-zinc-300 text-zinc-400'
              } cursor-not-allowed`}
            >
              <Lock className="w-3.5 h-3.5" />
              لوحة التحكم
              <span className="font-bold opacity-80">— تتفتح بعد الموافقة (أقل من 15 دقيقة عادةً)</span>
            </button>
          </div>
          <ResendOrderButton entry={entry} isDarkMode={isDarkMode} />
        </>
      )}

      {entry.status === 'approved' && (
        <div className="grid grid-cols-2 gap-1.5">
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            onClick={() => playClick()}
            className={btnPrimary}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            فتح المتجر
          </a>
          <button type="button" onClick={handleCopy} className={btnGhost}>
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            نسخ الرابط
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenPortal(entry.slug);
            }}
            className={btnGhost}
          >
            <KeyRound className="w-3.5 h-3.5" />
            لوحة التحكم
          </button>
          <a href="#/studio" onClick={() => playClick()} className={btnGhost}>
            الاستوديو
          </a>
        </div>
      )}

      {entry.status === 'rejected' && (
        <>
          {entry.rejectionReason && (
            <p className="text-[11px] font-bold text-red-600 dark:text-red-400 leading-relaxed">
              سبب الرفض: {entry.rejectionReason}
            </p>
          )}
          <p className="text-[11px] font-bold opacity-70 leading-relaxed">
            ارفع صورة إيصال التحويل من جديد وهنعيد مراجعة الطلب على طول.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="رفع صورة إيصال جديدة"
            onChange={(e) => {
              void handleReceiptFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <TurnstileWidget
            action="receipt_upload"
            onToken={(token) => {
              receiptTurnstileTokenRef.current = token;
              setReceiptTurnstileReady(Boolean(token));
            }}
            resetRef={receiptTurnstileResetRef}
            theme={isDarkMode ? 'dark' : 'light'}
            language="ar"
            className="flex justify-center"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={receiptBusy || !receiptTurnstileReady}
              onClick={() => {
                playClick();
                fileRef.current?.click();
              }}
              className={`${btnPrimary} disabled:opacity-60`}
            >
              {receiptBusy ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {receiptBusy ? 'جاري الرفع...' : 'رفع صورة إيصال جديدة وإعادة الإرسال'}
            </button>
            <a
              href={whatsappReminderLink(entry, platformPayment.settings?.whatsappNumber)}
              target="_blank"
              rel="noreferrer"
              onClick={() => playClick()}
              className={btnGhost}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              التواصل واتساب
            </a>
          </div>
          {receiptNote && (
            <p
              className={`text-[11px] font-bold leading-relaxed ${
                receiptNote.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
              role="status"
            >
              {receiptNote.text}
            </p>
          )}
        </>
      )}
    </div>
  );
};

interface PendingStatusScreenProps {
  entries: MyStoreEntry[];
  isDarkMode: boolean;
  refreshing?: boolean;
  onRefresh: () => void;
  onOpenPortal: (slug: string) => void;
  onChanged?: () => void;
}

/**
 * Merchant-dashboard screen for a client whose stores are all still
 * pending/rejected: status tracker + manual refresh + WhatsApp,
 * instead of an empty "choose store" gate.
 */
export const PendingStatusScreen: React.FC<PendingStatusScreenProps> = ({
  entries,
  isDarkMode,
  refreshing = false,
  onRefresh,
  onOpenPortal,
  onChanged,
}) => {
  const platformPayment = usePlatformPaymentSettings();
  return (
  <div
    className={`p-6 sm:p-8 rounded-3xl border-2 shadow-2xl space-y-5 text-start ${
      isDarkMode
        ? 'bg-[#1C1C1C] border-[#333333] shadow-[6px_6px_0px_#262626]'
        : 'bg-white border-[#0F0F0F] shadow-[6px_6px_0px_#0F0F0F]'
    }`}
    dir="rtl"
  >
    <div className="text-center space-y-2">
      <div className="text-4xl" aria-hidden="true">⏳</div>
      <h2 className="font-heading font-black text-2xl">متجرك قيد المراجعة والموافقة</h2>
      <p className="text-xs font-bold opacity-70 leading-relaxed">
        استلمنا طلبك والإيصال، والإدارة بتراجع التحويل دلوقتي. أول ما تتم الموافقة
        هيتفعّل رابط متجرك وتتفتح لوحة التحكم هنا — عادةً خلال أقل من 15 دقيقة.
      </p>
    </div>

    <div className="space-y-2">
      {entries.map((entry) => (
        <MyStoreCard
          key={entry.key}
          entry={entry}
          isDarkMode={isDarkMode}
          onOpenPortal={onOpenPortal}
          onChanged={onChanged}
        />
      ))}
    </div>

    <button
      type="button"
      onClick={() => {
        playClick();
        onRefresh();
      }}
      disabled={refreshing}
      className="w-full py-3 rounded-2xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
    >
      <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
      تحديث الحالة الآن ↻
    </button>
    {entries[0] && (
      <a
        href={whatsappReminderLink(entries[0], platformPayment.settings?.whatsappNumber)}
        target="_blank"
        rel="noreferrer"
        onClick={() => playClick()}
        className={`w-full py-3 rounded-2xl border-2 font-black text-sm flex items-center justify-center gap-2 ${
          isDarkMode ? 'border-zinc-700 hover:bg-zinc-800' : 'border-zinc-300 hover:bg-zinc-100'
        }`}
      >
        <MessageCircle className="w-4 h-4" />
        إرسال تذكير واتساب للإدارة
      </a>
    )}
  </div>
  );
};
