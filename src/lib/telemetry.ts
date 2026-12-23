// TEL-1 (Pass B, 2026-12-16): scrubbed client error telemetry.
//
// Before this a render crash was a silent white screen (PWA-01 added
// the boundary + a console line; nothing left the device, so Kareem
// only heard about crashes when a customer complained).
//
// Privacy contract — this is the whole point of the scrubber:
//  - NEVER send: names, phones, emails, addresses, order codes,
//    receipt/payment data, tokens, query strings, hash routes with
//    slugs, localStorage contents, or free-form user input.
//  - Send only: error name, a scrubbed+truncated message, scrubbed
//    stack frames (file:line:col, no URLs with query), the coarse
//    route KIND (home/templates/store/… — never the slug), language,
//    and a coarse UA family. No cookies, no identifiers, no session.
// Transport: navigator.sendBeacon to the same-origin /api/telemetry
// sink when present; failures are swallowed (telemetry must never
// break or slow the shop). Deduped + capped per page load so an
// error loop cannot flood.

const MAX_REPORTS_PER_LOAD = 5;
const seen = new Set<string>();
let sent = 0;
let installed = false;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Egyptian + international phone shapes, long digit runs (cards,
// order codes with digits), bearer/JWT-ish blobs, URLs with query.
const PHONE_RE = /(\+?\d[\d\s-]{7,}\d)/g;
const LONG_TOKEN_RE = /[A-Za-z0-9_-]{24,}/g;
const URL_RE = /https?:\/\/[^\s)'"]+/g;
const ORDER_CODE_RE = /\b(SK|ORD)-[A-Za-z0-9-]+\b/gi;

/** Scrub PII/secrets out of free text (exported for fixtures). */
export function scrubTelemetryText(input: string): string {
  return String(input ?? '')
    .replace(URL_RE, (url) => {
      try {
        const u = new URL(url);
        // Origin + pathname only; hash/query can carry slugs/tokens.
        return `${u.origin}${u.pathname.replace(/\/(store|portal|demo)\/[^/]+/g, '/$1/:slug')}`;
      } catch {
        return '[url]';
      }
    })
    .replace(EMAIL_RE, '[email]')
    .replace(ORDER_CODE_RE, '[order]')
    .replace(PHONE_RE, '[number]')
    .replace(LONG_TOKEN_RE, '[token]')
    .slice(0, 300);
}

/** Coarse route kind only — never a slug, query, or hash payload. */
export function coarseRouteKind(
  pathname: string = typeof location !== 'undefined' ? location.pathname : '/',
  hash: string = typeof location !== 'undefined' ? location.hash : '',
): string {
  const raw = `${pathname} ${hash}`.toLowerCase();
  if (raw.includes('secret-admin') || raw.includes('owner_admin') || raw.includes('/admin')) return 'admin';
  if (raw.includes('/store/') || raw.includes('store=')) return 'store';
  if (raw.includes('/demo/')) return 'demo';
  if (raw.includes('/portal')) return 'portal';
  if (raw.includes('/studio')) return 'studio';
  if (raw.includes('/templates')) return 'templates';
  if (raw.includes('/track')) return 'track';
  if (raw.includes('/privacy')) return 'privacy';
  return 'home';
}

function uaFamily(): string {
  try {
    const ua = navigator.userAgent;
    if (/iPhone|iPad/.test(ua)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    if (/Windows/.test(ua)) return 'windows';
    if (/Macintosh/.test(ua)) return 'mac';
    return 'other';
  } catch {
    return 'other';
  }
}

export interface TelemetryReport {
  kind: 'render' | 'error' | 'unhandledrejection' | 'chunk';
  name: string;
  message: string;
  stack?: string;
  route: string;
  lang: string;
  ua: string;
  at: string;
}

/** Build a scrubbed report (pure; exported for fixtures). */
export function buildTelemetryReport(
  kind: TelemetryReport['kind'],
  error: unknown,
  route: string = coarseRouteKind(),
  lang: string = typeof document !== 'undefined' ? document.documentElement.lang || 'ar' : 'ar',
  componentStack?: string | null,
): TelemetryReport {
  const err = error instanceof Error ? error : new Error(String(error ?? 'unknown'));
  const stack = (err.stack ?? '')
    .split('\n')
    .slice(0, 6)
    .map((line) => scrubTelemetryText(line.trim()))
    .join('\n')
    .slice(0, 800);
  // React component stack (boundary catches): component names only,
  // scrubbed + capped like everything else — it pinpoints WHICH
  // subtree crashed (the 2026-12-23 hooks crash had no component
  // attribution in telemetry, only a minified frame list).
  const componentFrames = (componentStack ?? '')
    .split('\n')
    .map((line) => scrubTelemetryText(line.trim()))
    .filter(Boolean)
    .slice(0, 8)
    .join('\n')
    .slice(0, 400);
  return {
    kind,
    name: scrubTelemetryText(err.name || 'Error').slice(0, 60),
    message: scrubTelemetryText(err.message || ''),
    ...(stack || componentFrames
      ? { stack: [stack, componentFrames].filter(Boolean).join('\n').slice(0, 1000) }
      : {}),
    route,
    lang: /^[a-z]{2}$/.test(lang) ? lang : 'ar',
    ua: uaFamily(),
    at: new Date().toISOString(),
  };
}

/** Fire-and-forget a scrubbed report. Never throws. */
export function reportClientError(
  kind: TelemetryReport['kind'],
  error: unknown,
  componentStack?: string | null,
): void {
  try {
    if (sent >= MAX_REPORTS_PER_LOAD) return;
    const report = buildTelemetryReport(
      kind,
      error,
      coarseRouteKind(),
      undefined,
      componentStack,
    );
    const key = `${report.kind}|${report.name}|${report.message}|${report.route}`;
    if (seen.has(key)) return;
    seen.add(key);
    sent += 1;
    const body = JSON.stringify(report);
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const ok = navigator.sendBeacon(
        '/api/telemetry',
        new Blob([body], { type: 'application/json' }),
      );
      if (ok) return;
    }
    void fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // Telemetry must never break the shop.
  }
}

/** Global error/rejection listeners (idempotent). */
export function installTelemetry(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event) => {
    if (event.error) reportClientError('error', event.error);
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportClientError('unhandledrejection', event.reason);
  });
}
