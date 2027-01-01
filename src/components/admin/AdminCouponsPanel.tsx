// Sketch Order — Module 3 (frontend): admin partner-coupons panel.
//
// Lazy-loaded from OwnerAdminPage's pricing section (the existing
// promo-code CRUD lives in PricingModule; this panel sits directly
// under it and owns the partner/commission layer on top of coupons).
//
// API (backend module owns these; shapes are parsed defensively —
// camelCase and snake_case aliases both accepted, unknown fields
// ignored):
//   GET  /api/admin/coupons/analytics  (credentials: include)
//   POST /api/admin/coupons/upsert     (credentials: include)
//   POST /api/admin/coupons/payout     (credentials: include)
//
// Pre-SQL / not-yet-deployed backends must degrade gracefully in
// Arabic: a clear notice, zeroed KPIs, and the create form still
// visible (saving then surfaces the same Arabic error, never a crash
// or a raw English stack).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgePercent,
  Banknote,
  Check,
  Copy,
  Download,
  Eye,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { SITE_URL } from '../../config/siteUrl';
import { requestStepUpToken } from '../../lib/stepUpClient';
import { StepUpModal } from '../StepUpModal';
import { usePricingState } from '../../lib/pricingPlans';
import { buildCsv } from '../../utils/csv';
import {
  EmptyState,
  Pill,
  btnAccent,
  btnGhost,
  cardPrimary,
  cardSoft,
  fmtEgp,
  fmtNum,
  fmtOrderDate,
  iconBtn,
  inputCls,
} from './adminUi';

// ---------------------------------------------------------------------------
// Normalized view models (whitelisted fields only)
// ---------------------------------------------------------------------------

type CommissionType = 'none' | 'percent' | 'fixed';
type PayoutMethod = 'instapay' | 'vodafone_cash' | 'bank_transfer' | 'cash';

interface CouponOrder {
  ref: string;
  plan: string;
  amountBefore: number;
  discountAmount: number;
  paidAmount: number;
  commission: number;
  platformNet: number;
  status: string;
  createdAt: string;
}

interface CouponPayout {
  id: string;
  code: string;
  amount: number;
  method: string;
  reference: string;
  referenceImageUrl: string;
  note: string;
  createdAt: string;
}

interface CouponRow {
  code: string;
  discountPct: number;
  maxUses: number | null;
  expiresAt: string | null;
  isActive: boolean;
  partnerName: string;
  partnerEmail: string;
  partnerPhone: string;
  partnerPayoutMethod: string;
  partnerPayoutNumber: string;
  commissionType: CommissionType;
  commissionValue: number;
  approvedUses: number;
  pendingUses: number;
  collected: number;
  commissionDue: number;
  commissionPaid: number;
  commissionRemaining: number;
  platformNet: number;
  orders: CouponOrder[];
  payouts: CouponPayout[];
}

interface CouponTotals {
  approvedUses: number;
  collected: number;
  commissionDue: number;
  commissionPaid: number;
  commissionRemaining: number;
  platformNet: number;
}

const ZERO_TOTALS: CouponTotals = {
  approvedUses: 0,
  collected: 0,
  commissionDue: 0,
  commissionPaid: 0,
  commissionRemaining: 0,
  platformNet: 0,
};

// ---------------------------------------------------------------------------
// Defensive parsing helpers
// ---------------------------------------------------------------------------

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {};

const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function num(...values: unknown[]): number {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) {
      return Number(v);
    }
  }
  return 0;
}

function numOrNull(...values: unknown[]): number | null {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) {
      return Number(v);
    }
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

function boolOr(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1) return true;
  if (value === 'false' || value === 0) return false;
  return fallback;
}

function commissionTypeOf(value: unknown): CommissionType {
  const v = str(value).toLowerCase();
  if (v === 'percent' || v === 'percentage' || v === 'pct') return 'percent';
  if (v === 'fixed' || v === 'flat' || v === 'amount') return 'fixed';
  return 'none';
}

const PLAN_LABELS: Record<string, string> = {
  economy: 'الاقتصادية',
  standard: 'الاقتصادية',
  pro: 'الاحترافية',
  custom: 'المخصصة',
  custom_3d: 'المخصصة',
};

const STATUS_LABELS: Record<string, { label: string; tone: 'emerald' | 'amber' | 'rose' | 'neutral' }> = {
  approved: { label: 'مفعّل', tone: 'emerald' },
  active: { label: 'مفعّل', tone: 'emerald' },
  paid: { label: 'مدفوع', tone: 'emerald' },
  completed: { label: 'مكتمل', tone: 'emerald' },
  pending: { label: 'بانتظار المراجعة', tone: 'amber' },
  rejected: { label: 'مرفوض', tone: 'rose' },
  cancelled: { label: 'ملغي', tone: 'rose' },
  canceled: { label: 'ملغي', tone: 'rose' },
  archived: { label: 'مؤرشف', tone: 'neutral' },
};

const PAYOUT_METHODS: { id: PayoutMethod; label: string }[] = [
  { id: 'instapay', label: 'InstaPay' },
  { id: 'vodafone_cash', label: 'Vodafone Cash' },
  { id: 'bank_transfer', label: 'تحويل بنكي' },
  { id: 'cash', label: 'كاش' },
];

const payoutMethodLabel = (method: string): string =>
  PAYOUT_METHODS.find((m) => m.id === method)?.label ?? (method || '—');

function parseOrder(raw: unknown): CouponOrder {
  const o = asRec(raw);
  const paid = num(o.paidAmount, o.paid_amount, o.amount, o.total, o.collected, o.collectedEgp, o.collected_egp);
  const commission = num(o.commission, o.commissionAmount, o.commission_amount, o.commissionEgp, o.commission_egp);
  const before = num(
    o.amountBefore, o.amount_before, o.originalAmount, o.original_amount,
    o.priceBefore, o.price_before, o.subtotal,
  );
  const discount = num(o.discountAmount, o.discount_amount, o.discount, o.discountEgp, o.discount_egp);
  return {
    ref: str(o.ref, o.orderRef, o.order_ref, o.orderCode, o.order_code, o.code, o.id),
    plan: str(o.plan, o.planId, o.plan_id, o.package, o.planName, o.plan_name),
    amountBefore: before || (paid + discount ? paid + discount : paid),
    discountAmount: discount || (before && paid ? Math.max(0, before - paid) : 0),
    paidAmount: paid,
    commission,
    platformNet: num(o.platformNet, o.platform_net, o.net, o.netAmount, o.net_amount) || paid - commission,
    status: str(o.status, o.orderStatus, o.order_status).toLowerCase() || 'pending',
    createdAt: str(o.createdAt, o.created_at, o.date, o.approvedAt, o.approved_at),
  };
}

