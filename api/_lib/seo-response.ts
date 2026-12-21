// Stage 3 M3 — plain-text/XML responses for the sitemap + robots
// handlers. ApiResponse only types status/json/setHeader (the JSON
// contract every other handler uses); the Vercel Node response also
// carries send/end, used here with an explicit Content-Type set
// first so send() never guesses text/html for XML/plain bodies.
import type { ApiRequest, ApiResponse } from './server.ts';

export const SEO_CACHE_CONTROL =
  'public, s-maxage=3600, stale-while-revalidate=86400';

type TextResponse = ApiResponse & {
  send?: (body: string) => void;
  end?: (body?: string) => void;
};

/** True when the method was rejected (405 already sent). */
export function rejectNonGet(req: ApiRequest, res: ApiResponse): boolean {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return false;
  res.setHeader('Allow', 'GET, HEAD');
  sendText(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed\n');
  return true;
}

export function sendText(
  res: ApiResponse,
  status: number,
  contentType: string,
  body: string,
): void {
  const textRes = res as TextResponse;
  res.setHeader('Content-Type', contentType);
  // Overrides the router's blanket no-store: sitemap/robots are
  // public, cacheable documents (CDN s-maxage + SWR).
  res.setHeader('Cache-Control', SEO_CACHE_CONTROL);
  res.status(status);
  if (typeof textRes.send === 'function') {
    textRes.send(body);
    return;
  }
  if (typeof textRes.end === 'function') {
    textRes.end(body);
    return;
  }
  // No text channel (should not happen on Vercel): still answer with
  // the body rather than hanging the crawler.
  res.json({ ok: status < 400, body });
}
