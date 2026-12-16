// Sketch Order — Module 1 lazy Turnstile widget.
//
// Mounted ONLY inside the protected forms (never app-wide), so
// api.js loads on first need. Managed + interaction-only: invisible
// for ordinary humans, a challenge appears only when Cloudflare
// wants interaction. The token is single-use — owners must call the
// reset ref after every submit attempt (success or failure) so the
// next attempt gets a fresh token. Submit blocking goes through
// turnstileLocalBlock() in the loader: enforced actions block while
// configured-but-tokenless (TURNSTILE_WAIT_AR); in monitor mode the
// submit proceeds tokenless and the server verifies + logs.
//
// Unconfigured (no VITE_TURNSTILE_SITE_KEY) renders nothing and
// never calls onToken with a token; forms then submit tokenless and
// the server (no TURNSTILE_SECRET_KEY) lets them through — the pair
// is configured together, see .env.example.
import React, { useEffect, useRef, useState } from 'react';
import {
  TURNSTILE_FAILED_AR,
  TURNSTILE_SITE_KEY,
  loadTurnstile,
  turnstileClientEnforcedFor,
  type TurnstileAction,
} from '../../utils/turnstile-loader';

/** Monitor-mode failure copy: honest, but the form still submits. */
const TURNSTILE_MONITOR_FAILED_AR =
  'التحقق الأمني مش متاح دلوقتي — تقدر تكمّل وتبعت عادي.';

export interface TurnstileWidgetProps {
  /** Server-verified action name (must match api/_lib/turnstile.ts). */
  action: TurnstileAction;
  /** Called with the fresh token, or null on expiry/error/reset. */
  onToken: (token: string | null) => void;
  theme?: 'light' | 'dark' | 'auto';
  /** BCP-47-ish language for the challenge UI (platform ar/en). */
  language?: string;
  /**
   * Owner-held reset handle: after each submit attempt call
   * resetRef.current?.() to mint a fresh single-use token.
   */
  resetRef?: React.MutableRefObject<(() => void) | null>;
  className?: string;
}

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  action,
  onToken,
  theme = 'auto',
  language,
  resetRef,
  className,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [failed, setFailed] = useState(false);
  const [retrySeq, setRetrySeq] = useState(0);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let cancelled = false;
    setFailed(false);
    void loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        // A re-render (theme/lang/retry) replaces the old widget.
        if (widgetIdRef.current) {
          try {
            api.remove(widgetIdRef.current);
          } catch {
            // already gone
          }
          widgetIdRef.current = null;
        }
        containerRef.current.innerHTML = '';
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme,
          language: language || undefined,
          appearance: 'interaction-only',
          size: 'flexible',
          retry: 'auto',
          // Expired tokens (5 min) refresh themselves; the callback
          // below also clears our copy so a stale token never submits.
          'refresh-expired': 'auto',
          callback: (token) => {
            if (!cancelled) onTokenRef.current(token);
          },
          'expired-callback': () => {
            if (!cancelled) onTokenRef.current(null);
          },
          'timeout-callback': () => {
            if (!cancelled) onTokenRef.current(null);
          },
          'error-callback': () => {
            if (cancelled) return;
            onTokenRef.current(null);
            // Countable, PII-free: widget failures are otherwise
            // invisible until a submit hits the local gate.
            console.warn(
              `[turnstile-client] widget-failed action=${action} enforced=${turnstileClientEnforcedFor(action)}`,
            );
            setFailed(true);
          },
        });
        if (resetRef) {
          resetRef.current = () => {
            onTokenRef.current(null);
            if (widgetIdRef.current && window.turnstile) {
              try {
                window.turnstile.reset(widgetIdRef.current);
              } catch {
                // widget already removed; next mount re-renders
              }
            }
          };
        }
      })
      .catch(() => {
        if (cancelled) return;
        onTokenRef.current(null);
        console.warn(
          `[turnstile-client] widget-failed action=${action} enforced=${turnstileClientEnforcedFor(action)}`,
        );
        setFailed(true);
      });
    return () => {
      cancelled = true;
      if (resetRef) resetRef.current = null;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // already gone
        }
        widgetIdRef.current = null;
      }
    };
    // theme/language changes re-render the widget in place.
  }, [action, theme, language, resetRef, retrySeq]);

  if (!TURNSTILE_SITE_KEY) return null;

  return (
    <div className={className} data-turnstile-action={action}>
      <div ref={containerRef} />
      {failed && (
        <p
          role="alert"
          className={`mt-1.5 text-[11px] font-black leading-relaxed ${
            turnstileClientEnforcedFor(action)
              ? 'text-red-600 dark:text-red-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          {turnstileClientEnforcedFor(action)
            ? TURNSTILE_FAILED_AR
            : TURNSTILE_MONITOR_FAILED_AR}{' '}
          <button
            type="button"
            className="underline"
            onClick={() => setRetrySeq((n) => n + 1)}
          >
            إعادة المحاولة
          </button>
        </p>
      )}
    </div>
  );
};

export default TurnstileWidget;
