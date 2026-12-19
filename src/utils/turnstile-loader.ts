// Sketch Order — Module 1 Cloudflare Turnstile loader.
//
// The Turnstile script is NEVER in index.html: it is injected lazily
// the first time a protected form actually mounts a TurnstileWidget
// (admin gate, order modal, quote, support, track, store checkout,
// resend), so the public bundle / first paint pays nothing for it.
// Explicit rendering only (?render=explicit) — no implicit
// .cf-turnstile auto-scan, every widget is render()ed and remove()d
// by its React owner.
//
// Configuration: VITE_TURNSTILE_SITE_KEY (publishable). When it is
// unset the widget renders nothing and forms submit tokenless — the
// server mirrors this: verification is enforced only when
// TURNSTILE_SECRET_KEY is set (see api/_lib/turnstile.ts), so the
// pair must be configured together in Vercel env.
//
// Client mode: VITE_TURNSTILE_ENFORCE (publishable, no secret — it
// only mirrors the server's TURNSTILE_ENFORCE rollout knob so forms
// know whether a missing token may block locally). Same values as
// the server: 'monitor' | '0' | 'off' | 'false' -> never block
// locally, submit anyway (token rides along when present) and let
// the server verify + log; '1' | 'on' | 'all' | 'enforce' | 'true'
// -> block locally without a token; a comma list of actions ->
// block only those; any other non-empty value fails closed to
// block-all, mirroring the server's typo rule.
// DEFAULT WHEN UNSET: monitor (do not block locally). This is the
// one deliberate divergence from the server (where unset enforces):
// the client gate is only a UX pre-check, never the security
// boundary — in server-enforce mode a tokenless submit still gets
// the server's 403 captcha_failed, so an unset/stale client var can
// cost a nicer error message, never a bypass. Defaulting to block
// instead would keep locking out legit users whose widget fails to
// load until someone sets the var and redeploys, which is exactly
// the monitor-mode bug this fixes. Operators must still set
// VITE_TURNSTILE_ENFORCE to the same value as TURNSTILE_ENFORCE in
// Vercel env (see .env.example) so enforce mode keeps its pre-check.

export const TURNSTILE_SITE_KEY: string = (
  (import.meta.env?.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? ''
).trim();

export const turnstileClientConfigured = (): boolean => TURNSTILE_SITE_KEY.length > 0;

const TURNSTILE_CLIENT_ENFORCE_RAW: string = (
  (import.meta.env?.VITE_TURNSTILE_ENFORCE as string | undefined) ?? ''
)
  .trim()
  .toLowerCase();

/** Arabic copy shown when a form is submitted before/without a token. */
export const TURNSTILE_WAIT_AR =
  'استنى لحظة — التحقق الأمني لسه بيجهّز. لو ظهرت خانة تحقق كمّلها وبعدين ابعت تاني.';
export const TURNSTILE_FAILED_AR =
  'التحقق الأمني فشل — حدّث الصفحة وحاول تاني، أو كلّمنا واتساب لو المشكلة فضلت موجودة.';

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

export const TURNSTILE_CLIENT_ACTIONS: readonly TurnstileAction[] = [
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

/**
 * Pure mode resolution for VITE_TURNSTILE_ENFORCE (exported for the
 * fixture probe). Mirrors api/_lib/turnstile.ts turnstileEnforcedFor
 * for every non-empty value; empty/unset is monitor client-side (see
 * the header comment for why that divergence is safe).
 */
export function parseTurnstileClientEnforce(
  raw: string | undefined,
  action: TurnstileAction,
): boolean {
  const value = (raw ?? '').trim().toLowerCase();
  if (!value) return false; // unset -> monitor: never block locally
  if (value === '1' || value === 'on' || value === 'all' || value === 'enforce' || value === 'true') {
    return true;
  }
  if (value === '0' || value === 'off' || value === 'monitor' || value === 'false') {
    return false;
  }
  const listed = value.split(',').map((s) => s.trim()).filter(Boolean);
  const known = listed.filter((s) =>
    (TURNSTILE_CLIENT_ACTIONS as readonly string[]).includes(s),
  );
  // A list with no recognizable action is a typo -> fail closed,
  // exactly like the server.
  if (!known.length) return true;
  return known.includes(action);
}

/** True when this action must block locally without a token. */
export const turnstileClientEnforcedFor = (action: TurnstileAction): boolean =>
  turnstileClientConfigured() &&
  parseTurnstileClientEnforce(TURNSTILE_CLIENT_ENFORCE_RAW, action);

/**
 * The one local gate every protected form must use. Returns true
 * only when submission must stop here (site key configured, action
 * enforced client-side, and no token yet). In monitor mode a
 * tokenless submit proceeds — the caller still sends the token when
 * one is present and never fabricates one — and a countable,
 * PII-free marker is logged so widget-load failures become visible
 * in client logs instead of silently locking the user out.
 */
export function turnstileLocalBlock(
  action: TurnstileAction,
  token: string | null | undefined,
): boolean {
  if (!turnstileClientConfigured() || token) return false;
  if (parseTurnstileClientEnforce(TURNSTILE_CLIENT_ENFORCE_RAW, action)) return true;
  console.warn(`[turnstile-client] bypass monitor action=${action}`);
  return false;
}

export interface TurnstileRenderOptions {
  sitekey: string;
  action?: string;
  theme?: 'light' | 'dark' | 'auto';
  language?: string;
  /** Managed widget: challenge UI only when interaction is needed. */
  appearance?: 'always' | 'execute' | 'interaction-only';
  size?: 'normal' | 'compact' | 'flexible';
  retry?: 'auto' | 'never';
  'refresh-expired'?: 'auto' | 'manual' | 'never';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: (errorCode?: string) => void;
  'timeout-callback'?: () => void;
  'before-interactive-callback'?: () => void;
  'after-interactive-callback'?: () => void;
}

export interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
  getResponse: (widgetId?: string) => string | undefined;
  execute: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loadPromise: Promise<TurnstileApi> | null = null;

/**
 * Load api.js once (shared across every widget on the page).
 * Rejects when the script is blocked/offline so the widget can show
 * its Arabic error instead of hanging the form forever; a later
 * mount retries (the cached promise is dropped on failure).
 */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('turnstile: no window'));
  }
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-sketch-turnstile]',
    );
    const script = existing ?? document.createElement('script');
    const onLoad = () => {
      if (window.turnstile) resolve(window.turnstile);
      else {
        loadPromise = null;
        reject(new Error('turnstile: api missing after load'));
      }
    };
    const onError = () => {
      loadPromise = null;
      script.remove();
      reject(new Error('turnstile: script failed to load'));
    };
    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });
    if (!existing) {
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.dataset.sketchTurnstile = '1';
      document.head.appendChild(script);
    }
  });
  return loadPromise;
}
