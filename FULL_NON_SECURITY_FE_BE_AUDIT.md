# FULL NON-SECURITY FRONTEND & BACKEND FORENSIC AUDIT — Sketch Order

**Date:** 2026-12-21 (Africa/Cairo) · **Mode:** AUDIT-ONLY, non-security · **Scope:** 153 templates, `/`, `/templates`, `/studio`, `/portal/:slug`, `#/store/:slug`, `#/secret-admin`, `api/router.ts` (45 route keys / 42 handlers / 1 Vercel function)
**Deliverable rule honored:** no source/SQL/config/live data edited; no push, deploy, SQL write, synthetic order, or email. Only writes: this report, evidence under `~/workspace/sketch-order-audit-2026-12-21/`, and `dist/` from the authorized `npm run build`. Security (RLS/XSS/CSRF/Turnstile/CORS/CSP/IDOR/auth/secrets) was **not** audited, per charter. The stopped nbt residual cleanup was not resumed or inspected.
**Gemini supervisor review: NOT REVIEWED.** One batched review request (`gemini-3.8-flash --thinking high`, evidence pack in audit dir) returned HTTP 503 high-demand twice (initial + one delayed retry, logged in `gemini-usage.jsonl` 17:42/17:43 UTC). No verdict exists; nothing below claims Gemini approval.

## Verdict in one paragraph

The catalog core is genuinely strong — 153 templates, 17×153=2,601 niche combinations, Special-first sorting, i18n parity, and all type/build gates pass — and the commerce core mostly works. Everything around that core is where it bleeds: **the entire Gemini AI surface is contract-broken or silently local** (Vision dead live, Copilot actions unapplyable, planner 9.2s→local, no keyed image providers), **backup/restore cannot actually restore storage and can half-restore over live data**, **email success flags lie**, **transaction sagas have ambiguous-failure windows that strand stock or burn promo uses**, **bundle pricing charges fixed amounts unrelated to the label**, and the frontend silently loses user data on quota, ignores portal slug changes, and 404s on real-path variants. **155 deduplicated findings: 2 Critical, 39 High, 78 Medium, 36 Low. Overall engineering health: 63/100.** This is not a launch-blocking catalog; it is a launch-blocking trust layer (AI claims, backup claims, email claims, money math) sitting on a good catalog.

## Engineering Health Scorecard

Scoring method (stated, not vibes): each domain starts at 100; deductions ≈12 per Critical, ≈4 per High (capped 24/domain so finding granularity alone cannot zero a working domain), ≈1.2 per Medium (capped 18), ≈0.3 per Low (capped 4), then adjusted ±5 for proven-live vs code-traced evidence and for whether the domain's core user promise works today. Overall = unweighted mean of 8 domains. Counts below match Sections A–C exactly after deduplication (merges: D3-01→D6-21, D7-17→D5-09, D8-28→D5-01; D3-14 reclassified to Unverified).

| Domain | Layer | Score /100 | Critical | High | Medium | Low | Status |
|---|---|---:|---:|---:|---:|---:|---|
| 1 React architecture, state, routing, storage | FRONTEND | 60 | 0 | 7 | 11 | 3 | PARTIAL — silent data-loss paths |
| 2 Visual pixel QA, responsive, RTL/BiDi, iOS | FRONTEND | 72 | 0 | 3 | 8 | 5 | PARTIAL — geometry strong, modal a11y weak |
| 3 153 templates, Brand Preview, Studio, flows | FULLSTACK | 88 | 0 | 0 | 5 | 7 | PASS with defects — strongest domain |
| 4 Frontend performance, 60fps, WebP, PWA | FRONTEND | 66 | 0 | 3 | 5 | 3 | FAIL vs own caps — store 225.5>215, scroll long tasks persist |
| 5 Vercel serverless, latency, payloads, errors | BACKEND | 74 | 0 | 2 | 4 | 6 | PARTIAL — no global deadlines |
| 6 DB design, queries, transactions, financial math | BACKEND | 52 | 0 | 10 | 17 | 3 | FAIL — saga windows + money-label mismatch |
| 7 Gemini AI reliability, schema, media search | FULLSTACK | 45 | 2 | 5 | 8 | 2 | FAIL — AI surface dead or local in prod |
| 8 Email, backups/restore, cron, Cairo timezone | BACKEND | 50 | 0 | 9 | 20 | 7 | FAIL — success flags lie, restore unsafe |
| **TOTAL / MEAN** | | **63** | **2** | **39** | **78** | **36** | **155 findings** |

## Audit scope, method, coverage matrix (acceptance rows)

