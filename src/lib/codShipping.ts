// COD shipping fee (FLOW-41), moved verbatim from
// components/templateFeatures.ts in Phase 1.6 so the gallery card
// composition can price its demo checkout without importing the
// whole per-template features table. templateFeatures re-exports
// this for existing importers; behaviour is identical.
// Stage 1 K: QtyOption/qtyOptionTotal moved here for the same
// reason — CodQuickOrder is statically imported by the live
// store, and importing these two tiny helpers from
// templateFeatures dragged its whole per-template config chunk
// (~18.5 KB gz) into the store static closure.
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

// (k) COD quantity options (product-page quick-order)
export interface QtyOption {
  qty: number;
  /** Flat EGP saving on the whole qty (Frame 2-piece: save 250). */
  saveAmount?: number;
  /** Percent off the whole qty (Volt 2pc −20% / 3pc −30%). */
  percent?: number;
  /** Buy-2-get-3rd-half-price (Teko): total = unit × (qty − 0.5). */
  thirdHalf?: boolean;
  freeShip?: boolean;
}

/** Total for a qty option: qty × unit price, minus its saving. */
export function qtyOptionTotal(unitPrice: number, option: QtyOption): number {
  let total = unitPrice * option.qty;
  if (option.thirdHalf) total = Math.round(unitPrice * (option.qty - 0.5));
  else if (option.percent) total = Math.round(total * (1 - option.percent / 100));
  if (option.saveAmount) total -= option.saveAmount;
  return Math.max(0, total);
}
