// Sketch Order — Phase 1.5 sanitize lookup (public store bundle).
// POST /api/sanitize-lookup { templateId, hashes, categories }
//
// The cross-template bleed guard (src/lib/storeSanitize.ts) is NOT an
// HTML sanitizer — there is no dangerouslySetInnerHTML anywhere; it
// drops another template's DEFAULT products/categories/hero lines/
// preview images/default names from a store config. It used to
// dynamic-import the whole hashed catalog index (~36KB gz) on every
// public store visit, awaited before the store row fetch.
//
// This handler holds the same generated index server-side
// (api/_lib/template-sanitize-index.ts, emitted by
// scripts/generate-template-lite.ts from the same object as the
// client index) and answers membership verdicts for ONE store's
// candidate hashes/categories only: the foreign subset per domain
// (product ids / product images / hero lines / preview images /
// default names / categories) plus the own template's entry, so the
// client builds a TemplateCatalogIndex that decides identically to
// the full-index one for everything it checked. Public, read-only,
// verdicts only — the underlying catalog defaults are public demo
// content and the hashes reveal nothing beyond membership.
// Owner/portal/admin/save/merge keep the full client index; the
// client falls back to it if this lookup fails.
import {
  isSameOrigin,
  parseBody,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';
import {
  TEMPLATE_SANITIZE_INDEX,
  type TemplateSanitizeEntry,
} from '../template-sanitize-index.ts';

export const MAX_LOOKUP_HASHES = 400;
export const MAX_LOOKUP_CATEGORIES = 200;
const HASH_RE = /^[0-9a-z]{6}$/;
const TEMPLATE_ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

export interface SanitizeLookupResult {
  /** Own template entry (cats/pi/pm/hero/preview/name/world/disp),
   *  or null for an unknown templateId — mirroring the client
   *  full-index build, where an unknown own template has empty own
   *  sets and everything else is foreign. */
  own: TemplateSanitizeEntry | null;
  foreign: {
    pi: string[];
    pm: string[];
    hero: string[];
    preview: string[];
    name: string[];
    categories: string[];
  };
}

interface ForeignSets {
  pi: Set<string>;
  pm: Set<string>;
  hero: Set<string>;
  preview: Set<string>;
  name: Set<string>;
  categories: Set<string>;
}

const splitHashes = (s: string | undefined): string[] =>
  s ? s.split(' ').filter(Boolean) : [];

// Foreign sets per template, built once per warm instance with the
// exact algorithm of templateCatalogIndex() in storeSanitize.ts:
// every other template's defaults minus anything the own template
// also has. Equivalence is probed for all 144 templates by
// scripts/sanitize-lookup-fixtures.mjs.
const foreignCache = new Map<string, ForeignSets>();

function foreignSetsFor(templateId: string): ForeignSets {
  const cached = foreignCache.get(templateId);
  if (cached) return cached;
  const own = TEMPLATE_SANITIZE_INDEX[templateId];
  const ownCategories = new Set(own?.cats ?? []);
  const ownPi = new Set(splitHashes(own?.pi));
  const ownPm = new Set(splitHashes(own?.pm));
  const ownHero = new Set(splitHashes(own?.hero));
  const ownPreview = new Set(own?.preview ? [own.preview] : []);
  const ownName = new Set(splitHashes(own?.name));
  const sets: ForeignSets = {
    pi: new Set(),
    pm: new Set(),
    hero: new Set(),
    preview: new Set(),
    name: new Set(),
    categories: new Set(),
  };
  for (const [id, entry] of Object.entries(TEMPLATE_SANITIZE_INDEX)) {
    if (id === templateId) continue;
    for (const c of entry.cats) {
      if (!ownCategories.has(c)) sets.categories.add(c);
    }
    for (const h of splitHashes(entry.pi)) if (!ownPi.has(h)) sets.pi.add(h);
    for (const h of splitHashes(entry.pm)) if (!ownPm.has(h)) sets.pm.add(h);
    for (const h of splitHashes(entry.hero)) {
      if (!ownHero.has(h)) sets.hero.add(h);
    }
    if (entry.preview && !ownPreview.has(entry.preview)) {
      sets.preview.add(entry.preview);
    }
    for (const h of splitHashes(entry.name)) {
      if (!ownName.has(h)) sets.name.add(h);
    }
  }
  foreignCache.set(templateId, sets);
  return sets;
}

/** Pure lookup core (also driven in-process by the fixtures probe).
 *  Inputs are assumed validated by the handler. */
export function sanitizeLookup(
  templateId: string,
  hashes: string[],
  categories: string[],
): SanitizeLookupResult {
  const sets = foreignSetsFor(templateId);
  const subset = (set: Set<string>): string[] =>
    hashes.filter((h) => set.has(h));
  return {
    own: TEMPLATE_SANITIZE_INDEX[templateId] ?? null,
    foreign: {
      pi: subset(sets.pi),
      pm: subset(sets.pm),
      hero: subset(sets.hero),
      preview: subset(sets.preview),
      name: subset(sets.name),
      categories: categories.filter((c) => sets.categories.has(c)),
    },
  };
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        errorCode: 'cross_origin',
        messageAr: 'طلب من مصدر غير مسموح.',
      });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({
        ok: false,
        errorCode: 'method_not_allowed',
        messageAr: 'طريقة الطلب مش مدعومة.',
      });
      return;
    }
    const body = parseBody(req);
    const templateId =
      typeof body?.templateId === 'string' ? body.templateId.trim() : '';
    const hashes = body?.hashes;
    const categories = body?.categories;
    const validHashes =
      Array.isArray(hashes) &&
      hashes.length <= MAX_LOOKUP_HASHES &&
      hashes.every((h) => typeof h === 'string' && HASH_RE.test(h));
    const validCategories =
      Array.isArray(categories) &&
      categories.length <= MAX_LOOKUP_CATEGORIES &&
      categories.every(
        (c) =>
          typeof c === 'string' &&
          c.length >= 1 &&
          c.length <= 80 &&
          // No control characters; category names are plain labels.
          !/[\u0000-\u001f\u007f]/.test(c),
      );
    if (!TEMPLATE_ID_RE.test(templateId) || !validHashes || !validCategories) {
      res.status(400).json({
        ok: false,
        errorCode: 'validation',
        messageAr: 'بيانات الطلب مش سليمة.',
      });
      return;
    }
    // One request per public store visit (a huge catalog may chunk
    // into a few); IP bucket only — an identity bucket keyed by
    // templateId would cap a popular template globally. Same shape
    // as the health handler's public limit.
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'sanitize-lookup',
        limit: 60,
        windowSec: 60,
      }))
    ) {
      return;
    }
    const result = sanitizeLookup(
      templateId,
      hashes as string[],
      categories as string[],
    );
    res.status(200).json({ ok: true, ...result });
  } catch (err) {
    safeApiError(err, res, { scope: 'sanitize-lookup', status: 502 });
  }
}
