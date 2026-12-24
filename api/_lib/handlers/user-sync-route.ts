// Sketch Order — M4 user cloud sync (2026-12-13, Worker C).
// POST /api/user/sync — called on Google sign-in (GIS credential or
// Supabase session Bearer; a bare email is never trusted). Merges
// the device's local profile/favorites/studio drafts into the cloud
// user_state row (no empty overwrite — see _lib/user-state.ts) and
// returns the merged state PLUS the owner's stores + orders by
// normalized email from the canonical tables (tenant_stores /
// website_orders / admin_orders; archived rows excluded), so
// مواقعي, favorites, studio and the dashboard hydrate from one call.
//
// Body: { credential?, profile?, favorites?, drafts?,
//         favoritesReplace?, favoritesAllowEmpty? }
// 200:  { ok, email, authSource, cloudState, saved, profile,
//         favorites, drafts, stores, orders, purchasedTemplates,
//         warnings[] }  (stores/orders/purchasedTemplates deduped)
// 401:  no verifiable token/session. 503: server env missing.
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
import {
  incomingStateFromBody,
  loadOwnerStoresAndOrders,
  mergeAndSaveUserState,
} from '../user-sync.ts';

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
    if (!(await enforceRateLimit(req, res, { bucket: 'user-sync', limit: 60, windowSec: 60, identity: user.email }))) return;
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody({ email: user.email }));
      return;
    }

    const incoming = incomingStateFromBody(body);
    const warnings: string[] = [];
    if (incoming.droppedOversizedDrafts.length) {
      warnings.push('مسودة الاستوديو كبيرة جداً على المزامنة السحابية — محفوظة على جهازك بس.');
    }
    const [saved, owner] = await Promise.all([
      mergeAndSaveUserState(cfg, user.email, incoming, { name: user.name, picture: user.picture }),
      loadOwnerStoresAndOrders(cfg, user.email),
    ]);
    if (saved.draftConflicts.length) {
      warnings.push('مسودة الاستوديو اتعدلت من تاب أو جهاز تاني — النسخة الأحدث محفوظة، وتعديلات التاب دي ما اتكتبتش فوقها.');
    }
    if (owner.purchasedSchemaMissing) {
      warnings.push('عمود purchased_templates لسه مش مهيأ على السيرفر — القوالب المشتراة معروضة من طلباتك لحد ما المايجريشن يشتغل.');
    }
    if (!saved.tableReady) {
      warnings.push('جدول مزامنة المستخدم لسه مش مهيأ على السيرفر — متاجرك وطلباتك اتحمّلت، والمفضلة/المسودات لسه على جهازك.');
    } else if (!saved.saved) {
      warnings.push('حفظ حالة المستخدم في السحابة فشل المرة دي — بياناتك المحلية سليمة.');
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
      stores: owner.stores,
      orders: owner.orders,
      purchasedTemplates: owner.purchasedTemplates,
      warnings,
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة أثناء المزامنة — بياناتك المحلية سليمة، حاول تاني.',
    });
  }
}
