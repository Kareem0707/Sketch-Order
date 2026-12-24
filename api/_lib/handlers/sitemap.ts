// Stage 3 M3 — dynamic /sitemap.xml (vercel.json rewrites it to
// /api/router?__route=sitemap; there is no public/sitemap.xml
// anymore so every <loc> follows SITE_URL across the domain
// cutover).
//
// Contents: core platform pages + live merchant stores read from
// the public_tenant_stores view with the SERVICE key only (veto
// lockdown revoked anon/authenticated on the view — no public
// store enumeration; status='active' in the view itself,
// approved_at set + is_live=true filtered here, so pending/
// suspended/archived stores never appear). Clean URLs only.
//
// Cap/pagination: at most SITEMAP_STORE_CAP store URLs per response
// (protocol limit is 50,000). Beyond that, ?page=2,3,… walks the
// same ordered list (subdomain.asc) with offset — the core pages
// ride page 1 only.
//
// Failure policy: NEVER a 500 HTML page for a crawler. Missing env,
// a PostgREST error, or a timeout degrades to the core-pages sitemap
// with an XML comment naming the degraded stage (no internals).
import {
  supabaseAnonKeyFromEnv,
  supabaseRest,
  supabaseServiceConfig,
  supabaseUrlFromEnv,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { rejectNonGet, sendText } from '../seo-response.ts';
import { CACHE_POLICIES } from '../cache-headers.ts';
import { getSiteUrl, getStoreUrl, normalizeSlug } from '../siteUrl.ts';

export const SITEMAP_STORE_CAP = 5000;

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface CorePage {
  path: string;
  changefreq: string;
  priority: string;
  alternates?: boolean;
}

const CORE_PAGES: CorePage[] = [
  { path: '/', changefreq: 'weekly', priority: '1.0', alternates: true },
  { path: '/templates', changefreq: 'weekly', priority: '0.8', alternates: true },
  { path: '/studio', changefreq: 'monthly', priority: '0.7' },
  { path: '/terms', changefreq: 'yearly', priority: '0.3' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.3' },
];

export interface SitemapStore {
  slug: string;
  lastmod: string | null;
}

function lastmodOf(row: Record<string, unknown>): string | null {
  for (const key of ['updated_at', 'approved_at']) {
    const raw = row[key];
    if (typeof raw !== 'string' || !raw) continue;
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10);
    }
  }
  return null;
}

/** Pure builder (fixture/harness-testable): core + store URLs. */
export function buildSitemapXml(
  stores: SitemapStore[],
  opts: { includeCore?: boolean; degradedStage?: string } = {},
): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
  ];
  if (opts.degradedStage) {
    lines.push(
      `<!-- store list unavailable (${escapeXml(opts.degradedStage)}); core pages only -->`,
    );
  }
  lines.push(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  );
  if (opts.includeCore !== false) {
    for (const page of CORE_PAGES) {
      const loc = getSiteUrl(page.path);
      lines.push('  <url>', `    <loc>${escapeXml(loc)}</loc>`);
      if (page.alternates) {
        // Public languages are ar + en only (Stage 3 L1).
        lines.push(
          `    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(loc)}"/>`,
          `    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(`${loc}?lang=en`)}"/>`,
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(loc)}"/>`,
        );
      }
      lines.push(
        `    <changefreq>${page.changefreq}</changefreq>`,
        `    <priority>${page.priority}</priority>`,
        '  </url>',
      );
    }
  }
  const seen = new Set<string>();
  for (const store of stores) {
    const slug = normalizeSlug(store.slug);
    if (!SLUG_RE.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    lines.push('  <url>', `    <loc>${escapeXml(getStoreUrl(slug))}</loc>`);
    if (store.lastmod) {
      lines.push(`    <lastmod>${escapeXml(store.lastmod)}</lastmod>`);
    }
    lines.push(
      '    <changefreq>weekly</changefreq>',
      '    <priority>0.6</priority>',
      '  </url>',
    );
  }
  lines.push('</urlset>', '');
  return lines.join('\n');
}

/**
 * Anon read config for the slug-scoped public RPC (store-og):
 * get_public_store_by_slug is granted to anon and returns the
 * minimal DTO for ONE active store — no enumeration surface.
 */
export function publicReadConfig(): SupabaseConfig | null {
  const url = supabaseUrlFromEnv();
  const anonKey = supabaseAnonKeyFromEnv();
  if (url && anonKey) return { url, serviceKey: anonKey };
  return supabaseServiceConfig();
}

/**
 * Service-only config for the sitemap store LIST. The list view
 * is revoked for anon/authenticated (veto lockdown); without a
 * service key the sitemap degrades to core pages, never to an
 * anon enumeration attempt.
 */
function storeListConfig(): SupabaseConfig | null {
  return supabaseServiceConfig();
}

async function fetchStores(
  page: number,
): Promise<{ stores: SitemapStore[]; degradedStage?: string }> {
  const cfg = storeListConfig();
  if (!cfg) return { stores: [], degradedStage: 'env' };
  const offset = (page - 1) * SITEMAP_STORE_CAP;
  const base =
    'public_tenant_stores?select=subdomain,updated_at,approved_at' +
    `&order=subdomain.asc&limit=${SITEMAP_STORE_CAP}&offset=${offset}`;
  // Active (view) + approved + published/live only.
  let result = await supabaseRest(
    cfg,
    `${base}&status=eq.active&approved_at=not.is.null&is_live=eq.true`,
    {},
    6000,
  );
  if (!result.ok) {
    // Pre-migration schema (approved_at/is_live absent): the view
    // already restricts to status='active'; retry without them.
    result = await supabaseRest(cfg, `${base}&status=eq.active`, {}, 6000);
  }
  if (!result.ok || !Array.isArray(result.data)) {
    return { stores: [], degradedStage: `stores-${result.status || 'network'}` };
  }
  const stores = (result.data as Record<string, unknown>[])
    .map((row) => ({
      slug: typeof row.subdomain === 'string' ? row.subdomain : '',
      lastmod: lastmodOf(row),
    }))
    .filter((store) => store.slug);
  return { stores };
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if (rejectNonGet(req, res)) return;
  const rawPage = req.query?.page;
  const page = Math.max(
    1,
    Math.min(1000, Number.parseInt(Array.isArray(rawPage) ? rawPage[0] ?? '1' : rawPage ?? '1', 10) || 1),
  );
  try {
    const { stores, degradedStage } = await fetchStores(page);
    sendText(
      res,
      200,
      'application/xml; charset=utf-8',
      buildSitemapXml(stores, {
        includeCore: page === 1,
        ...(degradedStage ? { degradedStage } : {}),
      }),
      // A degraded (core-only) sitemap must not pin in the CDN for
      // the full SEO TTL: short cache so recovery is picked up fast.
      degradedStage ? CACHE_POLICIES.seoDegraded : CACHE_POLICIES.seo,
    );
  } catch {
    // Graceful: core-only sitemap, never 500 HTML.
    sendText(
      res,
      200,
      'application/xml; charset=utf-8',
      buildSitemapXml([], { includeCore: page === 1, degradedStage: 'error' }),
      CACHE_POLICIES.seoDegraded,
    );
  }
}
