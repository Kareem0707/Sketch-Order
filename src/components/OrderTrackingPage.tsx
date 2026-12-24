// Sketch Order — M5 order tracking UI (2026-12-13, Worker C).
// Route: #/track (optionally #/track?q=SK-XXXXXX&verify=<email|phone>).
//  - WAVE 3 (FLOW18/SEC16): tracking needs the order code PLUS a
//    second factor (the email or WhatsApp used for the order), or a
//    verified signed-in identity owning the order. A bare code /
//    slug / email / phone is never enough (enumeration). The form
//    therefore has TWO inputs: code + verify.
//  - Signed-in clients also see their own orders list from the
//    /api/user/sync response ONLY (FIX1: in-memory overwrite, no
//    localStorage merge/cache first paint). A local pending order
//    missing from cloud shows only as the collapsible unsynced
//    notice under طلباتي.
// Each result renders the status timeline + actions (open store,
// merchant portal when live, WhatsApp, copy code). Archived orders
// never appear (excluded server-side and in the cache).
import '../platform.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  MessageCircle,
  PackageSearch,
  RefreshCw,
  Search,
} from 'lucide-react';
import { getStoredGoogleProfile } from '../services/googleAuthService';
import {
  getUnsyncedLocalOrders,
  hydrateUserState,
  readSyncedOrders,
  USER_SYNCED_EVENT,
  type SyncedOrder,
  type UnsyncedLocalOrder,
} from '../lib/userSync';
import { UnsyncedLocalOrderNotices } from './merchant/UnsyncedLocalOrderNotice';
import { supabase } from '../lib/supabase';
import {
  platformWhatsappHref,
  usePlatformPaymentSettings,
} from '../lib/platformPaymentSettings';
import { playClick } from '../utils/soundEffects';
import { formatDateArLatin } from '../utils/format-numbers';
import { TurnstileWidget } from './security/TurnstileWidget';
import { useLanguage } from '../i18n';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../utils/turnstile-loader';

interface TrackOrder extends SyncedOrder {
  rawStatus?: string;
  emailMasked?: string;
  phoneMasked?: string;
}

const STATUS_META: Record<TrackOrder['status'], { ar: string; en: string; cls: string }> = {
  pending: { ar: 'قيد المراجعة', en: 'Under review', cls: 'bg-neutral-100 text-amber-800 border-neutral-300' },
  approved: { ar: 'تم الاعتماد', en: 'Approved', cls: 'bg-neutral-100 text-emerald-800 border-neutral-300' },
  rejected: { ar: 'مرفوض', en: 'Rejected', cls: 'bg-neutral-100 text-rose-800 border-neutral-300' },
  archived: { ar: 'مؤرشف', en: 'Archived', cls: 'bg-zinc-200 text-zinc-600 border-zinc-300' },
};
// Server timeline labels arrive Arabic; map the known platform steps
// so EN chrome stays English (unknown labels pass through as data).
const TIMELINE_EN: Record<string, string> = {
  'تم استلام الطلب': 'Order received', 'قيد المراجعة': 'Under review',
  'تم الاعتماد': 'Approved', 'المتجر شغال': 'Store is live', 'مرفوض': 'Rejected',
  'مراجعة الإيصال': 'Receipt review', 'تفعيل المتجر': 'Store activation',
};

const fmtDate = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : formatDateArLatin(d, { day: 'numeric', month: 'numeric', year: 'numeric' });
};

