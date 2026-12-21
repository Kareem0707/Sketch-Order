#!/usr/bin/env node
// @ts-nocheck — plain-Node closure probe (runtime-asserted).
// verify-2026-12-21-audit-closure.mjs — Stage 4 closure verifier.
//
// Non-destructive ONLY: no synthetic orders, no prod admin hammering,
// no writes anywhere. Rate-limit 429 is exercised ONLY against the
// local in-process router harness (test env, memory bucket); against
// a live base URL every probe is a single request.
//
// Modes
//   local (default): serves ../dist on 127.0.0.1, simulating
//     vercel.json headers + rewrites, and mounts the REAL
//     api/router.ts in-process (Node >=22 type-stripping) with test
//     env only (dummy owner/secret, Supabase/Upstash/Gemini env
//     REMOVED so nothing can reach production services).
//   live:  AUDIT_BASE_URL=https://… or --base https://…
//     Same checks as single probes against that origin. Static
//     src/dist greps still run against this checkout (labelled).
//   anon RLS probes run only when SUPABASE_ANON_KEY (+ SUPABASE_URL
//     or VITE_SUPABASE_URL) are provided; otherwise UNVERIFIED.
//     No secret is ever embedded in or printed by this script.
//
// Exit code: 1 if any finding/baseline verdict is FAIL; with
// --strict also 1 on PARTIAL/UNVERIFIED. 0 otherwise. 2 = usage /
// harness setup error (e.g. dist missing — build first).
//
// Honest limits (also printed at runtime):
//   * Local header/404 behaviour is a vercel.json SIMULATION, not
//     Vercel's edge. Live mode is the proof for edge behaviour.
//   * Local Turnstile 403 uses a dummy secret + missing token
//     (rejected before siteverify; no Cloudflare call). Real widget
//     token minting is never proven here.
//   * Generic-401 is proven locally via the explicit-non-production
//     dev pass (no secret). Live it is masked by Turnstile by
//     design, so live mode reports it UNVERIFIED, never guessed.
//   * Overflow/JS-error checks need a headless Chrome
//     (CHROME_BIN or the Playwright cache); absent => UNVERIFIED.

import http from 'node:http';
import { spawn } from 'node:child_process';
import {
  existsSync, readFileSync, readdirSync, statSync, mkdtempSync, rmSync,
} from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir, homedir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DIST = join(ROOT, 'dist');

const args = process.argv.slice(2);
const argVal = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const STRICT = args.includes('--strict');
const LIVE_BASE = (argVal('--base') || process.env.AUDIT_BASE_URL || '').replace(/\/+$/, '');
const MODE = LIVE_BASE ? 'live' : 'local';

if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node scripts/verify-2026-12-21-audit-closure.mjs [--base https://host] [--strict]');
  console.log('Env: AUDIT_BASE_URL, SUPABASE_ANON_KEY, SUPABASE_URL, CHROME_BIN');
  process.exit(0);
}
if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist/index.html missing — run `npm run build` first (static greps need a fresh dist).');
  process.exit(2);
}

// ---------------------------------------------------------------- checks
const FINDINGS = [
  ['S1', 'Turnstile bypass removed; fail-closed server enforcement'],
  ['S2', 'Admin login durable rate limit, audit, lockout'],
  ['S3', 'Generic 401; admin email scrubbed from public bundle/UI'],
  ['M1', 'Preview toolbar hidden on public store/demo; i18n integrity'],
  ['M2', 'Founder payment numbers out of src/dist; server-sourced'],
  ['M3', 'SITE_URL, clean routes, hash canonicalizer, sitemap/robots'],
  ['M4', 'Admin gate mobile layout (single column, 16px, no overflow)'],
  ['M5', 'HttpOnly cookie admin session; no localStorage token'],
  ['L1', 'Public languages ar/en only, EN parity surface'],
  ['L2', 'Store not-found / pending / suspended / archived gates'],
  ['L3', 'Checkout form labels/autocomplete/types/16px/aria'],
  ['L4', 'Support orb above bottom nav, safe-area, layering'],
  ['L5', 'Viewport meta exact; pinch zoom restored'],
  ['L6', 'analyze-niche validation, dual rate limit, Turnstile, size'],
  ['L7', 'No public anon tenant_stores PII reads; portal via API'],
];
const BASELINES = [
  ['B1', 'RLS: anon 401 on sensitive tables'],
  ['B2', 'public_tenant_stores sanitized view is the public read path'],
  ['B3', 'HSTS header'],
  ['B4', 'CSP header (allowlist connect/img, frame-ancestors none)'],
  ['B5', 'X-Frame-Options DENY'],
  ['B6', 'X-Content-Type-Options nosniff'],
  ['B7', 'Source maps not exposed (403 expected)'],
  ['B8', 'CORS external origin rejected, no ACAO'],
  ['B9', 'Existing rate limits present with headers'],
  ['B10', 'Single Vercel function (api/router.ts only)'],
  ['B11', 'Zero-data-loss / additive-only SQL migrations'],
];
/** @type {{id: string, name: string, status: string, detail: string}[]} */
const checks = [];
const add = (id, name, status, detail) => checks.push({ id, name, status, detail });
const ok = (cond) => (cond ? 'CLOSED' : 'FAIL');
// Static-presence-only proof: present = PARTIAL (never CLOSED on
// grep alone), absent = FAIL.
const partialIf = (cond) => (cond ? 'PARTIAL' : 'FAIL');

