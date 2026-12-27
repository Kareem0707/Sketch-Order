// Merchant payment gateways (2026-12-15, Module 2).
//
// Single source of truth for a merchant's OWN payment methods — the
// numbers shoppers transfer to inside #/store/:slug. These are NEVER
// platform numbers. Persisted in tenant_stores.payment_settings_json
// (supabase/merchant-payments-migration.sql) and mirrored into
// store_config.paymentSettings so checkout works before that SQL runs
// (read: column first, config fallback — see storePersistence).
//
// Legacy shape (merchantSettings.payments: booleans + numbers, flat
// -5% prepaid) migrates forward through paymentSettingsFromLegacy so
// existing Pro stores keep exactly the methods/numbers they set.

import { checkPaymentUrl, safePaymentUrl } from '../utils/payment-url-guard';

export type OnlineGatewayProvider = 'paymob' | 'kashier' | 'fawry' | 'custom_link';
export type AcceptedCard = 'visa' | 'mastercard' | 'meeza' | 'apple_pay';

export interface MerchantPaymentSettings {
  cod: {
    enabled: boolean;
    extraFeeEgp: number;
    noteAr?: string;
  };
  instapay: {
    enabled: boolean;
    accountValue: string;
    accountName?: string;
    paymentLink?: string;
    requireReceipt: boolean;
    discountPct?: number;
  };
  vodafoneCash: {
    enabled: boolean;
    walletNumber: string;
    requireReceipt: boolean;
    discountPct?: number;
  };
  onlineGateway: {
    enabled: boolean;
    provider: OnlineGatewayProvider;
    checkoutUrl?: string;
    publicKeyOrMerchantId?: string;
    acceptedCards: AcceptedCard[];
  };
}

/** Payment-perks marquee copy bound to the merchant's ENABLED methods
 *  only (Batch A): a COD-only store must never advertise InstaPay /
 *  Vodafone Cash / a prepaid discount it does not offer. The discount
 *  segment uses the merchant's own configured pct (max of enabled
 *  prepaid methods), never a hardcoded 5%. */
export function paymentPerksMarqueeText(settings: MerchantPaymentSettings): string {
  const parts: string[] = [];
  if (settings.cod.enabled) parts.push('الدفع عند الاستلام');
  parts.push('شحن لجميع المحافظات');
  const prepaid: string[] = [];
  if (settings.instapay.enabled) prepaid.push('إنستاباي');
  if (settings.vodafoneCash.enabled) prepaid.push('فودافون كاش');
  if (prepaid.length > 0) parts.push(prepaid.join(' و'));
  const pct = Math.max(
    settings.instapay.enabled ? (settings.instapay.discountPct ?? 0) : 0,
    settings.vodafoneCash.enabled ? (settings.vodafoneCash.discountPct ?? 0) : 0,
  );
  if (pct > 0) parts.push(`خصم ${pct}% على الدفع المسبق`);
  return parts.join(' ✦ ') + ' ✦ ';
}

/** Checkout-facing method ids (tenant_orders.payment_method values). */
export type CheckoutPaymentMethod =
  | 'cash_on_delivery'
  | 'instapay'
  | 'vodafone_cash'
  | 'card';

export const CHECKOUT_METHOD_LABEL_AR: Record<CheckoutPaymentMethod, string> = {
  cash_on_delivery: 'عند الاستلام',
  instapay: 'إنستاباي',
  vodafone_cash: 'فودافون كاش',
  card: 'بطاقة بنكية',
};

export const DEFAULT_PAYMENT_SETTINGS: MerchantPaymentSettings = {
  cod: { enabled: true, extraFeeEgp: 0 },
  instapay: { enabled: false, accountValue: '', requireReceipt: true, discountPct: 0 },
  vodafoneCash: { enabled: false, walletNumber: '', requireReceipt: true, discountPct: 0 },
  onlineGateway: {
    enabled: false,
    provider: 'paymob',
    acceptedCards: ['visa', 'mastercard', 'meeza'],
  },
};

const PROVIDERS: OnlineGatewayProvider[] = ['paymob', 'kashier', 'fawry', 'custom_link'];
const CARDS: AcceptedCard[] = ['visa', 'mastercard', 'meeza', 'apple_pay'];

const clampNum = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const optStr = (v: unknown): string | undefined => str(v) || undefined;

