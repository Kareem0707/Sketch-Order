// Sketch Order — GET /api/platform/payment-settings (Stage 2 M2).
//
// Public, read-only: the platform's own payment/WhatsApp numbers
// from server env (api/_lib/platform-payment-settings.ts) so the
// client bundle carries no founder numbers. These numbers are
// published to every buyer at checkout, so the response is briefly
// publicly cacheable; the router's blanket no-store is overridden
// here on purpose. Env unset -> configured:false + empty fields
// (never a hardcoded fallback).
import { platformPaymentSettings } from '../platform-payment-settings.ts';
import type { ApiRequest, ApiResponse } from '../server.ts';

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.status(405).json({
      ok: false,
      errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }
  res.setHeader(
    'Cache-Control',
    'public, max-age=60, s-maxage=300, stale-while-revalidate=60',
  );
  const settings = platformPaymentSettings();
  res.status(200).json({ ok: true, ...settings });
}
