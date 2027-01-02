// Single serverless entry for ALL /api/* routes (Vercel Hobby caps
// deployments at 12 functions; 18 route files failed the deploy).
// vercel.json rewrites /api/(.*) -> /api/router?__path=$1, preserving
// method/body/headers and the original query string. Handlers live in
// api/_lib/handlers/* (underscore dir = never a function itself).
import type { ApiRequest, ApiResponse } from './_lib/server.ts';
import adminChangePassword from './_lib/handlers/admin-change-password.ts';
import authRoles from './_lib/handlers/auth-roles.ts';
import authExchangeSession from './_lib/handlers/auth-exchange-session.ts';
import { analyticsHandler, upsertHandler, payoutHandler, uploadPayoutReferenceHandler } from './_lib/handlers/admin-coupons.ts';
import partnerDashboard, { pinLoginHandler, partnerLogoutHandler } from './_lib/handlers/partner-dashboard.ts';
import adminLogin from './_lib/handlers/admin-login.ts';
import adminLogout from './_lib/handlers/admin-logout.ts';
import adminSession from './_lib/handlers/admin-session.ts';
import adminData from './_lib/handlers/admin-data.ts';
import adminOrders from './_lib/handlers/admin-orders.ts';
import adminPlanUpgrades from './_lib/handlers/admin-plan-upgrades.ts';
import adminSettings from './_lib/handlers/admin-settings.ts';
import adminTestEmail from './_lib/handlers/admin-test-email.ts';
import adminSupportConversations from './_lib/handlers/admin-support-conversations.ts';
import adminSupportReply from './_lib/handlers/admin-support-reply.ts';
import adminStoreAbuseReports from './_lib/handlers/admin-store-abuse-reports.ts';
import adminStoreKillSwitch from './_lib/handlers/admin-store-kill-switch.ts';
import brandPreviewAnalyzeNiche from './_lib/handlers/brand-preview-analyze-niche.ts';
import { customNicheMediaHandler } from './_lib/custom-niche-media.ts';
import brandPreviewUpload from './_lib/handlers/brand-preview-upload.ts';
import cronMaintenance from './_lib/handlers/cron-maintenance.ts';
import customQuoteInquiry from './_lib/handlers/custom-quote-inquiry.ts';
import health from './_lib/handlers/health.ts';
import merchantOrderStatus from './_lib/handlers/merchant-order-status.ts';
import notifyAdminOrder from './_lib/handlers/notify-admin-order.ts';
import ordersResend from './_lib/handlers/orders-resend.ts';
import ordersSubmit from './_lib/handlers/orders-submit.ts';
import ordersTrack from './_lib/handlers/orders-track.ts';
import ordersUploadReceipt from './_lib/handlers/orders-upload-receipt.ts';
import planUpgradeSubmit from './_lib/handlers/plan-upgrade-submit.ts';
import portalStores from './_lib/handlers/portal-stores.ts';
import platformPaymentSettings from './_lib/handlers/platform-payment-settings.ts';
import platformPricing from './_lib/handlers/platform-pricing.ts';
import platformTemplateCatalog from './_lib/handlers/platform-template-catalog.ts';
import referral from './_lib/handlers/referral.ts';
import sanitizeLookup from './_lib/handlers/sanitize-lookup.ts';
import storeCheckout from './_lib/handlers/store-checkout.ts';
import supportMessages from './_lib/handlers/support-messages.ts';
import supportSend from './_lib/handlers/support-send.ts';
import storeReportAbuse from './_lib/handlers/store-report-abuse.ts';
import supportUpload from './_lib/handlers/support-upload.ts';
import telemetry from './_lib/handlers/telemetry.ts';
import sitemap from './_lib/handlers/sitemap.ts';
import robots from './_lib/handlers/robots.ts';
import storeOg from './_lib/handlers/store-og.ts';
import templateLike from './_lib/handlers/template-like.ts';
import userSaveState from './_lib/handlers/user-save-state.ts';
import userSync from './_lib/handlers/user-sync-route.ts';
import { transitionSiteOrigins } from './_lib/siteUrl.ts';
import {
  adminRevokeAllHandler, emergencyFreezeHandler, merchantRevokeAllHandler,
  partnerRevokeAllHandler, stepUpChallengeHandler, stepUpVerifyHandler,
} from './_lib/handlers/security.ts';
import {
  deviceBindHandler, merchantExchangeHandler, merchantLogoutHandler,
  merchantRefreshHandler, passkeyAuthOptionsHandler, passkeyAuthVerifyHandler,
  passkeyRegisterOptionsHandler, passkeyRegisterVerifyHandler, securityPostureHandler,
} from './_lib/handlers/security-part3.ts';

