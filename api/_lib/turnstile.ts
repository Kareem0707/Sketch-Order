// Sketch Order — Cloudflare Turnstile server verification (Stage 1,
// 2026-12-21: fail-closed, no rollout knob).
//
// Contract:
//   - Every protected action is ALWAYS enforced. TURNSTILE_ENFORCE
//     is no longer read: no env value ('0', 'monitor', an action
//     list, …) can downgrade or disable verification.
//   - TURNSTILE_SECRET_KEY missing -> REJECT in production
//     (VERCEL_ENV=production or NODE_ENV=production) and also when
//     the environment is unknown/ambiguous (fail closed). The ONLY
//     pass-without-secret path is an explicitly non-production
//     environment (VERCEL_ENV or NODE_ENV = development/test/
//     preview, with neither signalling production) so local dev
//     without keys still works. Note Vercel preview functions run
//     NODE_ENV=production, so previews fail closed without a secret.
//   - Secret set -> missing / invalid / expired / wrong-action /
//     wrong-hostname tokens and siteverify outages all reject.
//     There is no "Cloudflare down, let everyone in" path.
//
// Verification checks beyond siteverify success:
//   - action must equal the expected action exactly (a token minted
//     for the support form cannot be replayed against admin login)
//   - hostname must be exactly one of the known site hosts
//     (configured + pre-cutover default + future apex, each with its
//     www twin — api/_lib/siteUrl.ts knownSiteHosts; plus
//     localhost/127.0.0.1 only in an
//     explicitly non-production environment). There is NO env
//     hostname extension: TURNSTILE_ALLOWED_HOSTNAMES is not read,
//     so nothing can widen the production allowlist.
//   - challenge_ts freshness: solved within the last 300 seconds,
//     at most 60s of future clock skew tolerated
//   - siteverify call capped at 4500ms via fetchWithTimeout
//     (AbortController); timeout = reject
//
// Failure body (exact, every protected endpoint):
//   403 { ok:false, code:'turnstile_failed', messageAr:'…' }
//   `errorCode:'turnstile_failed'` is included alongside `code`
//   with the same value for existing clients that read errorCode.
import { randomUUID } from 'node:crypto';
import {
  env,
  fetchWithTimeout,
  header,
  type ApiRequest,
  type ApiResponse,
} from './server.ts';
import { knownSiteHosts } from './siteUrl.ts';

export type TurnstileAction =
  | 'admin_login'
  | 'partner_pin_login'
  | 'order_submit'
  | 'order_resend'
  | 'custom_quote'
  | 'support_guest_send'
  | 'order_track'
  | 'store_checkout'
  | 'abuse_report'
  | 'brand_preview_analyze'
  | 'receipt_upload'
  | 'support_upload'
  | 'brand_preview_upload';

export const TURNSTILE_ACTIONS: readonly TurnstileAction[] = [
  'admin_login',
  'partner_pin_login',
  'order_submit',
  'order_resend',
  'custom_quote',
  'support_guest_send',
  'order_track',
  'store_checkout',
  'abuse_report',
  'brand_preview_analyze',
  'receipt_upload',
  'support_upload',
  'brand_preview_upload',
];

export const TURNSTILE_FAILED_AR =
  'يرجى إتمام التحقق الأمني أولاً ثم المحاولة مرة أخرى.';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const SITEVERIFY_TIMEOUT_MS = 4500;
const MAX_TOKEN_AGE_MS = 5 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 60 * 1000;

export type TurnstileEnforceMode = 'off' | 'monitor' | 'enforce';

export interface TurnstileStatus {
  /** TURNSTILE_SECRET_KEY present server-side. */
  secretConfigured: boolean;
  /** VITE_TURNSTILE_SITE_KEY present in the server env (Vercel sets
   *  every project env var for functions too) — presence only. */
  siteKeyConfigured: boolean;
  mode: TurnstileEnforceMode;
  /** Actions currently blocking on failure: every action, except
   *  in the explicit-non-production/no-secret dev pass ('off'). */
  enforcedActions: TurnstileAction[];
  allowedHostnames: string[];
}

