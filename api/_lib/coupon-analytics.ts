// Sketch Order — affiliate coupon analytics core (Module 3,
// 2026-12-23). Pure money math + sanitized row shapes + PIN/session
// primitives shared by admin-coupons, partner-dashboard and the
// orders-submit snapshot hook.
//
// REALITY vs spec names (verified in supabase/*.sql + api/):
//   - The coupon table is `admin_promo_codes` (there is NO
//     `promo_codes` table): id, code UNIQUE, discount_pct,
//     max_uses, used_count, expires_at, is_active.
//   - The charged net amount is `website_orders.amount` (there is
//     NO `final_price` column); gross already exists as
//     `original_amount` + `discount_pct`, and `promo_code` carries
//     the typed code (admin promo OR referral {SLUG}SK coupon).
//   - website_orders.status values: pending_review (legacy
//     'pending'), approved_building, deployed_live, rejected,
//     cancelled, archived. Buckets below map those onto the spec's
//     approved / pending / rejected.
//   - Referral codes land in promo_code too but are NOT admin
//     coupons: they never earn partner commission and never match
//     a coupon row here (unless an admin created that exact code,
//     which orders-submit already treats as an admin promo first).
//
// Money formulas (exact spec):
//   commission percent = round2(net * rate / 100), rate capped 90
//   commission fixed   = min(net, value)
//   commission none    = 0
//   netCollected = sum(amount) over APPROVED orders
//   earned       = sum(commission snapshot) over APPROVED orders
//   pendingCommission = sum(commission snapshot) over PENDING
//   platformNet  = netCollected - earned
//   remaining    = max(0, earned - paidOut)
// gross/discount sums are over APPROVED orders too (the collected
// basis); pending/rejected money never enters collected totals.
// Snapshot commission is authoritative; when a historical row has
// no snapshot yet (pre-backfill), the coupon's CURRENT terms are
// applied as a documented fallback so analytics never silently
// reports 0 for a real partner order.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  env,
  fetchWithTimeout,
  header,
  str,
  supabaseRest,
  supabaseRestAllPages,
  type ApiRequest,
  type SupabaseConfig,
} from './server.ts';
import { canonicalizeEmail } from '../../config/referral.ts';
import { hashAdminPassword, verifyAdminPasswordHash } from './admin-password.ts';
import { isProductionEnv } from './admin-owner.ts';

export type CommissionType = 'none' | 'percent' | 'fixed';
export const COMMISSION_TYPES: readonly CommissionType[] = [
  'none',
  'percent',
  'fixed',
];
/** Hard cap for percent commission (DB check + server validation). */
export const MAX_COMMISSION_PCT = 90;

export const round2 = (n: number): number =>
  Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const money = (v: unknown): number => Math.max(0, round2(num(v) ?? 0));

export function normalizeCommissionType(raw: unknown): CommissionType | null {
  const s = str(raw, 20).toLowerCase();
  return (COMMISSION_TYPES as readonly string[]).includes(s)
    ? (s as CommissionType)
    : null;
}

/** Validate commission terms; returns an Arabic error or null. */
export function commissionValidationError(
  type: CommissionType,
  value: number,
): string | null {
  if (!Number.isFinite(value) || value < 0) {
    return 'قيمة العمولة لازم تكون رقم صفر أو أكبر.';
  }
  if (type === 'percent' && value > MAX_COMMISSION_PCT) {
    return `عمولة النسبة أقصاها ${MAX_COMMISSION_PCT}% من الصافي.`;
  }
  if (type === 'fixed' && value > 1_000_000) {
    return 'قيمة العمولة الثابتة كبيرة بشكل غير منطقي — راجعها.';
  }
  return null;
}

/**
 * Partner commission for one order, from the NET collected amount
 * (website_orders.amount after the customer discount). Never
 * exceeds the net: percent is capped at 90 by validation, fixed
 * is min(net, value).
 */
export function computeCommission(
  net: number,
  type: CommissionType,
  value: number,
): number {
  const safeNet = Math.max(0, round2(net));
  const safeValue = Math.max(0, Number.isFinite(value) ? value : 0);
  if (type === 'percent') {
    return round2((safeNet * Math.min(safeValue, MAX_COMMISSION_PCT)) / 100);
  }
  if (type === 'fixed') return round2(Math.min(safeNet, safeValue));
  return 0;
}

