// Anti-infostealer cookie binding (Part 2 tailored, 2027-01-02).
// cc = x-vercel-ip-country (trusted edge header only), ua = coarse
// os+browser family HMAC. Hard anomaly ONLY when BOTH change, so
// travel alone or a browser update alone never false-positives.
import { createHmac } from 'node:crypto';
import { env, header, type ApiRequest } from './server.ts';

export interface SessionBinding { cc: string; ua: string }

export function parseUaFamily(ua: string): string {
  const s = ua.toLowerCase();
  const os = /iphone|ipad|ios/.test(s) ? 'ios'
    : /android/.test(s) ? 'android'
    : /windows/.test(s) ? 'windows'
    : /macintosh|mac os/.test(s) ? 'macos'
    : /linux/.test(s) ? 'linux' : 'other-os';
  const browser = /edg\//.test(s) ? 'edge'
    : /opr\/|opera/.test(s) ? 'opera'
    : /firefox\//.test(s) ? 'firefox'
    : /crios|chrome\//.test(s) ? 'chrome'
    : /safari\//.test(s) ? 'safari' : 'other-browser';
  return `${os}+${browser}`;
}

function pepper(): string {
  const e = env();
  return (e.SESSION_BINDING_PEPPER || e.ADMIN_SESSION_SECRET || e.ADMIN_API_SECRET || '').trim();
}

export const uaFamilyHash = (ua: string): string =>
  createHmac('sha256', pepper() || 'sketch-binding-unconfigured')
    .update(parseUaFamily(ua)).digest('hex').slice(0, 16);

export function bindingFor(req: ApiRequest): SessionBinding {
  const ccRaw = header(req, 'x-vercel-ip-country').trim().toUpperCase();
  return {
    cc: /^[A-Z]{2}$/.test(ccRaw) ? ccRaw : '',
    ua: uaFamilyHash(header(req, 'user-agent')),
  };
}

/** True only when country AND ua-family both changed (both known). */
export function isHardAnomaly(
  stored: Partial<SessionBinding> | undefined,
  current: SessionBinding,
): boolean {
  if (!stored?.cc || !current.cc || !stored.ua) return false;
  return stored.cc !== current.cc && stored.ua !== current.ua;
}