const secret = (): string => (env().TURNSTILE_SECRET_KEY || '').trim();

/** Production if either signal says so. */
function isProduction(): boolean {
  const e = env();
  return e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production';
}

/**
 * Explicitly non-production: a positive dev/test/preview signal AND
 * no production signal. Unknown/ambiguous env is NOT non-prod, so
 * a missing secret there fails closed.
 */
function isExplicitlyNonProduction(): boolean {
  if (isProduction()) return false;
  const e = env();
  const nonProd = new Set(['development', 'test', 'preview']);
  return nonProd.has(e.VERCEL_ENV ?? '') || nonProd.has(e.NODE_ENV ?? '');
}

/** The only pass-without-verification path: local dev, no secret. */
function devPassWithoutSecret(): boolean {
  return !secret() && isExplicitlyNonProduction();
}

function allowedHostnames(): string[] {
  const hosts = knownSiteHosts();
  if (isExplicitlyNonProduction()) {
    hosts.push('localhost', '127.0.0.1');
  }
  return hosts;
}

/**
 * Every protected action always blocks on failure, regardless of
 * TURNSTILE_ENFORCE (no longer read). The sole exception is the
 * explicit-non-production dev pass when no secret is configured.
 */
export function turnstileEnforcedFor(_action: TurnstileAction): boolean {
  return !devPassWithoutSecret();
}

/** Admin security-card status (booleans/names only, never values). */
export function turnstileStatus(): TurnstileStatus {
  const devPass = devPassWithoutSecret();
  return {
    secretConfigured: Boolean(secret()),
    siteKeyConfigured: Boolean((env().VITE_TURNSTILE_SITE_KEY || '').trim()),
    // Truthful: 'enforce' whenever failures block — including a
    // missing secret in production/unknown env. 'off' only for the
    // explicit-non-production dev pass. 'monitor' no longer exists
    // as a runtime state (kept in the type for shape compat).
    mode: devPass ? 'off' : 'enforce',
    enforcedActions: devPass ? [] : [...TURNSTILE_ACTIONS],
    allowedHostnames: allowedHostnames(),
  };
}

export interface TurnstileVerdict {
  ok: boolean;
  /** True when this action currently blocks on failure. */
  enforced: boolean;
  /** Machine reason for logs (never sent to the client verbatim). */
  reason: string;
}

// Same first-forwarded-hop rule as rate-limit.clientIp (duplicated
// to keep this module cycle-free: rate-limit re-exports the legacy
// verifyTurnstile shim from here).
function clientIp(req: ApiRequest): string {
  const vercel = header(req, 'x-vercel-forwarded-for').split(',')[0]?.trim() ?? '';
  if (/^[0-9a-fA-F:.]{3,45}$/.test(vercel)) return vercel.toLowerCase();
  if (isProduction()) return 'unknown';
  const forwarded = header(req, 'x-forwarded-for').split(',')[0]?.trim();
  const real = header(req, 'x-real-ip').trim();
  const ip = (forwarded || real || '').slice(0, 64);
  return /^[0-9a-fA-F.:]+$/.test(ip) ? ip.toLowerCase() : 'unknown';
}

function extractToken(
  req: ApiRequest,
  body: Record<string, unknown> | null,
): string {
  const fromBody =
    (typeof body?.turnstileToken === 'string' && body.turnstileToken) ||
    (typeof body?.['cf-turnstile-response'] === 'string' &&
      (body['cf-turnstile-response'] as string)) ||
    '';
  return (fromBody || header(req, 'x-turnstile-token') || '').trim().slice(0, 4096);
}