export interface OrderMoneySnapshot {
  grossAmount: number;
  promoDiscountAmount: number;
  partnerCommissionType: CommissionType;
  partnerCommissionRate: number;
  partnerCommissionAmount: number;
}

/** Server-side snapshot stamped on website_orders at submit. */
export function buildOrderMoneySnapshot(input: {
  gross: number;
  net: number;
  commissionType: CommissionType;
  commissionValue: number;
}): OrderMoneySnapshot {
  const grossAmount = Math.max(0, round2(input.gross));
  const net = Math.max(0, round2(input.net));
  return {
    grossAmount,
    promoDiscountAmount: round2(Math.max(0, grossAmount - net)),
    partnerCommissionType: input.commissionType,
    partnerCommissionRate:
      input.commissionType === 'none' ? 0 : round2(Math.max(0, input.commissionValue)),
    partnerCommissionAmount: computeCommission(
      net,
      input.commissionType,
      input.commissionValue,
    ),
  };
}

// ---------------------------------------------------------------------------
// Status buckets (website_orders.status reality -> spec buckets)
// ---------------------------------------------------------------------------

export type OrderBucket = 'approved' | 'pending' | 'rejected';

export function orderBucket(status: unknown): OrderBucket {
  switch (str(status, 40).toLowerCase()) {
    case 'approved_building':
    case 'deployed_live':
    case 'approved':
      return 'approved';
    case 'rejected':
    case 'cancelled':
    case 'archived':
      return 'rejected';
    default:
      // pending_review + legacy 'pending' + anything unknown is
      // treated as pending: never collected, never earned.
      return 'pending';
  }
}

export function orderStatusAr(status: unknown): string {
  switch (str(status, 40).toLowerCase()) {
    case 'approved_building':
      return 'مقبول — جاري التنفيذ';
    case 'deployed_live':
      return 'مقبول — المتجر شغال';
    case 'rejected':
      return 'مرفوض';
    case 'cancelled':
      return 'ملغي';
    case 'archived':
      return 'مؤرشف';
    default:
      return 'قيد المراجعة';
  }
}

export function planNameAr(plan: unknown, planName?: unknown): string {
  switch (str(plan, 40).toLowerCase()) {
    case 'standard':
    case 'economy':
      return 'الأساسية';
    case 'pro':
      return 'الاحترافية';
    case 'custom':
    case 'custom_3d':
      return 'المخصصة';
    default:
      return str(planName, 80) || 'باقة';
  }
}

/** SK-AB12CD -> SK-***2CD style mask (last 3 chars visible). */
export function maskOrderRef(displayId: unknown): string {
  const code = str(displayId, 40).toUpperCase();
  if (!code) return 'SK-***';
  const tail = code.replace(/^SK-/, '');
  return `SK-***${tail.slice(-3)}`;
}

/** Cairo wall-clock date/time for partner-facing rows. */
export function dateCairo(iso: unknown): string {
  const raw = str(iso, 60);
  const d = new Date(raw);
  if (!raw || Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    numberingSystem: 'latn',
  }).format(d);
}

// ---------------------------------------------------------------------------
// Sanitized shapes (partner_access_code_hash NEVER leaves the server;
// only the boolean hasPin does, and only to the admin)
// ---------------------------------------------------------------------------

