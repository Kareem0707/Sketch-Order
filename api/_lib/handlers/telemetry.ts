// TEL-1 (Pass B, 2026-12-16): POST /api/telemetry — scrubbed client
// error sink. The client (src/lib/telemetry.ts) already scrubs; this
// handler re-scrubs and allowlists server-side because a hostile
// client can POST anything. Only coarse fields survive into the log:
// kind/name/message/stack (scrubbed, truncated), route KIND, lang, UA
// family. No IP, headers, cookies, slugs, or identifiers are logged.
// Sink is the platform log (Vercel) — no DB table, no SQL needed.
import { isSameOrigin, parseBody, str, type ApiRequest, type ApiResponse } from '../server.ts';
import { enforceRateLimit } from '../rate-limit.ts';

const KINDS = new Set(['render', 'error', 'unhandledrejection', 'chunk']);
const ROUTES = new Set([
  'home', 'templates', 'studio', 'store', 'demo', 'portal',
  'admin', 'track', 'privacy',
]);
const UAS = new Set(['ios', 'android', 'windows', 'mac', 'other']);

/** Server-side re-scrub (mirrors the client scrubber). */
export function scrubServerTelemetryText(input: string): string {
  return String(input ?? '')
    .replace(/https?:\/\/[^\s)'"]+/g, (url) => {
      try {
        const u = new URL(url);
        return `${u.origin}${u.pathname.replace(/\/(store|portal|demo)\/[^/]+/g, '/$1/:slug')}`;
      } catch {
        return '[url]';
      }
    })
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\b(SK|ORD)-[A-Za-z0-9-]+\b/gi, '[order]')
    .replace(/(\+?\d[\d\s-]{7,}\d)/g, '[number]')
    .replace(/[A-Za-z0-9_-]{24,}/g, '[token]')
    .slice(0, 300);
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if ((req.method ?? '').toUpperCase() !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed' });
    return;
  }
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin' });
    return;
  }
  if (!(await enforceRateLimit(req, res, { bucket: 'telemetry', limit: 30, windowSec: 60 }))) {
    return;
  }
  const body = parseBody(req) ?? {};
  const kind = KINDS.has(str(body.kind, 30)) ? str(body.kind, 30) : 'error';
  const route = ROUTES.has(str(body.route, 30)) ? str(body.route, 30) : 'home';
  const ua = UAS.has(str(body.ua, 20)) ? str(body.ua, 20) : 'other';
  const lang = /^[a-z]{2}$/.test(str(body.lang, 5)) ? str(body.lang, 5) : 'ar';
  const report = {
    kind,
    name: scrubServerTelemetryText(str(body.name, 120)).slice(0, 60),
    message: scrubServerTelemetryText(str(body.message, 600)),
    stack: scrubServerTelemetryText(str(body.stack, 1600)).slice(0, 800),
    route,
    lang,
    ua,
    at: new Date().toISOString(),
  };
  // Structured single-line log; Vercel log search keys on the prefix.
  console.error(`[client-telemetry] ${JSON.stringify(report)}`);
  res.status(202).json({ ok: true });
}
