// Sketch Order — account roles for the navbar dropdown.
//   GET /api/auth/roles   (credentials: 'include',
//                          optional Authorization: Bearer <Google ID token>)
//        -> 200 { ok:true, isAdmin, isPartner }   (always, incl. anon)
//
// This endpoint answers ONLY "which extra dropdown rows may this
// caller see" — it grants nothing. The admin panel and every
// /api/admin/* route still require the HttpOnly admin cookie
// server-side; the partner portal must do its own server check.
//
// isAdmin is true only when one of these proofs verifies:
//   1. the HttpOnly `sketch_admin_session` cookie, via
//      verifyAdminRequest() (api/_lib/auth-verify.ts: HMAC + 4h
//      expiry + live session_version), or
//   2. a Google ID token in the Authorization Bearer header whose
//      RS256 signature / iss / aud / exp / email_verified verify
//      against Google's JWKS (verifyGoogleIdToken in
//      api/_lib/server.ts — auth-verify.ts is cookie-only by
//      design, the JWKS verifier lives there) AND whose canonical
//      email equals the canonical ADMIN_OWNER_EMAIL env value.
// A bare email, an unverified JWT payload, or a Supabase session
// token never counts. The owner email is never returned.
//
// isPartner is true only when the same verified Google email
// canonically matches partner_email on an ACTIVE promo-code row.
// The real table is admin_promo_codes (there is no promo_codes
// table today); both names are probed so the row lights up
// whichever table the partner SQL lands the column on. Pre-SQL
// (column/table absent) or on any DB error the answer is simply
// false — this handler never 500s on the partner lookup.
import {
  header,
  isSameOrigin,
  supabaseRest,
  supabaseServiceConfig,
  verifyGoogleIdToken,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { adminOwnerEmail } from '../admin-owner.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';

/** Promo tables probed for partner_email, real table first. */
const PARTNER_TABLES = ['admin_promo_codes', 'promo_codes'] as const;

const escapeIlike = (value: string): string =>
  value.replace(/[%_\\]/g, (c) => `\\${c}`);

/**
 * True when an active row in `table` carries this partner email.
 * Matches raw + canonical spellings (Gmail dots/plus aliases),
 * then re-checks the returned row canonically so an ilike pattern
 * can never widen the match. Any failure (missing table/column
 * pre-SQL, DB down) answers false.
 */
async function tableHasActivePartner(
  cfg: SupabaseConfig,
  table: string,
  rawEmail: string,
  canonicalEmail: string,
): Promise<boolean> {
  try {
    const variants = [...new Set([rawEmail, canonicalEmail])];
    const or = variants
      .map((v) => `partner_email.ilike.${encodeURIComponent(escapeIlike(v))}`)
      .join(',');
    const res = await supabaseRest(
      cfg,
      `${table}?select=partner_email&is_active=eq.true&or=(${or})&limit=5`,
      {},
      5000,
    );
    if (!res.ok || !Array.isArray(res.data)) return false;
    return (res.data as Record<string, unknown>[]).some(
      (row) =>
        typeof row?.partner_email === 'string' &&
        canonicalizeEmail(row.partner_email) === canonicalEmail,
    );
  } catch {
    return false;
  }
}

async function isActivePartnerEmail(verifiedEmail: string): Promise<boolean> {
  const canonicalEmail = canonicalizeEmail(verifiedEmail);
  if (!canonicalEmail) return false;
  const cfg = supabaseServiceConfig();
  if (!cfg) return false;
  const rawEmail = verifiedEmail.trim().toLowerCase();
  const results = await Promise.all(
    PARTNER_TABLES.map((table) =>
      tableHasActivePartner(cfg, table, rawEmail, canonicalEmail),
    ),
  );
  return results.some(Boolean);
}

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
  try {
    // Proof 1: the HttpOnly admin session cookie.
    const cookieAuth = await verifyAdminRequest(req).catch(() => null);
    if (cookieAuth?.ok) isAdmin = true;

    // Proof 2: a cryptographically verified Google ID token.
    const authorization = header(req, 'authorization');
    const bearer = /^Bearer\s+(\S+)$/i.exec(authorization.trim())?.[1] ?? '';
    if (bearer && bearer.length <= 4000) {
      const verified = await verifyGoogleIdToken(bearer).catch(() => null);
      if (verified?.email) {
        const ownerCanonical = canonicalizeEmail(adminOwnerEmail());
        if (
          ownerCanonical &&
          canonicalizeEmail(verified.email) === ownerCanonical
        ) {
          isAdmin = true;
        }
        isPartner = await isActivePartnerEmail(verified.email).catch(
          () => false,
        );
      }
    }
  } catch {
    // Fail closed with the anon shape, never a 500: the dropdown
    // simply shows no extra rows.
    isAdmin = false;
    isPartner = false;
  }

  res.status(200).json({ ok: true, isAdmin, isPartner });
}