| Spec row | Verdict | Evidence / denominator |
|---|---|---|
| D1 tsc/build hygiene | DONE | All 5 tsc invocations exact exit codes (§D); plain `tsc --noEmit` proven vacuous (0 files) |
| D1 lifecycle/concurrency | PARTIAL | 723 files grep-exhaustive; 291 useEffects cleanup-paired by grep, hand-read prioritized (App/context/hooks/storage/portal/studio); paradigm storefronts grep-sampled |
| D1 routing deep-links | DONE | `parseRoute` executed 36 cases + 25 live GET probes |
| D1 storage/multi-tab | PARTIAL | Code-traced interleavings; no two-tab reproduction; Safari private = code path only |
| D2 viewports×theme×locale | PARTIAL | 28/28 renders: 4 routes × 393/768/1280/1440 ar/light + en/dark @393+1280 + ar/dark, en/light @393; measured on local `dist/` (headless Chromium could not reach live via proxy; dist current vs src) |
| D2 overflow/inputs/touch | DONE (headless) | Overflow 0 except templates@393 +3px; inputs 21 measured all 16px; touch <44 counted per route |
| D2 modals/drawers | PARTIAL | 7 surfaces runtime-probed; portal drawers code-only (auth) |
| D2 RTL/i18n/copy | DONE | 5 locales × 2,482 keys 0 missing; forbidden strings classified; Eastern numerals 0 rendered |
| D3 153 templates | DONE (local code) | 10 Special + 35 paradigm-assigned + 108 other flexible; 7 verify scripts exit 0; 17×153=2,601 PASS; image HEAD sample 60/60 (not full 3,212) |
| D3 Brand Preview/niche | PARTIAL | Code + scripts prove purge/policy/logo-stamp; live DOM logo visibility unverified |
| D3 Studio/portal/store/admin UX | PARTIAL | Control inventory code-complete; authenticated portal/admin runtime unverified |
| D4 bundle | DONE | Fresh build, frozen method + own raw/gz/brotli per route, top chunks |
| D4 runtime 60fps | PARTIAL | Headless local dist, cold; external hosts proxy-blocked (image wire bytes unmeasurable); real iPhone unverified |
| D4 WebP/network | PARTIAL | URL-level fm=webp counted; wire % by bytes unverified (proxy) |
| D4 PWA | DONE (code) | Manifest/icons on disk verified; SW logic traced; install prompt unverified |
| D5 router inventory | DONE | 45 keys/42 handlers, method+handler file:line+auth class; 12 live non-destructive probes |
| D5 timeouts/payloads/errors | DONE | Every fetch in api/** tabled; 360 response sites counted |
| D6 schema/index/query | PARTIAL | 31 SQL files/12,039 lines, 32 tables; live applied schema/EXPLAIN unverified (no read-only route, no sign-in per charter) |
| D6 transactions/math | DONE (code+numeric) | Saga traces + node numeric examples; no live writes |
| D7 Gemini latency/source | DONE (live) | 6 probes; anime 9,160ms local reproduced; schemas REST-clean; thinking per model executed |
| D7 media search | DONE (live+code) | No keyed providers configured in prod (live `not_configured`); 0 anime images returned |
| D8 email/backup/cron/tz | PARTIAL | Code inventories complete (9 senders/13 variants; 30/32 tables); EmailJS dashboard + live env unverified; restore dry-run script read, not run (writes vite cache) |

Partial/unverified rows block any "all checked" claim. Headless ≠ Kareem's iPhone everywhere below.

## How to read findings

Every finding: `ID | Layer | Severity | Title`, then evidence with exact `file:line`/route/viewport and measured proof or reproduction, impact, root-cause fix. IDs keep their domain prefix (D1–D8) so they trace to the eight evidence reports in `~/workspace/sketch-order-audit-2026-12-21/d1…d8-*.md`. Cross-references mark related-but-distinct defects; exact duplicates were merged once and counted once.

## SECTION A — CRITICAL & HIGH DEFECTS

### D7-01 | FULLSTACK | CRITICAL | Vision client↔server contract totally broken (live-proven)

- Layer: client/server contract · Severity: **Critical** (feature dead)
- Evidence: client sends modes `logo-dna|photo-product|inspiration` and
  `image:{mimeType,dataBase64}` (VisionTools.tsx:206-220,228,260,293); server accepts only
  `logo_dna|photo_to_product|match_inspiration` and a base64 **string**
  (ai-agent:897-912, validateVisionImage ai-guardrails:309). Live probe 3 with the exact
  client shape → HTTP 400 `validation` in 707ms. Every real VisionTools call fails the same way.
- Impact: logo DNA / photo-to-product / inspiration matching have never worked end-to-end;
  users see an error, Gemini quota untouched, fallback never reached (400 before gate).
- Fix: one shared contract — accept both mode spellings + `{image:{dataBase64}}` server-side
  (or fix client), plus a contract test that posts the client's exact payload shape.

### D7-02 | FULLSTACK | CRITICAL | Studio Copilot actions cannot be applied by the client; one dangerous no-op

- Layer: client/server contract · Severity: **Critical**
- Evidence: server emits `{type, params:{value|title|priceEgp|…}}` for its 12 actions
  (ai-agent:992-1005,1489-1500, answer field `answer`). Client validator reads top-level
  `value/text/name` and a **different 15-action allowlist** (studioAiActions.ts:70-86,
  190-290): set_hero_title, set_hero_subtitle, update_product_price, set_shipping_fee,
  set_whatsapp_number, set_template are unknown ⇒ rejected; set_store_name/tagline/
  accent/add_category/add_product arrive with params nested ⇒ value missing ⇒ rejected;
  **set_announcement is pushed as `{value:''}`** (studioAiActions:225-227) — a proposal to
  *clear* the announcement bar the merchant never asked for. Reply text: client picks
  replyAr/reply/messageAr/message/text (studioAiActions:516-520), server sends `answer`
  ⇒ generic placeholder shown. Client also sends `isSpecial`+`history`, server ignores both.
- Impact: Copilot appears to "propose nothing" (or a spurious announcement clear) even when
  Gemini + whitelist work perfectly; locked-Special protection is client-only theatre
  because the locked action types don't exist server-side.
- Fix: single shared action schema (types + flat params) imported by both sides; server
  enforces isSpecial lock + Pro check on set_template; contract test round-trip.

### D1-01 | FRONTEND | HIGH | The default typecheck command is vacuous and there is no hooks lint gate

Evidence: above. `tsconfig.json` files:[]; plain `tsc --noEmit` listFiles=0, exit 0, 0.35s. package.json `lint: oxlint` with no config, no `--react-plugin`; 49 `react-hooks/exhaustive-deps` disable comments are inert. Probe with react plugin: +68 warnings (43 set-state-in-effect, 18 refs-during-render, 9 purity) that the configured gate never sees. Impact: every "typecheck passed / lint passed" claim made with the obvious commands is unproven; stale-closure class has no automated net in a 291-effect codebase. Fix spec: make plain invocation fail or check — either root tsconfig with real include (accepting -b semantics change) or a `typecheck` script as the only documented gate + CI/pre-push running `npm run typecheck` (already defined correctly in package.json) and oxlint with react plugin + config committed; delete or honor the 49 disable comments.

### D1-02 | FULLSTACK | HIGH | Real-path routes 404 on trailing slash / case / favorites / secret-admin / bare demo, while hash twins normalize

Evidence: live table above vs routing.ts:5-9 comment claiming normalization and routing.ts:120-147 real-path branch that would handle `/templates/`, `/Templates`, `/store/NBT/` correctly if served. vercel.json rewrites are exact (`/templates`, `/studio`, …) and `:path+` for store/demo/portal still 404s with trailing slash live. `/templates/favorites` has no rewrite and parseRoute real-path switch (routing.ts:132-145) has no favorites case → not_found even if served. `/secret-admin` (the name every email/link uses in hash form) 404s as a path; `/admin` works. Impact: any shared/typed/SEO-canonicalized real URL with a trailing slash (the most common human edit) is a hard 404; canonical tags App.tsx emits point at `/store/<slug>` etc., one slash away from dead. Fix spec: add trailing-slash + case variants or a single catch-all rewrite to index.html for known prefixes (keeping true-unknown 404 via parseRoute not_found + status handling), add `/templates/favorites` and `/secret-admin` rewrites + parseRoute cases, add a live-probe script asserting the matrix.

### D1-04 | FRONTEND | HIGH | App boots as 'home' for every deep link: landing chunk downloads on store/admin landings, anchor deep links land at top

Evidence: App.tsx:129 `useState<ViewMode>('home')`; routing runs in effect after first render; home branch renders lazy LandingPage, initiating its chunk fetch even for `#/store/<slug>` / `#secret-admin` — directly contradicting the bundle comments at App.tsx:31-41. App.tsx:442 `useEffect(()=>window.scrollTo(0,0),[viewMode])` also fires on mount, killing browser scroll restoration and native anchor jump; anchor route (App routing effect) only sets viewMode home, nothing scrolls to the anchor after lazy LandingPage mounts (LandingPage.tsx:53-58 only lazy-mounts sections). Repro: cold-load `/#/pricing-plans` or reload mid-home → top of page; cold-load `#/store/nbt` → RouteShell/landing chunk request in network before store. Fix spec: initialize viewMode/active slugs synchronously from parseRoute in useState initializers; skip scrollTo on mount and for anchor kind, scroll to anchor element after landing mount (retry until present).
- **Impact:** App boots as 'home' for every deep link: landing chunk downloads on store/admin landings, anchor deep links land at top — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D1-05 | FRONTEND | HIGH | Portal ignores slug change while mounted (stale store)

Evidence: App hashchange sets `activeTenantSubdomain` and passes `initialSubdomain` (App.tsx portal branch); ClientMerchantPortal gate effect deps `[storesReady, googleProfile, sbSession, sbAuthReady, ssoPending, ssoStatus]` (~:940) exclude `initialSubdomain`; candidate resolution :775 prefers `chosenSlugRef.current` over the prop. Repro: open `#/portal/a`, edit hash to `#/portal/b` (or admin "open portal" for another store while portal mounted) → URL says b, portal keeps operating on a, including saves (persistStores uses activeSubdomain state). Fix spec: effect on initialSubdomain change → reset chosenSlugRef, re-run gate; or key the portal by slug in App (`key={activeTenantSubdomain}`) accepting remount cost.
- **Impact:** Portal ignores slug change while mounted (stale store) — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D1-09 | FRONTEND | HIGH | 45 fetch sites, ~37 with no AbortController and no timeout — hung request = hung UI

Evidence: grep `fetch(` src = 45. Signal/timeout present only at GlobalBrandPreviewModal.tsx:993,1211; checkout/submit-order.ts:215; lib/aiClient.ts:115; lib/storeSanitize.ts:253; lib/adminOrderNotify.ts:148; supportChat.ts:196 (caller signal); restClient select path :216 (signal optional, callers mostly don't pass). No signal/timeout: TenantLiveStore.tsx:1146 store checkout, OwnerAdminPage.tsx:817,1195 admin approve/actions, ClientMerchantPortal.tsx:1285,1389,1556 referral/order-status, userSync.ts:858,955,1057, restClient.ts:71 token refresh, :261 RPC, :323 writes, OrderTrackingPage.tsx:259, templateLikes.ts:266, referral.ts:77,269, adminSession.ts:162,201, receiptUpload.ts:26, brandPreviewUpload.ts:40,79,176. Browser fetch has no default timeout. Impact: on flaky mobile network checkout/admin-approve busy states never resolve; user retries → duplicate-action risk mitigated only where idempotency exists. Fix spec: shared `fetchWithTimeout` (AbortSignal.timeout + caller signal merge) as the only fetch entry; classify mutations vs reads for timeout values; surface timeout as retryable error.

### D1-14 | FRONTEND | HIGH | Quota failure is silent at 86 of 88 safeLocalSet call sites — false "saved"

Evidence: safe.ts safeLocalSet returns boolean; grep shows return checked only at FullPageStoreStudio.tsx:3786 and admin/backups.ts:885. Unchecked consequential writes: storePersistence.ts:258-279 writeLocalOrders→saveWebsiteOrderLocal returns void, caller reports `{savedTo:'local'}` (:298,364) even if quota/private-mode dropped the order; ClientMerchantPortal persistStores local path (:1191,1209) returns true unconditionally; GlobalBrandPreviewContext persist() :1089-1114 ignores result (profile appears applied, gone on reload); favorites.ts saveFavorites, cartPersistence.ts saveCartForSlug (void), templateLikes, userSync writeJson :152-158. Safari private mode: setItem throws → safeLocalSet false → same silent path; there is no in-memory fallback store, so persistence simply doesn't happen while UI implies it did. Fix spec: propagate boolean to every user-facing save; local-order fallback must verify write (read-back) or report failure; quota UI notice once per session.
- **Impact:** Quota failure is silent at 86 of 88 safeLocalSet call sites — false "saved" — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D1-15 | FRONTEND | HIGH | Studio draft: quota failure manufactures a permanent false conflict; CAS is non-atomic

Evidence: FullPageStoreStudio.tsx saveStudioDraft: localSaved checked for flash (:3786) but `draftBaseRevisionRef.current = revision` executes unconditionally :3806 with comment assuming cloud carries it — for anonymous/oversized drafts queueSaveStudioDraft drops it (userSync.ts:981-989, MAX_DRAFT_BYTES / no profile). Next autosave: stored revision (old) ≠ base (phantom) → foreign=true → draftConflict banner + autosave paused until user force-chooses, caused by their own tab. Separately the CAS is read-stamp-then-write (:3748-3786) with no crossTabLock (lock exists, used only by admin cloudSync/backups): two tabs passing the check in the same window both write, last wins, first tab's local copy is destroyed before its storage-event conflict fires. Fix spec: only advance base revision when local or cloud save is confirmed; wrap read-check-write in withCrossTabLock('studio-draft'); on quota, keep base = stored revision and surface error.
- **Impact:** Studio draft: quota failure manufactures a permanent false conflict; CAS is non-atomic — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D2-01 | FRONTEND | HIGH | Templates category arrows clipped 3px both edges @393

- Layer: responsive geometry. Route `/#/templates`, 393×852, all ar/en × light/dark (4/4).
- Proof: bodySW 396 vs innerWidth 393; prev button rect left 352→right 396, next left −3→41, both w=44 (`d2-probe-results.json`, visible in `shot-ar-light-393-_templates.png`). Page doesn't sideways-scroll only because `overflow-x:clip` (`src/index.css:44,145`) masks it; button edges are cut.
- Root cause: arrow designed 34px in a 38px slot (`src/components/HorizontalCategoryScroller.tsx:219,228`), but coarse-pointer rule forces `min-width:44px` (`src/index.css:401-403`) → 44px button centered in 38px slot spills 3px/side.
- Fix: widen slot to ≥44px (or `data-touch-compact` + keep 34 — worse target), re-measure bodySW=393.

### D2-02 | FRONTEND | HIGH | Buy/Order modal: no dialog semantics, Escape dead, focus never enters/trapped/restored

- Layer: modal ergonomics. `src/components/OrderModal.tsx:1341` overlay (no `role=dialog`/`aria-modal` anywhere in file), `:721` scroll lock only.
- Proof @393: opened via «امتلك متجرك الآن»; dialogs=0, ariaModal=0, activeElement=BODY; Escape → overlay still open, body overflow still hidden; 25× Tab → focus inside overlay 0/25. Scroll lock itself works (body+html hidden).
- Impact: keyboard/SR shoppers tab through page behind a payment sheet; Escape users stuck. AccessibleModal primitive exists (`src/components/ui/AccessibleModal.tsx`) but OrderModal doesn't use it (only 5 adopters).
- Fix: render through AccessibleModal (trap+Escape+restore) keeping existing classes; keep `useBodyScrollLock(isOpen)`.

### D2-03 | FRONTEND | HIGH | GlobalBrandPreviewModal: no scroll lock; page scrolls behind; support launcher overlaps footer

- Layer: modal/iOS. `src/components/templates/GlobalBrandPreviewModal.tsx:1630-1633` uses AccessibleModal, but AccessibleModal itself never locks scroll (`AccessibleModal.tsx` whole file) and this modal adds no `useBodyScrollLock` (contrast PlanUpgradeModal.tsx:83, CustomQuoteModal.tsx:96; ReportAbuseModal has the same gap).
- Proof @393: body/html overflow `''` while open; `window.scrollTo(0,1200)` succeeded behind modal (y 0→1200). Escape/trap/restore/focus-close all work (dialogs 1→0). Screenshot `shot-brand-modal-393.png`: support mascot launcher (z-70, `SupportLauncher.tsx:175`, later in DOM) sits over modal footer «مسح» clear action (modal also z-70, :1632); no dock-overlay signal for this modal.
- Fix: add scroll lock inside AccessibleModal itself (fixes all adopters) + hide/retract support launcher while modal open (dock overlay signal) or raise modal z above launcher.
- **Impact:** GlobalBrandPreviewModal: no scroll lock; page scrolls behind; support launcher overlaps footer — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D4-01 | FRONTEND | HIGH | Store bundle over the 215KB gz cap on every scale; over 240 on two scales

- Layer: bundle/route. Severity: **High** (cap breach, customer-facing route).
- Evidence: store-core 225.5 gz (+10.5 over 215), store-public 232.4, store-eventual 271.2, store-total 358.7 (both caps exceeded); unchanged vs 2026-12-20 (225.5). React alone 65.8 gz of the core; 4 lucide split chunks + index entry in closure.
- Impact: every shopper on Egyptian mobile data pays it before first product paint; cap exists precisely for this route.
- Fix (root cause): decide which scale the caps govern and enforce in CI (`measure-bundle.mjs` exit code); then cut core — audit the 44-file closure for platform-only code (entry chunk shared with platform), trim lucide splits, defer non-first-paint store modules (receipt upload, turnstile loader) behind dynamic import.

### D4-02 | FRONTEND | HIGH | Templates route 482.1 gz / 1,722.8 raw; studio 793.0, admin 818.7, portal 557.3 gz

- Layer: bundle/route. Severity: **High** (templates is a public acquisition route), Medium (studio/portal/admin are logged-in tools).
- Evidence: table above; templates static alone 372.6 gz incl. motion 56.4 + TemplatesShowcasePage 39.1 + ar 49.1 + CSS 47.2. Studio closure 101 files; +copyFieldRegistry panel = 854.3 gz.
- Impact: first visit to /templates on mid Android = ~0.5MB gz JS/CSS before covers; parse/compile long tasks measured below.
- Fix: motion is the single biggest discretionary chunk on templates — lazy-load motion features or CSS-only cover animation; split TemplatesShowcasePage header/filter from grid; keep ar locale but consider per-route string subsets. Studio/admin: catalog 126.8 gz rides both — serve catalog data as compressed JSON fetched on demand instead of JS (also kills the >500kB warning).

### D4-05 | FRONTEND | HIGH | Scroll/filter/search long tasks persist on /templates (mobile)

- Layer: runtime/main-thread. Severity: **High** for 60fps claim.
- Evidence: scroll long tasks 15× 50–121ms (mine), 20× 51–173ms (existing script); frame p95 116.6ms, 33/113 frames >50ms; filter click-to-paint 80ms (mine) / 122ms + [109,144] long tasks (existing); search keystrokes 97–298ms to paint (synthetic); load long tasks up to 270ms (existing) / home [326,110,102]. Prior known 50–143ms — same band, not regressed, not fixed.
- Impact: visible jank mounting covers while scrolling; filter/search feel laggy on real mid-range phones (headless desktop CPU is faster than the target device).
- Fix: profile what the 50–170ms tasks do (card mount render vs image decode vs style recalc); shrink mounted-card render cost (cover subtree), `content-visibility` is already auto — check `contain-intrinsic-size` accuracy (see D4-06), defer search filtering with transition + smaller index, avoid synchronous layout reads in IO callbacks.

### D5-01 | BACKEND | HIGH | Cron maintenance worst-case budget ≫ maxDuration (sequential jobs, no global deadline)

- **Layer:** backend/cron · **Severity: High**
- **Where:** `api/_lib/handlers/cron-maintenance.ts:610-613` (4 jobs awaited sequentially), `:157-186` (6 reference scans sequential, each `deadlineMs:12000` at `:143`), `:331-332` (3 buckets sequential × `listBucket(cfg,bucket,15000)`), delete batches 10 s each (`:290-303`, cap 200 → 4 batches), prune/summary jobs 8 s deadlines (`:410,467,512`). `vercel.json:146-150` maxDuration 30.
- **Proof:** arithmetic from code constants: orphan job alone worst-case = 6×12 s scans + 3×15 s listings + up to 4×10 s deletes = **157 s** before the other 3 jobs start; even a single slow scan (12 s) + one bucket listing (15 s) exhausts the function. No shared deadline object is threaded through jobs (contrast email budget pattern).
- **Impact:** as tables/buckets grow, the daily 03:00 UTC run gets platform-killed mid-job: later jobs (rate-limit prune, error-log prune, summary, audit log `:624-638`) never run, partial deletions unreported, response is a platform 504 not the `{ok,jobs}` summary; failure is silent unless someone reads Vercel logs. Dry-run admin preview has the same profile.
- **Fix (root cause):** one `createDeadline(25_000)` for the whole handler, threaded into every scan/list/delete (remaining-budget timeouts like `server.ts:422-430`); parallelize the 6 reference scans and 3 bucket listings; return 207 with `skipped: deadline` per unfinished job instead of dying.

### D5-02 | BACKEND | HIGH | No global deadline on order/admin chains; post-save tail can 504 after the order is saved

- **Layer:** backend/latency · **Severity: High**
- **Where:** `orders-submit.ts` 50 awaits, no handler deadline; insert timeout 20 s (`:1498`) + possible minimal retry (`:1502`) + readback; email capped 6 s (`:1750`) but then `markEmailNotified` awaited **twice sequentially** (`:1784-1791`), each = 3 sequential PATCHes × 5 s (`server.ts:793-811`) = **up to 30 s for bookkeeping alone**, after customer-sync + referral awaits (`:1685-1730`). Same pattern `orders-resend.ts` (33 awaits, insert 20 s `:1112`); `admin-orders.ts` GET: two `supabaseRestAllPages` default 20 s deadline each in parallel (`:80-81`, `server.ts:410`) + merge/serialize of all orders. `fetchRowsByEmail` (`server.ts:1108-1130`): two parallel 20 s paginations, and on schema error a **second** pair — worst ~40 s.
- **Proof:** constant arithmetic above; each individual call is capped but nothing caps the sum vs 30 s.
- **Impact:** slow-Supabase day → buyer sees platform 504 (no Arabic, no order code) although the order **is saved**; idempotent retry by order code exists (`orders-submit.ts:949-973`) but the client must know to retry; duplicate-email/resend confusion follows. Admin orders list similarly 504s as history grows.
- **Fix:** handler-level deadline (e.g. 25 s) threaded as remaining-budget into `supabaseRest` calls; collapse `markEmailNotified`'s 3 PATCHes into 1 (or parallelize + 2 s cap); respond to buyer once order+email outcome known, move bookkeeping patches off the critical path; cap admin list with server pagination/limit param.

### D6-01 | BACKEND | HIGH | No migration ledger; re-run order is the schema

- Layer: Schema/migrations. Severity: High.
- Proof: no `schema_migrations`/ledger table anywhere (grep 0). Same function redefined: `reject_order_sync` ×4 (cloud-sync:210, wave2-3:319, pass-b:26, phase15:34), `restore_backup_snapshot` ×3 (wave4:184, pass-a:106, phase16:49), `archive_order_sync` ×3, `tenant_stores_sync_live` ×4, `set_updated_at` ×5, `approve_order_sync` ×2 (orders-sync:198 vs wave2-3:246 — different bodies), `credit_referral_for_order` ×2, `delete_order_sync` ×2 (cloud-sync:308 hard-deletes tenant_orders+store; wave4:328 soft-archive — re-running cloud-sync after wave4 resurrects hard delete), `sanitize_public_store_config` ×2 (pass-a:615 vs copy-overrides:27; copy-overrides header itself says "Do NOT re-run final-closure-pass-a.sql for this"). Headers admit it: non-destructive-guard.sql:7-14 "Older files … must NOT be re-run after it"; master-cloud-sync.sql header "Re-running this file after Wave 0 requires re-running wave0…"; schema.sql header same. Conditional index creation (pass-a:821-855) silently skips unique indexes if dupes exist — schema differs by data state, only a NOTICE records it.
- Impact: nobody can state the live schema from the repo; a well-meant re-run of an old file functionally regresses reject/delete/approve semantics (not just RLS). Fresh-DB rebuild from these files in filename order does not reproduce live.
- Fix: single ordered migration chain + ledger table (name, checksum, applied_at); freeze old files as historical; make conditional-index skips fail loudly; generate a canonical schema dump as the source of truth.

### D6-02 | BACKEND | HIGH | Parallel sources of truth, no sync invariant

- Layer: Schema. Severity: High.
- Proof: website_orders↔admin_orders (submit_order_sync cloud-sync:110, sequential fallback orders-submit.ts:~1550s writes mirrors as "warnings, never a lost order"); tenant_orders↔store_orders mirror (merchant-os:58, transition RPC upserts mirror wave0:~2280 but checkout create_tenant_order_atomic pass-a:866 never writes store_orders); inventory_logs (appendInventoryLogs store-order-core.ts:974, best-effort, failure swallowed) vs inventory_ledger (wave0:503, RPC-only) vs stock inside `tenant_stores.store_config.products` JSONB (the actual source, store-order-core.ts:24-36); store_products table vs config products; store_referrals vs merchant_referrals (wave4:45 "mirror", zero writers in api/src); counters sales_total/orders_count denormalized on tenant_stores vs tenant_orders rows; payment_settings_json column vs store_config mirror vs legacy merchantSettings.payments (store-order-core.ts:340-368 three-tier resolution); shipping_rates_json vs merchantSettings (resolveShippingSettings). `payment_reference` column stores a JSON envelope string (store-checkout.ts:376-390) duplicating shipping_fee/promo/discount/subtotal/cogs columns — two copies of the same money, read via fallback pick() store-order-core.ts:1000s.
- Impact: every aggregate depends on which copy a reader picks; mirrors drift on any partial failure (D6-11/13/16) and there is no reconciliation job that compares them (cron-maintenance prunes/counts, does not reconcile orders↔mirrors or counters↔orders).
- Fix: pick one writer per fact; mirrors become views or trigger-maintained in the same transaction; delete merchant_referrals or write it in the credit transaction; counters derived or trigger-maintained only (already half-done pass-b:446).

### D6-06 | BACKEND | HIGH | limit=1000/2000 silent truncation feeding aggregates

- Layer: Query. Severity: High.
- Proof: `ai_usage_logs … order=created_at.desc&limit=2000` ai-agent.ts:2364 — PostgREST max-rows (Supabase default 1000; live setting Unverified) truncates to newest 1000, then telemetry total/tokens/avg-latency are computed over the truncated set and returned as window totals (ai-agent.ts:2378-2410); the RPC path above it is exact, the fallback is not, and nothing marks it partial. Cron: `store_abuse_reports?status=eq.new&limit=1000` cron-maintenance.ts:521 and `tenant_stores?status=eq.suspended&limit=1000` :527 — exactly at cap, no completeness check; row 1001+ silently unprocessed that run. Referral status paginates correctly (referral.ts:705-722, offset loop) — contrast proves the pattern was known. Merchant AI facts: `tenant_orders … limit=200` ai-agent.ts:1590, revenue/ordersByStatus/topProducts computed over newest 200 only, presented as store facts.
- Impact: wrong admin telemetry and merchant revenue once volume crosses caps; cron backlog invisible.
- Fix: aggregate in SQL (ai_usage_summary already exists — make fallback fail closed or paginate); cron loops until short page; label sampled facts with sample size.

### D6-10 | BACKEND | HIGH | Checkout atomic RPC + ambiguous handling: verified, with a fallback hole

- Layer: Tx. Severity: High.
- Verified good: `create_tenant_order_atomic` (pass-a:866-975) locks store row `for update`, re-checks idempotency hash + receipt claim + CAS stamp/orders_count inside the transaction, updates config+counters and inserts order atomically; unique-violation subtransaction rolls back stock too (:940-968). Client classification (store-order-core.ts:1220-1261): timeout/5xx/unknown-outcome = ambiguous → probe by idempotency hash, then display_id, then receipt; never legacy-fallback (store-checkout.ts:409-441). This is the 2026-12-20 fix and it is present in current code.
- Hole: deterministic 4xx-with-code errors (store-order-core.ts:1231-1232) fall through to the legacy saga (store-checkout.ts:442-452). Deterministic includes check/FK/not-null violations that the legacy insert will hit again — but only after CAS has already deducted stock and bumped counters, opening the compensation window (D6-11) for an order that can never save. It also includes e.g. 42501/permission and serialization/deadlock codes PostgREST maps to 4xx, where retrying through a weaker path masks the real fault. `rpc_missing` (PGRST202) also falls through silently — correct pre-migration, but indistinguishable in logs/metrics from a dropped function in production.
- Fix: legacy fallback only for rpc_missing + schema-missing column errors; other deterministic errors fail the checkout with stock untouched.
- **Impact:** Checkout atomic RPC + ambiguous handling: verified, with a fallback hole — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D6-11 | BACKEND | HIGH | Legacy CAS saga partial-failure windows

- Layer: Tx. Severity: High.
- Proof: saga = CAS deduct+counters (store-checkout.ts:455-465) → insert order (:466) → compensate restore on insert failure (:467-483, ≤5 attempts, breaks on first non-conflict failure). Windows: (a) CAS PATCH commits but response lost → casUpdateStore returns ok:false/conflict:false (store-order-core.ts:845-850) → checkout 502, stock deducted + counters bumped, **no order, no compensation** (compensation only runs after a known CAS success). (b) Insert commits, response lost → legacy.duplicate handling probes idempotency/receipt/display+phone (:484-520) — but compensation restore runs **before** those probes (:467-483): stock restored for an order that actually exists, then duplicate response returned with stock wrong (phantom stock, counters decremented by restore CAS). (c) Compensation itself: applyStockExact restore can error (`errorAr` → break, :472) or CAS conflict exhausts 5 tries → `stockRestored:false` reported but nothing retries later; no outbox/reconciliation. (d) appendInventoryLogs after success is best-effort (store-checkout.ts:528) — ledger/log divergence silent. Same shape in merchant status fallback (D6-13).
- Fix: probe-before-compensate (idempotency/display) before any restore; treat ambiguous CAS as probe-then-decide; durable compensation queue or single RPC only (delete saga once Pass A confirmed live).
- **Impact:** Legacy CAS saga partial-failure windows — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D6-13 | BACKEND | HIGH | Merchant order-status: fallback compensation + trigger-dependent counters

- Layer: Tx. Severity: High.
- Proof: RPC path is one transaction (wave0 transition, locks store then order). Fallback (merchant-order-status.ts:213-354): CAS stock move (:229-258, salesDelta/ordersDelta = 0) → conditional order PATCH (:274-300) → on any failure incl. ambiguous timeout, compensate inverse stock move (:310-328). If PATCH committed but response lost, compensation restores stock while order is cancelled (phantom stock) — and the pass-b counter trigger (pass-b:446-475) has already decremented counters, which compensation does not touch. Counters on cancel/un-cancel move **only** via that trigger: neither RPC (wave0 transition updates status/stock only) nor fallback CAS (deltas 0) adjusts sales_total/orders_count. If pass-b SQL is not live (Unverified), every cancel leaves counters inflated forever; if it is live, fallback+trigger is correct only when PATCH outcome is known. RPC refusal handling: any non-missing RPC failure = 409 transition_refused (:193-210) including ambiguous timeouts where transition may have committed — client told refused, stock/status actually changed (idempotent retry resolves, but response lies).
- Fix: counters inside transition RPC; probe order row before compensating; distinguish ambiguous RPC outcome.
- **Impact:** Merchant order-status: fallback compensation + trigger-dependent counters — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D6-15 | BACKEND | HIGH | Promo claim/release non-atomicity (orders-submit)

- Layer: Tx. Severity: High.
- Proof: claim = redeem RPC (orders-submit.ts:655-688); on ambiguous RPC failure probe redemption row (:691-711); **probe miss/error falls through to CAS claim** (:719-780) — if RPC actually committed and probe raced/errored, CAS increments used_count a second time: 2 uses burned for 1 order, release decrements once. CAS PATCH ambiguous (timeout, committed) → fail 502 (:764-767), caller has no claim object → no release → use burned with no order. already_redeemed + pct mismatch → promo_changed return (:669-678) without releasing the existing redemption. Release = DELETE redemption row then CAS decrement, two writes (releasePromoUse :800-833); crash between → count stays incremented, retry re-claims and increments again. Release decrement is unbound (any current value decremented) — a double-release decrements someone else's claim; caller guard promoClaimSettled (:1097-1111) is in-memory only.
- Fix: claim+order in one RPC transaction; never CAS after ambiguous RPC (fail closed, probe on retry); release as one RPC (delete+decrement atomic, bound to order_code).
- **Impact:** Promo claim/release non-atomicity (orders-submit) — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D6-17 | BACKEND | HIGH | Admin approval: activate-then-mark saga

- Layer: Tx. Severity: High.
- Proof: stampTenantStore upserts tenant_stores status='active', is_live=true (admin-orders.ts:309-352) **before** approve_order_sync marks order deployed_live (:532-560). Crash/timeout between = live store, pending order, no referral/email; self-heal only on re-approve (:493-520 checks deployed_live+active, not active+pending). Rollback (rollbackApproval :380-445) restores snapshot via unconditional PATCH/DELETE — concurrent merchant edits/checkouts between stamp and rollback are clobbered; snapshot restore omits columns added later (only listed cols :395-410). Approve vs reject race: stamp upsert has no status guard; reject RPC locks website_orders row, approval stamp does not — interleaving can end rejected order + active store or approved order + suspended store depending on order of final writes. Referral credit + decision email fire after, outside any transaction (:1202-1215); email failure vs credit success not jointly recorded (email_notified flag only).
- Fix: one RPC: lock order, stamp store, mark approved, insert referral-credit intent; email via outbox with idempotency key.
- **Impact:** Admin approval: activate-then-mark saga — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D6-21 | FULLSTACK | HIGH | Bundle fixed-amount rules ignore actual prices

- Layer: Math. Severity: High.
- Proof (node, formulas verbatim): kaset pairFixed discount = pairs×(1160−990)=170 regardless of tee price (bundle-pricing.ts:233-245). Unit 100 → pair charged 30 (label "any 2 for 990"); unit 400 → 630; unit 580 → 990 (only correct price); unit 700 → 1,230. Merchant editing tee price silently breaks the advertised pair price in both directions. fixedCombo discount = pairs×saveAmount spread over **all** A+B units incl. unpaired (bundle-pricing.ts:248-262): hoodie×10 + cargo×1, save 260 → hoodie unit 476.4, cargo 476 — total saving correct, per-line prices wrong (refunds/COGS per line wrong). qtySave: same saving at qty 2 and qty 99 (:303-320). secondHalf pairs per line only (:265-282): two different sneakers qty1+qty1 = no discount; same line qty2 = half off second. thirdHalf discount from cheapest units but spread proportionally over all lines (:285-301).
- Impact: charged total ≠ advertised deal whenever merchant prices differ from template seed prices — the normal case after any price edit.
- Fix: pairFixed discount = max(0, pairSubtotal − pairPrice) per pair; combo/qtySave spread only over paired units; secondHalf across eligible units sorted.

### D6-25 | FULLSTACK | HIGH | COGS / net profit is partial and pre-discount

- Layer: Math. Severity: High.
- Proof: server profit per line = catalog unitPrice×qty − cogs, computed **before** bundle/promo/prepaid/shipping/COD (store-order-core.ts:665-680, comment admits "before promo/prepaid"); bundle discount therefore never reduces reported profit. anyCost: one costed line makes cogsTotal/netProfit non-null summing only costed lines (:676-680,765-768): A price 1,000 cost 600 + B price 1,000 no cost → netProfit 400, cogsTotal 600 presented as order totals (portal "صافي ربح الطلب" ClientMerchantPortal.tsx:3384-3385). Client freezeOrderCogs same any-semantics (merchantOs.ts:128-150) but uses item.price (bundle-discounted on client) — server and client profit for same order differ by bundle discount. Expenses (store_expenses) never subtracted; shipping collected vs shipping cost not modelled. Portal frozenProfit sums netProfit ?? 0 over billable orders (ClientMerchantPortal.tsx:2444) — uncosted orders count as 0 profit, partial orders count partial.
- Impact: merchant profit analytics overstated by bundle+promo+prepaid discounts and understated/overstated arbitrarily by missing costs; decisions on false margin.
- Fix: profit = total collected − shipping/COD pass-through − Σcogs, null unless **all** lines costed; one implementation shared client/server.

### D7-03 | FULLSTACK | HIGH | Platform assistant & concierge answers never displayed

- Layer: client/server contract · Severity: **High**
- Evidence: server returns `answer` (+`recommendedProductIds`, `products`)
  (ai-agent:2059-2070,2286-2298; live probe 6 body has `answer`, no reply* field). Clients
  pick `replyAr|reply|messageAr|message|text` (PlatformAiAssistant.tsx:153-155,
  StoreConcierge.tsx:161-163) ⇒ always the hardcoded generic line. Concierge picks read
  `picks|recommendations|products`/`productIds` (StoreConcierge:164-168) — `products`
  happens to match, so product cards can render under a generic sentence. Platform
  `suggestedActions/handoffRecommended` are never sent by the server.
- Impact: presales/concierge look dumb/robotic regardless of Gemini health; grounded
  correct answers (probe 6) are computed then thrown away by the UI.
- Fix: add `answer` to client pick lists (one line each) or rename server field; contract test.

### D7-04 | FULLSTACK | HIGH | Merchant advisor: task/brief ignored, summary dropped

- Layer: client/server contract · Severity: **High**
- Evidence: client sends `{task, brief, storeSlug,…}` (MerchantAiGrowthHub.tsx:181-190);
  server reads `tool` + `question|message` (ai-agent:1816-1817) ⇒ tool always defaults to
  audit (unless brief-less question regex fires — question is empty), merchant's brief never
  reaches the prompt. Response: client summary picks summaryAr/summary/overview
  (MerchantAiGrowthHub:146), server sends `answer` ⇒ summary blank; recommendations are
  `string[]` but client `pickRecordArray` keeps only objects (aiClient:284-299) ⇒ Gemini
  recommendations dropped, only deterministic `findings[]` objects render.
- Impact: ads/whatsapp/pricing tools silently run audit; Gemini output largely invisible.
- Fix: accept `task`/`brief` aliases server-side; send `summaryAr` + object recommendations.

### D7-05 | FULLSTACK | HIGH | No keyed image provider configured in prod; media relevance failure

- Layer: config + media cascade · Severity: **High**
- Evidence: live probe 5 `providers`: pexels/unsplash/pixabay `configured:false,
  state:not_configured`; openverse ok/0 items; wikimedia ok/10 raw. Env names in code:
  `PEXELS_API_KEY` (custom-niche-media:535), `UNSPLASH_ACCESS_KEY|UNSPLASH_API_KEY`
  (:581), `PIXABAY_API_KEY` (:639); Openverse/Wikimedia zero-key (`keyOf:()=>''` :695,754).
  None of these names (nor GEMINI_*) appear in `.env.example`. For the anime brief the
  deterministic expansion appended `handmade ceramic pottery craft`, `handmade candles
  artisan`, `handmade crafts artisan products` (niche=handmade dilution), Wikimedia's
  rotating secondary query was the handmade one, and all 7 kept images are near-duplicate
  Iranian handicraft photos (same alt text, scores 4.6–5.5) + 5 bank backfill. 0 anime.
- Impact: custom-niche stores (the exact Brand Preview differentiator) get irrelevant,
  repetitive, non-WebP `original`-format imagery; the curated-provider relevance floor,
  WebP srcset and quality ranking in code are dead paths in prod.
- Fix: set at least PEXELS_API_KEY in Vercel (free tier) + document names in .env.example;
  don't append generic niche-bank queries when planner queries exist; near-duplicate
  suppression (same alt/title prefix) in dedupe.

### D7-06 | FULLSTACK | HIGH | Planner Gemini call routinely exceeds its 7s ceiling → local (reproduced)

- Layer: latency/reliability · Severity: **High**
- Evidence: probe 1 server latencyMs 7,212 = 7,000ms Gemini timeout + ~212ms pre-work;
  wall 9,160ms (extra ~1.95s routing/cold/TLS before handler `startedAt`). Same outcome
  2026-12-20 (8,504ms local). Output demanded is large (10 specials + 16–18 products +
  5 queries + categories, maxOutputTokens 3,200, analyze-niche:298) from flash-lite with
  minimal thinking; input ~1,800–2,500 tok incl. schema. No streaming, no partial salvage:
  timeout ⇒ entire plan is the deterministic bank (correct niche here only because a
  hardcoded anime profile exists, analyze-niche:235-262).
- Impact: merchants wait ~9s for a local answer; Gemini spend/latency buys nothing on
  exactly the custom-niche briefs that need it most. Repeat probe still local (460ms).
- Fix: shrink output (products 16–18→12, specials copy only), or split core vs specials,
  or raise ceiling with eyes open (UX cost), and salvage partial JSON. Do NOT use
  thinkingBudget:0 (400 on 3.x lite, already handled correctly).

### D7-07 | FULLSTACK | HIGH | No observability: local fallback hides *why* Gemini didn't answer

- Layer: reliability/observability · Severity: **High**
- Evidence: analyze-niche local response: `model:null`, no errorCode (handler:496-505);
  ai-agent local: model present, latencyMs 0, no errorCode (probe 6). Timeout vs 429-breaker
  vs quota vs not_configured vs invalid_json are indistinguishable to client, admin UI and
  this audit. `recordAiUsage` logs errorCode to DB for ai-agent surfaces, but planner has
  no usage log at all, and nothing surfaces breaker state except admin-ops cache stats.
- Impact: "Gemini is down / quota gone / key missing" cannot be diagnosed without Vercel
  logs; regressions like D7-06 persist silently.
- Fix: include `aiErrorCode` (typed, no internals) + breaker state in local responses and
  admin telemetry; log planner outcomes to ai_usage_logs with feature='planner'.

### D8-01 | BACKEND | HIGH | `ok:true` when only the owner copy delivered; primary failure recorded as notified

- Layer: Email / delivery semantics. Severity: **High**.
- Proof: `api/_lib/email.ts:354-368` returns `ok: deliveredTo.length > 0`; `adminDelivered`/`ownerCopyDelivered` are separate fields but callers use `ok`: orders-submit stamps `email_notified=email.ok` (`orders-submit.ts:1785-1795`), orders-resend same (`orders-resend.ts:1360-1371`), notify-admin releases claim only `if (!result.ok)` and stamps `result.ok` (`notify-admin-order.ts:748-749`), support returns `Boolean(result?.ok)` (`support.ts:632`), plan-upgrade warning only `if (!email?.ok)` (`plan-upgrade-submit.ts:290`), quote `provider !== 'none'` (`custom-quote-inquiry.ts:345,348`). Only customer-decision guards on `deliveredTo` (`admin-orders.ts:989`).
- Trace: EmailJS primary to `sketchorder.eg@gmail.com` fails, Resend copy to `karimo07zsc@gmail.com` succeeds → `ok:true, provider:'resend', adminDelivered:false` → order marked `email_notified=true`, no warning, notify claim kept so non-admin retry returns `alreadyNotified`. The primary inbox never got the order and every record says it did.
- Impact: silent loss of the primary notification channel; admin badge/retry logic defeated.
- Fix: callers record `adminDelivered` (primary) as `email_notified`; surface `ownerCopyDelivered && !adminDelivered` as a warning state; release notify claim when primary missed.

### D8-02 | BACKEND | HIGH | One `email_notified` flag shared by admin-order mail and customer-decision mail; repeat approve can skip congrats email forever

- Layer: Email / order state. Severity: **High**.
- Proof: submit/resend/notify stamp `email_notified` for the admin email (`orders-submit.ts:1785`, `server.ts:782-810` `markEmailNotified`); decision email stamps the same columns (`admin-orders.ts:997-998`). Repeat-approve skip: `emailAlreadyNotified: adminRow?.email_notified === true || order.email_notified === true` (`admin-orders.ts:512-513`), `skipCreditEmail = alreadyApproved && emailAlreadyNotified` (`:1208`), then reports `{notified:true, provider:'already'}` (`:1213-1215`).
- Trace: order submitted (admin mail ok → flag true) → approve stamps store live → function dies/times out before `fireCustomerDecisionEmail`, or decision mail is never reached → repeat approve sees flag true (from the admin mail) → congrats email skipped permanently, response claims notified. Inverse: decision mail failure sets flag false, erasing the admin-notification record and re-arming notify-admin duplicate sends.
- Fix: separate columns/flags per message type (`admin_email_notified`, `customer_decision_email_notified` + channel/error each); skip logic reads only the decision flag.
- **Impact:** One `email_notified` flag shared by admin-order mail and customer-decision mail; repeat approve can skip congrats email forever — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D8-03 | BACKEND | HIGH | Single EmailJS template (`template_kq9qd4e`, the merchant "New Order" template) renders every server email; several senders pass missing/wrong params

- Layer: Email / template. Severity: **High** (primary channel rendering is not controlled by this repo).
- Proof: default template id identical everywhere (`email.ts:43`, `admin-test-email.ts:46`); that id is documented as "Sketch Order – New Order" for store-owner mail (`src/lib/emailNotifications.ts:40-45`). No per-message template selection exists; `EMAILJS_ADMIN_TEMPLATE_ID` is the only override and is absent from `.env.example` (grep: only `email.ts:213`, `admin-test-email.ts:173`). Param coverage vs the documented template spec (`emailNotifications.ts:97-112`: to_email, owner_name, store_name, order_id, customer_name, customer_phone, customer_address, items, total, order_link, portal_link):
  - Plan upgrade passes **zero** `emailJsParams` (`plan-upgrade-submit.ts:261-286`) → every template variable except to/subject/from is empty in the primary copy.
  - Support passes only `customer_name, customer_email, message, admin_link` (`support.ts:620-625`) → store_name/order_id/items/total/links empty; `admin_link` is not in the documented spec.
  - Quote confirmation reuses the admin params (`custom-quote-inquiry.ts:208-244` used for both calls `:331,:349`): customer receives `order_link`/`portal_link` = `https://sketchorder.vercel.app/#secret-admin` (`:236-237`), `customer_address` = their own email (`:231`), `reply_to` = customer email (`:238`, overridden only if caller replyTo set — `email.ts:226` prefers `replyTo` arg, which for confirmation is adminTo, so reply_to is correct; the links are not), `items` = full internal quote rows.
  - Decision approve/reject, quote, support, test all render through a template built for merchant new-order mail; subject is a param (`email.ts:221`) but body heading/labels are whatever the dashboard template contains.
- Impact: primary (EmailJS) copies of plan-upgrade/support/decision/quote mail are blank-field or wrong-link emails; the Resend HTML (correct) only reaches the owner copy / nobody for customer mail.
- Fix: one EmailJS template per message type (or a generic `{{message}}`/`{{items}}` template every sender fully populates); add `emailJsParams` to plan-upgrade; separate params for quote confirmation. Template bodies must be versioned in repo to be auditable.
- Unverified: actual dashboard template body/To-Email/From settings (not in repo).

### D8-15 | BACKEND | HIGH | Storage object bytes are never backed up and never restored; manifest is write-only

- Layer: Backup / restore. Severity: **High**.
- Proof: collect lists objects into `storageManifest` (path/size/updatedAt/contentType only, `backups.ts:723-789`); header admits "Object BYTES stay in storage" (`:163-166`). Restore paths (`restoreSnapshotLocked` `:1510-1638`, `restoreSnapshotStaged` `:1251-1472`, RPC `phase16…sql:49-269`) contain no storage download/upload/re-link code; `storageManifest` is used only for counts/validate (`:237,376-385`). Restore modal does not mention storage (`BackupsModule.tsx:485-500`).
- Impact: if a bucket is wiped/corrupted, restore re-links DB rows to objects that no longer exist — receipts and support attachments are gone while restore reports success with `storageObjects` count in the snapshot. Combined with cron orphan deletion (§3), the manifest does not protect objects either (cron does not read backups, D8-25).
- Fix: either back up bytes (signed-URL export bundle / copy to a backup bucket) with restore upload, or label the feature in UI as "database only — files not included" and verify manifest-vs-bucket on restore with a missing-objects warning.

### D8-16 | BACKEND | HIGH | Typed domains collect from local mirrors; registry failures do not mark the backup partial

- Layer: Backup / collect completeness. Severity: **High**.
- Proof: `collectSnapshotWithin` (`backups.ts:819-861`): orders from `localStorage 'sketch_order_client_requests'` (`:821`), stores from `'sketch_tenant_stores'` (`:823`), customers local unless `adminOrders` passed (`:824-826`); plans/promos/overrides via registries with failures swallowed — `loadPlansForAdmin().catch(()=>undefined)` (`:829`), promos fallback to local state (`:830-832`), `fetchTemplateOverrides().catch(()=>undefined)` (`:833`). None of these add to `partial_error`; completeness is decided only by settings+raw+storage errors (`:836-842`, `buildSnapshot` `:261-263`).
- Trace: backup taken on a fresh/other device (or after localStorage clear, or registry cloud read fails) → typed orders/stores/plans/promos/overrides empty or stale, snapshot labelled `complete`. Restore then exact-replaces local orders/stores with the empty lists (`:1348,1383-1389`, `allowEmpty:true`) and **deletes promos / resets overrides absent from the snapshot** (`:1415-1447`) — i.e. a "complete" backup can wipe live promos/overrides on restore.
- Fix: collect typed domains from cloud (or derive from rawTables), record registry/local-source failures as `partial_error`, and refuse promo/override deletion when the snapshot's typed lists were not cloud-verified.
- **Impact:** Typed domains collect from local mirrors; registry failures do not mark the backup partial — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D8-17 | BACKEND | HIGH | Settings-cache fallback bypasses admin-hash redaction

- Layer: Backup / redaction. Severity: **High** (within requested verification scope).
- Proof: `collectSettings` cloud-complete path redacts (`backups.ts:467-473`), but the cached fallback returns `cached.settings` verbatim (`:485-488`). The cache writer stores **all** `admin_settings` rows unredacted: `syncSettings` selects `key,value,updated_at` for every row and writes the full map to `sketch_admin_settings_cache` (`src/lib/admin/cloudSyncEngine.ts:381-415`, map build `:410-411`). `admin_credentials` is an `admin_settings` row (`api/_lib/admin-credentials.ts:3,40`).
- Trace: cloud settings read incomplete (partial) + cache present → snapshot `settings` contains `admin_credentials` value incl. password hash → persisted to `admin_backups.snapshot_data`, local mirror, or downloaded JSON. Redaction only re-applies on validate/import (`backups.ts:392-396`), i.e. after the file/row already exists.
- Fix: redact in `collectSettings` on every return path and in the cache writer; add a buildSnapshot-level assertion stripping `SECURITY_SETTING_KEYS` from `settings` and `rawTables.admin_settings`.
- **Impact:** Settings-cache fallback bypasses admin-hash redaction — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D8-19 | BACKEND | HIGH | Overall restore is not atomic and not upsert-only: staged typed pass overwrites RPC results and deletes promos/overrides

- Layer: Restore / partial failure. Severity: **High**.
- Proof: RPC applies raw tables transactionally (`phase16…sql:177-260`), then `restoreSnapshotStaged` always runs (`backups.ts:1629-1638`) and re-applies typed domains over the same tables: orders→`admin_orders` onConflict `order_code` (`:1342-1347`) with `mapLocalOrder` forcing `email_notified:false` (`adminData.ts:171`) and `admin_notes`=customer notes, `receipt_url`=receiptPath (`adminData.ts:168-169,216-235`) — overwriting RPC-restored values; customers→`admin_customers` (`backups.ts:1351-1359`); stores via `saveTenantStore` per store (`:1365-1389`); plans publish (`:1392-1413`); **promos absent from snapshot are deleted** (`:1415-1432`); **overrides absent are reset** (`:1434-1449`); settings re-upserted (`:1451-1461`). Local registries exact-replaced (`:1348,1353,1383-1389`). Deadline can stop mid-staged-pass with earlier domains applied (`:1265-1272,1316,1372`).
- Impact: "atomic server restore" (`backups.ts:1558` progress label) covers only raw tables; final state is typed-domain-wins, can regress fields the raw restore just fixed, and a mid-pass failure/deadline leaves a half-restored system whose only rollback is the pre-restore snapshot (itself subject to D8-16/D8-22). Header contract (`backups.ts:19-25`) discloses promo/override deletion but not typed-over-raw overwrite.
- Fix: when RPC succeeds, skip typed cloud writes for tables already restored raw (typed pass = local registries only), or drop typed domains from snapshot and restore raw-only; report per-domain applied/failed in result, not only warnings.

### D8-20 | BACKEND | HIGH | Generic RPC throw (network/abort/timeout) falls through to staged half-restore; abort outcome ambiguous

- Layer: Restore / failure handling. Severity: **High**.
- Proof: `backups.ts:1558-1627`. `data.ok===false` aborts (correct, `:1574-1584`); missing-function error falls back with warning (`:1585-1605`); but the outer `catch` rethrows only if message matches `/اتلغت|اترفضت/` (`:1610-1614`) — any other throw (fetch network error, `AbortSignal` 180s deadline `:1497-1505`, PostgREST 5xx thrown by client) adds a warning and proceeds to staged client upserts (`:1615-1618,1629`).
- Trace: RPC commits server-side but response is lost / client aborts at deadline → staged pass re-applies everything non-atomically on top (plus D8-19 overwrites/deletes). RPC rolls back on statement timeout → staged pass half-applies exactly what the server refused, contradicting the comment at `:1575-1578`.
- Fix: fallback only on proven missing-function; abort/network = stop, report "outcome unknown, verify before retrying", never auto-stage.
- **Impact:** Generic RPC throw (network/abort/timeout) falls through to staged half-restore; abort outcome ambiguous — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

### D8-26 | BACKEND | HIGH | Orphan cleanup can delete objects referenced only from JSONB, backups, or local drafts

- Layer: Cron / data loss. Severity: **High**.
- Proof: reference scan is the 6 columns above (`cron-maintenance.ts:159-185`); no JSONB scan, no `admin_backups` scan, no `store_config` scan. Receipt upload precedes order submit by design (`orders-upload-receipt.ts:13-16` "The order itself may not exist yet"), path held client-side until submit; support attachment upload precedes send similarly (`support.ts:299` signed upload, claimed on send). 48h gate (`:46,334`) is the only protection for those in-flight references.
- Trace A: customer uploads receipt, abandons checkout with local draft, returns after 48h+ → cron has deleted the object → submit references a missing receipt (email CID download fails, admin sees broken receipt). Trace B: object referenced only inside a backup snapshot (order row since deleted/changed) → cron deletes it → later restore re-links to a missing object (compounds D8-15). Trace C: any image URL pasted into store_config pointing at the 3 buckets → deleted while live store references it.
- Fix: scan JSONB holders (store_config ×2, items, user_state, admin_backups manifest+raw receipt fields, settings, layout_config) with the same classifier; raise grace for upload-prefix paths or track pending-upload claims with expiry > grace; never delete objects listed in any retained backup manifest.
- **Impact:** Orphan cleanup can delete objects referenced only from JSONB, backups, or local drafts — consequence falls on the user/operator path named in the evidence above; severity HIGH reflects reach × data/money/UX damage, not code ugliness.

## SECTION B — MEDIUM DEFECTS

### B1. Frontend / Fullstack

### D1-03 | FRONTEND | MEDIUM | parseRoute edge inconsistencies (executed)

Evidence (36-case run): `#/home`→not_found (routing.ts:65 excludes `'home'` but path is `'/home'`); `#/portal/nbt/extra`→portal/nbt (extra silently dropped, routing.ts:76) vs `#/store/nbt/extra`→store slug `nbt/extra` (routing.ts:74 join) → not-found downstream; `#/templates?x=type=recovery`→recovery (routing.ts:61 substring match hijacks any hash containing the string, incl. a store slug/query); `#/store/nbt%2Fevil`→slug `nbt/evil`; `#/demo`→templates but real `/demo`→not_found; `#/store`→not_found while `#/portal`→portal/''. Impact: deep-link behavior depends on which spelling the sender used; recovery hijack can strand a user in the password form from a crafted/accidental link. Fix spec: normalize `'/home'`; one slug-segment rule for store/demo/portal (reject or join, same everywhere); recovery only when hash parses as auth params (`type=recovery` as a param, not substring); reject decoded `/` in slugs.

### D1-06 | FRONTEND | MEDIUM | Shared mutable `activeTenantSubdomain` defaults to 'kaira'; portal tab opens a specific store the user never chose

Evidence: App.tsx:134 initial `'kaira'`; `openMerchantPortal()` App.tsx:630-637 falls back to `activeTenantSubdomain`, so bottom-nav portal from a cold home visit goes to `#/portal/kaira`; after visiting any store, portal defaults to that store. One state slot serves store route, portal route, and defaults. Impact: wrong-store portal landing / denied gate for a store that isn't theirs; support confusion. Fix spec: separate `portalSlug`/`storeSlug`, default portal to '' (chooser/My Stores) unless explicitly passed.

### D1-07 | FRONTEND | MEDIUM | Branch-mounted modals + recovery precedence: open state survives into branches that don't render it

Evidence: orderModalNode/secretGateNode rendered only in some App branches (templates/home both; studio/demo order only; admin/portal/track/privacy/terms/not_found/tenant-live neither). Open order modal → hash to `#/portal/x` → modal vanishes but `orderModalOpen` stays true and dock-overlay signal (App useDockOverlaySignal) keeps dock retracted; return home → modal reappears unprompted. `isPasswordRecovery` branch App.tsx:822 sits after studio/templates/track/privacy/terms/not_found branches, so a recovery event while in Studio is unreachable until navigation. Admin route when unauthenticated opens gate but leaves previous viewMode mounted behind it; closing gate clears hash → hashchange forces home even if user came from templates. Fix spec: render modal nodes once outside branch switch (single wrapper), recovery check before view branches, gate close restores previous hash/view.
- **Impact:** Branch-mounted modals + recovery precedence: open state survives into branches that don't render it — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-08 | FRONTEND | MEDIUM | Three duplicate route-sniffers diverge from parseRoute; dictionary can never load on a legal URL

Evidence: i18n/index.tsx:54-65 isStoreLanding (`#/store/`, `#store=`, `/store/`, `?store` presence — no case/trailing/query-hijack rules), register-sw.ts:15, googleAuthService.ts:243. Legal URL `/?store=nbt#/templates`: parseRoute→templates, isStoreLanding→true, LanguageProvider effect i18n:224 returns early and hashchange listener :245 only fires on change → templates page renders with STORE_T_FALLBACK 5 keys / raw key names indefinitely. Root provider also runs syncLangToUrl + applyLocaleMeta on store landings (i18n effect [lang]), rewriting store URL with `?lang=` and platform title/meta, racing TenantLiveStore's store title effect. Fix spec: import parseRoute everywhere; store-landing = route.kind==='store'; skip lang URL/meta sync on store kind.
- **Impact:** Three duplicate route-sniffers diverge from parseRoute; dictionary can never load on a legal URL — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-10 | FRONTEND | MEDIUM | Unstable context values re-render whole storefronts

Evidence: DemoStoreContext.tsx:288 `const value: DemoStoreValue = {...}` new object every provider render, no useMemo; provider holds searchQuery/toast/cart/menu state, so each keystroke/toast re-renders every useDemoStore consumer in the paradigm tree. shippingSettingsContext.tsx:25 inline `value={{settings,codExtraFeeEgp}}`. Contrast i18n/storeLanguage which memoize. Toast timer DemoStoreContext:203-208 never cleared on unmount. Fix spec: useMemo value with complete deps (split state/actions contexts if needed), memo shipping value, clear toast timer in effect cleanup.
- **Impact:** Unstable context values re-render whole storefronts — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-11 | FRONTEND | MEDIUM | God files + branch duplication make every route change a multi-thousand-line edit

Evidence: LOC table above; App.tsx 1,057 with 11 hand-duplicated branch returns each re-mounting PageScrollBar/SupportLauncher/dock/modals inconsistently (see D1-07); FullPageStoreStudio 6,573 and ClientMerchantPortal 4,325 mix data loading, persistence, and rendering with 16/11 effects and 19/… refs. This is measured structure, not taste: D1-05/D1-07 are direct products of it. Fix spec: extract route table + shell layout (one chrome mount), split portal/studio by tab/panel with colocated hooks; no behavior change in same step.
- **Impact:** God files + branch duplication make every route change a multi-thousand-line edit — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-13 | FRONTEND | MEDIUM | Import cycles are type/dynamic artifacts today, but coupling guarantees tomorrow's runtime cycle

Evidence: method — custom graph + Tarjan SCC, 732 nodes/1,920 edges. Raw SCCs: 9-node catalog cluster (studioData, studioDataLite, catalogProfiles, productPools, storeCategories, storeLayoutLite, heroArchetypes, templateOverrides, types), i18n+5 locales (6), cloudQueue↔userSync, GlobalBrandPreviewContext↔brandPreviewRegistry, DemoStoreContext↔templateCardComposition, MobileScrollExperience↔MobileSectionSheet. Manual edge audit: cloudQueue→userSync is dynamic import only (cloudQueue.ts:52), brandPreviewRegistry→context is `import type` (brandPreviewRegistry.ts:7), types→heroArchetypes is type-position `import()` (types/index.ts:662), templateOverrides→studioData is type-only (:66). No proven runtime cycle. But studioData.ts:95,102 runtime-imports types + templateOverrides, heroArchetypes.ts:3 runtime-imports studioData, types/index.ts runtime-imports config — one value import added in the wrong direction creates a TDZ crash that tsc will not flag. No madge/dpdm/eslint import plugin configured (oxlint import plugin off by default). Fix spec: enable oxlint --import-plugin in lint script, add SCC check to verify scripts with type-edge exclusion, move shared constants out of types/index.ts.
- **Impact:** Import cycles are type/dynamic artifacts today, but coupling guarantees tomorrow's runtime cycle — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-16 | FRONTEND | MEDIUM | Whole-map localStorage writes lose edits across tabs and across concurrent saves

Evidence: `sketch_tenant_stores` whole-record JSON written from stale in-memory maps at ClientMerchantPortal.tsx:1191,1209, OwnerAdminPage.tsx:657,729,1556, backups.ts:1382; portal has no storage listener for this key (its storage listener :942 is identity-only), so tab B's save overwrites tab A's store edits in local/anonymous mode (cloud CAS mitigates only authenticated cloud path). Inside one tab, persistStores has no queue: two overlapping calls capture same previousStores, second optimistic setAllStores(updatedStores) clobbers first, failure revert restores pre-both state. Same pattern: sketch_order_client_requests read-modify-write (storePersistence saveWebsiteOrderLocal) across tabs. Fix spec: per-store keys or merge-on-write under crossTabLock; serialize persistStores with a promise queue; storage-event reload for the map key.
- **Impact:** Whole-map localStorage writes lose edits across tabs and across concurrent saves — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-17 | FRONTEND | MEDIUM | Brand Preview meta is whole-object last-writer-wins across tabs

Evidence: GlobalBrandPreviewContext persist() writes entire meta JSON; handleStorageEvent :1760-1830 adopts incoming meta with no updatedAt/version comparison (data.updatedAt exists but unused for ordering); updateBrandPreview merges patch into this tab's state then persists whole object. Generation guard protects modal drafts composed before a cross-tab change, but two tabs actively editing different fields (one pauses, other edits name) — second persist overwrites first's field silently. IDB blobs are shared, meta is not merged. Fix spec: field-level merge on storage event (compare updatedAt per field or revision vector), or crossTabLock around read-merge-write; at minimum reject adopting older updatedAt.
- **Impact:** Brand Preview meta is whole-object last-writer-wins across tabs — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-18 | FRONTEND | MEDIUM | IndexedDB wrapper resolves on request success, not transaction commit; blocked DB = hard error

Evidence: previewMediaIdb.ts runTx :145-163 resolves in request.onsuccess, no tx.oncomplete/onabort — put/delete/clear can still abort (quota) after caller was told success; putPreviewMedia :256 then registers URL + meta references an id that may not exist after reload (missingBrandPreviewImageCount exists precisely because this happens). openDb :135 onblocked rejects immediately instead of waiting (another tab holding old version → user-facing storage error). Safari private / IDB unavailable: rejects with Arabic error, no memory fallback — brand preview images simply cannot be used. Fix spec: resolve on tx.oncomplete, reject on tx.onabort; onblocked → wait with timeout + notice; document/test private-mode behavior.
- **Impact:** IndexedDB wrapper resolves on request success, not transaction commit; blocked DB = hard error — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D1-20 | FRONTEND | MEDIUM | Corrupted-shape storage: validators are shallow or absent at cast sites

Evidence: safeJsonParse without validator + cast at googleAuthService.ts:148 (`as GoogleUserProfile` — a stored string/number is returned as a profile; callers mostly `?.email` so impact is wrong-identity UI, not crash, sampled), CustomQuotesModule.tsx:56 (array-checked after), OrderModal.tsx:677-678, OwnerAdminPage.tsx:1006, adminData.ts:363, templateLikes.ts:73, supportChat.ts:145. Top-level-only validators: portal/admin tenant stores (ClientMerchantPortal.tsx:620, OwnerAdminPage.tsx:454) accept any non-array object — nested malformed storeConfig reaches renderers; loadStudioDraft (studioData.ts:16225) validator checks object-ness only, Studio then checks products/categories arrays (:3211) but not other config fields. JSON.parse direct in src = 6 sites, all try-wrapped sampled (Navbar.tsx:35, crossTabLock.ts:64, restClient.ts:54). Impact: hand-edited/legacy/quota-truncated values degrade unpredictably per surface instead of one discard path. Fix spec: schema validators per key at the storage boundary (isRecord + field checks), quarantine-and-discard on mismatch with telemetry count.

### D2-04 | FRONTEND | MEDIUM | Real chrome touch targets under 44px @393 (measured)

- Template card thumb actions «معاينة الموبايل»/«استخدام القالب» 145×**40**: `!min-h-[40px]` important beats coarse 44 rule (`src/components/templateCardComposition.tsx:5998-6014`); hover capsule `!min-h-[34px]` (:5927-5945, fine-pointer only).
- Demo upgrade link 227×32 (a[href] not covered by coarse rule `src/index.css:394-403`, buttons/inputs only); home logo link 30×28; home anchor/footer links h=14–30 (7 links measured). Inline-link exemption is documented (index.css:391) but logo + upgrade CTA are primary actions.
- Fix: thumb actions `!min-h-[44px]`; add min-height/padding to logo + upgrade links; leave inline text links.
- **Impact:** Real chrome touch targets under 44px @393 (measured) — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D2-05 | FRONTEND | MEDIUM | StudioAiCopilotDrawer: Escape+focus OK, no scroll lock/trap/restore/safe-area

- `src/components/ai/StudioAiCopilotDrawer.tsx:263-269` dialog+aria-modal, `w-[min(420px,100vw)]`, `max-h-[100dvh]`; Escape+initial focus via `useAiPanelKeys` (`src/components/ai/aiShared.tsx:261-277`, wired :131).
- Proof @393: dialogs=1, active=close button, Escape closes; body/html overflow `''` while open (Studio behind can scroll), no Tab trap/restore in code, composer bottom has no `env(safe-area-inset-bottom)`.
- **Impact:** StudioAiCopilotDrawer: Escape+focus OK, no scroll lock/trap/restore/safe-area — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.
- **Root-cause fix:** Route through shared AccessibleModal primitives: body scroll lock, Tab trap, focus restore, safe-area bottom padding.

### D2-06 | FRONTEND | MEDIUM | SupportChatWidget: no dialog role/lock/trap; focus not moved on identity step

- `src/components/support/SupportChatWidget.tsx:479` panel `w-[360px] max-w-[calc(100vw-1.75rem)] max-h-[calc(100dvh-162px)] bottom-[146px]`, no role/aria-modal, no scroll lock; Escape works (:279-281, proven); autoFocus only on composer (:713) — proof: on open with identity form activeElement=BODY. No safe-area inset (mobile bottom is a fixed 146px assumption above dock+launcher; lg `bottom-5` no inset). Close button `w-8 h-8` (:498) is rescued to 44 only by coarse-pointer CSS.
- Fix: role=dialog+aria-label, focus first field on open, safe-area-aware bottom.
- **Impact:** SupportChatWidget: no dialog role/lock/trap; focus not moved on identity step — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D2-07 | FRONTEND | MEDIUM | TemplateLivePreviewModal: lock+Escape+focus-close, no trap/restore, no safe-area

- `src/components/TemplateLivePreviewModal.tsx:241` lock, :271-274 Escape+focus close, :292-300 dialog 94vw×92dvh. Proof @393: lock hidden/hidden, root visibility hidden, Escape closes + restores. No Tab trap/restore in code (desktop root stays visible → Tab escapes to gallery behind); panel has no safe-area padding (centered 92dvh, p-2 — low risk, noted).
- **Impact:** TemplateLivePreviewModal: lock+Escape+focus-close, no trap/restore, no safe-area — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.
- **Root-cause fix:** Add Tab trap + focus restore + safe-area padding to LivePreviewModal (lock/Escape already proven).

### D2-08 | FRONTEND | MEDIUM | Portal drawers: nav drawer no Escape/focus handling; order drawer no dialog role

- `src/components/ClientMerchantPortal.tsx:596` lock covers both; order drawer Escape :599, but markup :3349-3350 has no role/aria-modal, close `p-1` (:3353); nav drawer :2920 dialog+aria-modal but no Escape handler, no initial focus/trap/restore. Both `right-0` physical (correct RTL start side; wrong side if platform lang=en) and full-height with no safe-area padding. Runtime unverified (needs merchant auth) — code evidence only.
- **Impact:** Portal drawers: nav drawer no Escape/focus handling; order drawer no dialog role — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.
- **Root-cause fix:** Give both portal drawers dialog role, Escape, focus trap/restore, logical inset-inline-end positioning, safe-area padding.

### D2-09 | FRONTEND | MEDIUM | SketchSelect sheet: strong keyboard, no safe-area, no scroll lock

- `src/components/ui/SketchSelect.tsx:227-234` Escape closes+refocuses trigger, Tab closes, arrows/Home/End, focus search/selected on open (:198-212), portal to body. Mobile sheet `fixed inset-x-3 bottom-3 max-h-[55dvh]` (:354): bottom-3=12px < home-indicator inset, no `env(safe-area-inset-bottom)`; backdrop blocks pointer but page behind isn't scroll-locked (menu repositions on scroll :187-195). Search input text-base=16px. Runtime sheet unverified: studio triggers measured 0×0 @393 (hidden template picker), couldn't open headlessly.
- **Impact:** SketchSelect sheet: strong keyboard, no safe-area, no scroll lock — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D2-10 | FRONTEND | MEDIUM | Forbidden copy `لوحة تحكم التاجر` is user-visible (8 occ)

- Rendered: landing heading `app.022` (`src/i18n/locales/ar.ts:27` → `LandingPage.tsx:290`, confirmed in `/` rendered text), order receipt note `order.106` (ar.ts:403 → OrderModal.tsx:2157), blog bodies (`src/data/blogArticles.ts:100,140`), order tracking (`OrderTrackingPage.tsx:164`), admin modules (`admin/StoresModule.tsx:162`, `admin/OrdersModule.tsx:626`). `hero.005` (ar.ts:80) defined, no literal usage found.
- Clean: محتشمة 0; محتشم 5 occ all internal keyword/regex (`nicheMediaEngine.ts:2664,2683,2809`, `mergeBrandPreview.ts:841`); DataBase 0; قوالب جاهزة 0; Vercel 235 occ = admin UI/locales (83), code/comments/types/service (rest), template figma metadata (`studioData.ts:5372-5527`, attribution data), `sketchorder.vercel.app` URLs — no non-admin user-visible "Vercel" copy found.
- **Impact:** Forbidden copy `لوحة تحكم التاجر` is user-visible (8 occ) — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.
- **Root-cause fix:** Replace user-visible «لوحة تحكم التاجر» with customer-facing copy (e.g. «لوحة متجرك») in landing/order/blog/tracking; admin-internal occurrences may stay only if Kareem approves.

### D2-11 | FRONTEND | MEDIUM | EN Studio still shows hardcoded Arabic chrome

- Proof: `shot-en-dark-393-_studio.png` (en/dark): long-press hint fully Arabic + «النصوص» section among English sections. Sources: `src/components/studio/InlinePreviewEditor.tsx:946-947`, `FullPageStoreStudio.tsx:5294` title, `studio/CopyTextsPanel.tsx:140,147,183`, Copilot drawer Arabic-only (`StudioAiCopilotDrawer.tsx:273` etc.). Storefront ar/en-only is by design; Studio chrome is platform surface.
- Fix: route through t() keys (locale files have full parity, D2 metrics) or explicitly scope Studio Arabic-only.
- **Impact:** EN Studio still shows hardcoded Arabic chrome — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D3-02 | FULLSTACK | MEDIUM | Kicks secondHalf counts pairs per cart line, not across eligible units

- Where: `config/bundle-pricing.ts` secondHalf branch (kicks rule :74).
- Proof: two different sneakers qty1+qty1 (2000+1800) → discount **0**, no free shipping. Same shoe qty2 → discount 1000 + freeShip + gift. Pairs counted per cart line, not across eligible units.
- Impact: «الثاني بنصف الثمن + شحن مجاني» silently doesn't apply to the normal two-different-pairs cart.
- Fix: pool eligible units across lines, discount every 2nd (cheapest-first), spread discount.

### D3-04 | FULLSTACK | MEDIUM | Economy promo parity: client displays discount server does not charge

- Where: client `src/lib/merchantOs.ts:383` promoDiscountFor (no plan gate) + portal preserves promoCodes on non-Pro save (`ClientMerchantPortal.tsx:2065`); server `api/_lib/store-order-core.ts` promoDiscountFor returns newsletter-only for economy rows.
- Proof: code trace — downgraded/legacy Economy store with active promoCodes in config: storefront displays discount, server charges full price. Numeric example: subtotal 1000, code 10% → client total 900+shipping, server 1000+shipping.
- Impact: customer sees lower total than charged (prepaid transfer mismatch risk).
- Fix: gate client promo display by plan (pass planTier into promoDiscountFor) or honour codes server-side for economy.

### D3-05 | FULLSTACK | MEDIUM | Cart restore clamps qty to 999 + unvalidated variants vs server max 99

- Where: `src/lib/cartPersistence.ts` restoreCartForSlug (qty clamp 1–999, variant copied unvalidated).
- Proof: restore clamps qty to 999 while server rejects aggregated qty >99 (`store-order-core.ts` priceOrder quantity_invalid) and rejects invented/stale variants (variant_invalid); comment claims "quantities clamp" but no stock/variant revalidation on restore. Stock-issue UI may block some cases; qty 100–999 with ample/no stock reaches checkout and fails there.
- Impact: restored cart can dead-end at submit with generic error instead of being repaired on load.
- Fix: clamp to min(99, stock) and drop/reset selectedSize/Color not in product's current variants, with notice like price changes.

### D3-08 | FULLSTACK | MEDIUM | Hal hal-1/hal-2 photo-label mismatch still open in code

- Where: `src/components/studioData.ts:11350-11364` comments + hal-1/hal-2 imageUrls (:11365-11389).
- Proof: code itself records hal-1 photo is a hand-tool set for «فرشاة تنظيف لاسلكية 7×1» and hal-2 a blender for «جهاز بخار الدهون», "STILL OPEN… needs client photos"; hal-3/hal-4 verified fixed. Category tabs themselves are correct (0 empty/orphan in probe).
- Impact: first two products of Hal show wrong-product photos (label/photo mismatch) in cover/preview/store.
- Fix: replace with verified brush/steamer photos or client photos; until then swap explicit order so verified products lead.

### D3-09 | FULLSTACK | MEDIUM | Brand Preview hero repeats: perfume 59/153 distinct heroes

- Where: scan output (17×153) + gate logic `scripts/scan-all-17-niches-153-templates.mjs:318-345`.
- Proof: distinct heroes per niche — perfume 59/153, plants_home 71/153, jewelry 94/153, fitness 95/153, food 103/153, footwear/digital 120/153, books 138/153, electronics 141/153 (8 niches at 153). Gate passes because coherent pool <153; worst-repeat bounded.
- Impact: under perfume/plants/etc. Brand Preview, most template covers share hero photos — gallery looks repetitive despite "153 templates" claim; repeats are evenly spread, not adjacent-guaranteed at gallery level (24-window asserted elsewhere, not re-run).
- Fix: enlarge coherent media banks for perfume/plants_home/jewelry/fitness, or disclose/accept as pool limit.

### D4-03 | FRONTEND | MEDIUM | catalog chunk 580.6 raw KB is the only >500kB warning; nicheMediaEngine 327.7 raw/108.1 gz dynamic

- Layer: bundle/data-as-JS. Severity: Medium.
- Evidence: build warning verbatim above; catalog in studio/portal/admin closures; nicheMediaEngine in no measured static closure (dynamic — whichever flow imports it pays 108.1 gz at that moment, likely brand-preview/niche adaptation).
- Impact: parse cost on studio/portal/admin entry; niche flow stalls on a 108KB gz download+parse.
- Fix: data chunks → fetchable JSON (brotli 97.8/83.8 already shows compressibility; JSON also skips JS parse), or split catalog by category with lazy per-category chunks.

### D4-04 | FRONTEND | MEDIUM | index.css 262.5 raw / 38.4 gz render-blocking on every route incl. store

- Layer: CSS. Severity: Medium.
- Evidence: dist/index.html stylesheet link; CSS totals per route 45–47 gz; store-total carries index.css 38.4 + storefront.css 6.9. Store-core scale hides this (0 CSS counted) — shoppers still download it.
- Impact: first paint gated on 38.4 gz CSS even for a bare storefront.
- Fix: split platform-only CSS out of index.css (platform.css already exists at 6.8 gz — the split is incomplete); store route should ship storefront+base only.

### D4-06 | FRONTEND | MEDIUM | CLS 0.6989 during templates scroll; 0.0272 desktop load

- Layer: runtime/layout. Severity: Medium (scroll CLS under programmatic scroll; user-gesture CLS excludes shifts within 500ms of input, so real-user CLS likely lower — but skeleton→card height mismatch also causes scrollbar/content jump users see).
- Evidence: probe scrollProbe cls; desktop load entries [0.0137,0.0134]. Skeleton height formula `platform.css` `.tpl-card-skeleton{padding-top:calc(62.5% + 122.5px)}` vs real card height.
- Fix: make skeleton/intrinsic size exactly match mounted card height at each breakpoint; reserve cover aspect boxes (also D4-08).
- **Impact:** CLS 0.6989 during templates scroll; 0.0272 desktop load — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D4-07 | FRONTEND | MEDIUM | Local WebP twins shipped on disk but unused; fallback JPEG/PNG oversized

- Layer: images. Severity: Medium.
- Evidence: `smart-image.ts:373-378` LOCAL_WEBP_TWINS={} (UTF-8-push rationale) vs feature-art WebP twins used at :382-387; inferno fallback jpg 298,698B served (natural 1000×1333 → rendered 343×196) vs webp twin 165,186B; support-mascot.png 15,813B 256×321 → 34px vs webp 14,266B; stale comments `SupportLauncher.tsx:32`, `InfernoPizza.tsx:178-185`; SW precaches brand PNGs not WebPs (`public/sw.js` PRECACHE_URLS).
- Impact: every platform visitor downloads PNG mascot; inferno cover fallback is 1.8× the WebP bytes at 3× needed resolution.
- Fix: verify whether binary twins actually reach Vercel (feature WebPs suggest yes); if yes, populate LOCAL_WEBP_TWINS, point SupportLauncher/Inferno fallback at .webp, precache WebP; correct stale comments either way.

### D4-11 | FRONTEND | MEDIUM | Home load long task 326ms; DOM 2,090

- Layer: runtime. Severity: Medium.
- Evidence: home mobile long tasks [326,110,102], animations 7/7 running at load, IO 10.
- Fix: defer below-fold sections' JS/animation init until near viewport; audit the 326ms task (likely hydration of strip/features).
- **Impact:** Home load long task 326ms; DOM 2,090 — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-28 | FULLSTACK | MEDIUM | Newsletter promo default-on public code

- Layer: Math. Severity: Medium.
- Proof: resolveNewsletterPromo returns enabled AHLAN10 10% when config absent (config/newsletter-promo.ts:17-21,41-44); server honours it for economy and as fallback for pro (store-order-core.ts:500,507); portal UI card removed 2026-12-16 (ClientMerchantPortal.tsx:3873) so merchant cannot see/disable it in UI while checkout still discounts anyone typing AHLAN10. Percent clamp 1..50 if configured.
- Impact: 10% margin leak on every store that never configured it; contradicts removal decision recorded in memory.
- Fix: default disabled absent explicit merchant config; restore UI toggle or remove server honouring.

### D7-08 | FULLSTACK | MEDIUM | Kill switch / quota do not cover the planner (the biggest Gemini consumer)

- Layer: quota governance · Severity: **Medium**
- Evidence: aiGate/beforeNetwork only wired in ai-agent handlers; analyze-niche
  callGemini (handler:294-303) has no beforeNetwork, no ai_config read. Only guards:
  durable rate limit 12/10min/IP (handler:449-467) + Turnstile monitor-mode (probe: no
  token needed). Admin "kill switch" therefore does not stop planner Gemini burn.
- Impact: runaway cost/abuse path remains open when admin thinks AI is off; quota
  dashboards undercount total Gemini usage.
- Fix: wire planner through aiGate('planner') + usage logging; enforce Turnstile for
  brand_preview_ai once monitor data is clean.

### D7-09 | FULLSTACK | MEDIUM | Cache keys are language-blind (and vision store-blind)

- Layer: cache correctness · Severity: **Medium**
- Evidence: explicit cacheKeys omit `lang` everywhere: vision
  `vision:{mode}:{sha}:{hintHash}` (ai-agent:959, also omits storeName/nicheHint),
  studio (:1458), merchant (:1849), platform (:2045), concierge (:2257). System instruction
  language differs by lang but isn't in the key (cacheKeyOf gemini-core:259-275 only hashes
  system/prompt when no explicit key). TTLs 5–60min.
- Impact: an English request can receive the cached Arabic answer (and vice versa) for up
  to an hour on vision; wrong-language presales answers.
- Fix: append lang (and vision storeName/niche) to every explicit cacheKey.

### D7-10 | FULLSTACK | MEDIUM | Planner semantic cache can serve another merchant's product copy

- Layer: cache correctness · Severity: **Medium**
- Evidence: semanticCacheKey (planner:1142-1157) = lang+variants+storeName tokens+brief
  tokens+categories tokens; **merchantProductTitles excluded**, token-set (order/negation
  lost, stopwords removed). Cached PlannerResult includes products derived from the first
  merchant's titles (sanitizePlan leads with merchant titles, planner:1080-1090). TTL 30min,
  per instance, Gemini results only.
- Impact: two merchants with same brief/store-name tokens get each other's product titles
  in preview copy — confusing, potentially embarrassing.
- Fix: include product-title tokens in the key (or strip merchant-derived rows before caching).

### D7-11 | FULLSTACK | MEDIUM | Quota is check-then-act, global cap memory-only, counting after success

- Layer: quota reliability · Severity: **Medium**
- Evidence: beforeNetwork reads usageToday then returns true (ai-agent:401-423); count
  increments later in recordAiUsage only on source gemini (:270-276). Parallel requests
  (different cache keys) all pass before any count lands. Global quota checked only against
  in-memory counter (:407-414), never durable — resets per cold instance, multiplied by
  instance count. In-flight followers share the leader's result without their own quota
  check (gemini-core:572-580). Cache hits free by design (documented).
- Impact: quotas are soft ceilings, overshoot under concurrency/multi-instance; global
  2,000/day is not a real cap. Acceptable for free tier, but don't present as hard limits.
- Fix: atomic increment RPC (reserve-before-call) if hard caps ever matter; durable global count.

### D7-12 | FULLSTACK | MEDIUM | Wall-clock budgets don't include pre/post work; usage log awaited

- Layer: latency · Severity: **Medium**
- Evidence: executeCall budget covers attempts only; beforeNetwork (RPC 1,500ms + fallback
  select 1,500ms, ai-agent:330-378) runs before firstBudget is computed from full budgetMs
  (gemini-core:625-639) ⇒ ai-agent call can take ~3s gate + 6s Gemini. Handlers then
  `await recordAiUsage` (1,500ms REST cap) before answering (ai-agent:971,1489,1872,2059,
  2286). Merchant facts: orders (4,000ms cap) then plans (3,000ms) sequentially
  (ai-agent:1620-1690). Analyze: rate+verify parallel, then Turnstile siteverify ≤4,500ms
  (turnstile.ts SITEVERIFY_TIMEOUT_MS), then 7s Gemini. Probe 6: 3,101ms wall for a local
  answer with Gemini latency 0. Client timeouts are 25–35s, so no client abort — just slow.
- Impact: p95 latency far above the advertised 6s/7s ceilings; slow local fallbacks feel broken.
- Fix: deadline-aware budgeting (subtract elapsed), fire-and-forget usage log (or
  waitUntil), parallelize merchant facts queries.

### D7-13 | FULLSTACK | MEDIUM | attempt() ignores finishReason; body read outside timeout; latency mis-measured

- Layer: Gemini core reliability · Severity: **Medium**
- Evidence: no finishReason/promptFeedback handling anywhere in gemini-core/ai-agent
  (grep: zero hits). MAX_TOKENS truncation ⇒ invalid_json ⇒ local, no retry/shrink.
  latencyMs stamped at headers (gemini-core:463) before `res.json()` (:489); fetchWithTimeout
  clears its timer when fetch resolves (server.ts:107-130), so body streaming is unbounded
  by the budget. Same pattern in media fetchJson (custom-niche-media:497-514).
- Impact: truncated planner JSON (3,200-token cap, Arabic output) silently degrades to
  local; a slow-drip body can hang past ceiling; reported latency understates real latency.
- Fix: check finishReason (retry once with smaller ask on MAX_TOKENS), keep abort signal
  alive until body consumed, stamp latency after parse.

### D7-14 | FULLSTACK | MEDIUM | Schema-rejection memory is permanent, global per model, and trigger-happy

- Layer: Gemini core reliability · Severity: **Medium**
- Evidence: any non-thinking 400 on a schema call adds the model to
  schemaUnsupportedModels forever per instance (gemini-core:465-475) — including 400s
  caused by image payload, prompt length or enum issues, not the schema. All surfaces
  (planner/vision/merchant/concierge) then go schema-less (JSON mime only) until cold start.
  Thinking detection is `/thinking/i` on first 2,000 chars of error body (:471).
- Impact: one bad request can silently downgrade structured output quality platform-wide
  on that instance; sanitize/repair masks it, so nobody notices.
- Fix: only remember schema rejection when error body names responseSchema/schema; add TTL.

### D7-15 | FULLSTACK | MEDIUM | Media cascade: 9s worst case, no 24h cache table, heavy/lying image metadata

- Layer: media search · Severity: **Medium**
- Evidence: Promise.all over providers (custom-niche-media:1175) with per-provider
  try/catch ⇒ effectively allSettled (good), but primary+secondary queries are sequential
  per provider at 4,500ms each (:160,1195-1245) ⇒ ~9s worst handler time. **No 24h cache
  table exists** (grep: no media cache table/SQL); cache is in-memory semantic (exact or
  Jaccard ≥0.75, same niche/orientation, images ≥ target) 30min provider / 2min bank-only
  (:167-168,993-1051), per instance. Dedupe = provider id + canonical URL only (:1252-1268)
  — near-duplicates pass (probe 5). Openverse variant is the single original URL, thumbnail
  ignored (:745) ⇒ multi-MB originals possible; Pixabay main is 1280 jpeg, no WebP;
  Pexels/Unsplash WebP srcset 400–1600 (:478-493,914-930) is good but unconfigured (D7-05).
  Bank backfill reports nominal 1200×900 landscape always (:943-960) regardless of real
  image. Relevance: curated providers keep rank floor with zero token match (:893-900);
  zero-key require ≥1 match — but relevanceTerms include generic niche terms, so
  "handmade" matches handicraft photos for an anime brief (probe 5).
- Impact: slow tail, cache misses across instances, heavy images, layout shift from false
  dimensions, irrelevant-but-"relevant" zero-key results.
- Fix: parallel secondary query or 2.5s provider cap; alt/title near-dupe suppression;
  use Openverse thumbnail; store real bank dimensions; relevance terms from planner
  queries only when present.

### D8-13 | FULLSTACK | MEDIUM | Undefined/NaN interpolation risks (traced per sender)

- Layer: Email / template data. Severity: **Medium** (client sender), Low (server).
- Client owner mail (`emailNotifications.ts:129-141`): `owner_name/store_name/order_id/customer_name/customer_phone` passed raw — `undefined` renders as empty/`undefined` depending on template; `total: \`${order.totalAmount} ج.م\`` (`:138`) no finite guard → `NaN ج.م` possible; `order_link/portal_link` interpolate `store.subdomain` raw (`:139-140`) → `…/store/undefined` if missing. Items block is guarded (`:71-83`: qty/price fallbacks, variant omission) except `item.name` raw (`:79`).
- Decision mail: empty slug → `storeUrl = SITE_URL` homepage and `dashboardUrl = …/#/portal` (`send-customer-decision-email.ts:70-73`) while copy says "متجرك بقى لايف" with a live-store CTA (`:88,93`) — broken/placeholder link, no warning. `store_slug` param empty (`:166`).
- Admin order mail: amounts finite-guarded (`send-admin-order-email.ts:107-111`), `discountPct` NaN is falsy → row omitted (`:183`), `resendCount` `String(?? 1)` (`:192`) — caller computes `prevCount+1` with `Number(...)||0` (`orders-resend.ts:796-799`), safe. `customer_name/plan_name/template_name` EmailJS params can be empty string (no `—` fallback, `:257,263-264`) unlike sibling fields.
- Notify-admin: `amountInfo` finite-guarded (`notify-admin-order.ts:152-158`); fields default `—` in rows (`:441-465`) but EmailJS params use raw empties for some (`customer_email:'—'` ok, `store_name` fallback ok `:550-568`).
- Store-checkout: `priced.total`, `line.price*quantity` server-computed (`store-checkout.ts:543-562`); no finite guard at render — safety depends on `priceOrder` (not traced here, Unverified).
- Plan-upgrade: text part `PAYMENT_LABEL[paymentMethod]` without fallback (`plan-upgrade-submit.ts:274`) vs HTML with fallback (`:269`) — currently unreachable because `paymentMethod` is enum-validated (`:185-194`); latent `undefined` if enum widens.
- Support: `who` fallback chain present (`support.ts:593`), preview fallback (`:597`), attachment count numeric (`:603`).
- Fix: finite/empty guards at builder boundary for every interpolated var; refuse decision mail (or warn) when slug empty on approve.


---
- **Impact:** Undefined/NaN interpolation risks (traced per sender) — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-33 | FULLSTACK | MEDIUM | Promo expiry: viewer-local interpretation + UTC-slice edit field shifts expiry by the Cairo offset on every edit-save

- Layer: Timezone / admin input. Severity: **Medium**.
- Proof: edit form fills `datetime-local` with `promo.expiresAt.slice(0,16)` — the UTC wall-clock substring of the ISO string (`src/components/admin/PricingModule.tsx:263`, input `:755`); save parses naive value with `new Date(...)` = device-local (`:294`). Display elsewhere is Cairo (`:675` `fmtOrderDate`).
- Trace (Cairo device, UTC+2): expiry stored `2026-12-21T22:00:00Z` (= 00:00 Cairo 22 Dec) → edit field shows `2026-12-21T22:00` → save interprets as Cairo 22:00 → stores `20:00Z`. Each open-edit-save cycle moves expiry 2h earlier (3h in summer); on a non-Cairo device the shift is that device's offset. Initial creation is also device-zone, not Cairo.
- Fix: convert ISO→Cairo wall parts for the input and Cairo wall→instant on save (`cairoParts`/`cairoWallToDate`, `cairoTime.ts:44,100`).
- **Impact:** Promo expiry: viewer-local interpretation + UTC-slice edit field shifts expiry by the Cairo offset on every edit-save — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-35 | FULLSTACK | MEDIUM | `parseOrderTimestamp` silently rolls invalid dates and misreads non-legacy formats

- Layer: Timezone / parsing. Severity: **Medium**.
- Proof: `src/lib/cairoTime.ts:137-180`. Naive/legacy values go to `cairoWallToDate` (`:100-118`) with no range validation: `2026-02-31` → 3 Mar, `2026-13-01` → Jan 2027, hour `25` → next day, legacy `13:00 م` → hour 25 → next day 01:00 (`:166-176`). Legacy regex `d/m/yyyy` (`:162-164`) matches US `12/21/2026` as day=12, month=21 → rolls ~9 months forward. Numeric epoch **seconds** treated as milliseconds (`:141-144`): `1735689600` → Jan 1970. Fallback `new Date(trimmed)` (`:178-179`) parses remaining formats viewer-local, contradicting the module contract (`:9-12`).
- Impact: corrupt/foreign timestamps bucket into wrong analytics days/hours instead of "undated"; no NaN surfaces because rollover always yields a valid Date.
- Fix: validate month 1-12, day-in-month, hour 0-23 (legacy 1-12) before conversion, return null otherwise; drop viewer-local fallback or restrict to explicit-offset ISO; detect epoch seconds by magnitude.

### B2. Backend

### D5-03 | BACKEND | MEDIUM | fetchWithTimeout deadline covers headers only; body read is unbounded

- **Layer:** backend/timeouts · **Severity: Medium**
- **Where:** `api/_lib/server.ts:107-131` — timer cleared in `finally` when `fetch()` resolves (headers); callers then read bodies outside any deadline: `supabaseRest` `res.text()` (`server.ts:365`), Gemini `res.json()` (`gemini-core.ts:489`), storage download `res.arrayBuffer()` with 4 MB cap checked **after** full download (`server.ts:725-740`), custom-niche `res.json()` (`custom-niche-media.ts:511`), duplicated local copies of the helper at `handlers/custom-quote-inquiry.ts:72-80` and `handlers/notify-admin-order.ts:114-122` (also lacking external-signal combining — drift).
- **Proof:** code inspection; a provider that sends headers fast then drips the body holds the function to the 30 s platform kill despite an "8 s timeout".
- **Impact:** rare but exactly the failure mode timeouts were added for; converts a clean `network_timeout` Arabic error into a platform 504.
- **Fix:** keep the abort timer alive until body consumed — return a wrapped response or add `fetchJsonWithTimeout`/`fetchTextWithTimeout` that reads inside the deadline; delete the two local helper copies and import the shared one.

### D5-04 | BACKEND | MEDIUM | Supabase-JS client calls have no timeout (health probes + admin JWT verify)

- **Layer:** backend/timeouts · **Severity: Medium**
- **Where:** `api/_lib/supabase-admin.ts:240-246` `CLIENT_OPTIONS` = auth flags only, no `global: { fetch: timedFetch }`; clients built `:265,277,301`. Unbounded callers: `auth-verify.ts:63-68` `client.auth.getUser` (on the path of every admin route using `verifyAdminRequest`), `handlers/orders-resend.ts:225-228`, `handlers/health.ts:149` `from(table).select('*').limit(1)` ×6 tables + `:179` `storage.getBucket` ×2 (parallel, `health.ts:271-274`, but each unbounded).
- **Proof:** grep — no `AbortSignal`/timeout anywhere on these paths; contrast REST helpers' 5-8 s caps for the same endpoints (`server.ts:762` auth verify = 5 s).
- **Impact:** a hung Supabase Auth/PostgREST socket stalls admin requests and the admin health report to the 30 s kill instead of failing closed in 5 s with the designed Arabic error; health (the diagnostic you'd open during an incident) is itself hang-prone.
- **Fix:** pass `global.fetch` in `CLIENT_OPTIONS` that wraps `fetchWithTimeout(url, init, 5000)`; or replace `auth.getUser` with the existing REST verify in `server.ts`.

### D5-05 | BACKEND | MEDIUM | Monolithic cold start: 68 files / 1.24 MB source for every route, zero lazy imports

- **Layer:** backend/cold-start · **Severity: Medium**
- **Where:** `api/router.ts:7-45` static imports; graph measured §2 (68/68 files, 1,238,133 B; `template-sanitize-index.ts` 76.5 KB JSON literal parsed at init for one route; `@supabase/supabase-js` via `server.ts:28` for all routes).
- **Proof:** import-graph walk + file sizes (§2); live first-hit health 789 ms vs repeat 403 ms (network included, split Unverified).
- **Impact:** every cold instance (Hobby plan, bursty traffic, daily cron) pays full parse/init before answering even `health`/`telemetry`; adds tail latency to first buyer after idle and to the cron's 30 s budget (compounds D5-01).
- **Fix:** lazy `import()` per route in the router (handler map of thunks), at minimum for ai-agent (97 KB), orders-submit/resend, custom-niche-media, and the sanitize index; or split health/telemetry/template-like into their own function files (Hobby cap is 12 functions, currently using 1).

### D5-06 | BACKEND | MEDIUM | Payload ceiling only guarded on checkout; other routes die as raw platform 413

- **Layer:** backend/payloads · **Severity: Medium**
- **Where:** no `Content-Length` check in `api/**`; router (`router.ts:130-178`) does no size gating. Guarded: orders submit/resend storeConfig 512 KB Arabic 413 (`payload.ts:24-40`), client 2.5 MB preflight only on checkout submit (`submit-order.ts:194-208`). Unguarded legitimate-large paths: `user/save-state`/`user/sync` drafts 20×900 KB = 18 MB theoretical (`user-state.ts:83,107-112`) with no client preflight on that path; `admin/orders` POST approve carries store config; any base64-bearing body >4.5 MB.
- **Proof:** grep + caps arithmetic (§4). Platform 413 happens before handler code, so no `{ok,errorCode,messageAr}` is possible server-side for those.
- **Impact:** a merchant with several image-heavy drafts silently fails cloud sync with a non-JSON platform error the client can't render in Arabic; sync appears to "just not save".
- **Fix:** client preflight (shared `config/payload-limits.ts`) on user-sync/save-state and admin approve with Arabic guidance + draft-count/size budget that sums under ~2.5 MB; server-side `Content-Length` early 413 Arabic in router for bodies under the platform cap but over route budget.

### D6-03 | BACKEND | MEDIUM | Money type: unconstrained numeric + JS float

- Layer: Schema/math. Severity: Medium.
- Proof: zero `double precision/real/float` columns (good), but every money column is bare `numeric` (no precision/scale): website_orders.amount schema.sql:44, sales_total :87, tenant_orders.total_amount :106, store_products.price/cost_price merchant-os:44-45, store_orders.total/cogs/net :67-69, pass-a top-ups shipping_fee/discount_amount/subtotal_amount/cogs_total/net_profit pass-a:790-800. CHECK ≥0 exists on only 4 money-ish columns in all SQL (admin_promo_codes.discount_pct admin-schema:212, store_expenses.amount merchant-os:97, plan_upgrade amount_egp plan-upgrade:44, referral discount_pct=10 referral:81). Negative total_amount/amount/sales_total/price are storable; `create_tenant_order_atomic` inserts `jsonb_populate_record` order + `p_sales_delta` with no range validation (pass-a:926-945, only `greatest(0,…)` on sales_total). In JS all money is IEEE-754 double; PostgREST returns numeric as JSON number (float) — e.g. unit price 19.99 → roundMoney 20, ×3 = 60 vs exact 59.97 (store-order-core.ts:665); cost 10.005 stored raw as unitCost while cogs rounds to 10.
- Impact: DB accepts money states the API would never produce (direct write, future bug, restore of old snapshot); fractional-piastres values persist in items JSONB (D6-22) and re-enter sums.
- Fix: `numeric(12,2)` (or integer piastres) + CHECK ≥0 on amount/total/price/sales_total, discount_pct 0..100 everywhere; validate p_sales_delta/total inside the RPC.

### D6-04 | BACKEND | MEDIUM | Named tables that do not exist

- Layer: Schema. Severity: Medium.
- Proof: `ai_niche_search_cache`, `admin_error_logs`, `store_inventory_logs` — 0 hits in supabase/api/src. Cron maintenance prunes `client_error_logs`/`error_logs` (cron-maintenance.ts:21,463-486) which no SQL file creates; the prune presumably errors/no-ops per run (Unverified live). AI niche/usage caching is in-process Map (ai-agent.ts memoryUsage) — per-instance, lost on cold start, quota floor only.
- Impact: retention code gives false assurance; error logs (wherever they actually go) are unbounded or nonexistent.
- Fix: create the tables or delete the prune; document cache as ephemeral.

### D6-05 | BACKEND | MEDIUM | Index/filter mismatches

- Layer: Indexes. Severity: Medium. Evidence in table above; worst: (1) tenant_orders per-store history sort unindexed (storePersistence.ts:1311-1315, ai-agent.ts:1588); (2) expression indexes `lower(btrim(col))` (master:328-370, referral:115) vs plain `eq`/`ilike` queries (referral.ts:512,521,695; fetchRowsByEmail server.ts:1105-1106 runs eq AND ilike full paginated scans and dedupes — 2× reads, ilike arm unindexable); (3) leading-wildcard phone `ilike *…*` (admin-support:183-188) seq-scans website_orders+tenant_stores; (4) support list unfiltered order (admin-support:240) + counts full scan (:268).
- Fix: (tenant_subdomain,created_at desc,id desc); store normalized email/slug columns (canonical pattern already exists wave2-3:213) and query those with eq only; pg_trgm or phone-suffix column for phone search; support counts via aggregate RPC.
- **Impact:** Index/filter mismatches — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-07 | BACKEND | MEDIUM | Full-table select=* + JS aggregation on hot paths

- Layer: Query. Severity: Medium.
- Proof: admin order list = `admin_orders?select=*` + `website_orders?select=*` paginated to completion every load (admin-orders.ts:80-81) including store_config JSONB (products, base64 images) that listMerged then discards field-by-field (:98-130); support inbox counts = AllPages over all support_conversations with 7 columns on every list request (admin-support:268-285), search filtered in JS over fetched page only (:252-264, admitted in comment); backup collect = Promise.all full `select('*')` scans of ~30 tables (backups.ts:680-712) held in memory simultaneously; portal loadTenantOrders = all orders for store, select=* (storePersistence.ts:1311). select=* count: 43 literal sites; wide-table ones include tenant_stores (store-order-core.ts:781, admin-orders.ts:262 — store_config + payment settings), website_orders (referral.ts:331, orders-resend.ts:365), tenant_orders (store-order-core.ts:959,1084,1099).
- Impact: payload/CPU linear in total history on every admin/portal load; serverless memory/timeout risk grows with the business, not with page size.
- Fix: column lists for list views, server-side pagination+search+counts (aggregate RPC), backup streaming/chunked per table.

### D6-08 | BACKEND | MEDIUM | N+1 loops (verified)

- Layer: Query. Severity: Medium.
- Proof: (1) referral reconcile: `for (const row of pendingRows)` → one website_orders query per pending referral, sequential, uncapped (referral.ts:727-745), inside a status read; plus possible credit write per row. (2) phone-only customers: one INSERT per customer in loop (cloudSyncEngine.ts:301-310, customers.ts:240-249) where a bulk upsert exists elsewhere (cloudSyncEngine.ts:173-175 chunks). (3) receipt signed URLs: one storage call per order row (storePersistence.ts:398-402). (4) avatar backfill: one PATCH per conversation, fire-and-forget (admin-support:97-105). (5) fetchRowsByEmail: eq + ilike both fully paginated (server.ts:1108-1112), and referral status calls it 3× (raw/canonical/canonical-column, referral.ts:655-667) = up to 6 paginated scans per status read. Not N+1 (checked): pagination loops, CAS retry loops (≤5), cron chunk deletes (200/batch), support signAttachmentUrls (batched).
- Fix: `display_id=in.(…)` batch for reconcile; bulk insert phone-only; batch signed URLs; single canonical-email query.
- **Impact:** N+1 loops (verified) — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-12 | BACKEND | MEDIUM | Idempotency key optional, malformed = absent

- Layer: Tx. Severity: Medium.
- Proof: key accepted only if `/^[A-Za-z0-9_-]{16,128}$/`, else hash='' with no error (store-checkout.ts:218-221); orderRow omits hash (:376). Client normally sends UUID (TenantLiveStore.tsx:1242,1301), but any client/proxy stripping or shortening it silently downgrades to display_id-probe-only dedupe, and display_id is server-minted per attempt (orderId regenerated on collision :405-407) so a retry after ambiguous failure creates a second order + second deduction. Unique index on (tenant_subdomain,idempotency_key_hash) is conditional-creation (pass-a:835) — if dupes existed at migration time it does not exist and dedupe is probe-only (race: two concurrent same-key checkouts both pass probe, both insert; store-row lock in RPC serializes only if RPC path taken).
- Fix: require key (400 if missing/malformed); verify unique index existence in health check.
- **Impact:** Idempotency key optional, malformed = absent — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-14 | BACKEND | MEDIUM | transition_store_order_status semantics

- Layer: Tx. Severity: Medium.
- Proof: no status graph — delivered→new, cancelled→delivered, shipped→cancelled all allowed (wave0:~2000, desired = status≠cancelled). soldCount moves by full qty both ways while stock restore is ledger-capped — after a clamped/legacy deduct, cancel decrements soldCount by more than was added (clamped at 0, wave0:~2118) so soldCount drifts from units sold. Whole products array rewritten via jsonb_set under store row lock; concurrent checkout (same lock) serializes — correct but every transition blocks checkout for the store. inventory_logs insert inside RPC can fail the whole transition if mirror table shape differs (columns tenant_order_id/stock_state/stock_version added wave0:487-488; pre-wave0 merchant-os inventory_logs lacks them — RPC creation is dynamic SQL, failure is runtime).
- Fix: status graph in RPC; soldCount from ledger delta; guard mirror writes with exception handler.
- **Impact:** transition_store_order_status semantics — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-16 | BACKEND | MEDIUM | orders-submit: transaction covers 3 of ~8 writes

- Layer: Tx. Severity: Medium.
- Proof: submit_order_sync (cloud-sync:110-203) inserts website+admin+tenant atomically but its fixed column list omits referral_code, referrer_slug, terms_accepted_at, server_verified present in websiteRow (orders-submit.ts:1335-1350) — referral_code/referrer_slug are never back-patched (only terms :1622 and server_verified :1644 are), so atomic-path orders have NULL referral columns; credit relies on promo_code parsing fallback (referral.ts:345-347). Outside transaction: promo claim before (D6-15), receipt storage before, customer/profile/purchased-template sync after (:~1690), referral record after, email after with outcome patch. Duplicate-retry heal paths exist (:980-1060) but a crash after RPC commit and before customer/referral sync leaves counters/referral missing until a retry that may never come. Sequential fallback mirrors are warnings-only.
- Fix: extend RPC column list + include referral row insert; outbox for customer/email sync.
- **Impact:** orders-submit: transaction covers 3 of ~8 writes — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-18 | BACKEND | MEDIUM | SQL credit_referral_for_order row selection

- Layer: Tx. Severity: Medium.
- Proof: pass-a:1106-1110 `where referred_order_code = v_code or referred_slug = … limit 1` no ORDER BY, no referrer match — can select a different referrer's row for the same referred_slug, flip it credited and overwrite referred_order_code (:1128-1135). API version fixed exactly this (referral.ts:376-390, DB-11 comment). SQL RPC is not called from api/src (grep rpc/ list has no credit_referral_for_order) — dead but service-role executable; trigger that called the old one was dropped pass-a:~1170 (Unverified live).
- Fix: align SQL with API predicate or drop the function.
- **Impact:** SQL credit_referral_for_order row selection — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-19 | BACKEND | MEDIUM | Referral milestone saga release mismatch

- Layer: Tx. Severity: Medium.
- Proof: reserve CAS patches `owner_canonical_email=eq.<canonical>&milestones_claimed=eq.<expected>` (referral.ts:1085-1090, fallback owner_email on schema error); release deletes/patches `owner_email=eq.<canonical>` (:1151,1163) with return=minimal and no row-count check. Legacy claim rows whose owner_email is a non-canonical alias (pre-DB-11) reserve successfully via canonical column but release matches 0 rows silently → milestone burned when apply fails, user told "reward preserved". Apply steps themselves are multi-write sagas (reserve → patch plan/template/create store → purchased-template append → audit; referral.ts:1272-1330,1578-1760) with compensations that are also unchecked (pro-upgrade revert patch :1613, second-store delete :1798). Ambiguous reserve INSERT (committed, response lost) → claim_failed, retry sees milestonesAvailable reduced / already_claimed replay only matches exact reward shape (:1495-1530).
- Fix: release by claim row id + representation check; single RPC for reserve+apply where apply is DB-only.
- **Impact:** Referral milestone saga release mismatch — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-20 | BACKEND | MEDIUM | Lock ordering / contention

- Layer: Tx. Severity: Medium.
- Proof: checkout RPC: tenant_stores FOR UPDATE → tenant_orders insert (FK share lock on tenant_stores) (pass-a:894-945). Transition: tenant_stores → tenant_orders → store_products/inventory_ledger/logs (wave0:~1980-2280). Approve RPC: website_orders FOR UPDATE → admin_orders upsert → website update → tenant_stores upsert (wave2-3:256-305). Submit RPC: website insert → admin upsert → tenant insert (cloud-sync:124-195). Reject/archive: website → admin → tenant (wave2-3:331-420, pass-b:38-144). No cycle among RPCs alone (website-chain vs tenant-chain touch tenant_stores last vs first — approve holds website lock then wants tenant row; checkout holds tenant row, never wants website row: no cycle, but approval stamp saga (D6-17) writes tenant_stores unlocked before RPC, defeating the ordering). Real contention: store_config JSONB single row = every checkout, status transition, merchant save, and approval stamp for a store serialize on one row lock / CAS stamp; CAS retry loops (5 attempts) under load return checkout_conflict (store-checkout.ts:615) — throughput ceiling per store, config size (products+images) makes each write rewrite the whole JSONB.
- Fix: products/stock in rows (store_products exists), config split from stock; keep lock order tenant→orders everywhere incl. approval.
- **Impact:** Lock ordering / contention — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-22 | BACKEND | MEDIUM | spreadDiscount exact-sum OK; fractional unit prices persist

- Layer: Math. Severity: Medium.
- Proof: brute force integer line totals 0..30³ × all discounts ≤ sum: 0 exact-sum failures (remainder-on-last + caps work, bundle-pricing.ts:168-196). But unit price = (lineTotal−share)/qty fractional: line 101×3 share 10 → unit 30.333333333333332 stored on order item price (store-checkout.ts:348-365), ×3 = 91.00000000000001 in float; invoice/CSV/analytics re-multiply price×quantity (merchantOs.ts:449-462, ClientMerchantPortal revenue item.price*item.quantity). qtyPercent/allPiecesPercent round per unit (bundle-pricing.ts:224,330): 333 EGP, 30%, qty 99 → discount 9,900 vs exact 9,890.10 (+9.90 merchant loss). secondHalf total can be x.5 EGP (999×2 → 1,498.5) while every other component is integer — total_amount numeric stores .5, COD cash rounding undefined. NaN: applyBundlePricing lineTotal not sanitized (:214) — NaN price → discount NaN, applied false, lines carry NaN price (client display path; server sanitizes before).
- Fix: store line total + discount share as integers, unit price derived for display only; round bundle discount once at order level.
- **Impact:** spreadDiscount exact-sum OK; fractional unit prices persist — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-23 | BACKEND | MEDIUM | Discount stacking + free-shipping threshold basis

- Layer: Math. Severity: Medium.
- Proof: promo up to 90% (store-order-core.ts:505) then prepaid up to 20% (:330,356 clampNum 0..20) stack multiplicatively: subtotal 1,000, promo 90% → 100, prepaid 20% → 80. Free-shipping threshold evaluated on bundle subtotal **before** promo (shippingFeeFor called with subtotal :738-744; template threshold also subtotal :720-725): 1,000 subtotal, threshold 999, promo 90% → goods 80, shipping 0. Shipping fee and COD fee (≤100,000 clamp :313) are never discounted; promo minSubtotal also pre-discount. Total floor: discountedSubtotal max(0,…) and prepaid ≤20% ⇒ total ≥ shipping+COD ≥ 0 — negative total unreachable in priceOrder (verified by construction); zero-goods order possible (price 0 allowed :640, shipping 0 when subtotal 0 shippingFeeFor:462) → total = COD fee only, or 0.
- Impact: merchant promo + prepaid + free shipping compound beyond any single setting's intent; no combined-discount cap.
- Fix: cap combined discount; threshold on post-promo amount (or document deliberately).

### D6-24 | BACKEND | MEDIUM | Rounding asymmetries

- Layer: Math. Severity: Medium.
- Proof: prepaidPrice = floor((total×(100−pct)+49)/100) round-half-down (store-order-core.ts:386-387): total 10 @5% → 9 (discount 1 vs exact 0.5, 10% effective); 50 → 47 (3 vs 2.5); 150 → 142 (8 vs 7.5); 999 → 949 (50 vs 49.95). Small totals systematically over-discount. Unit price roundMoney to integer (19.99→20, +0.5%) while costPrice kept fractional and cogs rounded per line (Math.round(cost×qty) :672): price 100.49→100, cost 100.49 → cogs 100, profit 0 on a break-even line; price 100.51→101, cost 100.51→cogs 101, profit 0 — margin erased by rounding at small prices. Promo discount Math.round(subtotal×pct/100) (:512) vs prepaid floor — inconsistent direction. Plan pricing: amount = round(original×(1−pct/100)) orders-submit.ts:1270, pct from DB numeric can be fractional (discount_pct numeric, claim compares exact equality claimedPct!==pct :646 — float pct from client JSON vs DB numeric string→number equality is fragile).
- Fix: one rounding policy (half-up at order total, piastres precision), pct as integer basis points.
- **Impact:** Rounding asymmetries — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-26 | BACKEND | MEDIUM | LTV/customer aggregation keyed by raw phone

- Layer: Math. Severity: Medium.
- Proof: customersFromOrders keys by `(customerPhone||'').trim()` only (merchantOs.ts:285-315): `0100…`, `+20100…`, `20100…`, spaced variants = separate customers, LTV split; dedupe by order id only when id present (:290-294), id-less duplicates double-count; totalSpent sums totalAmount incl. shipping/COD fees, cancelled excluded but refunded/returned states don't exist. Admin-side totalSpentEgp counts approved only (adminData.ts:483,537) — two LTV definitions platform vs merchant.
- Fix: normalizePhoneEg canonical key (exists in api normalize), dedupe by (store,display_id).
- **Impact:** LTV/customer aggregation keyed by raw phone — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D6-27 | BACKEND | MEDIUM | Counter clamp asymmetry

- Layer: Math/Tx. Severity: Medium.
- Proof: checkout sales_total = greatest(0, sales+delta) (pass-a:938); cancel trigger sales_total = greatest(0, sales−total), orders_count = greatest(0,count−1) (pass-b:456-462); un-cancel adds full total/count back (:463-468). If sales_total was 100 (drift/reset/epoch) and order total 500: cancel → 0, un-cancel → 500. Cancel∘uncancel ≠ identity whenever clamp binds; orders_count same. Epoch reset in approval stamp zeroes counters while old tenant_orders remain (admin-orders.ts:322-325) — subsequent cancels of pre-epoch orders decrement new epoch counters.
- Fix: counters as derived aggregate or ledger of deltas without clamp; clamp only as integrity alarm.
- **Impact:** Counter clamp asymmetry — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-04 | BACKEND | MEDIUM | No retry, no outbox; provider error detail discarded at transport layer

- Layer: Email / reliability. Severity: **Medium**.
- Proof: `sendViaResend`/`sendViaEmailJs` return bare `boolean`, catch-all `return false`, response body/status never read (`email.ts:187-190,230-233`). Only admin-test-email reads provider status (`admin-test-email.ts:140-148,204-212`). No retry/queue in any sender (grep `retry` in sender files: only comments in `adminOrderNotify.ts:13,131`).
- Impact: a transient 429/5xx/timeout permanently loses that notification unless a human notices the flag and resends manually; post-hoc diagnosis impossible (no status stored, `email_error` gets a generic Arabic string, `email.ts:365-366`).
- Fix: return `{ok,status,errorCode}` from transports, persist it; bounded retry (e.g. 2 attempts, backoff) inside the existing deadline budget or an outbox table drained by cron.

### D8-05 | BACKEND | MEDIUM | Timeout budgets inconsistent; two senders block user responses up to 12s, test email up to ~24s, client sender unbounded

- Layer: Email / latency. Severity: **Medium**.
- Proof: store-checkout passes no `signal/deadlineAt` (`store-checkout.ts:548-583`) → 12s default (`email.ts:307`) awaited before checkout response (`:588`); orders-resend same (`orders-resend.ts:1336-1358`). Admin-test: up to 3 sequential detailed sends, each `fetchWithTimeout` default 8000ms (`admin-test-email.ts:270,283,288`; `server.ts:110`), plus settings/audit, inside `maxDuration:30` (`vercel.json:148`). Client `emailjs.send` has no timeout/abort (`emailNotifications.ts:126-143`). Quote: two emails share 15s (`custom-quote-inquiry.ts:330`) — admin mail can consume the budget and starve the customer confirmation (sequential, `:331` then `:349`).
- Impact: slow provider = slow checkout/resend; test email can hit function timeout after delivering (admin told failure, mail arrived); confirmation silently dropped under latency.
- Fix: pass explicit 6s deadlines like submit/decision; parallelize or budget-split quote mails; cap test-email total.

### D8-06 | BACKEND | MEDIUM | notify-admin-order builds email from DB row with mismatched field names: customer name always blank on the website_orders path

- Layer: Email / data mapping. Severity: **Medium**.
- Proof: `fetchWebsiteOrder` passes the raw row to `normalizeOrder({ ...row, governorate })` (`notify-admin-order.ts:274-288`); `normalizeOrder` reads `customerName ?? clientName ?? customer_name` (`:186`) but `website_orders` column is `client_name` (used correctly at `admin-orders.ts:947-948`). `receiptDataUrl` reads `receiptDataUrl ?? receipt_data_url` (`:180`) — no such column — so CID receipt never attaches on this path; `receiptUrl` reads `receipt_url` (`:179`) which website_orders does not have (it has `receipt_path`, not read here).
- Impact: re-upload/resend notifications via this route show `العميل: —`, no receipt link/image, while subject/body otherwise look complete.
- Fix: map DB columns explicitly (`client_name`, `receipt_path`→bucket/path) in `fetchWebsiteOrder`, same as `admin-orders.ts` list mapping.

### D8-07 | BACKEND | MEDIUM | Notify claim is taken before send and only released on clean failure; crash/timeout strands it as "already notified"

- Layer: Email / idempotency. Severity: **Medium**.
- Proof: CAS sets `admin_notified_at=now` at claim (`notify-admin-order.ts:398-406`); release only when `!result.ok` or order payload missing (`:733,:748`). Function kill/timeout between claim and release leaves `admin_notified_at` set; later non-admin calls hit `already` (`:395-397,719-728`) and return `ok:true, alreadyNotified:true` with no email ever sent. No claim expiry/lease.
- Fix: claim with lease timestamp + expiry (e.g. reclaim if `admin_notified_at` older than 5 min and `email_notified=false`), or set `admin_notified_at` only after confirmed primary delivery.
- **Impact:** Notify claim is taken before send and only released on clean failure; crash/timeout strands it as "already notified" — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-08 | BACKEND | MEDIUM | `markEmailNotified` ignores all three PATCH results

- Layer: Email / persistence. Severity: **Medium**.
- Proof: `api/_lib/server.ts:782-810` — three sequential PATCHes (notified, channel, error), return values discarded, `Promise<void>`. Callers proceed as if recorded (`orders-submit.ts:1785-1795`, `admin-orders.ts:997-998`).
- Impact: flag/channel/error can silently not persist (RLS/schema/network), so badges, D8-02 skip logic and retry decisions run on stale state; also 3 round-trips where 1 upsert suffices, inside the 6s-adjacent response path.
- Fix: single PATCH with all three columns (schema-gated fallback), return result, log/surface failure in response warnings.

### D8-09 | BACKEND | MEDIUM | Recipient config precedence differs per sender; admin-settings notification email only affects 2 of 7 admin-mail paths

- Layer: Email / config. Severity: **Medium**.
- Proof: notify-admin resolves `admin_settings.notification_email` > env > default (`notify-admin-order.ts:241-272,578-585`); admin-test reads settings (`admin-test-email.ts:224-235`). Submit/resend (`send-admin-order-email.ts:309` no `to`), support (`support.ts:611` no `to`), plan-upgrade (`plan-upgrade-submit.ts:261` no `to`), quote (`custom-quote-inquiry.ts:146-149` env only) all resolve env/default via `email.ts:279,115-118`.
- Impact: changing the notification email in Admin OS settings silently does not move order/support/upgrade/quote notifications; test email (settings-aware) can pass to the new address while real order mail still goes to the old one — a false verification.
- Fix: resolve recipient in one place (`sendNotificationEmail` reads settings, or all callers pass the settings-resolved address).

### D8-12 | BACKEND | MEDIUM | Quote customer confirmation gated on admin-mail success; saved quote + failed admin mail = customer hears nothing, response still ok

- Layer: Email / flow. Severity: **Medium**.
- Proof: `custom-quote-inquiry.ts:347-360` confirmation only `if (provider !== 'none')`; final `ok:true` when `saved` regardless of `confirmationSent` (`:363-381`). Provider `resend` here can also mean owner-copy-only (D8-01).
- Fix: send confirmation whenever quote saved or admin mail delivered; report `confirmationSent:false` as a warning the UI shows.
- **Impact:** Quote customer confirmation gated on admin-mail success; saved quote + failed admin mail = customer hears nothing, response still ok — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-14 | BACKEND | MEDIUM | `ai_usage_logs` and `store-brand-images` bucket excluded from backup with no documented decision

- Layer: Backup / inventory. Severity: **Medium**.
- Proof: diff above; `BACKUP_RAW_TABLES` (`backups.ts:513-524`) vs `ai-agent-os-upgrade.sql:35`; `BACKUP_STORAGE_BUCKETS` (`backups.ts:526-530`) vs `brand-preview-upload.ts:48`. Brand-preview images are referenced by public URL from store configs (`brand-preview-upload.ts:281`), so a bucket loss breaks live store imagery with no manifest record. `ai_usage_logs` holds quota/telemetry history (`ai-agent-os-upgrade.sql:35-58`).
- Impact: "backup of everything" claim in code (`backups.ts:150-153` "EVERY platform table") is false; quota history and brand images unrecoverable/unlisted.
- Fix: add both (table to collect+RPC allowlist together, bucket to manifest), or document exclusion decision in code + UI. Add a CI check diffing SQL CREATE TABLEs vs `BACKUP_RAW_TABLES` (the dry-run script hardcodes 30, see §2.1).

### D8-18 | BACKEND | MEDIUM | Restore RPC cannot write NULLs back (`coalesce(excluded, live)`)

- Layer: Restore / column mapping. Severity: **Medium**.
- Proof: `phase16-backup-abuse-reports.sql:222-235` builds updates as `col = coalesce(excluded.col, table.col)` for every non-key column present in the row.
- Impact: restoring a snapshot where a column was NULL (e.g. `rejection_reason`, `receipt_path`, `suspended` flags cleared, `deleted_at` tombstones) over a live row where it is non-NULL keeps the live value — restore silently does not restore that field. Insert path is correct; only conflict-update is lossy.
- Fix: `col = excluded.col` for columns present in the snapshot row (presence already gated by `v_row ? c.column_name`, `:235`); keep coalesce only if a column is explicitly marked preserve-on-null.

### D8-21 | BACKEND | MEDIUM | Conflict-key restore mutates PKs and dies on secondary unique collisions

- Layer: Restore / column mapping. Severity: **Medium**.
- Proof: natural-key conflict tables still carry `id` in the row and `id` is in the update set (RPC `:222-228` excludes only key columns; staged upsert sends full row `backups.ts:1288-1296`). E.g. `tenant_stores` conflicts on `subdomain` (`backups.ts:549`) while row contains `tenant_id` PK — restoring onto a DB where the slug exists under a different `tenant_id` attempts a PK change (FK children in tenant_orders/store_* reference it). Secondary uniques not in conflict keys: `admin_orders.order_code` unique (`admin-schema.sql:73`) vs conflict `id`; `website_orders` partial unique active subdomain (`wave4-data-safety.sql:141-163`) vs conflict `id`; `tenant_orders (subdomain,display_id)` (`final-closure-pass-a.sql:821`) vs conflict `id`; `admin_customers.email` unique (`admin-schema.sql:108`) vs raw conflict `id` (typed pass conflicts on `email`, `backups.ts:1352` — inconsistent). One collision → whole RPC rollback (`phase16…sql:254-260`) or whole staged chunk failure (D8-22), with no per-row isolation/report of the offending row.
- Fix: exclude PK columns from update set when conflict key is a natural key; pre-flight secondary-unique collision report; per-row savepoint isolation in RPC with skipped-row list.
- **Impact:** Conflict-key restore mutates PKs and dies on secondary unique collisions — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-22 | BACKEND | MEDIUM | Staged upsert: first chunk error abandons the table, error detail swallowed, unknown columns fail whole chunks

- Layer: Restore / partial failure. Severity: **Medium**.
- Proof: `upsertChunks` (`backups.ts:1227-1245`): chunks of 100, `if (error) return false` — error object discarded, remaining chunks not attempted, earlier chunks already applied. Warning is generic (`:1297-1300` "فشلت جزئياً أو كلياً", no table error code). Staged rows pass through with only generated-column stripping for 2 tables (`:640-660`); a snapshot column dropped/renamed since backup (schema drift) fails every chunk of that table, unlike RPC which intersects with `information_schema` (`phase16…sql:230-235`).
- Fix: capture and surface PostgREST error code/message per table; continue other chunks; strip unknown columns client-side via a schema manifest, or require RPC path.
- **Impact:** Staged upsert: first chunk error abandons the table, error detail swallowed, unknown columns fail whole chunks — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-23 | BACKEND | MEDIUM | Pre-restore gate: partial pre-backup still allows restore; "download dispatched" counts as persisted; deadlines not shared

- Layer: Restore / safety gate. Severity: **Medium**.
- Proof: gate requires persistence only (`backups.ts:1536-1553`); incomplete pre-backup adds a warning and proceeds (`:1546-1550`). Oversized (>8MB) pre-backup is download-only (`:990-997,1037-1039`) and `downloadBackupSnapshot` returns true when the click fired (`:896-915`) — browser may block/discard the download; gate treats it as rollback copy (`:1541-1545`). `createBackup` collect has its own 90s deadline (`:83,807-815`) not bound by the 180s restore signal (`:1497-1505`), so pre-backup + RPC + staged can exceed the stated restore deadline; RPC abort then triggers D8-20.
- Fix: require complete+persisted pre-backup (or explicit admin override with the partial table list); verify download via user confirmation; pass one shared deadline through collect→RPC→staged.
- **Impact:** Pre-restore gate: partial pre-backup still allows restore; "download dispatched" counts as persisted; deadlines not shared — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-24 | BACKEND | MEDIUM | No retention/pruning for `admin_backups`; unbounded growth at up to 8MB per row

- Layer: Backup / lifecycle. Severity: **Medium**.
- Proof: create inserts a row every manual/pre-sync (6h throttle, `backups.ts:1646-1670`)/pre-restore/pre-upgrade backup (`:985-1016`); local mirror capped at 10 (`:76,880-895`) but cloud rows are only deleted manually (`:1147-1178`). Cron has no backup-retention job (§3). `listBackups` paginates all rows' metadata (`:1062-1106`).
- Impact: DB bloat (pre-sync alone ≈4 rows/day × snapshot size), slower list/restore, Supabase free-tier storage pressure; old snapshots retain full PII indefinitely.
- Fix: retention policy (e.g. keep last N per trigger + age cap) enforced in cron, with the policy shown in Backups UI.

### D8-27 | BACKEND | MEDIUM | Scan→delete race: reference created during the run is not rechecked

- Layer: Cron / data loss. Severity: **Medium**.
- Proof: `scanReferences` completes, then buckets are listed, then deletions execute (`cron-maintenance.ts:317,324-385`) with no re-scan/recheck of candidate paths before `deleteObjects` (`:381-385`). Window is the full scan+list duration (see D8-28, up to minutes at scale).
- Trace: object uploaded >48h ago unreferenced; during cron run the customer submits the order referencing it; cron deletes it minutes later. Order row now points at a deleted receipt.
- Fix: recheck candidate paths against reference columns immediately before deletion (single query per table with `in.(candidates)`), or delete only objects unreferenced in two consecutive daily runs (mark-and-sweep).
- **Impact:** Scan→delete race: reference created during the run is not rechecked — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-29 | BACKEND | MEDIUM | Missing-table detection misses PostgREST missing-table codes; jobs report ok/skipped wrongly

- Layer: Cron / error classification. Severity: **Medium**.
- Proof: `isSchemaError` matches only `PGRST204`/`42703` (column errors) (`api/_lib/server.ts:525-532`). Missing table returns `PGRST205`/`42P01` (used elsewhere in codebase as schema-missing signals, e.g. `plan-upgrade-submit.ts:237`). Consequences: reference scan treats absent `store_orders`/`plan_upgrade_requests` as incomplete → orphan deletion skipped every run (`cron-maintenance.ts:145-152,367-379`) with overall `ok:true` (`:615-617` — only `status:'failed'` fails); rate-limit job on absent table: not skipped, RPC fails, fallback deletes 0, returns `status:'ok'` (`:412-453`); error-log job: `client_error_logs`/`error_logs` have no CREATE TABLE anywhere in `supabase/**` (grep) yet are reported as present tables with `oldCount:0, status:'ok'` instead of skipped (`:463-502`), contradicting the header comment (`:21-23`).
- Fix: include `PGRST205`/`42P01` in schema-absent classification for cron; make skipped/incomplete jobs set `ok:false` or a distinct degraded status.
- **Impact:** Missing-table detection misses PostgREST missing-table codes; jobs report ok/skipped wrongly — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-30 | BACKEND | MEDIUM | Job failure masking: partial deletions and failed batches still report `status:'ok'`

- Layer: Cron / observability. Severity: **Medium**.
- Proof: `deleteObjects` swallows batch failures, counts `batch.length` when response is non-array (`cron-maintenance.ts:303-308`); orphan job returns `status:'ok'` regardless of `deleted < capped.length` (`:386-395`). Rate-limit fallback ignores per-batch `del.ok` failures in status (`:448-453`); error-log same (`:492-494`). Summary caps abuse/suspended counts at `limit=1000` with no completeness flag (`:519-548`; audit count does flag completeness `:533-537`). Audit-log failure leaves `auditLogged:false` but response `ok` unchanged (`:625-646`).
- Fix: per-job `status:'partial'` when deleted<attempted or counts capped; surface batch errors in summary.
- **Impact:** Job failure masking: partial deletions and failed batches still report `status:'ok'` — consequence falls on the user/operator path named in the evidence above; severity MEDIUM reflects reach × data/money/UX damage, not code ugliness.

### D8-32 | BACKEND | MEDIUM | AI daily quota and "today" telemetry bucket by UTC day, not Cairo

- Layer: Timezone / quota. Severity: **Medium**.
- Proof: `utcDay = new Date().toISOString().slice(0,10)` (`api/_lib/ai-agent.ts:244`) keys memory counters (`:280-281,331,404-405`), fallback select `since=${utcDay()}T00:00:00.000Z` (`:359-364`), `geminiServedTodayMemory` (`:2426`); SQL `ai_usage_today` truncates in UTC (`ai-agent-os-upgrade.sql:160-161`). No Cairo handling anywhere in `api/**`.
- Impact: quota resets at 02:00/03:00 Cairo; usage 00:00–02:00 Cairo counts against the previous day, so a user can exhaust "today's" quota at 01:30 Cairo and be blocked until 02:00, or double-dip across the boundary. Admin panel "today" disagrees with every other Cairo-day number.
- Fix: compute Cairo date key server-side (Intl with `timeZone:'Africa/Cairo'`, same as `cairoTime.ts`) and `date_trunc('day', now() at time zone 'Africa/Cairo')` in SQL; or document UTC-day quota explicitly in UI.

## SECTION C — LOW & POLISH DEFECTS

### D1-12 | FRONTEND | LOW | Dead files (unreachable from main, not glob-loaded)

Evidence: import-graph reachability from src/main.tsx = 326/641; 306 of the unreachable are galleryLite/templateLite glob modules (live). Remaining dead: BlogSection.tsx 381, DoodleCanvasModal.tsx 268, FeatureChecklist.tsx 419, StorefrontFooter.tsx 101, templates/CtrlYzStorefront.tsx 724, data/blogArticles.ts 264, data/templates30.ts 5, ai/index.ts 54, special/primitives/index.ts 12 ≈ 2,228 LOC with zero importers in src/api/scripts (grep-verified; CtrlYz/blogArticles referenced only by a scripts regex). Impact: tsc/oxlint still check them, agents keep "fixing" dead code, catalog counts drift. Fix spec: delete or move to research/ with a note; add unreachable-file check to verify scripts.

### D1-19 | FRONTEND | LOW | Object URL leak on unmount (SupportComposer); download revocation timing unverified

Evidence: createObjectURL 9 sites / revokeObjectURL 10 in src, paired by file. SupportComposer.tsx:52-62 revokes only when files array shrinks; no unmount cleanup — close widget with image attachments → blob URLs live for session. Download helpers (AnalyticsModule.tsx:54-61, backups.ts:905-912, ClientMerchantPortal.tsx:2104-2109,3626-3631) revoke synchronously after a.click() — works in Chromium, Safari behavior not verified here (Unverified). Fix spec: unmount effect revoking filesRef URLs; defer download revoke via setTimeout 0/1000ms.
- **Impact:** Object URL leak on unmount (SupportComposer); download revocation timing unverified — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D1-21 | FRONTEND | LOW | Listener/observer cleanup is mostly paired; singleton observers and auth listeners are the residue

Evidence: addEventListener 187 vs removeEventListener 168 in src; mismatches hand-checked are intentional singletons (telemetry.ts:155,158; chunkReload.ts:64; register-sw.ts:32 once; GlobalBrandPreviewContext boot listeners :1856,1861; userSync init listeners :1146,1147 — init guarded once). Observers: 36 `new *Observer` sites, all paired with disconnect/unobserve except shared singletons coverObservers.ts:41,82 and AutoFitText.tsx:68 (WeakMap callbacks + unobserve per element — correct pattern, never disconnect by design). setInterval 10 / clearInterval 13 paired sampled. Real residue: App.tsx:238 onAuthStateChange subscription never unsubscribed (identity boot once, so one leak per page load, not per render); userSync.ts onAuthStateChange same; SupportChatWidget/SupportInbox `.subscribe(` pairing not fully traced (Unverified). Fix spec: store + unsubscribe auth listeners in boot teardown; no action on singletons.
- **Impact:** Listener/observer cleanup is mostly paired; singleton observers and auth listeners are the residue — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D2-12 | FRONTEND | LOW | Emoji in platform chrome (classified)

- Pictographic emoji total 107 occ: demo/storefront/catalog-data 67 (excluded), comment 8, admin ⚠️ 3 (`BackupsModule.tsx:475`, `SyncDrawer.tsx:247`, `lib/admin/backups.ts:1041`), platform 29 of which 21 are one template-copy data blob (`templateAdaptationData.ts:7`). Rendered chrome: ✏️/🖼️ hint (`InlinePreviewEditor.tsx:946-947`, confirmed in studio render). WhatsApp message templates 🎁👋 (`ClientMerchantPortal.tsx:2551,3654`) and 👋🚚✅🙏 (`lib/merchantOs.ts:416-422`) are message content, arguably intended.
- **Impact:** Emoji in platform chrome (classified) — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.
- **Root-cause fix:** Replace chrome emoji with lucide icons/text; keep emoji only inside merchant message content if intended.

### D2-13 | FRONTEND | LOW | Product-card price geometry: no nowrap on generic cards

- Market/menu/look/EasyOrders prices render bare `{prod.price} {currency}` + original price (`TenantLiveStore.tsx:1542,1592,1628,2911-2915`) with no `whitespace-nowrap`; tabular-nums only on some (:2911 block none; body-level tabular `index.css:32` covers digits). Large price+currency+strikethrough wraps to 2 lines in w-44 market card (:1525) / 2-col grid (card ≈172px @393), uneven card heights. Cover mini-card does it right: `truncate tabular-nums` (`templateCardComposition.tsx:1063`). Names: `line-clamp-2 dir=auto <Bdi>` good (:1539,1585,1626). Menu add button w-10 h-10 (:1610), look w-11 (:1643) — coarse CSS lifts buttons to 44, shifting layout vs design.
- Fix: `whitespace-nowrap tabular-nums` on price row, shrink/truncate original price first.
- **Impact:** Product-card price geometry: no nowrap on generic cards — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D2-14 | FRONTEND | LOW | AutoFitText: sound, two residual risks

- `src/components/storefront/AutoFitText.tsx`: binary-search fit, 4px safety, range-rect measure, shared RO, cache 600, fonts.ready refit; used by 8 files (Atelier wordmark :220, Noise/Kutla/Void/Aether/Chrono/Nexus/Stride heroes). Risks: (a) floor is not a floor — shrinks below minPx to ABSOLUTE_MIN_PX=1 (:128) so a very long brand name becomes illegible instead of clipping (by design, stated); (b) refit listens to `document.fonts.ready` once (:330-343) — a display font injected later by `ensureGoogleFontsLoaded` after ready resolved has no `loadingdone` listener, so fit can stay measured in fallback glyphs until resize/content change. Everywhere else long names rely on truncate (286 occ) / line-clamp (73), often without title.
- **Impact:** AutoFitText: sound, two residual risks — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.
- **Root-cause fix:** Set a readable minimum font floor with ellipsis fallback; refit on document.fonts loadingdone + ResizeObserver of text node.

### D2-15 | FRONTEND | LOW | Zoom disabled app-wide (intentional, Kareem spec — do not "fix" unasked)

- `index.html:16` `maximum-scale=1, user-scalable=no, viewport-fit=cover` + gesturestart/change/end preventDefault (`src/hooks/useNativeMobileLock.ts`) + `touch-action:pan-y` html. Accessibility tradeoff documented in code; recorded here as known posture.
- **Impact:** Zoom disabled app-wide (intentional, Kareem spec — do not "fix" unasked) — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.
- **Root-cause fix:** No fix without Kareem decision — intentional anti-zoom spec; recorded as known accessibility tradeoff.

### D2-16 | FRONTEND | LOW | Remaining 100vh

- 100dvh 71 occ, 100svh 1, 100vh 3 lines: comment, comment, and one real: `src/components/motion/BlueprintCanvasParallax.tsx:22` `h-[calc(100vh+180px)]` fixed decorative layer (Safari URL-bar jump). Tailwind `h-screen/min-h-screen` (60 occ) remapped to dvh `src/index.css:259-273` incl. arbitrary vh heights. Studio `h-dvh` (:4615).
- **Impact:** Remaining 100vh — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D3-03 | FULLSTACK | LOW | fixedCombo single item satisfies both groups; Meter label «خصم باقة 0 ج.م»

- Where: `config/bundle-pricing.ts` fixedCombo + qtySave branches.
- Proof: single product named «هودي كارجو» qty1 on frame → discount 260 (one item satisfies both groups). Meter qty2 → label «خصم باقة 0 ج.م + شحن مجاني» (saveAmount 0 rule :85).
- Impact: combo discount without a combo; nonsense 0-EGP discount copy in cart/order notes.
- Fix: require distinct lines/units per group; suppress discount label when saveAmount=0.

### D3-06 | FULLSTACK | LOW | Copilot undo stack is drawer-local; closing drawer destroys it

- Where: `src/components/ai/AiSurfaces.tsx:31` renders drawer only while `open`; undo stack is drawer-local state (`StudioAiCopilotDrawer.tsx:147,224`); receipt copy promises «تقدر ترجع في أي وقت بزر التراجع» (:238).
- Proof: close drawer → unmount → stack lost; reopening shows no undo. Undo works only within one open session (cap 10).
- Impact: applied AI edits become non-undoable after closing, contrary to copy.
- Fix: lift undo stack to StudioAiSurface/Studio state, or soften copy.

### D3-07 | FULLSTACK | LOW | Invoice HTML omits bundle/prepaid/COD lines; no print CSS

- Where: `src/lib/merchantOs.ts:447-461` invoiceHtml; print via popup (`ClientMerchantPortal.tsx:2110-2130`).
- Proof: invoice shows lines + shipping + promo discount + total, but no bundle-discount, prepaid-discount, or COD-fee lines (codFee exists on order type `src/types/index.ts:922`), so printed figures don't reconcile to total for bundle/prepaid/COD-fee orders. No `@media print`/`@page` CSS.
- Impact: merchant/customer invoice arithmetic appears wrong.
- Fix: add all money lines from order envelope; add print CSS (page margins, avoid row breaks).

### D3-10 | FULLSTACK | LOW | Catalog residue: 2 duplicate descriptions, 49 pool-only templates, 1-product tabs

- Where: verify:catalog stats.
- Proof: distinctDescriptions 3058/3060 (2 duplicate description collisions); 49/153 pool-only templates (no explicit products — fully pool-generated catalog); minCategorySize 1 (some category tab holds a single product); duplicate-price combos 1866/2601 under Brand Preview (info).
- Impact: thin/templated feel on pool-only templates; near-empty tabs.
- Fix: author explicit products for pool-only set in stages; dedupe the 2 descriptions; floor category size ≥3 in catalog contract.

### D3-11 | FULLSTACK | LOW | Brand Preview AI onPickTemplate does nothing but close

- Where: `GlobalBrandPreviewModal.tsx` BrandAiSurface usage `onPickTemplate={() => onClose()}` (identity tab).
- Proof: VisionTools inspiration pick with templateId only closes modal; no navigation/selection of picked template.
- Impact: "pick template" action appears to do nothing beyond closing.
- Fix: wire to template selection/route, or remove pick affordance.

### D3-12 | FULLSTACK | LOW | Studio section-reorder handle pointer-only, no keyboard path

- Where: `FullPageStoreStudio.tsx:5716-5728` section reorder drag handle.
- Proof: button with pointer handlers only; no keyboard reorder path (Enter/Space/arrows do nothing).
- Impact: keyboard users cannot reorder sections.
- Fix: add keyboard move up/down on handle focus.

### D3-13 | FULLSTACK | LOW | Portal order-status success/stock-restore silent

- Where: `ClientMerchantPortal.tsx:1522-1642`.
- Proof: success path repaints order/products and appends inventory logs silently; only error alerts and disabled-while-updating state exist. No confirmation that stock was restored/re-deducted on cancel/un-cancel.
- Impact: merchant can't tell cancel actually restored stock without checking inventory.
- Fix: toast/inline note with server logs summary (e.g. «رجع للمخزون: …»).

### D4-08 | FRONTEND | LOW | width/height attributes missing on ~all images

- Layer: images/CLS-risk. Severity: Low today (load CLS 0–0.027 measured; aspect containers compensate), Medium as regression risk.
- Evidence: home 35/38, templates 19/19 + 23/23 missing; smart-image attrs apparently don't emit dimensions.
- Fix: emit width/height (or aspect-ratio style) from smart-image slot specs so CLS safety doesn't depend on every wrapper remembering.
- **Impact:** width/height attributes missing on ~all images — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D4-09 | FRONTEND | LOW | Frozen bundle method references a CSS chunk that no longer exists

- Layer: tooling/measurement. Severity: Low.
- Evidence: measure-bundle output `templateCardComposition-*.css (missing)` for templates; dist has only `templateCardComposition-*.js`; cover CSS now lives in platform/index CSS (already counted) — so templates total isn't understated, but the frozen method silently tolerates a missing addition and would also tolerate a genuinely missing chunk.
- Fix: update the frozen method deliberately (documented baseline break) or make missing additions fail loudly.
- **Impact:** Frozen bundle method references a CSS chunk that no longer exists — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D4-10 | FRONTEND | LOW | SW/PWA residual risks

- Layer: PWA. Severity: Low.
- Evidence: (a) `chunkReload.ts:38-41` sessionStorage-throw path reloads unguarded — preloadError loop possible in private mode with a broken deploy; (b) register-sw skips store/demo landings but scope `/` controls them after any platform visit — inconsistent with the stated "customer store stays plain" intent (`register-sw.ts:5-8`); (c) precache uses PNG brand art (D4-07); (d) manifest has no screenshots; (e) `vercel.json` `/assets/(.*)` immutable also matches `/assets/features/*` which has its own later rule — header precedence should be confirmed live, SWR `no-cache` revalidation mitigates.
- Fix: in-memory fallback guard timestamp; decide store-control intent explicitly; add screenshots; verify live headers.
- **Impact:** SW/PWA residual risks — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D5-07 | BACKEND | LOW | Error-shape drift in two legacy handlers + health/telemetry 405s

- **Layer:** backend/errors · **Severity: Low**
- **Where:** `handlers/custom-quote-inquiry.ts` 9 error sites and `handlers/notify-admin-order.ts` 12 error sites use `{ok:false,errorAr}` — no `errorCode`, no `messageAr` (e.g. `custom-quote-inquiry.ts:254,258,267`; `notify-admin-order.ts:595,616,625`). `handlers/health.ts:366` 405 `{ok:false,status}` and `handlers/telemetry.ts:41` 405 `{ok:false,errorCode}` lack `messageAr` (live-confirmed probes #9/#10). Measured: 24/360 json sites lack `messageAr`, 18 lack any code (§5). These two handlers also carry duplicated local `fetchWithTimeout`/body-parse copies (`custom-quote-inquiry.ts:72,263-271`; `notify-admin-order.ts:114,621-629`) instead of `server.ts` helpers.
- **Impact:** any client/monitoring keying on `errorCode`/`messageAr` (the documented contract everywhere else) shows blank/generic errors for quote-inquiry and order-notify failures — both customer-visible paths.
- **Fix:** migrate both handlers to `{ok:false,errorCode,messageAr}` (keep `errorAr` as alias field for one release if clients read it); add `messageAr` to health/telemetry 405s; delete local helper copies.

### D5-08 | BACKEND | LOW | 200-on-failure responses (graceful by design, invisible to status-based monitoring)

- **Layer:** backend/errors · **Severity: Low**
- **Where:** `custom-quote-inquiry.ts:364-372` (save+email both failed → 200 `ok:false`), `:383-386` (catch → 200 `ok:false`); `notify-admin-order.ts:666-672` (auto-notify disabled → 200 `ok:false,skipped:true`), `:754-758` (catch → 200 `ok:false`); `health.ts:379-383` degraded → 200 `{ok:false,status:'degraded'}`, `:409` admin report failure → 200 `ok:false`. (Honeypot fake-success `custom-quote-inquiry.ts:281-284` is intentional, not counted.)
- **Impact:** uptime/status monitoring and any `res.ok` client check read these as success; quote inquiries can be lost while dashboards stay green. Bodies do carry `ok:false`, so a body-checking client is fine.
- **Fix:** keep graceful bodies but use truthful statuses (502/503) where the client already parses the body; or explicitly document + alert on `ok:false` in logs. Health degraded-at-200 is defensible for liveness — keep, but ensure the admin deep report's failure is distinguishable.

### D5-09 | BACKEND | LOW | `ai/template-recommendations` bypasses every router-era convention

- **Layer:** backend/router · **Severity: Low** (functional; not a security finding)
- **Where:** `api/_lib/ai-agent.ts:2542-2547` — no method check (any method incl. GET/DELETE returns 200), no same-origin check, no rate limit, reads `req.body` directly instead of `parseBody` (string/double-encoded body silently becomes `{}`), always 200. Every sibling AI handler goes through `postBody` (`ai-agent.ts:440-460`). Live probe #6: `{}` → 200 with 5 default Special recommendations.
- **Impact:** inconsistent contract (clients can't distinguish "no brief" from a real ranking), unthrottled compute (cheap deterministic, so impact is small), future editors will copy the wrong pattern.
- **Fix:** route it through `postBody` + rate-limit like siblings; 400 Arabic when no brief/niche/storeName supplied (or document empty→defaults explicitly).

### D5-10 | BACKEND | LOW | Router catch can double-send; 405s lack `Allow`

- **Layer:** backend/router · **Severity: Low**
- **Where:** `api/router.ts:164-178` — catch unconditionally `res.status(500).json(...)` with no `headersSent`/`writableEnded` guard (grep: neither token exists in `api/**`). A handler that already sent a response and then throws (e.g. post-send bookkeeping) triggers a second send attempt inside the catch, which itself can throw unhandled. Separately, no 405 anywhere sets `Allow` (only CORS allow-methods, `router.ts:139`).
- **Impact:** rare double-send → platform error/log noise masking the original exception; API consumers can't discover allowed methods.
- **Fix:** guard catch with a sent-check; add `Allow` in a shared method-guard helper.

### D5-11 | BACKEND | LOW | Fire-and-forget writes may never land on serverless freeze

- **Layer:** backend/reliability · **Severity: Low**
- **Where:** `handlers/admin-login.ts:145-153` `void logAdminAudit(...).catch(()=>false)` then response sent; `handlers/admin-support-conversations.ts:101-103` `void patchConversation(...).catch(()=>undefined)`.
- **Proof:** both have `.catch` (no unhandled rejection), but nothing awaits them before `res.json`; Vercel may freeze the instance after the response, dropping the audit row / avatar patch.
- **Impact:** intermittent missing ADMIN_LOGIN audit entries and stale support avatars — heisenbugs that look like data loss.
- **Fix:** await with a short cap (`withTimeout(...,1500,false)`) or use platform `waitUntil` if available.

### D5-12 | BACKEND | LOW | Three dead alias routes + duplicated Turnstile/siteverify implementations (drift risk)

- **Layer:** backend/router · **Severity: Low**
- **Where:** aliases `ai/vision`, `ai/platform`, `admin/ai` (`ai-agent.ts:2563,2567,2570`) have zero client callers (§1); siteverify implemented twice (`turnstile.ts:200-240` and `rate-limit.ts:120-145`, both 4.5 s today). Combined with D5-07's duplicated helpers, fixes must be applied in multiple places or silently diverge.
- **Fix:** delete aliases (or log-and-keep one release), single-source siteverify + fetch/body helpers in `server.ts`/`turnstile.ts`.
- **Impact:** Three dead alias routes + duplicated Turnstile/siteverify implementations (drift risk) — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D6-09 | BACKEND | LOW | Tie-breakers: mostly right, 8 exceptions

- Layer: Query. Severity: Low.
- Proof: correct `created_at+id` (or tenant_id) in AllPages default (server.ts:411), fetchRowsByEmail (:1099-1102), orders-track (created_at+tiebreak), admin-support list/counts, referral lists, src paginated reads (storePersistence:388-389,1314-1315; adminData:394-395; backups:1081-1082; CustomQuotes:85-86). Missing unique tiebreak: support messages `order=created_at.asc` (support.ts:500 — cursor `after` also compares created_at only, same-ms messages can skip/repeat), abuse reports `order=created_at.desc` (admin-store-abuse-reports.ts:79), plan-upgrade latest (plan-upgrade.ts:228,461 — limit=1, tie picks arbitrary row), referral claims `order=claimed_at.desc limit=1` (referral.ts:772,781,791), AI orders/telemetry (ai-agent.ts:1590,2364), pricing plans sort_order only (ai-agent.ts:1627,1930 — small table).
- Fix: append `,id.desc` (asc for messages + cursor on (created_at,id)).

Count queries: exact count only 3 sites (schemaHealth.ts:82 exact+limit1 per table probe; cloudSyncEngine.ts:424,428 exact head). No estimated counts anywhere. Everywhere else counts are derived by fetching rows (D6-30).
- **Impact:** Tie-breakers: mostly right, 8 exceptions — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D6-29 | BACKEND | LOW | Backup snapshot shape + collect cost

- Layer: Schema/perf. Severity: Low.
- Proof: admin_backups.snapshot_data jsonb whole snapshot in one row (admin-schema:239-249), size_bytes bigint; list view correctly excludes snapshot_data (backups.ts:1080) but collect reads all tables select=* in parallel (backups.ts:680-712) and restore upserts row-chunks client-side / RPC (backups.ts:1281-1562). No retention/prune of admin_backups in cron (prunes rate limits, error logs, audit count only — cron-maintenance.ts:407-530): snapshot rows accumulate unbounded, each potentially MBs of TOAST.
- Fix: retention policy (keep N), object-storage snapshot + metadata row.
- **Impact:** Backup snapshot shape + collect cost — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D6-30 | BACKEND | LOW | Count-by-fetching

- Layer: Query. Severity: Low.
- Proof: support counts fetch all conversations (admin-support:268); AI telemetry fallback fetch ≤2000 rows to count (ai-agent.ts:2363); quota fallback fetch cap+1 ids to count (ai-agent.ts:362-364, bounded correctly); referral credited/pending counted in JS over all referrals (referral.ts:750-758, paginated correctly but O(history) per status read); admin analytics over full order list (adminData.ts:704-791). Exact-count head queries exist only cloudSyncEngine.ts:424,428.
- Fix: aggregate RPCs / PostgREST count=exact with filters.
- **Impact:** Count-by-fetching — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D7-16 | FULLSTACK | LOW | Concierge/studio prompt bloat; grounded facts echoed to client

- Layer: prompt economics · Severity: **Low**
- Evidence: concierge sends up to 120 products with 300-char descriptions (ai-agent:2095-
  2114) — worst ~143k chars (~41–57k tok) per call, 1,024 output tokens, 6s ceiling ⇒
  timeout/local on large catalogs, high cost when it does run. Studio sends all 153 catalog
  slugs every call (:1443) though server re-validates set_template anyway. Platform/
  merchant responses embed full `grounded` facts (probe 6: all plan features + payment
  numbers) that clients ignore — payload bloat, and merchant grounded includes marginSample
  with cost prices returned to the (authenticated owner) client.
- Impact: latency/cost on big stores; unnecessary data in responses.
- Fix: cap concierge prompt by token budget (top-N by keyword score, shorter descriptions);
  drop grounded from responses or gate behind debug flag.

### D7-18 | FULLSTACK | LOW | Config discoverability: AI/media env names undocumented

- Layer: config/docs · Severity: **Low**
- Evidence: `.env.example` contains none of GEMINI_API_KEY, GEMINI_FLASH_MODEL, GEMINI_MODEL,
  PEXELS_API_KEY, UNSPLASH_ACCESS_KEY/UNSPLASH_API_KEY, PIXABAY_API_KEY (grep of names).
  Combined with D7-05, a fresh deploy silently runs local-only + zero-key media.
- Fix: add names (empty values) + one-line comments to .env.example; admin-ops already
  reports model/configured state — surface provider configured flags there too.

---
- **Impact:** Config discoverability: AI/media env names undocumented — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D8-10 | BACKEND | LOW | `resendDomainVerified()` treats any non-onboarding `RESEND_FROM` as verified

- Layer: Email / config. Severity: **Low**.
- Proof: `email.ts:82-85` — `Boolean(raw) && !raw.includes('onboarding@resend.dev')`. Setting `RESEND_FROM` to an unverified domain flips behavior: Resend becomes primary fallback to admin/customer (`email.ts:342-351`) and will 403, while `senderPath.domainVerified:true` is reported to admin UI.
- Fix: explicit `RESEND_DOMAIN_VERIFIED=1` flag set only after Resend dashboard verification, or probe Resend domains API in health check.
- **Impact:** `resendDomainVerified()` treats any non-onboarding `RESEND_FROM` as verified — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D8-11 | BACKEND | LOW | RTL HTML: fragments without document/lang/meta; no bidi isolation for LTR values; resend email prints raw UTC timestamp

- Layer: Email / rendering. Severity: **Low**.
- Proof: full documents with `dir="rtl" lang="ar"` only in `send-admin-order-email.ts:204`, `send-customer-decision-email.ts:127`, `notify-admin-order.ts:475,501`, `custom-quote-inquiry.ts:177,193`. Fragments (no `<html>`, no charset/viewport meta) in `support.ts:599`, `plan-upgrade-submit.ts:264`, `store-checkout.ts:556`, `admin-test-email.ts:51`. No `dir="ltr"`/`unicode-bidi` around email/phone/order-code/URL cells in any table (e.g. `send-admin-order-email.ts:197-202`) — LTR runs inside RTL cells reorder visually in some clients. Resend mail date row prints `str(input.createdAt)` verbatim (`send-admin-order-email.ts:167`), and caller passes DB `created_at` ISO UTC (`orders-resend.ts:485,1354`): order at 01:30 Cairo 21 Dec shows `2026-12-20T23:30:…Z` — previous day, no timezone label. No preheader in any template.
- Fix: shared HTML shell (doctype, meta charset, dir/lang), `<span dir="ltr">` for LTR values, format dates Africa/Cairo server-side.
- **Impact:** RTL HTML: fragments without document/lang/meta; no bidi isolation for LTR values; resend email prints raw UTC timestamp — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D8-25 | BACKEND | LOW | Validate silently drops malformed typed records; unknown raw tables: RPC refuses whole restore, staged warns and continues

- Layer: Restore / validation. Severity: **Low**.
- Proof: orders/customers/stores filtered without reporting drops (`backups.ts:344-356`); counts recomputed from survivors (`:387-419`) so UI shows post-drop counts as if original. Unknown raw table with rows: RPC pre-flight `unknown_table` refusal (`phase16…sql:159-175`) → client aborts whole restore (`backups.ts:1574-1584`); if RPC missing, staged path warns per table and restores the rest (`:1303-1312`). Same snapshot, opposite outcomes depending on SQL vintage.
- Fix: report dropped-record counts in validation result; one unknown-table policy both paths.

### 2.1 `scripts/verify-restore-dryrun.mjs` — read, not run
Read in full (483 lines). It is data-dry by construction: deletes `*SUPABASE*` env (`:39-41`), in-memory localStorage (`:29-36`), synthetic snapshot (`:72-236`), pure functions + static file checks only, no live restore (`:19-21,455-457`). **Not run** under this audit's no-writes rule: it boots Vite `createServer` + `ssrLoadModule` (`:43-48,64`), which writes Vite dep-cache under `node_modules/.vite` and executes module top-level code of the import graph — not provably zero-write. Coverage gaps in the script itself: hardcodes `BACKUP_RAW_TABLES.length===30` (`:410-411`) so it ratifies the D8-14 exclusion instead of diffing SQL tables; support-RPC check reads `final-closure-pass-a.sql` (`:371-381`) not the current `phase16` RPC; no check of storage-manifest restore, typed-over-raw overwrite, null-restore, or settings-cache redaction path.


---
- **Impact:** Validate silently drops malformed typed records; unknown raw tables: RPC refuses whole restore, staged warns and continues — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D8-31 | BACKEND | LOW | No retention for backups, audit logs, AI usage, like events; brand-images bucket never cleaned

- Layer: Cron / lifecycle. Severity: **Low**.
- Proof: cron jobs are only orphan/rate-limit/error-log/summary (`cron-maintenance.ts:610-613`). `admin_backups` (D8-24), `admin_audit_logs`, `ai_usage_logs`, `template_like_events`, `api_rate_limits` beyond expired-prune, and `store-brand-images` objects have no lifecycle. Rate-limit prune itself: cutoff `expires_at < now-24h` consistent between read (`:406-409`) and RPC (`final-closure-pass-b.sql:247`), batch 5000 (`:427`) — but dry-run `wouldDelete` is based on the (possibly incomplete) read while real run deletes via RPC up to 5000 regardless (`:415-431`).
- Fix: add retention jobs with documented policies; include brand bucket in orphan scan once its references (store_config URLs) are scanned (D8-26).

---
- **Impact:** No retention for backups, audit logs, AI usage, like events; brand-images bucket never cleaned — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D8-34 | BACKEND | LOW | Backup filename UTC-dated; merchant CSV filenames dateless; footer year viewer-local

- Layer: Timezone / naming. Severity: **Low**.
- Proof: `backupFileName` slices ISO UTC (`backups.ts:275-278`) vs admin CSVs using `cairoDateKey()` (`AnalyticsModule.tsx:57` etc.). Merchant exports `orders-<slug>.csv` / `customers-<slug>.csv` with no date (`ClientMerchantPortal.tsx:2107,3629`) — successive exports overwrite/ambiguate. Footer year `new Date().getFullYear()` viewer-local (`Footer.tsx:102`, `SketchSignatureFooter.tsx:407`): 00:30 Cairo 1 Jan, a UTC viewer still sees previous year.
- Fix: `cairoDateKey()` + Cairo time in backup/merchant filenames; Cairo year in footers.
- **Impact:** Backup filename UTC-dated; merchant CSV filenames dateless; footer year viewer-local — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D8-36 | BACKEND | LOW | `cairoParts` throws on Invalid Date; DST gap/overlap wall times resolve silently

- Layer: Timezone / robustness. Severity: **Low**.
- Proof: `cairoParts` passes date straight to `formatToParts` (`cairoTime.ts:44-58`) — Invalid Date throws `RangeError`. Current callers guard via `parseOrderTimestamp`/`toDate` (`format-numbers.ts:125-130,154-158`; `merchantOs.ts:325-327`; `auditLog.ts:314-315`; `SupportInboxModule.tsx:52-54`), so no live crash path found; `cairoDateKey(invalid)` remains a footgun for future callers. `cairoWallToDate` iteration (`:108-117`) picks one side of Egypt DST gap (last Fri Apr 00:00→01:00) / overlap (last Thu Oct 24:00→23:00) with no signal. Weekday fallback defaults to Sunday on unexpected locale output (`:56`).
- Fix: guard Invalid Date in `cairoParts` (throw typed error or return null parts); document DST resolution.
- **Impact:** `cairoParts` throws on Invalid Date; DST gap/overlap wall times resolve silently — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

### D8-37 | BACKEND | LOW | Future/undated orders: analytics totals and timeline disagree

- Layer: Timezone / analytics consistency. Severity: **Low**.
- Proof: `filterOrdersByRange` excludes future-dated (`key <= todayKey`, `adminData.ts:620-624`) and undated from dated ranges, includes both in `all`; `timelineBuckets` labels only up to current Cairo month (`:663-671`) and skips orders with no bucket (`:693-694`), while `computeAnalytics` totals include them (`:765-780`). Device clock ahead of Cairo midnight shifts "today" for range purposes only via `now` param default `new Date()` (`:613`) — bucketing itself is Cairo, but a wrong device clock still moves the window.
- Fix: surface undated/future counts in analytics UI; clamp future orders into today bucket or exclude from totals with a note.

---
- **Impact:** Future/undated orders: analytics totals and timeline disagree — consequence falls on the user/operator path named in the evidence above; severity LOW reflects reach × data/money/UX damage, not code ugliness.

## SECTION D — MEASURED BENCHMARKS & HARD PROOFS

### D.1 TypeScript & build (exact)

| Command | Exit | Output / time |
|---|---:|---|
| `npx tsc --noEmit` | 0 | 0 lines, 0.35s — **vacuous**: root `tsconfig.json` is `{"files":[], references:[…]}`, `--listFiles` = **0 files**. Spec assumption corrected: this command checks nothing here. |
| `npx tsc -b` | 0 | 0 lines, 9.19s warm |
| `npx tsc --noEmit -p tsconfig.app.json` | 0 | 7.34s, 822 files listed (658 in src) |
| `npx tsc --noEmit -p tsconfig.api.json` | 0 | 2.14s |
| `npx tsc --noEmit -p tsconfig.scripts.json` | 0 | 1.97s |
| `npm run build` | 0 | Wall 51.7s (vite 14.10s), 3,358 modules, 569 asset files, dist 13MB. Exactly one warning: `(!) Some chunks are larger than 500 kB after minification…` (catalog only). No circular-chunk warning. |
| `npx oxlint src api scripts` | 0 | 64 warnings / 749 files; with `--react-plugin --import-plugin`: 132 (43 set-state-in-effect, 18 refs, 9 purity) — not wired as a gate (D1-01) |

Census: `as any` 2 (scripts only), `:any` 1, @ts-ignore/nocheck 0, TODO 5/FIXME 0, non-null `!` 41 in 19 files, `as unknown as` 35, useEffect 291, exhaustive-deps disables 49 (inert — no ESLint).

### D.2 Bundle sizes (fresh local dist; frozen `scripts/measure-bundle.mjs` method + own raw/gz/brotli; CSS gz included in route totals)

| Route | gz KB | vs budget |
|---|---:|---|
| Entry (JS) | 83.7 | ≤90 PASS, identical to 2026-12-20 |
| Entry preload incl. index.css | 122.1 | index.css alone 38.4 gz render-blocking everywhere (D4-04) |
| Home `/` | 293.4 | ≤300 PASS |
| Templates | 482.1 (static 372.6) | ≤390 static PASS; eventual total heavy (D4-02) |
| Studio | 793.0 (+copyFieldRegistry panel → 854.3) | no cap; heavy |
| Portal | 557.3 | no cap; heavy |
| Admin | 818.7 | no cap; heavy |
| Store core `#/store/:slug` | **225.5** | **+10.5 over 215 cap**, 14.5 under 240; identical to 2026-12-20 — zero progress |
| Store public | 232.4 | over 215, under 240 by 7.6 |
| Store eventual / total | 271.2 / 358.7 | **over both caps** |

Top chunks raw/gz KB: catalog 580.6/126.8 (studio/portal/admin), nicheMediaEngine 327.7/108.1 (dynamic), admin 276.0/66.6, index.css 262.5/38.4 (every route), react 213.6/65.8, copyFieldRegistry 210.1/61.3, supabase-shared 207.3/53.2, studio 204.9/54.0, ar locale 187.0/49.1, fr 164.0/47.4, motion 163.4/56.4, TemplatesShowcasePage 162.9/39.1. Dist JS total 9,865 raw / 2,552 gz; CSS 370/60.

### D.3 Runtime (headless Chromium 1259, local dist, cold profile; external hosts proxy-blocked — see Unverified)

- `/templates` mobile 393×852: DOM 1,326 top → 1,398 mid → 1,474 bottom; 153 slots, ~3 mounted cards + ~150 skeletons; ResizeObservers 6, IntersectionObservers 4→5.
- Scroll long tasks: **15× 50–121ms** (existing perf script: 20× 51–173ms, load to 270ms). Prior 50–143ms band **persists** — not fixed. Frame median 16.8ms, p95 116.6ms, 33/113 frames >50ms stepped scroll.
- Filter click-to-paint: 80ms (probe) / 122ms + [109,144] (existing script); desktop 132ms. Search keystrokes synthetic [97,187,298,116,126,140,24]ms.
- CLS: load 0 mobile, 0.0272 desktop; **0.6989 during programmatic scroll** (skeleton height mismatch, D4-06).
- Home mobile: DOM 2,090, load long tasks [326,110,102]ms, CLS 0.
- Console: 0 JS exceptions, 0 local 4xx/5xx in probes. Remote image/font/Supabase failures in-probe are sandbox proxy artifacts (`ERR_TUNNEL_CONNECTION_FAILED`), not site defects.
- Overflow: 0px on all 28 renders except templates@393 **+3px** (body scrollWidth 396) in all 4 lang/theme combos (D2-01).
- Inputs @393: 21 measured across Order/Brand/Studio/Copilot/Support — **all 16px, 0 under** (no iOS auto-zoom by construction; real Safari unverified).
- i18n: ar/en/de/fr/es = 2,482 keys each, 0 missing/empty/duplicate; 997 literal t() keys, 0 missing; rendered raw keys 0, Eastern numerals 0.
- Catalog scripts (all exit 0): verify:catalog (3,060 products, 3,060 distinct titles, 3,213 distinct images), verify:brand-preview 153/153, plan-integration 55 checks, custom-niche-media 69/69 (fixtures), structural 16 architectures, special-first every category, 17×153 scan **2,601/2,601 PASS**, repeated phrase «ستايلك يبدأ من عندنا» **0 hits** in src/config/api/index.html, image HEAD sample 60/60.
- Live routing probes: `/templates/`, `/Templates`, `/templates/favorites`, `/store/nbt/`, `/portal/nbt/`, `/secret-admin`, `/studio/`, `/demo` → **404**; `/templates`, `/store/nbt`, `/portal/NBT`, `/admin` → 200 (D1-02). Live entry hash differs from local dist hash — local PASSes are not live proof (Unverified).

### D.4 Backend probes (12 non-destructive, ~19:32 EET) + route inventory

45 route keys, 42 handlers, 1 function; `vercel.json` rewrite `/api/(.*)`→router, `maxDuration:30`, cron `0 3 * * *` UTC. Health 200 in 789/403ms; unknown route 404 canonical; wrong-method 405s (health/telemetry shapes drift, D5-07); orders/submit `{}` 400 validation; analyze-niche `{}` 200 local 24ms; template-recommendations `{}` 200 unvalidated defaults (D5-09). Timeout table: supabaseRest default 8s (184 sites), orders insert 20s, paginated deadline 20s, storage 12s, auth 5s, email ≤8s shared, Gemini ceiling 6s/hard 9s, Turnstile 4.5s, Upstash 3s, image providers 4.5s parallel — exceptions are body-read (D5-03) and supabase-js (D5-04). Response sites: 360, 359 with `ok:`, 24 without messageAr, 18 without any code; literal `catch{}` 0.

### D.5 Gemini live latency/source (6 probes, guest, no Turnstile token — monitor did not block; not a bypass)

| Probe | HTTP | Wall ms | Server ms | source | Result |
|---|---:|---:|---:|---|---|
| analyze-niche «بيع ميداليات باشكال انمي» + stale fashion | 200 | **9,160** | 7,212 | `local` | Correct niche/products via local profile; 7s Gemini ceiling burned. 2026-12-20 pattern (8,504ms local) reproduced, worse |
| same, repeat | 200 | 1,308 | 460 | `local` | Identical; local never cached; fast = breaker/gate/fast-error, indistinguishable (D7-07) |
| vision-analyze exact client shape | 400 | 707 | — | validation | **Vision client can never pass (D7-01)** |
| platform-assistant `{}` | 400 | 620 | — | validation | Correct |
| custom-niche-media anime target 12 | 200 | 2,446 | — | mixed, backfilled 5 | Openverse 0, Wikimedia 7 near-duplicate handicraft, 5 bank, **0 anime**; Pexels/Unsplash/Pixabay `not_configured` |
| platform-assistant valid price question | 200 | 3,101 | 0 | `local` | Correct grounded answer (1,250/2,400, 153 templates); Gemini never ran |

Model/thinking executed from code: prod `gemini-flash-lite-latest` → `{thinkingLevel:'minimal'}` (correct; `thinkingBudget:0` correctly never sent to latest alias — spec assumption corrected). Planner 7,000ms/3,200 tok; vision/studio/platform/concierge 6,000ms/1,024; merchant 6,000/1,536. Planner prompt ~3,549 chars + schema 2,703. All responseSchemas REST-clean (no additionalProperties/unsupported keywords anywhere).

### D.6 DB index/query summary (code/SQL only; live unverified)

31 SQL files, 12,039 lines, 46 `create table` = 32 distinct tables, 225 `add column`, **no migration ledger**, functions redefined up to 5×. Adequate indexes: template_likes_stats, api_rate_limits, inventory_ledger. Missing/mismatched: tenant_orders lacks `(tenant_subdomain, created_at desc, id desc)` for portal reads; expression indexes `lower(btrim())` vs eq/ilike queries (full scans); phone substring ilike seq scan; support counts full scan; ai_usage_logs source unindexed. Named-but-nonexistent tables: `ai_niche_search_cache`, `admin_error_logs`, `store_inventory_logs` (cron prunes two of them). `select=*` 43 sites; exact counts 3 sites, estimated 0. Full per-table PK/index table: evidence `d6-db-math.md` §1.

## SECTION E — PRIORITIZED REMEDIATION WAVES (non-security, safe order)

Each wave: fix → gates (`npm run typecheck` real gates + build + relevant verify scripts) → live marker/probe → Kareem iPhone row where named. Do not start a wave's risky half before its contract tests exist.

**Wave 0 — Stop lying (1–2 days, no schema):** D7-01/D7-02/D7-03/D7-04 shared AI contracts + contract tests posting exact client payloads; D7-07 errorCode on every local fallback; D8-01/D8-02 email flag split + honest ok; D6-28 AHLAN10 default-off decision (Kareem's call — newsletter was ordered removed 2026-12-16); D6-21/D3-02 bundle label=charged; D2-01 3px clip; D1-02 real-path rewrites. Gate: live Vision/Copilot/platform probes return displayable answers; email flag unit tests.
**Wave 1 — Money & stock integrity:** D6-10/D6-11/D6-13/D6-15 ambiguous-failure probe-before-compensate everywhere, mandatory idempotency key (D6-12), D6-17 approval order + shared lock, D6-06 pagination/truncation, D3-04 promo parity, D6-25 COGS honesty (label partial), D6-27 counter identity. Gate: fault-injection fixtures (commit+lost-response) per saga; numeric invariant suite.
**Wave 2 — Backup/restore safety (before any restore is ever needed):** D8-15 storage bytes or explicit "not backed up" UI, D8-16/D8-19/D8-20 atomicity + no staged fallthrough on ambiguous RPC, D8-17 redaction bypass, D8-14 documented exclusions, D8-24/D6-29 retention, D8-26/D8-27 orphan reference completeness + recheck. Gate: restore dry-run on synthetic snapshot incl. storage manifest; pre-restore gate test.
**Wave 3 — Deadlines & payloads:** D5-01/D5-02 global deadline threading (cron + orders + admin), D5-03 body-read timeout, D5-04 supabase-js timed fetch, D5-06 payload preflight Arabic 413s, D1-09 shared fetchWithTimeout in src. Gate: worst-case arithmetic <25s per handler; hung-network UI test.
**Wave 4 — AI actually answering:** D7-06 planner split/shrink output or raise ceiling with budget math, D7-05 configure free Pexels/Unsplash/Pixabay keys (Kareem decision, free tiers) or drop relevance claim, D7-08/D7-09/D7-10/D7-11 gate/cache/quota correctness, D7-13 finishReason, D7-15 media cache table or honest in-memory label. Gate: live anime call `source: ai_gemini` <3s **or** explicit local-by-design label in UI; media returns on-subject images.
**Wave 5 — Frontend state honesty:** D1-14/D1-15 quota propagation + draft CAS, D1-05 portal slug key, D1-04 route-synced boot + anchor scroll, D1-16/D1-17/D1-18 multi-tab/IDB commit semantics, D2-02/D2-03/D2-05–D2-09 modal system unification. Gate: quota-exhaustion + two-tab tests; Kareem iPhone modal/long-press row.
**Wave 6 — Performance to own caps:** D4-01 store ≤215 enforced in CI at defined scale, D4-02 templates/studio/admin diet (motion, catalog-as-JSON), D4-05 scroll/filter long tasks, D4-06 skeleton CLS, D4-04 CSS split, D4-07 WebP twins. Gate: bundle script in CI fails over cap; headless long-task budget + Kareem iPhone scroll row (headless never closes it).
**Wave 7 — Schema discipline:** D6-01 migration ledger + freeze re-runs, D6-02 single-source-of-truth decisions per mirror pair, D6-05 indexes, D6-03 money constraints, D6-04 create-or-remove phantom tables, D5-05 lazy route imports, D8-32/D8-33 Cairo-day buckets + promo expiry. Gate: fresh-DB replay from ledger builds identical schema; EXPLAIN on live (read-only) for D6-05 queries.
**Wave 8 — Polish:** Section C in batches (dead files D1-12, copy D2-10/D2-11, error shapes D5-07/D5-08, timezone lows). Gate: grep counts to zero where claimed.

## Unverified / Not-Proven (explicit — none of these were checked, do not quote them as checked)

- Authenticated portal/admin runtime (order-status live, referral claim, backup restore, support reply, pricing/template saves, portal drawer runtime) — no credentials used, per charter.
- Kareem's real iPhone: Safari dvh/URL-bar, safe-area insets (headless env()=0), long-press feel, focus zoom, scroll smoothness/fps, PWA install/update across a real deploy.
- Live DB: applied schema/migration order, live index list (incl. conditional uniques), PostgREST max-rows, row counts, EXPLAIN plans, whether counter trigger/Pass-A RPC/phase15-16 versions are live, mirror-table contents, admin_backups size/retention in prod.
- Live-site geometry/perf/console/headers (headless proxy blocked external hosts; geometry measured on current local dist; live bundle hash ≠ local hash).
- Why Gemini does not answer in prod (timeout fits probe 1; breaker/quota/key-absent/fast-error indistinguishable — D7-07); any `ai_gemini` success-path latency; vision/merchant/concierge Gemini success paths; ai_usage_logs applied in prod.
- EmailJS dashboard template/To/From/RTL rendering; live env values (RESEND_FROM, notification email, CRON_SECRET — if unset, cron 401s nightly); deliverability/SPF/DKIM.
- WebP % by wire bytes, live broken-image rate, whether WebP twins serve from Vercel, brotli actually served, store-route runtime/images (never loaded in probe), real-keyboard search latency.
- Cron actual runtime/volume today (D5-01 is worst-case arithmetic); admin/orders prod response size; cold-start ms/bundled size (needs Vercel logs).
- Multi-tab races (code-traced, not two-tab reproduced); Safari private-mode storage behavior; de/fr/es runtime layout; landscape/320px; cart/checkout sheets runtime (no synthetic orders per charter); dark-mode contrast ratios; signed-storage upload live; threshold mirror equality client/server; image content beyond 60-URL sample; editability completeness in interaction states; likes behavior live.
- Gemini supervisor review of this audit: **not reviewed** (503 ×2, see header).

## ملخص تنفيذي بالعربي

**النتيجة: 63/100 — 155 عيبًا مؤكدًا بالأدلة (2 حرج، 39 عالي، 78 متوسط، 36 بسيط).** الكتالوج نفسه قوي فعلًا: 153 قالب، فحص 17 مجال × 153 = 2,601 تركيبة ناجح، ترتيب Special أولًا سليم، 5 لغات × 2,482 مفتاح بدون نقص، وكل فحوص TypeScript والبناء ناجحة. المشكلة في طبقة الثقة اللي حوالين الكتالوج:

- **الذكاء الاصطناعي ميت عمليًا في الإنتاج:** Vision بيرجع 400 دايمًا (العميل بيبعت `logo-dna` والسيرفر مستني `logo_dna`)، Copilot بيقترح أكشنز العميل مش بيعرف يطبقها، تحليل «ميداليات أنمي» خد 9.2 ثانية ورجع `local` مش Gemini، ومفيش مفاتيح Pexels/Unsplash/Pixabay أصلًا فبحث الصور رجّع صفر صور أنمي.
- **الباك أب/الاستعادة مش آمنين:** ملفات التخزين (إيصالات/صور) مش بتتاخد في الباك أب أصلًا، والاستعادة ممكن تكمل نص-نص فوق بيانات حية، وفيه مسار بيعدّي إخفاء هاش كلمة سر الأدمن.
- **الإيميل بيكدب:** نجاح نسخة صاحب المتجر بس بيتسجل «تم الإشعار»، وعلم واحد مشترك ممكن يخلي إيميل تهنئة العميل ما يتبعتش أبدًا، وقالب EmailJS واحد بيرندر كل الإيميلات.
- **فلوس ومخزون:** خصم الباقة مبلغ ثابت مالوش علاقة بالسعر (اللافتة «تيشيرتين بـ990» والحساب الفعلي 630 عند 400+400)، نوافذ فشل غامضة ممكن تخصم مخزون من غير طلب أو تحرق استخدام برومو، وكود AHLAN10 خصم 10% شغال افتراضيًا لكل متجر رغم إن النشرة اتشالت بأمرك.
- **أداء:** باندل المتجر 225.5KB فوق سقف 215 (و358.7 بالإجمالي فوق 240 كمان)، سكرول القوالب لسه فيه مهام 50–121ms، وصفحة القوالب مقصوصة 3px على الموبايل.
- **واجهة:** حفظ صامت بيفشل عند امتلاء التخزين وبيقول «اتحفظ»، البوابة بتتجاهل تغيير slug وهي مفتوحة، وروابط حقيقية بصيغ مختلفة بترجع 404.

**أهم أرقام:** entry 83.7KB، قوالب 482.1، ستوديو 793، أدمن 818.7 (gzip)؛ فلتر القوالب 80–144ms؛ DOM القوالب 1,326–1,474؛ Gemini أنمي 9,160ms `local`؛ 45 route في دالة واحدة وcron أسوأ حالة 157 ثانية ضد حد 30 ثانية.
**مراجعة Gemini المشرف: لم تتم** — رجع 503 مرتين، فمفيش حكم منه على التقرير ده.
**مش متأكد منه ومش هقول إنه اتفحص:** البوابة/الأدمن بعد تسجيل الدخول، آيفونك الحقيقي، قاعدة البيانات الحية وخطط الاستعلامات، وسبب سكوت Gemini بالظبط.
ترتيب الإصلاح المقترح في Section E: الأول وقف الكدب (عقود AI + أعلام الإيميل + AHLAN10 + لافتة الباقة)، بعدين سلامة الفلوس/المخزون، بعدين أمان الاستعادة، بعدين المهلات، بعدين تشغيل AI فعليًا، وبعدين حالة الواجهة والأداء.

*Evidence: `~/workspace/sketch-order-audit-2026-12-21/` (d1–d8 domain reports, probe scripts/results, screenshots, build/bundle logs, Gemini review request + 503 responses). Audit-only: source/SQL/config/live data untouched; only `dist/` rebuilt and this report + evidence written.*
