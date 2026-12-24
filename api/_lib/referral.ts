// Sketch Order — referral system server core (2026-12-15).
//
//   code        {SLUG}SK (config/referral.ts) — derived, never stored
//               as a coupon row; valid only while the referrer store
//               is ACTIVE (tenant_stores.status='active').
//   discount    10% in platform checkout, validated here + in
//               orders-submit (the client claim is never trusted).
//   tracking    public.store_referrals: one row per referred store
//               (unique referred_slug + referred_order_code), created
//               'pending' at order submit, flipped 'credited' when
//               the referred order is approved/paid (admin approve
//               hook + SQL trigger + status-read reconciliation).
//   unlock      2 credited referrals -> structure/layout editing in
//               Studio/portal + one reward milestone.
//   dual reward every 2 credited = 1 milestone (floor(credited/2)).
//               Each milestone claims ONE reward via claim-reward:
//               'pro_upgrade' (economy store -> plan_tier 'pro') or
//               'second_economy_store' (a second standard-plan
//               store). Persisted on the owner's single
//               referral_template_claims row: reward_claimed_type
//               (latest), milestones_claimed (count), reward_history
//               (jsonb audit of every milestone). The legacy 'claim'
//               (free template applied to the existing store) spends
//               a milestone the same way, type 'free_template'.
//               Reservation is compare-and-swap on
//               milestones_claimed, so concurrent claims can never
//               spend one milestone twice; a failed apply rolls the
//               reservation back so the milestone is never burned.
//
// Schema: supabase/referral-system.sql, then
// supabase/referral-dual-reward.sql (both additive, idempotent).
// Until they run, validation still works (active-store lookup needs
// no new table), tracking writes fail soft with an exact warning,
// and claim-reward answers schema_missing honestly
// (status.rewardSchemaMissing) instead of pretending to grant.
import {
  canonicalizeEmail,
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_UNLOCK_THRESHOLD,
  normalizeReferralCode,
  parseReferralCode,
  referralCodeForSlug,
  referralMilestonesEarned,
  type ReferralRewardType,
} from '../../config/referral.ts';
import { isAdminOwnerEmail } from './admin-owner.ts';
import {
  fetchRowsByEmail,
  str,
  supabaseRest,
  type ApiRequest,
  type RestResult,
  type SupabaseConfig,
} from './server.ts';
import { normalizeEmail, normalizePhoneEg, normalizeSlug } from './normalize.ts';
import { appendPurchasedTemplate } from './purchased-templates.ts';
import { logAdminAudit } from './admin-guard.ts';

export {
  canonicalizeEmail,
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_UNLOCK_THRESHOLD,
  referralMilestonesEarned,
  type ReferralRewardType,
};

type Row = Record<string, unknown>;

/** Missing table/column/function — broader than server isSchemaError
 *  (missing column only), so a not-yet-applied migration is reported
 *  as such instead of a generic failure. */
function isMissingSchema(res: RestResult): boolean {
  const d = res.data && typeof res.data === 'object' ? (res.data as Row) : {};
  return ['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703', '42883'].includes(
    str(d.code, 40),
  );
}

export interface ReferrerStore {
  slug: string;
  brandName: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhone: string;
  status: string;
  templateId: string;
  /** tenant_stores.plan_tier raw ('standard' = economy). */
  planTier: string;
  storeConfig: Row | null;
}

/** Economy spellings seen in plan_tier ('standard' is canonical). */
export const isEconomyPlanTier = (planTier: string): boolean =>
  planTier === 'standard' || planTier === 'economy' || planTier === '';

/** Pro/custom spellings — nothing to upgrade. */
export const isProPlanTier = (planTier: string): boolean =>
  planTier === 'pro' || planTier === 'custom' || planTier === 'custom_3d';