export interface CouponRecord {
  id: string | null;
  code: string;
  discountPct: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  partnerName: string;
  partnerEmail: string;
  partnerPhone: string;
  partnerPayoutMethod: string;
  partnerPayoutNumber: string;
  partnerNotes: string;
  commissionType: CommissionType;
  commissionValue: number;
  hasPin: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

const PAYOUT_DETAILS_MARKER = '__sketch_partner_payout__:';
export function encodePartnerPayoutDetails(method: string, number: string, notes = ''): string {
  const cleanNotes = notes.startsWith(PAYOUT_DETAILS_MARKER)
    ? notes.slice(notes.indexOf('\n') + 1)
    : notes;
  if (!method && !number) return cleanNotes;
  return `${PAYOUT_DETAILS_MARKER}${JSON.stringify({ method, number })}${cleanNotes ? `\n${cleanNotes}` : ''}`;
}
function payoutDetailsFromNotes(notes: string): { method: string; number: string } {
  if (!notes.startsWith(PAYOUT_DETAILS_MARKER)) return { method: '', number: '' };
  try {
    const parsed = JSON.parse(notes.slice(PAYOUT_DETAILS_MARKER.length).split('\n')[0] ?? '{}') as Record<string, unknown>;
    return { method: str(parsed.method, 40).toLowerCase(), number: str(parsed.number, 40) };
  } catch { return { method: '', number: '' }; }
}

export function couponFromRow(row: Record<string, unknown>): CouponRecord {
  const notes = str(row.partner_notes, 1000);
  const fallbackPayout = payoutDetailsFromNotes(notes);
  return {
    id: str(row.id, 60) || null,
    code: str(row.code, 60).toUpperCase(),
    discountPct: money(row.discount_pct),
    maxUses: num(row.max_uses),
    usedCount: Math.max(0, Math.floor(num(row.used_count) ?? 0)),
    expiresAt: str(row.expires_at, 60) || null,
    isActive: row.is_active !== false,
    partnerName: str(row.partner_name, 120),
    partnerEmail: canonicalizeEmail(str(row.partner_email, 200)) ||
      str(row.partner_email, 200).toLowerCase(),
    partnerPhone: str(row.partner_phone, 40),
    partnerPayoutMethod: str(row.partner_payout_method, 40).toLowerCase() || fallbackPayout.method,
    partnerPayoutNumber: str(row.partner_payout_number, 40) || fallbackPayout.number,
    partnerNotes: notes,
    commissionType: normalizeCommissionType(row.commission_type) ?? 'none',
    commissionValue: money(row.commission_value),
    hasPin: Boolean(str(row.partner_access_code_hash, 300)),
    createdAt: str(row.created_at, 60) || null,
    updatedAt: str(row.updated_at, 60) || null,
  };
}

export interface CouponOrderRow {
  displayId: string;
  brandName: string;
  selectedPlan: string;
  planName: string;
  status: string;
  promoCode: string;
  /** Net collected (website_orders.amount). */
  net: number;
  gross: number;
  discount: number;
  commission: number;
  commissionIsSnapshot: boolean;
  createdAt: string;
}

export function orderFromRow(
  row: Record<string, unknown>,
  coupon: CouponRecord | null,
): CouponOrderRow {
  const net = money(row.amount);
  const gross =
    num(row.gross_amount) ??
    num(row.original_amount) ??
    (num(row.discount_pct) && (num(row.discount_pct) as number) < 100
      ? round2(net / (1 - (num(row.discount_pct) as number) / 100))
      : net);
  const discount =
    num(row.promo_discount_amount) ?? Math.max(0, round2(gross - net));
  const snapshot = num(row.partner_commission_amount);
  return {
    displayId: str(row.display_id, 40),
    brandName: str(row.brand_name, 120),
    selectedPlan: str(row.selected_plan, 40),
    planName: str(row.plan_name, 120),
    status: str(row.status, 40),
    promoCode: str(row.promo_code, 60).toUpperCase(),
    net,
    gross: round2(Math.max(0, gross)),
    discount: round2(Math.max(0, discount)),
    commission:
      snapshot !== null
        ? round2(Math.max(0, snapshot))
        : coupon
          ? computeCommission(net, coupon.commissionType, coupon.commissionValue)
          : 0,
    commissionIsSnapshot: snapshot !== null,
    createdAt: str(row.created_at, 60),
  };
}

export interface PayoutRecord {
  id: string | null;
  promoCode: string;
  partnerEmail: string;
  partnerName: string;
  amount: number;
  method: string;
  reference: string;
  referenceImagePath: string;
  referenceImageUrl?: string;
  notes: string;
  paidAt: string | null;
  createdAt: string | null;
}

export function payoutFromRow(row: Record<string, unknown>): PayoutRecord {
  return {
    id: str(row.id, 60) || null,
    promoCode: str(row.promo_code, 60).toUpperCase(),
    partnerEmail: str(row.partner_email, 200).toLowerCase(),
    partnerName: str(row.partner_name, 120),
    amount: money(row.amount),
    method: str(row.method, 40),
    reference: str(row.reference, 160),
    referenceImagePath:
      str(row.reference_image_path, 300) ||
      (str(row.reference, 300).startsWith('partner-payouts/') ? str(row.reference, 300) : ''),
    notes: str(row.notes, 1000),
    paidAt: str(row.paid_at, 60) || null,
    createdAt: str(row.created_at, 60) || null,
  };
}

export interface CouponAnalytics {
  code: string;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  /** Approved-basis sums. */
  gross: number;
  discount: number;
  netCollected: number;
  earned: number;
  pendingCommission: number;
  pendingNet: number;
  platformNet: number;
  paidOut: number;
  remaining: number;
  overpaid: number;
}

export function aggregateCouponAnalytics(
  code: string,
  orders: CouponOrderRow[],
  payouts: PayoutRecord[],
): CouponAnalytics {
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  let gross = 0;
  let discount = 0;
  let netCollected = 0;
  let earned = 0;
  let pendingCommission = 0;
  let pendingNet = 0;
  for (const order of orders) {
    const bucket = orderBucket(order.status);
    if (bucket === 'approved') {
      approvedCount += 1;
      gross += order.gross;
      discount += order.discount;
      netCollected += order.net;
      earned += order.commission;
    } else if (bucket === 'pending') {
      pendingCount += 1;
      pendingCommission += order.commission;
      pendingNet += order.net;
    } else {
      rejectedCount += 1;
    }
  }
  const paidOut = payouts.reduce((sum, p) => sum + p.amount, 0);
  const earnedR = round2(earned);
  const paidOutR = round2(paidOut);
  const netR = round2(netCollected);
  return {
    code,
    approvedCount,
    pendingCount,
    rejectedCount,
    gross: round2(gross),
    discount: round2(discount),
    netCollected: netR,
    earned: earnedR,
    pendingCommission: round2(pendingCommission),
    pendingNet: round2(pendingNet),
    platformNet: round2(netR - earnedR),
    paidOut: paidOutR,
    remaining: round2(Math.max(0, earnedR - paidOutR)),
    overpaid: round2(Math.max(0, paidOutR - earnedR)),
  };
}

export function sumAnalytics(list: CouponAnalytics[]): CouponAnalytics {
  const total = aggregateCouponAnalytics('', [], []);
  for (const a of list) {
    total.approvedCount += a.approvedCount;
    total.pendingCount += a.pendingCount;
    total.rejectedCount += a.rejectedCount;
    total.gross = round2(total.gross + a.gross);
    total.discount = round2(total.discount + a.discount);
    total.netCollected = round2(total.netCollected + a.netCollected);
    total.earned = round2(total.earned + a.earned);
    total.pendingCommission = round2(total.pendingCommission + a.pendingCommission);
    total.pendingNet = round2(total.pendingNet + a.pendingNet);
    total.paidOut = round2(total.paidOut + a.paidOut);
  }
  total.platformNet = round2(total.netCollected - total.earned);
  total.remaining = round2(Math.max(0, total.earned - total.paidOut));
  total.overpaid = round2(Math.max(0, total.paidOut - total.earned));
  return total;
}

// ---------------------------------------------------------------------------
// DB loaders (service role; pre-SQL tolerant with schemaReady flag)
// ---------------------------------------------------------------------------

const COUPON_SELECT_FULL =
  'id,code,discount_pct,max_uses,used_count,expires_at,is_active,created_at,updated_at,' +
  'partner_name,partner_email,partner_phone,partner_payout_method,partner_payout_number,partner_notes,commission_type,commission_value,partner_access_code_hash';
const COUPON_SELECT_PARTNER =
  'id,code,discount_pct,max_uses,used_count,expires_at,is_active,created_at,updated_at,' +
  'partner_name,partner_email,partner_phone,partner_notes,commission_type,commission_value,partner_access_code_hash';
const COUPON_SELECT_LEGACY =
  'id,code,discount_pct,max_uses,used_count,expires_at,is_active,created_at,updated_at';
const ORDER_SELECT_FULL =
  'display_id,brand_name,selected_plan,plan_name,status,promo_code,amount,original_amount,discount_pct,' +
  'gross_amount,promo_discount_amount,partner_commission_type,partner_commission_rate,partner_commission_amount,created_at';
const ORDER_SELECT_LEGACY =
  'display_id,brand_name,selected_plan,plan_name,status,promo_code,amount,original_amount,discount_pct,created_at';

export interface CouponData {
  coupons: CouponRecord[];
  ordersByCode: Map<string, CouponOrderRow[]>;
  payoutsByCode: Map<string, PayoutRecord[]>;
  /** false until supabase/affiliate-coupons-system.sql is applied. */
  schemaReady: boolean;
  complete: boolean;
}

async function loadRowsWithFallback(
  cfg: SupabaseConfig,
  tablePath: (select: string) => string,
  fullSelect: string,
  legacySelect: string,
  middleSelect?: string,
): Promise<{ rows: Record<string, unknown>[]; schemaReady: boolean; complete: boolean }> {
  const full = await supabaseRestAllPages(cfg, tablePath(fullSelect), {
    order: 'created_at.desc,id.desc',
  });
  if (full.result.ok) {
    return { rows: full.rows, schemaReady: true, complete: full.complete };
  }
  if (middleSelect) {
    const middle = await supabaseRestAllPages(cfg, tablePath(middleSelect), {
      order: 'created_at.desc,id.desc',
    });
    if (middle.result.ok) {
      // Partner schema is ready; only payout-detail columns may be
      // pending, and those fall back to partner_notes encoding.
      return { rows: middle.rows, schemaReady: true, complete: middle.complete };
    }
  }
  const legacy = await supabaseRestAllPages(cfg, tablePath(legacySelect), {
    order: 'created_at.desc,id.desc',
  });
  return {
    rows: legacy.rows,
    schemaReady: false,
    complete: legacy.complete && legacy.result.ok,
  };
}

/** All coupons + their orders + payouts, grouped by upper-case code. */
export async function loadCouponData(cfg: SupabaseConfig): Promise<CouponData> {
  const [couponLoad, orderLoad, payoutLoad] = await Promise.all([
    loadRowsWithFallback(
      cfg,
      (s) => `admin_promo_codes?select=${s}`,
      COUPON_SELECT_FULL,
      COUPON_SELECT_LEGACY,
      COUPON_SELECT_PARTNER,
    ),
    loadRowsWithFallback(
      cfg,
      (s) => `website_orders?promo_code=not.is.null&select=${s}`,
      ORDER_SELECT_FULL,
      ORDER_SELECT_LEGACY,
    ),
    (async () => {
      const full = await supabaseRestAllPages(
        cfg,
        'promo_coupon_payouts?select=id,promo_code,partner_email,partner_name,amount,method,reference,reference_image_path,notes,paid_at,created_at',
        { order: 'paid_at.desc,id.desc' },
      );
      if (full.result.ok) return full;
      return supabaseRestAllPages(
        cfg,
        'promo_coupon_payouts?select=id,promo_code,partner_email,partner_name,amount,method,reference,notes,paid_at,created_at',
        { order: 'paid_at.desc,id.desc' },
      );
    })(),
  ]);
  const coupons = couponLoad.rows
    .map(couponFromRow)
    .filter((c) => c.code)
    .sort((a, b) => a.code.localeCompare(b.code));
  const byCode = new Map(coupons.map((c) => [c.code, c]));
  const ordersByCode = new Map<string, CouponOrderRow[]>();
  for (const row of orderLoad.rows) {
    const code = str(row.promo_code, 60).toUpperCase();
    const coupon = byCode.get(code);
    if (!coupon) continue; // referral / deleted code: not a partner coupon
    const list = ordersByCode.get(code) ?? [];
    list.push(orderFromRow(row, coupon));
    ordersByCode.set(code, list);
  }
  const payoutsByCode = new Map<string, PayoutRecord[]>();
  if (payoutLoad.result.ok) {
    for (const row of payoutLoad.rows) {
      const payout = payoutFromRow(row);
      const list = payoutsByCode.get(payout.promoCode) ?? [];
      list.push(payout);
      payoutsByCode.set(payout.promoCode, list);
    }
  }
  return {
    coupons,
    ordersByCode,
    payoutsByCode,
    schemaReady:
      couponLoad.schemaReady && orderLoad.schemaReady && payoutLoad.result.ok,
    complete:
      couponLoad.complete &&
      orderLoad.complete &&
      (payoutLoad.complete || !payoutLoad.result.ok),
  };
}

/** One coupon row (full select; null pre-SQL or when absent). */
export async function loadCouponByCode(
  cfg: SupabaseConfig,
  code: string,
): Promise<{ coupon: CouponRecord | null; raw: Record<string, unknown> | null; schemaReady: boolean }> {
  let res = await supabaseRest(
    cfg,
    `admin_promo_codes?code=eq.${encodeURIComponent(code)}&select=${COUPON_SELECT_FULL}&limit=1`,
    {},
    8000,
  );
  if (!res.ok) {
    res = await supabaseRest(
      cfg,
      `admin_promo_codes?code=eq.${encodeURIComponent(code)}&select=${COUPON_SELECT_PARTNER}&limit=1`,
      {},
      8000,
    );
  }
  if (!res.ok) return { coupon: null, raw: null, schemaReady: false };
  const raw =
    Array.isArray(res.data) && res.data.length
      ? (res.data[0] as Record<string, unknown>)
      : null;
  return { coupon: raw ? couponFromRow(raw) : null, raw, schemaReady: true };
}

export async function signPayoutReferenceImages(
  cfg: SupabaseConfig,
  payouts: PayoutRecord[],
): Promise<PayoutRecord[]> {
  return Promise.all(payouts.map(async (payout) => {
    const path = payout.referenceImagePath.replace(/^\/+/, '');
    if (!path.startsWith('partner-payouts/')) return payout;
    try {
      const res = await fetchWithTimeout(
        `${cfg.url}/storage/v1/object/sign/order-receipts/${path.split('/').map(encodeURIComponent).join('/')}`,
        {
          method: 'POST',
          headers: {
            apikey: cfg.serviceKey,
            Authorization: `Bearer ${cfg.serviceKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ expiresIn: 3600 }),
        },
        8000,
      );
      if (!res.ok) return payout;
      const data = (await res.json()) as Record<string, unknown>;
      const signed = str(data.signedURL ?? data.signedUrl, 3000);
      if (!signed) return payout;
      return {
        ...payout,
        reference: payout.reference.startsWith('partner-payouts/') ? '' : payout.reference,
        referenceImageUrl: signed.startsWith('http') ? signed : `${cfg.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`,
      };
    } catch {
      return payout;
    }
  }));
}

// ---------------------------------------------------------------------------
// Partner PIN (scrypt hash only; plaintext returned ONCE by admin upsert)
// ---------------------------------------------------------------------------

/** 8-digit numeric PIN, crypto-random, leading zeros kept. */
export function generatePartnerPin(): string {
  return String(randomInt(0, 100_000_000)).padStart(8, '0');
}

/** '<saltHex>:<scryptHex>' — same primitive/params as admin password. */
export const hashPartnerPin = (pin: string): string => hashAdminPassword(pin);

export const verifyPartnerPin = (pin: string, stored: unknown): boolean =>
  /^\d{4,12}$/.test(pin) && verifyAdminPasswordHash(pin, stored);

// Fixed dummy hash for timing-equalized generic 401s: unknown
// email/code (or no active candidate) still pays one scrypt.
const DUMMY_PIN_HASH =
  'ede3ba9aaa75b9735edf6a1b65bc2bac:d7a6b12eb7e132abd53f82357346df313c960b0ca9ebe34fc117d496a2822922ddfa7815b43475cef8617b9ad374d9825e9ac0bcdae2685bb2596e20b4f7e563';
export const verifyPartnerPinDummy = (pin: string): void => {
  verifyAdminPasswordHash(/^\d{4,12}$/.test(pin) ? pin : '00000000', DUMMY_PIN_HASH);
};

// ---------------------------------------------------------------------------
// Partner session cookie (HMAC pattern mirrored from admin-session.ts:
// v2-style payload+signature, domain-separated signing input, short
// 2h absolute expiry, secret = ADMIN_SESSION_SECRET/ADMIN_API_SECRET
// >= 32 chars, fail closed when unset). Claims bind the partner by
// canonical email and/or the coupon code the PIN belongs to.
// ---------------------------------------------------------------------------

export const PARTNER_SESSION_COOKIE = 'sketch_partner_session';
export const PARTNER_SESSION_TTL_SEC = 2 * 60 * 60;

export interface PartnerSessionClaims {
  sub: 'partner';
  /** Canonical partner email — required; code-only sessions are dead. */
  email: string;
  /** Legacy field, always '' on new sessions; never an identity. */
  code: string;
  /** Partner session_version at mint (absent = legacy/pre-SQL). */
  sv?: number;
  cc?: string;
  ua?: string;
  iat: number;
  exp: number;
}

function partnerSigningSecret(): string {
  const e = env();
  const explicit = (e.ADMIN_SESSION_SECRET || e.ADMIN_API_SECRET || '').trim();
  return explicit.length >= 32 ? explicit : '';
}

const b64url = (buf: Buffer): string =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function partnerSign(payloadSegment: string, secret: string): string {
  return b64url(
    createHmac('sha256', secret).update(`partner-v1.${payloadSegment}`).digest(),
  );
}

export function mintPartnerSessionToken(
  identity: { email: string; code: string; sv?: number; cc?: string; ua?: string },
  now: number = Date.now(),
): { token: string; expiresAt: string } | null {
  const secret = partnerSigningSecret();
  if (!secret) return null;
  // No email, no session: a coupon code alone never signs in.
  if (!canonicalizeEmail(identity.email)) return null;
  const iat = Math.floor(now / 1000);
  const claims: PartnerSessionClaims = {
    sub: 'partner',
    email: identity.email,
    code: identity.code,
    ...(identity.sv !== undefined ? { sv: identity.sv } : {}),
    ...(identity.cc !== undefined ? { cc: identity.cc } : {}),
    ...(identity.ua !== undefined ? { ua: identity.ua } : {}),
    iat,
    exp: iat + PARTNER_SESSION_TTL_SEC,
  };
  const payload = b64url(Buffer.from(JSON.stringify(claims), 'utf8'));
  return {
    token: `p1.${payload}.${partnerSign(payload, secret)}`,
    expiresAt: new Date(claims.exp * 1000).toISOString(),
  };
}

export function verifyPartnerSessionToken(
  token: string,
  now: number = Date.now(),
): PartnerSessionClaims | null {
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'p1') return null;
    const secret = partnerSigningSecret();
    if (!secret) return null;
    const payloadPart = parts[1] ?? '';
    const expected = Buffer.from(partnerSign(payloadPart, secret), 'utf8');
    const presented = Buffer.from(parts[2] ?? '', 'utf8');
    if (expected.length !== presented.length) return null;
    if (!timingSafeEqual(expected, presented)) return null;
    const claims = JSON.parse(
      Buffer.from(payloadPart.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    ) as Partial<PartnerSessionClaims>;
    if (claims.sub !== 'partner') return null;
    const nowSec = Math.floor(now / 1000);
    if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return null;
    if (typeof claims.iat !== 'number' || claims.iat > nowSec + 300) return null;
    if (claims.exp - claims.iat > PARTNER_SESSION_TTL_SEC) return null;
    const email = canonicalizeEmail(str(claims.email, 200));
    // Code-only cookies minted before email+PIN became the only
    // PIN path are rejected; the code claim is never an identity.
    if (!email) return null;
    return {
      sub: 'partner', email, code: '', iat: claims.iat, exp: claims.exp,
      ...(typeof claims.sv === 'number' ? { sv: claims.sv } : {}),
      ...(typeof claims.cc === 'string' ? { cc: claims.cc } : {}),
      ...(typeof claims.ua === 'string' ? { ua: claims.ua } : {}),
    };
  } catch {
    return null;
  }
}

function cookieSecureAttr(req: ApiRequest): string {
  if (isProductionEnv()) return '; Secure';
  const proto = header(req, 'x-forwarded-proto').split(',')[0]?.trim().toLowerCase();
  if (proto === 'https') return '; Secure';
  const host = header(req, 'host').trim().toLowerCase();
  const hostname = host.startsWith('[')
    ? host.slice(0, host.indexOf(']') + 1)
    : host.split(':')[0] ?? '';
  const isLocal =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  return isLocal ? '' : '; Secure';
}

export const partnerSessionCookieHeader = (req: ApiRequest, token: string): string =>
  `${PARTNER_SESSION_COOKIE}=${token}; HttpOnly${cookieSecureAttr(req)}; SameSite=Strict; Path=/api; Max-Age=${PARTNER_SESSION_TTL_SEC}`;

export const partnerSessionClearCookieHeader = (req: ApiRequest): string =>
  `${PARTNER_SESSION_COOKIE}=; HttpOnly${cookieSecureAttr(req)}; SameSite=Strict; Path=/api; Max-Age=0`;

export function partnerSessionCookieValue(req: ApiRequest): string {
  const raw = header(req, 'cookie');
  if (!raw) return '';
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${PARTNER_SESSION_COOKIE}=`)) {
      return trimmed.slice(PARTNER_SESSION_COOKIE.length + 1).trim();
    }
  }
  return '';
}
