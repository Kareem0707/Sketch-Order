// Sketch Order — Stage 4 L7 portal owner store reads.
//   POST /api/portal/stores
//   { action: 'list' }                 -> { ok, email, stores: [row] }
//   { action: 'bySlug', subdomain }    -> { ok, email, store: row|null }
//   Authorization: Bearer <Supabase session> (or Google credential)
//   — verified server-side via verifyUser; a bare email in the
//   body is NEVER trusted and never read.
//
// Why: owner_email/owner_phone must never be readable by an
// anonymous/public client. The portal used to fall through to a
// base-table tenant_stores select asking for those columns when
// no session existed (401 noise post-revoke, PII enumeration
// pre-revoke). Now the owner match happens here, server-side,
// against the verified JWT email (raw + canonical Gmail alias +
// owner_canonical_email, same rule as loadTenantStoresByOwnerEmail
// / DB-15), and only the verified owner's own rows — owner PII
// included, it is theirs — cross the wire. A bySlug for someone
// else's store answers store:null, indistinguishable from a
// missing slug (no existence oracle).
//
// The client keeps the authenticated owner_tenant_stores view
// (RLS own rows) as fallback for admin support entry and local
// dev without this API; mutations are unchanged (merchant
// Supabase session + RLS + CAS in storePersistence).
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseRestAllPages,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';

// Same allowlist the client owner reads select
// (tenantStoreReads TENANT_STORE_OWNER_COLUMNS) — never select=*,
// so a future private column cannot leak by default.
const OWNER_COLUMNS =
  'tenant_id,subdomain,brand_name,owner_name,plan_tier,status,template_id,' +
  'store_config,created_at,sales_total,orders_count,custom_domain,' +
  'vercel_status,payment_settings_json,shipping_rates_json,is_live,' +
  'approved_at,updated_at,owner_email,owner_phone,rejection_reason,plan_id';
// Pre-migration subset (missing-column retry), owner fields kept.
const OWNER_CORE_COLUMNS =
  'tenant_id,subdomain,brand_name,owner_name,plan_tier,status,template_id,' +
  'store_config,created_at,sales_total,orders_count,custom_domain,' +
  'vercel_status,owner_email,owner_phone';

const escapeIlike = (value: string): string =>
  value.replace(/[%_\\]/g, (c) => `\\${c}`);

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  const body = parseBody(req) ?? {};
  const action = str(body.action, 20);
  const subdomain = str(body.subdomain, 80).trim().toLowerCase();
  if (action !== 'list' && action !== 'bySlug' && action !== 'orders') {
    res.status(400).json({ ok: false, errorCode: 'validation', messageAr: 'بيانات الطلب مش سليمة.' });
    return;
  }
  if ((action === 'bySlug' || action === 'orders') && !/^[a-z0-9][a-z0-9-]{0,79}$/.test(subdomain)) {
    res.status(400).json({ ok: false, errorCode: 'validation', messageAr: 'بيانات الطلب مش سليمة.' });
    return;
  }

  const user = await verifyUser(req, body);
  if (!user) {
    res.status(401).json({
      ok: false,
      errorCode: 'auth_required',
      messageAr: 'سجّل دخولك بحساب صاحب المتجر الأول.',
    });
    return;
  }
  if (!(await enforceRateLimit(req, res, { bucket: 'portal-stores', limit: 60, windowSec: 60, identity: user.email }))) return;
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }

  const email = user.email.trim().toLowerCase();
  const canonical = canonicalizeEmail(email) || email;
  // Owner match server-side only: raw spelling, canonical Gmail
  // alias, and the canonical column (DB-15). LIKE wildcards in
  // the verified address are escaped so it can never widen.
  const ownerOr =
    `or=(owner_email.ilike.${encodeURIComponent(escapeIlike(email))},` +
    `owner_email.ilike.${encodeURIComponent(escapeIlike(canonical))},` +
    `owner_canonical_email.eq.${encodeURIComponent(canonical)})`;
  const slugFilter =
    action === 'bySlug' || action === 'orders'
      ? `&subdomain=eq.${encodeURIComponent(subdomain)}`
      : '';

  const read = async (columns: string, withCanonicalColumn: boolean) =>
    supabaseRestAllPages(
      cfg,
      `tenant_stores?select=${columns}&${
        withCanonicalColumn
          ? ownerOr
          : `or=(owner_email.ilike.${encodeURIComponent(escapeIlike(email))},owner_email.ilike.${encodeURIComponent(escapeIlike(canonical))})`
      }${slugFilter}`,
      { order: 'created_at.desc,tenant_id.desc', pageSize: 200 },
    );

  let result = await read(OWNER_COLUMNS, true);
  if (!result.complete && result.rows.length === 0) {
    // Pre-migration schema (missing column / canonical column):
    // one core-columns retry without the canonical filter.
    const retry = await read(OWNER_CORE_COLUMNS, false);
    if (retry.complete || retry.rows.length > 0) result = retry;
  }
  if (!result.complete && result.rows.length === 0) {
    res.status(502).json({
      ok: false,
      errorCode: 'store_read_failed',
      messageAr: 'تعذّر تحميل متاجرك دلوقتي — جرّب تاني بعد شوية.',
    });
    return;
  }

  // Defense in depth: re-check every row against the verified
  // identity before it leaves the server, whatever the query did.
  const rows = result.rows.filter((row) => {
    const owner = str(row.owner_email, 200).trim().toLowerCase();
    return (
      owner === email ||
      (owner !== '' && canonicalizeEmail(owner) === canonical)
    );
  });

  if (action === 'bySlug') {
    res.status(200).json({ ok: true, email, store: rows[0] ?? null });
    return;
  }
  if (action === 'orders') {
    // Owner-verified orders read (2027-01-02): direct tenant_orders
    // RLS reads broke for the owner while the portal store itself
    // loaded, showing "session expired". Ownership is proven above
    // (rows[0] is this verified owner's store); a non-owner slug
    // answers the same empty list as a missing one (no oracle).
    if (!rows[0]) {
      res.status(200).json({ ok: true, email, orders: [] });
      return;
    }
    const ordersRead = await supabaseRestAllPages(
      cfg,
      `tenant_orders?select=*&tenant_subdomain=eq.${encodeURIComponent(subdomain)}`,
      { order: 'created_at.desc,id.desc', pageSize: 200 },
    );
    if (!ordersRead.complete && ordersRead.rows.length === 0) {
      res.status(502).json({
        ok: false,
        errorCode: 'orders_read_failed',
        messageAr: 'تعذّر تحميل طلبات متجرك دلوقتي — جرّب تاني بعد شوية.',
      });
      return;
    }
    res.status(200).json({ ok: true, email, orders: ordersRead.rows });
    return;
  }
  res.status(200).json({ ok: true, email, stores: rows });
}