/** Coerce any stored/partial value into a complete, safe settings object. */
export function normalizePaymentSettings(raw: unknown): MerchantPaymentSettings {
  const d = DEFAULT_PAYMENT_SETTINGS;
  if (!raw || typeof raw !== 'object') return structuredCloneSafe(d);
  const r = raw as Record<string, Record<string, unknown> | undefined>;
  const cod = r.cod ?? {};
  const ip = r.instapay ?? {};
  const vc = r.vodafoneCash ?? {};
  const og = r.onlineGateway ?? {};
  const cards = Array.isArray(og.acceptedCards)
    ? (og.acceptedCards.filter((c) => CARDS.includes(c as AcceptedCard)) as AcceptedCard[])
    : [];
  return {
    cod: {
      enabled: cod.enabled !== false,
      extraFeeEgp: clampNum(cod.extraFeeEgp, 0, 100000, 0),
      noteAr: optStr(cod.noteAr),
    },
    instapay: {
      enabled: ip.enabled === true,
      accountValue: str(ip.accountValue),
      accountName: optStr(ip.accountName),
      // Module 2: InstaPay links only on ipn.eg/instapay.eg.
      paymentLink: safePaymentUrl(ip.paymentLink, 'instapay') || undefined,
      requireReceipt: ip.requireReceipt !== false,
      discountPct: clampNum(ip.discountPct, 0, 20, 0),
    },
    vodafoneCash: {
      enabled: vc.enabled === true,
      walletNumber: str(vc.walletNumber),
      requireReceipt: vc.requireReceipt !== false,
      discountPct: clampNum(vc.discountPct, 0, 20, 0),
    },
    onlineGateway: {
      enabled: og.enabled === true,
      provider: PROVIDERS.includes(og.provider as OnlineGatewayProvider)
        ? (og.provider as OnlineGatewayProvider)
        : 'paymob',
      // Module 2: gateway links only on allowlisted provider hosts.
      checkoutUrl: safePaymentUrl(og.checkoutUrl, 'gateway') || undefined,
      publicKeyOrMerchantId: optStr(og.publicKeyOrMerchantId),
      acceptedCards: cards.length > 0 ? cards : [...d.onlineGateway.acceptedCards],
    },
  };
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Legacy merchantSettings.payments -> new shape. Legacy prepaid was a
 *  real flat -5%, so migrated InstaPay/Vodafone keep discountPct 5 and
 *  the order total shoppers were promised does not change. A legacy
 *  method enabled WITHOUT a number was unusable (no transfer target),
 *  so it migrates disabled rather than showing a dead option. */
export function paymentSettingsFromLegacy(
  legacy:
    | { cod: boolean; instapay: boolean; instapayNumber?: string; vodafoneCash: boolean; vodafoneNumber?: string }
    | undefined,
): MerchantPaymentSettings {
  const out = normalizePaymentSettings(null);
  if (!legacy) return out;
  out.cod.enabled = legacy.cod !== false;
  out.instapay.accountValue = str(legacy.instapayNumber);
  out.instapay.enabled = legacy.instapay === true && out.instapay.accountValue.length > 0;
  out.instapay.discountPct = 5;
  out.vodafoneCash.walletNumber = str(legacy.vodafoneNumber);
  out.vodafoneCash.enabled = legacy.vodafoneCash === true && out.vodafoneCash.walletNumber.length > 0;
  out.vodafoneCash.discountPct = 5;
  if (!out.cod.enabled && !out.instapay.enabled && !out.vodafoneCash.enabled) {
    out.cod.enabled = true;
  }
  return out;
}

/** Resolve a store's effective settings: new shape wins, legacy
 *  migrates, absent = COD only (never show a transfer method with no
 *  merchant number behind it). */
export function resolvePaymentSettings(storeConfig: {
  paymentSettings?: unknown;
  merchantSettings?: { payments?: Parameters<typeof paymentSettingsFromLegacy>[0] };
} | null | undefined): MerchantPaymentSettings {
  if (storeConfig?.paymentSettings) {
    return normalizePaymentSettings(storeConfig.paymentSettings);
  }
  return paymentSettingsFromLegacy(storeConfig?.merchantSettings?.payments);
}

/** Egyptian mobile: 01[0125] + 8 digits (Western digits, optional +20). */
export function isValidEgyptianMobile(value: string): boolean {
  const digits = value.replace(/[\s-]/g, '').replace(/^\+20/, '0').replace(/^0020/, '0');
  return /^01[0125]\d{8}$/.test(digits);
}

/** Returns an Arabic error message, or null when saveable. */
export function validatePaymentSettings(s: MerchantPaymentSettings): string | null {
  const anyEnabled =
    s.cod.enabled || s.instapay.enabled || s.vodafoneCash.enabled || s.onlineGateway.enabled;
  if (!anyEnabled) {
    return 'يجب تفعيل وسيلة دفع واحدة على الأقل لاستقبال طلبات الزبائن';
  }
  if (s.instapay.enabled && !s.instapay.accountValue.trim()) {
    return 'إنستاباي مفعّلة من غير رقم — اكتب رقم الهاتف أو عنوان إنستاباي (IPA) أو اقفلها قبل الحفظ.';
  }
  if (s.vodafoneCash.enabled && !isValidEgyptianMobile(s.vodafoneCash.walletNumber)) {
    return 'رقم محفظة فودافون كاش مش صحيح — اكتب رقم موبايل مصري صحيح (01xxxxxxxxx) أو اقفلها قبل الحفظ.';
  }
  if (s.onlineGateway.enabled && !s.onlineGateway.checkoutUrl?.trim() && !s.onlineGateway.publicKeyOrMerchantId?.trim()) {
    return 'بوابة الدفع الإلكتروني مفعّلة من غير رابط دفع — حط رابط بوابة الدفع أو اقفلها قبل الحفظ.';
  }
  // Module 2 allowlist: any non-empty payment link must be https on
  // an approved provider host — checked even when the method is
  // currently off, so a dormant bad link can never be saved and
  // switched on later.
  const instapayLink = checkPaymentUrl(s.instapay.paymentLink ?? '', 'instapay');
  if (s.instapay.paymentLink?.trim() && !instapayLink.ok) return instapayLink.messageAr;
  const gatewayLink = checkPaymentUrl(s.onlineGateway.checkoutUrl ?? '', 'gateway');
  if (s.onlineGateway.checkoutUrl?.trim() && !gatewayLink.ok) return gatewayLink.messageAr;
  return null;
}

/** Enabled checkout methods in display order. Never empty: a store
 *  whose settings somehow disable everything still takes COD so
 *  checkout can never dead-end. */
export function enabledCheckoutMethods(s: MerchantPaymentSettings): CheckoutPaymentMethod[] {
  const out: CheckoutPaymentMethod[] = [];
  if (s.cod.enabled) out.push('cash_on_delivery');
  if (s.instapay.enabled && s.instapay.accountValue.trim()) out.push('instapay');
  if (s.vodafoneCash.enabled && s.vodafoneCash.walletNumber.trim()) out.push('vodafone_cash');
  if (s.onlineGateway.enabled && (s.onlineGateway.checkoutUrl?.trim() || s.onlineGateway.publicKeyOrMerchantId?.trim())) {
    out.push('card');
  }
  return out.length > 0 ? out : ['cash_on_delivery'];
}

/** Prepaid discount % for a method (0 for COD/card). */
export function discountPctFor(s: MerchantPaymentSettings, method: CheckoutPaymentMethod): number {
  if (method === 'instapay') return clampNum(s.instapay.discountPct, 0, 20, 0);
  if (method === 'vodafone_cash') return clampNum(s.vodafoneCash.discountPct, 0, 20, 0);
  return 0;
}

/** Legacy mirror written alongside the new shape so older readers
 *  (footer capsules, enabledPaymentMethods) stay truthful. */
export function legacyPaymentsMirror(s: MerchantPaymentSettings) {
  return {
    cod: s.cod.enabled,
    instapay: s.instapay.enabled,
    instapayNumber: s.instapay.accountValue || undefined,
    vodafoneCash: s.vodafoneCash.enabled,
    vodafoneNumber: s.vodafoneCash.walletNumber || undefined,
  };
}

/** Prepaid (InstaPay / Vodafone Cash) price: pct% off, rounded HALF
 *  DOWN to whole EGP (moved from templateFeatures, Pass B bundle —
 *  every store's checkout needs it, not only featured templates;
 *  templateFeatures re-exports it). Integer math is round-half-down
 *  for integer totals/pct with no float error. */
export function prepaidPrice(total: number, pct = 5): number {
  return Math.floor((total * (100 - pct) + 49) / 100);
}
