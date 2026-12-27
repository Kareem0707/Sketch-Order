// Sketch Order — Module 3 (frontend): partner dashboard (/partner).
//
// Lazy route component (coordinator wires it in App.tsx + routing.ts;
// this file owns no router edits). A partner signs in with Google
// (primary — the email Kareem linked to their coupon) or with a PIN
// tab (agreed partner email + PIN + Turnstile; a coupon code
// alone never signs a partner in). The dashboard shows ONLY the
// partner's own coupon, clients (whitelisted fields — never customer
// PII, never platform net, even if the API sent them), commission
// KPIs, a share kit, and payout history.
//
// API (backend module owns these; parsed defensively, camelCase and
// snake_case aliases accepted):
//   GET  /api/partner/dashboard   (credentials: include; Bearer
//        Google credential / PIN token when available)
//   POST /api/partner/pin-login   { email, pin,
//        turnstileToken } (credentials: include; may set a cookie
//        and/or return a token kept in sessionStorage only)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageSkeleton, useSlowLoading } from '../components/common/PageSkeleton';
import {
  AlertCircle,
  BadgePercent,
  Banknote,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  MessageCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { SITE_URL } from '../config/siteUrl';
import { useLanguage } from '../i18n';
import { ClientGoogleSignIn } from '../components/ClientGoogleSignIn';
import { TurnstileWidget } from '../components/security/TurnstileWidget';
import { turnstileLocalBlock } from '../utils/turnstile-loader';
import { PARTNER_GOOGLE_CREDENTIAL_KEY, PARTNER_SESSION_HINT_KEY, PARTNER_SESSION_CHANGE_EVENT } from '../lib/userScope';
import { formatCurrency, formatDateArLatin, formatNum } from '../utils/format-numbers';

const PARTNER_PIN_ACTION = 'partner_pin_login' as const;

// ATOM07: the partner PIN token lives in MEMORY only — never
// localStorage/sessionStorage (same rule as the admin cookie).
// The pin-login response also sets the HttpOnly cookie the
// dashboard fetch already sends (credentials:'include'), so a
// reload re-authenticates by cookie; the in-memory Bearer is
// only a same-page supplement. Legacy stored tokens are wiped.
const LEGACY_PIN_TOKEN_KEY = 'sketch_partner_token';
let partnerPinTokenMemory = '';
try {
  sessionStorage.removeItem(LEGACY_PIN_TOKEN_KEY);
  localStorage.removeItem(LEGACY_PIN_TOKEN_KEY);
} catch {
  // Storage unavailable — nothing to wipe.
}

// ---------------------------------------------------------------------------
// Local ar/en dictionary (full parity; no new locale keys needed)
// ---------------------------------------------------------------------------

const STR = {
  ar: {
    title: 'لوحة الشريك',
    subtitle: 'تابع كوبونك وعملاءك وعمولاتك أول بأول',
    loading: 'جاري تحميل لوحتك…',
    googleTab: 'الدخول بـ Google',
    pinTab: 'الدخول برقم سري PIN',
    googleHint: 'سجّل بنفس إيميل Google اللي مربوط بكوبونك.',
    pinHint: 'اكتب الإيميل المتفق عليه والرقم السري اللي استلمته.',
    identifier: 'الإيميل المتفق عليه',
    identifierPlaceholder: 'partner@example.com',
    pin: 'الرقم السري PIN',
    pinPlaceholder: 'الرقم السري',
    pinSubmit: 'دخول',
    pinChecking: 'جاري التحقق…',
    turnstileWait: 'استنى لحظة — التحقق الأمني لسه بيجهّز. لو ظهرت خانة تحقق كمّلها وبعدين ابعت تاني.',
    notPartner: 'الحساب ده مش مربوط بأي كوبون شريك. اتأكد إنك داخل بنفس الإيميل اللي اتسجل بيه الكوبون، أو جرّب الدخول بالرقم السري.',
    pinWrong: 'بيانات الدخول مش مظبوطة — راجع الإيميل المتفق عليه والرقم السري وجرّب تاني.',
    serverError: 'حصلت مشكلة في السيرفر — جرّب تاني بعد لحظات.',
    offline: 'مفيش اتصال بالسيرفر دلوقتي — اتأكد من النت وجرّب تاني.',
    notReady: 'لوحة الشركاء لسه بتتجهز على السيرفر — جرّب تاني بعد شوية أو كلّم فريق سكتش أوردر.',
    refresh: 'تحديث',
    hello: 'أهلاً',
    yourCode: 'كود الكوبون بتاعك',
    discountForClients: 'خصم لعملاءك',
    copyCode: 'نسخ الكود',
    copyLink: 'نسخ لينك المشاركة',
    copied: 'اتنسخ',
    copyFailed: 'النسخ فشل — انسخ يدوياً.',
    whatsappShare: 'مشاركة واتساب',
    shareKit: 'شارك كوبونك',
    shareKitHint: 'أي عميل يدخل من اللينك ده أو يستخدم الكود، عمولته بتتحسب لك بعد تفعيل طلبه.',
    kpiClients: 'عملاء مفعّلين',
    kpiEarned: 'عمولة مستحقة إجمالاً',
    kpiPaid: 'اتدفع لك',
    kpiRemaining: 'المتبقي لك',
    pendingChip: 'بانتظار المراجعة',
    clientsTitle: 'عملاءك',
    clientsEmpty: 'لسه مفيش عملاء استخدموا الكوبون — شارك اللينك وابدأ.',
    colRef: 'المرجع',
    colPlan: 'الباقة',
    colPaid: 'قيمة الطلب بعد الخصم',
    colCommission: 'عمولتك',
    colStatus: 'الحالة',
    colDate: 'التاريخ',
    payoutsTitle: 'سجل الصرف',
    payoutsEmpty: 'لسه مفيش صرف مسجل — أول ما يتحولك مبلغ هيظهر هنا.',
    reference: 'مرجع',
    payoutDetails: 'بيانات تحويل العمولة',
    referenceImage: 'صورة مرجع التحويل',
    commissionRulePercent: 'عمولتك نسبة من قيمة الطلب بعد الخصم',
    commissionRuleFixed: 'عمولتك مبلغ ثابت على كل طلب مفعّل',
    statusApproved: 'مفعّل',
    statusPending: 'بانتظار المراجعة',
    statusRejected: 'مرفوض',
    statusCancelled: 'ملغي',
    planEconomy: 'الاقتصادية',
    planPro: 'الاحترافية',
    planCustom: 'المخصصة',
    methodInstapay: 'InstaPay',
    methodVodafone: 'Vodafone Cash',
    methodBank: 'تحويل بنكي',
    methodCash: 'كاش',
    waMessage: (code: string, pct: number, link: string) =>
      `اعمل متجرك الإلكتروني مع Sketch Order واستخدم كود ${code} عشان تاخد خصم ${pct}٪: ${link}`,
    langToggle: 'English',
  },
  en: {
    title: 'Partner dashboard',
    subtitle: 'Track your coupon, clients and commissions',
    loading: 'Loading your dashboard…',
    googleTab: 'Sign in with Google',
    pinTab: 'Sign in with PIN',
    googleHint: 'Sign in with the Google email linked to your coupon.',
    pinHint: 'Enter the agreed email and the PIN you received.',
    identifier: 'Agreed email',
    identifierPlaceholder: 'partner@example.com',
    pin: 'PIN',
    pinPlaceholder: 'Your PIN',
    pinSubmit: 'Sign in',
    pinChecking: 'Checking…',
    turnstileWait: 'One moment — the security check is still loading. Complete it if shown, then submit again.',
    notPartner: 'This account is not linked to any partner coupon. Make sure you use the email registered with the coupon, or try PIN sign-in.',
    pinWrong: 'Those sign-in details are not right — check the agreed email and PIN, then try again.',
    serverError: 'Something went wrong on the server — try again in a moment.',
    offline: 'No connection to the server right now — check your internet and try again.',
    notReady: 'The partner dashboard is still being set up on the server — try again later or contact the Sketch Order team.',
    refresh: 'Refresh',
    hello: 'Hello',
    yourCode: 'Your coupon code',
    discountForClients: 'discount for your clients',
    copyCode: 'Copy code',
    copyLink: 'Copy share link',
    copied: 'Copied',
    copyFailed: 'Copy failed — copy it manually.',
    whatsappShare: 'Share on WhatsApp',
    shareKit: 'Share your coupon',
    shareKitHint: 'Any client who joins through this link or uses the code earns you commission once their order is approved.',
    kpiClients: 'Approved clients',
    kpiEarned: 'Total commission earned',
    kpiPaid: 'Paid to you',
    kpiRemaining: 'Remaining for you',
    pendingChip: 'pending review',
    clientsTitle: 'Your clients',
    clientsEmpty: 'No clients have used your coupon yet — share the link to get started.',
    colRef: 'Reference',
    colPlan: 'Plan',
    colPaid: 'Order value after discount',
    colCommission: 'Your commission',
    colStatus: 'Status',
    colDate: 'Date',
    payoutsTitle: 'Payout history',
    payoutsEmpty: 'No payouts recorded yet — transfers will appear here.',
    reference: 'Ref',
    payoutDetails: 'Commission payout details',
    referenceImage: 'Transfer reference image',
    commissionRulePercent: 'Your commission is a percentage of the order value after discount',
    commissionRuleFixed: 'Your commission is a fixed amount per approved order',
    statusApproved: 'Approved',
    statusPending: 'Pending review',
    statusRejected: 'Rejected',
    statusCancelled: 'Cancelled',
    planEconomy: 'Economy',
    planPro: 'Pro',
    planCustom: 'Custom',
    methodInstapay: 'InstaPay',
    methodVodafone: 'Vodafone Cash',
    methodBank: 'Bank transfer',
    methodCash: 'Cash',
    waMessage: (code: string, pct: number, link: string) =>
      `Build your online store with Sketch Order and use code ${code} for ${pct}% off: ${link}`,
    langToggle: 'Arabic',
  },
} as const;

type Strings = {
  [K in keyof (typeof STR)['ar']]: (typeof STR)['ar'][K] extends (
    ...args: never[]
  ) => string
    ? (typeof STR)['ar'][K]
    : string;
};

// ---------------------------------------------------------------------------
// Whitelisted view models — customer PII and platform net are never
// read into state, so they can never render even if the API sent them.
// ---------------------------------------------------------------------------

interface PartnerClient {
  ref: string;
  plan: string;
  paidAmount: number;
  commission: number;
  status: string;
  createdAt: string;
}

interface PartnerPayout {
  id: string;
  amount: number;
  method: string;
  reference: string;
  referenceImageUrl: string;
  createdAt: string;
}

interface PartnerDashboard {
  name: string;
  code: string;
  discountPct: number;
  commissionType: 'none' | 'percent' | 'fixed';
  commissionValue: number;
  approvedClients: number;
  pendingClients: number;
  commissionEarned: number;
  commissionPaid: number;
  commissionRemaining: number;
  payoutMethod: string;
  payoutNumber: string;
  clients: PartnerClient[];
  payouts: PartnerPayout[];
}

type Rec = Record<string, unknown>;
const asRec = (v: unknown): Rec =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {};
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function num(...values: unknown[]): number {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return 0;
}

function numOrNull(...values: unknown[]): number | null {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}

function str(...values: unknown[]): string {
  for (const v of values) {
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
}

export function parseDashboard(payload: unknown): PartnerDashboard {
  const root = asRec(payload);
  const data = asRec(root.data ?? root);
  const partner = asRec(data.partner ?? data.coupon);
  const kpis = asRec(data.kpis ?? data.totals ?? data.summary ?? data.stats);
  // Root-cause fix (2026-12-27): /api/partner/dashboard returns
  // { partner:{name,email}, totals, coupons:[{code,discountPct,
  // analytics,orders,payouts}] }. The old parser only read flat
  // top-level fields, so a real M10 sale rendered code='' discount=0
  // and every KPI/client/payout as zero. Aggregate every own coupon.
  const coupons = asArr(data.coupons).map(asRec);
  const primary = coupons[0] ?? {};

  const rawClients = coupons.length
    ? coupons.flatMap((coupon) => asArr(coupon.orders ?? coupon.clients ?? coupon.uses))
    : asArr(data.clients ?? data.orders ?? data.uses);
  const clients: PartnerClient[] = rawClients.map((raw) => {
    const o = asRec(raw);
    const statusRaw = str(o.statusAr, o.status, o.orderStatus, o.order_status).toLowerCase();
    const status =
      statusRaw.includes('مقبول') || ['approved','approved_building','deployed_live','active','paid','completed'].includes(statusRaw)
        ? 'approved'
        : statusRaw.includes('مرفوض') || statusRaw === 'rejected'
          ? 'rejected'
          : statusRaw.includes('ملغي') || statusRaw === 'cancelled' || statusRaw === 'canceled'
            ? 'cancelled'
            : 'pending';
    return {
      ref: str(o.ref, o.orderRef, o.order_ref, o.orderCode, o.order_code, o.displayId, o.id),
      plan: str(o.planNameAr, o.plan, o.planId, o.plan_id, o.package, o.selectedPlan).toLowerCase(),
      paidAmount: num(o.paidAmount, o.paid_amount, o.paid, o.amount, o.net, o.total, o.orderValue, o.order_value),
      commission: num(o.commission, o.commissionAmount, o.commission_amount, o.commissionEgp, o.commission_egp),
      status,
      createdAt: str(o.createdAt, o.created_at, o.dateCairo, o.date, o.approvedAt, o.approved_at),
    };
  });

  const rawPayouts = coupons.length
    ? coupons.flatMap((coupon) => asArr(coupon.payouts ?? coupon.ledger ?? coupon.payoutHistory))
    : asArr(data.payouts ?? data.ledger ?? data.payoutHistory);
  const payouts: PartnerPayout[] = rawPayouts.map((raw) => {
    const p = asRec(raw);
    const reference = str(p.reference, p.referenceNumber, p.reference_number, p.ref);
    return {
      id: str(p.id, p.payoutId, p.payout_id, reference, p.createdAt, p.created_at),
      amount: num(p.amount, p.amountEgp, p.amount_egp, p.paidAmount, p.paid_amount),
      method: str(p.method, p.payoutMethod, p.payout_method).toLowerCase(),
      reference: reference.startsWith('partner-payouts/') ? '' : reference,
      referenceImageUrl: str(p.referenceImageUrl, p.reference_image_url, p.receiptUrl, p.imageUrl),
      createdAt: str(p.createdAt, p.created_at, p.dateCairo, p.date, p.paidAt, p.paid_at),
    };
  });

  const sumAnalytics = (key: string) => coupons.reduce((sum, coupon) => sum + num(asRec(coupon.analytics)[key]), 0);
  const approvedFromClients = clients.filter((c) => c.status === 'approved').length;
  const pendingFromClients = clients.filter((c) => c.status === 'pending').length;
  const earned =
    num(kpis.commissionEarned, kpis.commission_earned, kpis.commissionDue, kpis.commission_due, kpis.earned, kpis.totalCommission, kpis.total_commission, data.commissionEarned, data.commissionDue) ||
    sumAnalytics('earned') ||
    clients.filter((c) => c.status === 'approved').reduce((sum, c) => sum + c.commission, 0);
  const paid =
    num(kpis.commissionPaid, kpis.commission_paid, kpis.paidOut, kpis.paid_out, data.commissionPaid, data.commission_paid) ||
    sumAnalytics('paidOut') ||
    payouts.reduce((sum, p) => sum + p.amount, 0);
  const typeRaw = str(primary.commissionType, primary.commission_type, partner.commissionType, partner.commission_type, data.commissionType, data.commission_type).toLowerCase();

  return {
    name: str(partner.name, partner.partnerName, data.partnerName, data.name),
    code: str(primary.code, primary.couponCode, primary.coupon_code, partner.code, partner.couponCode, partner.coupon_code, data.code, data.couponCode, data.coupon_code).toUpperCase(),
    discountPct: num(primary.discountPct, primary.discount_pct, partner.discountPct, partner.discount_pct, data.discountPct, data.discount_pct),
    commissionType:
      typeRaw === 'percent' || typeRaw === 'percentage' || typeRaw === 'pct'
        ? 'percent'
        : typeRaw === 'fixed' || typeRaw === 'flat' || typeRaw === 'amount'
          ? 'fixed'
          : 'none',
    commissionValue: num(primary.commissionValue, primary.commission_value, partner.commissionValue, partner.commission_value, data.commissionValue, data.commission_value),
    approvedClients:
      num(kpis.approvedClients, kpis.approved_clients, kpis.approvedCount, kpis.approvedUses, kpis.approved_uses, kpis.clients, data.approvedClients) ||
      sumAnalytics('approvedCount') || approvedFromClients,
    pendingClients:
      num(kpis.pendingClients, kpis.pending_clients, kpis.pendingCount, kpis.pendingUses, kpis.pending_uses, data.pendingClients) ||
      sumAnalytics('pendingCount') || pendingFromClients,
    commissionEarned: earned,
    commissionPaid: paid,
    commissionRemaining:
      numOrNull(kpis.commissionRemaining, kpis.commission_remaining, kpis.remaining, data.commissionRemaining) ??
      (coupons.length ? sumAnalytics('remaining') : Math.max(0, earned - paid)),
    payoutMethod: str(primary.partnerPayoutMethod, primary.partner_payout_method, partner.payoutMethod, partner.partnerPayoutMethod, data.partnerPayoutMethod).toLowerCase(),
    payoutNumber: str(primary.partnerPayoutNumber, primary.partner_payout_number, partner.payoutNumber, partner.partnerPayoutNumber, data.partnerPayoutNumber),
    clients,
    payouts,
  };
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export interface PartnerDashboardPageProps {
  onBackToHome?: () => void;
}

type Phase = 'loading' | 'gate' | 'dashboard';

export const PartnerDashboardPage: React.FC<PartnerDashboardPageProps> = ({ onBackToHome }) => {
  const { lang, setLang } = useLanguage();
  const s: Strings = STR[lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  const [phase, setPhase] = useState<Phase>('loading');
  const slowLoading = useSlowLoading(phase === 'loading');
  const [dashboard, setDashboard] = useState<PartnerDashboard | null>(null);
  const [gateError, setGateError] = useState('');
  const [tab, setTab] = useState<'google' | 'pin'>('google');
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const copiedTimer = useRef<number | null>(null);
  const loadSeq = useRef(0);

  const egp = useCallback((v: number) => formatCurrency(Math.round(v), lang === 'en' ? 'en' : 'ar'), [lang]);
  const cairoDate = useCallback(
    (iso: string) =>
      iso
        ? formatDateArLatin(iso, {
            day: 'numeric', month: 'short', year: 'numeric',
            hour: 'numeric', minute: '2-digit',
          })
        : '—',
    [],
  );

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    try {
      const pinToken = partnerPinTokenMemory;
      const googleToken = sessionStorage.getItem(PARTNER_GOOGLE_CREDENTIAL_KEY);
      const token = pinToken || googleToken;
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Session storage unavailable — cookie auth still applies.
    }
    return headers;
  }, []);

  const loadDashboard = useCallback(
    async (opts?: { silentGate?: boolean }): Promise<boolean> => {
      const seq = ++loadSeq.current;
      try {
        const res = await fetch('/api/partner/dashboard', {
          credentials: 'include',
          headers: { ...authHeaders() },
        });
        if (seq !== loadSeq.current) return false;
        if (res.status === 401) {
          setPhase('gate');
          if (!opts?.silentGate) setGateError('');
          return false;
        }
        if (res.status === 403) {
          setPhase('gate');
          setGateError(STR[lang].notPartner);
          return false;
        }
        if (res.status === 404 || res.status === 501) {
          setPhase('gate');
          setGateError(STR[lang].notReady);
          return false;
        }
        if (!res.ok) {
          setPhase((prev) => (prev === 'dashboard' ? prev : 'gate'));
          setGateError(STR[lang].serverError);
          return false;
        }
        const payload: unknown = await res.json().catch(() => null);
        if (seq !== loadSeq.current) return false;
        const parsed = parseDashboard(payload);
        if (!parsed.code && parsed.clients.length === 0 && !parsed.name) {
          // Nothing partner-shaped came back. Only call it
          // "not a partner" when an identity actually exists —
          // an anonymous first visit just sees the clean gate.
          let hasIdentity = false; try { hasIdentity = Boolean(sessionStorage.getItem(PARTNER_GOOGLE_CREDENTIAL_KEY)); } catch {}
          try {
            hasIdentity = hasIdentity || Boolean(partnerPinTokenMemory);
          } catch {}
          setPhase('gate');
          setGateError(hasIdentity ? STR[lang].notPartner : '');
          return false;
        }
        setDashboard(parsed);
        setGateError('');
        setPhase('dashboard');
        return true;
      } catch {
        if (seq !== loadSeq.current) return false;
        setPhase((prev) => (prev === 'dashboard' ? prev : 'gate'));
        setGateError(STR[lang].offline);
        return false;
      }
    },
    [authHeaders, lang],
  );

  // First paint: cookie / PIN token / stored Google credential may
  // already authenticate — try the dashboard before showing the gate.
  useEffect(() => {
    void loadDashboard({ silentGate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
  }, []);

  const submitPin = async () => {
    if (turnstileLocalBlock(PARTNER_PIN_ACTION, turnstileToken)) {
      setGateError(s.turnstileWait);
      return;
    }
    const id = identifier.trim();
    if (!id.includes('@') || !pin.trim()) {
      setGateError(s.pinWrong);
      return;
    }
    setPinSubmitting(true);
    setGateError('');
    try {
      const res = await fetch('/api/partner/pin-login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: id.toLowerCase(),
          pin: pin.trim(),
          turnstileToken,
        }),
      });
      const payload: unknown = await res.json().catch(() => null);
      const rec = asRec(payload);
      if (res.status === 404 || res.status === 501) {
        setGateError(s.notReady);
        return;
      }
      if (!res.ok || rec.ok === false) {
        setGateError(
          str(rec.errorAr, rec.messageAr) ||
            (res.status === 401 || res.status === 403 ? s.pinWrong : s.serverError),
        );
        return;
      }
      const token = str(rec.token, rec.accessToken, rec.access_token, asRec(rec.data).token);
      if (token) partnerPinTokenMemory = token;
      try { sessionStorage.removeItem(PARTNER_GOOGLE_CREDENTIAL_KEY); localStorage.setItem(PARTNER_SESSION_HINT_KEY, '1'); } catch {}
      window.dispatchEvent(new CustomEvent(PARTNER_SESSION_CHANGE_EVENT));
      setPin('');
      const ok = await loadDashboard();
      if (!ok) setGateError((prev) => prev || s.serverError);
    } catch {
      setGateError(s.offline);
    } finally {
      setPinSubmitting(false);
      // Turnstile tokens are single-use — mint a fresh one.
      turnstileResetRef.current?.();
    }
  };

  const logoutPartner = async () => {
    partnerPinTokenMemory = '';
    try { sessionStorage.removeItem(PARTNER_GOOGLE_CREDENTIAL_KEY); localStorage.removeItem(PARTNER_SESSION_HINT_KEY); } catch {}
    await fetch('/api/partner/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
    window.dispatchEvent(new CustomEvent(PARTNER_SESSION_CHANGE_EVENT));
    setDashboard(null);
    setIdentifier('');
    setPin('');
    setGateError('');
    setPhase('gate');
  };

  const shareLink = dashboard?.code
    ? `${SITE_URL}/?promo=${encodeURIComponent(dashboard.code)}`
    : '';

  const handleCopy = async (key: string, text: string) => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(key);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopiedKey(''), 2000);
    } else {
      setGateError(s.copyFailed);
    }
  };

  const planLabel = (plan: string): string => {
    if (plan === 'economy' || plan === 'standard') return s.planEconomy;
    if (plan === 'pro') return s.planPro;
    if (plan === 'custom' || plan === 'custom_3d') return s.planCustom;
    return plan || '—';
  };

  const statusMeta = (status: string): { label: string; cls: string } => {
    if (['approved', 'active', 'paid', 'completed'].includes(status)) {
      return { label: s.statusApproved, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    if (status === 'rejected') return { label: s.statusRejected, cls: 'bg-rose-50 text-rose-700 border-rose-200' };
    if (status === 'cancelled' || status === 'canceled') {
      return { label: s.statusCancelled, cls: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
    return { label: s.statusPending, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  };

  const methodLabel = (method: string): string => {
    if (method === 'instapay') return s.methodInstapay;
    if (method === 'vodafone_cash') return s.methodVodafone;
    if (method === 'bank') return s.methodBank;
    if (method === 'cash') return s.methodCash;
    return method || '—';
  };

  const kpis = useMemo(() => {
    if (!dashboard) return [];
    return [
      { label: s.kpiClients, value: formatNum(dashboard.approvedClients), icon: <Users className="w-4 h-4" />, sub: dashboard.pendingClients > 0 ? `${formatNum(dashboard.pendingClients)} ${s.pendingChip}` : '' },
      { label: s.kpiEarned, value: egp(dashboard.commissionEarned), icon: <BadgePercent className="w-4 h-4" />, sub: '' },
      { label: s.kpiPaid, value: egp(dashboard.commissionPaid), icon: <Banknote className="w-4 h-4" />, sub: '' },
      { label: s.kpiRemaining, value: egp(dashboard.commissionRemaining), icon: <Wallet className="w-4 h-4" />, sub: '' },
    ];
  }, [dashboard, s, egp]);

  const cardCls =
    'bg-white dark:bg-[#141517] border border-[#E6E3DC] dark:border-[#2A2D31] rounded-2xl';
  const inputCls =
    'w-full px-3 py-2.5 text-sm font-bold text-[#141517] dark:text-white bg-white dark:bg-[#1C1C1C] border border-[#E6E3DC] dark:border-[#333333] rounded-xl outline-none focus:border-[#F97316] placeholder:text-[#5A5E68]/70 placeholder:font-normal';
  const btnAccent =
    'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-sm font-black border-[1.5px] border-[#141517] shadow-[2px_2px_0_#141517] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50 disabled:pointer-events-none';
  const btnGhost =
    'inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1C1C1C] hover:bg-[#FAF9F6] dark:hover:bg-[#222222] text-[#141517] dark:text-white text-xs font-black border border-[#E6E3DC] dark:border-[#333333] transition-colors disabled:opacity-50 disabled:pointer-events-none';

  return (
    <div dir={dir} className="min-h-screen bg-[#FAF9F6] dark:bg-[#0D0F12] text-[#141517] dark:text-white font-sans overflow-x-clip">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:py-10">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-black flex items-center gap-2">
              <Share2 className="w-6 h-6 text-[#C2410C] shrink-0" />
              {s.title}
            </h1>
            <p className="text-sm font-bold text-[#5A5E68] dark:text-white/60 mt-1">{s.subtitle}</p>
          </div>
          <div className="flex gap-2">
            {phase === 'dashboard' && (
              <button type="button" className={btnGhost} onClick={() => void loadDashboard()}>
                <RefreshCw className="w-3.5 h-3.5" /> {s.refresh}
              </button>
            )}
            <button
              type="button"
              className={btnGhost}
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            >
              {s.langToggle}
            </button>
            {onBackToHome && (
              <button type="button" className={btnGhost} onClick={onBackToHome}>
                Sketch Order
              </button>
            )}
          </div>
        </header>

        {phase === 'loading' && (
          <div className="mt-8 overflow-hidden rounded-3xl">
            <PageSkeleton
              compact
              label={s.loading}
              slow={slowLoading}
              slowLabel={lang === 'ar' ? 'التحميل طول شوية — اتأكد من النت وحاول تاني.' : 'This is taking longer than usual. Check your connection and retry.'}
              retryLabel={lang === 'ar' ? 'حاول تاني' : 'Retry'}
              onRetry={() => void loadDashboard({ silentGate: true })}
            />
          </div>
        )}

        {phase === 'gate' && (
          <div className={`${cardCls} mt-8 mx-auto w-full max-w-md p-5 sm:p-6 shadow-[3px_3px_0_#141517] border-[1.5px] border-[#141517] dark:border-[#333333]`}>
            <div className="grid grid-cols-2 gap-2" role="tablist" aria-label={s.title}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'google'}
                className={`min-h-11 px-3 py-2.5 rounded-xl text-xs font-black border transition-colors ${
                  tab === 'google'
                    ? 'bg-[#141517] text-white border-[#141517]'
                    : 'bg-white dark:bg-[#1C1C1C] text-[#141517] dark:text-white border-[#E6E3DC] dark:border-[#333333]'
                }`}
                onClick={() => setTab('google')}
              >
                {s.googleTab}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'pin'}
                className={`min-h-11 px-3 py-2.5 rounded-xl text-xs font-black border transition-colors inline-flex items-center justify-center gap-1.5 ${
                  tab === 'pin'
                    ? 'bg-[#141517] text-white border-[#141517]'
                    : 'bg-white dark:bg-[#1C1C1C] text-[#141517] dark:text-white border-[#E6E3DC] dark:border-[#333333]'
                }`}
                onClick={() => setTab('pin')}
              >
                <KeyRound className="w-3.5 h-3.5" /> {s.pinTab}
              </button>
            </div>

            {gateError && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-sm font-bold text-amber-900 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{gateError}</span>
              </p>
            )}

            {tab === 'google' ? (
              <div className="mt-5 space-y-3 text-center">
                <p className="text-sm font-bold text-[#5A5E68] dark:text-white/60 flex items-center justify-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#C2410C]" /> {s.googleHint}
                </p>
                <div className="flex justify-center min-h-[44px]">
                  <ClientGoogleSignIn
                    isolatedPartner
                    width={280}
                    onAuthChange={(profile) => {
                      if (profile) { partnerPinTokenMemory = ''; void loadDashboard(); }
                    }}
                  />
                </div>
              </div>
            ) : (
              <form
                autoComplete="off"
                className="mt-5 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitPin();
                }}
              >
                <p className="text-sm font-bold text-[#5A5E68] dark:text-white/60">{s.pinHint}</p>
                <label className="block">
                  <span className="block text-xs font-black mb-1">{s.identifier}</span>
                  <input
                    className={`${inputCls} tabular-nums`}
                    dir="ltr"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={s.identifierPlaceholder}
                    autoComplete="off" name="sketch-partner-email" data-lpignore="true"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-black mb-1">{s.pin}</span>
                  <input
                    className={`${inputCls} tabular-nums`}
                    dir="ltr"
                    type="password"
                    inputMode="numeric"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder={s.pinPlaceholder}
                    autoComplete="one-time-code" name="sketch-partner-pin" data-lpignore="true"
                  />
                </label>
                <TurnstileWidget
                  action={PARTNER_PIN_ACTION}
                  onToken={setTurnstileToken}
                  language={lang}
                  resetRef={turnstileResetRef}
                />
                <button
                  type="submit"
                  className={`${btnAccent} w-full`}
                  disabled={pinSubmitting || turnstileLocalBlock(PARTNER_PIN_ACTION, turnstileToken)}
                >
                  {pinSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  {pinSubmitting ? s.pinChecking : s.pinSubmit}
                </button>
              </form>
            )}
          </div>
        )}

        {phase === 'dashboard' && dashboard && (
          <main className="mt-6 space-y-5">
            {/* Share kit header */}
            <section className={`${cardCls} p-5 shadow-[3px_3px_0_#141517] border-[1.5px] border-[#141517] dark:border-[#333333]`} aria-label={s.shareKit}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#5A5E68] dark:text-white/60">
                    {s.hello}{dashboard.name ? ` ${dashboard.name}` : ''}
                  </p>
                  <p className="mt-1 text-xs font-black text-[#5A5E68] dark:text-white/60">{s.yourCode}</p>
                  <p className="text-3xl font-black tracking-wide tabular-nums break-all">
                    <bdi dir="ltr">{dashboard.code}</bdi>
                  </p>
                  <p className="mt-1 text-sm font-bold tabular-nums">
                    {formatNum(dashboard.discountPct)}٪ {s.discountForClients}
                    {dashboard.commissionType !== 'none' && (
                      <span className="block text-xs text-[#5A5E68] dark:text-white/60 mt-0.5">
                        {dashboard.commissionType === 'percent'
                          ? `${s.commissionRulePercent} (${formatNum(dashboard.commissionValue)}٪)`
                          : `${s.commissionRuleFixed} (${egp(dashboard.commissionValue)})`}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex flex-col gap-2 w-full sm:w-auto">
                  <button type="button" className={btnGhost} onClick={() => void handleCopy('code', dashboard.code)}>
                    {copiedKey === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'code' ? s.copied : s.copyCode}
                  </button>
                  <button type="button" className={btnGhost} onClick={() => void handleCopy('link', shareLink)}>
                    {copiedKey === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                    {copiedKey === 'link' ? s.copied : s.copyLink}
                  </button>
                  <a
                    className={btnAccent}
                    href={`https://wa.me/?text=${encodeURIComponent(s.waMessage(dashboard.code, dashboard.discountPct, shareLink))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="w-4 h-4" /> {s.whatsappShare}
                  </a>
                  <button type="button" className={btnGhost} onClick={() => void logoutPartner()}>
                    {lang === 'ar' ? 'تسجيل خروج الشريك' : 'Partner sign out'}
                  </button>
                </div>
              </div>
              <p className="mt-3 text-[11px] font-bold text-[#5A5E68] dark:text-white/60 break-all">
                <bdi dir="ltr" className="tabular-nums">{shareLink}</bdi>
              </p>
              <p className="mt-1 text-xs font-bold text-[#5A5E68] dark:text-white/60">{s.shareKitHint}</p>
              {(dashboard.payoutMethod || dashboard.payoutNumber) && (
                <p className="mt-2 text-xs font-black text-[#5A5E68] dark:text-white/70">
                  {s.payoutDetails}: {methodLabel(dashboard.payoutMethod)}
                  {dashboard.payoutNumber && <> · <bdi dir="ltr" className="tabular-nums">{dashboard.payoutNumber}</bdi></>}
                </p>
              )}
              {gateError && (
                <p role="alert" className="mt-2 text-sm font-bold text-rose-700 dark:text-rose-400">{gateError}</p>
              )}
            </section>

            {/* 4 KPI cards */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="KPIs">
              {kpis.map((kpi, i) => (
                <div
                  key={kpi.label}
                  className={`${cardCls} p-4 ${i === 3 ? 'bg-[#141517]! text-white border-[#141517]' : ''}`}
                >
                  <p className={`flex items-center gap-1.5 text-[11px] font-black ${i === 3 ? 'text-white/70' : 'text-[#5A5E68] dark:text-white/60'}`}>
                    {kpi.icon} {kpi.label}
                  </p>
                  <p className="mt-1 text-xl sm:text-2xl font-black tabular-nums break-words">{kpi.value}</p>
                  {kpi.sub && (
                    <p className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 tabular-nums">{kpi.sub}</p>
                  )}
                </div>
              ))}
            </section>

            {/* Clients */}
            <section aria-label={s.clientsTitle}>
              <h2 className="font-black text-lg mb-2">
                {s.clientsTitle} ({formatNum(dashboard.clients.length)})
              </h2>
              {dashboard.clients.length === 0 ? (
                <div className={`${cardCls} border-dashed p-8 text-center text-sm font-bold text-[#5A5E68] dark:text-white/60`}>
                  {s.clientsEmpty}
                </div>
              ) : (
                <>
                  {/* Mobile cards */}
                  <ul className="space-y-2 md:hidden">
                    {dashboard.clients.map((c, i) => {
                      const meta = statusMeta(c.status);
                      return (
                        <li key={`${c.ref}-${i}`} className={`${cardCls} p-4 space-y-1.5`}>
                          <div className="flex items-center justify-between gap-2">
                            <bdi dir="ltr" className="font-black tabular-nums break-all">{c.ref || '—'}</bdi>
                            <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-black whitespace-nowrap ${meta.cls}`}>
                              {meta.label}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-[#5A5E68] dark:text-white/60 tabular-nums">
                            {planLabel(c.plan)} · {cairoDate(c.createdAt)}
                          </p>
                          <p className="text-sm font-bold tabular-nums">
                            {s.colPaid}: {egp(c.paidAmount)}
                            <span className="block font-black text-[#C2410C] dark:text-[#E88B4D]">
                              {s.colCommission}: {egp(c.commission)}
                            </span>
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                  {/* Desktop table */}
                  <div className={`${cardCls} overflow-hidden hidden md:block`}>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-sm">
                        <thead>
                          <tr className="border-b border-[#E6E3DC] dark:border-[#2A2D31] bg-[#FAF9F6] dark:bg-[#1C1C1C] text-start text-[11px] font-black text-[#5A5E68] dark:text-white/60">
                            <th className="px-3 py-3 text-start">{s.colRef}</th>
                            <th className="px-3 py-3 text-start">{s.colPlan}</th>
                            <th className="px-3 py-3 text-start">{s.colPaid}</th>
                            <th className="px-3 py-3 text-start">{s.colCommission}</th>
                            <th className="px-3 py-3 text-start">{s.colStatus}</th>
                            <th className="px-3 py-3 text-start">{s.colDate}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboard.clients.map((c, i) => {
                            const meta = statusMeta(c.status);
                            return (
                              <tr key={`${c.ref}-${i}`} className="border-b border-[#E6E3DC] dark:border-[#2A2D31] last:border-0">
                                <td className="px-3 py-3 font-black tabular-nums">
                                  <bdi dir="ltr">{c.ref || '—'}</bdi>
                                </td>
                                <td className="px-3 py-3 font-bold">{planLabel(c.plan)}</td>
                                <td className="px-3 py-3 font-black tabular-nums">{egp(c.paidAmount)}</td>
                                <td className="px-3 py-3 font-black text-[#C2410C] dark:text-[#E88B4D] tabular-nums">{egp(c.commission)}</td>
                                <td className="px-3 py-3">
                                  <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-black whitespace-nowrap ${meta.cls}`}>
                                    {meta.label}
                                  </span>
                                </td>
                                <td className="px-3 py-3 font-bold tabular-nums whitespace-nowrap">{cairoDate(c.createdAt)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Payout history */}
            <section aria-label={s.payoutsTitle}>
              <h2 className="font-black text-lg mb-2">
                {s.payoutsTitle} ({formatNum(dashboard.payouts.length)})
              </h2>
              {dashboard.payouts.length === 0 ? (
                <div className={`${cardCls} border-dashed p-8 text-center text-sm font-bold text-[#5A5E68] dark:text-white/60`}>
                  {s.payoutsEmpty}
                </div>
              ) : (
                <ul className="space-y-2">
                  {dashboard.payouts.map((p, i) => (
                    <li key={`${p.id}-${i}`} className={`${cardCls} flex flex-wrap items-center justify-between gap-2 px-4 py-3`}>
                      <span className="font-black tabular-nums">{egp(p.amount)}</span>
                      <span className="text-xs font-bold text-[#5A5E68] dark:text-white/60">
                        {methodLabel(p.method)}
                        {p.reference && (
                          <>
                            {' · '}{s.reference}{' '}
                            <bdi dir="ltr" className="tabular-nums">{p.reference}</bdi>
                          </>
                        )}
                      </span>
                      {p.referenceImageUrl && (
                        <a href={p.referenceImageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs font-black text-[#C2410C] dark:text-[#E88B4D]">
                          <img src={p.referenceImageUrl} alt={s.referenceImage} className="h-12 w-12 rounded-lg border border-[#E6E3DC] object-cover" loading="lazy" />
                          {s.referenceImage}
                        </a>
                      )}
                      <span className="text-xs font-bold text-[#5A5E68] dark:text-white/60 tabular-nums">
                        {cairoDate(p.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </main>
        )}
      </div>
    </div>
  );
};

export default PartnerDashboardPage;
