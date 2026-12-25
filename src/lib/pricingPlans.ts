// Sketch Order — Pricing plans + promo codes (Admin OS M8, 2026-12-13).
//
// Public-safe registry, same contract as templateOverrides (M6):
//   - DEFAULT_PLANS mirror the LIVE pricing exactly (economy 3500,
//     pro 4800, custom = custom price). compareAtPriceEgp / discountPct
//     are null and showDiscountBadge is false — NO before-price or
//     offer is invented; a discount badge appears only after Kareem
//     sets one in the admin panel and publishes.
//   - Published plans live in Supabase `admin_pricing_plans`;
//     public reads use the public_pricing_plans view (active,
//     display columns) with a localStorage mirror. A successful
//     cloud fetch replaces the mirror; a failed fetch (unconfigured /
//     table missing / offline) keeps it, so the public pricing section
//     and the checkout modal always render.
//   - Promo codes live in `admin_promo_codes`. Public validation
//     (display only) goes through the validate_promo_code RPC in
//     supabase/admin-schema.sql because the public SELECT policy
//     only exposes active, unexpired codes — without the RPC an
//     expired/inactive code is indistinguishable from a typo.
//     ATOM07: no anon SELECT fallback (select('*') leaked
//     partner/commission); RPC failure falls to the local mirror
//     (codes Kareem created on this device). Redemption is
//     server-only: /api/orders/submit claims
//     one use atomically bound to the saved order (Wave 1) — the
//     browser never increments used_count.
//   - This module must never import admin-only UI or the admin SQL.
import { useSyncExternalStore } from 'react';
// Phase 1.6 bundle: PostgREST directly (restClient, like
// templateLikes in Phase 1.5) instead of supabase-js — the pricing
// section is on the home first-paint path and must not drag the
// ~53KB-gz supabase vendor chunk with it. Same tables, columns,
// order, pagination and RLS (restClient forwards the stored
// session token for admin writes, anon key otherwise).
import { isSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabaseConfig';
import { restRpc } from './restClient';
// Stage 1 G: admin publish/CRUD + admin loads (incl. inactive
// plans / all promos) go through POST /api/admin/data; public
// reads above (active plans, promo validation) stay on the
// public REST path. Stage 1 K bundle: the gateway client is
// dynamic-imported inside those async admin paths only, so
// public closures importing this module never carry adminDataApi.
const loadAdminDb = async () =>
  (await import('./admin/adminDataApi')).adminDb;
import type { PricingPlan } from '../types';
import { formatCurrencyEGP } from '../utils/format-numbers';
import {
  isReferralCodeShape,
  validateReferralCode as validateReferralCoupon,
} from './referral';
import { safeLocalSet, safeJsonParse } from './safe';
import { fetchAllPaginated, mayReplaceWithRead } from './paginated';

export type PricingPlanId = 'economy' | 'pro' | 'custom_3d';
export type LegacyPricingPlanId = 'standard' | 'pro' | 'custom';

export const LEGACY_TO_PRICING_ID: Record<LegacyPricingPlanId, PricingPlanId> = {
  standard: 'economy',
  pro: 'pro',
  custom: 'custom_3d',
};
export const PRICING_TO_LEGACY_ID: Record<PricingPlanId, LegacyPricingPlanId> = {
  economy: 'standard',
  pro: 'pro',
  custom_3d: 'custom',
};

/** One published plan (admin_pricing_plans row, camelCase). */
export interface PublishedPlan {
  id: PricingPlanId;
  nameAr: string;
  nameEn: string;
  subtitleAr: string | null;
  badgeAr: string | null;
  currentPriceEgp: number | null;
  compareAtPriceEgp: number | null;
  discountPct: number | null;
  showDiscountBadge: boolean;
  isCustomPrice: boolean;
  customPriceLabelAr: string | null;
  shimmerEnabled: boolean;
  ctaTextAr: string | null;
  features: string[];
  highlightPills: string[];
  noteAr: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string | null;
}

export interface PromoCode {
  id: string | null;
  code: string;
  discountPct: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

// ---------------------------------------------------------------------------
// Defaults — the live prices, no invented offers (schema seed verbatim)
// ---------------------------------------------------------------------------

export const DEFAULT_PLANS: PublishedPlan[] = [
  {
    id: 'economy',
    nameAr: 'الباقة الاقتصادية',
    nameEn: 'Economy Store',
    subtitleAr:
      'مناسبة للمشاريع الناشئة والبدايات البسيطة اللي محتاجة متجر سريع ومنظم لاستقبال الأوردرات بدون تعقيد.',
    badgeAr: null,
    currentPriceEgp: 3500,
    compareAtPriceEgp: null,
    discountPct: null,
    showDiscountBadge: false,
    isCustomPrice: false,
    customPriceLabelAr: null,
    shimmerEnabled: false,
    ctaTextAr: 'اختر هذه الباقة واستلم في أقل من 15 دقيقة',
    features: [
      'استقبال وتنظيم الأوردرات أوتوماتيك على الواتساب',
      'قاعدة بيانات سريعة لحفظ بيانات الزباين والطلبات',
      'لوحة تحكم سهلة لإضافة وتعديل المنتجات والأسعار',
      'إمكانية إضافة حتى 4 أقسام/تصنيفات فقط',
      'لينك خاص بمتجرك مجاناً',
      'الدفع مرة واحدة فقط والضمان مدى الحياة',
      'تسليم وتفعيل المتجر في أقل من 15 دقيقة',
    ],
    highlightPills: ['قاعدة بيانات الطلبات', 'لوحة تحكم'],
    noteAr: 'حد أقصى 4 أقسام داخل المتجر',
    sortOrder: 1,
    isActive: true,
    updatedAt: null,
  },
  {
    id: 'pro',
    nameAr: 'باقة المحترفين والنمو',
    nameEn: 'Growth & Analytics Pro',
    subtitleAr:
      'الحل الشامل لبراندات الملابس، الكوتشيات، والمطاعم اللي محتاجة سيستم إدارة متكامل وتحليل أرباح احترافي.',
    badgeAr: 'الأكثر طلباً واختياراً',
    currentPriceEgp: 4800,
    compareAtPriceEgp: null,
    discountPct: null,
    showDiscountBadge: false,
    isCustomPrice: false,
    customPriceLabelAr: null,
    shimmerEnabled: true,
    ctaTextAr: 'اختر هذه الباقة واستلم في أقل من 15 دقيقة',
    features: [
      'عدد لا نهائي من إضافة الأقسام والمنتجات والصور بدون أي حدود',
      'سيستم ذكي متكامل لتحليل المبيعات وصافي الأرباح',
      'تقارير إجمالي الأرباح، التكاليف، وحساب صافي الربح الحقيقي',
      'معرفة أكثر المنتجات مبيعاً وأوقات الذروة في الأوردرات',
      'ربط الدفع الإلكتروني: إنستاباي، فودافون كاش، وكروت ميزة وفيزا',
      'تحديد مقاسات وألوان ديناميكية مع فحص فوري للمخزون',
      'الدفع مرة واحدة فقط والضمان مدى الحياة لمتجرك',
      'سرعة فائقة في التواصل مع الدعم الفني المباشر',
      'تسليم وتفعيل المتجر في أقل من 15 دقيقة',
    ],
    highlightPills: ['قاعدة بيانات الطلبات', 'سيستم الأرباح'],
    noteAr: null,
    sortOrder: 2,
    isActive: true,
    updatedAt: null,
  },
  {
    id: 'custom_3d',
    nameAr: 'الباقة المخصصة (Custom 3D)',
    nameEn: 'VIP Custom Experience',
    subtitleAr:
      'تصميم واجهة مخصصة بالكامل لعلامتك التجارية من الصفر مع عناصر 3D تفاعلية وأنيميشن (السعر يختلف على حسب المطلوب ومتطلبات براندك).',
    badgeAr: 'واجهة خاصة بالكامل',
    currentPriceEgp: null,
    compareAtPriceEgp: null,
    discountPct: null,
    showDiscountBadge: false,
    isCustomPrice: true,
    customPriceLabelAr: 'سعر مخصص حسب المطلوب',
    shimmerEnabled: false,
    ctaTextAr: 'اطلب عرض سعر لمتجرك المخصص ←',
    features: [
      'كل مميزات باقة الـ Pro (أقسام لا نهائية + سيستم الأرباح وقاعدة بيانات متطورة)',
      'تصميم واجهة مخصصة بالكامل مش مجرد تيمبليت جاهز',
      'عناصر ثلاثية الأبعاد تفاعلية للمنتجات',
      'إمكانية دوران المنتج 360 درجة وتفاعل حركي فائق السلاسة',
      'أنيميشن سينمائي مخصص ومؤثرات صوتية فريدة لشخصية براندك',
      'ربط مباشر مع شركات الشحن المصرية (بوالص شحن بنقرة واحدة)',
      'أولوية دعم فني VIP وتحديثات مستمرة لمتجرك',
      'الضمان مدى الحياة وتواصل فوري ومباشر مع الدعم',
    ],
    highlightPills: ['قاعدة بيانات الطلبات', '3D تفاعلي مخصص'],
    noteAr: 'يتم تحديد مدة التنفيذ والسعر حسب تفاصيل مشروعك',
    sortOrder: 3,
    isActive: true,
    updatedAt: null,
  },
];

export function defaultPlan(id: PricingPlanId): PublishedPlan {
  const found = DEFAULT_PLANS.find((p) => p.id === id) ?? DEFAULT_PLANS[0];
  return { ...found, features: [...found.features], highlightPills: [...found.highlightPills] };
}

// ---------------------------------------------------------------------------
// Pure pricing / promo math (fixture-tested)
// ---------------------------------------------------------------------------

/** Whole-EGP rounding — prices on the site are always whole pounds. */
export function roundEgp(value: number): number {
  // Epsilon guards float dust: 3500 * 0.67 = 837.4999… must round to 838.
  return Math.round(value + 1e-9);
}

/** Discount % from before/current, 1 decimal; null when not a discount. */
export function discountPctFromPrices(
  compareAtEgp: number | null | undefined,
  currentEgp: number | null | undefined,
): number | null {
  if (
    typeof compareAtEgp !== 'number' ||
    typeof currentEgp !== 'number' ||
    !Number.isFinite(compareAtEgp) ||
    !Number.isFinite(currentEgp) ||
    compareAtEgp <= 0 ||
    currentEgp < 0 ||
    currentEgp >= compareAtEgp
  ) {
    return null;
  }
  return Math.round(((compareAtEgp - currentEgp) / compareAtEgp) * 1000) / 10;
}

/** Current price from before + discount % (whole EGP). */
export function currentFromDiscount(
  compareAtEgp: number | null | undefined,
  discountPct: number | null | undefined,
): number | null {
  if (
    typeof compareAtEgp !== 'number' ||
    typeof discountPct !== 'number' ||
    !Number.isFinite(compareAtEgp) ||
    !Number.isFinite(discountPct) ||
    compareAtEgp <= 0 ||
    discountPct < 0 ||
    discountPct > 100
  ) {
    return null;
  }
  return roundEgp(compareAtEgp * (1 - discountPct / 100));
}

export interface PromoApplication {
  originalEgp: number;
  discountPct: number;
  discountAmountEgp: number;
  totalEgp: number;
}

/** Apply a promo % to an amount. Total never goes below 0. */
export function applyPromo(amountEgp: number, discountPct: number): PromoApplication {
  const originalEgp = Math.max(0, roundEgp(amountEgp));
  const pct = Math.min(100, Math.max(0, discountPct));
  const totalEgp = Math.max(0, roundEgp(originalEgp * (1 - pct / 100)));
  return {
    originalEgp,
    discountPct: pct,
    discountAmountEgp: originalEgp - totalEgp,
    totalEgp,
  };
}

export type PromoStatus = 'ok' | 'not_found' | 'inactive' | 'expired' | 'exhausted';

/** Pure promo validation against a known record (local mirror / tests). */
export function validatePromoRecord(
  promo: PromoCode | null | undefined,
  now: Date = new Date(),
): PromoStatus {
  if (!promo) return 'not_found';
  if (!promo.isActive) return 'inactive';
  if (promo.expiresAt) {
    const expiry = new Date(promo.expiresAt).getTime();
    if (!Number.isNaN(expiry) && expiry <= now.getTime()) return 'expired';
  }
  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) return 'exhausted';
  return 'ok';
}

/** Normalize a typed/created code: trim + uppercase, inner spaces out. */
export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

// ---------------------------------------------------------------------------
// Sanitizers (cloud rows / localStorage are untrusted input)
// ---------------------------------------------------------------------------

function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asStringArray(value: unknown, cap = 30): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
    .map((v) => v.slice(0, 300))
    .slice(0, cap);
}

