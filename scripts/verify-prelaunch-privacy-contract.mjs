#!/usr/bin/env node
// Sketch Order — pre-launch veto privacy contract (STEP 1-3).
//
// Static contract (default, no network, no secrets):
//   - supabase/prelaunch-veto-lockdown.sql is one BEGIN/COMMIT
//     transaction with NOTIFY pgrst, revokes anon/authenticated
//     on public_tenant_stores, recreates get_public_store_by_slug
//     as a minimal DTO (no tenant/owner/plan/sales/orders), grants
//     EXECUTE to anon/authenticated, and creates the neutral
//     public_pricing_plans / public_template_catalog views while
//     revoking anon on the admin_* base tables.
//   - Client/API code never reads the revoked list view as
//     anon/authenticated (only the service-key sitemap list may
//     name it), public pricing/template reads use the neutral
//     views, and the store RPC path has the 6s budget + error
//     (never demo) wiring.
//   - No Access-Control-Allow-Origin: * anywhere in vercel.json
//     or api/. Vercel adds ACAO * to static responses by default
//     (live-probed on GET /), so every HTML source in vercel.json
//     (root, *.html, every SPA rewrite source) must carry the
//     explicit own-origin ACAO override; /api, /assets, /brand
//     and icon/og sources must carry none (router exact-origin
//     CORS / CORP cross-origin stay in charge there).
//   - STEP 2/3 markers: BuyModalShell sticky footer + pressed
//     state + first-12 picker, inline data-store-skeleton entry
//     skeleton (+ CSP hash), offline.html + SW sensitive
//     network-only navigations.
//
// Optional live probe (only when env is provided by the caller):
//   SUPABASE_URL + SUPABASE_ANON_KEY (+ optional PROBE_SLUG)
//   asserts anon cannot select public_tenant_stores /
//   admin_pricing_plans / admin_template_overrides, CAN select
//   the neutral views, and the slug RPC DTO (when PROBE_SLUG is
//   an active store) carries no forbidden keys. Keys are never
//   printed. Without env the probe is reported SKIPPED, not PASS.
//
// Exit 1 on any FAIL.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
/** @param {string} rel @returns {string} */
const read = (rel) => (existsSync(root + rel) ? readFileSync(root + rel, 'utf8') : '');
/** @param {string[]} dirs @param {RegExp} re @returns {string} */
const grep = (dirs, re) => {
  try {
    return execSync(
      `grep -rnE ${JSON.stringify(re.source)} ${dirs.join(' ')} --include='*.ts' --include='*.tsx' --include='*.js' --include='*.json' --include='*.html' 2>/dev/null || true`,
      { cwd: root, encoding: 'utf8' },
    ).trim();
  } catch {
    return '';
  }
};

