// Merchant BFF session (Part 3): HttpOnly device-bound cookie so
// stolen localStorage alone cannot call merchant APIs once
// MERCHANT_BFF_REQUIRED=true. Until then it is additive only.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env, header, type ApiRequest } from './server.ts';
import { bindingFor } from './session-binding.ts';

export const MERCHANT_COOKIE = 'sketch_merchant_session';
const TTL_SEC = 2 * 60 * 60;
export interface MerchantClaims { email: string; sub: string; iat: number; exp: number; cc: string; ua: string; jkt: string }

const secret = (): string =>
  (env().MERCHANT_SESSION_SECRET || env().ADMIN_SESSION_SECRET || '').trim();
export const merchantBffConfigured = (): boolean => secret().length >= 32;
export const merchantBffRequired = (): boolean =>
  (env().MERCHANT_BFF_REQUIRED || '').trim().toLowerCase() === 'true';

const sign = (payload: string): string =>
  createHmac('sha256', secret()).update(`merchant.${payload}`).digest('base64url');

export function mintMerchantToken(req: ApiRequest, email: string, sub: string, jkt = ''): string | null {
  if (!merchantBffConfigured()) return null;
  const now = Math.floor(Date.now() / 1000);
  const b = bindingFor(req);
  const claims: MerchantClaims = { email, sub, iat: now, exp: now + TTL_SEC, cc: b.cc, ua: b.ua, jkt };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function verifyMerchantToken(raw: string): MerchantClaims | null {
  if (!merchantBffConfigured() || !raw) return null;
  const [payload, sig, extra] = raw.split('.');
  if (!payload || !sig || extra) return null;
  const expected = Buffer.from(sign(payload)); const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as MerchantClaims;
    if (!claims.email || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch { return null; }
}

export function merchantCookieValue(req: ApiRequest): string {
  const raw = header(req, 'cookie');
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === MERCHANT_COOKIE) return rest.join('=');
  }
  return '';
}
export const merchantClaimsOf = (req: ApiRequest): MerchantClaims | null =>
  verifyMerchantToken(merchantCookieValue(req));

export const merchantCookieHeader = (token: string): string =>
  `${MERCHANT_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${TTL_SEC}`;
export const merchantClearCookieHeader = (): string =>
  `${MERCHANT_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0`;