export function sanitizePlan(raw: unknown): PublishedPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = r.id;
  if (id !== 'economy' && id !== 'pro' && id !== 'custom_3d') return null;
  const fallback = defaultPlan(id);
  const str = (v: unknown, fb: string | null): string | null =>
    typeof v === 'string' && v.trim() !== '' ? v.slice(0, 600) : fb;
  const features = asStringArray(r.features ?? r.features_json);
  const pills = asStringArray(r.highlightPills ?? r.highlight_pills_json, 4);
  return {
    id,
    nameAr: str(r.nameAr ?? r.name_ar, fallback.nameAr) ?? fallback.nameAr,
    nameEn: str(r.nameEn ?? r.name_en, fallback.nameEn) ?? fallback.nameEn,
    subtitleAr: str(r.subtitleAr ?? r.subtitle_ar, fallback.subtitleAr),
    badgeAr: str(r.badgeAr ?? r.badge_ar, null),
    currentPriceEgp: asNumber(r.currentPriceEgp ?? r.current_price_egp),
    compareAtPriceEgp: asNumber(r.compareAtPriceEgp ?? r.compare_at_price_egp),
    discountPct: asNumber(r.discountPct ?? r.discount_pct),
    showDiscountBadge: Boolean(r.showDiscountBadge ?? r.show_discount_badge),
    isCustomPrice: Boolean(r.isCustomPrice ?? r.is_custom_price),
    customPriceLabelAr: str(r.customPriceLabelAr ?? r.custom_price_label_ar, null),
    shimmerEnabled: Boolean(r.shimmerEnabled ?? r.shimmer_enabled),
    ctaTextAr: str(r.ctaTextAr ?? r.cta_text_ar, null),
    features: features.length ? features : fallback.features,
    highlightPills: pills.length ? pills : fallback.highlightPills,
    noteAr: str(r.noteAr ?? r.note_ar, null),
    sortOrder: asNumber(r.sortOrder ?? r.sort_order) ?? fallback.sortOrder,
    isActive: (r.isActive ?? r.is_active) !== false,
    updatedAt: typeof (r.updatedAt ?? r.updated_at) === 'string'
      ? ((r.updatedAt ?? r.updated_at) as string)
      : null,
  };
}

