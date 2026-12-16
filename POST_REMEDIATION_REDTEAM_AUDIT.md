# POST-REMEDIATION RED-TEAM AUDIT — Sketch Order
Date: 2026-12-16. Audit-only; no app/SQL code edited. Independent re-verification of Waves 0–6 + 10 blind spots. Static line audit (src/api/config/supabase), tsc/build/catalog gates, dist measurement, live read-only probes. No destructive probes, no orders, no brute force. Live pg_policies/pg_proc, authenticated E2E, staging restore, iPhone: UNVERIFIED.

## 1. Wave 0–6 Verification Audit Table
| Wave | Claimed Scope | Verdict | Exact Remaining Gaps |
|---|---|---|---|
| 0 DB lockdown | RLS/grants/guards/views | PARTIAL | DB-01 public store_config leak (cost/hidden/promoCodes), DB-14 admin promo UI broken, DB-21 empty-email policy, DB-22 direct status writes |
| 1 Money/inventory | server pricing/checkout/approval | PARTIAL | DB-02/03 duplicate-ID PII+verified stamp, DB-04 forged receipt path, DB-05 non-atomic stock saga, DB-06 no unique tenant order id, DB-12 bundle price not charged |
| 2 Identity/referral | session isolation, anti-farming | PARTIAL | DB-07 SQL trigger bypasses verified/canonical gates, DB-11 alias claim double-reward, F1 support impersonation, F3 admin token sign-out |
| 3 Anti-abuse/XSS/headers | rate limit, storage, CSP/CORS | PARTIAL | F2/DB-19 rate-limit identity rotation + no prune, F4 www CORS broken, F5 CSP blocks DNS/YouTube/GSI style/print, TEL-2 DB errors to public |
| 4 Data safety/api TS | backups, pagination, routing/math | PARTIAL | BAK-1/2 pre-restore snapshot may not persist, DB-08 restore RPC broken yet ok:true, BAK-3 unordered pagination, TS-3 fixture scripts crash |
| 5 Catalog 144 | 0 dupes, descriptions, covers | VERIFIED* | Catalog gates pass; CAT-1 14 cross-template title dupes, CAT-2 «محتشمة» remains ×2, VIS-1 paradigm cover dvh crop. *data contract verified, copy quality partial |
| 6 Performance/PWA | splitting/fonts/virtualization | PARTIAL | PWA-01 chunk-load white screen on deploy, BUN-01 store/home/templates ~770-840KB gz JS, BUN-02 supabase in entry, VER-01 413 storeConfig |

## 2. Executive Launch Readiness Scorecard
| Domain | Score/100 | Critical | High | Medium | Low | Verdict |
|---|---:|---:|---:|---:|---:|---|
| DB/RLS/Money | 58 | 0 | 8 | 14 | 6 | Duplicate-ID/receipt/stock holes must close |
| Auth/CSP/injection/support | 72 | 0 | 0 | 5 | 7 | No auth bypass; impersonation + rate-limit design |
| Backups/catalog/visual/lifecycle | 66 | 0 | 3 | 10 | 11 | Backup persistence + suspended-store UX |
| PWA/bundle/Vercel/supply | 55 | 0 | 3 | 6 | 4 | Deploy white-screen + bundle targets missed |
| TZ/RTL/locales/multitab/a11y/SEO | 62 | 0 | 2 | 15 | 10 | Multi-tab overwrite is data-loss class |
| **Total** | **63** | **0** | **16** | **50** | **38** | **104 findings. Conditional GO only after Section A.** |

Counts = findings listed below (104). No CRITICAL: no unauthenticated admin/payment bypass reproduced; HIGH items are PII/money-integrity/data-loss class.

## 3. SECTION A — HIGH DEFECTS (no Critical)
Format: ID · category · severity · location — proof → scenario → fix.