/** The store a referral code names, or null when no such store. */
export async function lookupReferrerStore(
  cfg: SupabaseConfig,
  slug: string,
): Promise<ReferrerStore | null> {
  const clean = normalizeSlug(slug);
  if (!clean) return null;
  const res = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(clean)}&select=subdomain,brand_name,owner_email,owner_name,owner_phone,status,template_id,plan_tier,store_config&limit=1`,
  );
  if (!res.ok || !Array.isArray(res.data) || !res.data.length) return null;
  const row = res.data[0] as Row;
  return {
    slug: str(row.subdomain, 80).toLowerCase(),
    brandName: str(row.brand_name, 120),
    ownerEmail: normalizeEmail(str(row.owner_email, 200)),
    ownerName: str(row.owner_name, 120),
    ownerPhone: str(row.owner_phone, 40),
    status: str(row.status, 40).toLowerCase(),
    templateId: str(row.template_id, 80),
    planTier: str(row.plan_tier, 40).toLowerCase(),
    storeConfig:
      row.store_config && typeof row.store_config === 'object'
        ? (row.store_config as Row)
        : null,
  };
}

export type ReferralValidationReason =
  | 'ok'
  | 'not_referral_code'
  | 'store_not_found'
  | 'store_not_active'
  | 'self_referral';

export interface ReferralValidation {
  valid: boolean;
  reason: ReferralValidationReason;
  code: string;
  discountPct: number;
  referrerSlug: string;
  referrerStoreName: string;
  referrerOwnerEmail: string;
}

/**
 * Validate a typed referral code for a buyer. Self-referral (same
 * slug the buyer is registering, or the referrer owner's own email)
 * is refused — a store cannot discount its own purchase or credit
 * itself.
 */
export async function validateReferralCode(
  cfg: SupabaseConfig,
  rawCode: string,
  buyer: { slug?: string; email?: string; phone?: string } = {},
): Promise<ReferralValidation> {
  const code = normalizeReferralCode(rawCode);
  const referrerSlug = parseReferralCode(code);
  const base: ReferralValidation = {
    valid: false,
    reason: 'not_referral_code',
    code,
    discountPct: REFERRAL_DISCOUNT_PCT,
    referrerSlug,
    referrerStoreName: '',
    referrerOwnerEmail: '',
  };
  if (!referrerSlug) return base;
  const store = await lookupReferrerStore(cfg, referrerSlug);
  if (!store) return { ...base, reason: 'store_not_found' };
  const found = {
    ...base,
    referrerStoreName: store.brandName,
    referrerOwnerEmail: store.ownerEmail,
  };
  if (store.status !== 'active') return { ...found, reason: 'store_not_active' };
  const buyerSlug = normalizeSlug(buyer.slug ?? '');
  // SEC-9: canonical identity — Gmail dots/plus aliases of the
  // referrer owner are the same person (self-referral).
  const buyerEmail = canonicalizeEmail(buyer.email ?? '');
  const ownerCanonical = canonicalizeEmail(store.ownerEmail);
  // STEP1: same Egyptian mobile = same person even with a fresh
  // email alias (multi-email self-referral farming).
  const buyerPhone = normalizePhoneEg(buyer.phone ?? '');
  const ownerPhone = normalizePhoneEg(store.ownerPhone);
  if (
    (buyerSlug && buyerSlug === store.slug) ||
    (buyerEmail && ownerCanonical && buyerEmail === ownerCanonical) ||
    (buyerPhone && ownerPhone && buyerPhone === ownerPhone)
  ) {
    return { ...found, reason: 'self_referral' };
  }
  return { ...found, valid: true, reason: 'ok' };
}

export interface RecordReferralInput {
  orderCode: string;
  referredSlug: string;
  referredOwnerEmail: string;
  referrerSlug: string;
  referrerOwnerEmail: string;
  couponCode: string;
  /**
   * SEC-9/24: true ONLY when the server verified the buyer's
   * identity for this order (verifyUser email == order email).
   * Credit requires it; a client-claimed isGoogleVerified never
   * sets it. Callers that cannot prove it omit it (pending only).
   */
  serverVerified?: boolean;
}

/**
 * Record a pending referral at order submit (idempotent: unique
 * referred_slug, ignore-duplicates, so a retry never double-counts
 * and a second order for the same store never re-credits). Also
 * stamps website_orders.referral_code/referrer_slug best-effort.
 * Never throws; pre-SQL failure is an exact warning, order stands.
 */
export async function recordReferralForOrder(
  cfg: SupabaseConfig,
  input: RecordReferralInput,
): Promise<{ recorded: boolean; schemaMissing: boolean; warningAr: string }> {
  const referrerCanonical = canonicalizeEmail(input.referrerOwnerEmail);
  const referredCanonical = canonicalizeEmail(input.referredOwnerEmail);
  if (referrerCanonical && referredCanonical && referrerCanonical === referredCanonical) {
    // SEC-9: alias self-referral is never even recorded.
    return { recorded: false, schemaMissing: false, warningAr: '' };
  }
  const row: Record<string, unknown> = {
    referrer_slug: input.referrerSlug,
    referrer_owner_email: input.referrerOwnerEmail || null,
    referred_slug: input.referredSlug,
    referred_owner_email: input.referredOwnerEmail || null,
    referred_order_code: input.orderCode,
    coupon_code: input.couponCode,
    discount_pct: REFERRAL_DISCOUNT_PCT,
    status: 'pending',
    // Wave 2 columns; stripped + retried pre-migration below.
    server_verified: input.serverVerified === true,
    referrer_canonical_email: referrerCanonical || null,
    referred_canonical_email: referredCanonical || null,
  };
  const stripWave2 = (r: Record<string, unknown>): Record<string, unknown> => {
    const { server_verified, referrer_canonical_email, referred_canonical_email, ...rest } = r;
    void server_verified; void referrer_canonical_email; void referred_canonical_email;
    return rest;
  };
  // A referred store has ONE tracking row ever. If an earlier order
  // for it was rejected/never approved, that row is still pending and
  // points at the old order — re-point it at this newest order so
  // approving THIS order credits the referrer. A credited row is
  // never touched (no double credit).
  const writeRow = async (payload: Record<string, unknown>) => {
    const repoint = await supabaseRest(
      cfg,
      `store_referrals?referred_slug=eq.${encodeURIComponent(input.referredSlug)}&status=eq.pending`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...payload, credited_at: null }),
      },
      8000,
    );
    if (repoint.ok && Array.isArray(repoint.data) && repoint.data.length > 0) {
      return repoint;
    }
    if (!repoint.ok && isMissingSchema(repoint)) return repoint;
    return supabaseRest(
      cfg,
      'store_referrals?on_conflict=referred_slug',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify(payload),
      },
      8000,
    );
  };
  let insert = await writeRow(row);
  if (!insert.ok && isMissingSchema(insert)) {
    // Pre-Wave-2 schema: retry without the new columns (credit
    // stays gated on website_orders.server_verified once it lands).
    insert = await writeRow(stripWave2(row));
  }
  // Stamp the order row too (columns land with the same SQL file;
  // promo_code already carries the code either way).
  await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(input.orderCode)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        referral_code: input.couponCode,
        referrer_slug: input.referrerSlug,
      }),
    },
    8000,
  ).catch(() => null);
  if (insert.ok) return { recorded: true, schemaMissing: false, warningAr: '' };
  const schemaMissing = isMissingSchema(insert);
  return {
    recorded: false,
    schemaMissing,
    warningAr: schemaMissing
      ? 'كود الإحالة والخصم اتسجلوا على طلبك — تتبع الإحالة هيكمل تلقائياً.'
      : 'كود الإحالة والخصم اتسجلوا على طلبك نفسه.',
  };
}

/**
 * Credit the referral behind an approved/paid order.
 *
 * SEC-9/24 (Wave 2) gates, ALL required:
 *  - the order is approved/deployed (pending transition guard);
 *  - the buyer's identity was SERVER-verified for this order:
 *    website_orders.server_verified (stamped only after verifyUser
 *    matched the order email), or store_referrals.server_verified
 *    together with the order's is_google_verified. A client-claimed
 *    flag alone never credits — the row stays pending (zero data
 *    loss; it credits later once verification is stamped);
 *  - canonical referred != canonical referrer (Gmail alias
 *    self-referral never credits).
 * The flip itself is an atomic conditional UPDATE
 * (status='pending' -> 'credited', representation checked), so
 * concurrent approvals credit exactly once. A missing tracking row
 * is rebuilt from the order ONLY under the same gates.
 */
export async function creditReferralForOrder(
  cfg: SupabaseConfig,
  orderCode: string,
): Promise<{ credited: boolean; referrerSlug: string; warningAr: string }> {
  const now = new Date().toISOString();
  const orderRes = await supabaseRest(
    cfg,
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=*&limit=1`,
    {},
    8000,
  );
  const order =
    orderRes.ok && Array.isArray(orderRes.data) && orderRes.data.length
      ? (orderRes.data[0] as Row)
      : null;
  if (!order) return { credited: false, referrerSlug: '', warningAr: '' };
  const orderStatus = str(order.status, 40).toLowerCase();
  if (orderStatus !== 'deployed_live' && orderStatus !== 'approved_building') {
    return { credited: false, referrerSlug: '', warningAr: '' };
  }
  const code = normalizeReferralCode(
    str(order.referral_code, 80) || str(order.promo_code, 80),
  );
  const referrerSlug = str(order.referrer_slug, 80).toLowerCase() || parseReferralCode(code);
  const referredSlug = str(order.subdomain, 80).toLowerCase();
  if (!referrerSlug || !referredSlug || referrerSlug === referredSlug) {
    return { credited: false, referrerSlug: '', warningAr: '' };
  }

  // Existing tracking row (by order code, else by referred slug).
  const existingRes = await supabaseRest(
    cfg,
    `store_referrals?or=(referred_order_code.eq.${encodeURIComponent(orderCode)},referred_slug.eq.${encodeURIComponent(referredSlug)})&select=*&limit=5`,
    {},
    8000,
  );
  if (!existingRes.ok && isMissingSchema(existingRes)) {
    return {
      credited: false,
      referrerSlug: '',
      warningAr: 'الاعتماد تم — الإحالة هتتحسب لصاحبها تلقائياً.',
    };
  }
  const existingCandidates =
    existingRes.ok && Array.isArray(existingRes.data)
      ? (existingRes.data as Row[])
      : [];
  // DB-11: credit binds to THIS order + THIS referrer. A row found
  // by referred_slug alone (different referrer/order) is never
  // flipped — slug-OR-code matching credited the wrong person.
  const existing =
    existingCandidates.find(
      (r) =>
        str(r.referred_order_code, 40) === orderCode &&
        str(r.referrer_slug, 80).toLowerCase() === referrerSlug,
    ) ??
    existingCandidates.find(
      (r) =>
        !str(r.referred_order_code, 40) &&
        str(r.referred_slug, 80).toLowerCase() === referredSlug &&
        str(r.referrer_slug, 80).toLowerCase() === referrerSlug,
    ) ??
    null;
  if (!existing && existingCandidates.length > 0) {
    return { credited: false, referrerSlug: '', warningAr: '' };
  }
  if (existing && str(existing.status, 40).toLowerCase() === 'credited') {
    return { credited: false, referrerSlug, warningAr: '' }; // already credited once
  }

  const referrer = await lookupReferrerStore(cfg, referrerSlug);
  const referredCanonical = canonicalizeEmail(str(order.customer_email, 200));
  const referrerCanonical = canonicalizeEmail(
    referrer?.ownerEmail || str(existing?.referrer_owner_email, 200),
  );
  if (referredCanonical && referrerCanonical && referredCanonical === referrerCanonical) {
    return { credited: false, referrerSlug: '', warningAr: '' };
  }

  const serverVerified =
    order.server_verified === true ||
    (existing?.server_verified === true && order.is_google_verified === true);
  if (!serverVerified) {
    return {
      credited: false,
      referrerSlug: '',
      warningAr:
        'الإحالة مستنية تأكيد هوية صاحب المتجر الجديد (تسجيل دخول Google بنفس الإيميل) قبل ما تتحسب لصاحب الكوبون.',
    };
  }

  if (existing) {
    // Atomic pending -> credited flip; representation proves we won.
    const patch = await supabaseRest(
      cfg,
      `store_referrals?id=eq.${encodeURIComponent(str(existing.id, 80))}&status=eq.pending`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status: 'credited',
          credited_at: now,
          referred_order_code: orderCode,
        }),
      },
      8000,
    );
    const flipped = patch.ok && Array.isArray(patch.data) && patch.data.length > 0;
    return {
      credited: flipped,
      referrerSlug: flipped ? referrerSlug : '',
      warningAr: '',
    };
  }

  // Rebuild a missing tracking row already-credited (same gates).
  const insertRow: Record<string, unknown> = {
    referrer_slug: referrerSlug,
    referrer_owner_email: referrer?.ownerEmail || null,
    referred_slug: referredSlug,
    referred_owner_email: normalizeEmail(str(order.customer_email, 200)) || null,
    referred_order_code: orderCode,
    coupon_code: code || referralCodeForSlug(referrerSlug),
    discount_pct: REFERRAL_DISCOUNT_PCT,
    status: 'credited',
    credited_at: now,
    server_verified: true,
    referrer_canonical_email: referrerCanonical || null,
    referred_canonical_email: referredCanonical || null,
  };
  let insert = await supabaseRest(
    cfg,
    'store_referrals?on_conflict=referred_slug',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(insertRow),
    },
    8000,
  );
  if (!insert.ok && isMissingSchema(insert)) {
    const { server_verified, referrer_canonical_email, referred_canonical_email, ...rest } = insertRow;
    void server_verified; void referrer_canonical_email; void referred_canonical_email;
    insert = await supabaseRest(
      cfg,
      'store_referrals?on_conflict=referred_slug',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
        body: JSON.stringify(rest),
      },
      8000,
    );
  }
  const inserted =
    insert.ok && Array.isArray(insert.data) && insert.data.length > 0;
  return {
    credited: inserted,
    referrerSlug: inserted ? referrerSlug : '',
    warningAr: '',
  };
}

