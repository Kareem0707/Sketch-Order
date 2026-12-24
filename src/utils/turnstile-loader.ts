// Sketch Order — Stage 1 Cloudflare Turnstile loader (fail-closed).
//
// The Turnstile script is NEVER in index.html: it is injected lazily
// the first time a protected form actually mounts a TurnstileWidget
// (admin gate, order modal, quote, support, track, store checkout,
// resend, uploads), so the public bundle / first paint pays nothing
// for it. Explicit rendering only (?render=explicit) — no implicit
// .cf-turnstile auto-scan, every widget is render()ed and remove()d
// by its React owner.
//
// FAIL-CLOSED, NO BYPASS: there is no submit-anyway mode
// client-side. turnstileLocalBlock blocks whenever there is no
// token — including when VITE_TURNSTILE_SITE_KEY is unset (the
// widget then cannot mint, renders the exact Arabic retry prompt,
// and the form stays disabled/blocked). ENV DEPENDENCY: production
// MUST set VITE_TURNSTILE_SITE_KEY (publishable) together with the
// server TURNSTILE_SECRET_KEY, or every protected form is locked
// by design. VITE_TURNSTILE_ENFORCE is no longer read.

// Gate constants/logic live in turnstile-gate (lite, live-store
// first paint); re-exported here for existing importers.
export {
  TURNSTILE_SITE_KEY,
  turnstileClientConfigured,
  TURNSTILE_WAIT_AR,
  TURNSTILE_FAILED_AR,
  TURNSTILE_CLIENT_ACTIONS,
  turnstileLocalBlock,
  type TurnstileAction,
} from './turnstile-gate.ts';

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
export function reloadTurnstileScript(): void {
  loadPromise = null;
  document.querySelector('script[data-sketch-turnstile]')?.remove();
  if (window.turnstile) delete window.turnstile;
}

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
