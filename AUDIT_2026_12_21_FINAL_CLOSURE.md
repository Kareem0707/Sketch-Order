# Audit 2026-12-21 — Final Closure (Stages 1–4, local only)

Status at writing: **local batch, not pushed, not deployed, no live SQL
applied.** Push remains gated on: full batch gates + Gemini supervisor
review + Kareem beside the approval card. Nothing in this document
claims "live".

Verdict definitions (never forced):

- **CLOSED** — proof exists in the evidence files or in the closure
  script run recorded below (local proof; live deploy is a separate
  gate, listed under Partials).
- **PARTIAL** — part proven, part static-only / stub-only / device- or
  live-dependent.
- **UNVERIFIED** — no proof available in this context.
- **FAIL** — proof shows the opposite.

Evidence base: `~/workspace/sketch-order-stage1-2026-12-21/`
(acceptance matrices for stages 1–4 — note: the matrices themselves
still read `pending`; verdicts below come from the evidence files and
this worker's own script run, not from matrix sign-off) plus
`scripts/verify-2026-12-21-audit-closure.mjs` run locally
2026-12-21 evening (see "Closure script run").

> **Baseline list is RECONSTRUCTED.** The exact spec list of the 11
> baseline controls was not in this worker's context. B1–B11 below are
> reconstructed from audit context (RLS anon 401, public_tenant_stores
> view, HSTS, CSP, X-Frame-Options, nosniff, source maps 403, CORS
> external reject, existing rate limits, single Vercel function,
> zero-data-loss/additive SQL). Parent: confirm/replace against the
> spec before treating B-numbering as canonical.

## ملخص تنفيذي

المراحل الأربع (Stage 1–4) اتنفذت محلياً بس، ولسه مفيش push ولا deploy
ولا SQL اتطبق على اللايف. من الـ15 ملاحظة: 3 مقفولين بدليل كامل محلياً
(S3 الرد العام 401 ومسح إيميل الأدمن من الباندل، L2 صفحات حالة المتجر،
L7 منع قراءة بيانات التجار PII من الأنن)، و12 جزئيين (PARTIAL) — أغلبهم
مثبت محلياً أو بـ stub ولسه ناقصهم إثبات لايف أو على آيفون كريم الحقيقي
(ويدجت Turnstile الحقيقي، الـ rate limit على Postgres الحقيقي، قفل
الـ10 محاولات، pinch zoom). مفيش FAIL. من الـ11 baseline (قائمة
مُعاد بناؤها من سياق الأوديت، مش القائمة الرسمية): 7 مقفولين محلياً،
3 جزئيين، وواحد UNVERIFIED (RLS anon 401 — محتاج anon key يتوفر
للتحقق، ومش هنخمّنه). ملحوظة صريحة: طلب source map بيرجع 404 مش 403
(مفيش قاعدة 403 في vercel.json) — بس مفيش أي .map في dist أصلاً
فالتعرض صفر. سكربت الإغلاق اشتغل محلياً وخرج بـ exit 0 (من غير FAIL)،
وهو غير مدمّر تماماً: مفيش طلبات وهمية ولا ضرب على أدمن اللايف،
والـ429 بيتمرن محلياً بس.

## Findings 15/15

| ID | Finding | Verdict | Exact proof | Remaining |
|---|---|---|---|---|
| S1 | Turnstile bypass removed, fail-closed server | PARTIAL | Evidence unit probes 28/28 (wrong action/hostname/stale/future/unreachable/missing-secret all reject; `TURNSTILE_ENFORCE=0` does not downgrade); API probe missing/invalid token → 403 exact 4-key shape; closure script: POST /api/admin/login no token → 403 `turnstile_failed`, bypass phrases 0 in shipped code/UI (1 comment hit documenting verified-identity skip, classified), TURNSTILE_ENFORCE env-read grep 0 | Real widget render + token mint + siteverify success on live/device UNVERIFIED (headless widget showed Arabic retry, iframe absent) |
| S2 | Admin login dual rate limit, audit, lockout | PARTIAL | Evidence API probe 27/27: 403×5 → 429 on 6th (fresh process), `X-RateLimit-Limit: 5`, Remaining 4→0, Retry-After=900, headers on 403/401/429/500/503/200; audit rows in stub with hashed_ip 64-hex + UA + method + outcome; progressive delay 552/1041/2036/2004ms; closure script 429 within 6 attempts (global bucket shared with earlier probes: 403,403,403,429,429,429) + headers | Durable buckets/audit against real Postgres RPC = stub only; 10-fail lockout not driven end-to-end; live never hammered (by design) |
| S3 | Generic 401, admin email scrubbed | CLOSED | Evidence phases B/D: empty / non-owner / owner-empty-pw / invalid-Google / owner-wrong-pw all byte-identical `invalid_credentials` body; closure script generic 401 (dev-pass) + admin email 0 hits in dist and 0 in src/api/config, no service_role key pattern in dist. Note timing: evidence greps (18:06 UTC) found 56 email hits in the then-fresh dist via bundled `master-cloud-sync.sql` `?raw`; current dist (rebuilt 18:45 UTC) = 0 | Live generic-401 is masked by Turnstile 403 by design (not a gap); re-grep after final build before push |
| M1 | Preview toolbar hidden public, i18n integrity | PARTIAL | Closure script static: `?preview=1`/`showPreviewChrome` gate present in App.tsx + DemoStorefront.tsx; clean demo/store routes serve 200 | No rendered headless proof (kutla-studio/inferno AR/EN, 0 preview chrome, 0 raw keys) in evidence context; matrix M1a–c still pending |
| M2 | Founder numbers out of src/dist, server-sourced | PARTIAL | Closure script: founder numbers 0 in dist, 0 in src/config; synthetic demo number present (16 hits); `platform-payment-settings` handler exists; demo WhatsApp toast is now the exact Stage 2 M2 copy `هذه معاينة تجريبية — عند تفعيل متجرك سيتحول هذا الزر تلقائياً لرقم واتساب متجرك` (`src/lib/storeContact.tsx:32`, sole intercept copy, also used by templateCardComposition) | Buy/FAQ/gateway fetch loading/error states + toast not rendered-proven in evidence context |
| M3 | SITE_URL, clean routes, hash canonicalizer, sitemap/robots | PARTIAL | Closure script: `/templates`, `/store/kutla-studio`, `/demo/kutla-studio` → 200; unknown page → real 404, unknown api → 404 `route_not_found`; `/sitemap.xml` 200 XML + cache header, `/robots.txt` 200 with Sitemap line; canonical `https://sketchorder.vercel.app/`, no `__SITE_URL__` placeholder in dist; `DOMAIN_CUTOVER_CHECKLIST.md` exists, no active redirect | Local vercel.json simulation ≠ Vercel edge proof; hash-canonicalizer behaviour static-only here; sketchorder.net cutover intentionally NOT active |
| M4 | Admin gate mobile layout | PARTIAL | Evidence mobile gate 360/390/430: single column, card 328/358/398px, gate offenders 0, docScrollWidth = innerWidth, inputs 16px, submit disabled without token, Turnstile wrap 300×65 (290 @360) above submit, 6 screenshots; closure script Chrome: overflowX=0 home+gate 390×844 and home 1280×720, 0 console errors, gate inputs 16px,16px submitDisabled=true | Turnstile iframe did not render headless (retry state proven, widget not); real iPhone check owed; body scrollWidth = innerWidth+1 from homepage marquee behind modal (reported, not gate-caused) |
| M5 | HttpOnly cookie session, no localStorage token | PARTIAL | Evidence: cookie `sketch_admin_session` HttpOnly SameSite=Strict Path=/api Max-Age=14400, Secure on prod host + spoofed-localhost-in-prod (unit), claims exactly `{sub,session_version,iat,exp}` exp−iat=14400, tamper/expired/short-secret fail closed, GET session 200 with cookie / 401 without, 200 body has no token/email; closure script: session no-cookie → 401, `signInWithPassword` 0 in src/api/config, `credentials:'include'` 15 hits, no admin-token setItem | Sign-out-all sv bump, change-password ≥16/scrypt, live cookie on real login not in evidence context; claim name is `session_version`, not `sv` as matrix wording said |
| L1 | Public ar/en only, EN parity | PARTIAL | Closure script: hreflang ar/en/x-default only in dist; evidence `l1-scan-final.txt` rendered EN scans (lang=en dir=ltr stored=en overflowX=0, console 0) | Residual Arabic strings in EN remain listed in the scan (home 20, templates 16 @1280 / 8 @390 — incl. section nav, support, product aria-labels); parity not complete |
| L2 | Store not-found/pending/suspended/archived | CLOSED | Evidence `l2-store-gate-probe.log`: ALL PASS, 10 cases (390+1280, ar/en not_found, pending, suspended, archived), bdi clean URL, titles correct, scrollW = innerWidth, consoleErr=0; not_found body is now the exact Stage 3 L2 copy `الرابط <bdi dir="ltr">{getStoreUrl(slug)}</bdi> لا يخص متجراً مفعلاً حالياً.` / `The link <bdi dir="ltr">{getStoreUrl(slug)}</bdi> does not match an active store.` (TenantLiveStore StoreGatePage), pending/suspended/archived keep distinct copy; `supabase/stage3-store-status.sql` additive status RPC (status + brand only, no PII) | pending/suspended/archived proven on local fixtures; live RPC needs SQL apply (below) |
| L3 | Checkout labels/autocomplete/types/16px/aria | PARTIAL | Shared `checkoutFieldA11y` contract now carries exact Stage 2 L3 bounds (name 2–80 autoComplete=name; phone type=tel inputMode=tel dir=ltr autoComplete=tel required maxLength=20, digit validation 11–15; address autoComplete=street-address required 5–240; notes autoComplete=off maxLength=300; promo autoComplete=off dir=ltr maxLength=32 as a first-class field kind) across 26 hook instances in 24 files (TenantLiveStore, SpecialCommerce, CartCheckoutSheet, CodQuickOrder, 19 paradigm COD forms + Nawah x2) plus OrderModal promo/notes aligned; label htmlFor/id/name + `[data-checkout-field]` 16px CSS; closure script static `autoComplete=` 26 hits | Representative headless assert across families not in evidence context; matrix L3 pending |
| L4 | Support orb above bottom nav, safe-area | PARTIAL | Closure script static: safe-area offsets in `src/components/support/orbPosition.ts` (84px above dock etc.) | Bbox intersection 0 across 3 viewports not in evidence context; matrix L4 pending |
| L5 | Viewport meta, pinch zoom restored | PARTIAL | Closure script: dist viewport exactly `width=device-width, initial-scale=1.0, viewport-fit=cover`, no maximum-scale/user-scalable, `touch-action: manipulation` in index.css (pinch-zoom allowed on scrollers) | Pinch gesture on real iPhone UNVERIFIED; long-press headless not in evidence context. Note: L5 supersedes the earlier anti-zoom lock |
| L6 | analyze-niche validation/rate/Turnstile/size | PARTIAL | Closure script: POST `{}` → 400 `invalid_request` (177 bytes, never the old ~82KB default plan) with exact Stage 4 L6 `messageAr: 'يرجى اختيار مجال النشاط أو كتابة وصف قصير أولاً.'` (errorCode/fields tolerated extras), bounds verified in code storeName≤60 brief/description/nicheBrief≤280 niche allowlist via isBrandPreviewNiche, `X-RateLimit-Limit: 15` Remaining 14; handler wires Turnstile action `brand_preview_ai`, validation before Gemini, dual-bucket constants static | 429-by-bucket (15/min IP + 10/min identity), unauth no-token 403 after valid body, anime+fashion byte-size measurement not in evidence context |
| L7 | No anon tenant_stores PII reads, portal via API | CLOSED | Evidence `l7-network-probe.log`: PASS — 0 base table, 0 owner view, 0 PII-asking, 0 401 across `/`, `/templates`, `/store/kutla-studio`, `/store/nbt` (public RPC `get_public_store_by_slug` only); `l7-portal-handler-probe.log`: PASS — anon/bare-email 401, bad bearer 401, owner list own-row only, foreign bySlug → `store:null` same shape as missing, bad action 400; closure script Chrome network: 0 base `tenant_stores` REST reads | Live RLS grant state = B1 (UNVERIFIED without anon key) |

## Baseline controls 11/11 (RECONSTRUCTED — see flag above)

| ID | Control | Verdict | Exact proof | Remaining |
|---|---|---|---|---|
| B1 | RLS anon 401 sensitive tables | UNVERIFIED | Closure script implements the probe (tenant_stores, admin_settings, admin_audit_logs, admin_backups, website_orders, store_orders, api_rate_limits, user_state) but it did not run: `SUPABASE_ANON_KEY`/`SUPABASE_URL` not provided to this worker; never embedded, never guessed | Run with anon key env post-deploy |
| B2 | public_tenant_stores sanitized view | PARTIAL | src/api read paths use the view (6 hits incl. sitemap select subdomain/updated_at/approved_at, status=active filter); L7 network proof shows no base-table reads | Live view grants/columns unverified without anon key (script probes view when key provided) |
| B3 | HSTS | CLOSED | Closure script (local simulation): `max-age=31536000; includeSubDomains` | Live edge header post-deploy |
| B4 | CSP | CLOSED | `default-src 'self'`, connect/img allowlists, `frame-ancestors 'none'`, no unsafe-eval; CORP same-origin default with og/brand/manifest/icon overrides in vercel.json; Referrer/Permissions policies set. security.txt: Contact mailto:security@…, Expires, Preferred-Languages ar/en, Canonical, no personal email, text/plain | Live edge + CSP violation/image render check post-deploy; security mailbox/domain PARTIAL until sketchorder.net + mail actually live |
| B5 | X-Frame-Options | CLOSED | `DENY` (local simulation) | Live edge post-deploy |
| B6 | nosniff | CLOSED | `X-Content-Type-Options: nosniff` (local simulation) | Live edge post-deploy |
| B7 | Source maps 403 | PARTIAL | 0 `.map` files in dist (exposure nil); request `/assets/index-closure-probe.js.map` → **404, not 403** — no explicit 403 rule exists in vercel.json | Parent decision: add explicit 403 rule for `*.map` or accept 404-with-no-maps; script reports PARTIAL until then |
| B8 | CORS external reject | CLOSED | OPTIONS /api/health Origin `https://evil.example` → 403, no `Access-Control-Allow-Origin` (real router, local harness) | Live single-probe post-deploy (script live mode does exactly one) |
| B9 | Existing rate limits | CLOSED | Login bucket headers + 429 (S2), analyze-niche headers Limit 15 (L6), fail-closed 503 `rate_limit_unavailable` when no durable store (evidence phase E) | Durable store on live Postgres/Upstash unverified |
| B10 | Single Vercel function | CLOSED | `api/*.ts` = `router.ts` only; vercel.json `functions` = `api/router.ts` (maxDuration 30), cron `/api/cron/maintenance` | Deploy-time function count post-push |
| B11 | Zero-data-loss / additive SQL | PARTIAL | Static scan: stage1 + stage3 SQL contain no drop table/truncate/delete-from; stage1 additive columns + do-nothing seed + revoke/grant + bucket public=false flips only, idempotent, ends `notify pgrst, 'reload schema'`; stage3 create-or-replace status RPC | SQL syntax NOT machine-verified (no psql/parser on box — per sql-inventory); nothing applied live; verification queries must run after apply |

## Closure script run (this worker, local)

Command: `node scripts/verify-2026-12-21-audit-closure.mjs`
(local mode: serves `dist` + vercel.json header/rewrite simulation +
real `api/router.ts` in-process with test env; Supabase/Upstash/
Gemini env scrubbed so nothing can reach production).

Result: **exit 0**, summary `PARTIAL 17, CLOSED 8, UNVERIFIED 1` of
26 (15 findings + 11 reconstructed baselines), **0 FAIL**.
Script verdicts are deliberately stricter than this doc where the
script itself only has static presence (PARTIAL) but evidence files
carry rendered/handler proof (L2, L7, S3 CLOSED above).
`--strict` exits 1 on any PARTIAL/UNVERIFIED.
Live mode: `AUDIT_BASE_URL=https://… node scripts/…` or `--base` —
single probes only, 429/generic-401 reported UNVERIFIED live, never
hammered. Anon RLS probes activate only with
`SUPABASE_ANON_KEY` + `SUPABASE_URL` env.

Known script limits (printed at runtime): local headers/404 are a
simulation, not Vercel edge; Turnstile 403 is dummy-secret +
missing-token (pre-siteverify); overflow/JS checks need headless
Chrome (`CHROME_BIN` or Playwright cache) else UNVERIFIED.

## Env dependencies (names only, no values)

Required in Vercel Production before/at deploy:

- `ADMIN_OWNER_EMAIL` — sole platform admin, server-only, fail-closed
  when unset (no hardcoded admin email anywhere).
- `ADMIN_SESSION_SECRET` — ≥32 chars, dedicated random, no
  service-role fallback. After deploy Kareem sets a new 20+ char
  admin password himself (never in chat).
- `TURNSTILE_SECRET_KEY` + `VITE_TURNSTILE_SITE_KEY` — pair together.
  Cloudflare widget hostnames verified 2026-12-21: sketchorder.net,
  www.sketchorder.net, sketchorder.vercel.app,
  www.sketchorder.vercel.app. `TURNSTILE_ENFORCE` is **dead** (never
  read; enforcement is always-on except explicit-non-prod no-secret
  dev pass) — `.env.example` still documents the old monitor knob and
  is stale on this point; do not rely on it.
- `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (server only, never a
  `VITE_` twin); `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`
  (publishable).
- `SITE_URL` / `VITE_SITE_URL` — leave **unset** today (default
  sketchorder.vercel.app); set both together only at domain cutover
  per `DOMAIN_CUTOVER_CHECKLIST.md`. No redirect is active.
- `GEMINI_API_KEY` (Production only, already added by Kareem),
  EmailJS/Resend vars, `CRON_SECRET`, optional
  `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (else Postgres
  `check_api_rate_limit` RPC).
- `ADMIN_LOGIN_ALLOW_MEMORY_RATE_LIMIT=1` — local/test ONLY, ignored
  in production; never set on Vercel.

## SQL apply order (live — parent/Kareem gate, nothing applied yet)

1. **Deploy Stage 1–4 server code first.** Stage-1 SQL revokes
   `authenticated` on `restore_backup_snapshot` +
   `admin_update_website_order_status`; applying SQL before the
   `/api/admin/*` server routes ship breaks admin restore/order-status.
2. Apply `supabase/stage1-admin-fortress.sql` (additive, idempotent;
   re-run is a no-op). Watch section-4 NOTICEs (every RPC hit/miss),
   then run its commented verification queries: audit columns exist,
   `admin_session_version` unchanged, `has_function_privilege`
   matrix service_role-only, buckets `public=false`.
3. Apply `supabase/stage3-store-status.sql`
   (`get_public_store_status`, status+brand only).
4. Do **not** re-run older `supabase/*.sql` files.
5. Post-apply: run closure script live mode + anon-key mode
   (B1/B2), single Turnstile 403 probe, headers, security.txt,
   sitemap/robots; Kareem iPhone smoke (gate widget, pinch,
   overflow) before calling anything live-closed.

## Partials / open items carried forward

- Live everything: deploy, edge headers, real Turnstile widget/token,
  durable rate-limit/audit on Postgres, 10-fail lockout end-to-end,
  anon RLS 401 (B1), public view grants (B2).
- Real iPhone: gate render + 300px widget, pinch zoom, long-press,
  overflow feel.
- Rendered proof missing in evidence context: M1 preview-chrome
  absence + raw-key scan, M2 payment fetch states, L3 checkout
  headless assert, L4 orb bbox, L6 dual-bucket 429 + response sizes,
  M5 sign-out-all/change-password.
- L1 residual Arabic strings in EN (listed in l1-scan-final.txt).
- B7 source-map 403 rule absent (404 + zero maps shipped).
- security.txt mailbox/domain partial until sketchorder.net + mail
  live; `security@sketchorder.net` must actually receive mail.
- `.env.example` stale re TURNSTILE_ENFORCE monitor knob.
- Acceptance matrices still read `pending` — parent to sign off rows
  against evidence; Gemini supervisor review still owed pre-push
  (never claim reviewed unless the call succeeds).
- Bundle (re-measured 2026-12-21 fix-up pass, fresh build):
  entry 85.5KB gz (cap 90 OK), store static 224.4KB gz vs 215 cap
  — still PARTIAL over cap (store-total 363.9, store-public 231.3).
- Exact-copy fix-up pass 2026-12-21 (this update): M2 toast, L2
  not-found sentence, L6 400 messageAr and L3 bounds are now verbatim
  spec; Stage 1 exact strings re-verified present (Turnstile retry
  prompt, generic 401 `بيانات الدخول غير صحيحة.`, 403
  `يرجى إتمام التحقق الأمني أولاً ثم المحاولة مرة أخرى.`). Gates
  tsc -b/app/api/scripts + build all exit 0; dist greps admin email /
  founder numbers / bypass phrase = 0; closure script exit 0,
  PARTIAL 17 / CLOSED 8 / UNVERIFIED 1 of 26, 0 FAIL. Remaining
  partials unchanged: store >215, Gemini supervisor NOT reviewed
  (503 x2), live/device unverified, security.txt domain/mail not
  live, img-src allowlist live render, source maps 404 not 403,
  L1 EN residuals (home 20 Arabic strings incl. section-nav +
  aria-labels, templates 16 @1280 / 8 @390 per l1-scan-final.txt).

## Live verification — 2026-12-22 ~01:08 EET, commit 84fedb5

Stages 1–4 are LIVE on https://sketchorder.vercel.app (commit
`84fedb5`, live bundle `assets/index-CGBrk6m6.js`). Both SQL
migrations applied + verified by parent: audit columns present,
`session_version` = {"version":0}, restore/admin-status/bump RPCs
anon/auth=false service=true, 3 buckets public=false,
`get_public_store_status` nbt=active, missing=not_found.