// ------------------------------------------------------------ static grep
function walk(dir, exts, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (!exts || exts.includes(extname(e.name))) out.push(p);
  }
  return out;
}
const TEXT_EXTS = ['.ts', '.tsx', '.js', '.mjs', '.json', '.html', '.css', '.txt', '.xml', '.webmanifest'];
function grepCount(dirs, regex, exts = TEXT_EXTS) {
  let files = 0; let hits = 0; const where = [];
  for (const d of dirs) {
    for (const f of walk(join(ROOT, d), exts)) {
      let text;
      try { text = readFileSync(f, 'utf8'); } catch { continue; }
      const m = text.match(regex);
      if (m) { files += 1; hits += m.length; if (where.length < 3) where.push(f.replace(`${ROOT}/`, '')); }
    }
  }
  return { files, hits, where };
}
const read = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8'); } catch { return ''; } };

// Split literals: the patterns themselves must not re-publish the
// scrubbed identifiers into the repo.
const ADMIN_EMAIL_RE = new RegExp(['kelshafie', '8743'].join(''), 'g');
const FOUNDER_RE = new RegExp([['01090', '678070'].join(''), ['01116', '610361'].join('')].join('|'), 'g');
const BYPASS_RE = /submit anyway|send anyway|without (captcha|turnstile|verification)|skip (captcha|turnstile)|إرسال بدون|ابعت بدون|تخطي التحقق|تجاوز التحقق/gi;
const SERVICE_ROLE_RE = /sb_secret_[A-Za-z0-9_-]{8,}|"role"\s*:\s*"service_role"|SUPABASE_SERVICE_ROLE_KEY\s*=\s*[^\s"']{8,}/g;

// ------------------------------------------------------- local simulation
const vercel = JSON.parse(read('vercel.json') || '{}');
// Vercel sources are regex-ish path patterns: escape literal dots
// (sitemap.xml) but never the dot inside a (.*) capture group.
const patternToRe = (src) => new RegExp(
  `^${src.split('(.*)').map((seg) => seg.replace(/\./g, '\\.')).join('(.*)')}$`,
);
const headerRules = (vercel.headers || []).map((h) => ({ re: patternToRe(h.source), headers: h.headers }));
const rewriteRules = (vercel.rewrites || []).map((r) => ({ re: patternToRe(r.source), destination: r.destination }));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

let routerHandler = null;
async function loadRouter() {
  // Test env only. Production-reaching env is removed so the harness
  // can never call the real Supabase/Upstash/Gemini/EmailJS.
  const scrub = [
    'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'VITE_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY', 'SERVICE_ROLE_KEY',
    'SUPABASE_SECRET_KEY', 'SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY',
    'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'GEMINI_API_KEY',
    'EMAILJS_PRIVATE_KEY', 'RESEND_API_KEY', 'CRON_SECRET', 'VERCEL_ENV',
    'ADMIN_BOOTSTRAP_PASSWORD', 'SITE_URL', 'VITE_SITE_URL',
  ];
  for (const k of scrub) delete process.env[k];
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_OWNER_EMAIL = 'owner@example.invalid';
  process.env.ADMIN_SESSION_SECRET = 'closure-harness-dummy-secret-0123456789';
  process.env.ADMIN_LOGIN_ALLOW_MEMORY_RATE_LIMIT = '1';
  process.env.TURNSTILE_SECRET_KEY = 'closure-harness-dummy-turnstile-secret';
  const mod = await import('../api/router.ts');
  routerHandler = mod.default;
}

function applyVercelHeaders(pathname, res) {
  for (const rule of headerRules) {
    if (rule.re.test(pathname)) {
      for (const h of rule.headers) res.setHeader(h.key, h.value);
    }
  }
}

async function startLocalServer() {
  await loadRouter();
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(u.pathname);
      applyVercelHeaders(pathname, res);

      // Rewrites first (Vercel order: filesystem wins for real files
      // except the explicit sitemap/robots/api rewrites, which name
      // paths that no longer exist as files).
      let dest = null;
      for (const rule of rewriteRules) {
        const m = pathname.match(rule.re);
        if (m) { dest = rule.destination.replace(/\$(\d)/g, (_, n) => m[Number(n)] ?? ''); break; }
      }
      if (dest && dest.startsWith('/api/router')) {
        const du = new URL(dest, 'http://127.0.0.1');
        const query = { ...Object.fromEntries(u.searchParams.entries()), ...Object.fromEntries(du.searchParams.entries()) };
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const raw = Buffer.concat(chunks).toString('utf8');
        let body = raw;
        if (raw && (req.headers['content-type'] || '').includes('application/json')) {
          try { body = JSON.parse(raw); } catch { body = raw; }
        }
        let status = 200;
        const apiRes = {
          status(code) { status = code; return apiRes; },
          setHeader(name, value) { res.setHeader(name, value); },
          json(payload) {
            if (!res.headersSent) res.writeHead(status, { 'content-type': 'application/json' });
            res.end(JSON.stringify(payload ?? {}));
          },
          send(payload) { if (!res.headersSent) res.writeHead(status); res.end(String(payload ?? '')); },
          end(payload) { if (!res.headersSent) res.writeHead(status); res.end(payload ?? ''); },
        };
        await routerHandler(
          { method: req.method, headers: req.headers, body, query, url: req.url },
          apiRes,
        );
        if (!res.writableEnded) { res.writeHead(status); res.end('{}'); }
        return;
      }
      const serveFile = (file, status = 200) => {
        res.writeHead(status, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
        res.end(readFileSync(file));
      };
      if (dest === '/index.html') return serveFile(join(DIST, 'index.html'));
      const file = join(DIST, pathname === '/' ? 'index.html' : pathname);
      if (file.startsWith(DIST) && existsSync(file) && statSync(file).isFile()) return serveFile(file);
      // Unknown route: real 404 with the static 404 page. NOTE: no
      // vercel.json rule forces 403 for *.map, so a missing map is a
      // 404 here — reported as-is, never simulated into a pass.
      const notFound = join(DIST, '404.html');
      if (existsSync(notFound)) return serveFile(notFound, 404);
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('404');
    } catch (err) {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, errorCode: 'harness_error', message: String(err).slice(0, 200) }));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

