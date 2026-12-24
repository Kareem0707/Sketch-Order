// GET /api/platform/pricing — authoritative public plan pricing.
// Service-role read of admin_pricing_plans (anon has no grant on the
// base table or, in the live DB, reliably on the public view), then
// a strict display-column whitelist. No auth: prices are published
// to every buyer; identical for every caller, briefly CDN-cached.
import { supabaseServiceConfig, supabaseRest } from '../server.ts';
import type { ApiRequest, ApiResponse } from '../server.ts';
import { CACHE_POLICIES, setNoStore, setPublicCache } from '../cache-headers.ts';

const COLUMNS = [
  'id','name_ar','name_en','subtitle_ar','badge_ar','current_price_egp',
  'compare_at_price_egp','discount_pct','show_discount_badge',
  'is_custom_price','custom_price_label_ar','shimmer_enabled',
  'cta_text_ar','features_json','highlight_pills_json','note_ar',
  'sort_order','is_active',
] as const;
const IDS = new Set(['economy','pro','custom_3d']);

function sanitize(row: Record<string, unknown>): Record<string, unknown> | null {
  if (typeof row.id !== 'string' || !IDS.has(row.id) || row.is_active === false) return null;
  const out: Record<string, unknown> = {};
  for (const col of COLUMNS) out[col] = row[col] ?? null;
  return out;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    setNoStore(res);
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    setNoStore(res);
    res.status(503).json({ ok: false, errorCode: 'pricing_unavailable', messageAr: 'تعذر تحميل أسعار الباقات الرسمية حالياً — جرّب تاني' });
    return;
  }
  const result = await supabaseRest(cfg,
    `admin_pricing_plans?select=${COLUMNS.join(',')}&is_active=eq.true&order=sort_order.asc,id.asc&limit=10`, {}, 8000);
  const rows = result.ok && Array.isArray(result.data)
    ? result.data.map((r) => sanitize(r as Record<string, unknown>)).filter(Boolean)
    : [];
  // Fixed plans must carry a positive published price; otherwise
  // fail closed rather than letting checkout guess.
  const priced = rows.filter((r) => r!.is_custom_price === true ||
    (typeof r!.current_price_egp === 'number' && (r!.current_price_egp as number) > 0));
  if (!result.ok || priced.length === 0) {
    setNoStore(res);
    console.error(`[platform/pricing] lookup failed status=${result.status}`);
    res.status(503).json({ ok: false, errorCode: 'pricing_unavailable', messageAr: 'تعذر تحميل أسعار الباقات الرسمية حالياً — جرّب تاني' });
    return;
  }
  setPublicCache(res, CACHE_POLICIES.pricing);
  res.status(200).json({ ok: true, plans: priced });
}