Closure script live mode
(`--base https://sketchorder.vercel.app`, non-destructive, single
probes): exit 1 — **FAIL 1 / PARTIAL 16 / UNVERIFIED 1 / CLOSED 8**
of 26, vs local PARTIAL 17 / CLOSED 8 / UNVERIFIED 1 / 0 FAIL.
The single live FAIL is S1's admin-login probe returning
**429 rate_limited (X-RateLimit-Limit 5, Remaining 0)** instead of
403 turnstile_failed: the durable global 5/15min bucket was already
exhausted by earlier verification probes, so the request was
rejected fail-closed by the rate limiter before Turnstile. That is
S2 working live, not a Turnstile bypass; re-probe S1 after the
15-minute window for the clean 403 shape. No further admin-login
probes were fired (no hammering).

Live CLOSED highlights: HSTS/CSP (frame-ancestors none, CORP
same-origin)/X-Frame DENY/nosniff; unknown page + API routes real
404; clean /templates, /store/kutla-studio, /demo/kutla-studio 200;
security.txt 200 text/plain, no personal email; dynamic
sitemap.xml + robots.txt 200; CORS external origin 403 no ACAO;
source-map request **403** live (B7 now closed at edge; zero .map
in dist); GET /api/admin/session no cookie → 401
admin_session_required; analyze-niche {} → 400 invalid_request,
177 bytes, X-RateLimit-Limit 15; admin email / founder numbers /
bypass phrase / service_role pattern = 0 in dist; viewport meta
exact pinch-zoom restored; single api/router.ts function.
B1 anon-401 tables UNVERIFIED in script (no anon key available in
local env/bundle entry chunk; never embedded or printed) — RPC
grant verification above covers the applied-SQL side.

