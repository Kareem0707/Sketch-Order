// LIFE-3/4 (Pass B, 2026-12-16): cart persisted PER STORE SLUG +
// price-change notice on restore.
//
// Before this the cart lived only in component state: a refresh, an
// accidental back, or switching stores lost it, and — worse for
// prepaid — a cart built at yesterday's prices silently repriced at
// checkout (server reprices authoritatively) after the shopper had
// already transferred the old total. Now:
//  - the cart is saved under sketch_cart_v1:<slug> (never shared
//    across stores; a slug change can never leak lines),
//  - on restore, lines are revalidated against the CURRENT catalog:
//    removed/hidden products drop out, quantities clamp, and every
//    price that moved is reported so the UI can show
//    «الأسعار اتحدثت» BEFORE payment, with old -> new per line.
// Only shopper-safe fields persist (id/qty/variant + the price/name
// snapshot needed for the notice) — never costPrice or merchant data.
import type { CartItem, CustomProduct } from '../types';
import { safeJsonParse, safeLocalSet } from './safe';

export const CART_KEY_PREFIX = 'sketch_cart:';
const CART_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LINES = 100;

export interface PersistedCartLine {
  id: string;
  name: string;
  price: number;
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
  imageUrl?: string;
}

export interface PriceChange {
  id: string;
  name: string;
  oldPrice: number;
  newPrice: number;
}

export interface RestoredCart {
  items: CartItem[];
  priceChanges: PriceChange[];
  /** Lines dropped because the product left the catalog / hid. */
  droppedNames: string[];
}

const keyFor = (scope: string): string => {
  const [slug, ...epochParts] = scope.trim().toLowerCase().split(':');
  const epoch = epochParts.join(':') || '1';
  return `${CART_KEY_PREFIX}${slug}:e${epoch}`;
};

export function saveCartForSlug(slug: string, cart: CartItem[]): void {
  if (!slug.trim()) return;
  try {
    if (cart.length === 0) {
      localStorage.removeItem(keyFor(slug));
      return;
    }
    const lines: PersistedCartLine[] = cart.slice(0, MAX_LINES).map((item) => ({
      id: item.id,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      selectedSize: item.selectedSize,
      selectedColor: item.selectedColor,
      imageUrl: item.imageUrl,
    }));
    safeLocalSet(
      keyFor(slug),
      JSON.stringify({ v: 1, savedAt: Date.now(), lines }),
    );
  } catch {
    // Storage full/blocked: cart stays in memory, never crash.
  }
}

export function clearCartForSlug(slug: string): void {
  try {
    localStorage.removeItem(keyFor(slug));
  } catch {
    // ignore
  }
}

/**
 * Restore + revalidate a slug's cart against the current catalog.
 * Restored lines carry the CURRENT product (price included) so the
 * displayed total is the total the server will charge; priceChanges
 * names every line whose snapshot price moved.
 */
export function restoreCartForSlug(
  slug: string,
  products: CustomProduct[],
  now: number = Date.now(),
): RestoredCart {
  const empty: RestoredCart = { items: [], priceChanges: [], droppedNames: [] };
  if (!slug.trim() || products.length === 0) return empty;
  let parsed: { savedAt?: unknown; lines?: unknown } | null = null;
  try {
    const raw = localStorage.getItem(keyFor(slug));
    if (!raw) return empty;
    parsed = safeJsonParse<{ savedAt?: unknown; lines?: unknown } | null>(raw, null);
  } catch {
    return empty;
  }
  if (!parsed || !Array.isArray(parsed.lines)) return empty;
  const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0;
  if (!savedAt || now - savedAt > CART_TTL_MS) {
    clearCartForSlug(slug);
    return empty;
  }
  const byId = new Map(products.map((p) => [p.id, p]));
  const items: CartItem[] = [];
  const priceChanges: PriceChange[] = [];
  const droppedNames: string[] = [];
  for (const rawLine of parsed.lines.slice(0, MAX_LINES)) {
    const line = rawLine as Partial<PersistedCartLine> | null;
    if (!line || typeof line.id !== 'string') continue;
    const product = byId.get(line.id);
    const qty = Math.max(1, Math.min(999, Math.floor(Number(line.quantity) || 1)));
    if (!product || product.visible === false) {
      if (typeof line.name === 'string' && line.name) droppedNames.push(line.name);
      continue;
    }
    const oldPrice = Number(line.price);
    if (Number.isFinite(oldPrice) && oldPrice !== product.price) {
      priceChanges.push({
        id: product.id,
        name: product.name,
        oldPrice,
        newPrice: product.price,
      });
    }
    items.push({
      ...product,
      quantity: qty,
      selectedSize:
        typeof line.selectedSize === 'string' ? line.selectedSize : undefined,
      selectedColor:
        typeof line.selectedColor === 'string' ? line.selectedColor : undefined,
    });
  }
  return { items, priceChanges, droppedNames };
}
