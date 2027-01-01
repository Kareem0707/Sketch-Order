// Sketch Order — breached-password rejection (HIBP k-anonymity).
//
// The ONLY user-chosen password surface in this product is the
// admin password change (POST /api/admin/change-password): there
// is no public registration, no forgot-password flow, and the
// partner PIN is server-generated random digits. This check is
// wired there, AFTER admin session + Turnstile + current-password
// re-auth, so it can never be used as an unauthenticated oracle.
//
// Protocol (Have I Been Pwned range API):
//   SHA-1(password) uppercase hex -> send ONLY the first 5 chars,
//   compare the remaining 35 locally. Add-Padding: true defeats
//   response-size traffic analysis; COUNT===0 lines are padding
//   and are ignored. 2000ms hard timeout. The password itself and
//   its full hash never leave the process and are never logged.
//
// Failure mode: env HIBP_FAIL_MODE.
//   - 'degraded_log' (default): HIBP timeout/5xx logs a structured
//     warning (no secret material) and allows the change — the
//     admin is already authenticated + re-authed, and a HIBP
//     outage must not lock the owner out of rotating a password.
//   - 'strict': any HIBP failure rejects the change (400).
// A confirmed breach match ALWAYS rejects, in both modes.
import { createHash, timingSafeEqual } from 'node:crypto';
import { env, fetchWithTimeout } from './server.ts';

const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const HIBP_TIMEOUT_MS = 2000;

export type BreachedPasswordVerdict =
  | { ok: true; checked: boolean }
  | { ok: false; reason: 'breached' | 'hibp_unavailable_strict' };

/** Constant-time suffix compare (both sides 35-char uppercase hex). */
function suffixEquals(presented: string, candidate: string): boolean {
  const a = Buffer.from(presented, 'utf8');
  const b = Buffer.from(candidate, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function checkPasswordNotBreached(
  password: string,
): Promise<BreachedPasswordVerdict> {
  const strict = (env().HIBP_FAIL_MODE || '').trim().toLowerCase() === 'strict';
  const unavailable = (detail: string): BreachedPasswordVerdict => {
    // Structured warning only — never the password, hash, or prefix.
    console.warn(
      `[hibp] check_unavailable detail=${detail} fail_mode=${strict ? 'strict' : 'degraded_log'}`,
    );
    return strict
      ? { ok: false, reason: 'hibp_unavailable_strict' }
      : { ok: true, checked: false };
  };

  const normalized = password.normalize('NFKC');
  const sha1 = createHash('sha1').update(normalized, 'utf8').digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  let text: string;
  try {
    const res = await fetchWithTimeout(
      `${HIBP_RANGE_URL}${prefix}`,
      { method: 'GET', headers: { 'Add-Padding': 'true', 'User-Agent': 'SketchOrder-HIBP-Check' } },
      HIBP_TIMEOUT_MS,
    );
    if (!res.ok) return unavailable(`http_${res.status}`);
    text = await res.text();
  } catch {
    return unavailable('timeout_or_network');
  }

  for (const line of text.split('\n')) {
    const [candidateRaw = '', countRaw = ''] = line.trim().split(':');
    const count = Number(countRaw);
    if (!Number.isFinite(count) || count <= 0) continue; // padding
    if (suffixEquals(suffix, candidateRaw.trim().toUpperCase())) {
      return { ok: false, reason: 'breached' };
    }
  }
  return { ok: true, checked: true };
}