function parsePayout(raw: unknown, fallbackCode = ''): CouponPayout {
  const p = asRec(raw);
  return {
    id: str(p.id, p.payoutId, p.payout_id, p.reference, p.createdAt, p.created_at),
    code: str(p.code, p.couponCode, p.coupon_code, fallbackCode).toUpperCase(),
    amount: num(p.amount, p.amountEgp, p.amount_egp, p.paidAmount, p.paid_amount),
    method: str(p.method, p.payoutMethod, p.payout_method).toLowerCase(),
    reference: str(p.reference, p.referenceNumber, p.reference_number, p.ref).startsWith('partner-payouts/')
      ? ''
      : str(p.reference, p.referenceNumber, p.reference_number, p.ref),
    referenceImageUrl: str(p.referenceImageUrl, p.reference_image_url, p.receiptUrl, p.imageUrl),
    note: str(p.note, p.notes),
    createdAt: str(p.createdAt, p.created_at, p.date, p.paidAt, p.paid_at),
  };
}

function parseCoupon(raw: unknown, globalOrders: CouponOrder[], globalPayouts: CouponPayout[]): CouponRow {
  const c = asRec(raw);
  const partner = asRec(c.partner);
  const a = asRec(c.analytics);
  const code = str(c.code, c.couponCode, c.coupon_code).toUpperCase();
  const ownOrders = asArr(c.orders ?? c.clients ?? c.uses).map(parseOrder);
  const orders = ownOrders.length
    ? ownOrders
    : globalOrders.filter((o) => (o as CouponOrder & { code?: string }).code === code);
  const ownPayouts = asArr(c.payouts ?? c.ledger).map((p) => parsePayout(p, code));
  const payouts = ownPayouts.length ? ownPayouts : globalPayouts.filter((p) => p.code === code);

  const approvedFromOrders = orders.filter((o) =>
    ['approved', 'active', 'paid', 'completed'].includes(o.status),
  ).length;
  const pendingFromOrders = orders.filter((o) => o.status === 'pending').length;
  const commissionDue = num(
    c.commissionDue, c.commission_due, c.commissionEarned, c.commission_earned,
    c.totalCommission, c.total_commission, c.commission, a.earned,
  ) || orders.reduce((s, o) => s + o.commission, 0);
  const commissionPaid = num(
    c.commissionPaid, c.commission_paid, c.paidOut, c.paid_out, c.payoutsTotal, c.payouts_total, a.paidOut,
  ) || payouts.reduce((s, p) => s + p.amount, 0);
  const collected = num(
    c.collected, c.collectedEgp, c.collected_egp, c.revenue, c.totalCollected, c.total_collected, a.netCollected,
  ) || orders
    .filter((o) => ['approved', 'active', 'paid', 'completed'].includes(o.status))
    .reduce((s, o) => s + o.paidAmount, 0);

  return {
    code,
    discountPct: num(c.discountPct, c.discount_pct, c.discountPercent, c.discount_percent),
    maxUses: numOrNull(c.maxUses, c.max_uses),
    expiresAt: str(c.expiresAt, c.expires_at) || null,
    isActive: boolOr(c.isActive ?? c.is_active ?? c.active, true),
    partnerName: str(c.partnerName, c.partner_name, partner.name, partner.partnerName),
    partnerEmail: str(c.partnerEmail, c.partner_email, partner.email, partner.partnerEmail).toLowerCase(),
    partnerPhone: str(c.partnerPhone, c.partner_phone, partner.phone, partner.partnerPhone),
    partnerPayoutMethod: str(c.partnerPayoutMethod, c.partner_payout_method, partner.payoutMethod, partner.partnerPayoutMethod).toLowerCase(),
    partnerPayoutNumber: str(c.partnerPayoutNumber, c.partner_payout_number, partner.payoutNumber, partner.partnerPayoutNumber),
    commissionType: commissionTypeOf(
      c.commissionType ?? c.commission_type ?? partner.commissionType ?? partner.commission_type,
    ),
    commissionValue: num(
      c.commissionValue, c.commission_value, partner.commissionValue, partner.commission_value,
    ),
    approvedUses: num(a.approvedCount, c.approvedUses, c.approved_uses, c.approvedCount, c.approved_count) || approvedFromOrders,
    pendingUses: num(a.pendingCount, c.pendingUses, c.pending_uses, c.pendingCount, c.pending_count) || pendingFromOrders,
    collected,
    commissionDue,
    commissionPaid,
    commissionRemaining:
      numOrNull(a.remaining, c.commissionRemaining, c.commission_remaining, c.remaining, c.balanceDue, c.balance_due) ??
      Math.max(0, commissionDue - commissionPaid),
    platformNet:
      collected - commissionDue,
    orders,
    payouts,
  };
}

function parseAnalytics(payload: unknown): { totals: CouponTotals; coupons: CouponRow[] } {
  const root = asRec(payload);
  const data = asRec(root.data ?? root);
  const globalOrders = asArr(data.orders).map((o) => {
    const parsed = parseOrder(o) as CouponOrder & { code?: string };
    const rec = asRec(o);
    parsed.code = str(rec.couponCode, rec.coupon_code, rec.promoCode, rec.promo_code).toUpperCase();
    return parsed;
  });
  const globalPayouts = asArr(data.payouts ?? data.ledger).map((p) => parsePayout(p));
  const coupons = asArr(data.coupons ?? data.codes ?? data.items)
    .map((c) => parseCoupon(c, globalOrders, globalPayouts))
    .filter((c) => c.code !== '');

  const t = asRec(data.totals ?? data.kpis ?? data.summary ?? data.stats);
  const sum = (pick: (c: CouponRow) => number) => coupons.reduce((s, c) => s + pick(c), 0);
  // Reconciliation invariant (2026-12-23): totals are ALWAYS the
  // sum of coupon rows; server global used only when no rows.
  void t;
  const totals: CouponTotals = {
    approvedUses: sum((c) => c.approvedUses),
    collected: sum((c) => c.collected),
    commissionDue: sum((c) => c.commissionDue),
    commissionPaid: sum((c) => c.commissionPaid),
    commissionRemaining: 0,
    platformNet: 0,
  };
  totals.commissionRemaining = Math.max(0, totals.commissionDue - totals.commissionPaid);
  totals.platformNet = totals.collected - totals.commissionDue;
  return { totals, coupons };
}

// ---------------------------------------------------------------------------
// API + error mapping (Arabic, graceful pre-SQL)
// ---------------------------------------------------------------------------

const PRE_SQL_AR =
  'لسه قاعدة بيانات كوبونات الشركاء مش مفعّلة على السيرفر — شغّل ملف SQL الخاص بالكوبونات وبعدين حدّث الصفحة. الأرقام اللي تحت صفر لحد ما تتفعّل.';

class CouponApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function couponApi<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new CouponApiError('مفيش اتصال بالسيرفر دلوقتي — اتأكد من النت وجرّب تاني.', 0);
  }
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  const rec = asRec(payload);
  // Step-Up: 403 STEP_UP_REQUIRED -> OTP modal -> retry once with token.
  if (res.status === 403 && str(rec.code) === 'STEP_UP_REQUIRED' && !(init?.headers as Record<string,string> | undefined)?.['x-step-up-token']) {
    const token = await requestStepUpToken({ action: str(rec.action), payloadHash: str(rec.payload_hash) });
    if (token) return couponApi<T>(path, { ...init, headers: { ...(init?.headers ?? {}), 'x-step-up-token': token } });
  }
  const serverMsg = str(rec.errorAr, rec.messageAr, rec.error_ar, rec.message_ar);
  const code = str(rec.error, rec.code).toLowerCase();
  if (!res.ok || rec.ok === false) {
    if (
      res.status === 404 || res.status === 501 ||
      code.includes('not_installed') || code.includes('pre_sql') ||
      code.includes('missing_table') || code.includes('not_configured')
    ) {
      throw new CouponApiError(serverMsg || PRE_SQL_AR, res.status);
    }
    if (res.status === 401 || res.status === 403) {
      throw new CouponApiError(
        serverMsg || 'جلسة الأدمن انتهت أو مش مصرح — سجّل دخول الأدمن تاني وجرّب.',
        res.status,
      );
    }
    throw new CouponApiError(
      serverMsg || 'حصلت مشكلة في السيرفر — جرّب تاني بعد لحظات.',
      res.status,
    );
  }
  return payload as T;
}

// ---------------------------------------------------------------------------
// Small UI helpers
// ---------------------------------------------------------------------------

const shareLinkFor = (code: string): string => `${SITE_URL}/?promo=${encodeURIComponent(code)}`;
const partnerLink = `${SITE_URL}/partner`;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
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
      return true;
    } catch {
      return false;
    }
  }
}

