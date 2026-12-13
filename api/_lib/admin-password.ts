// Sketch Order — admin password scrypt hash (M3, 2026-12-13).
//
// Fallback credential record for the admin gate: the hash string is
// stored in admin_settings under key 'admin_password_hash' (value is
// the plain string below, jsonb string) by
// api/admin/change-password.ts. The primary credential stays the
// Supabase Auth user password (updateUserById); this hash exists so
// a password change still lands somewhere verifiable when the Auth
// admin API is unreachable / unconfigured.
//
// Format: scrypt$<N>$<r>$<p>$<salt base64>$<derived key base64>
// Params: N=16384, r=8, p=1, keylen=64, 16-byte random salt
// (interactive-login profile; ~16 MiB, tens of ms server-side).
// Node built-in crypto only — no new dependency. The plaintext is
// never stored, logged, or returned.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const SALT_LEN = 16;

export const ADMIN_PASSWORD_HASH_KEY = 'admin_password_hash';
/** Supabase Auth (bcrypt) silently truncates past 72 bytes. */
export const ADMIN_PASSWORD_MAX_BYTES = 72;
export const ADMIN_PASSWORD_MIN_LENGTH = 8;

export function hashAdminPassword(password: string): string {
  const salt = randomBytes(SALT_LEN);
  const derived = scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString('base64'),
    derived.toString('base64'),
  ].join('$');
}

/**
 * Constant-time verify against a stored hash string. Returns false
 * for anything malformed; parameter bounds are enforced so a
 * tampered admin_settings row cannot turn verify into a CPU/memory
 * denial of service.
 */
export function verifyAdminPasswordHash(password: string, stored: unknown): boolean {
  try {
    if (typeof stored !== 'string' || !password) return false;
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const n = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const powerOfTwo = n > 1 && (n & (n - 1)) === 0;
    if (!powerOfTwo || n > 131072 || r < 1 || r > 32 || p < 1 || p > 16) return false;
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (salt.length < 8 || salt.length > 64) return false;
    if (expected.length < 16 || expected.length > 128) return false;
    const derived = scryptSync(password, salt, expected.length, { N: n, r, p });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
