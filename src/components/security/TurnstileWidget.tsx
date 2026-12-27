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
import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  TURNSTILE_SITE_KEY,
  loadTurnstile,
  reloadTurnstileScript,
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
  appearance?: 'always' | 'interaction-only';
  /** Optional human fallback (e.g. WhatsApp) after the one retry. */
  fallbackHref?: string;
}

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  action,
  onToken,
  theme = 'auto',
  language,
  resetRef,
  className,
  appearance = 'always',
  fallbackHref,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  // True only while a token has actually been handed to the owner;
  // cleanup clears the owner's token only then, so unmounting a
  // never-ready widget cannot setState on a closing/unmounting form.
  const tokenIssuedRef = useRef(false);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  // Missing site key = failed from the start (fail-closed UI).
  const [failed, setFailed] = useState(!TURNSTILE_SITE_KEY);
  const [errorCode, setErrorCode] = useState<string | null>(TURNSTILE_SITE_KEY ? null : 'missing_site_key');
  const [retrySeq, setRetrySeq] = useState(0);
  const [retryUsed, setRetryUsed] = useState(false);

  const fail = (code?: string) => {
    tokenIssuedRef.current = false;
    onTokenRef.current(null);
    console.warn(`[turnstile-client] widget-failed action=${action} code=${code ?? 'unknown'}`);
    setErrorCode(code ?? null);
    setFailed(true);
  };

  const handleRetry = () => {
    if (retryUsed) return;
    setRetryUsed(true);
    tokenIssuedRef.current = false;
    onTokenRef.current(null);
    setFailed(!TURNSTILE_SITE_KEY);
    setErrorCode(null);
    // A failed/empty iframe cannot reliably recover via reset()
    // alone (StrictMode may have removed it while api.js loaded):
    // always do a clean remove + re-render. Reload the script only
    // when the API itself is absent (blocked/failed load).
    if (!window.turnstile) reloadTurnstileScript();
    setRetrySeq((n) => n + 1);
  };

  // Layout effect, not passive: its cleanup runs during React's
  // mutation phase, BEFORE React deletes this subtree from the DOM.
  // Turnstile mutates the container (iframe + hidden input) outside
  // React's knowledge; calling turnstile.remove() from a passive
  // cleanup raced that deletion (container already detached) and
  // could throw NotFoundError/removeChild inside api.js or leave a
  // live iframe behind. Removing the widget while the container is
  // still connected keeps every DOM mutation on nodes React is
  // about to delete in a known-empty state.
  useLayoutEffect(() => {
    if (!TURNSTILE_SITE_KEY) {
      tokenIssuedRef.current = false;
      onTokenRef.current(null);
      setFailed(true);
      if (resetRef) {
        resetRef.current = () => {
          tokenIssuedRef.current = false;
          onTokenRef.current(null);
          setRetrySeq((n) => n + 1);
        };
      }
      return () => {
        if (resetRef) resetRef.current = null;
        if (tokenIssuedRef.current) {
          tokenIssuedRef.current = false;
          onTokenRef.current(null);
        }
      };
    }
    let cancelled = false;
    setFailed(false);
    if (resetRef) {
      resetRef.current = () => {
        tokenIssuedRef.current = false;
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
        // Container children are Turnstile-owned (iframe/input),
        // never React children: clear them imperatively so a
        // re-render (retry/theme/language) starts from empty.
        containerRef.current.replaceChildren();
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme,
          language: language || undefined,
          appearance,
          size: 'normal',
          // No automatic reset/retry loop: one explicit manual
          // retry only, then the human fallback below.
          retry: 'never',
          // Manual: expiry clears the token and shows the exact
          // retry prompt instead of silently refreshing.
          'refresh-expired': 'manual',
          callback: (token) => {
            if (cancelled) return;
            setFailed(false);
            setErrorCode(null);
            tokenIssuedRef.current = true;
            onTokenRef.current(token);
          },
          'expired-callback': () => {
            if (!cancelled) fail('expired');
          },
          'timeout-callback': () => {
            if (!cancelled) fail('timeout');
          },
          'error-callback': (code) => {
            if (!cancelled) fail(code);
          },
        });
      })
      .catch(() => {
        if (!cancelled) fail('script_load_failed');
      });
    return () => {
      cancelled = true;
      if (resetRef) resetRef.current = null;
      // Never leave a stale token behind for a remounted form —
      // but only notify when one was actually issued (see
      // tokenIssuedRef): a tokenless unmount must not setState on
      // the owner mid-close.
      if (tokenIssuedRef.current) {
        tokenIssuedRef.current = false;
        onTokenRef.current(null);
      }
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // already gone
        }
        widgetIdRef.current = null;
      }
      // Belt-and-braces: whatever api.js left in the container
      // (iframe/input) goes now, while it is still connected, so
      // React's deletion sees the empty node it rendered.
      try {
        containerRef.current?.replaceChildren();
      } catch {
        // container already detached by a route-branch swap
      }
    };
    // theme/language changes re-render the widget in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, theme, language, resetRef, retrySeq, appearance]);

  return (
    <div className={className} data-turnstile-action={action}>
      <div ref={containerRef} data-turnstile-container className="flex min-h-[65px] w-full max-w-full items-center justify-center overflow-visible [&_iframe]:max-w-full" />
      {failed && (
        <p
          role="alert"
          className="mt-1.5 text-[11px] font-black leading-relaxed text-red-600 dark:text-red-400"
        >
          <span className="block">
            {errorCode?.startsWith('300') || errorCode?.startsWith('600')
              ? language === 'en'
                ? 'Cloudflare flagged this browser session. Disable ad/privacy blockers or VPN/private relay, or retry in a normal browser window.'
                : 'كلاودفلير علّم جلسة المتصفح دي. عطّل مانع الإعلانات/الخصوصية أو الـVPN وإخفاء الـIP، أو جرّب من نافذة متصفح عادية.'
              : language === 'en'
                ? 'The security check could not be completed. If an ad blocker is on, allow this site, then retry.'
                : 'تعذّر إتمام التحقق الأمني. لو مانع الإعلانات شغال، اسمح للموقع وبعدين جرّب تاني.'}
            {errorCode ? <span dir="ltr" className="mt-1 block tabular-nums">({errorCode})</span> : null}
          </span>
          {!retryUsed ? (
            <button type="button" className="mt-2 block min-h-11 underline" onClick={handleRetry}>
              {language === 'en' ? 'Retry once' : 'إعادة المحاولة مرة واحدة'}
            </button>
          ) : (
            <span className="mt-2 block">
              {language === 'en'
                ? 'Retry already used. Refresh the page in a normal browser window.'
                : 'استخدمت إعادة المحاولة. حدّث الصفحة من نافذة متصفح عادية.'}
              {fallbackHref ? (
                <a href={fallbackHref} target="_blank" rel="noreferrer" className="mt-1 flex min-h-11 items-center underline">
                  {language === 'en' ? 'Continue on WhatsApp' : 'متابعة فورية عبر الواتساب'}
                </a>
              ) : null}
            </span>
          )}
        </p>
      )}
    </div>
  );
};

export default TurnstileWidget;
