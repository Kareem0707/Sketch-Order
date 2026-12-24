// Sketch Order — HTTP cache policy for /api responses
// (pre-launch polish, backend slice).
//
// PRECEDENCE (the critical question): vercel.json carries a blanket
//   { "source": "/api/(.*)", "Cache-Control": "no-store, max-age=0" }
// header rule. Per Vercel's CDN-cache docs, a Cache-Control header
// returned by a Vercel Function OVERRIDES the header defined for the
// same route in vercel.json — the config rule is the default, the
// function response wins. Proven live 2026-12-23 before this change:
// GET /api/platform/payment-settings answered
// `Cache-Control: public, max-age=60` (handler value, s-maxage/SWR
// consumed + stripped by the CDN, X-Vercel-Cache present) despite
// the /api/(.*) no-store rule, while /api/health answered no-store.
// Reconciliation, belt and belt:
//   1. The blanket /api/(.*) no-store rule STAYS in vercel.json as
//      the safe default for every current and future route.
//   2. Explicit vercel.json header rules for the few cacheable GET
//      routes sit AFTER it (later matching rule wins for the same
//      key), so the intent is visible in config too.
//   3. Handlers set the same values themselves (this module), which
//      is the layer that actually wins on Vercel and the only layer
//      that can vary by method/status (e.g. 405/503 stay no-store
//      even on a cacheable route — config rules cannot see status).
//
// POLICY: public CDN caching ONLY for responses that are identical
// for every caller, carry no cookie/auth/personal data, and are
// GET/HEAD. Everything else — admin, auth, checkout, Turnstile
// flows, support, order tracking, AI, uploads, mutations — is
// no-store (router default, handlers repeat it). Vary policy: the
// router sets `Vary: Origin` wherever it may issue an origin-
// dependent CORS grant, so a cached copy can never replay one
// origin's grant to another (platform/payment-settings keeps it —
// the SPA fetches it across the apex/www pair). The public SEO
// routes (sitemap, robots, store-og) get NO CORS grant and no
// `Vary: Origin`: byte-identical for every caller, and an Origin
// variant per value only fragments the shared cache. store-og alone
// sends `Vary: User-Agent` because /store/:slug is UA-conditional
// (crawler OG card vs human SPA shell) and the rewrite condition is
// not a documented cache-key input.
import type { ApiResponse } from './server.ts';

export const NO_STORE = 'no-store, max-age=0';

export interface PublicCachePolicy {
  /** Shared-cache (CDN) freshness, seconds. */
  sMaxAge: number;
  /** Stale-while-revalidate window past sMaxAge, seconds. */
  staleWhileRevalidate: number;
  /** Browser freshness, seconds. Omit = browsers revalidate. */
  maxAge?: number;
}

/** `public, [max-age=N, ]s-maxage=N, stale-while-revalidate=N` */
export function publicCacheControl(policy: PublicCachePolicy): string {
  const parts = ['public'];
  if (policy.maxAge !== undefined) parts.push(`max-age=${policy.maxAge}`);
  parts.push(`s-maxage=${policy.sMaxAge}`);
  parts.push(`stale-while-revalidate=${policy.staleWhileRevalidate}`);
  return parts.join(', ');
}

/**
 * Set Cache-Control + CDN-Cache-Control to the same public policy.
 * CDN-Cache-Control (RFC 9213 targeted header, Vercel-documented
 * alongside s-maxage) pins the policy for shared caches even if a
 * downstream layer rewrites Cache-Control for browsers.
 */
export function setPublicCache(
  res: ApiResponse,
  policy: PublicCachePolicy,
): void {
  const value = publicCacheControl(policy);
  res.setHeader('Cache-Control', value);
  res.setHeader('CDN-Cache-Control', value);
}

export function setNoStore(res: ApiResponse): void {
  res.setHeader('Cache-Control', NO_STORE);
  // A CDN-Cache-Control from an earlier layer must never resurrect
  // caching on a no-store response.
  res.setHeader('CDN-Cache-Control', NO_STORE);
}

/**
 * The complete cacheable inventory (everything not listed here is
 * no-store; see the route table in the pre-launch report):
 *  - sitemap / robots: store list + static text, changes on store
 *    approval — 1h CDN, 1d SWR (unchanged from Stage 3).
 *  - platform/payment-settings: env-published payment numbers,
 *    change only on env flip + redeploy — 5m CDN, 60s browser/SWR
 *    (unchanged values, CDN header added).
 *  - store-og: crawler OG card for one live store — 10m CDN, 1h
 *    SWR; a renamed store / new hero propagates within ~10m.
 * Health is deliberately NOT here: its body depends on the admin
 * session cookie (full diagnostics vs {ok,status}) and a cached
 * green light is a lie — no-store, always.
 */
export const CACHE_POLICIES = {
  seo: { sMaxAge: 3600, staleWhileRevalidate: 86400 },
  seoDegraded: { sMaxAge: 60, staleWhileRevalidate: 300 },
  paymentSettings: { maxAge: 60, sMaxAge: 300, staleWhileRevalidate: 60 },
  pricing: { maxAge: 0, sMaxAge: 60, staleWhileRevalidate: 60 },
  storeOg: { sMaxAge: 600, staleWhileRevalidate: 3600 },
  storeOgNotFound: { sMaxAge: 60, staleWhileRevalidate: 300 },
} as const satisfies Record<string, PublicCachePolicy>;