const RESERVED_SECOND_STORE_SLUGS = new Set([
  'admin', 'secret-admin', 'studio', 'templates', 'template', 'store',
  'stores', 'api', 'www', 'sketchorder', 'sketch-order', 'support',
  'track', 'privacy', 'login', 'dashboard', 'portal', 'my-sites',
  'mysites', 'checkout', 'order', 'orders', 'home', 'index',
]);

/**
 * FLOW-34: second-store slug availability for the fulfilment modal.
 * Taken = a tenant store with that slug (case-insensitive) OR a
 * live/pending website order reserving it. Reserved platform slugs
 * and malformed slugs are unavailable with a reason.
 */
export async function checkSecondStoreSlugAvailable(
  cfg: SupabaseConfig,
  rawSlug: string,
): Promise<{ slug: string; available: boolean; reason: string }> {
  const slug = normalizeSlug(rawSlug);
  if (!slug || slug.length < 3) return { slug, available: false, reason: 'invalid' };
  if (RESERVED_SECOND_STORE_SLUGS.has(slug)) {
    return { slug, available: false, reason: 'reserved' };
  }
  const escaped = slug.replace(/[%_\\]/g, (c) => `\\${c}`);
  const tenant = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=ilike.${encodeURIComponent(escaped)}&select=subdomain&limit=1`,
    {},
    8000,
  );
  if (tenant.ok && Array.isArray(tenant.data) && tenant.data.length) {
    return { slug, available: false, reason: 'slug_taken' };
  }
  const order = await supabaseRest(
    cfg,
    `website_orders?subdomain=ilike.${encodeURIComponent(escaped)}&status=not.in.(rejected,cancelled,archived)&select=display_id&limit=1`,
    {},
    8000,
  );
  if (order.ok && Array.isArray(order.data) && order.data.length) {
    return { slug, available: false, reason: 'slug_taken' };
  }
  if (!tenant.ok || !order.ok) return { slug, available: false, reason: 'check_failed' };
  return { slug, available: true, reason: 'ok' };
}

export interface ReferralStoreStatus {
  slug: string;
  brandName: string;
  status: string;
  referralCode: string;
  credited: number;
  pending: number;
  /** tenant_stores.plan_tier ('standard' = economy, 'pro', ...). */
  planTier: string;
}

export interface ReferralRewardHistoryEntry {
  milestone: number;
  rewardType: ReferralRewardType;
  storeSlug: string;
  templateSlug: string;
  /** Created second store slug; null while entitlement unfulfilled. */
  newStoreSlug: string | null;
  creditedCountAtClaim: number;
  claimedAt: string;
}

export interface ReferralStatus {
  email: string;
  stores: ReferralStoreStatus[];
  creditedCount: number;
  pendingCount: number;
  threshold: number;
  /** 2+ credited (or platform admin) -> layout editor + claim open. */
  unlocked: boolean;
  isAdmin: boolean;
  claim: {
    storeSlug: string;
    templateSlug: string;
    claimedAt: string;
    rewardType: ReferralRewardType;
    milestone: number;
  } | null;
  /**
   * Back-compat: a reward milestone is waiting to be claimed
   * (milestonesAvailable > 0). Pre-dual-SQL this keeps the legacy
   * meaning (unlocked + never claimed).
   */
  claimAvailable: boolean;
  /** Base referral tables (referral-system.sql) not applied yet. */
  schemaMissing: boolean;
  /** Dual-reward columns (referral-dual-reward.sql) not applied yet. */
  rewardSchemaMissing: boolean;
  /** Latest claimed reward type; null = nothing claimed yet. */
  rewardClaimedType: ReferralRewardType | null;
  /** floor(creditedCount / 2). */
  milestonesEarned: number;
  milestonesClaimed: number;
  milestonesAvailable: number;
  /** milestonesAvailable > 0 and both SQL files applied. */
  rewardClaimAvailable: boolean;
  rewardHistory: ReferralRewardHistoryEntry[];
  /**
   * A second_economy_store milestone claimed without a new store
   * slug: the entitlement is saved and claim-reward with
   * newStoreSlug fulfils it later without spending a milestone.
   */
  pendingSecondStore: {
    templateSlug: string;
    milestone: number;
    claimedAt: string;
  } | null;
  referrals: {
    referredSlug: string;
    status: string;
    creditedAt: string | null;
    createdAt: string | null;
  }[];
}

/** Sanitize the reward_history jsonb into typed entries. */
export function sanitizeRewardHistory(raw: unknown): ReferralRewardHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ReferralRewardHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Row;
    const rawType = str(row.rewardType ?? row.reward_type, 40);
    const milestone = Number(row.milestone);
    out.push({
      milestone: Number.isFinite(milestone) ? Math.floor(milestone) : out.length + 1,
      rewardType:
        rawType === 'pro_upgrade' || rawType === 'second_economy_store'
          ? rawType
          : 'free_template',
      storeSlug: str(row.storeSlug ?? row.store_slug, 80),
      templateSlug: str(row.templateSlug ?? row.template_slug, 80),
      newStoreSlug: str(row.newStoreSlug ?? row.new_store_slug, 80) || null,
      creditedCountAtClaim: Number(row.creditedCountAtClaim) || 0,
      claimedAt: str(row.claimedAt ?? row.claimed_at, 60),
    });
  }
  return out;
}

/**
 * Full referral status for a verified owner email. Reconciles first:
 * any pending referral whose referred order is already approved
 * (deployed_live) is credited on read, so a missed approve hook or
 * a pre-SQL order still counts once the tables exist.
 */
export async function referralStatusForOwner(
  cfg: SupabaseConfig,
  rawEmail: string,
): Promise<ReferralStatus> {
  const email = normalizeEmail(rawEmail);
  const canonical = canonicalizeEmail(rawEmail);
  const isAdmin = isAdminOwnerEmail(email);
  // SEC-9: a Gmail-alias sign-in still finds the owner's stores —
  // fetch by the raw normalized email AND its canonical form, and
  // (post-Wave-2 SQL) by the generated owner_canonical_email column.
  const storeRowBySlug = new Map<string, Row>();
  if (email) {
    const select =
      'subdomain,brand_name,owner_email,owner_name,owner_phone,status,template_id,plan_tier,created_at';
    const batches = await Promise.all([
      fetchRowsByEmail(cfg, 'tenant_stores', 'owner_email', email, {
        select, fallbackSelect: 'subdomain,brand_name,owner_email,status,created_at', idKey: 'subdomain', limit: 1000,
      }),
      canonical && canonical !== email
        ? fetchRowsByEmail(cfg, 'tenant_stores', 'owner_email', canonical, {
            select, fallbackSelect: 'subdomain,brand_name,owner_email,status,created_at', idKey: 'subdomain', limit: 1000,
          })
        : Promise.resolve([] as Row[]),
      canonical
        ? fetchRowsByEmail(cfg, 'tenant_stores', 'owner_canonical_email', canonical, {
            select, fallbackSelect: 'subdomain,brand_name,owner_email,status,created_at', idKey: 'subdomain', limit: 1000,
          }).catch(() => [] as Row[])
        : Promise.resolve([] as Row[]),
    ]);
    for (const batch of batches) {
      for (const row of batch) {
        const slug = str(row.subdomain, 80).toLowerCase();
        if (slug && !storeRowBySlug.has(slug)) storeRowBySlug.set(slug, row);
      }
    }
  }
  const storeRows = [...storeRowBySlug.values()];
  const stores: ReferrerStore[] = storeRows.map((row) => ({
    slug: str(row.subdomain, 80).toLowerCase(),
    brandName: str(row.brand_name, 120),
    ownerEmail: normalizeEmail(str(row.owner_email, 200)),
    ownerName: str(row.owner_name, 120),
    ownerPhone: str(row.owner_phone, 40),
    status: str(row.status, 40).toLowerCase(),
    templateId: str(row.template_id, 80),
    planTier: str(row.plan_tier, 40).toLowerCase(),
    storeConfig: null,
  }));
  const slugs = stores.map((s) => s.slug).filter(Boolean);

  // Referrals credited to this owner: by owner email OR by any of
  // their store slugs (email may be missing on legacy rows).
  let schemaMissing = false;
  const referralByKey = new Map<string, Row>();
  const queries: string[] = [];
  if (email) {
    queries.push(
      `store_referrals?referrer_owner_email=eq.${encodeURIComponent(email)}&select=*&order=created_at.desc,id.desc&limit=1000`,
    );
  }
  if (slugs.length) {
    queries.push(
      `store_referrals?referrer_slug=in.(${slugs.map(encodeURIComponent).join(',')})&select=*&order=created_at.desc,id.desc&limit=1000`,
    );
  }
  // DB-11: paginate (created_at,id) — counts are aggregates over
  // ALL referrals, never capped at the first 200.
  for (const basePath of queries) {
    for (let offset = 0; offset < 100_000; offset += 1000) {
      const path = `${basePath}&offset=${offset}`;
      const res = await supabaseRest(cfg, path, {}, 8000);
      if (!res.ok) {
        if (isMissingSchema(res)) schemaMissing = true;
        break;
      }
      const rows = Array.isArray(res.data) ? (res.data as Row[]) : [];
      for (const row of rows) {
        const key = str(row.id, 60) || str(row.referred_slug, 80);
        if (key) referralByKey.set(key, row);
      }
      if (rows.length < 1000) break;
    }
  }
  let referrals = [...referralByKey.values()];

  // Reconcile: pending + referred order approved/paid -> credit now.
  const pendingRows = referrals.filter(
    (r) => str(r.status, 40).toLowerCase() !== 'credited',
  );
  for (const row of pendingRows) { // DB-11: no 20-row reconcile cap
    const orderCode = str(row.referred_order_code, 40);
    if (!orderCode) continue;
    const orderRes = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=display_id,status&limit=1`,
      {},
      8000,
    );
    const order =
      orderRes.ok && Array.isArray(orderRes.data) && orderRes.data.length
        ? (orderRes.data[0] as Row)
        : null;
    const status = str(order?.status, 40).toLowerCase();
    if (status === 'deployed_live' || status === 'approved_building') {
      const credited = await creditReferralForOrder(cfg, orderCode);
      if (credited.credited) {
        row.status = 'credited';
        row.credited_at = new Date().toISOString();
      }
    }
  }
  referrals = referrals.sort((a, b) =>
    str(b.created_at, 60).localeCompare(str(a.created_at, 60)),
  );

  const creditedCount = referrals.filter(
    (r) => str(r.status, 40).toLowerCase() === 'credited',
  ).length;
  const pendingCount = referrals.length - creditedCount;
  const unlocked = isAdmin || creditedCount >= REFERRAL_UNLOCK_THRESHOLD;

  // Claim row (one per owner; dual-reward columns ride on it).
  let claim: ReferralStatus['claim'] = null;
  let rewardClaimedType: ReferralRewardType | null = null;
  let milestonesClaimed = 0;
  let rewardHistory: ReferralRewardHistoryEntry[] = [];
  let rewardSchemaMissing = false;
  if (email) {
    // DB-11 canonical sole claim identity: look up by the canonical
    // column first (any alias row), then canonical owner_email,
    // then the raw spelling (pre-SQL rows).
    let claimRes = canonical
      ? await supabaseRest(
          cfg,
          `referral_template_claims?owner_canonical_email=eq.${encodeURIComponent(canonical)}&select=*&order=claimed_at.desc&limit=1`,
          {},
          8000,
        )
      : { ok: false, status: 0, data: null };
    if (!claimRes.ok || !Array.isArray(claimRes.data) || !claimRes.data.length) {
      const byCanonical = canonical
        ? await supabaseRest(
            cfg,
            `referral_template_claims?owner_email=eq.${encodeURIComponent(canonical)}&select=*&order=claimed_at.desc&limit=1`,
            {},
            8000,
          )
        : claimRes;
      claimRes =
        byCanonical.ok && Array.isArray(byCanonical.data) && byCanonical.data.length
          ? byCanonical
          : await supabaseRest(
              cfg,
              `referral_template_claims?owner_email=eq.${encodeURIComponent(email)}&select=*&order=claimed_at.desc&limit=1`,
              {},
              8000,
            );
    }
    if (!claimRes.ok && isMissingSchema(claimRes)) schemaMissing = true;
    if (claimRes.ok && Array.isArray(claimRes.data) && claimRes.data.length) {
      const row = claimRes.data[0] as Row;
      // select=* pre-dual-SQL simply omits the new columns: a legacy
      // row is one claimed 'free_template' milestone.
      rewardSchemaMissing =
        !('reward_claimed_type' in row) || !('milestones_claimed' in row);
      const rawType = str(row.reward_claimed_type, 40);
      rewardClaimedType =
        rawType === 'pro_upgrade' || rawType === 'second_economy_store'
          ? rawType
          : 'free_template';
      const rawClaimed = Number(row.milestones_claimed);
      milestonesClaimed =
        Number.isFinite(rawClaimed) && rawClaimed > 0
          ? Math.floor(rawClaimed)
          : 1;
      rewardHistory = sanitizeRewardHistory(row.reward_history);
      claim = {
        storeSlug: str(row.store_slug, 80),
        templateSlug: str(row.template_slug, 80),
        claimedAt: str(row.claimed_at, 60),
        rewardType: rewardClaimedType,
        milestone: milestonesClaimed,
      };
    } else if (claimRes.ok) {
      // No claim row yet: probe the dual columns explicitly so
      // rewardSchemaMissing is honest before the first claim.
      const probe = await supabaseRest(
        cfg,
        'referral_template_claims?select=reward_claimed_type,milestones_claimed&limit=0',
        {},
        8000,
      );
      if (!probe.ok && isMissingSchema(probe)) rewardSchemaMissing = true;
    }
  }
  if (schemaMissing) rewardSchemaMissing = true;

  const milestonesEarned = referralMilestonesEarned(creditedCount);
  const milestonesAvailable = Math.max(0, milestonesEarned - milestonesClaimed);
  const pendingEntry = [...rewardHistory]
    .reverse()
    .find((e) => e.rewardType === 'second_economy_store' && !e.newStoreSlug);

  return {
    email,
    stores: stores.map((store) => ({
      slug: store.slug,
      brandName: store.brandName,
      status: store.status,
      referralCode: referralCodeForSlug(store.slug),
      planTier: store.planTier,
      credited: referrals.filter(
        (r) =>
          str(r.referrer_slug, 80).toLowerCase() === store.slug &&
          str(r.status, 40).toLowerCase() === 'credited',
      ).length,
      pending: referrals.filter(
        (r) =>
          str(r.referrer_slug, 80).toLowerCase() === store.slug &&
          str(r.status, 40).toLowerCase() !== 'credited',
      ).length,
    })),
    creditedCount,
    pendingCount,
    threshold: REFERRAL_UNLOCK_THRESHOLD,
    unlocked,
    isAdmin,
    claim,
    claimAvailable: rewardSchemaMissing
      ? creditedCount >= REFERRAL_UNLOCK_THRESHOLD && !claim && !schemaMissing
      : milestonesAvailable > 0 && !schemaMissing,
    schemaMissing,
    rewardSchemaMissing,
    rewardClaimedType,
    milestonesEarned,
    milestonesClaimed,
    milestonesAvailable,
    rewardClaimAvailable:
      milestonesAvailable > 0 && !schemaMissing && !rewardSchemaMissing,
    rewardHistory,
    pendingSecondStore: pendingEntry
      ? {
          templateSlug: pendingEntry.templateSlug,
          milestone: pendingEntry.milestone,
          claimedAt: pendingEntry.claimedAt,
        }
      : null,
    referrals: referrals.map((r) => ({
      referredSlug: str(r.referred_slug, 80),
      status: str(r.status, 40).toLowerCase() || 'pending',
      creditedAt: str(r.credited_at, 60) || null,
      createdAt: str(r.created_at, 60) || null,
    })),
  };
}

