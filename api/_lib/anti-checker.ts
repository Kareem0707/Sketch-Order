// OpenBullet/SilverBullet config-checker controls (Part 3).
// Hard rejects only for cross-site / wrong content-type; missing
// Sec-Fetch from a claimed modern browser is enforced only when
// ANTI_CHECKER_STRICT=true (zero-lockout until client verified).
import { env, header, type ApiRequest } from './server.ts';

export interface CheckerVerdict { ok: boolean; reason?: string }

export function assessAuthRequest(input: {
  method: string; contentType: string; secFetchSite: string;
  secFetchMode: string; userAgent: string; strict: boolean;
}): CheckerVerdict {
  if (input.method.toUpperCase() !== 'POST') return { ok: true };
  if (!/^application\/json\b/i.test(input.contentType)) return { ok: false, reason: 'content_type' };
  if (input.secFetchSite === 'cross-site') return { ok: false, reason: 'cross_site_fetch' };
  const claimsModern = /chrome\/|edg\//i.test(input.userAgent) && !/crios/i.test(input.userAgent);
  if (input.strict && claimsModern && (!input.secFetchSite || !input.secFetchMode)) {
    return { ok: false, reason: 'missing_fetch_metadata' };
  }
  return { ok: true };
}

export const antiCheckerStrict = (): boolean =>
  (env().ANTI_CHECKER_STRICT || '').trim().toLowerCase() === 'true';

export const checkAuthRequest = (req: ApiRequest): CheckerVerdict => assessAuthRequest({
  method: req.method ?? 'GET',
  contentType: header(req, 'content-type'),
  secFetchSite: header(req, 'sec-fetch-site'),
  secFetchMode: header(req, 'sec-fetch-mode'),
  userAgent: header(req, 'user-agent'),
  strict: antiCheckerStrict(),
});

/** Uniform oracle-free auth failure body (same keys/status). */
export const uniformAuthFailure = () => ({
  ok: false, errorCode: 'invalid_credentials',
  messageAr: 'بيانات الدخول غير صحيحة.',
});
