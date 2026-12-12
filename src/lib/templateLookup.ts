// ---------------------------------------------------------------------------
// Template lookup by slug (Phase 5 Module 5B — #/demo/:templateSlug +
// #/store/:slug template fallback).
//
// Templates have no dedicated `slug` field: the id IS the slug
// ('sketch-order', 'kaira-fashion'). A lookup accepts the id, the English
// display-name slug ('sketch'), or the id minus a trailing '-order',
// case-insensitive, normalizing spaces/underscores/hyphens — so
// 'SKETCH-ORDER', 'sketch order' and 'sketch' all resolve to Sketch.
// ---------------------------------------------------------------------------

import {
  STUDIO_TEMPLATES,
  templateDisplayName,
  type StudioTemplateMeta,
} from '../components/studioData';

/** Lowercase, trim, spaces/underscores -> hyphens, collapse repeats. */
export function normalizeTemplateSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Every key a template answers to: id, id minus '-order', display-name slug. */
function templateSlugKeys(t: StudioTemplateMeta): string[] {
  const keys = [normalizeTemplateSlug(t.id)];
  // 'sketch-order' <-> 'sketch': the only '-order' id in the catalog.
  const withoutOrder = t.id.replace(/-order$/, '');
  if (withoutOrder !== t.id) keys.push(normalizeTemplateSlug(withoutOrder));
  // English display-name slug: 'Sketch — Website Templates…' -> 'sketch'.
  keys.push(normalizeTemplateSlug(templateDisplayName(t.nameEn)));
  return keys;
}

/** Find a template by slug OR id (see above). Undefined when nothing matches. */
export function findTemplateBySlug(
  raw: string | null | undefined,
): StudioTemplateMeta | undefined {
  if (!raw) return undefined;
  const needle = normalizeTemplateSlug(raw);
  if (!needle) return undefined;
  return STUDIO_TEMPLATES.find((t) => templateSlugKeys(t).includes(needle));
}