/**
 * Verify the Turnstile token riding on this request (body
 * turnstileToken / cf-turnstile-response, or x-turnstile-token
 * header for GET routes like order_track).
 *
 * Returns ok:true only when verification fully passes, or in the
 * explicit-non-production dev pass (no secret configured). Any
 * failure — including a missing secret in production or an
 * unknown environment — returns ok:false (fail closed).
 */
export async function verifyTurnstileToken(
  req: ApiRequest,
  body: Record<string, unknown> | null,
  action: TurnstileAction,
): Promise<TurnstileVerdict> {
  const key = secret();
  if (!key) {
    if (isExplicitlyNonProduction()) {
      return { ok: true, enforced: false, reason: 'dev_no_secret' };
    }
    console.warn(
      `[turnstile] action=${action} result=fail reason=secret_missing enforced=true`,
    );
    return { ok: false, enforced: true, reason: 'secret_missing' };
  }
  const enforced = true;
  const verdict = (ok: boolean, reason: string): TurnstileVerdict => {
    if (!ok) {
      console.warn(
        `[turnstile] action=${action} result=fail reason=${reason} enforced=${enforced}`,
      );
    }
    return { ok, enforced, reason };
  };

  const token = extractToken(req, body);
  if (!token) return verdict(false, 'missing_token');

  let data: {
    success?: boolean;
    action?: string;
    hostname?: string;
    challenge_ts?: string;
    'error-codes'?: string[];
  } | null;
  try {
    const form = new URLSearchParams({
      secret: key,
      response: token,
      idempotency_key: randomUUID(),
    });
    const ip = clientIp(req);
    if (ip && ip !== 'unknown') form.set('remoteip', ip);
    const res = await fetchWithTimeout(
      SITEVERIFY_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      SITEVERIFY_TIMEOUT_MS,
    );
    if (!res.ok) return verdict(false, `siteverify_http_${res.status}`);
    data = (await res.json().catch(() => null)) as typeof data;
  } catch {
    return verdict(false, 'siteverify_unreachable');
  }
  if (!data || data.success !== true) {
    const codes = Array.isArray(data?.['error-codes'])
      ? data['error-codes'].join(',')
      : 'no_success';
    return verdict(false, `siteverify_rejected:${codes.slice(0, 120)}`);
  }
  if (data.action !== action) {
    return verdict(false, `action_mismatch:${String(data.action ?? '').slice(0, 40)}`);
  }
  const hostname = String(data.hostname ?? '').toLowerCase();
  if (!allowedHostnames().includes(hostname)) {
    return verdict(false, `hostname_mismatch:${hostname.slice(0, 80)}`);
  }
  const solvedAt = Date.parse(String(data.challenge_ts ?? ''));
  if (!Number.isFinite(solvedAt)) return verdict(false, 'missing_challenge_ts');
  const ageMs = Date.now() - solvedAt;
  if (ageMs > MAX_TOKEN_AGE_MS) return verdict(false, 'stale_token');
  if (ageMs < -MAX_CLOCK_SKEW_MS) return verdict(false, 'future_token');
  return verdict(true, 'ok');
}

/**
 * Handler guard: verify and, on failure, answer the exact 403
 * shape { ok:false, code:'turnstile_failed', messageAr } (plus
 * errorCode with the same value for client compat). Returns true
 * when the handler may proceed. `extra` merges route-specific
 * fields (e.g. orders:[]) into the error body but can never
 * override ok/code/errorCode/messageAr — legacy callers passing
 * code:'captcha_failed' therefore still emit the exact shape.
 */
export async function enforceTurnstile(
  req: ApiRequest,
  res: ApiResponse,
  body: Record<string, unknown> | null,
  action: TurnstileAction,
  extra: Record<string, unknown> = {},
): Promise<boolean> {
  const verdict = await verifyTurnstileToken(req, body, action);
  if (verdict.ok) return true;
  res.status(403).json({
    ...extra,
    ok: false,
    code: 'turnstile_failed',
    errorCode: 'turnstile_failed',
    messageAr: TURNSTILE_FAILED_AR,
  });
  return false;
}
