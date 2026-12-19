// Sketch Order — lazy niche copy/product banks (2026-12-19, Task A).
//
// src/data/niche-copy/<niche>.json (17 niches): 30 copy variants
// (ar + en hero/subtitle/eyebrow/cta) and 40 complete products
// (ar + en title/description/category, price, compare-at, sizes,
// colours) per niche. Each JSON is its own lazy chunk via
// import.meta.glob — a bank loads only when that niche's brand
// preview activates (registry.ensureNicheEngineLoaded(niche)), and
// merge paths read the loaded bank synchronously, falling back to
// the niche engine's built-in suggestion bank until it arrives.
// Gemini customization stays on the existing analyze-niche endpoint:
// its hero/description/products override these banks when present;
// the banks are the deterministic fallback, never a replacement.

export interface NicheCopyVariantText {
  heroTitle: string;
  subtitle: string;
  eyebrow: string;
  cta: string;
}

export interface NicheCopyVariant {
  id: string;
  ar: NicheCopyVariantText;
  en: NicheCopyVariantText;
}

export interface NicheCopyProduct {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  price: number;
  compareAtPrice?: number;
  categoryAr: string;
  categoryEn: string;
  sizes: string[];
  colors: { name: string; hex: string }[];
}

export interface NicheCopyBank {
  niche: string;
  version: number;
  categoriesAr: string[];
  categoriesEn: string[];
  variants: NicheCopyVariant[];
  products: NicheCopyProduct[];
}

// Guarded: rolldown-bundled verification scripts run under plain
// Node where import.meta.glob does not exist; there the engine
// bank fallback carries the merge (banks verified from disk).
const bankLoaders: Record<
  string,
  () => Promise<{ default: NicheCopyBank }>
> =
  typeof import.meta.glob === 'function'
    ? import.meta.glob<{ default: NicheCopyBank }>(
        '../data/niche-copy/*.json',
      )
    : {};

const loadedBanks = new Map<string, NicheCopyBank>();
const loadingBanks = new Map<string, Promise<NicheCopyBank | null>>();

/** Register an already-fetched bank (Node scan scripts preload all
 *  17 JSON banks from disk, mirroring the browser lazy load, so the
 *  matrix reflects real bank copy instead of the engine fallback).
 *  Returns the bank, or null when malformed. */
export function registerNicheCopyBank(
  niche: string,
  raw: unknown,
): NicheCopyBank | null {
  if (!niche || !raw || typeof raw !== 'object') return null;
  const bank = raw as Partial<NicheCopyBank>;
  if (
    !Array.isArray(bank.products) ||
    bank.products.length === 0 ||
    !Array.isArray(bank.variants) ||
    bank.variants.length === 0 ||
    !Array.isArray(bank.categoriesAr)
  ) {
    return null;
  }
  const normalized = bank as NicheCopyBank;
  loadedBanks.set(niche, normalized);
  return normalized;
}

/** Synchronous read for merge paths; null until the lazy chunk lands. */
export function getLoadedNicheCopyBank(
  niche: string | null | undefined,
): NicheCopyBank | null {
  if (!niche) return null;
  return loadedBanks.get(niche) ?? null;
}

/** Load (once) the copy bank for a niche. Unknown niche / chunk
 *  failure resolves null — callers fall back to the engine bank. */
export function ensureNicheCopyBankLoaded(
  niche: string | null | undefined,
): Promise<NicheCopyBank | null> {
  if (!niche) return Promise.resolve(null);
  const loaded = loadedBanks.get(niche);
  if (loaded) return Promise.resolve(loaded);
  const existing = loadingBanks.get(niche);
  if (existing) return existing;
  const loader = bankLoaders[`../data/niche-copy/${niche}.json`];
  if (!loader) return Promise.resolve(null);
  const promise = loader()
    .then((mod) => {
      const bank = mod.default;
      if (!bank || !Array.isArray(bank.products) || !Array.isArray(bank.variants)) {
        return null;
      }
      loadedBanks.set(niche, bank);
      return bank;
    })
    .catch(() => null)
    .finally(() => {
      loadingBanks.delete(niche);
    });
  loadingBanks.set(niche, promise);
  return promise;
}

/** Stable per-template seed (same FNV-1a family as the media engine)
 *  so neighbouring templates rotate to different variants/products. */
export function nicheCopySeed(seedSlug: string | null | undefined): number {
  const text = seedSlug || 'sketch-order';
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return Math.abs(hash);
}

/** Seeded copy variant for a template (30 per niche, ar + en). */
export function nicheCopyVariantFor(
  bank: NicheCopyBank,
  seedSlug: string | null | undefined,
): NicheCopyVariant {
  const index = nicheCopySeed(seedSlug) % bank.variants.length;
  return bank.variants[index] as NicheCopyVariant;
}

/** Seeded rotation of the 40 bank products (complete rows). */
export function nicheCopyProductsFor(
  bank: NicheCopyBank,
  seedSlug: string | null | undefined,
): NicheCopyProduct[] {
  const offset = nicheCopySeed(seedSlug) % bank.products.length;
  return [...bank.products.slice(offset), ...bank.products.slice(0, offset)];
}