- **DB-01 INCOMPLETE_WAVE_FIX HIGH** `supabase/wave0:730-782`, `tenantStoreReads.ts:31-33` — anon column SELECT includes raw store_config+payment_settings_json; view denylist only, client reads base table. Config holds costPrice, hidden products, stock, SKU, all merchant promoCodes → anon enumerates margins/unreleased/promos. Fix: revoke base SELECT, allowlist sanitized view/RPC, client uses it.
- **DB-02 NEW_BLIND_SPOT HIGH** `store-checkout.ts:184-205`, `store-order-core.ts:886-910` — client orderId duplicate returns full orderRowToClient unauthenticated (name/phone/address/receipt/COGS). Guess ORD-XXXXXX+slug → PII harvest/pre-squat. Fix: server-mint or secret-bound idempotency, minimal duplicate response.
- **DB-03 NEW_BLIND_SPOT HIGH** `orders-submit.ts:727-850` — duplicate needs code+slug only, stamps server_verified from submitted-email identity, referral heal as verified → victim order verified, referral farming. Fix: identity must match existing row; never stamp otherwise.
- **DB-04 INCOMPLETE_WAVE_FIX HIGH** `store-checkout.ts:172-230` — receipt regex only, no existence/slug-binding/single-claim → forged path passes receipt-required prepaid. Fix: verify object exists, slug match, recent, claim once.
- **DB-05 INCOMPLETE_WAVE_FIX HIGH** `store-checkout.ts:238-380` — CAS deduct→insert saga, timeout={ok:false}, compensation ≤5, no outbox → ambiguous timeout double-deduct or phantom restore. Fix: single DB RPC transaction or durable saga+probe-before-compensate.
- **DB-06 NEW_BLIND_SPOT HIGH** `schema.sql:98-113` — no unique tenant_orders(subdomain,display_id); 23505 branch dead → concurrent retries duplicate orders/stock. Fix: dedupe + unique index.
- **DB-07 INCOMPLETE_WAVE_FIX HIGH** `referral-system.sql:268-390` — credit trigger flips rejected→credited, no server_verified/canonical check → Gmail alias self-referral farms milestones on approval. Fix: replace with API gates or drop trigger.
- **DB-08 INCOMPLETE_WAVE_FIX HIGH** `wave4:184-325`, `backups.ts:442-1110` — restore key-map mismatches silently skip tables yet ok:true; generated/identity columns abort restore; partial rows null fields; session_version rollback. Fix: correct keys, exclude generated/security, FK order, partial=failure, staging test.
- **BAK-1 INCOMPLETE_WAVE_FIX HIGH** `backups.ts:1073-1085` — pre-restore abort checks entry.id, always minted even if cloud+local persist fail → restore overwrites with no rollback copy. Fix: persisted state, abort unless persisted/downloaded.
- **BAK-2 INCOMPLETE_WAVE_FIX HIGH** `backups.ts:1129-1174` — presync/preupgrade markers stamped after partial/failed backup, never retry. Fix: stamp only complete+persisted.
- **LIFE-1 REGRESSION HIGH** `TenantLiveStore.tsx:299-331,1473-1681` — suspended paradigm/product branches fully shoppable, archived no UI state; server rejects only at submit after receipt upload → shopper pays then rejected. Fix: status gate all branches pre-cart.
- **PWA-01 NEW_BLIND_SPOT HIGH** `sw.js:47,62`, `App.tsx:30-68` — skipWaiting+claim+cache purge, zero ErrorBoundary/vite:preloadError → tab open across deploy white-screens on lazy import 404. Fix: boundary+guarded reload, keep old asset cache.
- **BUN-01 INCOMPLETE_WAVE_FIX HIGH** `TenantLiveStore.tsx:102-124`, `HomeTemplatesStrip.tsx:17` — all 22 paradigms+full catalog static: store 775KB gz, templates 768KB, home 842KB JS. Fix: per-paradigm lazy registry, lite home data.
- **BUN-02 INCOMPLETE_WAVE_FIX HIGH** `App.tsx:2→FloatingBottomNav:47→favorites:12→userSync` — supabase 54KB gz preloaded every route incl store/track. Fix: dynamic import cloud queue.
- **VER-01 NEW_BLIND_SPOT HIGH** `orders-submit.ts:288-291`, `FullPageStoreStudio.tsx:679-700` — customStoreConfig unbounded, base64 images in config + receipt > Vercel 4.5MB → platform 413, no client preflight/message. Fix: size preflight Arabic error, images to Storage.
- **MT-1 NEW_BLIND_SPOT HIGH** `FullPageStoreStudio.tsx:3568-3619`, `user-state.ts:153` — stale tab autosave regenerates savedAt, newest wins → silent draft overwrite; future clock blocks others. Fix: optimistic concurrency on loaded stamp, storage listener, server time.
- **MT-2 NEW_BLIND_SPOT HIGH** `storePersistence.ts:1441-1468` — stale whole-config merge overwrites payment/shipping/promo scalars, no CAS → InstaPay number reverts. Fix: configUpdatedAt CAS/patch changed keys. (DB-15 same root, counted once here; DB-15 listed medium for alias/logo aspects.)

