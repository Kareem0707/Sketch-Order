// Sketch Order — HMAC-SHA256 admin session token (M4, 2026-12-13).
//
// POST /api/admin/login mints this token after the cloud credential
// check; api/_lib/auth-verify.ts verifyAdminRequest() (and
// server.ts verifyAdmin()) verify it on every /api/admin/* call.
// Format: v1.<base64url(JSON {email,iat,exp})>.<base64url(HMAC)>
// The signature covers "v1.<payload>" so no field can be edited.
//
// Signing secret (server env only, never returned): ADMIN_SESSION_SECRET
// or ADMIN_API_SECRET when set; otherwise derived from the Supabase
// service-role key (SHA-256 of a namespaced string) so the token
// works with zero extra Vercel config. Rotating either secret
// invalidates outstanding tokens — the admin simply logs in again.
// With neither configured, minting/verifying fails closed (null).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isPlatformAdminEmail } from '../../config/admin-auth.ts';
import { env, supabaseServiceKeyFromEnv } from './server.ts';

export const ADMIN_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AdminSessionClaims {
  email: string;
  iat: number;
  exp: number;
}

function signingSecret(): string {
  const e = env();
  const explicit = (e.ADMIN_SESSION_SECRET || e.ADMIN_API_SECRET || '').trim();
  if (explicit) return explicit;
  const serviceKey = supabaseServiceKeyFromEnv();
  if (!serviceKey) return '';
  return createHash('sha256')
    .update(`sketch-order-admin-session:${serviceKey}`)
    .digest('hex');
}

const b64url = (buf: Buffer): string =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function sign(payloadSegment: string, secret: string): string {
  return b64url(createHmac('sha256', secret).update(`v1.${payloadSegment}`).digest());
}

/** Mint a token for the platform admin, or null when unconfigured. */
export function mintAdminSessionToken(
  email: string,
  now: number = Date.now(),
  secretOverride?: string,
): { token: string; expiresAt: string } | null {
  if (!isPlatformAdminEmail(email)) return null;
  const secret = secretOverride ?? signingSecret();
  if (!secret) return null;
  const claims: AdminSessionClaims = {
    email: email.trim().toLowerCase(),
    iat: now,
    exp: now + ADMIN_SESSION_TTL_MS,
  };
  const payload = b64url(Buffer.from(JSON.stringify(claims), 'utf8'));
  return {
    token: `v1.${payload}.${sign(payload, secret)}`,
    expiresAt: new Date(claims.exp).toISOString(),
  };
}

export const isAdminSessionTokenShape = (value: string): boolean =>
  /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.trim());

/**
 * Verify signature (constant-time), expiry and the single-admin
 * email lock. Returns the claims or null — never throws, never
 * trusts the payload before the HMAC checks out.
 */
export function verifyAdminSessionToken(
  token: string,
  now: number = Date.now(),
  secretOverride?: string,
): AdminSessionClaims | null {
  try {
    const parts = token.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return null;
    const secret = secretOverride ?? signingSecret();
    if (!secret) return null;
    const expected = Buffer.from(sign(parts[1], secret), 'utf8');
    const presented = Buffer.from(parts[2], 'utf8');
    if (expected.length !== presented.length) return null;
    if (!timingSafeEqual(expected, presented)) return null;
    const payloadJson = Buffer.from(
      parts[1].replace(/-/g, '+').replace(/_/g, '/'),
      'base64',
    ).toString('utf8');
    const claims = JSON.parse(payloadJson) as Partial<AdminSessionClaims>;
    if (!isPlatformAdminEmail(claims.email)) return null;
    if (typeof claims.exp !== 'number' || claims.exp <= now) return null;
    if (typeof claims.iat !== 'number' || claims.iat > now + 5 * 60 * 1000) return null;
    return {
      email: (claims.email as string).trim().toLowerCase(),
      iat: claims.iat,
      exp: claims.exp,
    };
  } catch {
    return null;
  }
}