export interface RewardClaimOutcome {
  rewardType: ReferralRewardType;
  /** 1-based milestone this claim spent (or fulfilled). */
  milestone: number;
  /** Source store the reward was claimed from. */
  storeSlug: string;
  templateSlug: string;
  /** Created second store, when rewardType is second_economy_store. */
  newStoreSlug: string | null;
  /** Resulting plan_tier of the rewarded store ('pro'/'standard'). */
  planTier: string;
  /** True when a second-store entitlement awaits a new store slug. */
  entitlementPending: boolean;
  auditLogged: boolean;
}

export interface ClaimResult {
  ok: boolean;
  errorCode: string;
  messageAr: string;
  warnings: string[];
  status: ReferralStatus | null;
  /** Idempotent replay: this exact reward was already granted. */
  alreadyClaimed: boolean;
  /** True when a referral SQL file has not been applied yet. */
  schemaMissing: boolean;
  reward: RewardClaimOutcome | null;
}

const claimFail = (
  errorCode: string,
  messageAr: string,
  extra: Partial<ClaimResult> = {},
): ClaimResult => ({
  ok: false,
  errorCode,
  messageAr,
  warnings: [],
  status: null,
  alreadyClaimed: false,
  schemaMissing: false,
  reward: null,
  ...extra,
});