// ------------------------------------------------------------------ fetch
async function probe(base, path, init = {}) {
  const started = Date.now();
  try {
    const res = await fetch(`${base}${path}`, { redirect: 'manual', ...init });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* text body */ }
    return { status: res.status, headers: res.headers, text, json, ms: Date.now() - started };
  } catch (err) {
    return { status: 0, headers: new Headers(), text: '', json: null, ms: Date.now() - started, error: String(err).slice(0, 160) };
  }
}
const postJson = (body, headers = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

// ----------------------------------------------------------------- chrome
function findChrome() {
  const candidates = [process.env.CHROME_BIN].filter(Boolean);
  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(cache)) {
    for (const d of readdirSync(cache)) {
      candidates.push(join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
      candidates.push(join(cache, d, 'chrome-linux', 'chrome'));
    }
  }
  candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome');
  return candidates.find((c) => existsSync(c)) || null;
}

async function chromeChecks(base) {
  const chromeBin = findChrome();
  if (!chromeBin) return null;
  const profile = mkdtempSync(join(tmpdir(), 'closure-chrome-'));
  const chrome = spawn(chromeBin, [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('chrome ws timeout')), 20000);
      chrome.stderr.on('data', (d) => {
        const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(to); resolve(m[1]); }
      });
      chrome.on('exit', (c) => { clearTimeout(to); reject(new Error(`chrome exited ${c}`)); });
    });
    const ws = new WebSocket(wsUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let nextId = 1;
    const pending = new Map();
    const consoleErrors = [];
    const requestUrls = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(String(msg.params?.exceptionDetails?.text || 'exception').slice(0, 160));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        consoleErrors.push((msg.params.args || []).map((a) => a.value || a.description || '').join(' ').slice(0, 160));
      } else if (msg.method === 'Network.requestWillBeSent') {
        requestUrls.push(msg.params?.request?.url || '');
      }
    };
    const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
    const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    const S = (method, params) => cdp(method, params, sessionId);
    await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
    const evaluate = async (expr) => {
      const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'evaluate failed');
      return r.result.value;
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const results = {};
    for (const [label, w, h, path] of [
      ['390x844 home', 390, 844, '/'],
      ['1280x720 home', 1280, 720, '/'],
      ['390x844 gate', 390, 844, '/#secret-admin'],
    ]) {
      consoleErrors.length = 0;
      await S('Emulation.setDeviceMetricsOverride', {
        width: w, height: h, deviceScaleFactor: 1, mobile: w < 768,
      });
      await S('Page.navigate', { url: `${base}${path}` });
      await sleep(4500);
      if (label.includes('gate')) {
        // Session probe 401 -> gate form; poll briefly for inputs.
        for (let i = 0; i < 16; i += 1) {
          const n = await evaluate(`document.querySelectorAll('input').length`).catch(() => 0);
          if (n > 0) break;
          // Primary state is Google-first; password inputs render
          // after the secondary toggle.
          await evaluate(`(() => { const b = [...document.querySelectorAll('button')]
            .find((x) => /باسورد|كلمة السر|password/i.test(x.textContent || ''));
            if (b) b.click(); return Boolean(b); })()`).catch(() => false);
          await sleep(500);
        }
      }
      const m = await evaluate(`(() => {
        const de = document.documentElement;
        const inputs = [...document.querySelectorAll('input')].map((i) => getComputedStyle(i).fontSize);
        const submit = document.querySelector('button[type="submit"]');
        return {
          innerWidth, docScrollWidth: de.scrollWidth,
          overflowX: de.scrollWidth - innerWidth,
          inputFontSizes: inputs,
          submitDisabled: submit ? submit.disabled : null,
          textLen: document.body.innerText.length,
        };
      })()`);
      results[label] = { ...m, consoleErrors: [...consoleErrors] };
    }
    ws.close();
    return { results, requestUrls };
  } finally {
    chrome.kill('SIGKILL');
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* tmp */ }
  }
}

