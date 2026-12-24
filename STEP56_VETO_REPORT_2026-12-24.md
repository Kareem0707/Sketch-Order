# STEP 5-6 — Pre-launch veto (2026-12-24) — LOCAL only

Not pushed, not deployed. Gemini: **NOT REVIEWED** (503 UNAVAILABLE, `gemini-3.8-flash --thinking high`, one attempt).

## Gates
- typecheck (`tsc -b` + app/api/scripts) ✅ | build ✅
- measure-store-step4: entry **88.3KB gz** (≤90), /store/nbt **208.2**, /store/kutla-studio **208.3** (≤210), catalog NONE in initial ✅
- verify:catalog **150 templates** PASS | privacy contract **38/38** (live probe skipped, no env)
- UX24 **24/24** (P0-5 detector updated for STEP4 TenantCartCheckout extraction) | dual-commerce harness **53/53**
- `scripts/scan-launch-step56.mjs` (new) **58/58** | template contrast audit PASS

## Before / after
| Item | Before | After |
|---|---|---|
| Empty-cart bottom bar | Only checkout-command-bar + floating pill said تصفح المنتجات; split island showed 0/total, editorial [00], Chrono/Trio docks said تأكيد الطلب | All 10 bottom-bar styles: cart entry = تصفح المنتجات/Browse products + scroll to products (centralized in BottomBarSystem); split/editorial/morphing labels fixed; Specials Trio/Chrono/Stride/Aether/Nexus/Monolith browse-when-empty; empty Special sheet + Inferno browse button. Atelier/Inferno have no bottom cart bar |
| Studio lang=en | Arabic chrome in panels, errors, picker, summary rail, AI drawer/vision, inline editor | Chrome translated across Studio + CopyTexts/RichText/Inline/SizeGuide/ProProductEditor/AI surfaces/AccessibleModal; preview strings via st() store language. Merchant/demo content (copy-field labels, AI-generated tone/tagline/draft) stays Arabic as content. Partial: Copilot AI reply body + action labels from server remain Arabic |
| Dark contrast | Inferno white/crimson 4.22, white/basil 3.39, white/45 4.47, placeholder /40 3.76 | Derived tokens (accentStrong/Ink, basilTokens/BASIL_TEXT), white/65, placeholder /65. Kutla SAND/BASALT 13.72, platform dark muted 7.37/6.65, ink 17.16, accent-ink 8.34 — all ≥4.5 |
| Chips 768/1366 | Store chips ~30px, studio preview 28px, scroll-only | min-h-11 everywhere named; wrap at md+ (768/1366), scroll below; gallery pills/arrows already 44 |
| xyz999 | Favorites empty state masked search empty state | Search EmptySearchState wins when query non-empty; xyz999 matches nothing |
| content-visibility | Whole gallery card article | Thumbnail stage only (`data-cover-thumbnail`), 1 CV hit in src |

## Files: ~39 (38 modified + 1 new scan script)
BottomBarSystem + 3 bar styles, 10 Specials, Trio/shared commerce, TenantLiveStore, TemplatesShowcasePage, templateCardComposition, FullPageStoreStudio, studio panels (3), SizeGuide, ProProductEditor, AI (4), AccessibleModal, layoutPresets, heroArchetypes, locales ar/en, platform.css, StickyBuyBar, audit-real-user-ux detector, new scan-launch-step56.mjs.

## SQL order (STEP5-6 adds no SQL)
1. `supabase/dual-commerce-hardening.sql` (after wave0 + final-closure pass A/B per its header)
2. `supabase/prelaunch-veto-lockdown.sql` LAST, before deploying the matching build (both redefine `get_public_store_by_slug`; privacy contract expects the veto DTO — verify order with Kareem before applying either)
Do not re-run older supabase/*.sql.

## Partials / owed
- Gemini NOT REVIEWED (503). iPhone + authenticated checks owed. dab51e8 deployment still unconfirmed (unchanged).
- Copilot AI reply/action labels Arabic in EN (server content); Vision AI-generated summary/tone/tagline Arabic content.
- Paradigm product-order bars (اطلب الآن) unchanged — they order a featured product, not an empty-cart confirm.
- Store bundle margin thin: 208.2-208.3/210.