const SCHEMA_MISSING_AR =
  'مكافأة الإحالات لسه بيتم تفعيلها — جرّب بعد شوية أو كلّمنا واتساب.';

/** Locked vs all-milestones-spent gate shared by claim paths. */
function milestoneGate(status: ReferralStatus): ClaimResult | null {
  if (status.milestonesAvailable > 0) return null;
  if (status.creditedCount < REFERRAL_UNLOCK_THRESHOLD) {
    return claimFail(
      'locked',
      `لسه ما فتحتش المكافأة — محتاج ${REFERRAL_UNLOCK_THRESHOLD} إحالة مؤكدة (عندك ${status.creditedCount}).`,
      { status },
    );
  }
  return claimFail(
    'already_claimed',
    `استلمت كل مكافآتك المتاحة (${status.milestonesClaimed} من ${status.milestonesEarned}) — كل ${REFERRAL_UNLOCK_THRESHOLD} إحالة مؤكدة جديدة بتفتح مكافأة كمان.`,
    { status },
  );
}

interface MilestoneReservation {
  createdRow: boolean;
  milestone: number;
  prior: {
    storeSlug: string;
    templateSlug: string;
    claimedAt: string;
    rewardType: ReferralRewardType | null;
    milestonesClaimed: number;
    rewardHistory: ReferralRewardHistoryEntry[];
  };
}

/**
 * Reserve one milestone on the owner's claim row, race-safe:
 * first claim INSERTs (owner_email unique — a concurrent claim
 * 409s), later claims PATCH compare-and-swap on
 * milestones_claimed = the value just read (a concurrent claim
 * makes the filter match nothing). Exactly one racer wins.
 * `legacyInsert` retries a first 'free_template' claim without the
 * dual-reward columns so the legacy claim keeps working between
 * referral-system.sql and referral-dual-reward.sql.
 */
async function reserveMilestone(
  cfg: SupabaseConfig,
  rawEmail: string,
  status: ReferralStatus,
  entry: Omit<ReferralRewardHistoryEntry, 'milestone' | 'claimedAt'>,
  opts: { legacyInsert?: boolean } = {},
): Promise<
  | { ok: true; reservation: MilestoneReservation }
  | { ok: false; result: ClaimResult }
> {
  // DB-11: claim row identity is the CANONICAL email only — an
  // alias sign-in can never mint a second claim row/reward.
  const email = canonicalizeEmail(rawEmail) || normalizeEmail(rawEmail);
  const expected = status.milestonesClaimed;
  const milestone = expected + 1;
  const now = new Date().toISOString();
  const history: ReferralRewardHistoryEntry[] = [
    ...status.rewardHistory,
    { ...entry, milestone, claimedAt: now },
  ];
  const prior: MilestoneReservation['prior'] = {
    storeSlug: status.claim?.storeSlug ?? '',
    templateSlug: status.claim?.templateSlug ?? '',
    claimedAt: status.claim?.claimedAt ?? '',
    rewardType: status.rewardClaimedType,
    milestonesClaimed: expected,
    rewardHistory: status.rewardHistory,
  };
  const fields = {
    store_slug: entry.storeSlug,
    template_slug: entry.templateSlug,
    credited_count_at_claim: entry.creditedCountAtClaim,
    reward_claimed_type: entry.rewardType,
    milestones_claimed: milestone,
    reward_history: history,
    claimed_at: now,
  };

  if (expected === 0) {
    let insert = await supabaseRest(
      cfg,
      'referral_template_claims',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ owner_email: email, owner_canonical_email: email, ...fields }),
      },
      8000,
    );
    if (!insert.ok && isMissingSchema(insert)) {
      // Pre-DB-11 SQL: retry without owner_canonical_email.
      insert = await supabaseRest(
        cfg,
        'referral_template_claims',
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ owner_email: email, ...fields }),
        },
        8000,
      );
    }
    if (!insert.ok && isMissingSchema(insert) && opts.legacyInsert) {
      insert = await supabaseRest(
        cfg,
        'referral_template_claims',
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            owner_email: email,
            store_slug: entry.storeSlug,
            template_slug: entry.templateSlug,
            credited_count_at_claim: entry.creditedCountAtClaim,
          }),
        },
        8000,
      );
    }
    if (!insert.ok) {
      if (insert.status === 409) {
        return {
          ok: false,
          result: claimFail(
            'already_claimed',
            'المكافأة دي اتسجلت قبل كده — حدّث الصفحة وشوف حالتك.',
          ),
        };
      }
      if (isMissingSchema(insert)) {
        return {
          ok: false,
          result: claimFail('schema_missing', SCHEMA_MISSING_AR, {
            schemaMissing: true,
          }),
        };
      }
      return {
        ok: false,
        result: claimFail('claim_failed', 'حفظ الاستلام فشل — حاول تاني.'),
      };
    }
    return { ok: true, reservation: { createdRow: true, milestone, prior } };
  }

  let patch = await supabaseRest(
    cfg,
    `referral_template_claims?owner_canonical_email=eq.${encodeURIComponent(email)}&milestones_claimed=eq.${expected}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(fields),
    },
    8000,
  );
  if (!patch.ok && isMissingSchema(patch)) {
    patch = await supabaseRest(
      cfg,
      `referral_template_claims?owner_email=eq.${encodeURIComponent(email)}&milestones_claimed=eq.${expected}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(fields),
      },
      8000,
    );
  }
  if (!patch.ok) {
    if (isMissingSchema(patch)) {
      return {
        ok: false,
        result: claimFail('schema_missing', SCHEMA_MISSING_AR, {
          schemaMissing: true,
        }),
      };
    }
    return {
      ok: false,
      result: claimFail('claim_failed', 'حفظ الاستلام فشل — حاول تاني.'),
    };
  }
  if (!Array.isArray(patch.data) || !patch.data.length) {
    // Lost the race: another request spent this milestone first.
    return {
      ok: false,
      result: claimFail(
        'already_claimed',
        'المكافأة دي اتسجلت قبل كده — حدّث الصفحة وشوف حالتك.',
      ),
    };
  }
  return { ok: true, reservation: { createdRow: false, milestone, prior } };
}

