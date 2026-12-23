// Removed 2026-12-23 (Kareem: 153 -> 150). Three generic commerce
// clones, near-identical paradigm/palette to the kept twin
// catalyst-bigcommerce-vercel. Legacy drafts/bookmarks/stores on a
// removed id resolve to the twin instead of crashing.
export const REMOVED_TEMPLATE_FALLBACK: Readonly<Record<string, string>> = {
  'sveltekit-commerce-vercel': 'catalyst-bigcommerce-vercel',
  'nuxt-commerce-vercel': 'catalyst-bigcommerce-vercel',
  'blazity-ecommerce-vercel': 'catalyst-bigcommerce-vercel',
};
export const resolveTemplateId = (id: string): string =>
  REMOVED_TEMPLATE_FALLBACK[id] ?? id;
