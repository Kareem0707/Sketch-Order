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
//     Free 2nd-template claim at 2+ credited referrals, once per
//     owner; applies the template to the store (see _lib/referral).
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
  claimFreeTemplate,
  referralStatusForOwner,
  validateReferralCode,
} from '../referral.ts';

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
    const action = str(body.action, 40).toLowerCase() || 'validate';
    if (!['validate', 'status', 'claim'].includes(action)) {
      res.status(400).json({ ok: false, errorCode: 'unknown_action', messageAr: 'الإجراء ده مش مدعوم — المتاح: validate / status / claim.' });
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

    if (action === 'status') {
      const status = await referralStatusForOwner(cfg, user.email);
      res.status(200).json({ ok: true, referral: status });
      return;
    }

    const claim = await claimFreeTemplate(
      cfg,
      user.email,
      str(body.storeSlug ?? body.slug, 120),
      str(body.templateSlug ?? body.templateId, 80),
    );
    res.status(claim.ok ? 200 : 400).json({
      ok: claim.ok,
      errorCode: claim.errorCode || undefined,
      messageAr: claim.messageAr,
      warnings: claim.warnings,
      referral: claim.status,
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر — حاول تاني.',
    });
  }
}