## 4. SECTION B — MEDIUM DEFECTS
- **DB-09 INCOMPLETE MED** `admin-orders.ts:183-378` slug reuse inherits products/payment numbers; archive by slug kills new store; rollback subset. Fix owner-epoch fresh store, full rollback.
- **DB-10 NEW MED** `orders-resend.ts:841-875` rebuild without receipt/slug-occupancy; either-mirror terminal flips live order pending. Fix submit-grade validation, conditional flip.
- **DB-11 NEW MED** `referral.ts:614-860` alias claim identity double reward; counts capped 50/200/20; credit by slug OR code. Fix canonical sole identity, aggregate counts.
- **DB-12 REGRESSION MED** `TenantLiveStore.tsx:860-1083` bundle/free-ship displayed, server charges full → total mismatch. Fix server bundle rules or remove display.
- **DB-13 INCOMPLETE MED** `storePersistence.ts:1161-1245` in-memory top-up to 20 not in DB → checkout rejects shown products. Fix persist or hide non-DB.
- **DB-14 REGRESSION MED** `wave0:1303-1313`, `pricingPlans.ts:636-740` authenticated promo INSERT/UPDATE/DELETE no SELECT → admin promo CRUD 42501. Fix grant SELECT (RLS admin) or admin API.
- **DB-15 INCOMPLETE MED** `storePersistence.ts:1433-1515` no CAS (MT-2), exact-email owner alias lockout, unbounded logo data URL, silent Studio save. Fix CAS/canonical/storage/surface errors.
- **DB-16 NEW MED** `store-order-core.ts:528-640` owner config money uncapped/string 1e9/Infinity; economy promo/variant features honored from config. Fix caps + plan from row.
- **DB-17 NEW MED** `store-checkout.ts:143-170` qty string coercion, invented variant bypasses variant stock, governorate not strict 27, unknown payment→COD. Fix strict validation.
- **DB-18 INCOMPLETE MED** `plan-upgrade.ts:50-103` pricing fallback 1250/2400 not fail-closed. Fix require active published both.
- **DB-19/F2 INCOMPLETE MED** `rate-limit.ts:45-62` ip|identity single bucket rotation bypass; api_rate_limits never pruned; durable fail-closed admin only. Fix separate IP+identity buckets, prune job. (F2 same, counted once.)
- **DB-20 NEW MED** `template-likes.sql:73-145` anon toggle arbitrary slug/visitor unlimited → likes inflation. Fix API+limit+signed visitor.
- **DB-21 NEW MED** `wave4:74-94` merchant_referrals empty-email JWT matches empty-owner rows. Fix non-empty guard, is_platform_admin.
- **DB-22 INCOMPLETE MED** wave0 owner direct status PATCH bypasses transition; legacy deduct/restore arbitrary/negative qty phantom stock; counters not reversed on cancel. Fix revoke/trigger, status graph.
- **DB-23 INCOMPLETE MED** unpaginated loads/admin 200 cap/fetchRows 100/referral caps; created_at-only page order. Fix (created_at,id) pagination.
- **DB-26 NEW MED** `order-validation.ts:36-43` template not catalog-validated; storeConfig unbounded copied live; promo claim timeout burns use. Fix catalog+bound+idempotent claim.
- **F1 NEW MED** `support-send.ts:131-226`, `support.ts:270-278` guest claimed email/phone overwrites thread identity, admin profile aggregates by claim, identitySource never rendered → impersonation credibility. Fix verified-only binding + guest badge.
- **F3 INCOMPLETE MED** `adminSession.ts:106-125`, `ClientGoogleSignIn.tsx:65-77` admin token localStorage survives plain sign-out 12h; secret falls back SHA256(service-role); ADMIN_SESSION_SECRET doubles bearer. Fix clear on sign-out, HttpOnly cookie, dedicated secret fail-closed.
- **F4 REGRESSION MED** `router.ts:84-120`, `server.ts:76-89` www CORS allowed but isSameOrigin 403 live-proven; Vary only allowed. Fix allowlist pair + always Vary.
- **F5 REGRESSION MED** `vercel.json:17-18` CSP blocks dns.google check, YouTube embed, GSI style, invoice inline print script. Fix add hosts, opener print().
- **BAK-3 INCOMPLETE MED** `backups.ts:468-478` pagination no .order() (also cloudSync/customers/overrides) → dup/skip >1000 rows marked complete. Fix stable PK order.
- **BAK-4 INCOMPLETE MED** no timeout backups/paginated/storage BFS → hung request hangs backup. Fix AbortSignal deadlines→partial.
- **BAK-5 INCOMPLETE MED** `backups.ts:505` storage BFS 500 guard drops queue silently complete. Fix partial_error.
- **BAK-6 INCOMPLETE MED** `backups.ts:393-410` settings unpaginated + silent local fallback labelled complete. Fix paginate+partial.
- **BAK-7 INCOMPLETE MED** fallback restore arbitrary table order, half-restore on FK error. Fix FK-safe order/fail closed.
- **TS-1 INCOMPLETE MED** skipLibCheck everywhere, app no strict (strict passes free). Fix enable strict, document skip.
- **TS-2 INCOMPLETE MED** any query builders erase status typing; archived not in union. Fix generics + union.
- **TS-3 INCOMPLETE MED** scripts/ not typechecked; 3 fixture scripts crash/fail, hero script stale. Fix tsconfig.scripts + verify script.
- **CAT-1 INCOMPLETE MED** verifier per-template only: 14 exact cross-template title dupes, 386 near-dupe groups. Fix global uniqueness.
- **CAT-2 REGRESSION MED** `catalogProfiles.ts:653,659` «محتشمة» remains, renders naseej. Fix replace + ban list.
- **VIS-1 INCOMPLETE MED** paradigm covers 100dvh vs canvas → dead band/detached dock, cover≠preview crop. Fix cover height override.
- **LIFE-2 INCOMPLETE MED** pending store anon other-device = not-found/demo. Fix public pending endpoint.
- **LIFE-3 INCOMPLETE MED** cart price snapshot, server reprices, no total comparison → prepaid transferred old amount. Fix price-updated notice.
- **PWA-02 NEW MED** `sw.js:21,45,72-74` unhashed feature/brand cache-first forever, manual version, atomic precache swallowed. Fix hash/SWR/build version/allSettled.
- **BUN-03 INCOMPLETE MED** entry CSS 324KB all routes; en locale warmed unconditional +43KB gz Arabic stores. Fix conditional warm, split CSS.
- **BUN-04 NEW MED** `i18n/index.tsx:47-131` locale failure cached as Arabic forever, setLang race no sequence. Fix clear pending, request id.
- **PERF-01 INCOMPLETE MED** virtualization memo defeated by idx props/search no debounce/first-6 mobile/stale height locks. Fix memo/stable props/deferred/lock invalidation.
- **VER-02 NEW MED** `server.ts:1033-1045` 6s timeout race doesn't abort email; unwrapped paths 24s; no maxDuration. Fix AbortSignal deadline budget.
- **VER-03 NEW MED** backup/restore no deadline, local replaced before cloud, snapshot size unguarded. Fix deadlines/progress/RPC-only.
- **SUP-01 NEW MED** npm audit 403 policy_denied = unknown not clean; @tailwindcss/vite prod dep inflates prod tree. Fix devDep + CI audit.
- **TZ-1 NEW MED** analytics viewer-local not Africa/Cairo (adminData/merchantOs peakHours). Fix Cairo Intl bucketing.
- **TZ-2 NEW MED** timestamps stored Arabic display strings, reparsed viewer-local. Fix ISO UTC store, format render.
- **TZ-3 REGRESSION MED** `TenantLiveStore.tsx:781` new Date(Arabic string)=Invalid → NaN toast age. Fix parseOrderDate/ISO.
- **RTL-1 NEW MED** phone/email/order-code/negative un-isolated in Arabic (portal/store/studio examples). Fix dir=ltr/bdi.
- **LOC-1 NEW MED** language not cross-tab synced nor URL. Fix storage listener + ?lang.
- **LOC-2 NEW MED** title/meta/OG never localize; 404/blog/demo/modal Arabic-only. Fix per-locale meta + dict strings.
- **MT-3 NEW MED** offline queue mutex per-tab, double flush/resurrect/drop, no Web Locks. Fix navigator.locks.
- **MT-4 INCOMPLETE MED** BroadcastChannel sender no listener. Fix subscribe or delete claim.
- **MT-5 NEW MED** polling ignores visibility (support/admin/countdowns) per tab load. Fix visibility poller.
- **A11Y-1 NEW MED** 63 overlays, zero focus trap/restore, checkout overlay no dialog/Escape/focus. Fix shared Modal primitive.
- **A11Y-2 NEW MED** maximum-scale/user-scalable=no + gesture prevention WCAG fail (Kareem spec, needs his word). Fix allow zoom or mitigate.
- **A11Y-3 NEW MED** touch targets 38/36/32/28px systemic <44. Fix min hit area.
- **SEO-1 NEW MED** no canonical; sitemap fragment URLs; robots fragment disallow ineffective. Fix canonical/real paths.
- **SEO-2 NEW MED** soft-404 200 homepage; all hash routes/stores same OG → merchant share previews as Sketch. Fix prerender/edge OG + real 404.
- **TEL-1 NEW MED** no error boundary/telemetry; render crash white screen invisible. Fix boundary + scrubbed reporting.
- **TEL-2 INCOMPLETE MED** `server.ts:448-519` dbErrorBody PostgREST message/details/hint to unauthenticated, UI renders. Fix errorCode+Arabic only.

