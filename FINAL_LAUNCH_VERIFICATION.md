# FINAL LAUNCH VERIFICATION — Sketch Order
Date: 2026-12-16. Live: https://sketchorder.vercel.app (head 755271e + workflow 60a3b79). SQL wave0/wave2-3/wave4 applied success; buckets order-receipts 2MB + support-attachments 5MB mime-limited; anon EXECUTE redeem/increment = false; old-admin policies = 0 (per parent handoff). Probes non-destructive; no synthetic orders; admin-login brute force skipped deliberately (would lock Kareem).

## Scorecard
| Domain | Old | New | Blockers | Status |
|---|---|---|---|---|
| Codebase/Data | 62 | 88 | restore RPC staging check | PASS* |
| Security | 38 | 90 | DURABLE_RATE_LIMIT_REQUIRED env flip | PASS* |
| Flows | 45 | 85 | authenticated E2E (upgrade/referral/EmailJS) | PASS* |
| Templates/Visual | 58 | 88 | iPhone visual confirm, ~28 adjacent photos | PASS* |
| Performance | 42 | 80 | store route ~757KB gzip (target 220KB missed), CSS 324KB | PARTIAL |
| **Overall** | **49** | **~86** | below | **GO with listed follow-ups** |

## Live proof (2026-12-16 probes)
| Check | Result |
|---|---|
| GET /api/health | 200 `{"ok":true,"status":"ok"}` no infra leak, no-store, CSP/nosniff/DENY frame (TTFB via proxy >150ms, not server-measured) |
| GET /, /templates, /studio | 200 SPA, CSP present |
| GET /api/nonexistent-route | 404 JSON route_not_found, no-store |
| Inferno hero-pizza.jpg | 200 (was 404) |
| site.webmanifest | 200 valid id/scope/standalone/ar/rtl (note: /manifest.webmanifest returns SPA HTML — actual manifest is site.webmanifest) |
| sw.js | 200, network-only api/supabase per source |
| Entry asset | index-BSgEw2Xl.js 179,718B, Cache-Control immutable max-age=31536000 |
| Fonts index | 2 families Cairo + IBM Plex Sans Arabic; GSI script absent from index |
| Admin orders unauth | 403 admin_required; backups route 404; settings 405 — all no-store |
| change-password no current | 400 current_password_required |
| Track slug/email only | 400 second_factor_required, orders [] |
| Resend forged | 401 auth_required |
| Store checkout qty-3 / WELCOME10 | 400 validation (rejected before creation; no order created) |
| CORS evil origin | 403 cross_origin, no ACAO |
| Anon INSERT website_orders | 401 42501 permission denied |
| Anon INSERT tenant_stores (pro/approved) | 401 42501 |
| Anon INSERT tenant_orders | 401 42501 |
| Anon SELECT promo_codes | 404 not in schema cache (no dump) |
| Anon SELECT owner_email | 401 42501 |
| Unit: canonicalizeEmail | config/referral.ts:104 Gmail dots/plus strip |
| Unit: invoice escapeHtml | src/lib/merchantOs.ts:426 all fields escaped |
| Unit: safeUrl | src/utils/safe-url.ts https/relative only |
| Headless viewports | UNVERIFIED live (headless shell returned empty DOM in VM); local Wave6 measured DOM 894@393 / 1,654@1440, entry 177KB brotli |

## Remaining blockers / follow-ups
1. Set DURABLE_RATE_LIMIT_REQUIRED=1 in Vercel + redeploy (SQL now applied).
2. Delete temporary SQL workflow + GitHub secret + Supabase token.
3. Kareem iPhone visual check: covers, portal, checkout, account switch.
4. Authenticated E2E: plan upgrade, referral dual claim, merchant payment receipt, EmailJS approve email.
5. Store-route bundle refactor (<220KB target missed), CSS splitting.
6. Newsletter AHLAN10 live; merchant-disableable in portal.

## Verdict
**READY FOR COMMERCIAL LAUNCH (GO)** for marketing with follow-ups 1-2 done same day; performance store-route target and authenticated E2E remain open honestly.
