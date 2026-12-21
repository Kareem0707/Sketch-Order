// Sketch Order — Stage 1 lazy Turnstile widget (fail-closed).
//
// Mounted ONLY inside protected forms (never app-wide), so api.js
// loads on first need. Managed + interaction-only: invisible for
// ordinary humans, a challenge appears only when Cloudflare wants
// interaction. The token is single-use — owners must call the reset
// ref after every submit attempt so the next attempt gets a fresh
// token, and must keep submit disabled/blocked while tokenless
// (turnstileLocalBlock in the loader blocks whenever no token).
//
// NO BYPASS: error / expired / timeout / script-load failure /
// missing VITE_TURNSTILE_SITE_KEY all clear the token and show the
// exact Arabic retry prompt with a working «إعادة المحاولة» button
// (window.turnstile.reset(widgetId), or a remount when no widget
// exists yet). Nothing here ever lets a form submit tokenless.
import React, { useEffect, useRef, useState } from 'react';
import {
  TURNSTILE_FAILED_AR,
  TURNSTILE_SITE_KEY,
  loadTurnstile,
  type TurnstileAction,
} from '../../utils/turnstile-loader';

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
  // Missing site key = failed from the start (fail-closed UI).
  const [failed, setFailed] = useState(!TURNSTILE_SITE_KEY);
  const [retrySeq, setRetrySeq] = useState(0);

  const fail = () => {
    onTokenRef.current(null);
    console.warn(`[turnstile-client] widget-failed action=${action}`);
    setFailed(true);
  };

  const handleRetry = () => {
    onTokenRef.current(null);
    setFailed(!TURNSTILE_SITE_KEY);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        return;
      } catch {
        // fall through to remount
      }
    }
    setRetrySeq((n) => n + 1);
  };

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) {
      onTokenRef.current(null);
      setFailed(true);
      if (resetRef) {
        resetRef.current = () => {
          onTokenRef.current(null);
          setRetrySeq((n) => n + 1);
        };
      }
      return () => {
        if (resetRef) resetRef.current = null;
        onTokenRef.current(null);
      };
    }
    let cancelled = false;
    setFailed(false);
    if (resetRef) {
      resetRef.current = () => {
        onTokenRef.current(null);
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.reset(widgetIdRef.current);
          } catch {
            // widget already removed; next mount re-renders
          }
        } else {
          // No live widget (load failed / not rendered yet):
          // remount so a fresh token can mint for the retry.
          setRetrySeq((n) => n + 1);
        }
      };
    }
    void loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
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
          // Manual: expiry clears the token and shows the exact
          // retry prompt instead of silently refreshing.
          'refresh-expired': 'manual',
          callback: (token) => {
            if (cancelled) return;
            setFailed(false);
            onTokenRef.current(token);
          },
          'expired-callback': () => {
            if (!cancelled) fail();
          },
          'timeout-callback': () => {
            if (!cancelled) fail();
          },
          'error-callback': () => {
            if (!cancelled) fail();
          },
        });
      })
      .catch(() => {
        if (!cancelled) fail();
      });
    return () => {
      cancelled = true;
      if (resetRef) resetRef.current = null;
      // Never leave a stale token behind for a remounted form.
      onTokenRef.current(null);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, theme, language, resetRef, retrySeq]);

  return (
    <div className={className} data-turnstile-action={action}>
      <div ref={containerRef} />
      {failed && (
        <p
          role="alert"
          className="mt-1.5 text-[11px] font-black leading-relaxed text-red-600 dark:text-red-400"
        >
          {language === 'en'
            ? 'The security check could not be completed — press “Retry” or refresh the page to continue'
            : TURNSTILE_FAILED_AR}{' '}
          <button type="button" className="underline" onClick={handleRetry}>
            {language === 'en' ? 'Retry' : 'إعادة المحاولة'}
          </button>
        </p>
      )}
    </div>
  );
};

export default TurnstileWidget;