export function sanitizePromo(raw: unknown): PromoCode | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const code = typeof r.code === 'string' ? normalizePromoCode(r.code) : '';
  const discountPct = asNumber(r.discountPct ?? r.discount_pct);
  if (!code || discountPct === null) return null;
  return {
    id: typeof r.id === 'string' ? r.id : null,
    code,
    discountPct: Math.min(100, Math.max(0, discountPct)),
    maxUses: asNumber(r.maxUses ?? r.max_uses),
    usedCount: Math.max(0, asNumber(r.usedCount ?? r.used_count) ?? 0),
    expiresAt: typeof (r.expiresAt ?? r.expires_at) === 'string'
      ? ((r.expiresAt ?? r.expires_at) as string)
      : null,
    isActive: (r.isActive ?? r.is_active) !== false,
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string'
      ? ((r.createdAt ?? r.created_at) as string)
      : null,
    updatedAt: typeof (r.updatedAt ?? r.updated_at) === 'string'
      ? ((r.updatedAt ?? r.updated_at) as string)
      : null,
  };
}

function planToRow(plan: PublishedPlan): Record<string, unknown> {
  return {
    id: plan.id,
    name_ar: plan.nameAr,
    name_en: plan.nameEn,
    subtitle_ar: plan.subtitleAr,
    badge_ar: plan.badgeAr,
    current_price_egp: plan.isCustomPrice ? null : plan.currentPriceEgp,
    compare_at_price_egp: plan.compareAtPriceEgp,
    discount_pct: plan.discountPct,
    show_discount_badge: plan.showDiscountBadge,
    is_custom_price: plan.isCustomPrice,
    custom_price_label_ar: plan.customPriceLabelAr,
    shimmer_enabled: plan.shimmerEnabled,
    cta_text_ar: plan.ctaTextAr,
    features_json: plan.features,
    highlight_pills_json: plan.highlightPills,
    note_ar: plan.noteAr,
    sort_order: plan.sortOrder,
    is_active: plan.isActive,
  };
}

