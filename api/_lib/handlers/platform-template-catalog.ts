// GET /api/platform/template-catalog — public template overrides.
// Service-role read of admin_template_overrides with a strict
// display-column whitelist, so the homepage never depends on the
// public_template_catalog PostgREST view existing/being granted
// (its absence used to 404 twice in the console on `/`). A missing
// table degrades to an empty catalog (static templates), HTTP 200.
import { supabaseServiceConfig, supabaseRest } from '../server.ts';
import type { ApiRequest, ApiResponse } from '../server.ts';
import { CACHE_POLICIES, setNoStore, setPublicCache } from '../cache-headers.ts';

const COLUMNS = [
  'template_slug', 'display_order', 'is_visible', 'is_featured',
  'custom_niche_ar', 'layout_config',
] as const;

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    setNoStore(res);
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    setPublicCache(res, CACHE_POLICIES.pricing);
    res.status(200).json({ ok: true, templates: [] });
    return;
  }
  const result = await supabaseRest(cfg,
    `admin_template_overrides?select=${COLUMNS.join(',')}&order=template_slug.asc&limit=1000`, {}, 8000);
  const rows = result.ok && Array.isArray(result.data)
    ? result.data.map((row) => {
        const r = row as Record<string, unknown>;
        const out: Record<string, unknown> = {};
        for (const col of COLUMNS) out[col] = r[col] ?? null;
        return out;
      }).filter((r) => typeof r.template_slug === 'string' && r.template_slug)
    : [];
  // Missing table/view or any upstream failure: static catalog is
  // the correct public fallback, and a 200 keeps the console clean.
  setPublicCache(res, CACHE_POLICIES.pricing);
  res.status(200).json({ ok: true, templates: rows });
}
