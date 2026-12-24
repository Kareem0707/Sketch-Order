// ---------------------------------------------------------------------------
// Template lookup by slug (Phase 5 Module 5B — #/demo/:templateSlug +
// #/store/:slug template fallback).
//
// Templates have no dedicated `slug` field: the id IS the slug
// ('sketch-order', 'kaira-fashion'). A lookup accepts the id, the English
// display-name slug ('sketch'), or the id minus a trailing '-order',
// case-insensitive, normalizing spaces/underscores/hyphens — so
// 'SKETCH-ORDER', 'sketch order' and 'sketch' all resolve to Sketch.
//
// FIX3: catalog-free. The old implementation imported STUDIO_TEMPLATES
// from studioData, so every /store/:slug DB miss (and every demo link)
// downloaded catalog + catalogProfiles (~160KB gz) just to map a slug
// to a template. Now the generated slug index (150 id|displaySlug
// pairs, ~2KB) resolves the id and ONLY the matched template's
// galleryLite module (meta + exact products/categories/niche/tagline)
// loads — per-template lazy, same data templateCardTheme resolved
// from the catalog maps (verify-gallery-lite probe).
// ---------------------------------------------------------------------------

import { TEMPLATE_SLUG_INDEX } from '../components/templateSlugLite';
import {
  loadGalleryCardData,
  type GalleryCardData,
} from '../components/galleryLite';

/** Lowercase, trim, spaces/underscores -> hyphens, collapse repeats. */
export function normalizeTemplateSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Template id for a slug, or undefined. Same keys as the old
 *  catalog lookup: id, id minus '-order', display-name slug.
 *  First match in catalog order wins (duplicate display slugs). */
export function findTemplateIdBySlug(
  raw: string | null | undefined,
): string | undefined {
  if (!raw) return undefined;
  const needle = normalizeTemplateSlug(raw);
  if (!needle) return undefined;
  for (const entry of TEMPLATE_SLUG_INDEX) {
    const sep = entry.indexOf('|');
    const id = entry.slice(0, sep);
    const displaySlug = entry.slice(sep + 1);
    if (
      needle === id ||
      needle === displaySlug ||
      needle === id.replace(/-order$/, '')
    ) {
      return id;
    }
  }
  return undefined;
}

/** Resolve a slug to the template's per-template lite data
 *  (meta + card data), or null for an unknown slug. */
export async function loadTemplateBySlug(
  raw: string | null | undefined,
): Promise<GalleryCardData | null> {
  const id = findTemplateIdBySlug(raw);
  if (!id) return null;
  return loadGalleryCardData(id);
}