/**
 * Roll a reservation back after a failed apply — a failed reward
 * must never burn the milestone. Best-effort; CAS-guarded so it
 * can never clobber a later legitimate claim.
 */
async function releaseMilestone(
  cfg: SupabaseConfig,
  rawEmail: string,
  reservation: MilestoneReservation,
): Promise<void> {
  const email = canonicalizeEmail(rawEmail) || normalizeEmail(rawEmail);
  try {
    if (reservation.createdRow) {
      await supabaseRest(
        cfg,
        `referral_template_claims?owner_email=eq.${encodeURIComponent(email)}&milestones_claimed=eq.1`,
        { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
        8000,
      );
      return;
    }
    const { prior } = reservation;
    await supabaseRest(
      cfg,
      `referral_template_claims?owner_email=eq.${encodeURIComponent(email)}&milestones_claimed=eq.${reservation.milestone}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          store_slug: prior.storeSlug,
          template_slug: prior.templateSlug,
          reward_claimed_type: prior.rewardType,
          milestones_claimed: prior.milestonesClaimed,
          reward_history: prior.rewardHistory,
          ...(prior.claimedAt ? { claimed_at: prior.claimedAt } : {}),
        }),
      },
      8000,
    );
  } catch {
    // Best-effort: the apply error is already reported honestly.
  }
}

/** Best-effort admin audit (existing admin_audit_logs mechanism). */
async function auditReward(
  req: ApiRequest | undefined,
  email: string,
  actionType: string,
  entityId: string,
  summaryAr: string,
  metadata: Record<string, unknown>,
): Promise<boolean> {
  if (!req) return false;
  try {
    return await logAdminAudit(
      req,
      email,
      actionType,
      'tenant_store',
      entityId,
      summaryAr,
      metadata,
    );
  } catch {
    return false;
  }
}

/**
 * Legacy free-template claim: spends one milestone, applies the
 * chosen template to the store (tenant_stores.template_id) and
 * records it on purchased_templates as an approved referral grant.
 * The UI says "apply now" plainly — claiming switches the template.
 */
export async function claimFreeTemplate(
  cfg: SupabaseConfig,
  rawEmail: string,
  rawStoreSlug: string,
  rawTemplateSlug: string,
  req?: ApiRequest,
): Promise<ClaimResult> {
  const email = normalizeEmail(rawEmail);
  const storeSlug = normalizeSlug(rawStoreSlug);
  const templateSlug = str(rawTemplateSlug, 80).toLowerCase();
  if (!email || !storeSlug || !templateSlug) {
    return claimFail('validation', 'بيانات الاستلام ناقصة — اختار القالب وحاول تاني.');
  }
  const store = await lookupReferrerStore(cfg, storeSlug);
  if (!store || canonicalizeEmail(store.ownerEmail) !== canonicalizeEmail(email)) {
    return claimFail('not_owner', 'المتجر ده مش بتاع حسابك — الاستلام لصاحب المتجر بس.');
  }
  if (store.status !== 'active') {
    return claimFail('store_not_active', 'متجرك لسه مش مفعّل — الاستلام بعد تفعيل المتجر.');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,78}$/.test(templateSlug)) {
    return claimFail('validation', 'القالب المختار مش صحيح — اختار قالب من القائمة وحاول تاني.');
  }
  if (templateSlug === store.templateId) {
    return claimFail('same_template', 'ده قالب متجرك الحالي أصلاً — اختار قالب تاني عشان تستفيد بالاستلام المجاني.');
  }
  const status = await referralStatusForOwner(cfg, email);
  if (status.schemaMissing) {
    return claimFail('schema_missing', SCHEMA_MISSING_AR, {
      schemaMissing: true,
      status,
    });
  }
  if (status.rewardSchemaMissing && status.claim) {
    // A second milestone needs the dual-reward columns.
    return claimFail('schema_missing', SCHEMA_MISSING_AR, {
      schemaMissing: true,
      status,
    });
  }
  const gate = milestoneGate(status);
  if (gate) return gate;

  const reserved = await reserveMilestone(
    cfg,
    email,
    status,
    {
      rewardType: 'free_template',
      storeSlug,
      templateSlug,
      newStoreSlug: null,
      creditedCountAtClaim: status.creditedCount,
    },
    { legacyInsert: true },
  );
  if (!reserved.ok) return reserved.result;
  const { reservation } = reserved;

  const apply = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(storeSlug)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ template_id: templateSlug }),
    },
    8000,
  );
  if (!apply.ok) {
    await releaseMilestone(cfg, email, reservation);
    return claimFail(
      'apply_failed',
      'تطبيق القالب على متجرك فشل المرة دي — مكافأتك لسه محفوظة، حاول تاني.',
    );
  }
  const warnings: string[] = [];
  const purchased = await appendPurchasedTemplate(cfg, email, {
    orderCode: `REFERRAL-${storeSlug.toUpperCase()}`,
    storeSlug,
    storeName: store.brandName,
    templateSlug,
    planId: 'referral_free',
    status: 'approved',
    purchasedAt: new Date().toISOString(),
  });
  if (!purchased.ok && purchased.warningAr) warnings.push(purchased.warningAr);
  const auditLogged = await auditReward(
    req,
    email,
    'REFERRAL_REWARD_CLAIMED',
    storeSlug,
    `مكافأة إحالة: قالب مجاني (${templateSlug}) لمتجر ${storeSlug}`,
    {
      rewardType: 'free_template',
      milestone: reservation.milestone,
      creditedCount: status.creditedCount,
      templateSlug,
    },
  );
  return {
    ok: true,
    errorCode: '',
    messageAr: 'مبروك! استلمت قالبك التاني مجاناً واتطبق على متجرك.',
    warnings,
    status: await referralStatusForOwner(cfg, email),
    alreadyClaimed: false,
    schemaMissing: false,
    reward: {
      rewardType: 'free_template',
      milestone: reservation.milestone,
      storeSlug,
      templateSlug,
      newStoreSlug: null,
      planTier: store.planTier,
      entitlementPending: false,
      auditLogged,
    },
  };
}

// ---------------------------------------------------------------------------
// Dual reward: pro_upgrade | second_economy_store
// ---------------------------------------------------------------------------

export interface ClaimRewardInput {
  rewardType: string;
  /** Target/source store; defaults to the owner's active store. */
  storeSlug?: string;
  /** Required for second_economy_store. */
  templateSlug?: string;
  /** New second-store link slug; omit to save the entitlement. */
  newStoreSlug?: string;
  /** New second-store brand name; defaults to the source brand. */
  storeName?: string;
}

/** Create the second economy store + readback verify. */
async function createSecondStore(
  cfg: SupabaseConfig,
  source: ReferrerStore,
  email: string,
  newStoreSlug: string,
  brandName: string,
  templateSlug: string,
): Promise<{ ok: true } | { ok: false; errorCode: string; messageAr: string }> {
  const insert = await supabaseRest(
    cfg,
    'tenant_stores',
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        subdomain: newStoreSlug,
        brand_name: brandName || source.brandName,
        owner_name: source.ownerName || source.brandName,
        owner_phone: source.ownerPhone,
        owner_email: email,
        plan_tier: 'standard',
        status: 'active',
        template_id: templateSlug,
        store_config:
          source.storeConfig && 'planTier' in source.storeConfig
            ? { planTier: 'standard' }
            : {},
      }),
    },
    8000,
  );
  if (!insert.ok) {
    if (insert.status === 409) {
      return {
        ok: false,
        errorCode: 'slug_taken',
        messageAr: 'اللينك ده مستخدم لمتجر تاني — اختار لينك مختلف وحاول تاني.',
      };
    }
    return {
      ok: false,
      errorCode: 'apply_failed',
      messageAr: 'إنشاء المتجر التاني فشل المرة دي — مكافأتك لسه محفوظة، حاول تاني.',
    };
  }
  // is_live/approved_at land with later migrations — best-effort,
  // exactly like admin approval (status='active' already serves).
  await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(newStoreSlug)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ is_live: true, approved_at: new Date().toISOString() }),
    },
    8000,
  ).catch(() => null);
  const after = await lookupReferrerStore(cfg, newStoreSlug);
  if (
    !after ||
    canonicalizeEmail(after.ownerEmail) !== canonicalizeEmail(email) ||
    after.status !== 'active' ||
    !isEconomyPlanTier(after.planTier)
  ) {
    await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(newStoreSlug)}&owner_email=eq.${encodeURIComponent(email)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      8000,
    ).catch(() => null);
    return {
      ok: false,
      errorCode: 'apply_failed',
      messageAr: 'التحقق من المتجر التاني ما أكدش إنشاءه — مكافأتك لسه محفوظة، حاول تاني.',
    };
  }
  return { ok: true };
}

/**
 * Claim one milestone as a dual reward. Owner-verified by the
 * handler (same verifyUser as status/claim). See handler header
 * for the exact API contract.
 */
export async function claimReferralReward(
  cfg: SupabaseConfig,
  rawEmail: string,
  input: ClaimRewardInput,
  req?: ApiRequest,
): Promise<ClaimResult> {
  const email = normalizeEmail(rawEmail);
  const rewardType = str(input.rewardType, 40).toLowerCase();
  if (!email) {
    return claimFail('validation', 'بيانات الاستلام ناقصة — سجّل دخول وحاول تاني.');
  }
  if (rewardType !== 'pro_upgrade' && rewardType !== 'second_economy_store') {
    return claimFail(
      'validation',
      'اختار مكافأتك: ترقية Pro أو متجر تاني بالباقة الاقتصادية.',
    );
  }
  const templateSlug = str(input.templateSlug, 80).toLowerCase();
  const requestedStoreSlug = normalizeSlug(input.storeSlug ?? '');
  const newStoreSlug = normalizeSlug(input.newStoreSlug ?? '');
  if (input.newStoreSlug && !newStoreSlug) {
    return claimFail('validation', 'لينك المتجر التاني مش صحيح — حروف إنجليزي وأرقام وشرطات بس.');
  }
  if (rewardType === 'second_economy_store') {
    if (!templateSlug || !/^[a-z0-9][a-z0-9-]{1,78}$/.test(templateSlug)) {
      return claimFail('validation', 'اختار قالب المتجر التاني الأول وحاول تاني.');
    }
  }

  const status = await referralStatusForOwner(cfg, email);
  if (status.schemaMissing || status.rewardSchemaMissing) {
    return claimFail('schema_missing', SCHEMA_MISSING_AR, {
      schemaMissing: true,
      status,
    });
  }

  // Fulfil a saved second-store entitlement first: creating the
  // store from an already-spent milestone never spends another.
  if (
    rewardType === 'second_economy_store' &&
    newStoreSlug &&
    status.pendingSecondStore
  ) {
    return fulfilPendingSecondStore(cfg, email, status, newStoreSlug, input, req);
  }

  if (status.milestonesAvailable < 1) {
    // Idempotent replay: the latest grant is exactly this reward.
    const last = status.rewardHistory[status.rewardHistory.length - 1];
    const matches =
      last &&
      last.rewardType === rewardType &&
      (!requestedStoreSlug ||
        last.storeSlug === requestedStoreSlug ||
        last.newStoreSlug === requestedStoreSlug) &&
      (!templateSlug || last.templateSlug === templateSlug) &&
      (!newStoreSlug || last.newStoreSlug === newStoreSlug);
    if (matches) {
      return {
        ok: true,
        errorCode: '',
        messageAr:
          rewardType === 'pro_upgrade'
            ? 'متجرك اترقّى لباقة Pro قبل كده بالمكافأة دي.'
            : 'مكافأة المتجر التاني دي مستلمة قبل كده.',
        warnings: [],
        status,
        alreadyClaimed: true,
        schemaMissing: false,
        reward: {
          rewardType,
          milestone: last.milestone,
          storeSlug: last.storeSlug,
          templateSlug: last.templateSlug,
          newStoreSlug: last.newStoreSlug,
          planTier: rewardType === 'pro_upgrade' ? 'pro' : 'standard',
          entitlementPending:
            rewardType === 'second_economy_store' && !last.newStoreSlug,
          auditLogged: false,
        },
      };
    }
    const gate = milestoneGate(status);
    if (gate) return gate;
  }

  // Resolve the source/target store (owner + active, always).
  let store: ReferrerStore | null = null;
  if (requestedStoreSlug) {
    store = await lookupReferrerStore(cfg, requestedStoreSlug);
    if (!store || canonicalizeEmail(store.ownerEmail) !== canonicalizeEmail(email)) {
      return claimFail('not_owner', 'المتجر ده مش بتاع حسابك — الاستلام لصاحب المتجر بس.', { status });
    }
  } else {
    const active = status.stores.filter((s) => s.status === 'active');
    const pick =
      rewardType === 'pro_upgrade'
        ? active.find((s) => isEconomyPlanTier(s.planTier)) ?? active[0]
        : active[0];
    if (pick) store = await lookupReferrerStore(cfg, pick.slug);
  }
  if (!store || canonicalizeEmail(store.ownerEmail) !== canonicalizeEmail(email)) {
    return claimFail('no_active_store', 'ما لقيناش متجر مفعّل على حسابك — المكافأة بعد تفعيل متجرك.', { status });
  }
  if (store.status !== 'active') {
    return claimFail('store_not_active', 'متجرك لسه مش مفعّل — الاستلام بعد تفعيل المتجر.', { status });
  }

  if (rewardType === 'pro_upgrade' && !isEconomyPlanTier(store.planTier)) {
    return claimFail(
      'already_pro',
      'باقة متجرك الحالية مش اقتصادية أصلاً — اختار مكافأة المتجر التاني بدل الترقية.',
      { status },
    );
  }
  if (rewardType === 'second_economy_store' && newStoreSlug) {
    if (newStoreSlug === store.slug) {
      return claimFail('slug_taken', 'اللينك ده لينك متجرك الحالي — اختار لينك مختلف للمتجر التاني.', { status });
    }
    const taken = await lookupReferrerStore(cfg, newStoreSlug);
    if (taken) {
      return claimFail('slug_taken', 'اللينك ده مستخدم لمتجر تاني — اختار لينك مختلف وحاول تاني.', { status });
    }
  }

  const reserved = await reserveMilestone(cfg, email, status, {
    rewardType,
    storeSlug: store.slug,
    templateSlug: rewardType === 'pro_upgrade' ? store.templateId : templateSlug,
    newStoreSlug: rewardType === 'second_economy_store' ? newStoreSlug || null : null,
    creditedCountAtClaim: status.creditedCount,
  });
  if (!reserved.ok) return reserved.result;
  const { reservation } = reserved;
  const warnings: string[] = [];

  if (rewardType === 'pro_upgrade') {
    const configPatch =
      store.storeConfig && 'planTier' in store.storeConfig
        ? { store_config: { ...store.storeConfig, planTier: 'pro' } }
        : {};
    // Atomic conditional flip: only an economy store can upgrade.
    let patch = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(store.slug)}&plan_tier=in.(standard,economy)`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ plan_tier: 'pro', ...configPatch }),
      },
      8000,
    );
    let flipped = patch.ok && Array.isArray(patch.data) && patch.data.length > 0;
    if (!flipped) {
      const current = await lookupReferrerStore(cfg, store.slug);
      if (current && isProPlanTier(current.planTier)) {
        await releaseMilestone(cfg, email, reservation);
        return claimFail('already_pro', 'متجرك على باقة Pro أصلاً — مكافأتك لسه محفوظة، اختار المتجر التاني.', { status });
      }
      if (current && isEconomyPlanTier(current.planTier)) {
        // Legacy plan_tier spelling outside (standard, economy).
        patch = await supabaseRest(
          cfg,
          `tenant_stores?subdomain=eq.${encodeURIComponent(store.slug)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ plan_tier: 'pro', ...configPatch }),
          },
          8000,
        );
        flipped = patch.ok && Array.isArray(patch.data) && patch.data.length > 0;
      }
    }
    const after = flipped ? await lookupReferrerStore(cfg, store.slug) : null;
    if (!after || after.planTier !== 'pro') {
      if (flipped) {
        await supabaseRest(
          cfg,
          `tenant_stores?subdomain=eq.${encodeURIComponent(store.slug)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ plan_tier: store.planTier || 'standard' }),
          },
          8000,
        ).catch(() => null);
      }
      await releaseMilestone(cfg, email, reservation);
      return claimFail('apply_failed', 'ترقية متجرك فشلت المرة دي — مكافأتك لسه محفوظة، حاول تاني.');
    }
    const purchased = await appendPurchasedTemplate(cfg, email, {
      orderCode: `REFERRAL-PRO-${reservation.milestone}-${store.slug.toUpperCase()}`,
      storeSlug: store.slug,
      storeName: store.brandName,
      templateSlug: store.templateId,
      planId: 'pro',
      status: 'approved',
      purchasedAt: new Date().toISOString(),
    });
    if (!purchased.ok && purchased.warningAr) warnings.push(purchased.warningAr);
    const auditLogged = await auditReward(
      req,
      email,
      'REFERRAL_REWARD_CLAIMED',
      store.slug,
      `مكافأة إحالة: ترقية متجر ${store.slug} لباقة Pro`,
      {
        rewardType,
        milestone: reservation.milestone,
        creditedCount: status.creditedCount,
        fromPlanTier: store.planTier || 'standard',
      },
    );
    return {
      ok: true,
      errorCode: '',
      messageAr: 'مبروك! متجرك اترقّى لباقة Pro مجاناً بمكافأة الإحالات.',
      warnings,
      status: await referralStatusForOwner(cfg, email),
      alreadyClaimed: false,
      schemaMissing: false,
      reward: {
        rewardType,
        milestone: reservation.milestone,
        storeSlug: store.slug,
        templateSlug: store.templateId,
        newStoreSlug: null,
        planTier: 'pro',
        entitlementPending: false,
        auditLogged,
      },
    };
  }

  // second_economy_store
  if (newStoreSlug) {
    const created = await createSecondStore(
      cfg,
      store,
      email,
      newStoreSlug,
      str(input.storeName, 120),
      templateSlug,
    );
    if (!created.ok) {
      await releaseMilestone(cfg, email, reservation);
      return claimFail(created.errorCode, created.messageAr);
    }
  }
  const purchased = await appendPurchasedTemplate(cfg, email, {
    orderCode: newStoreSlug
      ? `REFERRAL-STORE-${reservation.milestone}-${newStoreSlug.toUpperCase()}`
      : `REFERRAL-STORE-${reservation.milestone}`,
    storeSlug: newStoreSlug || store.slug,
    storeName: str(input.storeName, 120) || store.brandName,
    templateSlug,
    planId: 'standard',
    status: 'approved',
    purchasedAt: new Date().toISOString(),
  });
  if (!purchased.ok && purchased.warningAr) warnings.push(purchased.warningAr);
  const auditLogged = await auditReward(
    req,
    email,
    'REFERRAL_REWARD_CLAIMED',
    newStoreSlug || store.slug,
    newStoreSlug
      ? `مكافأة إحالة: متجر تاني ${newStoreSlug} بالباقة الاقتصادية`
      : `مكافأة إحالة: استحقاق متجر تاني محفوظ (${templateSlug})`,
    {
      rewardType,
      milestone: reservation.milestone,
      creditedCount: status.creditedCount,
      templateSlug,
      newStoreSlug: newStoreSlug || null,
    },
  );
  return {
    ok: true,
    errorCode: '',
    messageAr: newStoreSlug
      ? 'مبروك! متجرك التاني اتعمل بالباقة الاقتصادية مجاناً بمكافأة الإحالات.'
      : 'مبروك! مكافأة المتجر التاني اتحفظت على حسابك — اختار لينك المتجر الجديد عشان نعملهولك.',
    warnings,
    status: await referralStatusForOwner(cfg, email),
    alreadyClaimed: false,
    schemaMissing: false,
    reward: {
      rewardType,
      milestone: reservation.milestone,
      storeSlug: store.slug,
      templateSlug,
      newStoreSlug: newStoreSlug || null,
      planTier: 'standard',
      entitlementPending: !newStoreSlug,
      auditLogged,
    },
  };
}

