// Stage 3 M3 — plain-text/XML/HTML responses for the sitemap,
// robots and store-og handlers. ApiResponse only types
// status/json/setHeader (the JSON contract every other handler
// uses); the Vercel Node response also carries send/end, used here
// with an explicit Content-Type set first so send() never guesses
// text/html for XML/plain bodies.
import type { ApiRequest, ApiResponse } from './server.ts';
import {
  CACHE_POLICIES,
  publicCacheControl,
  setNoStore,
  setPublicCache,
  type PublicCachePolicy,
} from './cache-headers.ts';

export const SEO_CACHE_CONTROL = publicCacheControl(CACHE_POLICIES.seo);

type TextResponse = ApiResponse & {
  send?: (body: string) => void;
  end?: (body?: string) => void;
};

/** True when the method was rejected (405 already sent, no-store). */
export function rejectNonGet(req: ApiRequest, res: ApiResponse): boolean {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return false;
  res.setHeader('Allow', 'GET, HEAD');
  sendText(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed\n', null);
  return true;
}

/**
 * Send a text/XML/HTML body. `cache` is the public CDN policy for
 * this response, or null for no-store (errors, 405s, degraded
 * upstreams that must not be pinned in a shared cache). Defaults
 * to the SEO policy so sitemap/robots callers stay unchanged;
 * handler headers override the vercel.json /api/(.*) no-store
 * default on Vercel (see cache-headers.ts for the precedence proof).
 */
export function sendText(
  res: ApiResponse,
  status: number,
  contentType: string,
  body: string,
  cache: PublicCachePolicy | null = CACHE_POLICIES.seo,
): void {
  const textRes = res as TextResponse;
  res.setHeader('Content-Type', contentType);
  if (cache) {
    setPublicCache(res, cache);
  } else {
    setNoStore(res);
  }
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
