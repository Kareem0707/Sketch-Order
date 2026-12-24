// Sketch Order — order tracking (M5; WAVE 3 FLOW18/SEC16 hardening).
// GET /api/orders/track?code=SK-XXXXXX&verify=<email|phone>
// GET /api/orders/track?q=<code + email/phone pasted together>
// A bare code, slug, email or phone is NEVER enough (enumeration):
// tracking requires the order code PLUS a second factor matching
// the order (customer email or Egyptian WhatsApp), OR a verified
// JWT/Google identity whose email owns the order(s). The answer is
// ONE redacted summary (status/timeline/store link/masked contact
// hints — no amount, payment, receipt or admin data), rate limited
// to 15 requests / 10 minutes per IP. Mismatch and not-found are
// indistinguishable. Archived orders are excluded.
//
// 200 { ok, order, orders:[order] } · 400 second factor missing ·
// 404 no match · 429 rate limited · 503 env missing
import {
  envNotConfiguredBody,
  fetchRowsByEmail,
  isSameOrigin,
  str,
  supabaseRest,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import {
  asciiDigits,
  normalizeEmail,
  normalizeOrderCode,
  normalizePhoneEg,
  normalizeSlug,
} from '../normalize.ts';
import {
  isCustomerVisible,
  sanitizedOrder,
  type SanitizedOrder,
} from '../order-view.ts';

export type TrackQuery =
  | { kind: 'code'; value: string }
  | { kind: 'slug'; value: string }
  | { kind: 'email'; value: string }
  | { kind: 'phone'; value: string };

/**
 * Sanitize a raw tracking query. Order matters: an explicit SK code
 * (even inside a pasted URL) wins, then email, then phone, then a
 * store slug/URL. Leading '#', surrounding text and URL wrappers are
 * stripped. Null = nothing recognizable.
 */
export function sanitizeTrackQuery(raw: unknown): TrackQuery | null {
  if (typeof raw !== 'string') return null;
  const text = asciiDigits(raw).trim().slice(0, 500);
  if (!text) return null;

  // Explicit code anywhere: '#SK-ABC123', 'رقم الطلب SK-ABC123',
  // '…#/secret-admin?tab=orders&order=SK-ABC123'.
  const explicit = text.toUpperCase().match(/(?<![A-Z0-9])SK-([A-Z0-9]{4,12})(?![A-Z0-9])/);
  if (explicit) return { kind: 'code', value: `SK-${explicit[1]}` };

  const email = normalizeEmail(text.replace(/^mailto:/i, ''));
  if (email) return { kind: 'email', value: email };

  // Phone: mostly digits/+ with separators, plausible EG number.
  const phoneCandidate = text.replace(/[\s\-()]/g, '');
  if (/^\+?\d{10,15}$/.test(phoneCandidate)) {
    const phone = normalizePhoneEg(phoneCandidate);
    if (phone) return { kind: 'phone', value: phone };
  }

  // Bare code suffix ('ABC123') — only when it mixes letters+digits
  // so a plain slug word is never mistaken for a code.
  const bare = normalizeOrderCode(text.replace(/^#+/, ''));
  if (bare && /^[A-Z0-9]+$/.test(text.replace(/^#+/, '').trim().toUpperCase())) {
    return { kind: 'code', value: bare };
  }

  const slug = normalizeSlug(text);
  if (slug) return { kind: 'slug', value: slug };
  return null;
}

type Row = Record<string, unknown>;

const WEBSITE_SELECT =
  'id,display_id,subdomain,brand_name,status,selected_plan,plan_name,template_id,template_name,amount,payment_method,customer_email,whatsapp_number,created_at,approved_at,rejection_reason';
const ADMIN_SELECT =
  'id,order_code,store_slug,store_name,status,plan_id,template_slug,amount_egp,payment_method,customer_email,customer_phone,created_at,rejection_reason';
const STORE_SELECT =
  'tenant_id,subdomain,brand_name,status,is_live,plan_tier,template_id,created_at,approved_at';

// Narrow core-column retry (ATOM extra): a pre-migration column in
// the rich select retries with ONLY the columns tracking needs —
// never select=* (receipt/payment/admin columns stay unread).
const CORE_SELECT: Record<string, string> = {
  website_orders:
    'id,display_id,subdomain,brand_name,status,customer_email,whatsapp_number,created_at',
  admin_orders:
    'id,order_code,store_slug,store_name,status,customer_email,customer_phone,created_at',
  tenant_stores: 'tenant_id,subdomain,brand_name,status,created_at',
};

async function queryRows(
  cfg: SupabaseConfig,
  table: string,
  select: string,
  filter: string,
): Promise<Row[]> {
  const tiebreak = table === 'tenant_stores' ? 'tenant_id' : 'id';
  const path = `${table}?select=${select}&${filter}&order=created_at.desc,${tiebreak}.desc&limit=20`;
  let res = await supabaseRest(cfg, path);
  const core = CORE_SELECT[table];
  if (!res.ok && core && core !== select) {
    res = await supabaseRest(cfg, path.replace(`select=${select}`, `select=${core}`));
  }
  return res.ok && Array.isArray(res.data) ? (res.data as Row[]) : [];
}

function assemble(
  websiteRows: Row[],
  adminRows: Row[],
  storeRows: Row[],
): SanitizedOrder[] {
  const adminByCode = new Map(adminRows.map((r) => [str(r.order_code, 40).toUpperCase(), r]));
  const storeBySlug = new Map(storeRows.map((r) => [str(r.subdomain, 80).toLowerCase(), r]));
  const orders: SanitizedOrder[] = [];
  const seen = new Set<string>();
  for (const w of websiteRows) {
    const code = str(w.display_id, 40).toUpperCase();
    if (code) seen.add(code);
    const order = sanitizedOrder(
      w,
      code ? (adminByCode.get(code) ?? null) : null,
      storeBySlug.get(str(w.subdomain, 80).toLowerCase()) ?? null,
      { masked: true },
    );
    if (order) orders.push(order);
  }
  for (const a of adminRows) {
    const code = str(a.order_code, 40).toUpperCase();
    if (!code || seen.has(code)) continue;
    const order = sanitizedOrder(
      null,
      a,
      storeBySlug.get(str(a.store_slug, 80).toLowerCase()) ?? null,
      { masked: true },
    );
    if (order) orders.push(order);
  }
  return orders
    .filter(isCustomerVisible)
    .sort((x, y) => (y.createdAt ?? '').localeCompare(x.createdAt ?? ''))
    .slice(0, 10);
}

interface CodeLookup {
  orders: SanitizedOrder[];
  emails: string[];
  phones: string[];
}

async function findByCode(cfg: SupabaseConfig, code: string): Promise<CodeLookup> {
  const encoded = encodeURIComponent(code);
  const [website, admin] = await Promise.all([
    queryRows(cfg, 'website_orders', WEBSITE_SELECT, `display_id=eq.${encoded}`),
    queryRows(cfg, 'admin_orders', ADMIN_SELECT, `order_code=eq.${encoded}`),
  ]);
  const slug = str(website[0]?.subdomain, 80) || str(admin[0]?.store_slug, 80);
  const stores = slug
    ? await queryRows(cfg, 'tenant_stores', STORE_SELECT, `subdomain=eq.${encodeURIComponent(slug.toLowerCase())}`)
    : [];
  return {
    orders: assemble(website, admin, stores),
    emails: [...website, ...admin]
      .map((r) => normalizeEmail(str(r.customer_email, 200)))
      .filter(Boolean),
    phones: [
      ...website.map((r) => normalizePhoneEg(str(r.whatsapp_number, 40))),
      ...admin.map((r) => normalizePhoneEg(str(r.customer_phone, 40))),
    ].filter(Boolean),
  };
}

async function findByOwnerEmail(cfg: SupabaseConfig, email: string): Promise<SanitizedOrder[]> {
  const [website, admin, stores] = await Promise.all([
    fetchRowsByEmail(cfg, 'website_orders', 'customer_email', email, {
      select: WEBSITE_SELECT,
      fallbackSelect: CORE_SELECT.website_orders,
    }),
    fetchRowsByEmail(cfg, 'admin_orders', 'customer_email', email, {
      select: ADMIN_SELECT,
      fallbackSelect: CORE_SELECT.admin_orders,
    }),
    fetchRowsByEmail(cfg, 'tenant_stores', 'owner_email', email, {
      select: STORE_SELECT,
      fallbackSelect: CORE_SELECT.tenant_stores,
      idKey: 'tenant_id',
    }),
  ]);
  return assemble(website, admin, stores).slice(0, 5);
}

/** Redacted public summary — the ONLY shape tracking ever returns. */
function redactedSummary(order: SanitizedOrder): Record<string, unknown> {
  return {
    orderCode: order.orderCode,
    slug: order.slug,
    brandName: order.brandName,
    status: order.status,
    planName: order.planName,
    createdAt: order.createdAt,
    storeLive: order.storeLive,
    storeUrl: order.storeUrl,
    timeline: order.timeline,
    rejectionReason: order.status === 'rejected' ? order.rejectionReason : null,
    emailMasked: order.emailMasked ?? '',
    phoneMasked: order.phoneMasked ?? '',
  };
}

const queryParam = (req: ApiRequest, names: string[]): string => {
  for (const name of names) {
    const v = req.query?.[name];
    const value = Array.isArray(v) ? v[0] : v;
    if (value && value.trim()) return value.trim().slice(0, 500);
  }
  return '';
};

/**
 * Extract { code, factor } from explicit params or one pasted blob
 * ("SK-ABC123 01012345678", "رقم الطلب SK-ABC123 الإيميل a@b.com").
 */
export function parseTrackRequest(req: ApiRequest): { code: string; factor: string } {
  const blob = [queryParam(req, ['q', 'query']), queryParam(req, ['code', 'orderCode'])]
    .filter(Boolean)
    .join(' ');
  const explicitFactor = queryParam(req, ['verify', 'factor', 'email', 'phone', 'contact']);
  const codeMatch = asciiDigits(blob).toUpperCase().match(/(?<![A-Z0-9])SK-([A-Z0-9]{4,12})(?![A-Z0-9])/);
  const code = codeMatch ? `SK-${codeMatch[1]}` : '';
  let factor = explicitFactor;
  if (!factor && blob) {
    const emailMatch = blob.match(/[^\s@]+@[^\s@]+\.[^\s@]+/);
    if (emailMatch) factor = emailMatch[0];
    else {
      const phoneMatch = asciiDigits(blob).match(/(?:\+?20|0)?1[0125]\d{8}/);
      if (phoneMatch) factor = phoneMatch[0];
    }
  }
  return { code, factor };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
      return;
    }
    if (req.method !== 'GET') {
      res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
      return;
    }
    const { code, factor } = parseTrackRequest(req);
    // FLOW18/SEC16: 15 / 10 minutes per IP (+ code when present).
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'orders-track',
        limit: 15,
        windowSec: 600,
        identity: code || undefined,
      }))
    ) {
      return;
    }
    // Module 1: Turnstile (token rides x-turnstile-token header on
    // this GET) before any order lookup — enumeration guard.
    if (!(await enforceTurnstile(req, res, null, 'order_track', { orders: [] }))) {
      return;
    }
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody());
      return;
    }
    const notFound = (): void => {
      res.status(404).json({
        ok: false,
        errorCode: 'not_found',
        messageAr: 'مش لاقيين طلب بالبيانات دي — اتأكد من رقم الطلب والإيميل أو رقم الواتساب وحاول تاني.',
        orders: [],
      });
    };

    const verified = await verifyUser(req).catch(() => null);

    if (!code) {
      // No code: only a verified identity may list its OWN orders.
      if (!verified) {
        res.status(400).json({
          ok: false,
          errorCode: 'second_factor_required',
          messageAr:
            'لحماية بياناتك، التتبع محتاج رقم الطلب (SK-XXXXXX) مع الإيميل أو رقم الواتساب اللي طلبت بيه — أو سجّل دخول بجوجل.',
          orders: [],
        });
        return;
      }
      const own = await findByOwnerEmail(cfg, verified.email);
      if (!own.length) {
        notFound();
        return;
      }
      const summaries = own.map(redactedSummary);
      res.status(200).json({ ok: true, order: summaries[0], orders: summaries });
      return;
    }

    const factorEmail = normalizeEmail(factor);
    const factorPhone = factorEmail ? '' : normalizePhoneEg(factor);
    if (!factorEmail && !factorPhone && !verified) {
      res.status(400).json({
        ok: false,
        errorCode: 'second_factor_required',
        messageAr:
          'اكتب الإيميل أو رقم الواتساب اللي طلبت بيه مع رقم الطلب، أو سجّل دخول بجوجل — رقم الطلب لوحده مش كفاية لحماية بياناتك.',
        orders: [],
      });
      return;
    }

    const lookup = await findByCode(cfg, code);
    const order = lookup.orders[0];
    const factorOk =
      (factorEmail !== '' && lookup.emails.includes(factorEmail)) ||
      (factorPhone !== '' && lookup.phones.includes(factorPhone)) ||
      (verified !== null && lookup.emails.includes(verified.email));
    if (!order || !factorOk) {
      notFound();
      return;
    }
    const summary = redactedSummary(order);
    res.status(200).json({ ok: true, order: summary, orders: [summary] });
  } catch (err) {
    safeApiError(err, res, { scope: 'orders/track', status: 502 });
  }
}
