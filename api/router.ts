// Single serverless entry for ALL /api/* routes (Vercel Hobby caps
// deployments at 12 functions; 18 route files failed the deploy).
// vercel.json rewrites /api/(.*) -> /api/router?__path=$1, preserving
// method/body/headers and the original query string. Handlers live in
// api/_lib/handlers/* (underscore dir = never a function itself).
import type { ApiRequest, ApiResponse } from './_lib/server.ts';
import adminChangePassword from './_lib/handlers/admin-change-password.ts';
import adminLogin from './_lib/handlers/admin-login.ts';
import adminOrders from './_lib/handlers/admin-orders.ts';
import adminPlanUpgrades from './_lib/handlers/admin-plan-upgrades.ts';
import adminSettings from './_lib/handlers/admin-settings.ts';
import adminTestEmail from './_lib/handlers/admin-test-email.ts';
import adminSupportConversations from './_lib/handlers/admin-support-conversations.ts';
import adminSupportReply from './_lib/handlers/admin-support-reply.ts';
import customQuoteInquiry from './_lib/handlers/custom-quote-inquiry.ts';
import health from './_lib/handlers/health.ts';
import notifyAdminOrder from './_lib/handlers/notify-admin-order.ts';
import ordersResend from './_lib/handlers/orders-resend.ts';
import ordersSubmit from './_lib/handlers/orders-submit.ts';
import ordersTrack from './_lib/handlers/orders-track.ts';
import planUpgradeSubmit from './_lib/handlers/plan-upgrade-submit.ts';
import referral from './_lib/handlers/referral.ts';
import supportMessages from './_lib/handlers/support-messages.ts';
import supportSend from './_lib/handlers/support-send.ts';
import supportUpload from './_lib/handlers/support-upload.ts';
import userSaveState from './_lib/handlers/user-save-state.ts';
import userSync from './_lib/handlers/user-sync-route.ts';

type Handler = (req: ApiRequest, res: ApiResponse) => Promise<void>;

export const ROUTES: Record<string, Handler> = {
  'admin/change-password': adminChangePassword,
  'admin/login': adminLogin,
  'admin/orders': adminOrders,
  'admin/plan-upgrades': adminPlanUpgrades,
  'admin/settings': adminSettings,
  'admin/test-email': adminTestEmail,
  'admin/support/conversations': adminSupportConversations,
  'admin/support/reply': adminSupportReply,
  'custom-quote-inquiry': customQuoteInquiry,
  health,
  'notify-admin-order': notifyAdminOrder,
  'orders/resend': ordersResend,
  'orders/submit': ordersSubmit,
  'orders/track': ordersTrack,
  'plan-upgrade/submit': planUpgradeSubmit,
  referral,
  'support/messages': supportMessages,
  'support/send': supportSend,
  'support/upload': supportUpload,
  'user/save-state': userSaveState,
  'user/sync': userSync,
};

export function routePathOf(req: ApiRequest & { url?: string }): string {
  const fromQuery = req.query?.__path;
  let raw = Array.isArray(fromQuery) ? fromQuery[0] ?? '' : fromQuery ?? '';
  if (!raw && req.url) {
    try {
      const u = new URL(req.url, 'http://localhost');
      raw = u.searchParams.get('__path') ?? u.pathname.replace(/^\/api\//, '');
      // Backfill query for handlers (track/messages/conversations)
      // when the platform only populated req.url.
      if (!req.query || Object.keys(req.query).length === 0) {
        req.query = Object.fromEntries(u.searchParams.entries());
      }
    } catch { /* keep raw empty -> 404 */ }
  }
  return raw.replace(/^\/+|\/+$/g, '').replace(/\.ts$/, '');
}

export default async function handler(
  req: ApiRequest & { url?: string },
  res: ApiResponse,
): Promise<void> {
  const path = routePathOf(req);
  const target = ROUTES[path];
  if (!target) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.status(404).json({
      ok: false,
      errorCode: 'route_not_found',
      messageAr: 'المسار المطلوب غير موجود.',
      path,
    });
    return;
  }
  if (req.query) delete req.query.__path;
  await target(req, res);
}