/**
 * FLOW-54 (Wave 1): used_count is server-owned (atomic claim inside
 * /api/orders/submit). It is EXCLUDED from every UPDATE payload so
 * an admin edit from a stale draft can never overwrite/rewind the
 * real count. It rides along only on INSERT of a brand-new code
 * (normally 0; backup restore of a not-yet-existing code preserves
 * its historical count).
 */
function promoToRow(
  promo: PromoCode,
  opts: { includeUsedCount?: boolean } = {},
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    code: promo.code,
    discount_pct: promo.discountPct,
    max_uses: promo.maxUses,
    expires_at: promo.expiresAt,
    is_active: promo.isActive,
  };
  if (opts.includeUsedCount) row.used_count = promo.usedCount;
  if (promo.id) row.id = promo.id;
  return row;
}

// ---------------------------------------------------------------------------
// Registry: published plans + local promo mirror
// ---------------------------------------------------------------------------

export const PRICING_PLANS_STORAGE_KEY = 'sketch_pricing_plans_v1';
export const PROMO_CODES_STORAGE_KEY = 'sketch_promo_codes_v1';

export type PricingLoadStatus = 'loading' | 'ready' | 'failed';

interface PricingState {
  /** Published plans by id; empty = nothing published, use defaults. */
  plans: Partial<Record<PricingPlanId, PublishedPlan>>;
  /** Local promo mirror (admin device / pre-SQL fallback). */
  promos: PromoCode[];
  /** Where the current plans came from. */
  source: 'defaults' | 'local' | 'cloud';
  /**
   * STEP3-4 pricing honesty: 'ready' only after the published cloud
   * rows landed (the server charges from those rows, never from the
   * bundled defaults). Checkout labels prices provisional and offers
   * retry while loading/failed instead of presenting a guess as final.
   */
  status: PricingLoadStatus;
}

function storageGet(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') safeLocalSet(key, value);
  } catch {
    // Private mode / quota: registry still works in-memory.
  }
}

