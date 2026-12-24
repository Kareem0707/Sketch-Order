// Sketch Order — M4 user state save (2026-12-13, Worker C).
// POST /api/user/save-state — called on favorite toggle, studio
// draft save, and profile change. Same auth + merge contract as
// /api/user/sync (verified Google credential or Supabase session;
// no empty overwrite), but returns only the merged state — the
// caller already has its stores/orders. Favorites shrink only with
// favoritesReplace:true (deliberate un-heart), and emptying the
// list additionally needs favoritesAllowEmpty:true.
//
// Body: { credential?, profile?, favorites?, drafts?,
//         favoritesReplace?, favoritesAllowEmpty? }
// 200:  { ok, email, cloudState, saved, profile, favorites, drafts,
//         warnings[] }
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { incomingStateFromBody, mergeAndSaveUserState } from '../user-sync.ts';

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
    const body = parseBody(req) ?? {};
    const user = await verifyUser(req, body);
    if (!user) {
      res.status(401).json({
        ok: false,
        errorCode: 'auth_required',
        messageAr: 'سجّل دخول بجوجل الأول عشان بياناتك تتزامن.',
      });
      return;
    }
    if (!(await enforceRateLimit(req, res, { bucket: 'user-save-state', limit: 120, windowSec: 60, identity: user.email }))) return;
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody({ email: user.email }));
      return;
    }
    const incoming = incomingStateFromBody(body);
    if (!incoming.present) {
      res.status(400).json({
        ok: false,
        errorCode: 'validation',
        messageAr: 'مفيش بيانات حالة تتحفظ (profile / favorites / drafts).',
      });
      return;
    }
    const warnings: string[] = [];
    if (incoming.droppedOversizedDrafts.length) {
      warnings.push('مسودة الاستوديو كبيرة جداً على المزامنة السحابية — محفوظة على جهازك بس.');
    }
    const saved = await mergeAndSaveUserState(cfg, user.email, incoming, {
      name: user.name,
      picture: user.picture,
    });
    if (saved.draftConflicts.length) {
      warnings.push('مسودة الاستوديو اتعدلت من تاب أو جهاز تاني — النسخة الأحدث محفوظة، وتعديلات التاب دي ما اتكتبتش فوقها.');
    }
    if (!saved.tableReady) {
      warnings.push('جدول مزامنة المستخدم لسه مش مهيأ على السيرفر — الحفظ محلي بس لحد ما المايجريشن يشتغل.');
    }
    res.status(200).json({
      ok: true,
      email: user.email,
      authSource: user.source,
      cloudState: saved.tableReady,
      saved: saved.saved,
      profile: saved.state.profile,
      favorites: saved.state.favorites,
      drafts: saved.state.drafts,
      draftConflicts: saved.draftConflicts,
      serverUpdatedAt: saved.serverUpdatedAt,
      warnings,
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة أثناء الحفظ السحابي — بياناتك المحلية سليمة، حاول تاني.',
    });
  }
}