type Handler = (req: ApiRequest, res: ApiResponse) => Promise<void>;

export const ROUTES: Record<string, Handler> = {
  'admin/change-password': adminChangePassword,
  'auth/roles': authRoles,
  'auth/exchange-session': authExchangeSession,
  'admin/coupons/analytics': analyticsHandler,
  'admin/coupons/upsert': upsertHandler,
  'admin/coupons/payout': payoutHandler,
  'admin/coupons/upload-payout-reference': uploadPayoutReferenceHandler,
  'partner/dashboard': partnerDashboard,
  'partner/pin-login': pinLoginHandler,
  'partner/logout': partnerLogoutHandler,
  'auth/step-up/challenge': stepUpChallengeHandler,
  'auth/step-up/verify': stepUpVerifyHandler,
  'auth/emergency-freeze': emergencyFreezeHandler,
  'admin/sessions/revoke-all': adminRevokeAllHandler,
  'partner/sessions/revoke-all': partnerRevokeAllHandler,
  'merchant/sessions/revoke-all': merchantRevokeAllHandler,
  'auth/device/bind': deviceBindHandler,
  'merchant/session/exchange': merchantExchangeHandler,
  'merchant/session/refresh': merchantRefreshHandler,
  'merchant/session/logout': merchantLogoutHandler,
  'auth/passkey/register/options': passkeyRegisterOptionsHandler,
  'auth/passkey/register/verify': passkeyRegisterVerifyHandler,
  'auth/passkey/auth/options': passkeyAuthOptionsHandler,
  'auth/passkey/auth/verify': passkeyAuthVerifyHandler,
  'security/posture': securityPostureHandler,
  'admin/login': adminLogin,
  'admin/logout': adminLogout,
  'admin/session': adminSession,
  'admin/data': adminData,
  'admin/orders': adminOrders,
  'admin/plan-upgrades': adminPlanUpgrades,
  'admin/settings': adminSettings,
  'admin/test-email': adminTestEmail,
  'admin/support/conversations': adminSupportConversations,
  'admin/support/reply': adminSupportReply,
  'admin/stores/kill-switch': adminStoreKillSwitch,
  'admin/stores/abuse-reports': adminStoreAbuseReports,
  'brand-preview/analyze-niche': brandPreviewAnalyzeNiche,
  'brand-preview/custom-niche-media': customNicheMediaHandler,
  'brand-preview/upload': brandPreviewUpload,
  'cron/maintenance': cronMaintenance,
  'custom-quote-inquiry': customQuoteInquiry,
  health,
  // Stage 3 M3: /sitemap.xml + /robots.txt rewrite here with
  // __route=sitemap|robots (also reachable as /api/sitemap).
  sitemap,
  robots,
  // Pre-launch OG: /store/:slug rewrites here ONLY for link-preview
  // crawler User-Agents (vercel.json `has` header condition, before
  // the SPA /store/:slug rewrite); humans never reach this route.
  // Also reachable as /api/store-og?slug=… for diagnostics.
  'store-og': storeOg,
  'merchant/order-status': merchantOrderStatus,
  'notify-admin-order': notifyAdminOrder,
  'orders/resend': ordersResend,
  'orders/submit': ordersSubmit,
  'orders/track': ordersTrack,
  'orders/upload-receipt': ordersUploadReceipt,
  'plan-upgrade/submit': planUpgradeSubmit,
  'portal/stores': portalStores,
  'platform/payment-settings': platformPaymentSettings,
  'platform/pricing': platformPricing,
  'platform/template-catalog': platformTemplateCatalog,
  referral,
  'sanitize-lookup': sanitizeLookup,
  'store/checkout': storeCheckout,
  'stores/report-abuse': storeReportAbuse,
  'support/messages': supportMessages,
  'support/send': supportSend,
  'support/upload': supportUpload,
  telemetry,
  'template-like': templateLike,
  'user/save-state': userSaveState,
  'user/sync': userSync,
};

