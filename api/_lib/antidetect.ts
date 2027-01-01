// Same-country antidetect consistency (Part 3). Coarse signals
// only — a contradiction flags step-up, never a silent trust.
import { createHmac } from 'node:crypto';
import { env, header, type ApiRequest } from './server.ts';
import { parseUaFamily } from './session-binding.ts';

export interface ClientEnv { tz?: string; lang?: string; platform?: string; webdriver?: boolean }

export function parseClientEnv(raw: string): ClientEnv {
  try { const v = JSON.parse(raw) as ClientEnv; return typeof v === 'object' && v ? v : {}; }
  catch { return {}; }
}

const OS_OF_UA = (ua: string): string => parseUaFamily(ua).split('+')[0] ?? 'other-os';
const normPlatform = (p: string): string => {
  const s = p.replace(/"/g, '').trim().toLowerCase();
  return s === 'macos' ? 'macos' : s === 'windows' ? 'windows'
    : s === 'android' ? 'android' : s === 'ios' ? 'ios' : s === 'linux' ? 'linux' : s;
};

export interface EnvVerdict { suspect: boolean; reasons: string[]; envHash: string }

export function assessEnvironment(input: {
  userAgent: string; secChPlatform: string; clientEnv: ClientEnv; country: string;
}): EnvVerdict {
  const reasons: string[] = [];
  const uaOs = OS_OF_UA(input.userAgent);
  const chOs = normPlatform(input.secChPlatform || '');
  if (chOs && uaOs !== 'other-os' && chOs !== uaOs) reasons.push('sec_ch_platform_contradicts_ua');
  if (input.clientEnv.webdriver === true) reasons.push('webdriver');
  if (/headless/i.test(input.userAgent)) reasons.push('headless_ua');
  const pepper = (env().DEVICE_PEPPER || env().SESSION_BINDING_PEPPER || 'env-unconfigured').trim();
  const envHash = createHmac('sha256', pepper).update(JSON.stringify({
    ua: parseUaFamily(input.userAgent), cc: input.country,
    tz: input.clientEnv.tz ?? '', lang: input.clientEnv.lang ?? '',
    platform: chOs,
  })).digest('hex').slice(0, 32);
  return { suspect: reasons.length > 0, reasons, envHash };
}

export const assessRequestEnvironment = (req: ApiRequest): EnvVerdict => assessEnvironment({
  userAgent: header(req, 'user-agent'),
  secChPlatform: header(req, 'sec-ch-ua-platform'),
  clientEnv: parseClientEnv(header(req, 'x-client-env')),
  country: header(req, 'x-vercel-ip-country').trim().toUpperCase(),
});
