// 2026-12-23 dedup audit: removed sveltekit-commerce-vercel,
// nuxt-commerce-vercel, blazity-ecommerce-vercel — generic commerce
// clones sharing paradigm/palette with kept twin
// catalyst-bigcommerce-vercel. Specials untouched. Live-store
// reference check: no public store slug in sitemap uses them;
// DB-side verification flagged for parent (read-only).
import { readFileSync } from 'node:fs';
const idx = readFileSync('src/components/galleryIndexLite.ts', 'utf8');
const removed = ['sveltekit-commerce-vercel','nuxt-commerce-vercel','blazity-ecommerce-vercel'];
console.log('removed:', removed.join(', '), '-> twin catalyst-bigcommerce-vercel');
console.log('filter present:', idx.includes('REMOVED_TEMPLATE_FALLBACK'));
