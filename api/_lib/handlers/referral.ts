// Sketch Order — referral system API (2026-12-15).
// POST /api/referral — one route in the existing router (Vercel
// Hobby function cap: handlers live in api/_lib/handlers/*, never a
// new serverless file).
//
//   { action:'validate', code, buyerSlug?, buyerEmail? }
//     Public checkout validation: {SLUG}SK -> 10% when the referrer
//     store is active and it is not a self-referral. No auth: the
//     code names a public storefront slug, nothing private leaks.
//   { action:'status', credential? }   (auth: verifyUser)
//     Owner's codes, credited/pending counts, unlock + claim state.
//     A bare email is never trusted.
//   { action:'claim', storeSlug, templateSlug, credential? } (auth)
//     Legacy free-template claim; spends one milestone and applies
//     the template to the store (see _lib/referral).
//   { action:'claim-reward', rewardType, storeSlug?, templateSlug?,
//     newStoreSlug?, storeName?, credential? }          (auth)
//     Dual reward: every 2 credited referrals = 1 milestone.
//     rewardType 'pro_upgrade' flips the owner's economy store
//     (storeSlug, default first active economy store) to Pro.
//     rewardType 'second_economy_store' needs templateSlug; with
//     newStoreSlug (+ optional storeName) it creates the second
//     standard-plan store immediately, without it the entitlement
//     is saved (status.pendingSecondStore) and a later claim-reward
//     with newStoreSlug creates it without spending a milestone.
//     Response: { ok, errorCode?, messageAr, warnings,
//     alreadyClaimed, schemaMissing, reward, referral } where
//     referral is the full status (milestonesEarned/Claimed/
//     Available, rewardClaimedType, rewardClaimAvailable, ...).
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  checkSecondStoreSlugAvailable,
  claimFreeTemplate,
  claimReferralReward,
  referralStatusForOwner,
  validateReferralCode,
} from '../referral.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
      return;
    }
    const body = parseBody(req);
    if (!body) {
      res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.' });
      return;
    }
    const action =
      str(body.action, 40).toLowerCase().replace(/_/g, '-') || 'validate';
    // WAVE 3 (SEC10): public validate is the enumeration surface;
    // authenticated actions get a higher but still bounded limit.
    if (
      !(await enforceRateLimit(req, res, {
        bucket: `referral-${action}`,
        limit: action === 'validate' ? 30 : 20,
        windowSec: 600,
        identity: str(body.code, 80).toUpperCase() || undefined,
      }))
    ) {
      return;
    }
    if (!['validate', 'status', 'claim', 'claim-reward'].includes(action)) {
      res.status(400).json({ ok: false, errorCode: 'unknown_action', messageAr: 'الإجراء ده مش مدعوم — المتاح: validate / status / claim / claim-reward.' });
      return;
    }
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody());
      return;
    }

    if (action === 'validate') {
      const result = await validateReferralCode(cfg, str(body.code, 80), {
        slug: str(body.buyerSlug ?? body.slug, 120),
        email: str(body.buyerEmail ?? body.email, 200),
        phone: str(body.buyerPhone ?? body.phone ?? body.whatsapp, 40),
      });
      res.status(200).json({
        ok: true,
        valid: result.valid,
        reason: result.reason,
        code: result.code,
        discountPct: result.valid ? result.discountPct : null,
        referrerSlug: result.referrerSlug || null,
        referrerStoreName: result.referrerStoreName || null,
        messageAr: result.valid
          ? `كود إحالة صحيح — خصم ${result.discountPct}% من متجر ${result.referrerStoreName || result.referrerSlug}.`
          : result.reason === 'self_referral'
            ? 'ما ينفعش تستخدم كود إحالة متجرك على طلبك نفسه.'
            : result.reason === 'store_not_active'
              ? 'كود الإحالة ده لمتجر مش مفعّل حالياً.'
              : 'كود الإحالة ده مش صحيح — راجع الحروف وحاول تاني.',
      });
      return;
    }

    // status + claim are owner-scoped: verified Google/Supabase
    // identity only, exactly like /api/user/sync.
    const user = await verifyUser(req, body);
    if (!user) {
      res.status(401).json({
        ok: false,
        errorCode: 'auth_required',
        messageAr: 'سجّل دخول بجوجل الأول عشان تشوف إحالاتك.',
      });
      return;
    }

    // FLOW-34: slug availability for the 2nd-store fulfilment
    // modal. Authenticated only (enumeration brake); the create
    // path re-checks atomically, so this is UX, not the guard.
    if (action === 'slug-available') {
      const slug = str(body.newStoreSlug ?? body.slug, 80);
      if (!slug) {
        res.status(400).json({
          ok: false,
          errorCode: 'slug_required',
          messageAr: 'اكتب رابط المتجر الجديد الأول.',
        });
        return;
      }
      const result = await checkSecondStoreSlugAvailable(cfg, slug);
      res.status(200).json({ ok: true, ...result });
      return;
    }
    if (action === 'status') {
      const status = await referralStatusForOwner(cfg, user.email);
      res.status(200).json({ ok: true, referral: status });
      return;
    }

    if (action === 'claim-reward') {
      const reward = await claimReferralReward(
        cfg,
        user.email,
        {
          rewardType: str(body.rewardType ?? body.reward_type, 40),
          storeSlug: str(body.storeSlug ?? body.slug, 120),
          templateSlug: str(body.templateSlug ?? body.templateId, 80),
          newStoreSlug: str(body.newStoreSlug ?? body.new_store_slug, 120),
          storeName: str(body.storeName ?? body.brandName, 120),
        },
        req,
      );
      res.status(reward.ok ? 200 : 400).json({
        ok: reward.ok,
        errorCode: reward.errorCode || undefined,
        messageAr: reward.messageAr,
        warnings: reward.warnings,
        alreadyClaimed: reward.alreadyClaimed,
        schemaMissing: reward.schemaMissing,
        reward: reward.reward,
        referral: reward.status,
      });
      return;
    }

    const claim = await claimFreeTemplate(
      cfg,
      user.email,
      str(body.storeSlug ?? body.slug, 120),
      str(body.templateSlug ?? body.templateId, 80),
      req,
    );
    res.status(claim.ok ? 200 : 400).json({
      ok: claim.ok,
      errorCode: claim.errorCode || undefined,
      messageAr: claim.messageAr,
      warnings: claim.warnings,
      alreadyClaimed: claim.alreadyClaimed,
      schemaMissing: claim.schemaMissing,
      reward: claim.reward,
      referral: claim.status,
    });
  } catch (err) {
    safeApiError(err, res, { scope: 'referral', status: 502 });
  }
}