function readLocalPlans(): Partial<Record<PricingPlanId, PublishedPlan>> {
  try {
    const raw = storageGet(PRICING_PLANS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = safeJsonParse(raw) as unknown;
    const list = Array.isArray(parsed) ? parsed : [];
    const out: Partial<Record<PricingPlanId, PublishedPlan>> = {};
    for (const item of list) {
      const plan = sanitizePlan(item);
      if (plan) out[plan.id] = plan;
    }
    return out;
  } catch {
    return {};
  }
}

function readLocalPromos(): PromoCode[] {
  try {
    const raw = storageGet(PROMO_CODES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizePromo)
      .filter((p): p is PromoCode => p !== null);
  } catch {
    return [];
  }
}

const localPlansAtBoot = readLocalPlans();
let state: PricingState = {
  plans: localPlansAtBoot,
  promos: readLocalPromos(),
  source: Object.keys(localPlansAtBoot).length ? 'local' : 'defaults',
  status: 'loading',
};
const listeners = new Set<() => void>();
let cloudFetchStarted = false;
let cloudFetchInFlight: Promise<boolean> | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

function persistPlans(): void {
  storageSet(PRICING_PLANS_STORAGE_KEY, JSON.stringify(Object.values(state.plans)));
}

function persistPromos(): void {
  storageSet(PROMO_CODES_STORAGE_KEY, JSON.stringify(state.promos));
}

export function getPricingState(): PricingState {
  return state;
}

/** Effective plan: published override or the live default. */
export function effectivePlan(id: PricingPlanId): PublishedPlan {
  return state.plans[id] ?? defaultPlan(id);
}

export function effectivePlans(): PublishedPlan[] {
  return (['economy', 'pro', 'custom_3d'] as PricingPlanId[]).map(effectivePlan);
}

/** Fetch published plans from the cloud once; failure keeps local. */
export async function refreshPricingFromCloud(): Promise<boolean> {
  if (cloudFetchInFlight) return cloudFetchInFlight;
  cloudFetchInFlight = (async (): Promise<boolean> => {
  if (state.status !== 'loading') {
    state = { ...state, status: 'loading' };
    emit();
  }
  try {
    // F16: guest pricing reads ONLY the public_pricing_plans view
    // (anon, display columns, no-store). Admin read/write stays on
    // POST /api/admin/data. Failure = failed status + retry card;
    // bundled defaults are never shown as checkout prices.
    if (!isSupabaseConfigured || !SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('supabase unconfigured');
    const cols = 'id,name_ar,name_en,subtitle_ar,badge_ar,current_price_egp,compare_at_price_egp,discount_pct,show_discount_badge,is_custom_price,custom_price_label_ar,shimmer_enabled,cta_text_ar,features_json,highlight_pills_json,note_ar,sort_order,is_active';
    const res = await fetch(`${SUPABASE_URL}/rest/v1/public_pricing_plans?select=${cols}&order=sort_order.asc,id.asc`, {
      headers: { Accept: 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const body = res.ok ? (await res.json().catch(() => null)) as unknown : null;
    const read = {
      complete: Array.isArray(body),
      rows: (Array.isArray(body) ? body : []) as Record<string, unknown>[],
    };
    if (!read.complete || read.rows.length === 0) {
      state = { ...state, status: 'failed' };
      emit();
      return false;
    }
    const plans: Partial<Record<PricingPlanId, PublishedPlan>> = {};
    for (const row of read.rows) {
      const plan = sanitizePlan(row);
      if (plan) plans[plan.id] = plan;
    }
    if (Object.keys(plans).length === 0) {
      state = { ...state, status: 'failed' };
      emit();
      return false;
    }
    state = { ...state, plans, source: 'cloud', status: 'ready' };
    persistPlans();
    emit();
    return true;
  } catch {
    state = { ...state, status: 'failed' };
    emit();
    return false;
  }
  })();
  try {
    return await cloudFetchInFlight;
  } finally {
    cloudFetchInFlight = null;
  }
}

/** Explicit retry (checkout pricing banner): always re-fetches. */
export function retryPricingFromCloud(): Promise<boolean> {
  cloudFetchStarted = true;
  return refreshPricingFromCloud();
}

/** Replace the registry from already-fetched cloud rows (sync engine). */
export function applyCloudPlans(rows: unknown[]): void {
  const plans: Partial<Record<PricingPlanId, PublishedPlan>> = {};
  for (const row of rows) {
    const plan = sanitizePlan(row);
    if (plan) plans[plan.id] = plan;
  }
  if (Object.keys(plans).length === 0) return;
  state = { ...state, plans, source: 'cloud', status: 'ready' };
  persistPlans();
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!cloudFetchStarted) {
    cloudFetchStarted = true;
    void refreshPricingFromCloud();
  }
  return () => listeners.delete(listener);
}

/** React hook: re-renders when published pricing / local promos change. */
export function usePricingState(): PricingState {
  return useSyncExternalStore(subscribe, getPricingState, getPricingState);
}

// ---------------------------------------------------------------------------
// Admin publish / promo CRUD (cloud first, local mirror always)
// ---------------------------------------------------------------------------

export interface PersistResult {
  /** True when the row reached Supabase. */
  cloud: boolean;
  errorAr?: string;
}

/** Publish one plan: upsert admin_pricing_plans + local mirror. */
export async function publishPlan(plan: PublishedPlan): Promise<PersistResult> {
  const clean = sanitizePlan(plan) ?? plan;
  state = { ...state, plans: { ...state.plans, [clean.id]: clean } };
  persistPlans();
  emit();
  try {
    const adminDb = await loadAdminDb();
    const { error } = await adminDb
      .from('admin_pricing_plans')
      .upsert(planToRow(clean), { onConflict: 'id' });
    if (error) throw new Error(error.message ?? 'upsert failed');
    state = { ...state, source: 'cloud' };
    emit();
    return { cloud: true };
  } catch (err) {
    return {
      cloud: false,
      errorAr: `النشر على السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — محفوظ محلياً، اتأكد من جلسة الأدمن وبعدين انشر تاني.`,
    };
  }
}

/** Admin load: all cloud plans (incl. inactive) merged over local. */
export async function loadPlansForAdmin(): Promise<{
  plans: PublishedPlan[];
  source: 'cloud' | 'local' | 'defaults';
  errorAr?: string;
}> {
  {
    try {
      const adminDb = await loadAdminDb();
      const read = await fetchAllPaginated<Record<string, unknown>>((from, to, signal) =>
        adminDb
          .from('admin_pricing_plans')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
          .abortSignal(signal),
      );
      if (!read.complete && read.rows.length === 0) {
        throw new Error(read.error?.message ?? 'plans read failed');
      }
      if (read.rows.length > 0) {
        const plans: Partial<Record<PricingPlanId, PublishedPlan>> = {};
        for (const row of read.rows) {
          const plan = sanitizePlan(row);
          if (plan) plans[plan.id] = plan;
        }
        state = { ...state, plans: { ...state.plans, ...plans }, source: 'cloud' };
        persistPlans();
        emit();
        return { plans: effectivePlans(), source: 'cloud' };
      }
    } catch (err) {
      return {
        plans: effectivePlans(),
        source: state.source === 'cloud' ? 'local' : state.source,
        errorAr: `تحميل الباقات من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — المعروض من النسخة المحلية/الافتراضية.`,
      };
    }
  }
  return { plans: effectivePlans(), source: state.source };
}

/** Admin load: cloud promo codes merged with the local mirror. */
export async function loadPromosForAdmin(): Promise<{
  promos: PromoCode[];
  source: 'cloud' | 'local';
  errorAr?: string;
}> {
  {
    try {
      const adminDb = await loadAdminDb();
      const read = await fetchAllPaginated<Record<string, unknown>>((from, to, signal) =>
        adminDb
          .from('admin_promo_codes')
          .select('*')
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to)
          .abortSignal(signal),
      );
      if (!read.complete && read.rows.length === 0) {
        throw new Error(read.error?.message ?? 'promo read failed');
      }
      if (!mayReplaceWithRead(state.promos.length, read.rows.length, read.complete)) {
        return {
          promos: state.promos,
          source: 'local',
          errorAr: 'قراءة أكواد الخصم جزئية وأصغر من النسخة المحلية — النسخة المحلية اتسابت زي ما هي.',
        };
      }
      const cloud = read.rows
        .map(sanitizePromo)
        .filter((p): p is PromoCode => p !== null);
      const cloudCodes = new Set(cloud.map((p) => p.code));
      const localOnly = state.promos.filter((p) => !cloudCodes.has(p.code));
      // Auto-sync: codes created locally before the SQL existed are
      // pushed up once the table is reachable (best effort).
      for (const promo of localOnly) {
        try {
          // Insert-only (ignoreDuplicates): these codes do not exist
          // in the cloud yet, so their local used_count is the
          // historical count; an existing cloud row is never
          // overwritten from a stale local mirror (FLOW-54).
          await adminDb
            .from('admin_promo_codes')
            .upsert(promoToRow(promo, { includeUsedCount: true }), {
              onConflict: 'code',
              ignoreDuplicates: true,
            });
        } catch {
          // Keep it local; the next load retries.
        }
      }
      state = { ...state, promos: [...cloud, ...localOnly] };
      persistPromos();
      emit();
      return { promos: state.promos, source: 'cloud' };
    } catch (err) {
      return {
        promos: state.promos,
        source: 'local',
        errorAr: `تحميل أكواد الخصم من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — المعروض من النسخة المحلية.`,
      };
    }
  }
  return { promos: state.promos, source: 'local' };
}

/** Create/update a promo code (cloud upsert by code + local mirror). */
export async function savePromo(promo: PromoCode): Promise<PersistResult> {
  const clean = sanitizePromo({ ...promo, code: normalizePromoCode(promo.code) });
  if (!clean) return { cloud: false, errorAr: 'بيانات الكود مش صالحة.' };
  const rest = state.promos.filter((p) => p.code !== clean.code);
  state = { ...state, promos: [clean, ...rest] };
  persistPromos();
  emit();
  try {
    // FLOW-54: UPDATE first with a payload that excludes used_count
    // (server-owned); only a genuinely new code INSERTs, carrying
    // its initial used_count. A plain upsert cannot tell the two
    // apart and used to rewind the count from stale drafts.
    const adminDb = await loadAdminDb();
    const updated = await adminDb
      .from('admin_promo_codes')
      .update(promoToRow(clean))
      .eq('code', clean.code)
      .select('id, used_count');
    if (updated.error) throw new Error(updated.error.message ?? 'update failed');
    let row = (Array.isArray(updated.data) ? updated.data[0] : null) as
      | { id?: string | null; used_count?: number }
      | null;
    if (!row) {
      const inserted = await adminDb
        .from('admin_promo_codes')
        .insert(promoToRow(clean, { includeUsedCount: true }))
        .select('id, used_count');
      if (inserted.error) throw new Error(inserted.error.message ?? 'insert failed');
      row = (Array.isArray(inserted.data) ? inserted.data[0] : null) as
        | { id?: string | null; used_count?: number }
        | null;
    }
    if (row?.id) {
      const serverUsedCount =
        typeof row.used_count === 'number' ? row.used_count : clean.usedCount;
      state = {
        ...state,
        promos: state.promos.map((p) =>
          p.code === clean.code
            ? { ...p, id: row.id ?? p.id, usedCount: serverUsedCount }
            : p,
        ),
      };
      persistPromos();
      emit();
    }
    return { cloud: true };
  } catch (err) {
    return {
      cloud: false,
      errorAr: `حفظ الكود على السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — محفوظ محلياً.`,
    };
  }
}

/** Delete a promo code (cloud delete by code + local mirror). */
export async function deletePromo(code: string): Promise<PersistResult> {
  const normalized = normalizePromoCode(code);
  state = { ...state, promos: state.promos.filter((p) => p.code !== normalized) };
  persistPromos();
  emit();
  try {
    const adminDb = await loadAdminDb();
    const { error } = await adminDb
      .from('admin_promo_codes')
      .delete()
      .eq('code', normalized);
    if (error) throw new Error(error.message ?? 'delete failed');
    return { cloud: true };
  } catch (err) {
    return {
      cloud: false,
      errorAr: `مسح الكود من السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — اتمسح محلياً.`,
    };
  }
}

// ---------------------------------------------------------------------------
// Public promo validation (checkout modal, display only)
// ---------------------------------------------------------------------------

export interface PromoValidation {
  status: PromoStatus;
  code: string;
  discountPct: number | null;
  /** Where the verdict came from. */
  source: 'rpc' | 'local' | 'none' | 'referral';
  /** 'referral' when the code is a store's {SLUG}SK coupon (10%). */
  kind?: 'promo' | 'referral';
  /** Referrer store slug/name for referral codes (checkout copy). */
  referrerSlug?: string;
  referrerStoreName?: string;
  /** Referral refusal detail (self_referral / store_not_active). */
  referralReason?: string;
}

/**
 * Validate a typed code. Order: validate_promo_code RPC
 * (authoritative, distinguishes inactive/expired/exhausted) →
 * local mirror (same-device codes). Never an anon table SELECT:
 * admin_promo_codes carries partner/commission columns.
 */
export async function validatePromoCode(
  rawCode: string,
  buyer: { slug?: string; email?: string } = {},
): Promise<PromoValidation> {
  const code = normalizePromoCode(rawCode);
  if (!code) return { status: 'not_found', code, discountPct: null, source: 'none' };

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await restRpc('validate_promo_code', { p_code: code });
      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0] as { status?: string; discount_pct?: number | string | null };
        const status = (['ok', 'not_found', 'inactive', 'expired', 'exhausted'].includes(
          row.status ?? '',
        )
          ? row.status
          : 'not_found') as PromoStatus;
        return {
          status,
          code,
          discountPct: status === 'ok' ? asNumber(row.discount_pct) : null,
          source: 'rpc',
        };
      }
    } catch {
      // RPC unreachable — local mirror below. ATOM07: NO anon
      // SELECT fallback on admin_promo_codes: select('*') leaked
      // partner/commission columns to any anonymous visitor.
    }
  }

  const local = state.promos.find((p) => p.code === code) ?? null;
  if (local) {
    const status = validatePromoRecord(local);
    return {
      status,
      code,
      discountPct: status === 'ok' ? local.discountPct : null,
      source: 'local',
      kind: 'promo',
    };
  }

  // Referral coupon {SLUG}SK (10%): tried only after admin promos, so
  // a created promo ending in SK keeps its own discount. The server
  // re-validates authoritatively at order submit either way.
  if (isReferralCodeShape(code)) {
    const referral = await validateReferralCoupon(code, buyer);
    if (referral.valid && referral.discountPct !== null) {
      return {
        status: 'ok',
        code,
        discountPct: referral.discountPct,
        source: 'referral',
        kind: 'referral',
        referrerSlug: referral.referrerSlug,
        referrerStoreName: referral.referrerStoreName,
      };
    }
    if (referral.reason === 'self_referral' || referral.reason === 'store_not_active') {
      return {
        status: referral.reason === 'self_referral' ? 'not_found' : 'inactive',
        code,
        discountPct: null,
        source: 'referral',
        kind: 'referral',
        referrerSlug: referral.referrerSlug,
        referrerStoreName: referral.referrerStoreName,
        referralReason: referral.reason,
      };
    }
  }
  return { status: 'not_found', code, discountPct: null, source: 'none' };
}

