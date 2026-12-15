// Sketch Order — referral system constants + pure code helpers,
// SINGLE SOURCE imported by the frontend (src/lib/referral.ts,
// checkout) AND the /api functions (api/_lib/referral.ts) so the
// code format can never drift between layers (same pattern as
// config/admin-auth.ts).
//
// Every ACTIVE store owns a referral coupon derived from its slug:
//   slug "my-shop"  ->  code "MY-SHOPSK"   ({SLUG}SK, slug upper-case)
// The code gives the BUYER 10% off a platform plan in checkout
// (OrderModal promo field). When the referred store's order is
// approved/paid the referral is CREDITED to the referrer; 2 credited
// referrals unlock (a) a free 2nd-template claim and (b) the
// structure/layout editor in Studio + merchant portal, which stays
// locked (with an explanation) before that. Tracking lives in
// public.store_referrals / public.referral_template_claims
// (supabase/referral-system.sql — additive, idempotent).

/** Buyer discount % for a valid referral code in platform checkout. */
export const REFERRAL_DISCOUNT_PCT = 10;

/** Credited referrals needed to unlock layout editing + free claim. */
export const REFERRAL_UNLOCK_THRESHOLD = 2;

/**
 * Dual reward (2026-12-15): every 2 credited referrals earn ONE
 * milestone; each milestone is claimed as exactly one reward —
 * upgrade the owner's economy store to Pro, or a second economy
 * store. 4 credited = 2 milestones, 6 = 3, and so on:
 * milestonesEarned = floor(credited / REFERRAL_MILESTONE_SIZE).
 * 'free_template' is the legacy pre-dual claim (template applied to
 * the existing store), kept so old claim rows/UI keep working.
 */
export const REFERRAL_MILESTONE_SIZE = REFERRAL_UNLOCK_THRESHOLD;

export type ReferralRewardType =
  | 'pro_upgrade'
  | 'second_economy_store'
  | 'free_template';

export const REFERRAL_REWARD_TYPES: readonly ReferralRewardType[] = [
  'pro_upgrade',
  'second_economy_store',
  'free_template',
];

/** Milestones earned for a credited-referral count (floor / 2). */
export function referralMilestonesEarned(creditedCount: number): number {
  return Number.isFinite(creditedCount) && creditedCount > 0
    ? Math.floor(creditedCount / REFERRAL_MILESTONE_SIZE)
    : 0;
}

/** Canonical slug shape (mirrors api/_lib/normalize.ts normalizeSlug). */
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/** Normalize a store slug for referral purposes; '' when not slug-like. */
export function normalizeReferralSlug(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const slug = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return slug.length <= 63 && SLUG_RE.test(slug) ? slug : '';
}

/** The referral coupon code for a store slug: {SLUG}SK, upper-case. */
export function referralCodeForSlug(slug: string): string {
  const clean = normalizeReferralSlug(slug);
  return clean ? `${clean.toUpperCase()}SK` : '';
}

/** Normalize a typed code: trim + upper-case, inner spaces out. */
export function normalizeReferralCode(raw: unknown): string {
  return typeof raw === 'string'
    ? raw.trim().toUpperCase().replace(/\s+/g, '')
    : '';
}

/**
 * Parse a typed code back to the referrer slug it names, or '' when
 * the code is not referral-shaped. Shape alone proves nothing — the
 * slug must still resolve to an ACTIVE store server-side (a random
 * admin promo ending in "SK" only becomes a referral code when a
 * live store with that slug exists, and admin promos win first in
 * checkout validation).
 */
export function parseReferralCode(raw: unknown): string {
  const code = normalizeReferralCode(raw);
  if (!code.endsWith('SK') || code.length < 3) return '';
  return normalizeReferralSlug(code.slice(0, -2));
}

/** True when the typed code could be a referral code (shape only). */
export function isReferralCodeShape(raw: unknown): boolean {
  return parseReferralCode(raw) !== '';
}