function downloadOrdersCsv(coupon: CouponRow): void {
  // ATOM07: central builder — BOM, RFC 4180, CRLF, and the
  // whitespace/tab/CR-prefixed formula guard the local cell lacked.
  const csv = buildCsv(
    ['المرجع', 'الباقة', 'قبل الخصم', 'الخصم', 'المدفوع', 'العمولة', 'صافي المنصة', 'الحالة', 'التاريخ (القاهرة)'],
    coupon.orders.map((o) => [
      o.ref,
      PLAN_LABELS[o.plan.toLowerCase()] ?? o.plan,
      Math.round(o.amountBefore),
      Math.round(o.discountAmount),
      Math.round(o.paidAmount),
      Math.round(o.commission),
      Math.round(o.platformNet),
      STATUS_LABELS[o.status]?.label ?? o.status,
      o.createdAt ? fmtOrderDate(o.createdAt) : '',
    ]),
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `coupon-${coupon.code.toLowerCase()}-orders.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const commissionLabel = (c: Pick<CouponRow, 'commissionType' | 'commissionValue'>): string => {
  if (c.commissionType === 'percent') return `${fmtNum(c.commissionValue)}٪ من المدفوع`;
  if (c.commissionType === 'fixed') return `${fmtEgp(c.commissionValue)} ثابتة`;
  return 'من غير عمولة';
};

interface CouponForm {
  code: string;
  discountPct: string;
  maxUses: string;
  expiresAt: string;
  isActive: boolean;
  partnerName: string;
  partnerEmail: string;
  partnerPhone: string;
  partnerPayoutMethod: string;
  partnerPayoutNumber: string;
  commissionType: CommissionType;
  commissionValue: string;
  generatePin: boolean;
}

const EMPTY_FORM: CouponForm = {
  code: '',
  discountPct: '10',
  maxUses: '',
  expiresAt: '',
  isActive: true,
  partnerName: '',
  partnerEmail: '',
  partnerPhone: '',
  partnerPayoutMethod: 'instapay',
  partnerPayoutNumber: '',
  commissionType: 'percent',
  commissionValue: '10',
  generatePin: false,
};

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

export interface AdminCouponsPanelProps {
  onToast?: (message: string, ok: boolean) => void;
}

export const AdminCouponsPanel: React.FC<AdminCouponsPanelProps> = ({ onToast }) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [totals, setTotals] = useState<CouponTotals>(ZERO_TOTALS);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [form, setForm] = useState<CouponForm>(EMPTY_FORM);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [detailCode, setDetailCode] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  // Generated partner PIN: shown ONCE but persistently (not a
  // vanishing toast) until Kareem dismisses it himself.
  const [generatedPinInfo, setGeneratedPinInfo] = useState<{
    code: string;
    pin: string;
    partnerEmail: string;
    partnerDelivered: boolean;
    adminDelivered: boolean;
  } | null>(null);
  const pricing = usePricingState();
  const copiedTimer = useRef<number | null>(null);

  // Payout form (inside the detail drawer, per coupon).
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('instapay');
  const [payoutReference, setPayoutReference] = useState('');
  const [payoutReferenceImage, setPayoutReferenceImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [payoutError, setPayoutError] = useState('');
  // Payout idempotency: ONE key per payout intent (coupon + amount
  // + method + reference). A retry after a lost response reuses the
  // key, so the server answers with the original payout instead of
  // recording a second one; editing any field mints a new intent.
  const payoutKeyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const payoutIdempotencyKey = (
    code: string,
    amount: number,
    method: PayoutMethod,
    reference: string,
  ): string => {
    const fingerprint = [code, amount, method, reference].join('|');
    if (payoutKeyRef.current?.fingerprint !== fingerprint) {
      const rand =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      payoutKeyRef.current = { fingerprint, key: `payout-${rand}` };
    }
    return payoutKeyRef.current.key;
  };

  const toast = useCallback(
    (message: string, ok: boolean) => onToast?.(message, ok),
    [onToast],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await couponApi('/api/admin/coupons/analytics');
      const parsed = parseAnalytics(payload);
      setTotals(parsed.totals);
      setCoupons(parsed.coupons);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : PRE_SQL_AR);
      setTotals(ZERO_TOTALS);
      setCoupons([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => () => {
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
  }, []);

  const handleCopy = async (key: string, text: string, label: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopiedKey(''), 2000);
      toast(`اتنسخ ${label}.`, true);
    } else {
      toast('النسخ فشل — انسخ يدوياً.', false);
    }
  };

  const detail = useMemo(
    () => coupons.find((c) => c.code === detailCode) ?? null,
    [coupons, detailCode],
  );

  // Live preview on the CURRENT published plan prices (pricing
  // registry — economy/pro as published, never a hardcoded stale
  // base). Defaults in the registry mirror the live prices.
  const previewFor = useCallback(
    (base: number) => {
      const pct = Math.min(100, Math.max(0, Number(form.discountPct) || 0));
      const discount = Math.round((base * pct) / 100);
      const paid = base - discount;
      const value = Math.max(0, Number(form.commissionValue) || 0);
      const commission =
        form.commissionType === 'percent'
          ? Math.round((paid * Math.min(100, value)) / 100)
          : form.commissionType === 'fixed'
            ? Math.min(paid, Math.round(value))
            : 0;
      return { base, discount, paid, commission, net: paid - commission };
    },
    [form.discountPct, form.commissionType, form.commissionValue],
  );
  const economyBase = pricing.plans.economy?.currentPriceEgp ?? 3500;
  const proBase = pricing.plans.pro?.currentPriceEgp ?? 4800;
  const preview = useMemo(() => previewFor(economyBase), [previewFor, economyBase]);
  const previewPro = useMemo(() => previewFor(proBase), [previewFor, proBase]);

  const openCreate = () => {
    setEditingCode(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (c: CouponRow) => {
    setEditingCode(c.code);
    setForm({
      code: c.code,
      discountPct: String(c.discountPct),
      maxUses: c.maxUses === null ? '' : String(c.maxUses),
      expiresAt: c.expiresAt ? c.expiresAt.slice(0, 16) : '',
      isActive: c.isActive,
      partnerName: c.partnerName,
      partnerEmail: c.partnerEmail,
      partnerPhone: c.partnerPhone,
      partnerPayoutMethod: c.partnerPayoutMethod || 'instapay',
      partnerPayoutNumber: c.partnerPayoutNumber,
      commissionType: c.commissionType,
      commissionValue: String(c.commissionValue),
      generatePin: false,
    });
    setFormError('');
    setFormOpen(true);
  };

  const saveCoupon = async () => {
    const code = form.code.trim().toUpperCase().replace(/\s+/g, '');
    const discountPct = Number(form.discountPct);
    const commissionValue = form.commissionType === 'none' ? 0 : Number(form.commissionValue);
    const maxUses = form.maxUses.trim() === '' ? null : Number(form.maxUses);
    const email = form.partnerEmail.trim().toLowerCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(code)) {
      setFormError('الكود لازم يكون حروف إنجليزي وأرقام (من غير مسافات)، من حرفين لـ 32 حرف.');
      return;
    }
    if (!Number.isFinite(discountPct) || discountPct <= 0 || discountPct > 100) {
      setFormError('نسبة الخصم لازم تكون أكبر من صفر ولحد 100٪.');
      return;
    }
    if (maxUses !== null && (!Number.isFinite(maxUses) || maxUses <= 0)) {
      setFormError('أقصى عدد استخدامات لازم يكون رقم موجب، أو سيبه فاضي لغير محدود.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('إيميل الشريك شكله مش مظبوط — راجعه.');
      return;
    }
    if (form.commissionType !== 'none' && !form.partnerPayoutNumber.trim()) {
      setFormError('اكتب رقم تحويل عمولة الشريك (InstaPay أو Vodafone Cash).');
      return;
    }
    if (form.generatePin && !email) {
      setFormError('اكتب إيميل الشريك المتفق عليه الأول — الرقم السري بيتبعت له بالإيميل ومش بيتولد من غير إيميل.');
      return;
    }
    if (form.commissionType !== 'none') {
      if (!form.partnerName.trim() && !email) {
        setFormError('طالما فيه عمولة، اكتب اسم الشريك أو إيميله على الأقل.');
        return;
      }
      if (!Number.isFinite(commissionValue) || commissionValue <= 0) {
        setFormError('قيمة العمولة لازم تكون أكبر من صفر.');
        return;
      }
      if (form.commissionType === 'percent' && commissionValue > 90) {
        setFormError('عمولة النسبة ما تعديش 90٪.');
        return;
      }
    }
    setSaving(true);
    setFormError('');
    try {
      const upsertRes = await couponApi<{
        generatedPin?: string;
        pinEmail?: { partnerDelivered?: boolean; adminDelivered?: boolean };
      }>('/api/admin/coupons/upsert', {
        method: 'POST',
        body: JSON.stringify({
          code,
          originalCode: editingCode ?? undefined,
          discountPct,
          maxUses,
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
          isActive: form.isActive,
          partnerName: form.partnerName.trim(),
          partnerEmail: email,
          partnerPhone: form.partnerPhone.trim(),
          partnerPayoutMethod: form.partnerPayoutMethod,
          partnerPayoutNumber: form.partnerPayoutNumber.trim(),
          commissionType: form.commissionType,
          commissionValue,
          generatePin: form.generatePin,
          partner: {
            name: form.partnerName.trim(),
            email,
            phone: form.partnerPhone.trim(),
            payoutMethod: form.partnerPayoutMethod,
            payoutNumber: form.partnerPayoutNumber.trim(),
            commissionType: form.commissionType,
            commissionValue,
          },
        }),
      });
      toast(editingCode ? `اتحفظ تعديل كوبون ${code}.` : `اتعمل كوبون ${code}.`, true);
      if (upsertRes?.generatedPin) {
        setGeneratedPinInfo({
          code,
          pin: upsertRes.generatedPin,
          partnerEmail: email,
          partnerDelivered: Boolean(upsertRes.pinEmail?.partnerDelivered),
          adminDelivered: Boolean(upsertRes.pinEmail?.adminDelivered),
        });
      }
      setFormOpen(false);
      setEditingCode(null);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'الحفظ فشل — جرّب تاني.');
    } finally {
      setSaving(false);
    }
  };

  const savePayout = async () => {
    if (!detail) return;
    const amount = Number(payoutAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayoutError('اكتب مبلغ صرف أكبر من صفر.');
      return;
    }
    if (amount > detail.commissionRemaining && detail.commissionRemaining > 0) {
      setPayoutError(
        `المبلغ أكبر من المتبقي للشريك (${fmtEgp(detail.commissionRemaining)}) — راجع الرقم.`,
      );
      return;
    }
    if (!payoutReferenceImage) {
      setPayoutError('ارفع صورة مرجع التحويل الأول.');
      return;
    }
    setPayoutSaving(true);
    setPayoutError('');
    try {
      const uploaded = await couponApi<{ referenceImagePath?: string }>('/api/admin/coupons/upload-payout-reference', {
        method: 'POST',
        body: JSON.stringify({ code: detail.code, dataUrl: payoutReferenceImage.dataUrl }),
      });
      if (!uploaded.referenceImagePath) throw new Error('رفع صورة مرجع التحويل فشل — حاول تاني.');
      await couponApi('/api/admin/coupons/payout', {
        method: 'POST',
        body: JSON.stringify({
          code: detail.code,
          couponCode: detail.code,
          partnerEmail: detail.partnerEmail || undefined,
          amount,
          method: payoutMethod,
          reference: payoutReference.trim(),
          referenceImagePath: uploaded.referenceImagePath,
          idempotencyKey: payoutIdempotencyKey(
            detail.code,
            amount,
            payoutMethod,
            `${payoutReference.trim()}|${uploaded.referenceImagePath}`,
          ),
        }),
      });
      toast(`اتسجل صرف ${fmtEgp(amount)} لشريك كوبون ${detail.code}.`, true);
      payoutKeyRef.current = null;
      setPayoutAmount('');
      setPayoutReference('');
      setPayoutReferenceImage(null);
      await load();
    } catch (err) {
      setPayoutError(err instanceof Error ? err.message : 'تسجيل الصرف فشل — جرّب تاني.');
    } finally {
      setPayoutSaving(false);
    }
  };

  const kpis: { label: string; value: string; icon: React.ReactNode }[] = [
    { label: 'استخدامات مفعّلة', value: fmtNum(totals.approvedUses), icon: <Users className="w-4 h-4" /> },
    { label: 'إجمالي المحصّل', value: fmtEgp(totals.collected), icon: <Banknote className="w-4 h-4" /> },
    { label: 'عمولات الشركاء المستحقة', value: fmtEgp(totals.commissionDue), icon: <BadgePercent className="w-4 h-4" /> },
    { label: 'اتدفع للشركاء', value: fmtEgp(totals.commissionPaid), icon: <Wallet className="w-4 h-4" /> },
    { label: 'متبقي للشركاء', value: fmtEgp(totals.commissionRemaining), icon: <Wallet className="w-4 h-4" /> },
  ];

  const copyBtn = (key: string, text: string, label: string, visibleLabel: string) => (
    <button
      type="button"
      className={btnGhost}
      onClick={() => void handleCopy(key, text, label)}
    >
      {copiedKey === key ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
      {copiedKey === key ? 'اتنسخ' : visibleLabel}
    </button>
  );

  return (
    <section dir="rtl" className="mt-6 space-y-4" aria-label="أكواد الخصم وشركاء العمولات">
      <StepUpModal />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#141517]">أكواد الخصم وشركاء العمولات</h2>
          <p className="text-xs font-bold text-[#5A5E68] mt-0.5">
            كل كوبون ممكن يبقى مربوط بشريك بياخد عمولة على الطلبات المفعّلة، والشريك بيتابع من صفحة{' '}
            <bdi dir="ltr" className="tabular-nums">/partner</bdi>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnGhost} onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            تحديث
          </button>
          {copyBtn('partner-link', partnerLink, 'لينك صفحة الشريك', 'نسخ لينك /partner')}
          <button type="button" className={btnAccent} onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" /> كود خصم / شريك جديد
          </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {generatedPinInfo && (
        <div role="alert" className="rounded-2xl border-2 border-[#141517] bg-amber-50 px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black text-[#141517]">
              الرقم السري لشريك كوبون {generatedPinInfo.code} — بيظهر هنا مرة واحدة، اقفله بنفسك لما تخلص
            </p>
            <button type="button" className={iconBtn} aria-label="إخفاء الرقم السري" onClick={() => setGeneratedPinInfo(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <p dir="ltr" className="text-3xl font-black tracking-[0.35em] tabular-nums text-[#141517]">{generatedPinInfo.pin}</p>
          <p className="text-xs font-bold text-[#5A5E68] leading-relaxed">
            إيميل الشريك ({generatedPinInfo.partnerEmail}): {generatedPinInfo.partnerDelivered ? 'اتبعث الرقم له ✓' : 'الإرسال ما اتأكدش — ابعته له بنفسك أو ولّد رقم جديد'} ·
            إيميل الإدارة: {generatedPinInfo.adminDelivered ? 'اتبعثت نسخة ✓' : 'الإرسال ما اتأكدش'}
          </p>
          {copyBtn('generated-pin', generatedPinInfo.pin, 'الرقم السري', 'نسخ الرقم السري')}
        </div>
      )}

      {/* KPI strip — platform net is the prominent number */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className={`${cardPrimary} col-span-2 md:col-span-1 xl:col-span-1 bg-[#141517]! text-white p-4`}>
          <p className="text-[11px] font-black text-white/70">صافي مكسبك من الكوبونات</p>
          <p className="mt-1 text-2xl font-black tabular-nums break-words">{fmtEgp(totals.platformNet)}</p>
          <p className="mt-1 text-[11px] font-bold text-white/60">المحصّل بعد خصم عمولات الشركاء</p>
        </div>
        {kpis.map((kpi) => (
          <div key={kpi.label} className={`${cardSoft} p-4`}>
            <p className="flex items-center gap-1.5 text-[11px] font-black text-[#5A5E68]">
              {kpi.icon} {kpi.label}
            </p>
            <p className="mt-1 text-xl font-black text-[#141517] tabular-nums break-words">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Create / edit form */}
      {formOpen && (
        <div className={`${cardPrimary} p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-black text-[#141517]">
              {editingCode ? `تعديل كوبون ${editingCode}` : 'كود خصم / شريك جديد'}
            </h3>
            <button type="button" className={iconBtn} aria-label="إغلاق النموذج" onClick={() => setFormOpen(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>

          <label className="flex min-h-11 items-center gap-3 rounded-xl border-2 border-black/15 px-3 py-2">
            <input type="checkbox" className="h-5 w-5 accent-[#D9722B]" checked={form.commissionType !== 'none' || Boolean(form.partnerName)} onChange={(e) => setForm({ ...form, commissionType: e.target.checked ? (form.commissionType === 'none' ? 'percent' : form.commissionType) : 'none', commissionValue: e.target.checked ? form.commissionValue : '0' })} />
            <span className="text-sm font-black">هل هذا الكود خاص بشريك (مسوّق بالعمولة)؟</span>
            <span className="text-xs font-bold opacity-60">{form.commissionType === 'none' ? 'لا — كود خصم عادي' : 'نعم — كود شريك بعمولة'}</span>
          </label>
          <div className="rounded-xl bg-[#FAF9F6] border border-[#E6E3DC] px-3 py-2 text-xs font-black leading-relaxed tabular-nums">
            محاكي الربح بالأسعار الحالية — الاقتصادية {fmtEgp(preview.base)}: بيعة واحدة ربح الشريك {fmtEgp(preview.commission)} وصافي مكسبك {fmtEgp(preview.net)} · 5 بيعات {fmtEgp(preview.commission * 5)} / {fmtEgp(preview.net * 5)} · 10 بيعات {fmtEgp(preview.commission * 10)} / {fmtEgp(preview.net * 10)} — وباقة المحترفين {fmtEgp(previewPro.base)}: بيعة واحدة ربح الشريك {fmtEgp(previewPro.commission)} وصافي مكسبك {fmtEgp(previewPro.net)}{pricing.status !== 'ready' ? ' · جاري تحديث الأسعار من السيرفر…' : ''}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block">
              <span className="block text-xs font-black mb-1">كود الكوبون</span>
              <input
                className={`${inputCls} tabular-nums`}
                dir="ltr"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/\s+/g, '') })}
                placeholder="AHMED10"
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-black mb-1">خصم العميل ٪</span>
              <input
                className={`${inputCls} tabular-nums`}
                type="number" min="1" max="100" inputMode="decimal"
                value={form.discountPct}
                onChange={(e) => setForm({ ...form, discountPct: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="block text-xs font-black mb-1">أقصى استخدامات (فاضي = غير محدود)</span>
              <input
                className={`${inputCls} tabular-nums`}
                type="number" min="1" inputMode="numeric"
                value={form.maxUses}
                onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="block text-xs font-black mb-1">تاريخ الانتهاء (اختياري)</span>
              <input
                className={`${inputCls} tabular-nums`}
                type="datetime-local"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              />
            </label>
          </div>

          <fieldset className="rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-4 space-y-3">
            <legend className="px-1 text-xs font-black text-[#141517]">بيانات الشريك والعمولة</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-xs font-black mb-1">اسم الشريك</span>
                <input
                  className={inputCls}
                  value={form.partnerName}
                  onChange={(e) => setForm({ ...form, partnerName: e.target.value })}
                  placeholder="اسم الشريك"
                  autoComplete="off"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-black mb-1">إيميل الشريك (دخوله بـ Google)</span>
                <input
                  className={`${inputCls} tabular-nums`}
                  dir="ltr" type="email"
                  value={form.partnerEmail}
                  onChange={(e) => setForm({ ...form, partnerEmail: e.target.value })}
                  placeholder="partner@example.com"
                  autoComplete="off"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-black mb-1">موبايل الشريك</span>
                <input
                  className={`${inputCls} tabular-nums`}
                  dir="ltr" type="tel" inputMode="tel"
                  value={form.partnerPhone}
                  onChange={(e) => setForm({ ...form, partnerPhone: e.target.value })}
                  placeholder="01xxxxxxxxx"
                  autoComplete="off"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-black mb-1">أسلوب تحويل العمولة</span>
                <select
                  className={inputCls}
                  value={form.partnerPayoutMethod}
                  onChange={(e) => setForm({ ...form, partnerPayoutMethod: e.target.value })}
                >
                  <option value="instapay">InstaPay</option>
                  <option value="vodafone_cash">Vodafone Cash</option>
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-black mb-1">رقم تحويل العمولة</span>
                <input
                  className={`${inputCls} tabular-nums`}
                  dir="ltr" type="tel" inputMode="tel"
                  value={form.partnerPayoutNumber}
                  onChange={(e) => setForm({ ...form, partnerPayoutNumber: e.target.value })}
                  placeholder="01xxxxxxxxx"
                  autoComplete="off"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-black mb-1">نوع العمولة</span>
                <select
                  className={inputCls}
                  value={form.commissionType}
                  onChange={(e) => setForm({ ...form, commissionType: e.target.value as CommissionType })}
                >
                  <option value="none">من غير عمولة</option>
                  <option value="percent">نسبة ٪ من المدفوع بعد الخصم</option>
                  <option value="fixed">مبلغ ثابت لكل طلب مفعّل</option>
                </select>
              </label>
              <label className="block">
                <span className="block text-xs font-black mb-1">
                  {form.commissionType === 'percent' ? 'العمولة ٪' : 'العمولة (ج.م)'}
                </span>
                <input
                  className={`${inputCls} tabular-nums`}
                  type="number" min="0" inputMode="decimal"
                  disabled={form.commissionType === 'none'}
                  value={form.commissionType === 'none' ? '' : form.commissionValue}
                  onChange={(e) => setForm({ ...form, commissionValue: e.target.value })}
                />
              </label>
              <label className="flex items-end gap-2 pb-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-[#F97316]"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                <span className="text-xs font-black">الكوبون مفعّل</span>
              </label>
              <label className="flex items-end gap-2 pb-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-[#F97316]"
                  checked={form.generatePin}
                  onChange={(e) => setForm({ ...form, generatePin: e.target.checked })}
                />
                <span className="text-xs font-black">توليد رقم سري لدخول الشريك</span>
              </label>
            </div>

            {/* Live preview on the current Economy price */}
            <div className="rounded-xl bg-white border border-[#E6E3DC] px-4 py-3 text-sm font-bold leading-loose">
              <span className="font-black">مثال مباشر (الباقة الاقتصادية الحالية بـ {fmtEgp(preview.base)}):</span>{' '}
              العميل يدفع{' '}
              <span className="tabular-nums font-black">
                {fmtNum(preview.base)} − {fmtNum(Number(form.discountPct) || 0)}٪ = {fmtEgp(preview.paid)}
              </span>
              {' '}— عمولة الشريك <span className="tabular-nums font-black text-[#C2410C]">{fmtEgp(preview.commission)}</span>
              {' '}— صافي مكسبك <span className="tabular-nums font-black text-emerald-700">{fmtEgp(preview.net)}</span>
            </div>
          </fieldset>

          {formError && (
            <p role="alert" className="flex items-start gap-2 text-sm font-bold text-rose-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {formError}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnAccent} disabled={saving} onClick={() => void saveCoupon()}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {editingCode ? 'حفظ التعديل' : 'إنشاء الكوبون'}
            </button>
            <button type="button" className={btnGhost} disabled={saving} onClick={() => setFormOpen(false)}>
              إلغاء
            </button>
            {form.code.trim() && (
              <>
                {copyBtn('form-share', shareLinkFor(form.code.trim().toUpperCase()), 'لينك المشاركة', 'نسخ لينك المشاركة')}
                {copyBtn('form-partner', partnerLink, 'لينك صفحة الشريك', 'نسخ لينك /partner')}
              </>
            )}
          </div>
          {form.code.trim() && (
            <p className="text-[11px] font-bold text-[#5A5E68] break-all">
              لينك المشاركة: <bdi dir="ltr" className="tabular-nums">{shareLinkFor(form.code.trim().toUpperCase())}</bdi>
            </p>
          )}
        </div>
      )}

      {/* Per-coupon rows */}
      {loading && coupons.length === 0 ? (
        <div className={`${cardSoft} p-10 text-center text-sm font-bold text-[#5A5E68]`}>
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> جاري تحميل كوبونات الشركاء…
        </div>
      ) : coupons.length === 0 ? (
        <EmptyState
          icon={<BadgePercent className="w-5 h-5" />}
          title="لسه مفيش كوبونات شركاء"
          hint="اعمل أول كوبون شريك من الزر اللي فوق، وشارك لينكه، وكل طلب مفعّل هيتحسب هنا بعمولته وصافي مكسبك."
          action={
            <button type="button" className={btnAccent} onClick={openCreate}>
              <Plus className="w-3.5 h-3.5" /> كود خصم / شريك جديد
            </button>
          }
        />
      ) : (
        <>
        {/* Mobile per-coupon cards (no sideways page movement) */}
        <ul className="space-y-2 md:hidden">
          {coupons.map((c) => (
            <li key={c.code} className={`${cardSoft} p-4 space-y-2`}>
              <div className="flex flex-wrap items-center gap-2">
                <bdi dir="ltr" className="font-black text-[#141517] tabular-nums">{c.code}</bdi>
                {c.isActive ? <Pill tone="emerald">مفعّل</Pill> : <Pill tone="rose">موقوف</Pill>}
                <span className="font-black text-[#C2410C] tabular-nums">{fmtNum(c.discountPct)}٪</span>
              </div>
              <p className="text-xs font-bold text-[#5A5E68]">
                {c.partnerName || 'من غير شريك'}
                {c.partnerEmail && (
                  <>
                    {' · '}
                    <bdi dir="ltr" className="tabular-nums">{c.partnerEmail}</bdi>
                  </>
                )}
              </p>
              <p className="text-sm font-bold tabular-nums leading-loose">
                العمولة: {commissionLabel(c)}
                <span className="block">
                  {fmtNum(c.approvedUses)} مفعّل · {fmtNum(c.pendingUses)} بانتظار المراجعة
                </span>
                <span className="block">المحصّل: {fmtEgp(c.collected)} · متبقي للشريك: {fmtEgp(c.commissionRemaining)}</span>
                <span className="block font-black text-emerald-700">صافي المنصة: {fmtEgp(c.platformNet)}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button" className={btnGhost}
                  onClick={() => { setDetailCode(c.code); setPayoutError(''); }}
                >
                  <Eye className="w-3.5 h-3.5" /> التفاصيل
                </button>
                <button type="button" className={btnGhost} onClick={() => openEdit(c)}>
                  <Pencil className="w-3.5 h-3.5" /> تعديل
                </button>
                {copyBtn(`m-share-${c.code}`, shareLinkFor(c.code), 'لينك المشاركة', 'لينك المشاركة')}
                {copyBtn(`m-partner-${c.code}`, partnerLink, 'لينك صفحة الشريك', '/partner')}
              </div>
            </li>
          ))}
        </ul>
        <div className={`${cardSoft} overflow-hidden hidden md:block`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-[#E6E3DC] bg-[#FAF9F6] text-right text-[11px] font-black text-[#5A5E68]">
                  <th className="px-3 py-3">الكوبون / الشريك</th>
                  <th className="px-3 py-3">الخصم</th>
                  <th className="px-3 py-3">العمولة</th>
                  <th className="px-3 py-3">المستخدمين</th>
                  <th className="px-3 py-3">المحصّل</th>
                  <th className="px-3 py-3">متبقي للشريك</th>
                  <th className="px-3 py-3">صافي المنصة</th>
                  <th className="px-3 py-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((c) => (
                  <tr key={c.code} className="border-b border-[#E6E3DC] last:border-0 hover:bg-[#FAF9F6]">
                    <td className="px-3 py-3">
                      <span className="flex flex-wrap items-center gap-2">
                        <bdi dir="ltr" className="font-black text-[#141517] tabular-nums">{c.code}</bdi>
                        {c.isActive ? <Pill tone="emerald">مفعّل</Pill> : <Pill tone="rose">موقوف</Pill>}
                      </span>
                      <span className="block text-xs font-bold text-[#5A5E68] mt-0.5">
                        {c.partnerName || 'من غير شريك'}
                        {c.partnerEmail && (
                          <>
                            {' · '}
                            <bdi dir="ltr" className="tabular-nums">{c.partnerEmail}</bdi>
                          </>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-black text-[#C2410C] tabular-nums">{fmtNum(c.discountPct)}٪</td>
                    <td className="px-3 py-3 font-bold tabular-nums">{commissionLabel(c)}</td>
                    <td className="px-3 py-3 font-bold tabular-nums">
                      {fmtNum(c.approvedUses)} مفعّل
                      <span className="block text-xs text-[#5A5E68]">{fmtNum(c.pendingUses)} بانتظار المراجعة</span>
                    </td>
                    <td className="px-3 py-3 font-black tabular-nums">{fmtEgp(c.collected)}</td>
                    <td className="px-3 py-3 font-black tabular-nums">{fmtEgp(c.commissionRemaining)}</td>
                    <td className="px-3 py-3 font-black text-emerald-700 tabular-nums">{fmtEgp(c.platformNet)}</td>
                    <td className="px-3 py-3">
                      <span className="flex flex-wrap gap-1.5">
                        <button
                          type="button" className={btnGhost}
                          onClick={() => { setDetailCode(c.code); setPayoutError(''); }}
                        >
                          <Eye className="w-3.5 h-3.5" /> التفاصيل
                        </button>
                        <button type="button" className={btnGhost} onClick={() => openEdit(c)}>
                          <Pencil className="w-3.5 h-3.5" /> تعديل
                        </button>
                        {copyBtn(`share-${c.code}`, shareLinkFor(c.code), 'لينك المشاركة', 'لينك المشاركة')}
                        {copyBtn(`partner-${c.code}`, partnerLink, 'لينك صفحة الشريك', '/partner')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Detail drawer: orders + CSV + payout + ledger */}
      {detail && (
        <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={`تفاصيل كوبون ${detail.code}`}>
          <button
            type="button"
            aria-label="إغلاق التفاصيل"
            className="absolute inset-0 bg-black/50 w-full h-full cursor-default"
            onClick={() => setDetailCode(null)}
          />
          <div className="absolute inset-y-0 left-0 w-full max-w-2xl bg-[#FAF9F6] shadow-2xl overflow-y-auto overscroll-contain">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[#FAF9F6]/95 backdrop-blur border-b border-[#E6E3DC] px-4 py-3">
              <div className="min-w-0">
                <h3 className="font-black text-[#141517] truncate">
                  كوبون <bdi dir="ltr" className="tabular-nums">{detail.code}</bdi>
                  {detail.partnerName ? ` — ${detail.partnerName}` : ''}
                </h3>
                <p className="text-[11px] font-bold text-[#5A5E68] tabular-nums">
                  خصم {fmtNum(detail.discountPct)}٪ · {commissionLabel(detail)} · متبقي للشريك {fmtEgp(detail.commissionRemaining)} · صافيك {fmtEgp(detail.platformNet)}
                </p>
              </div>
              <button type="button" className={iconBtn} aria-label="إغلاق" onClick={() => setDetailCode(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-5">
              <div className="flex flex-wrap gap-2">
                {copyBtn(`drawer-share-${detail.code}`, shareLinkFor(detail.code), 'لينك المشاركة', 'نسخ لينك المشاركة')}
                {copyBtn(`drawer-partner-${detail.code}`, partnerLink, 'لينك صفحة الشريك', 'نسخ لينك /partner')}
                <button
                  type="button" className={btnGhost}
                  disabled={detail.orders.length === 0}
                  onClick={() => downloadOrdersCsv(detail)}
                >
                  <Download className="w-3.5 h-3.5" /> تصدير الطلبات CSV
                </button>
              </div>
              <p className="text-[11px] font-bold text-[#5A5E68] break-all flex items-start gap-1">
                <Link2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <bdi dir="ltr" className="tabular-nums">{shareLinkFor(detail.code)}</bdi>
              </p>

              <section aria-label="طلبات الكوبون">
                <h4 className="font-black text-[#141517] mb-2">
                  طلبات الكوبون ({fmtNum(detail.orders.length)})
                </h4>
                {detail.orders.length === 0 ? (
                  <p className="text-sm font-bold text-[#5A5E68]">لسه مفيش طلبات بالكوبون ده.</p>
                ) : (
                  <div className={`${cardSoft} overflow-hidden`}>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px] text-sm">
                        <thead>
                          <tr className="border-b border-[#E6E3DC] bg-[#FAF9F6] text-right text-[11px] font-black text-[#5A5E68]">
                            <th className="px-3 py-2.5">المرجع</th>
                            <th className="px-3 py-2.5">الباقة</th>
                            <th className="px-3 py-2.5">قبل الخصم</th>
                            <th className="px-3 py-2.5">الخصم</th>
                            <th className="px-3 py-2.5">المدفوع</th>
                            <th className="px-3 py-2.5">العمولة</th>
                            <th className="px-3 py-2.5">صافيك</th>
                            <th className="px-3 py-2.5">الحالة</th>
                            <th className="px-3 py-2.5">التاريخ</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.orders.map((o, i) => {
                            const meta = STATUS_LABELS[o.status];
                            return (
                              <tr key={`${o.ref}-${i}`} className="border-b border-[#E6E3DC] last:border-0">
                                <td className="px-3 py-2.5 font-black tabular-nums">
                                  <bdi dir="ltr">{o.ref || '—'}</bdi>
                                </td>
                                <td className="px-3 py-2.5 font-bold">{PLAN_LABELS[o.plan.toLowerCase()] ?? (o.plan || '—')}</td>
                                <td className="px-3 py-2.5 tabular-nums">{fmtEgp(o.amountBefore)}</td>
                                <td className="px-3 py-2.5 tabular-nums text-[#C2410C]">−{fmtEgp(o.discountAmount)}</td>
                                <td className="px-3 py-2.5 font-black tabular-nums">{fmtEgp(o.paidAmount)}</td>
                                <td className="px-3 py-2.5 tabular-nums">{fmtEgp(o.commission)}</td>
                                <td className="px-3 py-2.5 font-black text-emerald-700 tabular-nums">{fmtEgp(o.platformNet)}</td>
                                <td className="px-3 py-2.5">
                                  <Pill tone={meta?.tone ?? 'neutral'}>{meta?.label ?? o.status}</Pill>
                                </td>
                                <td className="px-3 py-2.5 font-bold tabular-nums whitespace-nowrap">
                                  {o.createdAt ? fmtOrderDate(o.createdAt) : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>

              <section aria-label="صرف عمولة الشريك" className={`${cardPrimary} p-4 space-y-3`}>
                <h4 className="font-black text-[#141517] flex items-center gap-2">
                  <Wallet className="w-4 h-4" /> صرف عمولة للشريك
                </h4>
                {(detail.partnerPayoutMethod || detail.partnerPayoutNumber) && (
                  <p className="text-xs font-black text-[#141517]">
                    تحويل العمولة: {payoutMethodLabel(detail.partnerPayoutMethod)}
                    {detail.partnerPayoutNumber && <> · <bdi dir="ltr" className="tabular-nums">{detail.partnerPayoutNumber}</bdi></>}
                  </p>
                )}
                <p className="text-xs font-bold text-[#5A5E68] tabular-nums">
                  المستحق إجمالاً {fmtEgp(detail.commissionDue)} · اتدفع {fmtEgp(detail.commissionPaid)} · المتبقي{' '}
                  <span className="font-black text-[#141517]">{fmtEgp(detail.commissionRemaining)}</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="block text-xs font-black mb-1">المبلغ (ج.م)</span>
                    <input
                      className={`${inputCls} tabular-nums`}
                      type="number" min="0" inputMode="decimal"
                      value={payoutAmount}
                      onChange={(e) => setPayoutAmount(e.target.value)}
                      placeholder={String(Math.round(detail.commissionRemaining) || '')}
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-black mb-1">طريقة الصرف</span>
                    <select
                      className={inputCls}
                      value={payoutMethod}
                      onChange={(e) => setPayoutMethod(e.target.value as PayoutMethod)}
                    >
                      {PAYOUT_METHODS.filter((m) => m.id === 'instapay' || m.id === 'vodafone_cash').map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-xs font-black mb-1">رقم العملية (اختياري)</span>
                    <input
                      className={`${inputCls} tabular-nums`}
                      dir="ltr"
                      value={payoutReference}
                      onChange={(e) => setPayoutReference(e.target.value)}
                      placeholder="رقم العملية / المرجع"
                      autoComplete="off"
                    />
                  </label>
                  <label className="block sm:col-span-3">
                    <span className="block text-xs font-black mb-1">صورة مرجع التحويل</span>
                    <input
                      className={inputCls}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) { setPayoutReferenceImage(null); return; }
                        if (file.size > 2_500_000) {
                          setPayoutError('صورة مرجع التحويل أكبر من 2.5 ميجا — اضغطها وحاول تاني.');
                          e.target.value = '';
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => setPayoutReferenceImage({ dataUrl: String(reader.result ?? ''), name: file.name });
                        reader.onerror = () => setPayoutError('قراءة صورة مرجع التحويل فشلت.');
                        reader.readAsDataURL(file);
                      }}
                    />
                    {payoutReferenceImage && (
                      <span className="mt-2 flex items-center gap-2 text-xs font-black text-emerald-700">
                        <img src={payoutReferenceImage.dataUrl} alt="صورة مرجع التحويل" className="h-14 w-14 rounded-lg border border-[#E6E3DC] object-cover" />
                        {payoutReferenceImage.name}
                      </span>
                    )}
                  </label>
                </div>
                {payoutError && (
                  <p role="alert" className="flex items-start gap-2 text-sm font-bold text-rose-700">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {payoutError}
                  </p>
                )}
                <button
                  type="button" className={btnAccent}
                  disabled={payoutSaving || detail.commissionRemaining <= 0}
                  onClick={() => void savePayout()}
                >
                  {payoutSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Banknote className="w-3.5 h-3.5" />}
                  تسجيل الصرف
                </button>
                {detail.commissionRemaining <= 0 && (
                  <p className="text-[11px] font-bold text-[#5A5E68]">مفيش مبلغ متبقي للشريك ده دلوقتي.</p>
                )}
              </section>

              <section aria-label="سجل الصرف">
                <h4 className="font-black text-[#141517] mb-2">سجل الصرف ({fmtNum(detail.payouts.length)})</h4>
                {detail.payouts.length === 0 ? (
                  <p className="text-sm font-bold text-[#5A5E68]">لسه مفيش صرف مسجل للشريك ده.</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.payouts.map((p, i) => (
                      <li key={`${p.id}-${i}`} className={`${cardSoft} flex flex-wrap items-center justify-between gap-2 px-4 py-3`}>
                        <span className="font-black tabular-nums">{fmtEgp(p.amount)}</span>
                        <span className="text-xs font-bold text-[#5A5E68]">
                          {payoutMethodLabel(p.method)}
                          {p.reference && (
                            <>
                              {' · مرجع '}
                              <bdi dir="ltr" className="tabular-nums">{p.reference}</bdi>
                            </>
                          )}
                          {p.note ? ` · ${p.note}` : ''}
                        </span>
                        {p.referenceImageUrl && (
                          <a href={p.referenceImageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs font-black text-[#C2410C]">
                            <img src={p.referenceImageUrl} alt="صورة مرجع التحويل" className="h-12 w-12 rounded-lg border border-[#E6E3DC] object-cover" loading="lazy" />
                            صورة مرجع التحويل
                          </a>
                        )}
                        <span className="text-xs font-bold text-[#5A5E68] tabular-nums">
                          {p.createdAt ? fmtOrderDate(p.createdAt) : '—'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default AdminCouponsPanel;