/**
 * Create the second store from a saved entitlement (milestone
 * already spent). Updates the history entry in place, CAS-guarded
 * on milestones_claimed; a failed history write deletes the new
 * store so the entitlement stays fulfilable.
 */
async function fulfilPendingSecondStore(
  cfg: SupabaseConfig,
  email: string,
  status: ReferralStatus,
  newStoreSlug: string,
  input: ClaimRewardInput,
  req?: ApiRequest,
): Promise<ClaimResult> {
  const pending = status.pendingSecondStore;
  if (!pending) {
    return claimFail('already_claimed', 'مافيش استحقاق متجر تاني محفوظ على حسابك.', { status });
  }
  const entry = [...status.rewardHistory]
    .reverse()
    .find((e) => e.rewardType === 'second_economy_store' && !e.newStoreSlug);
  const source = entry ? await lookupReferrerStore(cfg, entry.storeSlug) : null;
  if (!source || canonicalizeEmail(source.ownerEmail) !== canonicalizeEmail(email)) {
    return claimFail('not_owner', 'المتجر الأصلي للمكافأة مش على حسابك — كلّمنا واتساب.', { status });
  }
  if (newStoreSlug === source.slug || (await lookupReferrerStore(cfg, newStoreSlug))) {
    return claimFail('slug_taken', 'اللينك ده مستخدم لمتجر تاني — اختار لينك مختلف وحاول تاني.', { status });
  }
  // FLOW-34 modal may re-pick the template at fulfilment time.
  const fulfilTemplate =
    str(input.templateSlug, 80).toLowerCase() || pending.templateSlug;
  const created = await createSecondStore(
    cfg,
    source,
    email,
    newStoreSlug,
    str(input.storeName, 120),
    fulfilTemplate,
  );
  if (!created.ok) return claimFail(created.errorCode, created.messageAr, { status });

  const history = status.rewardHistory.map((e) =>
    e.milestone === pending.milestone && e.rewardType === 'second_economy_store'
      ? { ...e, newStoreSlug, templateSlug: fulfilTemplate }
      : e,
  );
  const patch = await supabaseRest(
    cfg,
    `referral_template_claims?owner_email=eq.${encodeURIComponent(email)}&milestones_claimed=eq.${status.milestonesClaimed}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        reward_history: history,
        store_slug: newStoreSlug,
        template_slug: fulfilTemplate,
      }),
    },
    8000,
  );
  if (!patch.ok || !Array.isArray(patch.data) || !patch.data.length) {
    await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(newStoreSlug)}&owner_email=eq.${encodeURIComponent(email)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      8000,
    ).catch(() => null);
    return claimFail('apply_failed', 'حفظ المتجر التاني فشل المرة دي — استحقاقك لسه محفوظ، حاول تاني.');
  }
  const warnings: string[] = [];
  const purchased = await appendPurchasedTemplate(cfg, email, {
    orderCode: `REFERRAL-STORE-${pending.milestone}-${newStoreSlug.toUpperCase()}`,
    storeSlug: newStoreSlug,
    storeName: str(input.storeName, 120) || source.brandName,
    templateSlug: fulfilTemplate,
    planId: 'standard',
    status: 'approved',
    purchasedAt: new Date().toISOString(),
  });
  if (!purchased.ok && purchased.warningAr) warnings.push(purchased.warningAr);
  const auditLogged = await auditReward(
    req,
    email,
    'REFERRAL_SECOND_STORE_CREATED',
    newStoreSlug,
    `مكافأة إحالة: إنشاء المتجر التاني ${newStoreSlug} من استحقاق محفوظ`,
    { milestone: pending.milestone, templateSlug: pending.templateSlug },
  );
  return {
    ok: true,
    errorCode: '',
    messageAr: 'مبروك! متجرك التاني اتعمل بالباقة الاقتصادية مجاناً بمكافأة الإحالات.',
    warnings,
    status: await referralStatusForOwner(cfg, email),
    alreadyClaimed: false,
    schemaMissing: false,
    reward: {
      rewardType: 'second_economy_store',
      milestone: pending.milestone,
      storeSlug: source.slug,
      templateSlug: fulfilTemplate,
      newStoreSlug,
      planTier: 'standard',
      entitlementPending: false,
      auditLogged,
    },
  };
}
