// ---------------------------------------------------------------------------
// Lightweight catalog helpers (Task A code splitting, 2026-12-16).
//
// studioData.ts is the full 144-template catalog + every template's
// products/categories/taglines (~13.5k lines). Anything that only needs
// a pure helper or a constant must import it from HERE so the catalog
// chunk stays out of the entry / landing / store shells. studioData.ts
// re-exports these names, so existing `from './studioData'` imports
// keep working unchanged; new/light callers import this file directly.
//
// This module must NEVER import studioData.ts (or anything that does) —
// that would silently re-couple every light caller to the catalog.
// ---------------------------------------------------------------------------

import type { TemplateId } from '../types';

/** Studio draft localStorage key (see loadStudioDraft in studioData.ts). */
export const STUDIO_DRAFT_KEY = 'sketch_studio_draft_v1';

/** #12 (2026-12-06): THE canonical template display name — English only,
 *  ONE word, no parentheses, in every locale. Derived from nameEn
 *  ("Maskan — Modern Furniture" -> "Maskan", "Easy Mood — Joggers &
 *  Sweats" -> "EasyMood"). The Arabic meta.name stays in the data ONLY
 *  as a hidden search keyword — it is never displayed anywhere. Every
 *  render site must use this helper (or tplName, which calls it).
 *  Moved verbatim from studioData.ts (Task A). */
export const templateDisplayName = (nameEn: string): string => {
  const head = nameEn.split(' — ')[0] ?? nameEn;
  return head
    .split(/[\s-]+/)
    .filter((w) => w && w !== '&')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
};

// Clothing templates: every template whose category is 'fashion', plus
// apparel templates filed under another category (active-wear lives in
// 'sports'). The templates page groups all of them under one general
// "ملابس" (Clothing) filter chip. (Moved verbatim from studioData.ts;
// the meta parameter is structural so no catalog type import is needed.)
export const CLOTHING_EXTRA_TEMPLATE_IDS: TemplateId[] = ['active-wear'];
export const isClothingTemplate = (t: { id: TemplateId; category: string }): boolean =>
  t.category === 'fashion' || CLOTHING_EXTRA_TEMPLATE_IDS.includes(t.id);
