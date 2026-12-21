// Stage 3 M3 — dynamic /robots.txt (vercel.json rewrites it to
// /api/router?__route=robots; there is no public/robots.txt anymore
// so the Sitemap line always follows SITE_URL across the domain
// cutover). Public platform + store paths are crawlable; admin,
// portal and API surfaces are not.
import type { ApiRequest, ApiResponse } from '../server.ts';
import { rejectNonGet, sendText } from '../seo-response.ts';
import { getSiteUrl } from '../siteUrl.ts';

export function robotsTxt(): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /templates',
    'Allow: /store/',
    'Disallow: /secret-admin',
    'Disallow: /admin',
    'Disallow: /portal/',
    'Disallow: /track',
    'Disallow: /api/',
    '',
    `Sitemap: ${getSiteUrl('/sitemap.xml')}`,
    '',
  ].join('\n');
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if (rejectNonGet(req, res)) return;
  sendText(res, 200, 'text/plain; charset=utf-8', robotsTxt());
}