// -------------------------------------------------------------------- run
async function main() {
  console.log(`Audit closure verifier — mode=${MODE}${MODE === 'live' ? ` base=${LIVE_BASE}` : ' (dist + vercel.json simulation + in-process router, test env)'}`);
  console.log('Non-destructive: no synthetic orders, no prod admin hammering; 429 exercised locally only.');
  if (MODE === 'local') {
    console.log('LIMIT: local headers/rewrites/404 are a vercel.json simulation, not Vercel edge proof.');
    console.log('LIMIT: Turnstile 403 = dummy secret + missing token (pre-siteverify); real widget token unverified here.');
  }

  let server = null;
  let base = LIVE_BASE;
  if (MODE === 'local') {
    const started = await startLocalServer();
    server = started.server;
    base = started.base;
    console.log(`local base ${base}`);
  }

  try {
    // ------------------------------------------------------ HTTP probes
    const home = await probe(base, '/');
    add('M3', 'home serves SPA shell', ok(home.status === 200 && home.text.includes('id="root"')),
      `GET / -> ${home.status}`);

    // Security headers (B3-B6 + CORP/Referrer/Permissions inventory)
    const hdr = (n) => home.headers.get(n) || '';
    add('B3', 'HSTS', ok(/max-age=\d+/.test(hdr('strict-transport-security'))),
      hdr('strict-transport-security') || 'missing');
    const csp = hdr('content-security-policy');
    add('B4', 'CSP present, frame-ancestors none, no unsafe-eval',
      ok(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'") && !csp.includes('unsafe-eval')),
      csp ? `connect-src/img-src allowlists present=${/connect-src/.test(csp) && /img-src/.test(csp)}` : 'missing');
    add('B5', 'X-Frame-Options DENY', ok(hdr('x-frame-options').toUpperCase() === 'DENY'), hdr('x-frame-options') || 'missing');
    add('B6', 'nosniff', ok(hdr('x-content-type-options') === 'nosniff'), hdr('x-content-type-options') || 'missing');
    add('B4', 'CORP same-origin default + Referrer/Permissions policies',
      ok(hdr('cross-origin-resource-policy') === 'same-origin' && Boolean(hdr('referrer-policy')) && Boolean(hdr('permissions-policy'))),
      `CORP=${hdr('cross-origin-resource-policy') || '-'} RP=${hdr('referrer-policy') || '-'} PP=${hdr('permissions-policy') ? 'set' : '-'}`);

    // Unknown routes: real 404 (page + api)
    const unknownPage = await probe(base, '/definitely-not-a-route-closure-probe');
    add('M3', 'unknown page route real 404', ok(unknownPage.status === 404), `GET /definitely-not-a-route-closure-probe -> ${unknownPage.status}`);
    const unknownApi = await probe(base, '/api/definitely-not-a-route-closure-probe');
    add('M3', 'unknown api route real 404', ok(unknownApi.status === 404 && unknownApi.json?.errorCode === 'route_not_found'),
      `GET /api/definitely-not-a-route-closure-probe -> ${unknownApi.status} ${unknownApi.json?.errorCode || ''}`);

    // Clean routes
    for (const p of ['/templates', '/store/kutla-studio', '/demo/kutla-studio']) {
      const r = await probe(base, p);
      add('M3', `clean route ${p}`, ok(r.status === 200 && r.text.includes('id="root"')), `GET ${p} -> ${r.status}`);
    }

    // Source maps
    const mapFiles = walk(DIST, ['.map']).length;
    const mapProbe = await probe(base, '/assets/index-closure-probe.js.map');
    add('B7', 'source maps not in dist', ok(mapFiles === 0), `${mapFiles} .map file(s) in dist`);
    add('B7', 'source map request 403',
      mapProbe.status === 403 ? 'CLOSED' : (mapProbe.status === 404 && mapFiles === 0 ? 'PARTIAL' : 'FAIL'),
      `GET /assets/index-closure-probe.js.map -> ${mapProbe.status}` +
      (mapProbe.status === 404 ? ' (no explicit 403 rule in vercel.json; exposure nil because no maps ship)' : ''));

    // CORS external origin
    const cors = await probe(base, '/api/health', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' },
    });
    add('B8', 'CORS external origin 403, no ACAO',
      ok(cors.status === 403 && !cors.headers.get('access-control-allow-origin')),
      `OPTIONS /api/health Origin evil.example -> ${cors.status} ACAO=${cors.headers.get('access-control-allow-origin') || 'absent'}`);

    // security.txt
    const sec = await probe(base, '/.well-known/security.txt');
    const secOk = sec.status === 200
      && /^Contact: mailto:security@/m.test(sec.text)
      && /^Expires: /m.test(sec.text)
      && /^Preferred-Languages: /m.test(sec.text)
      && /^Canonical: https:\/\//m.test(sec.text)
      && !/@gmail\.com/i.test(sec.text);
    add('SEC', 'security.txt fields, no personal email', ok(secOk),
      `GET /.well-known/security.txt -> ${sec.status} content-type=${sec.headers.get('content-type') || '-'}` +
      ' (mailbox/domain liveness is PARTIAL until sketchorder.net + mail are live)');

    // sitemap / robots
    const sitemap = await probe(base, '/sitemap.xml');
    add('M3', 'dynamic sitemap.xml',
      ok(sitemap.status === 200 && sitemap.text.includes('<urlset') && /xml/.test(sitemap.headers.get('content-type') || '')),
      `GET /sitemap.xml -> ${sitemap.status} ${sitemap.headers.get('content-type') || '-'} cache=${sitemap.headers.get('cache-control') || '-'}`);
    const robots = await probe(base, '/robots.txt');
    add('M3', 'dynamic robots.txt',
      ok(robots.status === 200 && robots.text.includes('User-agent:') && robots.text.includes('Sitemap:')),
      `GET /robots.txt -> ${robots.status} ${robots.headers.get('content-type') || '-'}`);

    // Turnstile 403 no-token (single probe; local dummy secret / live real)
    const ts = await probe(base, '/api/admin/login',
      postJson({ email: 'nobody@example.invalid', password: 'closure-probe' },
        MODE === 'local' ? { 'x-forwarded-for': '198.51.100.10' } : {}));
    add('S1', 'admin login no Turnstile token -> 403 exact shape',
      ok(ts.status === 403 && ts.json?.code === 'turnstile_failed' && typeof ts.json?.messageAr === 'string'),
      `POST /api/admin/login (no token) -> ${ts.status} code=${ts.json?.code || '-'} rate-limit=${ts.headers.get('x-ratelimit-limit') || '-'}`);
    add('S2', 'rate headers on login response',
      ok(Boolean(ts.headers.get('x-ratelimit-limit')) && ts.headers.get('x-ratelimit-remaining') !== null),
      `X-RateLimit-Limit=${ts.headers.get('x-ratelimit-limit') || '-'} Remaining=${ts.headers.get('x-ratelimit-remaining') ?? '-'}`);

    // Generic 401 single probe (local dev-pass only; live masked)
    if (MODE === 'local') {
      const saved = process.env.TURNSTILE_SECRET_KEY;
      delete process.env.TURNSTILE_SECRET_KEY;
      try {
        const g = await probe(base, '/api/admin/login',
          postJson({ email: 'nobody@example.invalid', password: 'closure-probe' },
            { 'x-forwarded-for': '198.51.100.11' }));
        add('S3', 'generic 401, no enumeration shape',
          ok(g.status === 401 && g.json?.code === 'invalid_credentials'
            && !JSON.stringify(g.json).toLowerCase().includes('owner')),
          `POST /api/admin/login (dev-pass, non-owner) -> ${g.status} code=${g.json?.code || '-'} (byte-identity across variants: evidence api-probe phase B/D)`);
      } finally {
        process.env.TURNSTILE_SECRET_KEY = saved;
      }
      // 429 local only: 6 missing-token attempts, isolated bucket.
      const statuses = [];
      for (let i = 0; i < 6; i += 1) {
        const r = await probe(base, '/api/admin/login',
          postJson({ email: `closure-probe-${i}@example.invalid`, password: 'closure-probe' },
            { 'x-forwarded-for': '198.51.100.12' }));
        statuses.push(r.status);
        if (i === 5) {
          add('S2', '429 within 6 attempts + Retry-After (global bucket shared with earlier probes; exact 403x5->429 = evidence api-probe phase A, fresh process)',
            ok(r.status === 429 && Number(r.headers.get('retry-after')) > 0),
            `statuses=${statuses.join(',')} Retry-After=${r.headers.get('retry-after') || '-'}`);
        }
      }
    } else {
      add('S3', 'generic 401 live', 'UNVERIFIED',
        'masked by Turnstile 403 by design; proven locally (dev-pass) + evidence phases B/D');
      add('S2', '429 live', 'UNVERIFIED', 'never hammer prod admin login; local harness only');
    }

    // Admin session without cookie -> generic 401 (single probe)
    const sess = await probe(base, '/api/admin/session');
    add('M5', 'GET /api/admin/session without cookie -> 401',
      ok(sess.status === 401), `GET /api/admin/session -> ${sess.status} code=${sess.json?.errorCode || '-'}`);

    // analyze-niche empty body -> 400 (single, non-destructive)
    const an = await probe(base, '/api/brand-preview/analyze-niche', postJson({}));
    add('L6', 'analyze-niche empty body -> 400 invalid_request',
      ok(an.status === 400 && an.json?.code === 'invalid_request'),
      `POST /api/brand-preview/analyze-niche {} -> ${an.status} code=${an.json?.code || '-'} rate-limit=${an.headers.get('x-ratelimit-limit') || '-'} bytes=${an.text.length}`);
    add('B9', 'analyze-niche rate headers',
      ok(Boolean(an.headers.get('x-ratelimit-limit'))),
      `X-RateLimit-Limit=${an.headers.get('x-ratelimit-limit') || '-'} Remaining=${an.headers.get('x-ratelimit-remaining') ?? '-'}`);

    // ---------------------------------------------------- static checks
    const distEmail = grepCount(['dist'], ADMIN_EMAIL_RE);
    const srcEmail = grepCount(['src', 'api', 'config'], ADMIN_EMAIL_RE);
    add('S3', 'admin email 0 in dist', ok(distEmail.hits === 0), `${distEmail.hits} hit(s) ${distEmail.where.join(',')}`);
    add('S3', 'admin email 0 in src/api/config', ok(srcEmail.hits === 0), `${srcEmail.hits} hit(s) ${srcEmail.where.join(',')}`);

    const distFounder = grepCount(['dist'], FOUNDER_RE);
    const srcFounder = grepCount(['src', 'config'], FOUNDER_RE);
    add('M2', 'founder numbers 0 in dist', ok(distFounder.hits === 0), `${distFounder.hits} hit(s) ${distFounder.where.join(',')}`);
    add('M2', 'founder numbers 0 in src/config', ok(srcFounder.hits === 0), `${srcFounder.hits} hit(s) ${srcFounder.where.join(',')}`);
    add('M2', 'demo synthetic number + server payment-settings route',
      ok(grepCount(['src'], /01000000000/g).hits > 0 && existsSync(join(ROOT, 'api/_lib/handlers/platform-payment-settings.ts'))),
      `synthetic demo hits=${grepCount(['src'], /01000000000/g).hits}, handler exists=${existsSync(join(ROOT, 'api/_lib/handlers/platform-payment-settings.ts'))}`);

    // Bypass phrases: a hit in shipped code/UI copy fails; a hit in
    // a server comment documenting the verified-identity skip is
    // classified, not counted as a client bypass.
    let bypassCode = 0; let bypassComment = 0; const bypassWhere = [];
    for (const d of ['src', 'api', 'config', 'dist']) {
      for (const f of walk(join(ROOT, d), TEXT_EXTS)) {
        let text; try { text = readFileSync(f, 'utf8'); } catch { continue; }
        for (const line of text.split('\n')) {
          BYPASS_RE.lastIndex = 0;
          if (!BYPASS_RE.test(line)) continue;
          const t = line.trim();
          if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) bypassComment += 1;
          else { bypassCode += 1; if (bypassWhere.length < 3) bypassWhere.push(f.replace(`${ROOT}/`, '')); }
        }
      }
    }
    add('S1', 'bypass phrases 0 in shipped code/UI (comments classified)',
      ok(bypassCode === 0),
      `code hits=${bypassCode} ${bypassWhere.join(',')} comment hits=${bypassComment} (verified-identity skip documentation)`);
    add('S1', 'TURNSTILE_ENFORCE never read from env',
      ok(grepCount(['src', 'api', 'config'], /(process\.env|import\.meta\.env|env\(\))[^;\n]*TURNSTILE_ENFORCE/g).hits === 0),
      'env-read grep = 0 (comments/UI copy may still name it)');

    const sr = grepCount(['dist'], SERVICE_ROLE_RE);
    add('S3', 'no service_role key pattern in dist', ok(sr.hits === 0), `${sr.hits} hit(s) ${sr.where.join(',')}`);

    add('M5', 'signInWithPassword 0 in src/api/config',
      ok(grepCount(['src', 'api', 'config'], /signInWithPassword/g).hits === 0),
      'dist may contain the supabase-js library internal — not counted');
    add('M5', "credentials:'include' on admin calls; no admin token setItem",
      ok(grepCount(['src'], /credentials:\s*'include'/g).hits > 0
        && grepCount(['src'], /localStorage\.setItem\([^)]*(admin|ADMIN)/g).hits === 0),
      `include hits=${grepCount(['src'], /credentials:\s*'include'/g).hits}`);
    add('S2', 'audit hashed_ip/UA/method/outcome + lockout code present',
      partialIf(/hashed_ip/.test(read('api/_lib/handlers/admin-login.ts') + read('api/_lib/admin-guard.ts'))
        && /lock/i.test(read('api/_lib/handlers/admin-login.ts'))),
      'static presence only; durable Postgres path = evidence stub + live UNVERIFIED');

    const distIndex = read('dist/index.html');
    add('L5', 'viewport meta exact, no zoom ban',
      ok(distIndex.includes('content="width=device-width, initial-scale=1.0, viewport-fit=cover"')
        && !/maximum-scale|user-scalable/.test(distIndex)),
      (distIndex.match(/name="viewport"[^>]*>/) || ['missing'])[0]);
    add('L5', 'touch-action manipulation present',
      ok(/touch-action:\s*manipulation/.test(read('src/index.css'))), 'src/index.css');
    add('L1', 'hreflang ar/en/x-default only in dist',
      ok((distIndex.match(/hreflang=/g) || []).length === 3
        && !/hreflang="(fr|de|es)"/.test(distIndex)),
      (distIndex.match(/hreflang="[^"]*"/g) || []).join(' '));
    add('M3', 'canonical present, no __SITE_URL__ placeholder in dist',
      ok(/rel="canonical" href="https:\/\//.test(distIndex) && !distIndex.includes('__SITE_URL__')),
      (distIndex.match(/rel="canonical"[^>]*>/) || ['missing'])[0]);
    add('M3', 'hash canonicalizer + clean-route handling in src',
      partialIf(/location\.hash|hashchange/.test(grepCount(['src'], /location\.hash/g).hits ? 'location.hash' : '')
        || grepCount(['src'], /#\/store\/|hash.*canonical|canonical.*hash/gi).hits > 0),
      'static only; behaviour = stage-3 evidence');
    add('M1', 'preview chrome gated on ?preview=1 / studio (static)',
      partialIf(/preview=1|showPreviewChrome/.test(read('src/App.tsx') + read('src/components/DemoStorefront.tsx'))),
      'App.tsx + DemoStorefront.tsx gate present; rendered absence = chrome/evidence');
    add('L2', 'store gate states present (not_found/pending/suspended/archived)',
      partialIf(['not_found', 'pending', 'suspended', 'archived'].every(
        (s) => grepCount(['src'], new RegExp(s, 'g')).hits > 0)),
      'static presence; rendered proof = evidence l2-store-gate-probe.log');
    add('L3', 'checkout autocomplete/labels present (static)',
      partialIf(grepCount(['src'], /autoComplete=/g).hits >= 5),
      `autoComplete hits=${grepCount(['src'], /autoComplete=/g).hits}; representative headless assert = stage-2 evidence`);
    add('L4', 'support orb safe-area offsets present (static)',
      partialIf(/safe-area-inset-bottom/.test(read('src/components/support/orbPosition.ts'))),
      'orbPosition.ts; bbox intersection = stage-2 evidence');
    add('L6', "Turnstile action brand_preview_ai wired",
      ok(/brand_preview_ai/.test(read('api/_lib/handlers/brand-preview-analyze-niche.ts'))),
      'handler static; unauth no-token path reaches it only after validation');
    add('L7', 'no anon PII select on tenant_stores base in src (static)',
      ok(grepCount(['src'], /from\(['"]tenant_stores['"]\)[\s\S]{0,120}owner_(email|phone)/g).hits === 0),
      'network proof = evidence l7-network-probe.log (0 base/0 PII-asking, 4 routes)');
    add('B2', 'public_tenant_stores is a public read path (src + sitemap)',
      partialIf(grepCount(['src', 'api'], /public_tenant_stores/g).hits > 0),
      `hits=${grepCount(['src', 'api'], /public_tenant_stores/g).hits}; live view grants = anon probe / UNVERIFIED without key`);
    const apiFiles = readdirSync(join(ROOT, 'api')).filter((f) => f.endsWith('.ts'));
    add('B10', 'single Vercel function file', ok(apiFiles.length === 1 && apiFiles[0] === 'router.ts'),
      `api/*.ts = ${apiFiles.join(',')}; vercel.json functions=${Object.keys(vercel.functions || {}).join(',')}`);
    const stageSql = ['supabase/stage1-admin-fortress.sql', 'supabase/stage3-store-status.sql']
      .map((f) => read(f)).join('\n');
    add('B11', 'stage SQL additive (no drop table / delete / truncate)',
      partialIf(stageSql.length > 0 && !/\b(drop\s+table|truncate|delete\s+from)\b/i.test(stageSql)),
      'stage1-admin-fortress.sql + stage3-store-status.sql static scan; live apply = parent/Kareem gate');

    // ---------------------------------------------- anon RLS (optional)
    const anonKey = process.env.SUPABASE_ANON_KEY || '';
    const supaUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
    const sensitive = ['tenant_stores', 'admin_settings', 'admin_audit_logs', 'admin_backups',
      'website_orders', 'store_orders', 'api_rate_limits', 'user_state'];
    if (anonKey && supaUrl) {
      for (const table of sensitive) {
        const r = await probe(supaUrl, `/rest/v1/${table}?select=*&limit=1`, {
          headers: { apikey: anonKey, authorization: `Bearer ${anonKey}` },
        });
        add('B1', `anon SELECT ${table} denied`,
          (r.status === 401 || r.status === 403) ? 'CLOSED' : 'FAIL',
          `GET /rest/v1/${table} -> ${r.status} (401 expected; 403 also denies)`);
      }
      const view = await probe(supaUrl, '/rest/v1/public_tenant_stores?select=subdomain&limit=1', {
        headers: { apikey: anonKey, authorization: `Bearer ${anonKey}` },
      });
      add('B2', 'anon SELECT public_tenant_stores (sanitized view) allowed',
        view.status === 200 ? 'CLOSED' : 'PARTIAL',
        `GET /rest/v1/public_tenant_stores -> ${view.status}`);
    } else {
      add('B1', 'anon 401 sensitive tables', 'UNVERIFIED',
        'SUPABASE_ANON_KEY/SUPABASE_URL not provided — never embedded, never guessed');
    }

    add('S1', 'real Turnstile widget token mint + siteverify success', 'UNVERIFIED',
      'needs live widget on a real browser/device; local probe is missing-token only');
    add('M5', 'cookie attributes HttpOnly/Secure/Strict/Path=/api/Max-Age=14400',
      partialIf(/sketch_admin_session/.test(read('api/_lib/admin-session.ts'))
        && /HttpOnly/.test(read('api/_lib/admin-session.ts'))),
      'static + evidence unit/api probes; live Set-Cookie needs a real login (never probed)');
    add('L6', 'dual buckets 15/min IP + 10/min identity, response size cap',
      partialIf(/IP_RATE_LIMIT|15/.test(read('api/_lib/handlers/brand-preview-analyze-niche.ts'))),
      'static constants; 429-by-bucket + anime/fashion byte sizes = stage-4 evidence, not re-run here');
    add('L1', 'EN parity across chrome/BrandPreview (rendered)', 'PARTIAL',
      'hreflang proven above; rendered parity = evidence l1-scan-final.txt (residual Arabic strings listed there)');
    add('M2', 'Buy/FAQ/gateway fetch payment settings with loading/error states', 'PARTIAL',
      'numbers scrubbed + handler exists; rendered fetch states = stage-2 evidence');
    add('L7', 'portal authenticated API owner-scoping (rendered/handler)', 'PARTIAL',
      'handler proof = evidence l7-portal-handler-probe.log; not re-run with credentials here');
    add('L5', 'pinch zoom on real iPhone', 'UNVERIFIED',
      'meta + touch-action proven; device gesture = Kareem iPhone check');
    add('M4', 'gate on real iPhone (widget render, 300px Turnstile)', 'UNVERIFIED',
      'headless overflow proven below; real widget/device = Kareem iPhone check');

    // ---------------------------------------------------------- chrome
    let chrome = null;
    try { chrome = await chromeChecks(base); } catch (err) {
      console.log(`chrome checks unavailable: ${String(err).slice(0, 160)}`);
    }
    if (chrome) {
      for (const [label, m] of Object.entries(chrome.results)) {
        add(label.includes('gate') ? 'M4' : 'M4', `overflow ${label}`,
          m.overflowX <= 0 ? 'CLOSED' : 'FAIL',
          `docScrollWidth=${m.docScrollWidth} innerWidth=${m.innerWidth} overflowX=${m.overflowX} textLen=${m.textLen}`);
        add('M4', `JS console errors ${label}`,
          m.consoleErrors.length === 0 ? 'CLOSED' : 'PARTIAL',
          m.consoleErrors.length ? m.consoleErrors.slice(0, 2).join(' | ') : '0 console errors');
      }
      const gate = chrome.results['390x844 gate'];
      if (gate) {
        add('M4', 'gate inputs 16px (when rendered)',
          gate.inputFontSizes.length === 0 ? 'UNVERIFIED'
            : (gate.inputFontSizes.every((/** @type {string} */ s) => s === '16px') ? 'CLOSED' : 'FAIL'),
          `input font sizes=${gate.inputFontSizes.join(',') || 'none rendered'} submitDisabled=${gate.submitDisabled}`);
      }
      const tenantReqs = chrome.requestUrls.filter((u) => /\/rest\/v1\/tenant_stores(\?|$)/.test(u));
      add('L7', 'chrome network: no base tenant_stores REST reads',
        ok(tenantReqs.length === 0), `${tenantReqs.length} base-table request(s) across home/gate loads`);
    } else {
      add('M4', 'overflow/JS errors 390x844 + 1280x720', 'UNVERIFIED',
        'no headless Chrome found (set CHROME_BIN)');
    }
  } finally {
    if (server) server.close();
  }

  // ------------------------------------------------------------ verdicts
  const verdictOf = (/** @type {string} */ id) => {
    const mine = checks.filter((c) => c.id === id);
    if (mine.length === 0) return 'UNVERIFIED';
    if (mine.some((c) => c.status === 'FAIL')) return 'FAIL';
    if (mine.some((c) => c.status === 'PARTIAL')) return 'PARTIAL';
    if (mine.some((c) => c.status === 'UNVERIFIED')) {
      return mine.some((c) => c.status === 'CLOSED') ? 'PARTIAL' : 'UNVERIFIED';
    }
    return 'CLOSED';
  };
  console.log('\n--- subchecks ---');
  for (const c of checks) console.log(`${c.status.padEnd(10)} ${c.id.padEnd(4)} ${c.name} — ${c.detail}`);
  console.log('\n--- findings (15) ---');
  for (const [id, title] of FINDINGS) console.log(`${verdictOf(id).padEnd(10)} ${id.padEnd(4)} ${title}`);
  console.log('\n--- baseline controls (11, RECONSTRUCTED list — exact spec list was not in worker context) ---');
  for (const [id, title] of BASELINES) console.log(`${verdictOf(id).padEnd(10)} ${id.padEnd(4)} ${title}`);

  const all = [...FINDINGS, ...BASELINES].map(([id]) => verdictOf(id));
  /** @type {Record<string, number>} */
  const counts = {};
  for (const v of all) counts[v] = (counts[v] || 0) + 1;
  console.log(`\nSummary: ${JSON.stringify(counts)} of 26 (15 findings + 11 reconstructed baselines), mode=${MODE}`);
  const failed = all.includes('FAIL');
  const incomplete = all.some((v) => v === 'PARTIAL' || v === 'UNVERIFIED');
  process.exit(failed || (STRICT && incomplete) ? 1 : 0);
}

main().catch((err) => {
  console.error(`harness error: ${String(err).slice(0, 300)}`);
  process.exit(2);
});