let pass = 0;
let fail = 0;
/** @param {string} name @param {boolean} ok @param {string} [detail] */
const check = (name, ok, detail = '') => {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

// --- SQL -------------------------------------------------------------
const sql = read('supabase/prelaunch-veto-lockdown.sql');
check('sql exists', sql.length > 0);
check('sql single BEGIN/COMMIT', /^\s*begin;/im.test(sql) && /commit;\s*$/im.test(sql.trimEnd().slice(-200)) || /\ncommit;\s*$/.test(sql.trim()));
check('sql NOTIFY pgrst reload schema', /notify\s+pgrst,\s*'reload schema'/i.test(sql));
check(
  'sql revokes public_tenant_stores from anon+authenticated',
  /revoke all on public\.public_tenant_stores from anon/.test(sql) &&
    /revoke all on public\.public_tenant_stores from authenticated/.test(sql),
);
const rpcStart = sql.indexOf('create or replace function public.get_public_store_by_slug');
const rpcEnd = sql.indexOf('grant execute on function public.get_public_store_by_slug');
const rpc = rpcStart >= 0 && rpcEnd > rpcStart ? sql.slice(rpcStart, rpcEnd) : '';
check('sql recreates get_public_store_by_slug', rpc.length > 0);
for (const forbidden of ['tenant_id', 'owner_name', 'plan_tier,', 'sales_total', 'orders_count', 'created_at', 'vercel_status']) {
  // plan_tier may appear only inside the neutral limits/features
  // derivation (case when ... plan_tier ...), never as a DTO field.
  const asField = new RegExp(`^\\s+${forbidden.replace(',', '')},?\\s*$`, 'm');
  check(`rpc DTO omits ${forbidden.replace(',', '')}`, rpc.length > 0 && !asField.test(rpc));
}
check('rpc strips store_config.planTier', /-\s*'planTier'/.test(rpc));
check('rpc neutral limits/features', /as limits/.test(rpc) && /as features/.test(rpc));
check(
  'rpc EXECUTE granted anon+authenticated',
  /grant execute on function public\.get_public_store_by_slug\(text\)\s*\n?\s*to anon, authenticated/.test(sql),
);
check(
  'neutral public_pricing_plans view + grant',
  /create view public\.public_pricing_plans/.test(sql) &&
    /grant select on public\.public_pricing_plans\s*\n?\s*to anon, authenticated/.test(sql),
);
check(
  'neutral public_template_catalog view + grant',
  /create view public\.public_template_catalog/.test(sql) &&
    /grant select on public\.public_template_catalog\s*\n?\s*to anon, authenticated/.test(sql),
);
check(
  'anon revoked on admin catalog base tables',
  /revoke all on public\.admin_pricing_plans from anon/.test(sql) &&
    /revoke all on public\.admin_template_overrides from anon/.test(sql),
);

// --- Client/API callers ----------------------------------------------
const viewHits = grep(['src', 'api'], /public_tenant_stores/);
const viewLines = viewHits ? viewHits.split('\n').filter(Boolean) : [];
const badViewLines = viewLines.filter(
  (l) => !l.startsWith('api/_lib/handlers/sitemap.ts'),
);
check(
  'no anon/authenticated public_tenant_stores reads (service sitemap only)',
  badViewLines.length === 0,
  badViewLines.join(' | ') || `${viewLines.length} sitemap line(s)`,
);
check('no queryPublicTenantStores left', grep(['src'], /queryPublicTenantStores/) === '');
const pricing = read('src/lib/pricingPlans.ts');
check('public pricing reads neutral view', pricing.includes("restSelect(\n        'public_pricing_plans'") || pricing.includes("'public_pricing_plans'"));
const overrides = read('src/lib/templateOverrides.ts');
check('public template reads neutral view', overrides.includes("'public_template_catalog'"));
const reads = read('src/lib/tenantStoreReads.ts');
check('store RPC 6s budget', reads.includes('Date.now() + 6_000') && reads.includes('timeoutMs: remaining'));
check('store RPC no view fallback', !reads.includes("restSelect(\n    'public_tenant_stores'") && !reads.includes('queryPublicTenantStores'));
const dtoCols = reads.match(/TENANT_STORE_PUBLIC_COLUMNS =\s*\n?\s*'([^']+)'/);
check(
  'public DTO column contract has no forbidden keys',
  !!dtoCols && !/tenant_id|owner_name|plan_tier|sales_total|orders_count/.test(dtoCols[1]),
);

