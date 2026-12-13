// ---------------------------------------------------------------------------
// M5 Merchant OS — plan capability engine (2026-12-13).
//
// ONE source of truth for what each merchant plan may do in the portal.
// Changing a limit or unlocking a feature for a plan is a ONE-LINE edit
// in MERCHANT_PLAN_CAPABILITIES below — no other file hard-codes a quota
// or a lock.
//
// ⚠️ FLAG — KAREEM CONFIRMATION PENDING (do not remove until he confirms):
// the economy gating below (maxCategories 4, maxProducts 40, and
// variant-stock / COGS-profit / peak-hours / payments-config / export /
// promo-codes as Pro-only) DIFFERS from the earlier plan definitions
// (2026-12-01: Standard 1,250 = orders + add/edit products; Pro 2,400 =
// + Analytics; Custom = Pro features). The new quotas/locks were
// specified for M5 but Kareem has not yet confirmed them against the
// published pricing copy. Until he does, treat every number here as
// provisional — that is exactly why they live in one config object.
// Analytics stays Pro/Custom-only, as before.
//
// Plan ids: the store's planTier is 'standard' | 'pro' | 'custom'
// (tenant_stores.plan_tier); pricing publishes economy/pro/custom_3d.
// 'standard' === economy (1,250), 'custom' === custom_3d.
// ---------------------------------------------------------------------------

export type MerchantPlanId = 'economy' | 'pro' | 'custom';
export type LegacyPlanTier = 'standard' | 'pro' | 'custom';

export interface MerchantPlanCapabilities {
  /** Max storefront categories. Infinity = unlimited. */
  maxCategories: number;
  /** Max products in the catalog. Infinity = unlimited. */
  maxProducts: number;
  /** Per-variant (size/colour) stock grid + deduction. */
  variantStock: boolean;
  /** Cost price → COGS / net-profit figures. */
  cogsProfit: boolean;
  /** Peak-hours analytics. */
  peakHours: boolean;
  /** Configure own payment methods/numbers + shipping fees. */
  paymentsConfig: boolean;
  /** CSV export of orders/customers. */
  exportData: boolean;
  /** Merchant promo codes. */
  promoCodes: boolean;
  /** Sales analytics dashboard (Pro/Custom since 2026-12-01). */
  analytics: boolean;
}

// ⚠️ Provisional economy gating — see FLAG above. One line per plan.
export const MERCHANT_PLAN_CAPABILITIES: Record<MerchantPlanId, MerchantPlanCapabilities> = {
  economy: { maxCategories: 4, maxProducts: 40, variantStock: false, cogsProfit: false, peakHours: false, paymentsConfig: false, exportData: false, promoCodes: false, analytics: false },
  pro: { maxCategories: Infinity, maxProducts: Infinity, variantStock: true, cogsProfit: true, peakHours: true, paymentsConfig: true, exportData: true, promoCodes: true, analytics: true },
  custom: { maxCategories: Infinity, maxProducts: Infinity, variantStock: true, cogsProfit: true, peakHours: true, paymentsConfig: true, exportData: true, promoCodes: true, analytics: true },
};

export const MERCHANT_PLAN_GATING_FLAG =
  'Economy gating (4 categories / 40 products / Pro-only variant stock, COGS, peak hours, payments config, export, promo codes) differs from the 2026-12-01 plan definitions — Kareem confirmation pending.';

export const MERCHANT_PLAN_LABEL_AR: Record<MerchantPlanId, string> = {
  economy: 'الاقتصادية',
  pro: 'الاحترافية Pro',
  custom: 'المخصصة',
};

export const MERCHANT_PLAN_PRICE_EGP: Record<MerchantPlanId, number | null> = {
  economy: 1250,
  pro: 2400,
  custom: null,
};

/** Normalize any stored/published plan value to a MerchantPlanId.
 *  Unknown/absent -> economy (never grant Pro by default). */
export function merchantPlanOf(raw: string | null | undefined): MerchantPlanId {
  switch ((raw ?? '').trim().toLowerCase()) {
    case 'pro':
      return 'pro';
    case 'custom':
    case 'custom_3d':
      return 'custom';
    default:
      return 'economy'; // 'standard' | 'economy' | absent | unknown
  }
}

export const capabilitiesFor = (plan: MerchantPlanId): MerchantPlanCapabilities =>
  MERCHANT_PLAN_CAPABILITIES[plan];

export type MerchantCapability = Exclude<
  keyof MerchantPlanCapabilities,
  'maxCategories' | 'maxProducts'
>;

export const canUse = (plan: MerchantPlanId, cap: MerchantCapability): boolean =>
  MERCHANT_PLAN_CAPABILITIES[plan][cap];

export interface QuotaState {
  used: number;
  max: number;
  unlimited: boolean;
  /** 0..1 (0 when unlimited). */
  ratio: number;
  atLimit: boolean;
  remaining: number;
}

export function quotaState(used: number, max: number): QuotaState {
  const unlimited = !Number.isFinite(max);
  return {
    used,
    max,
    unlimited,
    ratio: unlimited || max <= 0 ? 0 : Math.min(1, used / max),
    atLimit: !unlimited && used >= max,
    remaining: unlimited ? Infinity : Math.max(0, max - used),
  };
}

export const productQuota = (plan: MerchantPlanId, productCount: number): QuotaState =>
  quotaState(productCount, MERCHANT_PLAN_CAPABILITIES[plan].maxProducts);

export const categoryQuota = (plan: MerchantPlanId, categoryCount: number): QuotaState =>
  quotaState(categoryCount, MERCHANT_PLAN_CAPABILITIES[plan].maxCategories);

// Platform WhatsApp for upgrade requests (Kareem's number — same value as
// ADMIN_WHATSAPP_NUMBER in src/lib/supabase.ts; duplicated as a literal so
// this config stays import-free and unit-testable in plain Node).
export const UPGRADE_WHATSAPP_NUMBER = '201090678070';

/** Upgrade CTA target: WhatsApp to the platform with a prefilled upgrade
 *  request. Every economy lock links here (or the pricing order link) —
 *  never a dead button. */
export function upgradeWhatsAppUrl(storeName: string, featureAr: string): string {
  const text = `أهلاً، أنا صاحب متجر «${storeName}» على Sketch Order وعايز أرقّي للباقة الاحترافية Pro عشان أفعّل: ${featureAr}.`;
  return `https://wa.me/${UPGRADE_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

/** In-app order/pricing link (hash route to the pricing section). */
export const UPGRADE_ORDER_LINK = '#pricing-plans';
