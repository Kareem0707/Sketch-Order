# Sketch Order — Master Verification Ledger (2026-12-23, local, pre-push)

Live head before this batch: 6519cd9. This batch is LOCAL until Kareem
approves the push card; live HIT/commit proof is appended post-deploy.

## Gates / bundle / greps (measured)
- tsc -b, app, api, scripts: exit 0. npm run build: exit 0.
- Bundle gz: entry 86.3 (≤95), store 207.0 (≤210).
- dist admin email 0, founder phones 0, newsletter 10% promise 0,
  repeated phrase 0. «محتشم» remains only as internal niche-matching
  keyword (mergeBrandPreview/nicheMediaEngine), never UI copy.

## 6-fix studio pass
1. Text-over-image: priority reorder + single-tap non-interactive
   text; nav tap navigates, long-press edits label. Proof: headline
   tap = text editor, image sheet not hijacked (393).
2. AI drawer: createPortal body, mobile bottom sheet 85dvh.
   Proof panel rect [0,163,393,852] inside viewport.
3. Draft banner removed; last-write-wins autosave; account-bleed
   guard kept. Proof banner text 0 in studio DOM.
4. Store language: 9 Specials sync effect + studio onLangChange.
   Proof Stride EN dir=ltr, back AR dir=rtl.
5. Logo: uploader object-contain, frame auto/soft/circle persisted
   config→sanitize→orders-submit→live; wide logos expand ≤140px.
6. Clear canvas: modal + 3 checkboxes, snapshot restore (memory +
   localStorage), canvasCleared blocks category/product
   resurrection + live top-up, buy validation. Proof clear/restore.

## Parts 1–5 ledgers (audit vs live, patch gaps)
- Part 1 Visual: proportions 64/64 (20 templates × 393/1440/1920 +
  covers), studio sweep 42/42, consolidated script 22/22 across
  360/393/768/1440/1920. TPL-8: 22 responsive-prefix hits in 6
  storefront files (pre-existing shared chrome, not Specials).
- Part 2 Studio/modals/i18n: modal crash root cause React #300
  (hook below early return in OrderModal, fixed live 6519cd9);
  greps above; language proof in 6-fix #4.
- Part 3 Gemini/media: model gemini-flash-lite-latest +
  thinkingLevel minimal (least-thinking per model; 2.5-flash 404
  and thinkingBudget:0 400 on 3.x lite are documented, not set).
  Vision modes fixed client-side logo_dna/photo_to_product/
  match_inspiration. Live Gemini source/latency: PARTIAL — guest
  path is Turnstile fail-closed, no bypass attempted. Niche matrix
  17×153 and 200+ banks were proven in prior batches (2601/2601,
  4006 images); not re-run in this pass.
- Part 4 Portal/SSO/coupons: already live; affiliate SQL applied
  2026-12-23 (12 cols, RLS zero policies) — not re-applied.
  Financial proof from prior batch: 1250−10%=1125, 20%=225, net 900.
- Part 5 Infra/SEO/security: cache HIT proven live previously
  (sitemap+OG 7/8 HIT, Vary fix live); sketchorder.net NOT live,
  no 301/env flip. Post-push HIT re-proof owed.

## Scripts
verify-part1-visual-fortress.mjs, verify-part2-studio-modals-i18n.mjs,
verify-part3-gemini-media-60fps.mjs,
verify-part4-commerce-coupons-auth.mjs,
verify-sketchorder-master-100.mjs (consolidated harness).

## Owed / partial
Kareem iPhone: text tap, AI sheet, language flip, logo frame,
clear/restore. Gemini supervisor verdict pending at write time.
Authenticated portal/admin/partner checks remain Kareem's device.
