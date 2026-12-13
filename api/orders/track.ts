// Sketch Order — M5 order tracking (2026-12-13, Worker C).
// GET /api/orders/track?q=<anything the client pastes>
// Accepts an order code ('#SK-ABC123', 'sk-abc123', a deep link), a
// store slug or store URL, an email, or an Egyptian phone in any
// spelling — sanitizes it to ONE canonical lookup and returns
// sanitized orders (status + timeline + store link; masked contact
// hints; NEVER receipt/transaction/admin data). Archived orders are
// excluded, exactly like the customer lists.
//
// 200 { ok, kind:'code'|'slug'|'email'|'phone', query, orders[] }
// 400 unrecognizable query · 404 no matching order · 503 env missing
import {
  envNotConfiguredBody,
  fetchRowsByEmail,
  isSameOrigin,
  str,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../_lib/server.ts';
import {
  asciiDigits,
  normalizeEmail,
  normalizeOrderCode,
  normalizePhoneEg,
  normalizeSlug,
  phoneVariants,
} from '../_lib/normalize.ts';
import {
  isCustomerVisible,
  sanitizedOrder,
  type SanitizedOrder,
} from '../_lib/order-view.ts';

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
  'id,order_code,store_slug,store_name,status,plan_id,template_slug,amount_egp,payment_method,customer_email,customer_phone,created_at,rejection_reason,admin_notes';
const STORE_SELECT =
  'tenant_id,subdomain,brand_name,status,is_live,plan_tier,template_id,created_at,approved_at';

async function queryRows(
  cfg: SupabaseConfig,
  table: string,
  select: string,
  filter: string,
): Promise<Row[]> {
  const path = `${table}?select=${select}&${filter}&order=created_at.desc&limit=20`;
  let res = await supabaseRest(cfg, path);
  if (!res.ok && select !== '*') {
    // Pre-migration column in the select: retry whole-row.
    res = await supabaseRest(cfg, path.replace(`select=${select}`, 'select=*'));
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

async function findOrders(cfg: SupabaseConfig, query: TrackQuery): Promise<SanitizedOrder[]> {
  if (query.kind === 'email') {
    const [website, admin, stores] = await Promise.all([
      fetchRowsByEmail(cfg, 'website_orders', 'customer_email', query.value, { select: WEBSITE_SELECT }),
      fetchRowsByEmail(cfg, 'admin_orders', 'customer_email', query.value, { select: ADMIN_SELECT }),
      fetchRowsByEmail(cfg, 'tenant_stores', 'owner_email', query.value, {
        select: STORE_SELECT,
        idKey: 'tenant_id',
      }),
    ]);
    return assemble(website, admin, stores);
  }

  if (query.kind === 'phone') {
    const variants = phoneVariants(query.value)
      .map((v) => `"${v}"`)
      .join(',');
    const [website, admin] = await Promise.all([
      queryRows(cfg, 'website_orders', WEBSITE_SELECT, `whatsapp_number=in.(${encodeURIComponent(variants)})`),
      queryRows(cfg, 'admin_orders', ADMIN_SELECT, `customer_phone=in.(${encodeURIComponent(variants)})`),
    ]);
    const slugs = [
      ...new Set(
        [...website.map((r) => str(r.subdomain, 80)), ...admin.map((r) => str(r.store_slug, 80))]
          .filter(Boolean)
          .map((s) => `"${s.toLowerCase()}"`),
      ),
    ];
    const stores = slugs.length
      ? await queryRows(cfg, 'tenant_stores', STORE_SELECT, `subdomain=in.(${encodeURIComponent(slugs.join(','))})`)
      : [];
    return assemble(website, admin, stores);
  }

  if (query.kind === 'code') {
    const code = encodeURIComponent(query.value);
    const [website, admin] = await Promise.all([
      queryRows(cfg, 'website_orders', WEBSITE_SELECT, `display_id=eq.${code}`),
      queryRows(cfg, 'admin_orders', ADMIN_SELECT, `order_code=eq.${code}`),
    ]);
    const slug =
      str(website[0]?.subdomain, 80) || str(admin[0]?.store_slug, 80);
    const stores = slug
      ? await queryRows(cfg, 'tenant_stores', STORE_SELECT, `subdomain=eq.${encodeURIComponent(slug.toLowerCase())}`)
      : [];
    return assemble(website, admin, stores);
  }

  // slug
  const slug = encodeURIComponent(query.value);
  const [website, admin, stores] = await Promise.all([
    queryRows(cfg, 'website_orders', WEBSITE_SELECT, `subdomain=eq.${slug}`),
    queryRows(cfg, 'admin_orders', ADMIN_SELECT, `store_slug=eq.${slug}`),
    queryRows(cfg, 'tenant_stores', STORE_SELECT, `subdomain=eq.${slug}`),
  ]);
  return assemble(website, admin, stores);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
      return;
    }
    if (req.method !== 'GET') {
      res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
      return;
    }
    const rawQ = req.query?.q ?? req.query?.query ?? req.query?.code;
    const query = sanitizeTrackQuery(Array.isArray(rawQ) ? rawQ[0] : rawQ);
    if (!query) {
      res.status(400).json({
        ok: false,
        errorCode: 'validation',
        messageAr: 'اكتب رقم الطلب (SK-XXXXXX) أو رابط المتجر أو إيميلك أو رقم الواتساب.',
      });
      return;
    }
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody());
      return;
    }
    const orders = await findOrders(cfg, query);
    if (!orders.length) {
      res.status(404).json({
        ok: false,
        errorCode: 'not_found',
        kind: query.kind,
        messageAr: 'مش لاقيين طلب بالبيانات دي — اتأكد من رقم الطلب أو الرابط وحاول تاني.',
        orders: [],
      });
      return;
    }
    res.status(200).json({ ok: true, kind: query.kind, orders });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة أثناء تتبع الطلب — حاول تاني.',
    });
  }
}
