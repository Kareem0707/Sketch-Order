// Global Uniqueness Contract auditor (Module 8, 2026-12-12).
//
// Contract: NO image (hero/previewImage or product) may appear in more
// than ONE template, and no two products within a template may share
// an image. Comparison is by CANONICAL PHOTO IDENTITY (Unsplash
// photo id / Pexels photo id / Wikimedia file name, query params
// stripped) — re-serving the same photo at a different width/crop
// still counts as a duplicate and is caught here.
//
// Data path is the REAL one: STUDIO_TEMPLATES[].previewImage (hero)
// + DEFAULT_PRODUCTS_MAP[id] (explicit products topped up from the
// niche pools via productsForTemplate(templateId, niche, explicit)).
// Do NOT probe with productsForTemplate(id) alone — the 1-arg form
// returns only the general pool (known probe trap).
//
// Run (rolldown bundles the TS entry; no esbuild in this repo):
//   node_modules/.bin/rolldown scripts/verify-unique-images.ts -o /tmp/verify-unique-images.mjs
//   node /tmp/verify-unique-images.mjs [--json <path>] [--quiet]
//
// Exit code 0 + "0 cross-template duplicate URLs" on pass; exit 1 and
// the exact collisions (template, slot, photo id) otherwise.

import { writeFileSync } from 'node:fs';
import {
  STUDIO_TEMPLATES,
  DEFAULT_PRODUCTS_MAP,
  templateDisplayName,
} from '../src/components/studioData';

