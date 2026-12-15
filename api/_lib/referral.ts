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
//   unlock      2 credited referrals -> free 2nd-template claim
//               (public.referral_template_claims, once per owner) +
//               structure/layout editing in Studio/portal.
//
// Schema: supabase/referral-system.sql (additive, idempotent). Until
// it runs, validation still works (active-store lookup needs no new
// table) and tracking writes fail soft with an exact warning — the
// order itself always saves with promo_code recording the code, so
// referrals can be reconciled after the SQL lands.
import {
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_UNLOCK_THRESHOLD,
  normalizeReferralCode,
  parseReferralCode,
  referralCodeForSlug,
} from '../../config/referral.ts';
import { isPlatformAdminEmail } from '../../config/admin-auth.ts';
import {
  fetchRowsByEmail,
  str,
  supabaseRest,
  type RestResult,
  type SupabaseConfig,
} from './server.ts';
import { normalizeEmail, normalizeSlug } from './normalize.ts';
import { appendPurchasedTemplate } from './purchased-templates.ts';

export { REFERRAL_DISCOUNT_PCT, REFERRAL_UNLOCK_THRESHOLD };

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
  status: string;
  templateId: string;
}

/** The store a referral code names, or null when no such store. */
export async function lookupReferrerStore(
  cfg: SupabaseConfig,
  slug: string,
): Promise<ReferrerStore | null> {
  const clean = normalizeSlug(slug);
  if (!clean) return null;
  const res = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(clean)}&select=subdomain,brand_name,owner_email,status,template_id&limit=1`,
  );
  if (!res.ok || !Array.isArray(res.data) || !res.data.length) return null;
  const row = res.data[0] as Row;
  return {
    slug: str(row.subdomain, 80).toLowerCase(),
    brandName: str(row.brand_name, 120),
    ownerEmail: normalizeEmail(str(row.owner_email, 200)),
    status: str(row.status, 40).toLowerCase(),
    templateId: str(row.template_id, 80),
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
  buyer: { slug?: string; email?: string } = {},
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
  const buyerEmail = normalizeEmail(buyer.email ?? '');
  if (
    (buyerSlug && buyerSlug === store.slug) ||
    (buyerEmail && store.ownerEmail && buyerEmail === store.ownerEmail)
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
  const row = {
    referrer_slug: input.referrerSlug,
    referrer_owner_email: input.referrerOwnerEmail || null,
    referred_slug: input.referredSlug,
    referred_owner_email: input.referredOwnerEmail || null,
    referred_order_code: input.orderCode,
    coupon_code: input.couponCode,
    discount_pct: REFERRAL_DISCOUNT_PCT,
    status: 'pending',
  };
  // A referred store has ONE tracking row ever. If an earlier order
  // for it was rejected/never approved, that row is still pending and
  // points at the old order — re-point it at this newest order so
  // approving THIS order credits the referrer. A credited row is
  // never touched (no double credit).
  const repoint = await supabaseRest(
    cfg,
    `store_referrals?referred_slug=eq.${encodeURIComponent(input.referredSlug)}&status=neq.credited`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ ...row, credited_at: null }),
    },
    8000,
  );
  const repointed =
    repoint.ok && Array.isArray(repoint.data) && repoint.data.length > 0;
  const insert = repointed
    ? repoint
    : await supabaseRest(
        cfg,
        'store_referrals?on_conflict=referred_slug',
        {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify(row),
        },
        8000,
      );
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
 * Credit the referral behind an approved/paid order. Idempotent:
 * only a not-yet-credited row flips, credited_at stamps once. When
 * the tracking row is missing (order placed before the SQL ran) it
 * is rebuilt from the order's promo/referral code and credited in
 * the same pass. Best-effort — approval never fails on this.
 */
export async function creditReferralForOrder(
  cfg: SupabaseConfig,
  orderCode: string,
): Promise<{ credited: boolean; referrerSlug: string; warningAr: string }> {
  const now = new Date().toISOString();
  const patch = await supabaseRest(
    cfg,
    `store_referrals?referred_order_code=eq.${encodeURIComponent(orderCode)}&status=neq.credited`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status: 'credited', credited_at: now }),
    },
    8000,
  );
  if (patch.ok && Array.isArray(patch.data) && patch.data.length) {
    return {
      credited: true,
      referrerSlug: str((patch.data[0] as Row).referrer_slug, 80),
      warningAr: '',
    };
  }
  if (!patch.ok && isMissingSchema(patch)) {
    return {
      credited: false,
      referrerSlug: '',
      warningAr:
        'الاعتماد تم — الإحالة هتتحسب لصاحبها تلقائياً.',
    };
  }
  // No pending row flipped: either already credited, no referral on
  // this order, or the row was never recorded. Rebuild from the
  // order itself when it carries a referral code.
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
  const code = normalizeReferralCode(
    str(order.referral_code, 80) || str(order.promo_code, 80),
  );
  const referrerSlug = str(order.referrer_slug, 80).toLowerCase() || parseReferralCode(code);
  const referredSlug = str(order.subdomain, 80).toLowerCase();
  if (!referrerSlug || !referredSlug || referrerSlug === referredSlug) {
    return { credited: false, referrerSlug: '', warningAr: '' };
  }
  // Pending row exists but points at an older order code for the same
  // referred store: credit that row instead of colliding with the
  // unique referred_slug on insert.
  const bySlug = await supabaseRest(
    cfg,
    `store_referrals?referred_slug=eq.${encodeURIComponent(referredSlug)}&status=neq.credited`,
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
  if (bySlug.ok && Array.isArray(bySlug.data) && bySlug.data.length) {
    return {
      credited: true,
      referrerSlug: str((bySlug.data[0] as Row).referrer_slug, 80) || referrerSlug,
      warningAr: '',
    };
  }
  const referrer = await lookupReferrerStore(cfg, referrerSlug);
  const insert = await supabaseRest(
    cfg,
    'store_referrals?on_conflict=referred_slug',
    {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify({
        referrer_slug: referrerSlug,
        referrer_owner_email: referrer?.ownerEmail || null,
        referred_slug: referredSlug,
        referred_owner_email: normalizeEmail(str(order.customer_email, 200)) || null,
        referred_order_code: orderCode,
        coupon_code: code || referralCodeForSlug(referrerSlug),
        discount_pct: REFERRAL_DISCOUNT_PCT,
        status: 'credited',
        credited_at: now,
      }),
    },
    8000,
  );
  const inserted =
    insert.ok && Array.isArray(insert.data) && insert.data.length > 0;
  return {
    credited: inserted,
    referrerSlug: inserted ? referrerSlug : '',
    warningAr: '',
  };
}

export interface ReferralStoreStatus {
  slug: string;
  brandName: string;
  status: string;
  referralCode: string;
  credited: number;
  pending: number;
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
  } | null;
  /** Unlocked and the free 2nd template not claimed yet. */
  claimAvailable: boolean;
  schemaMissing: boolean;
  referrals: {
    referredSlug: string;
    status: string;
    creditedAt: string | null;
    createdAt: string | null;
  }[];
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
  const isAdmin = isPlatformAdminEmail(email);
  const storeRows = email
    ? await fetchRowsByEmail(cfg, 'tenant_stores', 'owner_email', email, {
        select: 'subdomain,brand_name,owner_email,status,template_id,created_at',
        idKey: 'subdomain',
        limit: 50,
      })
    : [];
  const stores: ReferrerStore[] = storeRows.map((row) => ({
    slug: str(row.subdomain, 80).toLowerCase(),
    brandName: str(row.brand_name, 120),
    ownerEmail: normalizeEmail(str(row.owner_email, 200)),
    status: str(row.status, 40).toLowerCase(),
    templateId: str(row.template_id, 80),
  }));
  const slugs = stores.map((s) => s.slug).filter(Boolean);

  // Referrals credited to this owner: by owner email OR by any of
  // their store slugs (email may be missing on legacy rows).
  let schemaMissing = false;
  const referralByKey = new Map<string, Row>();
  const queries: string[] = [];
  if (email) {
    queries.push(
      `store_referrals?referrer_owner_email=eq.${encodeURIComponent(email)}&select=*&order=created_at.desc&limit=200`,
    );
  }
  if (slugs.length) {
    queries.push(
      `store_referrals?referrer_slug=in.(${slugs.map(encodeURIComponent).join(',')})&select=*&order=created_at.desc&limit=200`,
    );
  }
  for (const path of queries) {
    const res = await supabaseRest(cfg, path, {}, 8000);
    if (!res.ok) {
      if (isMissingSchema(res)) schemaMissing = true;
      continue;
    }
    if (Array.isArray(res.data)) {
      for (const row of res.data as Row[]) {
        const key = str(row.id, 60) || str(row.referred_slug, 80);
        if (key) referralByKey.set(key, row);
      }
    }
  }
  let referrals = [...referralByKey.values()];

  // Reconcile: pending + referred order approved/paid -> credit now.
  const pendingRows = referrals.filter(
    (r) => str(r.status, 40).toLowerCase() !== 'credited',
  );
  for (const row of pendingRows.slice(0, 20)) {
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

  // Free-template claim (once per owner).
  let claim: ReferralStatus['claim'] = null;
  if (email) {
    const claimRes = await supabaseRest(
      cfg,
      `referral_template_claims?owner_email=eq.${encodeURIComponent(email)}&select=*&order=claimed_at.desc&limit=1`,
      {},
      8000,
    );
    if (!claimRes.ok && isMissingSchema(claimRes)) schemaMissing = true;
    if (claimRes.ok && Array.isArray(claimRes.data) && claimRes.data.length) {
      const row = claimRes.data[0] as Row;
      claim = {
        storeSlug: str(row.store_slug, 80),
        templateSlug: str(row.template_slug, 80),
        claimedAt: str(row.claimed_at, 60),
      };
    }
  }

  return {
    email,
    stores: stores.map((store) => ({
      slug: store.slug,
      brandName: store.brandName,
      status: store.status,
      referralCode: referralCodeForSlug(store.slug),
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
    claimAvailable:
      creditedCount >= REFERRAL_UNLOCK_THRESHOLD && !claim && !schemaMissing,
    schemaMissing,
    referrals: referrals.map((r) => ({
      referredSlug: str(r.referred_slug, 80),
      status: str(r.status, 40).toLowerCase() || 'pending',
      creditedAt: str(r.credited_at, 60) || null,
      createdAt: str(r.created_at, 60) || null,
    })),
  };
}

export interface ClaimResult {
  ok: boolean;
  errorCode: string;
  messageAr: string;
  warnings: string[];
  status: ReferralStatus | null;
}

/**
 * Claim the free 2nd template: owner-verified, 2+ credited, once per
 * owner (DB unique). The claimed template is applied to the store
 * (tenant_stores.template_id) and recorded on the owner's
 * purchased_templates as an approved referral grant, so مواقعي and
 * the portal agree it is theirs. The UI says "apply now" plainly —
 * claiming is the moment of switching.
 */
export async function claimFreeTemplate(
  cfg: SupabaseConfig,
  rawEmail: string,
  rawStoreSlug: string,
  rawTemplateSlug: string,
): Promise<ClaimResult> {
  const email = normalizeEmail(rawEmail);
  const storeSlug = normalizeSlug(rawStoreSlug);
  const templateSlug = str(rawTemplateSlug, 80).toLowerCase();
  const fail = (errorCode: string, messageAr: string): ClaimResult => ({
    ok: false,
    errorCode,
    messageAr,
    warnings: [],
    status: null,
  });
  if (!email || !storeSlug || !templateSlug) {
    return fail('validation', 'بيانات الاستلام ناقصة — اختار القالب وحاول تاني.');
  }
  const store = await lookupReferrerStore(cfg, storeSlug);
  if (!store || store.ownerEmail !== email) {
    return fail('not_owner', 'المتجر ده مش بتاع حسابك — الاستلام لصاحب المتجر بس.');
  }
  if (store.status !== 'active') {
    return fail('store_not_active', 'متجرك لسه مش مفعّل — الاستلام بعد تفعيل المتجر.');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,78}$/.test(templateSlug)) {
    return fail('validation', 'القالب المختار مش صحيح — اختار قالب من القائمة وحاول تاني.');
  }
  if (templateSlug === store.templateId) {
    return fail('same_template', 'ده قالب متجرك الحالي أصلاً — اختار قالب تاني عشان تستفيد بالاستلام المجاني.');
  }
  const status = await referralStatusForOwner(cfg, email);
  if (status.schemaMissing) {
    return fail(
      'schema_missing',
      'استلام القالب المجاني لسه بيتم تفعيله — جرّب بعد شوية أو كلّمنا واتساب.',
    );
  }
  if (status.claim) {
    return fail('already_claimed', 'استلمت قالبك المجاني قبل كده — الاستلام مرة واحدة.');
  }
  if (status.creditedCount < REFERRAL_UNLOCK_THRESHOLD) {
    return fail(
      'locked',
      `لسه ما فتحتش الاستلام — محتاج ${REFERRAL_UNLOCK_THRESHOLD} إحالة مؤكدة (عندك ${status.creditedCount}).`,
    );
  }
  const insert = await supabaseRest(cfg, 'referral_template_claims', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      owner_email: email,
      store_slug: storeSlug,
      template_slug: templateSlug,
      credited_count_at_claim: status.creditedCount,
    }),
  }, 8000);
  if (!insert.ok) {
    if (insert.status === 409) {
      return fail('already_claimed', 'استلمت قالبك المجاني قبل كده — الاستلام مرة واحدة.');
    }
    return fail('claim_failed', 'حفظ الاستلام فشل — حاول تاني.');
  }
  const warnings: string[] = [];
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
    // Roll the claim back so the owner can retry — a failed apply
    // must never burn the once-only free template.
    await supabaseRest(
      cfg,
      `referral_template_claims?owner_email=eq.${encodeURIComponent(email)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      8000,
    ).catch(() => null);
    return fail(
      'apply_failed',
      'تطبيق القالب على متجرك فشل المرة دي — استلامك المجاني لسه محفوظ، حاول تاني.',
    );
  }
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
  return {
    ok: true,
    errorCode: '',
    messageAr: 'مبروك! استلمت قالبك التاني مجاناً واتطبق على متجرك.',
    warnings,
    status: await referralStatusForOwner(cfg, email),
  };
}