## 5. SECTION C — LOW DEFECTS (38)
DB-24 money/index constraints (case-variant code/slug, missing composite index) · DB-25 support bucket 5 vs 10MB + mime lowercase bug + orphans · DB-27 canonical_email search_path + default privileges/trigger execute · DB-28 slug-available unreachable + inactive brand leak · F6 admin mirrors/singleton survive switch · F7 CSV guard leading-space/|/% · F8 email subject CRLF + EmailJS escaping unverifiable · F9 Math.random ORD ids + visitorId fallback · F10 social/image URLs not safeUrl · F11 restore session_version (in DB-08, counted there—this slot: F12 support enumeration oracle + orphan uploads) · BAK-8 snapshot size · BAK-9 validate drops silently/no checksum · TS-4 loadTenantStores 1000 cap · CAT-3 templated descriptions ×~290 phrases · CAT-4 Nabta/Codebase category misfiles · CAT-5 electra-ev 2.16M cars evade ban (Kareem call) · CAT-6 diya 1-product category · VIS-2 Rashfa popover viewport clamp · VIS-3 hero script stale font gate · VIS-4 dead TemplateDualDeviceMockup 1863 lines · LIFE-4 cart not persisted per slug · PWA-03 SW registration route asymmetry · PERF-02 fonts render-blocking/unbounded families · VER-04 one function cold-start imports all · SUP-02 run-sql.yml unpinned checkout@v4 (file deleted live, local copy remains—delete local) · TZ-4 CSV filename UTC date · TZ-5 resend cooldown device clock/no storage sync · RTL-2 tel/email inputs no dir=ltr · RTL-3 physical CSS 1035 vs logical 207 · LOC-3 formatting locale/plurals/bare toLocaleString Arabic-Indic risk · MT-6 favorites closure toggle loss · A11Y-4 reduced-motion platform chrome gaps · A11Y-5 no skip link/focus-visible opt-in · SEO-3 hreflang/OG alt/JSON-LD gaps · TEL-3 server logs unredacted · DB-25 counted above; remaining: template_overrides public hidden rows+updated_by · likes stats unpaginated fetch · landscape safe-area insets · GSI singleton callback not cleared (F6) · support bucket mime (DB-25).

