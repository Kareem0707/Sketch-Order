// Sketch Order — platform payment/WhatsApp numbers, server source
// (Stage 2 M2, 2026-12-21).
//
// The founder's real numbers used to be hardcoded across the client
// bundle (OrderModal, PlanUpgradeModal, paradigm storefronts, i18n
// strings, ADMIN_WHATSAPP_NUMBER). They now live ONLY in server env:
//
//   PLATFORM_WHATSAPP_NUMBER       (international, e.g. 20xxxxxxxxxx)
//   PLATFORM_INSTAPAY_NUMBER       (local display format)
//   PLATFORM_VODAFONE_CASH_NUMBER  (local display format)
//
// There is deliberately NO hardcoded fallback: when an env var is
// unset/invalid the field comes back empty and `configured` is
// false, so clients render a loading/error state instead of ever
// inventing or leaking a stale number. Kareem must set the three
// vars in Vercel (Production + Preview) before/with this deploy.
import { env } from './server.ts';

export interface PlatformPaymentSettings {
  /** True only when all three numbers are present and valid. */
  configured: boolean;
  /** International digits only (no '+'), '' when unset. */
  whatsappNumber: string;
  instapayNumber: string;
  vodafoneCashNumber: string;
}

const digitsOnly = (v: string | undefined): string =>
  (v ?? '').replace(/\D/g, '').slice(0, 15);

/** Egyptian local (01xxxxxxxxx) -> international (201xxxxxxxxx). */
const toInternational = (digits: string): string => {
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
};

const valid = (digits: string): boolean =>
  digits.length >= 7 && digits.length <= 15;

export function platformPaymentSettings(): PlatformPaymentSettings {
  const e = env();
  const whatsappRaw = digitsOnly(e.PLATFORM_WHATSAPP_NUMBER);
  const instapayRaw = digitsOnly(e.PLATFORM_INSTAPAY_NUMBER);
  const vodafoneRaw = digitsOnly(e.PLATFORM_VODAFONE_CASH_NUMBER);
  const whatsappNumber = valid(whatsappRaw)
    ? toInternational(whatsappRaw)
    : '';
  const instapayNumber = valid(instapayRaw) ? instapayRaw : '';
  const vodafoneCashNumber = valid(vodafoneRaw) ? vodafoneRaw : '';
  return {
    configured: Boolean(whatsappNumber && instapayNumber && vodafoneCashNumber),
    whatsappNumber,
    instapayNumber,
    vodafoneCashNumber,
  };
}
