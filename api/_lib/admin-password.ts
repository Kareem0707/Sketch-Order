// Sketch Order — admin password scrypt hash (M4 cloud single
// source, 2026-12-13; supersedes the M3 fallback-only record).
//
// The ONE credential record lives in admin_settings under key
// 'admin_credentials' with value:
//   { email: '<ADMIN_OWNER_EMAIL>',
//     password_hash: '<saltHex>:<scryptHex>',
//     updated_at: '<ISO>' }
// POST /api/admin/change-password writes it (upsert + mandatory
// readback); POST /api/admin/login verifies against it FIRST and,
// once the row exists, never falls back to any env/bootstrap
// password. The Supabase Auth user of the same email is kept in
// sync by change-password so the panel's RLS session uses the same
// password — but this cloud hash is the login source of truth.
//
// scrypt params: N=16384, r=8, p=1, keylen=64, 16-byte random salt
// (interactive-login profile; ~16 MiB, tens of ms server-side).
// Node built-in crypto only — no new dependency. The plaintext is
// never stored, logged, or returned.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const SALT_LEN = 16;

export const ADMIN_CREDENTIALS_KEY = 'admin_credentials';
/** Legacy M3 fallback key — no longer written or read for login. */
export const ADMIN_PASSWORD_HASH_KEY = 'admin_password_hash';
/** Supabase Auth (bcrypt) silently truncates past 72 bytes. */
export const ADMIN_PASSWORD_MAX_BYTES = 72;
/** Stage 1 I4: new admin passwords are at least 16 characters. */
export const ADMIN_PASSWORD_MIN_LENGTH = 16;

export type AdminPasswordValidation =
  | { ok: true }
  | { ok: false; errorCode: string; messageAr: string };

/**
 * Stage 1 I4 password policy for change-password (the frontend
 * mirrors exactly this): >= 16 characters, <= 72 UTF-8 bytes
 * (Supabase Auth sync truncates beyond that), and at least 3 of
 * the 4 character classes {lowercase, uppercase, digit, symbol}.
 * Applies to NEW passwords only — login never re-validates the
 * stored credential against today's policy.
 */
export function validateAdminPassword(rawPassword: string): AdminPasswordValidation {
  // NFKC-normalize before every policy check (and hash/verify do
  // the same), so visually identical passwords cannot diverge.
  // Spaces are never stripped.
  const password = rawPassword.normalize('NFKC');
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      errorCode: 'password_too_short',
      messageAr: 'كلمة السر الجديدة لازم تكون 16 حرف على الأقل.',
    };
  }
  if (Buffer.byteLength(password, 'utf8') > ADMIN_PASSWORD_MAX_BYTES) {
    return {
      ok: false,
      errorCode: 'password_too_long',
      messageAr: 'كلمة السر طويلة زيادة — الحد الأقصى 72 بايت.',
    };
  }
  const classes = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
  if (classes < 3) {
    return {
      ok: false,
      errorCode: 'password_too_weak',
      messageAr:
        'كلمة السر ضعيفة — لازم تجمع 3 أنواع على الأقل من: حروف صغيرة، حروف كبيرة، أرقام، رموز.',
    };
  }
  return { ok: true };
}

export interface AdminCredentialsRecord {
  email: string;
  /** '<saltHex>:<scryptHex>' */
  password_hash: string;
  updated_at: string;
}

/** Hash as '<saltHex>:<scryptHex>' (the stored password_hash). */
export function hashAdminPassword(rawPassword: string): string {
  const password = rawPassword.normalize('NFKC');
  const salt = randomBytes(SALT_LEN);
  const derived = scryptSync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `${salt.toString('hex')}:${derived.toString('hex')}`;
}

const HEX_RE = /^[0-9a-f]+$/i;

/**
 * Constant-time verify against a stored '<saltHex>:<scryptHex>'.
 * Returns false for anything malformed; salt/derived lengths are
 * bounded so a tampered admin_settings row cannot turn verify into
 * a CPU/memory denial of service.
 */
export function verifyAdminPasswordHash(rawPassword: string, stored: unknown): boolean {
  try {
    if (typeof stored !== 'string' || !rawPassword) return false;
    const password = rawPassword.normalize('NFKC');
    // Bound scrypt input: real credentials are <=72 bytes (admin)
    // or <=12 digits (partner PIN); a megabyte password is a CPU DoS.
    if (Buffer.byteLength(password, 'utf8') > 128) return false;
    const parts = stored.split(':');
    if (parts.length !== 2) return false;
    const [saltHex = '', derivedHex = ''] = parts;
    if (!HEX_RE.test(saltHex) || !HEX_RE.test(derivedHex)) return false;
    if (saltHex.length % 2 !== 0 || derivedHex.length % 2 !== 0) return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(derivedHex, 'hex');
    if (salt.length < 8 || salt.length > 64) return false;
    if (expected.length < 16 || expected.length > 128) return false;
    const derived = scryptSync(password, salt, expected.length, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    });
    if (derived.length === expected.length && timingSafeEqual(derived, expected)) {
      return true;
    }
    // Migration: hashes minted before NFKC normalization may hold
    // the raw form. Accept it once here; the next password change
    // re-hashes normalized. (Partner PINs are digits: NFKC no-op.)
    if (rawPassword !== password && Buffer.byteLength(rawPassword, 'utf8') <= 128) {
      const legacy = scryptSync(rawPassword, salt, expected.length, {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
      });
      return legacy.length === expected.length && timingSafeEqual(legacy, expected);
    }
    return false;
  } catch {
    return false;
  }
}

/** Parse an admin_settings value into a credentials record, or null. */
export function parseAdminCredentials(value: unknown): AdminCredentialsRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const email = typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
  const passwordHash =
    typeof row.password_hash === 'string' ? row.password_hash.trim() : '';
  const updatedAt = typeof row.updated_at === 'string' ? row.updated_at : '';
  if (!email || !passwordHash) return null;
  return { email, password_hash: passwordHash, updated_at: updatedAt };
}
