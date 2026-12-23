// Sketch Order — GET /api/platform/payment-settings (Stage 2 M2).
//
// Public, read-only: the platform's own payment/WhatsApp numbers
// from server env (api/_lib/platform-payment-settings.ts) so the
// client bundle carries no founder numbers. These numbers are
// published to every buyer at checkout, so the response is briefly
// publicly cacheable; the router's blanket no-store (and the
// vercel.json /api/(.*) default) is overridden here on purpose —
// function headers win over vercel.json on Vercel, see
// api/_lib/cache-headers.ts. Identical for every caller, no
// cookie/auth input; the router's Vary: Origin keeps CORS grants
// from replaying across origins. Env unset -> configured:false +
// empty fields (never a hardcoded fallback).
import { platformPaymentSettings } from '../platform-payment-settings.ts';
import type { ApiRequest, ApiResponse } from '../server.ts';
import { CACHE_POLICIES, setNoStore, setPublicCache } from '../cache-headers.ts';

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    setNoStore(res);
    res.status(405).json({
      ok: false,
      errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }
  setPublicCache(res, CACHE_POLICIES.paymentSettings);
  const settings = platformPaymentSettings();
  res.status(200).json({ ok: true, ...settings });
}
