// Sketch Order — Module 1 Cloudflare Turnstile server verification.
//
// Contract:
//   - No TURNSTILE_SECRET_KEY  -> not configured, every check passes
//     (honeypot + durable rate limits carry the anti-bot load, as
//     before). The client widget likewise renders nothing without
//     VITE_TURNSTILE_SITE_KEY; configure the pair together.
//   - Secret set               -> FAIL CLOSED for enforced actions:
//     missing / invalid / expired / wrong-action / wrong-hostname
//     tokens and siteverify outages all reject. There is no
//     "Cloudflare down, let everyone in" path.
//   - TURNSTILE_ENFORCE rollout knob (only read when secret is set):
//       unset | '1' | 'on' | 'all' | 'enforce' -> enforce every action
//       '0' | 'off' | 'monitor'                 -> verify + log only,
//                                                  never block (rollout
//                                                  observation mode)
//       'admin_login,order_submit,…'            -> enforce ONLY the
//                                                  listed actions,
//                                                  monitor the rest
//     Unknown values fail closed to enforce-all (a typo must never
//     silently disable the captcha).
//
// Verification checks beyond siteverify success:
//   - action must equal the expected action (a token minted for the
//     support form cannot be replayed against admin login)
//   - hostname must be a Sketch Order host (apex/www, localhost
//     outside production, plus TURNSTILE_ALLOWED_HOSTNAMES extras
//     for a future custom domain)
//   - challenge_ts freshness: solved within the last 5 minutes and
//     not from the future (token replay window)
//   - siteverify call capped at 4500ms; timeout = reject
import { randomUUID } from 'node:crypto';
import {
  env,
  fetchWithTimeout,
  header,
  type ApiRequest,
  type ApiResponse,
} from './server.ts';

export type TurnstileAction =
  | 'admin_login'
  | 'order_submit'
  | 'order_resend'
  | 'custom_quote'
  | 'support_guest_send'
  | 'order_track'
  | 'store_checkout'
  | 'abuse_report'
  | 'brand_preview_ai';

export const TURNSTILE_ACTIONS: readonly TurnstileAction[] = [
  'admin_login',
  'order_submit',
  'order_resend',
  'custom_quote',
  'support_guest_send',
  'order_track',
  'store_checkout',
  'abuse_report',
  'brand_preview_ai',
];

export const TURNSTILE_FAILED_AR =
  'التحقق الأمني فشل — حدّث الصفحة وكمّل خانة التحقق وحاول تاني.';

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
  /** Actions currently blocking on failure (empty in monitor/off). */
  enforcedActions: TurnstileAction[];
  allowedHostnames: string[];
}

const secret = (): string => (env().TURNSTILE_SECRET_KEY || '').trim();

function allowedHostnames(): string[] {
  const hosts = new Set(['sketchorder.vercel.app', 'www.sketchorder.vercel.app']);
  const extra = (env().TURNSTILE_ALLOWED_HOSTNAMES || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  for (const h of extra) hosts.add(h);
  const e = env();
  const isProd = e.VERCEL_ENV === 'production' || e.NODE_ENV === 'production';
  if (!isProd) {
    hosts.add('localhost');
    hosts.add('127.0.0.1');
  }
  return [...hosts];
}

/** Resolve the rollout knob for one action. */
export function turnstileEnforcedFor(action: TurnstileAction): boolean {
  if (!secret()) return false;
  const raw = (env().TURNSTILE_ENFORCE || '').trim().toLowerCase();
  if (!raw || raw === '1' || raw === 'on' || raw === 'all' || raw === 'enforce' || raw === 'true') {
    return true;
  }
  if (raw === '0' || raw === 'off' || raw === 'monitor' || raw === 'false') {
    return false;
  }
  const listed = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const known = listed.filter((s) =>
    (TURNSTILE_ACTIONS as readonly string[]).includes(s),
  );
  // A list with no recognizable action is a typo -> fail closed.
  if (!known.length) return true;
  return known.includes(action);
}

/** Admin security-card status (booleans/names only, never values). */
export function turnstileStatus(): TurnstileStatus {
  const configured = Boolean(secret());
  const enforcedActions = configured
    ? TURNSTILE_ACTIONS.filter((a) => turnstileEnforcedFor(a))
    : [];
  return {
    secretConfigured: configured,
    siteKeyConfigured: Boolean((env().VITE_TURNSTILE_SITE_KEY || '').trim()),
    mode: !configured ? 'off' : enforcedActions.length ? 'enforce' : 'monitor',
    enforcedActions,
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
  const forwarded = header(req, 'x-forwarded-for').split(',')[0]?.trim();
  const real = header(req, 'x-real-ip').trim();
  const ip = (forwarded || real || '').slice(0, 64);
  return /^[0-9a-fA-F.:]+$/.test(ip) ? ip : 'unknown';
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
 * Returns ok:true when unconfigured, when the action is in monitor
 * mode (failure logged), or when verification fully passes.
 * Enforced + any failure -> ok:false (fail closed).
 */
export async function verifyTurnstileToken(
  req: ApiRequest,
  body: Record<string, unknown> | null,
  action: TurnstileAction,
): Promise<TurnstileVerdict> {
  const key = secret();
  if (!key) return { ok: true, enforced: false, reason: 'not_configured' };
  const enforced = turnstileEnforcedFor(action);
  const verdict = (ok: boolean, reason: string): TurnstileVerdict => {
    if (!ok) {
      // Monitor mode still verifies so rollout problems surface in
      // logs before enforcement is switched on for the action.
      console.warn(
        `[turnstile] action=${action} result=fail reason=${reason} enforced=${enforced}`,
      );
    }
    return { ok: ok || !enforced, enforced, reason };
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
 * Handler guard: verify and, on enforced failure, answer the
 * standard 403 captcha shape. Returns true when the handler may
 * proceed. `extra` merges route-specific fields (stage/code/…)
 * into the error body.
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
    ok: false,
    errorCode: 'captcha_failed',
    messageAr: TURNSTILE_FAILED_AR,
    ...extra,
  });
  return false;
}
