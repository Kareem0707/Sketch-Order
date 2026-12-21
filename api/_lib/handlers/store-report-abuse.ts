// Sketch Order — storefront abuse report (Module 3, 2026-12-16).
//   POST /api/stores/report-abuse
//     { subdomain, category, details, reporterName?,
//       reporterEmail?, reporterPhone?, sk_hp_website?,
//       turnstileToken? }
// Public endpoint (storefront footer «إبلاغ عن مخالفة»), guarded
// like the quote/support forms: honeypot silent-drop, durable
// rate limit (5/hour per IP bucket + per store), and Cloudflare
// Turnstile enforced when TURNSTILE_SECRET_KEY is configured
// (verifyTurnstile is a no-op until then — see rate-limit.ts).
//
// The report lands in store_abuse_reports via the service role;
// RLS is admin/service only, so reporters/merchants can never
// read reports back. Reporter IP is never stored. Pre-SQL (table
// missing) the answer is an honest 503, never a fake success.
import {
  envNotConfiguredBody,
  isSameOrigin,
  isSchemaError,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { enforceRateLimit, isHoneypotTripped } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import { normalizeEmail, normalizePhoneEg, normalizeSlug } from '../normalize.ts';
import { getStoreUrl } from '../siteUrl.ts';

export const ABUSE_CATEGORIES = [
  'fraud',
  'counterfeit',
  'prohibited_goods',
  'harassment',
  'spam',
  'privacy',
  'other',
] as const;

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    res.status(403).json({
      ok: false, errorCode: 'cross_origin',
      messageAr: 'طلب من مصدر غير مسموح.',
    });
    return;
  }
  if ((req.method ?? '').toUpperCase() !== 'POST') {
    res.status(405).json({
      ok: false, errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }
  const body = parseBody(req) ?? {};

  // Honeypot: silently drop bots with a generic success.
  if (isHoneypotTripped(body)) {
    res.status(200).json({
      ok: true,
      messageAr: 'وصلنا بلاغك — هنراجعه في أقرب وقت.',
    });
    return;
  }

  const subdomain = normalizeSlug(str(body.subdomain ?? body.slug, 200));
  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'store-report-abuse',
      limit: 5,
      windowSec: 3600,
      identity: subdomain || undefined,
      messageAr: 'بلاغات كتير في وقت قصير — استنى شوية وحاول تاني.',
    }))
  ) {
    return;
  }
  // Module 1: action-bound Turnstile (abuse_report), fail-closed
  // when TURNSTILE_SECRET_KEY is configured.
  if (
    !(await enforceTurnstile(req, res, body, 'abuse_report', {
      errorCode: 'turnstile_failed',
    }))
  ) {
    return;
  }

  const categoryRaw = str(body.category, 40).toLowerCase();
  const category = (ABUSE_CATEGORIES as readonly string[]).includes(categoryRaw)
    ? categoryRaw
    : 'other';
  const details = str(body.details, 2000);
  const reporterName = str(body.reporterName ?? body.reporter_name, 120);
  const reporterEmailRaw = str(body.reporterEmail ?? body.reporter_email, 200);
  const reporterEmail = reporterEmailRaw ? normalizeEmail(reporterEmailRaw) : '';
  const reporterPhoneRaw = str(body.reporterPhone ?? body.reporter_phone, 32);
  const reporterPhone = reporterPhoneRaw ? normalizePhoneEg(reporterPhoneRaw) : '';

  const errors: Record<string, string> = {};
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(subdomain)) {
    errors.subdomain = 'رابط المتجر مش صالح.';
  }
  if (details.length < 10) {
    errors.details = 'اكتب تفاصيل المخالفة في 10 حروف على الأقل.';
  }
  if (reporterEmailRaw && !reporterEmail) {
    errors.reporterEmail = 'الإيميل مش بصيغة صحيحة.';
  }
  if (reporterPhoneRaw && !reporterPhone) {
    errors.reporterPhone = 'رقم الموبايل مش بصيغة صحيحة.';
  }
  if (Object.keys(errors).length) {
    res.status(400).json({
      ok: false, errorCode: 'validation_failed', errors,
      messageAr: Object.values(errors)[0],
    });
    return;
  }

  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }

  // The store must really exist — no spam rows for invented slugs.
  const storeRes = await supabaseRest(
    cfg,
    `tenant_stores?subdomain=eq.${encodeURIComponent(subdomain)}` +
      '&select=subdomain,brand_name,status&limit=1',
  );
  if (!storeRes.ok) {
    res.status(502).json({
      ok: false, errorCode: 'store_lookup_failed',
      messageAr: 'تعذّر التحقق من المتجر — حاول تاني بعد شوية.',
    });
    return;
  }
  const store =
    Array.isArray(storeRes.data) && storeRes.data.length
      ? (storeRes.data[0] as Record<string, unknown>)
      : null;
  if (!store) {
    res.status(404).json({
      ok: false, errorCode: 'store_not_found',
      messageAr: 'المتجر ده مش موجود.',
    });
    return;
  }

  const insert = await supabaseRest(
    cfg,
    'store_abuse_reports',
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        store_subdomain: subdomain,
        store_brand_name: str(store.brand_name, 160) || null,
        category,
        details,
        reporter_name: reporterName || null,
        reporter_email: reporterEmail || null,
        reporter_phone: reporterPhone || null,
        // Server-constructed canonical store URL — never client junk.
        page_url: getStoreUrl(subdomain),
        status: 'new',
      }),
    },
    10000,
  );
  if (!insert.ok) {
    if (isSchemaError(insert)) {
      res.status(503).json({
        ok: false, errorCode: 'abuse_reports_not_configured',
        messageAr:
          'استقبال البلاغات لسه مش مهيأ على السيرفر — كلّمنا واتساب وهنراجع المتجر فوراً.',
      });
      return;
    }
    res.status(502).json({
      ok: false, errorCode: 'report_save_failed',
      messageAr: 'حفظ البلاغ فشل — حاول تاني بعد شوية.',
    });
    return;
  }
  const row =
    Array.isArray(insert.data) && insert.data.length
      ? (insert.data[0] as Record<string, unknown>)
      : null;

  res.status(201).json({
    ok: true,
    reportId: typeof row?.id === 'string' ? row.id : null,
    messageAr: 'وصلنا بلاغك — هنراجع المتجر ونتخذ الإجراء المناسب. شكراً ليك.',
  });
}