// Client-side promo redemption was DELETED in Wave 1 (FLOW-2/SEC-8):
// used_count is incremented only server-side inside
// /api/orders/submit, atomically bound to the saved order. A browser
// redeem double-counted on retry and could burn uses without a
// saved order; validatePromoCode above is display-only.

// ---------------------------------------------------------------------------
// View-model merge (public pricing section + admin live preview)
// ---------------------------------------------------------------------------

/**
 * Merge a published plan over the i18n base plan. Price / discount /
 * shimmer / custom-price apply in every language; Arabic copy (name,
 * subtitle, badge, CTA, features, pills, note) applies only in Arabic
 * so other locales keep their translations. With no published plan
 * the base renders exactly as before.
 */
export function mergePlanViewModel(
  base: PricingPlan,
  published: PublishedPlan | undefined,
  lang: string,
): PricingPlan {
  if (!published) return base;
  const ar = lang === 'ar';
  const isCustom = published.isCustomPrice;
  const price = isCustom ? 'custom' : (published.currentPriceEgp ?? base.price);
  const compareAt =
    !isCustom &&
    published.showDiscountBadge &&
    typeof published.compareAtPriceEgp === 'number' &&
    typeof price === 'number' &&
    published.compareAtPriceEgp > price
      ? published.compareAtPriceEgp
      : null;
  const pct = compareAt !== null && typeof price === 'number'
    ? (published.discountPct ?? discountPctFromPrices(compareAt, price))
    : null;
  return {
    ...base,
    name: ar && published.nameAr ? published.nameAr : base.name,
    nameEn: published.nameEn || base.nameEn,
    price,
    priceDisplay:
      typeof price === 'number'
        ? formatCurrencyEGP(price)
        : ar && published.customPriceLabelAr
          ? published.customPriceLabelAr
          : base.priceDisplay,
    badge: ar ? (published.badgeAr ?? undefined) : base.badge,
    description: ar && published.subtitleAr ? published.subtitleAr : base.description,
    features: ar && published.features.length ? published.features : base.features,
    limitations:
      published.id === 'custom_3d'
        ? base.limitations
        : ar
          ? (published.noteAr ?? undefined)
          : base.limitations,
    compareAtPrice: compareAt,
    discountPct: pct,
    saveAmountEgp:
      compareAt !== null && typeof price === 'number' ? compareAt - price : null,
    showDiscountBadge: compareAt !== null,
    shimmerEnabled: published.shimmerEnabled,
    ctaText: ar ? (published.ctaTextAr ?? undefined) : undefined,
    highlightPills: ar && published.highlightPills.length ? published.highlightPills : undefined,
    customNote:
      published.id === 'custom_3d' && ar ? (published.noteAr ?? undefined) : undefined,
    customPriceLabel:
      isCustom && ar ? (published.customPriceLabelAr ?? undefined) : undefined,
  };
}

/** Arabic base view model for the admin live preview (exact card). */
export function draftToViewModel(plan: PublishedPlan): PricingPlan {
  const legacyId = PRICING_TO_LEGACY_ID[plan.id];
  const base: PricingPlan = {
    id: legacyId,
    name: plan.nameAr,
    nameEn: plan.nameEn,
    price: plan.isCustomPrice ? 'custom' : (plan.currentPriceEgp ?? 0),
    priceDisplay: plan.isCustomPrice
      ? (plan.customPriceLabelAr ?? 'سعر مخصص حسب المطلوب')
      : formatCurrencyEGP(plan.currentPriceEgp ?? 0),
    badge: plan.badgeAr ?? undefined,
    description: plan.subtitleAr ?? '',
    features: plan.features,
    limitations: plan.id === 'custom_3d' ? undefined : (plan.noteAr ?? undefined),
    isPopular: plan.id === 'pro',
  };
  return mergePlanViewModel(base, plan, 'ar');
}
