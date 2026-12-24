// @ts-nocheck
// ATOM-12 permanent red-team static suite (2026-12-24).
// Deterministic source/SQL/dist assertions; live probes need env and are
// covered by verify-prelaunch-privacy-contract.mjs. Exit 1 on any FAIL.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname;
const read = (p) => existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : '';
function walk(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => e.endsWith(x))) out.push(p);
  }
  return out;
}
const api = walk(join(root, 'api'), ['.ts']).map((p) => readFileSync(p, 'utf8')).join('\n');
const src = walk(join(root, 'src'), ['.ts', '.tsx']).map((p) => readFileSync(p, 'utf8')).join('\n');
const sql = read('supabase/security-atomic-lockdown.sql');
const vercel = read('vercel.json');
const distFiles = walk(join(root, 'dist'), ['.js', '.html', '.json']);
const dist = distFiles.map((p) => readFileSync(p, 'utf8')).join('\n');
let pass = 0, fail = 0;
const check = (atom, name, ok) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${atom} ${name}`); };
const has = (s, re) => re.test(s);

// ATOM-01 DTO / admin views
check('ATOM-01', 'public_tenant_stores revoked anon', has(sql, /revoke all on public\.public_tenant_stores/i));
check('ATOM-01', 'DTO grant execute anon+authenticated', has(sql, /grant execute on function public\.get_public_store_by_slug\(text\)[\s\S]{0,120}anon, authenticated/i));
check('ATOM-01', 'neutral public views', has(sql, /public_pricing_plans/) && has(sql, /public_template_(catalog|overrides)/));
check('ATOM-01', 'no anon admin_promo_codes fallback', !/restSelect\('admin_promo_codes'/.test(src));
// ATOM-02 RLS/RPC/storage
check('ATOM-02', 'RLS sweep + search_path pin + buckets private', has(sql, /enable row level security/i) && has(sql, /search_path/) && has(sql, /public = false/));
check('ATOM-02', 'privileged RPC service_role only', has(sql, /restore_backup_snapshot/) && has(sql, /service_role/));
check('ATOM-02', 'magic-byte upload gate', has(api, /magic|0xff, 0xd8|ffd8|RIFF/i));
// ATOM-03 IDOR/epoch
check('ATOM-03', 'epoch columns + guard', has(sql, /store_epoch/) && has(api, /orderEpochMatchesStore/));
check('ATOM-03', 'canonical email ownership', has(api, /canonical/i));
// ATOM-04 auth/CSRF/secrets
check('ATOM-04', 'cookie flags', has(api, /HttpOnly/) && has(api, /SameSite=Strict/) && has(api, /Path=\/api/));
check('ATOM-04', 'timingSafe + scrypt + JWKS', has(api, /timingSafeEqual/) && has(api, /scrypt/) && has(api, /jwks|JWKS/i));
check('ATOM-04', 'no signInWithPassword / partner token storage', !/signInWithPassword/.test(src) && !/sessionStorage\.setItem\('sketch_partner_token'/.test(src));
check('ATOM-04', 'dist secret scrub', distFiles.length > 0 && !/kelshafie8743|201090678070|01090678070|01116610361|SUPABASE_SERVICE_ROLE|GEMINI_API_KEY|ADMIN_SESSION_SECRET|RESEND_API_KEY/.test(dist));
// ATOM-05/06 commerce
check('ATOM-05', 'partner is_active + idempotency', has(api, /is_active/) && has(api, /idempotency/i));
check('ATOM-06', 'cart epoch key + state machine', has(src, /sketch_cart/) && has(sql + api, /delivered/));
// ATOM-07 XSS/URL/CSV
check('ATOM-07', 'no dangerouslySetInnerHTML', !/dangerouslySetInnerHTML\s*=/.test(src));
check('ATOM-07', 'safe-url + csv central', existsSync(join(root, 'src/utils/safe-url.ts')) && existsSync(join(root, 'src/utils/csv.ts')));
check('ATOM-07', 'escapeHtml api', has(api, /escapeHtml|const esc|function esc/));
// ATOM-08 headers/CORS/CSP
check('ATOM-08', 'no ACAO *', !/Access-Control-Allow-Origin['":\s,]+\*/.test(vercel + api));
check('ATOM-08', 'CSP exact supabase host, no wildcard', has(vercel, /lztlwvpkenouovafsvzq\.supabase\.co/) && !/\*\.supabase\.co/.test(vercel));
check('ATOM-08', 'security.txt + headers', existsSync(join(root, 'public/.well-known/security.txt')) && has(vercel, /Strict-Transport-Security/) && has(vercel, /X-Content-Type-Options/));
// ATOM-09 turnstile/rate/timeout
check('ATOM-09', 'turnstile fail-closed + hostname', has(api, /siteverify/) && has(api, /hostname/));
check('ATOM-09', 'AbortSignal.timeout fetch', has(api, /AbortSignal\.timeout/));
check('ATOM-09', '413 payload cap', has(api, /413/));
// ATOM-10 LLM/SSRF
check('ATOM-10', 'untrusted wrap + kill switch', has(api, /untrusted/) && has(api, /ai_config|kill/i));
check('ATOM-10', 'SSRF private/metadata block', has(api, /169\.254|127\.0\.0\.1|private/i));
// ATOM-11 cron/errors
check('ATOM-11', 'cron secret timing-safe', has(api, /CRON_SECRET/) && has(api, /timingSafeEqual/));
check('ATOM-11', 'no stack leak to client', !/stack:\s*err|err\.stack/.test(api));
// ATOM-12 SQL shape + single function
check('ATOM-12', 'SQL BEGIN/COMMIT/NOTIFY order', sql.indexOf('begin;') < sql.indexOf('commit;') && sql.indexOf('commit;') < sql.indexOf("notify pgrst, 'reload schema';"));
check('ATOM-12', 'SQL no drop table/truncate/delete rows', !/^\s*(drop table|truncate|delete from)/im.test(sql));
check('ATOM-12', 'single api function router', existsSync(join(root, 'api/router.ts')));
console.log(`\nATOM-12 suite: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
