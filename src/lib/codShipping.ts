// COD shipping fee (FLOW-41), moved verbatim from
// components/templateFeatures.ts in Phase 1.6 so the gallery card
// composition can price its demo checkout without importing the
// whole per-template features table. templateFeatures re-exports
// this for existing importers; behaviour is identical.
import type { MerchantStoreSettings } from '../types';
import { safeFiniteNonNeg } from './safe';
import { shippingFeeFor } from './merchantOs';

/**
 * COD shipping (FLOW-41): merchant/governorate fee from
 * shipping_rates_json (via merchantSettings) — NOT flat 50.
 * Falls back to the per-governorate default table inside
 * shippingFeeFor when the merchant set no override.
 */
export function codShipping(
  subtotal: number,
  freeShippingThreshold: number | undefined,
  freeShipIncluded = false,
  opts?: { governorate?: string; settings?: MerchantStoreSettings },
): number {
  const safeSubtotal = safeFiniteNonNeg(subtotal);
  if (safeSubtotal <= 0) return 0;
  if (freeShipIncluded) return 0;
  const threshold = freeShippingThreshold == null ? 0 : safeFiniteNonNeg(freeShippingThreshold);
  if (threshold > 0 && safeSubtotal >= threshold) return 0;
  return shippingFeeFor(opts?.settings, opts?.governorate ?? 'القاهرة', safeSubtotal, threshold || undefined);
}
