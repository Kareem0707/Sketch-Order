import { variantPolicyFor } from '../../utils/variantPolicy';

export interface ProductCtaProduct { name?: string|null; category?: string|null; sizes?: readonly string[]|null; colors?: readonly unknown[]|null; colorVariants?: readonly unknown[]|null; }
export function productRequiresVariantSelection(p: ProductCtaProduct): boolean {
  return variantPolicyFor(p).showSelector || (p.colorVariants?.length ?? 0) > 1 || (p.colors?.length ?? 0) > 1;
}
export function getProductCardCtaLabel(p: ProductCtaProduct, lang: 'ar'|'en'): string {
  return productRequiresVariantSelection(p) ? (lang === 'en' ? 'Select Size' : 'اختر المقاس وأضف') : (lang === 'en' ? 'Quick Add' : 'إضافة سريعة');
}