/** Canonical photo identity for an image URL, params stripped. */
export function canonicalPhotoId(url: string): string {
  if (!url) return '(empty)';
  const unsplash = url.match(/images\.unsplash\.com\/(photo-[\w-]+)/);
  if (unsplash) return `unsplash:${unsplash[1]}`;
  const pexels = url.match(/images\.pexels\.com\/photos\/(\d+)/);
  if (pexels) return `pexels:${pexels[1]}`;
  const wiki = url.match(/upload\.wikimedia\.org\/[^?#]*\/([^/?#]+?)(?:\/\d+px-[^/?#]+)?(?:[?#]|$)/);
  if (wiki) return `wikimedia:${decodeURIComponent(wiki[1])}`;
  const thumb = url.match(/thumb\.wikimedia\.org\/[^?#]*\/([^/?#]+?)\/\d+px-/);
  if (thumb) return `wikimedia:${decodeURIComponent(thumb[1])}`;
  // Fallback: origin + path, no query — param variation still collides.
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url.split(/[?#]/)[0];
  }
}

interface Slot {
  template: string;
  slot: string; // 'hero' | 'product[<i>] <id>'
  name?: string;
  photoId: string;
  url: string;
}

const slots: Slot[] = [];
const perTemplate: Record<
  string,
  { products: number; offers: number; poolProducts: number; explicitProducts: number }
> = {};

for (const meta of STUDIO_TEMPLATES) {
  slots.push({
    template: meta.id,
    slot: 'hero',
    photoId: canonicalPhotoId(meta.previewImage),
    url: meta.previewImage,
  });
  const prods = DEFAULT_PRODUCTS_MAP[meta.id] ?? [];
  let offers = 0;
  let pool = 0;
  prods.forEach((p, i) => {
    if (p.originalPrice != null && p.originalPrice > p.price) offers++;
    if (p.id.includes('-pool-')) pool++;
    slots.push({
      template: meta.id,
      slot: `product[${i}] ${p.id}`,
      name: p.name,
      photoId: canonicalPhotoId(p.imageUrl),
      url: p.imageUrl,
    });
  });
  perTemplate[meta.id] = {
    products: prods.length,
    offers,
    poolProducts: pool,
    explicitProducts: prods.length - pool,
  };
}

// Group every slot by canonical photo id.
const byPhoto = new Map<string, Slot[]>();
for (const s of slots) {
  const arr = byPhoto.get(s.photoId) ?? [];
  arr.push(s);
  byPhoto.set(s.photoId, arr);
}

const crossTemplate: { photoId: string; uses: Slot[] }[] = [];
const withinTemplate: { photoId: string; uses: Slot[] }[] = [];
for (const [photoId, uses] of byPhoto) {
  const templates = new Set(uses.map((u) => u.template));
  if (templates.size > 1) crossTemplate.push({ photoId, uses });
  else if (uses.length > 1) withinTemplate.push({ photoId, uses });
}
crossTemplate.sort((a, b) => b.uses.length - a.uses.length);
withinTemplate.sort((a, b) => b.uses.length - a.uses.length);

const heroSlots = slots.filter((s) => s.slot === 'hero');
const heroPhotoIds = new Set(heroSlots.map((s) => s.photoId));
const heroCollisions = crossTemplate.filter((c) =>
  c.uses.some((u) => u.slot === 'hero'),
);
const duplicatedSlots = crossTemplate.reduce((n, c) => n + c.uses.length, 0);
const excessUses = crossTemplate.reduce(
  (n, c) => n + (c.uses.length - 1),
  0,
);

const names = STUDIO_TEMPLATES.map((t) => templateDisplayName(t.nameEn));
const summary = {
  templates: STUDIO_TEMPLATES.length,
  totalSlots: slots.length,
  heroSlots: heroSlots.length,
  distinctHeroPhotos: heroPhotoIds.size,
  productSlots: slots.length - heroSlots.length,
  distinctPhotosOverall: byPhoto.size,
  crossTemplateDuplicatePhotos: crossTemplate.length,
  slotsInCrossTemplateDuplicates: duplicatedSlots,
  excessDuplicateUses: excessUses,
  heroInvolvedCollisions: heroCollisions.length,
  withinTemplateDuplicatePhotos: withinTemplate.length,
  productsPerTemplate: {
    min: Math.min(...Object.values(perTemplate).map((v) => v.products)),
    max: Math.max(...Object.values(perTemplate).map((v) => v.products)),
  },
  minOffers: Math.min(...Object.values(perTemplate).map((v) => v.offers)),
  templatesUnder5Offers: Object.entries(perTemplate)
    .filter(([, v]) => v.offers < 5)
    .map(([id]) => id),
  templatesNot20Products: Object.entries(perTemplate)
    .filter(([, v]) => v.products !== 20)
    .map(([id, v]) => `${id}:${v.products}`),
  uniqueDisplayNames: new Set(names).size,
  poolProductSlots: Object.values(perTemplate).reduce(
    (n, v) => n + v.poolProducts,
    0,
  ),
  explicitProductSlots: Object.values(perTemplate).reduce(
    (n, v) => n + v.explicitProducts,
    0,
  ),
};

const args = process.argv.slice(2);
const jsonIdx = args.indexOf('--json');
if (jsonIdx >= 0 && args[jsonIdx + 1]) {
  writeFileSync(
    args[jsonIdx + 1],
    JSON.stringify({ summary, perTemplate, crossTemplate, withinTemplate }, null, 2),
  );
}

if (!args.includes('--quiet')) {
  console.log(JSON.stringify(summary, null, 2));
  if (crossTemplate.length === 0 && withinTemplate.length === 0) {
    console.log('0 cross-template duplicate URLs');
  } else {
    console.log(
      `\n${crossTemplate.length} cross-template duplicate photos ` +
        `(${duplicatedSlots} slots, ${excessUses} excess uses), ` +
        `${withinTemplate.length} within-template duplicate photos:`,
    );
    for (const c of [...crossTemplate, ...withinTemplate]) {
      console.log(`\n${c.photoId} ×${c.uses.length}`);
      for (const u of c.uses) {
        console.log(`  ${u.template} :: ${u.slot}${u.name ? ` :: ${u.name}` : ''}`);
      }
    }
  }
} else if (crossTemplate.length === 0 && withinTemplate.length === 0) {
  console.log('0 cross-template duplicate URLs');
}

process.exit(crossTemplate.length === 0 && withinTemplate.length === 0 ? 0 : 1);
