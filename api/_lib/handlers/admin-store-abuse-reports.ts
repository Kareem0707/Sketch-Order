// Sketch Order — admin abuse-report triage (Module 3, 2026-12-16).
//   GET  /api/admin/stores/abuse-reports?status=new&limit=100
//   POST /api/admin/stores/abuse-reports
//     { id, action: 'reviewed' | 'actioned' | 'dismissed',
//       resolutionNote? }
// AUTH: platform admin ONLY (the ADMIN_OWNER_EMAIL owner). Triage is
// audit-logged. Pre-SQL the GET answers an honest empty list with
// tableMissing:true (same contract as admin plan-upgrades).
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
import {
  adminAuthFailure,
  logAdminAudit,
  verifyAdminDefensive,
} from '../admin-guard.ts';

const SQL_HINT =
  'جدول بلاغات المخالفات لسه مش موجود — شغّل supabase/final-fortress-hardening.sql.';
const STATUSES = ['new', 'reviewed', 'actioned', 'dismissed'] as const;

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
  const method = (req.method ?? '').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    res.status(405).json({
      ok: false, errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }
  const actor = await verifyAdminDefensive(req);
  if (!actor) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }

  if (method === 'GET') {
    const statusRaw = str(
      Array.isArray(req.query?.status) ? req.query.status[0] : req.query?.status,
      20,
    ).toLowerCase();
    const limitRaw = Number(
      Array.isArray(req.query?.limit) ? req.query.limit[0] : req.query?.limit,
    );
    const limit =
      Number.isFinite(limitRaw) && limitRaw > 0
        ? Math.min(200, Math.floor(limitRaw))
        : 100;
    const filter = (STATUSES as readonly string[]).includes(statusRaw)
      ? `status=eq.${statusRaw}&`
      : '';
    const list = await supabaseRest(
      cfg,
      `store_abuse_reports?${filter}select=*&order=created_at.desc&limit=${limit}`,
      {},
      10000,
    );
    if (!list.ok) {
      if (isSchemaError(list)) {
        res.status(200).json({
          ok: true, reports: [], count: 0, tableMissing: true,
          warningAr: SQL_HINT,
        });
        return;
      }
      res.status(502).json({
        ok: false, errorCode: 'abuse_reports_load_failed',
        messageAr: 'تحميل البلاغات فشل — حاول تاني.',
      });
      return;
    }
    const reports = Array.isArray(list.data) ? list.data : [];
    res.status(200).json({
      ok: true, reports, count: reports.length, tableMissing: false,
    });
    return;
  }

  const body = parseBody(req) ?? {};
  const id = str(body.id, 60);
  const action = str(body.action, 20).toLowerCase();
  const resolutionNote = str(body.resolutionNote ?? body.resolution_note, 1000);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    res.status(400).json({
      ok: false, errorCode: 'invalid_report_id',
      messageAr: 'رقم البلاغ مش صالح.',
    });
    return;
  }
  if (!['reviewed', 'actioned', 'dismissed'].includes(action)) {
    res.status(400).json({
      ok: false, errorCode: 'invalid_action',
      messageAr: 'الإجراء مش معروف.',
    });
    return;
  }

  const patch = await supabaseRest(
    cfg,
    `store_abuse_reports?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        status: action,
        reviewed_by: actor,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...(resolutionNote ? { resolution_note: resolutionNote } : {}),
      }),
    },
    10000,
  );
  if (!patch.ok) {
    if (isSchemaError(patch)) {
      res.status(503).json({
        ok: false, errorCode: 'abuse_reports_not_configured',
        messageAr: SQL_HINT,
      });
      return;
    }
    res.status(502).json({
      ok: false, errorCode: 'abuse_report_triage_failed',
      messageAr: 'تحديث البلاغ فشل — حاول تاني.',
    });
    return;
  }
  const row =
    Array.isArray(patch.data) && patch.data.length
      ? (patch.data[0] as Record<string, unknown>)
      : null;
  if (!row) {
    res.status(404).json({
      ok: false, errorCode: 'report_not_found',
      messageAr: 'البلاغ ده مش موجود.',
    });
    return;
  }

  const auditLogged = await logAdminAudit(
    req,
    actor,
    'STORE_ABUSE_REPORT_TRIAGED',
    'store_abuse_report',
    id,
    `بلاغ مخالفة عن متجر ${str(row.store_subdomain, 80)} بقى «${action}»`,
    {
      reportId: id,
      storeSubdomain: str(row.store_subdomain, 80),
      category: str(row.category, 40),
      toStatus: action,
    },
  );

  res.status(200).json({
    ok: true, report: row, auditLogged,
    messageAr: 'تم تحديث حالة البلاغ.',
  });
}
