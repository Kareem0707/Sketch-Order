import type { TFunction } from './index';
import { templateDisplayName } from '../components/studioDataLite';
import { getTemplateOverride } from '../lib/templateOverrides';

/**
 * Localized display strings for template catalog entries.
 * Arabic meta lives in studioData.ts and stays the fallback: when a key is
 * missing from the active locale (and from ar), the Arabic value is used.
 * Client store content (storeName, store tagline, products) is NOT touched
 * here — only the catalog's own name / description / badge / tagline.
 *
 * #12 (2026-12-06) — template NAMES are the exception: they are English
 * only, ONE word, no parentheses, in EVERY locale (see
 * templateDisplayName in studioData.ts). tplName therefore ignores the
 * locale `templates.<id>.name` keys (they stay in the locale files as
 * dormant data so key counts stay in parity across locales — 1,116 keys
 * each — and Arabic names survive only as hidden search keywords via
 * meta.name, matched explicitly by the showcase search). Never render
 * meta.name or a locale name key as a template name.
 */
function pick(t: TFunction, key: string, fallback: string): string {
  const v = t(key);
  // M1: t() returns '' for a missing key (never the raw dot-key);
  // the v === key arm stays for any legacy t implementation.
  return v === '' || v === key ? fallback : v;
}

export interface TemplateMetaLike {
  id: string;
  name: string;
  nameEn?: string;
  description: string;
  categoryBadge: string;
  tagline?: string;
}

/** #12: the displayed template name is ALWAYS the one-word English
 *  display name from nameEn — in every locale, never the Arabic
 *  meta.name and never the locale `templates.<id>.name` key. The id
 *  fallback only fires for a meta without nameEn (no catalog template
 *  lacks one); it stays English-only rather than falling back to Arabic. */
// M6: a published Master Template Editor override beats locale keys —
// the admin's English name / Arabic tagline, description and badge are
// the live catalog copy until reset. Names stay English one-word.
export const tplName = (meta: TemplateMetaLike, _t: TFunction): string =>
  getTemplateOverride(meta.id)?.layoutConfig?.displayNameEn ??
  (meta.nameEn ? templateDisplayName(meta.nameEn) : meta.id);

export const tplDescription = (meta: TemplateMetaLike, t: TFunction): string =>
  getTemplateOverride(meta.id)?.layoutConfig?.descriptionAr ??
  pick(t, `templates.${meta.id}.description`, meta.description);

export const tplBadge = (meta: TemplateMetaLike, t: TFunction): string => {
  const override = getTemplateOverride(meta.id);
  return (
    override?.layoutConfig?.categoryBadgeAr ??
    override?.customNicheAr ??
    pick(t, `templates.${meta.id}.badge`, meta.categoryBadge)
  );
};

export const tplTagline = (meta: TemplateMetaLike, t: TFunction): string =>
  getTemplateOverride(meta.id)?.layoutConfig?.taglineAr ??
  pick(t, `templates.${meta.id}.tagline`, meta.tagline ?? meta.description);

/** Localized mockup preview strings (template demo content). */
export interface MockupUiLike {
  headline: string;
  subhead: string;
  category1: string;
  category2: string;
  category3: string;
  item1Name: string;
  item2Name: string;
  heroTag: string;
}

export function localizeMockupUi<T extends MockupUiLike>(id: string, ui: T, t: TFunction): T {
  const fields: (keyof MockupUiLike)[] = [
    'headline', 'subhead', 'category1', 'category2', 'category3',
    'item1Name', 'item2Name', 'heroTag',
  ];
  const out = { ...ui };
  for (const f of fields) {
    const key = `mockup.${id}.${f === 'category1' ? 'cat1' : f === 'category2' ? 'cat2' : f === 'category3' ? 'cat3' : f === 'item1Name' ? 'item1' : f === 'item2Name' ? 'item2' : f}`;
    out[f] = pick(t, key, ui[f]) as T[keyof MockupUiLike];
  }
  return out;
}

/** Localized blog article card strings (title / excerpt / category / read time).
 *  The full article body stays in Arabic by design. */
export interface BlogArticleLike {
  id: string;
  title: string;
  excerpt: string;
  categoryLabel: string;
  readTime: string;
}

/** Localized color-scheme preset names/hints (Studio picker). */
export interface ColorSchemeLike {
  id: string;
  name: string;
  hint: string;
}

export const colorSchemeName = (s: ColorSchemeLike, t: TFunction): string =>
  pick(t, `colors.${s.id}.name`, s.name);

export const colorSchemeHint = (s: ColorSchemeLike, t: TFunction): string =>
  pick(t, `colors.${s.id}.hint`, s.hint);

export function localizeBlogArticle<T extends BlogArticleLike>(a: T, t: TFunction): T {
  return {
    ...a,
    title: pick(t, `blog.article.${a.id}.title`, a.title),
    excerpt: pick(t, `blog.article.${a.id}.excerpt`, a.excerpt),
    categoryLabel: pick(t, `blog.article.${a.id}.categoryLabel`, a.categoryLabel),
    readTime: pick(t, `blog.article.${a.id}.readTime`, a.readTime),
  };
}