// --- ACAO --------------------------------------------------------------
const acaoStar = grep(['vercel.json', 'api', 'public', 'index.html'], /Access-Control-Allow-Origin['"]?\s*[:=,]\s*['"]\*/);
check('no ACAO * in vercel/api/public/index', acaoStar === '', acaoStar);
const vercel = read('vercel.json');
{
  const cfg = JSON.parse(vercel);
  const acaoBySource = new Map();
  for (const rule of cfg.headers ?? []) {
    for (const h of rule.headers ?? []) {
      if (h.key === 'Access-Control-Allow-Origin') {
        acaoBySource.set(rule.source, h.value);
      }
    }
  }
  const htmlSources = new Set(['/', '/index.html', '/offline.html', '/404.html']);
  for (const r of cfg.rewrites ?? []) {
    if (r.destination === '/index.html') htmlSources.add(r.source);
  }
  const missing = [...htmlSources].filter(
    (src) => acaoBySource.get(src) !== 'https://sketchorder.vercel.app',
  );
  check(
    'every HTML source overrides Vercel default ACAO * with own origin',
    missing.length === 0,
    missing.join(' | '),
  );
  const stray = [...acaoBySource.keys()].filter((src) => !htmlSources.has(src));
  check(
    'no ACAO on api/assets/brand/icon sources (router + CORP own them)',
    stray.length === 0,
    stray.join(' | '),
  );
}
const router = read('api/router.ts');
check(
  'api CORS exact-origin only',
  router.includes("res.setHeader('Access-Control-Allow-Origin', origin)") &&
    !/Access-Control-Allow-Origin',\s*'\*'/.test(router),
);

// --- STEP 2 shell ------------------------------------------------------
const app = read('src/App.tsx');
check('BuyModalShell present', app.includes('data-buy-modal-shell'));
check('buy shell sticky footer', app.includes('data-buy-shell-footer') && app.includes('sticky bottom-0'));
check('buy shell pressed state + timing', app.includes('data-pressed="true"') && app.includes('buyShellMs'));
const picker = read('src/components/checkout/TemplatePicker.tsx');
check('picker first-12 lazy body', picker.includes('useState(12)') && picker.includes('data-first-page="12"'));

// --- STEP 3 skeleton / offline ----------------------------------------
const index = read('index.html');
check('inline entry data-store-skeleton', index.includes('data-store-skeleton') && index.includes('id="store-skeleton"'));
const inlineScript = index.match(/<script>((?:(?!<\/script>)[\s\S])*store-skeleton(?:(?!<\/script>)[\s\S])*)<\/script>/);
let cspOk = false;
if (inlineScript) {
  const hash = createHash('sha256').update(inlineScript[1]).digest('base64');
  cspOk = vercel.includes(`'sha256-${hash}'`);
}
check('inline skeleton script CSP hash in vercel.json', cspOk);
const tenant = read('src/components/TenantLiveStore.tsx');
check('store chunk skeleton marker + error retry', tenant.includes('data-store-skeleton') && tenant.includes('storeLoadError'));
check('offline.html exists', read('public/offline.html').includes('مفيش اتصال'));
const sw = read('public/sw.js');
check(
  'sw sensitive navigations network-only -> offline.html',
  sw.includes('isSensitiveNavigation') &&
    sw.includes('sensitiveNavigation') &&
    sw.includes("caches.match('/offline.html')") &&
    sw.includes("'/secret-admin'"),
);
check('sw precaches offline.html', sw.includes("'/offline.html'"));

// --- Optional live probe ----------------------------------------------
const url = process.env.SUPABASE_URL;
const anon = process.env.SUPABASE_ANON_KEY;
if (!url || !anon) {
  console.log('SKIP  live anon probe (SUPABASE_URL/SUPABASE_ANON_KEY not provided)');
} else {
  const headers = { apikey: anon, Authorization: `Bearer ${anon}` };
  /** @param {string} path @param {RequestInit} [init] */
  const probe = async (path, init = {}) => {
    try {
      const res = await fetch(`${url}/rest/v1/${path}`, {
        ...init,
        headers: { ...headers, 'Content-Type': 'application/json', ...(init.headers || {}) },
      });
      let body = null;
      try { body = await res.json(); } catch { /* empty */ }
      return { status: res.status, body };
    } catch {
      return { status: 0, body: null };
    }
  };
  for (const table of ['public_tenant_stores', 'admin_pricing_plans', 'admin_template_overrides']) {
    const r = await probe(`${table}?select=*&limit=1`);
    check(`live anon SELECT ${table} denied`, [401, 403, 404].includes(r.status), `status=${r.status}`);
  }
  for (const view of ['public_pricing_plans', 'public_template_catalog']) {
    const r = await probe(`${view}?select=*&limit=1`);
    check(`live anon SELECT ${view} allowed`, r.status === 200, `status=${r.status}`);
  }
  const slug = process.env.PROBE_SLUG;
  if (slug) {
    const r = await probe('rpc/get_public_store_by_slug', {
      method: 'POST',
      body: JSON.stringify({ p_slug: slug }),
    });
    const keys = r.body && typeof r.body === 'object' ? Object.keys(r.body) : [];
    const forbidden = keys.filter((k) =>
      ['tenant_id', 'owner_name', 'owner_email', 'owner_phone', 'plan_tier', 'sales_total', 'orders_count'].includes(k),
    );
    check(
      'live RPC DTO has no forbidden keys',
      r.status === 200 && forbidden.length === 0,
      `status=${r.status} keys=${keys.join(',')}`,
    );
  } else {
    console.log('SKIP  live RPC DTO probe (PROBE_SLUG not provided)');
  }
}

console.log(`\nprivacy contract: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