export function routePathOf(req: ApiRequest & { url?: string }): string {
  // Stage 3 M3: /sitemap.xml + /robots.txt arrive as __route=…;
  // every /api/* route arrives as __path=… (vercel.json rewrites).
  const fromRoute = req.query?.__route;
  const routeRaw = Array.isArray(fromRoute) ? fromRoute[0] ?? '' : fromRoute ?? '';
  if (routeRaw) return routeRaw.replace(/^\/+|\/+$/g, '').toLowerCase();
  const fromQuery = req.query?.__path;
  let raw = Array.isArray(fromQuery) ? fromQuery[0] ?? '' : fromQuery ?? '';
  if (!raw && req.url) {
    try {
      const u = new URL(req.url, 'http://localhost');
      raw =
        u.searchParams.get('__route') ??
        u.searchParams.get('__path') ??
        u.pathname.replace(/^\/api\//, '');
      // Backfill query for handlers (track/messages/conversations)
      // when the platform only populated req.url.
      if (!req.query || Object.keys(req.query).length === 0) {
        req.query = Object.fromEntries(u.searchParams.entries());
      }
    } catch { /* keep raw empty -> 404 */ }
  }
  return raw.replace(/^\/+|\/+$/g, '').replace(/\.ts$/, '');
}

// WAVE 3 (SEC23): CORS allowlist — never '*'. Production origins
// only; localhost (any port) is honoured outside production so
// local dev keeps working. Same-origin requests need no CORS
// headers at all; these exist for the www/apex pair and dev.
// Configured origin pair + pre-cutover default pair (siteUrl.ts),
// so the domain flip never breaks the apex/www credentialed pair.
const CORS_ORIGINS = new Set(transitionSiteOrigins());

function corsOrigin(req: ApiRequest): string | null {
  const raw = req.headers.origin;
  const origin = (Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '')).trim();
  if (!origin) return null;
  if (CORS_ORIGINS.has(origin)) return origin;
  const e = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env ?? {};
  const isProd = e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production';
  if (!isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return origin;
  }
  return null;
}