Targeted live checks (HTTP, this run): /store/nbt 200,
/secret-admin 200, /store/kutla-studio 200,
/store/kutla-studio?preview=1 200, /?lang=en 200,
/templates?lang=en 200, /api/health {"ok":true}.
GET /api/platform/payment-settings → ok=true, configured=true,
whatsapp 20********70, instapay 01*******61, vodafoneCash
01*******70 (masked; server-env sourced, formats correct).
Rendered-DOM live checks (demo toolbar absence/presence, EN Arabic
chrome count, support-orb bbox 390px, checkout labels, hash
canonicalizer behaviour, gate render) could NOT run from this
environment: headless Chrome has no internet route here
(ERR_TUNNEL_CONNECTION_FAILED); closure-script Chrome rows are the
local dist simulation. Those rows stay PARTIAL on stage evidence
until a browser-capable run or Kareem's iPhone confirms.

Honest partials carried: store bundle 224.4KB gz > 215 cap;
Gemini supervisor NOT reviewed (503 x2, never claimed); live
security.txt still carries Expires 2027-12-21 and no Policy line —
exact-spec fix (Expires 2027-12-31T23:59:59.000Z + Policy) is local
only, pending push; security@sketchorder.net domain/mailbox not
live; img-src bare `https:` remains (merchant arbitrary images);
L1 EN aria/section-nav Arabic residuals; S1 clean 403 re-probe
after rate window; real Turnstile widget token, authenticated
admin/portal, and Kareem iPhone checks (gate, pinch, long-press,
orb, scroll) still owed; admin password change to 20+ chars still
owed by Kareem himself (never in chat).
