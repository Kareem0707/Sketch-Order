// Sketch Order — WAVE 3 (SEC10) public-endpoint abuse guards:
// durable rate limiting (durable-rate-limit.ts), optional
// Cloudflare Turnstile verification, and honeypot detection for
// the quote/support forms. Shared by every public handler so the
// limits and the 429 shape live in ONE place.
import {
  env,
  fetchWithTimeout,
  header,
  type ApiRequest,
  type ApiResponse,
} from './server.ts';
import { checkDurableRateLimit } from './durable-rate-limit.ts';
import {
  verifyTurnstileToken,
  type TurnstileAction,
} from './turnstile.ts';

export {
  checkDurableRateLimit,
  checkDurableRateLimitStrict,
  peekDurableRateLimit,
  resetDurableRateLimit,
} from './durable-rate-limit.ts';
export { safeApiError } from './safe-error.ts';

/**
 * Caller IP for rate-limit identity. Vercel sets x-forwarded-for /
 * x-real-ip at the edge; the FIRST forwarded hop is the client.
 * Falls back to a shared bucket so a missing header never disables
 * limiting entirely.
 */
export function clientIp(req: ApiRequest): string {
  // ATOM09: only Vercel's edge-set x-vercel-forwarded-for is
  // trusted in production — plain x-forwarded-for/x-real-ip are
  // client-forgeable and rotating them reset every IP bucket.
  const vercel = header(req, 'x-vercel-forwarded-for').split(',')[0]?.trim() ?? '';
  if (/^[0-9a-fA-F:.]{3,45}$/.test(vercel)) return vercel.toLowerCase();
  const e = env();
  if (e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production') {
    return 'unknown';
  }
  const forwarded = header(req, 'x-forwarded-for').split(',')[0]?.trim();
  const real = header(req, 'x-real-ip').trim();
  const ip = (forwarded || real || '').slice(0, 64);
  return /^[0-9a-fA-F.:]+$/.test(ip) ? ip.toLowerCase() : 'unknown';
}

/**
 * Spoof-proof caller IP for ADMIN endpoints (Stage 1 S2): in
 * production only Vercel's edge-set x-vercel-forwarded-for counts
 * (plain x-forwarded-for is client-forgeable and would let an
 * attacker rotate buckets at will). Outside production the plain
 * headers are honoured so local dev/probes get distinct buckets.
 * 'unknown' shares one bucket — limiting never switches off.
 */
export function trustedClientIp(req: ApiRequest): string {
  const vercel = header(req, 'x-vercel-forwarded-for').split(',')[0]?.trim() ?? '';
  if (/^[0-9a-fA-F:.]{3,45}$/.test(vercel)) return vercel.toLowerCase();
  const e = env();
  const isProd = e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production';
  if (isProd) return 'unknown';
  const local = clientIp(req);
  return local === 'unknown' ? 'unknown' : local.toLowerCase();
}

export interface EnforceRateLimitOptions {
  /** Stable bucket name, e.g. 'orders-track'. */
  bucket: string;
  limit: number;
  windowSec: number;
  /** Extra identity (email/phone/code/visitorId); hashed downstream. */
  identity?: string;
  messageAr?: string;
  /** IP-bucket ceiling override (default 3x limit for shared NAT).
   *  Credential endpoints pin this to the identity limit (5/15). */
  ipLimit?: number;
}

/**
 * Count this request; when over the limit, answer 429 + Retry-After
 * and return false (caller must stop). Returns true to proceed.
 */
export async function enforceRateLimit(
  req: ApiRequest,
  res: ApiResponse,
  opts: EnforceRateLimitOptions,
): Promise<boolean> {
  // F2/DB-19: SEPARATE IP and identity buckets. The old single
  // `ip|identity` key let an attacker reset the counter by rotating
  // either half. Now rotating identity still hits the IP bucket and
  // rotating IP still hits the identity bucket. IP allowance is 3x
  // (shared NAT / carrier egress) but still a hard ceiling.
  const ipResult = await checkDurableRateLimit(
    `${opts.bucket}:ip:${clientIp(req)}`,
    opts.ipLimit ?? opts.limit * 3,
    opts.windowSec,
  );
  const identityResult = opts.identity
    ? await checkDurableRateLimit(
        `${opts.bucket}:id:${opts.identity.slice(0, 160)}`,
        opts.limit,
        opts.windowSec,
      )
    : null;
  const result =
    identityResult && !identityResult.allowed
      ? identityResult
      : !ipResult.allowed
        ? ipResult
        : (identityResult ?? ipResult);
  res.setHeader('X-RateLimit-Limit', String(opts.limit));
  if (result.remaining >= 0) {
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  }
  if (result.resetAtSec > 0) {
    res.setHeader('X-RateLimit-Reset', String(result.resetAtSec));
  }
  if (result.allowed) return true;
  res.setHeader('Retry-After', String(result.retryAfterSec));
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.status(429).json({
    ok: false,
    errorCode: 'rate_limited',
    messageAr:
      opts.messageAr ?? 'طلبات كتير في وقت قصير — استنى شوية وحاول تاني.',
    retryAfterSec: result.retryAfterSec,
  });
  return false;
}

// ---------------------------------------------------------------------------
// Turnstile: full implementation in api/_lib/turnstile.ts (Module 1:
// fail-closed when TURNSTILE_SECRET_KEY is set, TURNSTILE_ENFORCE
// rollout, action/hostname/freshness checks). This shim keeps the
// old boolean signature for existing callers; new code should call
// enforceTurnstile(req, res, body, action) directly so the token is
// bound to its form action.
// ---------------------------------------------------------------------------
export async function verifyTurnstile(
  req: ApiRequest,
  body: Record<string, unknown> | null,
  action?: TurnstileAction,
): Promise<boolean> {
  if (action) {
    return (await verifyTurnstileToken(req, body, action)).ok;
  }
  // Legacy no-action call: success-only check, fail-closed when
  // the secret is set; a missing secret fails closed in
  // production/unknown env (dev pass mirrors turnstile.ts).
  const secret = (env().TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    const e = env();
    const prod = e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production';
    const nonProd = ['development', 'test', 'preview'].includes(e.VERCEL_ENV ?? '')
      || ['development', 'test', 'preview'].includes(e.NODE_ENV ?? '');
    return !prod && nonProd;
  }
  const token = (
    (typeof body?.turnstileToken === 'string' && body.turnstileToken) ||
    (typeof body?.['cf-turnstile-response'] === 'string' &&
      (body['cf-turnstile-response'] as string)) ||
    header(req, 'x-turnstile-token') ||
    ''
  ).trim();
  if (!token) return false;
  try {
    const form = new URLSearchParams({
      secret,
      response: token,
      remoteip: clientIp(req),
    });
    const res = await fetchWithTimeout(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      },
      4500,
    );
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
    return data?.success === true;
  } catch {
    return false;
  }
}

export function turnstileConfigured(): boolean {
  return Boolean((env().TURNSTILE_SECRET_KEY || '').trim());
}

/**
 * Honeypot: forms render a hidden `sk_hp_website` field humans
 * never fill. A non-empty value (or the legacy aliases) = bot.
 * Callers silently drop the submission with a generic success so
 * the bot learns nothing.
 */
export function isHoneypotTripped(body: Record<string, unknown> | null): boolean {
  if (!body) return false;
  for (const field of ['sk_hp_website', 'honeypot', '_hp']) {
    const v = body[field];
    if (typeof v === 'string' && v.trim().length > 0) return true;
  }
  return false;
}