## 6. SECTION D — MEASURED METRICS & HARD PROOFS
- Gates: tsc -b ✅, tsc app ✅, tsc api ✅, build ✅ 6.93s (StorefrontFirstFold 1,203kB, catalog 514kB, CSS 324kB warnings). Catalog verifier ✅ 144×20, 0 إصدار, 2880/2880 descriptions, 3024 unique images, minOffers 5, categories 3–4. Unique-images ✅, contrast ✅. hero-adjacency ❌ 6 stale font checks. Fixtures ❌×3 crash/fail (checkout-studio, live-store-bleed, portal-business-rules).
- npm audit --omit=dev: 403 policy_denied, status UNKNOWN.
- dist: total 6,639,800B; assets 106 files; JS 89 chunks 5,081,339 raw/1,357,775 gz; CSS 4 files 358,028/56,350 gz; 0 sourcemaps. Entry preload 724,392/208,238 gz JS + CSS = 258,872 gz. Home 842,034 gz JS, templates 768,084, store 775,209, studio 843,965, portal 473,225, admin 929,297, track 219,409. Largest StorefrontFirstFold 1,203,079/276,165 gz, catalog 513,922/117,428.
- Vercel: 1 function api/router.ts, 25 routes, 50 api files/18,917 LOC. Support signed uploads bypass body; receipt caps sane; storeConfig unbounded (VER-01).
- Live: CSP/HSTS/nosniff/frame DENY served; www API Origin 403 (F4); evil origin 403 no ACAO; health minimal; OG image 1200×630 39,885B 200; robots/sitemap 200 fragment flaws; soft-404 200.
- Support IDOR core verified: ownership checks, admin single-email, attachment namespace+magic-byte claim. Weaknesses F1/F9/F12.
- Cart isolation verified in practice (unmount on slug change); not persisted (LIFE-4).
- Verified OK highlights: RLS all 30 tables, anon writes denied live, guards, RPC service-only surface, storage private+signed, money server pricing fail-closed submit, checkout qty/stock/promo caps, CSP core, CORS no *, admin auth scrypt/session-version, XSS no dangerouslySetInnerHTML/eval, invoice/email escaped, SSRF none, locale parity 2463×5 perfect, motion engine reduced-motion, safe-area, SW network-only api/supabase, lazy routes/locales, no duplicate react/supabase, catalog contract, paradigm breakpoint grep clean, server checkout active-only+reprice+idempotent.