export default async function handler(
  req: ApiRequest & { url?: string },
  res: ApiResponse,
): Promise<void> {
  // Default: every API response is private/dynamic — no-store.
  // The ONLY exceptions are the identical-for-every-caller public
  // GETs in api/_lib/cache-headers.ts (sitemap, robots,
  // platform/payment-settings, store-og), whose handlers override
  // this header (and the vercel.json /api/(.*) no-store default —
  // function headers win over vercel.json on Vercel, proven live;
  // see cache-headers.ts). Auth/admin/checkout/Turnstile/support/
  // tracking/personalized routes never override it.
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const path = routePathOf(req);
  // Public SEO documents (sitemap/robots/store-og) are crawler /
  // navigation fetches, never XHR: no CORS grant is issued for them
  // at all, so their responses do not depend on Origin and must not
  // carry `Vary: Origin` — that only fragments the shared cache into
  // one variant per Origin value (absent vs each allowed origin) for
  // a body that is byte-identical for every caller. store-og sets
  // its own `Vary: User-Agent` (the /store/:slug representation is
  // UA-conditional); sitemap/robots send no Vary. OPTIONS to these
  // routes falls through to the handler's 405 (Allow: GET, HEAD).
  // platform/payment-settings is NOT in this set: it is fetched by
  // the SPA across the apex/www pair, so it keeps credentialed CORS
  // + Vary: Origin.
  const isPublicSeoRoute =
    path === 'sitemap' || path === 'robots' || path === 'store-og';
  // F4: Vary: Origin on every other api response (allowed, rejected,
  // preflight, 404, handler) — the response depends on Origin even
  // when no CORS grant is issued, and caches must key on it.
  if (!isPublicSeoRoute) res.setHeader('Vary', 'Origin');
  const origin = isPublicSeoRoute ? null : corsOrigin(req);
  // ATOM08: an Origin header that is present but untrusted is a
  // hard 403 with NO ACAO grant (not merely a missing grant on a
  // processed request) — cross-site callers learn nothing and no
  // state-changing handler runs. No Origin at all (curl, cron,
  // same-origin GET) is not a CORS request and proceeds to the
  // handler's own same-origin/CSRF guard.
  const rawOrigin = req.headers.origin;
  const presentedOrigin = (Array.isArray(rawOrigin) ? (rawOrigin[0] ?? '') : (rawOrigin ?? '')).trim();
  if (!isPublicSeoRoute && presentedOrigin && !origin) {
    res.status(403).json({
      ok: false,
      errorCode: 'cross_origin',
      messageAr: 'طلب من مصدر غير مسموح.',
    });
    return;
  }
  // Payload cap (413) before any handler work: the largest legit
  // body is a base64 receipt (~3.3MB chars); 4MB leaves headroom
  // under Vercel's platform cap and answers structured Arabic
  // instead of a raw platform error. Chunked bodies without a
  // Content-Length are still bounded by the platform + per-field
  // caps in handlers.
  const contentLength = Number(
    Array.isArray(req.headers['content-length'])
      ? req.headers['content-length'][0]
      : req.headers['content-length'],
  );
  if (Number.isFinite(contentLength) && contentLength > 4_000_000) {
    res.status(413).json({
      ok: false,
      errorCode: 'payload_too_large',
      messageAr: 'حجم البيانات كبير زيادة — صغّر المرفقات وحاول تاني.',
    });
    return;
  }
  // Source maps are never served (vercel.json rewrites *.map
  // here): explicit 403, no map body, no existence signal.
  if (path === '__sourcemap_blocked') {
    res.status(403).json({
      ok: false,
      errorCode: 'forbidden',
      messageAr: 'المسار ده مش متاح.',
    });
    return;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    // Stage 1 M5: admin auth rides the HttpOnly cookie, so the
    // apex/www pair needs credentialed CORS (exact origin above,
    // never '*'). x-admin-session is gone with the header proof.
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-google-credential, x-supabase-access-token, x-turnstile-token, x-step-up-token, x-device-proof, x-client-env',
    );
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After',
    );
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (!isPublicSeoRoute && (req.method ?? '').toUpperCase() === 'OPTIONS') {
    res.status(origin ? 204 : 403).json(
      origin ? {} : { ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' },
    );
    return;
  }
  const target = ROUTES[path];
  if (!target) {
    res.status(404).json({
      ok: false,
      errorCode: 'route_not_found',
      messageAr: 'المسار المطلوب غير موجود.',
    });
    return;
  }
  if (req.query) {
    delete req.query.__path;
    delete req.query.__route;
  }
  try {
    await target(req, res);
  } catch (err) {
    // SEC13: last-resort safe error — internals stay in server logs.
    try {
      console.error(
        `[api ${path}] unhandled ${err instanceof Error ? err.message.slice(0, 300) : 'unknown'}`,
      );
    } catch { /* logging never breaks the response */ }
    res.status(500).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر — حاول تاني بعد شوية.',
    });
  }
}