const OrderCard: React.FC<{ order: TrackOrder }> = ({ order }) => {
  const { lang } = useLanguage();
  const ar = lang !== 'en';
  const platformPayment = usePlatformPaymentSettings();
  const [copied, setCopied] = useState(false);
  const meta = STATUS_META[order.status] ?? STATUS_META.pending;
  const waText = !ar
    ? order.status === 'rejected'
      ? `Hello Sketch Order, about my order ${order.orderCode} for “${order.brandName}” — I would like to know the rejection reason and resend the receipt.`
      : `Hello Sketch Order, about my order ${order.orderCode} for “${order.brandName}” — could you confirm the activation status?`
    : order.status === 'rejected'
      ? `أهلاً Sketch Order، بخصوص طلبي ${order.orderCode} لمتجر «${order.brandName}» — عايز أعرف سبب الرفض وأعيد إرسال الإيصال.`
      : `أهلاً Sketch Order، بخصوص طلبي ${order.orderCode} لمتجر «${order.brandName}» — ممكن تأكيد حالة التفعيل؟`;
  const copyCode = async () => {
    playClick();
    try {
      await navigator.clipboard.writeText(order.orderCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable: the code is on screen to copy manually.
    }
  };
  return (
    <article
      data-track-order={order.orderCode}
      className="bg-white dark:bg-[#1C1C1C] border-2 border-zinc-900 dark:border-zinc-700 rounded-3xl p-5 space-y-4 shadow-[4px_4px_0_rgba(0,0,0,0.85)] dark:shadow-none text-start"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <span
            className="font-black text-[13px] px-2.5 py-1 rounded-lg bg-orange-50 dark:bg-orange-950 text-[#C2410C] dark:text-orange-300 border border-orange-200 dark:border-orange-800"
            dir="ltr"
          >
            #{order.orderCode}
          </span>
          <h3 className="font-black text-base truncate">{order.brandName}</h3>
          {order.slug ? (
            <span className="text-[11px] font-bold opacity-60 break-all" dir="ltr">
              /store/{order.slug}
            </span>
          ) : null}
        </div>
        <span className={`text-[11px] font-black px-2.5 py-1 rounded-full border ${meta.cls}`}>
          {ar ? meta.ar : meta.en}
        </span>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold opacity-70">
        {order.planName || order.plan ? <span>{ar ? 'الباقة: ' : 'Plan: '}{order.planName || order.plan}</span> : null}
        {order.templateName || order.templateId ? (
          <span dir="ltr">{order.templateName || order.templateId}</span>
        ) : null}
        {order.createdAt ? <span className="tabular-nums">{ar ? 'تاريخ الطلب: ' : 'Order date: '}{fmtDate(order.createdAt)}</span> : null}
        {order.emailMasked ? <span dir="ltr">{order.emailMasked}</span> : null}
        {order.phoneMasked ? <span dir="ltr">{order.phoneMasked}</span> : null}
      </div>

      {/* Timeline */}
      <ol className="space-y-2.5" aria-label={ar ? 'مراحل الطلب' : 'Order steps'}>
        {(order.timeline ?? []).map((step) => (
          <li key={step.id} className="flex items-center gap-2.5 text-sm font-bold">
            <span
              className={`w-6 h-6 shrink-0 rounded-full border-2 flex items-center justify-center text-[11px] font-black ${
                step.state === 'done'
                  ? 'bg-emerald-500 border-emerald-600 text-white'
                  : step.state === 'current'
                    ? 'bg-[#C2410C] border-[#B45309] text-white animate-pulse'
                    : step.state === 'failed'
                      ? 'bg-rose-500 border-rose-600 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-600 opacity-60'
              }`}
              aria-hidden="true"
            >
              {step.state === 'done' ? '✓' : step.state === 'failed' ? '✕' : '•'}
            </span>
            <span className={step.state === 'todo' ? 'opacity-50' : ''}>{ar ? step.labelAr : (TIMELINE_EN[step.labelAr] ?? step.labelAr)}</span>
          </li>
        ))}
      </ol>

      {order.status === 'rejected' && order.rejectionReason ? (
        <p className="text-xs font-bold bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-rose-800 dark:text-rose-200 rounded-xl px-3 py-2 leading-relaxed">
          {ar ? 'سبب الرفض: ' : 'Rejection reason: '}{order.rejectionReason}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-200 dark:border-zinc-700">
        {order.storeLive && order.slug ? (
          <>
            <a
              href={`#/store/${order.slug}`}
              onClick={playClick}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-black border-2 border-zinc-900 dark:border-zinc-700"
            >
              <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
              {ar ? 'فتح المتجر' : 'Open store'}
            </a>
            <a
              href={`#/portal/${order.slug}`}
              onClick={playClick}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-[#262626] text-xs font-black border-2 border-zinc-300 dark:border-zinc-600"
            >
              <KeyRound className="w-4 h-4" strokeWidth={1.75} />
              {ar ? 'لوحة تحكم التاجر' : 'Merchant dashboard'}
            </a>
          </>
        ) : null}
        <a
          href={platformWhatsappHref(platformPayment.settings, waText) || '#'}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!platformWhatsappHref(platformPayment.settings, waText)}
          onClick={(e) => {
            if (!platformWhatsappHref(platformPayment.settings, waText)) e.preventDefault();
            playClick();
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black border-2 border-zinc-900 dark:border-zinc-700"
        >
          <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
          {ar ? 'كلّمنا واتساب' : 'WhatsApp us'}
        </a>
        <button
          type="button"
          onClick={() => void copyCode()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-[#262626] text-xs font-black border-2 border-zinc-300 dark:border-zinc-600"
        >
          {copied ? (
            <Check className="w-4 h-4 text-emerald-600" strokeWidth={2} />
          ) : (
            <Copy className="w-4 h-4" strokeWidth={1.75} />
          )}
          {copied ? (ar ? 'اتنسخ ✓' : 'Copied ✓') : (ar ? 'نسخ رقم الطلب' : 'Copy order code')}
        </button>
      </div>
    </article>
  );
};

export const OrderTrackingPage: React.FC<{ onBackHome: () => void }> = ({ onBackHome }) => {
  const { lang } = useLanguage();
  const ar = lang !== 'en';
  const [query, setQuery] = useState('');
  const [verify, setVerify] = useState('');
  const [results, setResults] = useState<TrackOrder[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  // FIX1: memory-only cloud orders (empty until /api/user/sync
  // lands — the localStorage cache is never painted).
  const [myOrders, setMyOrders] = useState<TrackOrder[]>(() =>
    readSyncedOrders().filter((o) => o.status !== 'archived'),
  );
  const [unsyncedOrders, setUnsyncedOrders] = useState<UnsyncedLocalOrder[]>(() =>
    getUnsyncedLocalOrders(),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [mineState, setMineState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [signedInEmail, setSignedInEmail] = useState<string>(
    () => getStoredGoogleProfile()?.email?.trim().toLowerCase() ?? '',
  );
  const signedIn = Boolean(signedInEmail);
  const signedInEmailRef = useRef(signedInEmail);
  // Module 1 Turnstile (order_track): token rides the
  // x-turnstile-token header; a deep-link search that fires before
  // the token lands is queued and runs when it arrives.
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);
  const pendingSearchRef = useRef<{ code: string; factor: string } | null>(null);

  const search = useCallback(async (rawCode: string, rawVerify: string) => {
    const code = rawCode.trim();
    const factor = rawVerify.trim();
    if (!code) return;
    if (turnstileLocalBlock('order_track', turnstileTokenRef.current)) {
      pendingSearchRef.current = { code, factor };
      setError(ar ? TURNSTILE_WAIT_AR : 'One moment — the security check is still loading. Try again in a few seconds.');
      return;
    }
    setSearching(true);
    setError('');
    try {
      // Signed-in identity proof (when available) lets the owner
      // track with the code alone; guests must add the second factor.
      const headers: Record<string, string> = {};
      try {
        const credential = sessionStorage.getItem('sketch_google_credential');
        if (credential) headers['x-google-credential'] = credential;
      } catch {
        // ignore
      }
      if (supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          if (data.session?.access_token) {
            headers.Authorization = `Bearer ${data.session.access_token}`;
          }
        } catch {
          // guest tracking continues with code + verify
        }
      }
      if (turnstileTokenRef.current) {
        headers['x-turnstile-token'] = turnstileTokenRef.current;
      }
      const params = new URLSearchParams({ code });
      if (factor) params.set('verify', factor);
      const res = await fetch(`/api/orders/track?${params.toString()}`, {
        cache: 'no-store',
        headers,
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        orders?: TrackOrder[];
        messageAr?: string;
      } | null;
      if (data?.ok && Array.isArray(data.orders)) {
        setResults(data.orders);
      } else {
        setResults([]);
        setError(ar ? (data?.messageAr || 'مش لاقيين طلب بالبيانات دي — اتأكد وحاول تاني.') : 'We could not find an order with those details — check them and try again.');
      }
    } catch {
      setResults([]);
      setError(ar ? 'تعذّر الاتصال بالسيرفر — اتأكد من الإنترنت وحاول تاني.' : 'Could not reach the server — check your connection and try again.');
    } finally {
      setSearching(false);
      turnstileResetRef.current?.();
    }
  }, [ar]);

  // Deep link /track?q=SK-XXXXXX (legacy #/track?q=… canonicalizes
  // to it) prefills the code; it searches immediately only when a
  // verify factor rides along (or the visitor is signed in) — a bare
  // code is never enough.
  useEffect(() => {
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    const params = new URLSearchParams(window.location.search || '');
    if (qIdx >= 0) {
      for (const [key, value] of new URLSearchParams(hash.slice(qIdx + 1))) {
        if (!params.has(key)) params.set(key, value);
      }
    }
    {
      const q = params.get('q') || params.get('code');
      const v = params.get('verify') || '';
      if (q) {
        setQuery(q);
        if (v) setVerify(v);
        if (v || getStoredGoogleProfile()?.email) void search(q, v);
      }
    }
  }, [search]);

  // Logged-in list: overwrite from cloud sync, stay current on
  // events. Sign-out/account switch resets the list immediately —
  // the previous account's orders never paint under the new one.
  useEffect(() => {
    const syncList = () => {
      setMyOrders(readSyncedOrders().filter((o) => o.status !== 'archived'));
      setUnsyncedOrders(getUnsyncedLocalOrders());
    };
    const onIdentity = () => {
      const email = getStoredGoogleProfile()?.email?.trim().toLowerCase() ?? '';
      if (signedInEmailRef.current !== email) {
        // Sign-out / account switch: wipe displayed orders now.
        signedInEmailRef.current = email;
        setSignedInEmail(email);
        setMyOrders([]);
        setUnsyncedOrders([]);
        setMineState('loading');
      }
      if (email) {
        void hydrateUserState(true, { throttleMs: 5000 }).then((res) => {
          syncList();
          setMineState(res?.ok ? 'ready' : 'error');
        });
      }
    };
    window.addEventListener(USER_SYNCED_EVENT, syncList);
    window.addEventListener('sketch-client-google-change', onIdentity);
    window.addEventListener('storage', onIdentity);
    if (signedInEmail) {
      void hydrateUserState(true, { throttleMs: 5000 }).then((res) => {
        syncList();
        setMineState(res?.ok ? 'ready' : 'error');
      });
    }
    return () => {
      window.removeEventListener(USER_SYNCED_EVENT, syncList);
      window.removeEventListener('sketch-client-google-change', onIdentity);
      window.removeEventListener('storage', onIdentity);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshMine = async () => {
    playClick();
    setRefreshing(true);
    try {
      const res = await hydrateUserState(true);
      setMyOrders(readSyncedOrders().filter((o) => o.status !== 'archived'));
      setUnsyncedOrders(getUnsyncedLocalOrders());
      setMineState(res?.ok ? 'ready' : 'error');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <main dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#FAF9F6] dark:bg-[#111111] text-zinc-900 dark:text-zinc-100 px-4 py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="text-center space-y-2">
          <span className="inline-flex w-14 h-14 rounded-2xl bg-[#C2410C] text-white items-center justify-center border-2 border-zinc-900 dark:border-zinc-700 shadow-[3px_3px_0_rgba(0,0,0,0.85)] dark:shadow-none">
            <PackageSearch className="w-7 h-7" strokeWidth={1.75} />
          </span>
          <h1 className="font-black text-2xl">{ar ? 'تتبع طلب موقعك' : 'Track your store order'}</h1>
          <p className="text-sm font-bold opacity-70 leading-relaxed">
            {ar ? 'اكتب رقم الطلب (SK-XXXXXX) ومعاه الإيميل أو رقم الواتساب اللي طلبت بيه — لحماية بياناتك رقم الطلب لوحده مش كفاية.' : 'Enter your order code (SK-XXXXXX) plus the email or WhatsApp number you ordered with — for your protection, the code alone is not enough.'}
          </p>
        </header>

        <form
          className="flex flex-col sm:flex-row gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            playClick();
            if (!query.trim()) {
              setError(ar ? 'اكتب رقم الطلب الأول (SK-XXXXXX).' : 'Enter your order code first (SK-XXXXXX).');
              return;
            }
            if (!/^SK-[A-Z0-9]{4,12}$/i.test(query.trim())) {
              setError(ar ? 'صيغة رقم الطلب غير صحيحة (مثال: SK-123456)' : 'That order code format is not right (example: SK-123456).');
              return;
            }
            if (!verify.trim() && !signedIn) {
              setError(ar ? 'اكتب الإيميل أو رقم الواتساب اللي طلبت بيه — رقم الطلب لوحده مش كفاية لحماية بياناتك.' : 'Enter the email or WhatsApp you ordered with — the code alone is not enough to protect your data.');
              return;
            }
            if (!turnstileReady) {
              setError(ar ? TURNSTILE_WAIT_AR : 'One moment — the security check is still loading. Try again in a few seconds.');
              return;
            }
            void search(query, verify);
          }}
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ar ? 'رقم الطلب SK-XXXXXX' : 'Order code SK-XXXXXX'}
            aria-label={ar ? 'رقم الطلب' : 'Order code'}
            dir="ltr"
            className="flex-1 min-w-0 px-4 py-3 rounded-2xl border-2 border-zinc-900 dark:border-zinc-600 bg-white dark:bg-[#1C1C1C] text-sm font-bold outline-none focus:border-[#D9722B] text-left"
          />
          <input
            type="text"
            value={verify}
            onChange={(e) => setVerify(e.target.value)}
            placeholder={ar ? 'الإيميل أو رقم الواتساب اللي طلبت بيه' : 'Email or WhatsApp used for the order'}
            aria-label={ar ? 'الإيميل أو رقم الواتساب للتحقق' : 'Email or WhatsApp for verification'}
            className="flex-1 min-w-0 px-4 py-3 rounded-2xl border-2 border-zinc-900 dark:border-zinc-600 bg-white dark:bg-[#1C1C1C] text-sm font-bold outline-none focus:border-[#D9722B]"
          />
          <button
            type="submit"
            disabled={searching}
            aria-disabled={!turnstileReady || !query.trim() || (!verify.trim() && !signedIn)}
            className={`min-h-11 shrink-0 inline-flex items-center gap-1.5 px-5 py-3 rounded-2xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-black border-2 border-zinc-900 dark:border-zinc-700 ${!turnstileReady || !query.trim() || (!verify.trim() && !signedIn) ? 'opacity-60' : ''}`}
          >
            <Search className="w-4 h-4" strokeWidth={2} />
            {searching ? (ar ? 'جاري البحث...' : 'Searching...') : (ar ? 'تتبع' : 'Track')}
          </button>
        </form>

        <TurnstileWidget
          action="order_track"
          onToken={(token) => {
            turnstileTokenRef.current = token;
            setTurnstileReady(Boolean(token));
            if (token && pendingSearchRef.current) {
              const pending = pendingSearchRef.current;
              pendingSearchRef.current = null;
              setError('');
              void search(pending.code, pending.factor);
            }
          }}
          resetRef={turnstileResetRef}
          theme="auto"
          language={lang}
          className="flex justify-center"
        />

        {error ? (
          <p className="text-sm font-black text-rose-700 dark:text-rose-300 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-2xl px-4 py-3 text-center">
            {error}
          </p>
        ) : null}

        {results && results.length > 0 ? (
          <section className="space-y-4" aria-label={ar ? 'نتيجة التتبع' : 'Tracking result'}>
            {results.map((order) => (
              <OrderCard key={order.orderCode || order.slug} order={order} />
            ))}
          </section>
        ) : null}

        {signedIn ? (
          <section className="space-y-4" aria-label={ar ? 'طلباتي' : 'My orders'}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-black text-lg">{ar ? 'طلباتي' : 'My orders'}</h2>
              <button
                type="button"
                onClick={() => void refreshMine()}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#262626] text-xs font-black border-2 border-zinc-300 dark:border-zinc-600 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={2} />
                {ar ? 'تحديث الحالة' : 'Refresh status'}
              </button>
            </div>
            {mineState === 'loading' && myOrders.length === 0 ? (
              <p className="text-sm font-bold opacity-70 text-center bg-white dark:bg-[#1C1C1C] border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-2xl px-4 py-6">
                {ar ? 'جاري تحميل طلباتك...' : 'Loading your orders...'}
              </p>
            ) : mineState === 'error' && myOrders.length === 0 ? (
              <p className="text-sm font-bold text-rose-700 dark:text-rose-300 text-center bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-2xl px-4 py-6">
                {ar ? 'تعذّر تحميل طلباتك دلوقتي — اتأكد من الاتصال وجرّب «تحديث الحالة».' : 'Could not load your orders right now — check your connection and tap “Refresh status”.'}
              </p>
            ) : myOrders.length === 0 && unsyncedOrders.length === 0 ? (
              <p className="text-sm font-bold opacity-70 text-center bg-white dark:bg-[#1C1C1C] border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-2xl px-4 py-6">
                {ar ? 'لسه مفيش طلبات مرتبطة بحسابك — أول ما تطلب موقع هيظهر هنا وتقدر تتبع حالته.' : 'No orders are linked to your account yet — once you order a store it will appear here.'}
              </p>
            ) : (
              myOrders.map((order) => (
                <OrderCard key={order.orderCode || order.slug} order={order} />
              ))
            )}
            <UnsyncedLocalOrderNotices
              orders={unsyncedOrders}
              isDarkMode={document.documentElement.classList.contains('dark')}
              onChanged={() => void refreshMine()}
            />
          </section>
        ) : (
          <p className="text-xs font-bold opacity-60 text-center leading-relaxed">
            {ar ? 'سجّل دخول بجوجل من الشريط العلوي عشان تشوف كل طلباتك ومتاجرك هنا تلقائياً.' : 'Sign in with Google from the top bar to see all your orders and stores here automatically.'}
          </p>
        )}

        <div className="text-center">
          <button
            type="button"
            onClick={() => {
              playClick();
              onBackHome();
            }}
            className="text-sm font-black text-[#C2410C] dark:text-orange-300 hover:underline"
          >
            {ar ? 'الرجوع للرئيسية' : 'Back to home'}
          </button>
        </div>
      </div>
    </main>
  );
};
