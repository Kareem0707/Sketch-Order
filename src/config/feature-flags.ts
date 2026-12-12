// Feature flags (Fix 5, 2026-12-12).
//
// ENABLE_PRO_TIER — catalog Pro tier display/gating only.
// When false (Kareem's call, 2026-12-12): no "برو Pro" badge, lock,
// filter pill, or paywall/upgrade surface anywhere (home gallery,
// #/templates, live-preview modal, Studio); every template is open
// cleanly (جديد > مجاني). Tier DATA stays intact (PRO_TEMPLATE_IDS in
// templateCardComposition.tsx) so flipping this back to true restores
// the Pro distinction (جديد > Pro > مجاني) with no data change.
// Note: this flag does NOT touch the merchant pricing plans
// (standard/pro/custom in PricingPackages / OrderModal / portal
// analytics gating) — those are package specs, not template tiers.
export const FEATURE_FLAGS = { ENABLE_PRO_TIER: false } as const;
