// Egypt's 27 governorates + sensible default shipping fees (EGP).
// Single source for the merchant portal settings grid and the live
// checkout picker, so a fee the merchant edits is the fee the customer
// is charged. Merchants override per governorate in
// storeConfig.merchantSettings.shippingFees; an empty field falls back
// to the default below (never to a flat fee for a far governorate).

export const EGYPT_GOVERNORATES = [
  'القاهرة',
  'الجيزة',
  'القليوبية',
  'الإسكندرية',
  'البحيرة',
  'مطروح',
  'الغربية',
  'المنوفية',
  'الدقهلية',
  'كفر الشيخ',
  'دمياط',
  'بورسعيد',
  'الإسماعيلية',
  'السويس',
  'الشرقية',
  'شمال سيناء',
  'جنوب سيناء',
  'الفيوم',
  'بني سويف',
  'المنيا',
  'أسيوط',
  'سوهاج',
  'قنا',
  'الأقصر',
  'أسوان',
  'البحر الأحمر',
  'الوادي الجديد',
] as const;

export type EgyptGovernorate = (typeof EGYPT_GOVERNORATES)[number];

/** Default fee per governorate (EGP): Greater Cairo cheapest, Delta /
 *  Canal mid, Upper Egypt higher, border governorates highest. */
export const DEFAULT_GOVERNORATE_SHIPPING_FEES: Record<EgyptGovernorate, number> = {
  'القاهرة': 50,
  'الجيزة': 50,
  'القليوبية': 60,
  'الإسكندرية': 65,
  'البحيرة': 70,
  'مطروح': 110,
  'الغربية': 70,
  'المنوفية': 65,
  'الدقهلية': 70,
  'كفر الشيخ': 75,
  'دمياط': 75,
  'بورسعيد': 75,
  'الإسماعيلية': 70,
  'السويس': 70,
  'الشرقية': 65,
  'شمال سيناء': 120,
  'جنوب سيناء': 120,
  'الفيوم': 70,
  'بني سويف': 75,
  'المنيا': 85,
  'أسيوط': 90,
  'سوهاج': 95,
  'قنا': 100,
  'الأقصر': 105,
  'أسوان': 110,
  'البحر الأحمر': 120,
  'الوادي الجديد': 130,
};

/** Legacy checkout chips named cities, not governorates. Map them so
 *  old orders / saved settings still resolve to the right fee. */
const GOVERNORATE_ALIASES: Record<string, EgyptGovernorate> = {
  'المنصورة': 'الدقهلية',
  'طنطا': 'الغربية',
  'القاهرة والجيزة': 'القاهرة',
};

export function normalizeGovernorate(name: string): string {
  const trimmed = (name ?? '').trim();
  return GOVERNORATE_ALIASES[trimmed] ?? trimmed;
}

export function defaultShippingFeeFor(governorate: string): number | undefined {
  const key = normalizeGovernorate(governorate) as EgyptGovernorate;
  return DEFAULT_GOVERNORATE_SHIPPING_FEES[key];
}

/** Keep only real governorates with a sane fee. Legacy city keys
 *  (المنصورة / طنطا / القاهرة والجيزة) fold into their governorate;
 *  an explicit governorate fee always wins over a folded alias. */
export function sanitizeShippingFees(
  raw: Record<string, unknown> | null | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  const known = new Set<string>(EGYPT_GOVERNORATES);
  // Aliases first so a canonical entry overwrites them below.
  const entries = Object.entries(raw).sort(([a], [b]) =>
    Number(known.has(a)) - Number(known.has(b)),
  );
  for (const [key, value] of entries) {
    const gov = normalizeGovernorate(key);
    if (!known.has(gov)) continue;
    const fee = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(fee) || fee < 0) continue;
    out[gov] = Math.round(fee);
  }
  return out;
}

export interface ShippingFeeSettings {
  shippingFees?: Record<string, number>;
  shippingFeeDefault?: number;
  freeShippingThreshold?: number;
}

/** The one checkout-fee rule: free-shipping threshold, then the
 *  merchant's per-governorate fee, then their flat default, then
 *  the governorate default. Empty subtotal ships for 0. */
export function resolveShippingFee(
  settings: ShippingFeeSettings | null | undefined,
  governorate: string,
  subtotal = 1,
): number {
  if (subtotal <= 0) return 0;
  const threshold = settings?.freeShippingThreshold;
  if (typeof threshold === 'number' && threshold > 0 && subtotal >= threshold) return 0;
  const fees = sanitizeShippingFees(settings?.shippingFees);
  const per = fees[normalizeGovernorate(governorate)];
  if (typeof per === 'number') return per;
  const def = settings?.shippingFeeDefault;
  if (typeof def === 'number' && Number.isFinite(def) && def >= 0) return Math.round(def);
  return defaultShippingFeeFor(governorate) ?? 50;
}
