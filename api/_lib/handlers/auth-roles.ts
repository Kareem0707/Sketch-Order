// Sketch Order — account roles for the navbar dropdown, with
// SSO self-heal (Worker D Module 2, 2026-12-23).
//   GET /api/auth/roles   (credentials: 'include', optional
//                          Google proof in Authorization Bearer /
//                          x-google-credential (GIS id_token) or
//                          x-supabase-access-token (Supabase
//                          Google session))
//        -> 200 { ok:true, isAdmin, isPartner, minted? }
//           (always 200 for same-origin GET, incl. anon)
//
// Self-heal: a verified owner Google token + no live admin
// cookie mints the HttpOnly sketch_admin_session cookie right
// here (auth_method=google_sso) — the owner never needs the
// secret gate just because the 4h cookie lapsed. A verified
// NON-owner token clears any stale admin cookie. Cookie-only
// callers (no token) get the plain cookie answer and nothing is
// minted or cleared. The owner email is never returned.
//
// isPartner: active promo row partner_email canonical match for
// the verified identity (admin-sso-bridge.ts). Any DB failure
// answers false; this handler never 500s on the partner lookup.
import {
  header,
  isSameOrigin,
  verifyGoogleIdToken,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  applySsoBridge,
  isActivePartnerEmail,
  resolveSsoIdentity,
} from '../admin-sso-bridge.ts';
import {
  partnerSessionCookieValue,
  verifyPartnerSessionToken,
} from '../coupon-analytics.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';
import { checkDurableRateLimit } from '../durable-rate-limit.ts';
import { adminSessionClearCookieHeaders } from '../admin-session.ts';
import { trustedClientIp } from '../rate-limit.ts';

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  // Per-caller auth state: never cached anywhere.
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vary', 'Authorization, Cookie');
  if (!isSameOrigin(req)) {
    res.status(403).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'cross_origin',
      messageAr: 'طلب من مصدر غير مسموح.',
    });
    return;
  }
  if (req.method !== 'GET') {
    res.status(405).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }

  let isAdmin = false;
  let isPartner = false;
  let minted = false;
  try {
    // A cookie alone NEVER makes the current Google profile admin.
    // It may be stale from the owner on a shared browser after an
    // account switch (the screenshot bug). Admin visibility/data
    // identity must be re-proven by the verified owner Google token
    // below; cookie-only callers get isAdmin:false here.
    const profileHint = header(req, 'x-profile-email').trim().toLowerCase();

    // Proof 2: a cryptographically verified Google identity
    // (GIS id_token or Supabase Google access token). Token
    // verification is rate-limited per IP so forged-token
    // hammering cannot amplify JWKS/getUser calls; over the
    // limit the cookie answer above still stands, no mint.
    // 0 anon polling cost: without a presented identity token
    // there is nothing to verify or mint — skip the durable
    // rate-limit write entirely (cookie answer already stands).
    const hasIdentityToken = Boolean(
      header(req, 'authorization').trim() ||
        header(req, 'x-google-credential').trim() ||
        header(req, 'x-supabase-access-token').trim() ||
        header(req, 'x-partner-google-credential').trim(),
    );
    const rate = hasIdentityToken
      ? await checkDurableRateLimit(
          `auth-roles:ip:${trustedClientIp(req)}`,
          60,
          15 * 60,
        ).catch(() => null)
      : null;
    let verifiedIdentity = false;
    if (rate?.allowed) {
      const identity = await resolveSsoIdentity(req, null).catch(() => null);
      if (identity) {
        verifiedIdentity = true;
        const bridge = await applySsoBridge(req, res, identity).catch(
          () => null,
        );
        if (bridge) {
          isAdmin = bridge.isAdmin;
          isPartner = bridge.isPartner;
          minted = bridge.minted;
        }
      }
    }
    // Partner identity is fully separate from platform/admin Google:
    // a valid partner PIN cookie or partner-only Google proof grants
    // ONLY the partner row, instantly, and never touches admin state.
    if (!isPartner) {
      const claims = verifyPartnerSessionToken(partnerSessionCookieValue(req));
      let partnerEmail = claims?.email ? canonicalizeEmail(claims.email) : '';
      if (!partnerEmail) {
        const pc = header(req, 'x-partner-google-credential').trim();
        if (pc && rate?.allowed) {
          const verified = await verifyGoogleIdToken(pc).catch(() => null);
          partnerEmail = verified ? canonicalizeEmail(verified.email) : '';
        }
      }
      if (partnerEmail) {
        isPartner = await isActivePartnerEmail(partnerEmail).catch(() => false);
      }
    }
    // Signed-in profile without a verified OWNER identity: kill any
    // stale admin cookie so /secret-admin and admin APIs cannot be
    // inherited by another Google account on this browser.
    if (profileHint && !isAdmin) {
      res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
    }
    void verifiedIdentity;
  } catch {
    // Fail closed with the anon shape, never a 500: the dropdown
    // simply shows no extra rows.
    isAdmin = false;
    isPartner = false;
    minted = false;
  }

  res.status(200).json({ ok: true, isAdmin, isPartner, minted });
}