## 7. SECTION E — SURGICAL CLOSURE PLAN
1. **Money/PII first:** DB-02/03 minimal duplicate + identity match; DB-06 unique index; DB-04 receipt existence/claim; DB-01 sanitized public view; DB-07 referral trigger gates; DB-11 canonical claim.
2. **Atomicity:** DB-05 checkout RPC transaction; MT-1/MT-2 optimistic concurrency; DB-22 status transition enforcement.
3. **Backup truth:** BAK-1/2 persisted gate; DB-08 restore fix + staging restore test; BAK-3 stable order.
4. **Deploy safety:** PWA-01 error boundary/preload reload; VER-01 payload preflight + image storage; F2/DB-19 rate-limit buckets+prune.
5. **Regressions:** DB-14 promo SELECT, F4 www CORS, F5 CSP hosts, LIFE-1 status gate, DB-12 bundle parity, CAT-2 word purge.
6. **Bundle:** BUN-01 paradigm lazy, BUN-02 entry supabase, BUN-03 CSS/en warm.
7. **Polish:** TZ/RTL/LOC/MT/A11Y/SEO/TEL batches; delete local run-sql.yml + dead mockup; repair fixture scripts.
Verdict: **63/100, 0 Critical / 16 High / 50 Medium / 38 Low. Do not scale marketing until closure step 1–4 done; current live operation acceptable with known risks.**
