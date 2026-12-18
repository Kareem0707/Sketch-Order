// Tiny brand-preview snapshot registry (2026-12-19). The full state
// engine lives in context/GlobalBrandPreviewContext (templates/home/
// studio chunks); templateCardComposition — which rides in the store
// chunk closure — imports ONLY this registry, so a bought store pays
// ~0 for the preview feature. The context publishes every snapshot
// here; composition reads/subscribes synchronously.
import type {
  BrandPreviewSnapshot,
  GlobalBrandPreviewData,
} from '../context/GlobalBrandPreviewContext';
import type { CustomProduct } from '../types';

const EMPTY: BrandPreviewSnapshot = {
  data: { productMergeMode: 'prepend', updatedAt: 0 },
  paused: false,
  revision: 0,
  urls: { products: {} },
};

let snapshot: BrandPreviewSnapshot = EMPTY;
const listeners = new Set<() => void>();

export function publishBrandPreview(next: BrandPreviewSnapshot): void {
  snapshot = next;
  listeners.forEach((cb) => cb());
}

export function getBrandPreviewSnapshotLite(): BrandPreviewSnapshot {
  return snapshot;
}

export function subscribeBrandPreviewLite(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function isBrandPreviewActiveLite(
  snap: BrandPreviewSnapshot | null | undefined = snapshot,
): boolean {
  if (!snap || snap.paused) return false;
  const d = snap.data;
  return Boolean(
    d.storeName?.trim() || d.heroTitle?.trim() || d.description?.trim() ||
    d.announcementBar?.trim() || d.accentColor?.trim() || d.fontFamily?.trim() ||
    d.whatsappPhone?.trim() || d.locationText?.trim() || d.workingHours?.trim() ||
    snap.urls.logo || snap.urls.hero || snap.urls.secondary ||
    (d.categories && d.categories.length > 0) ||
    (d.products && d.products.some((p) => p.title.trim())),
  );
}

/** Merchant products first (prepend) or only (only_mine); missing
 *  image/category inherit from the template product at that slot. */
export function mergePreviewProductsLite(
  templateProducts: CustomProduct[],
  preview: GlobalBrandPreviewData,
  productUrls: Record<string, string>,
  fallbackImage: string,
): CustomProduct[] {
  const mine = (preview.products ?? []).filter((p) => p.title.trim()).slice(0, 12);
  if (mine.length === 0) return templateProducts;
  const mapped: CustomProduct[] = mine.map((p, i) => {
    const inherit = templateProducts[i % Math.max(1, templateProducts.length)];
    return {
      id: `brand-preview-${p.id}`,
      name: p.title.trim(),
      price: p.price,
      originalPrice:
        p.compareAtPrice && p.compareAtPrice > p.price ? p.compareAtPrice : undefined,
      category: p.category?.trim() || inherit?.category || preview.categories?.[0] || 'عام',
      description: p.description,
      imageUrl: productUrls[p.id] || inherit?.imageUrl || fallbackImage,
      sizes: ['M', 'L', 'XL'],
    };
  });
  return preview.productMergeMode === 'only_mine'
    ? mapped
    : [...mapped, ...templateProducts];
}
