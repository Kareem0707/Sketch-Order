import type { LiveDnsCheckResult, VercelConfig, VercelDomainRecord } from '../types';

const VERCEL_ANYCAST_IPS = ['76.76.21.21', '76.76.21.22', '76.76.21.98', '76.76.21.9'];

/**
 * Retrieve Vercel API configuration from env only - Phase 2 server only
 */
 // TODO Phase 2: Vercel credentials must live on the server only. Never store a Vercel token in the browser.
export const getActiveVercelConfig = (): VercelConfig => {
  const envToken = (import.meta as any).env?.VITE_VERCEL_TOKEN;
  const envProjectId = (import.meta as any).env?.VITE_VERCEL_PROJECT_ID;
  const envTeamId = (import.meta as any).env?.VITE_VERCEL_TEAM_ID;
  return {
    token: (envToken || '').trim(),
    projectId: (envProjectId || 'sketch-order').trim(),
    teamId: (envTeamId || '').trim() || undefined,
  };
};

/**
 * Save Vercel API configuration - disabled, server only
 */
 // TODO Phase 2: Do not save Vercel credentials in localStorage. Move Vercel calls to the server.
export const saveVercelConfig = (_config: VercelConfig): void => {
  console.warn('Saving Vercel config in the browser is disabled. Vercel API calls must move to the server in Phase 2.');
};

/**
 * Check whether Vercel credentials are fully configured
 */
export const isVercelConfigured = (): boolean => {
  const config = getActiveVercelConfig();
  return !!(config.token && config.projectId && !config.token.includes('your-vercel-token'));
};

/**
 * Perform a REAL live DNS resolution via Google Public DNS-over-HTTPS (DoH)
 * This directly checks if the domain points to Vercel (76.76.21.21) on the global internet!
 */
import type { TFunction } from '../i18n';

export const checkDomainLiveDns = async (domainRaw: string, t?: TFunction): Promise<LiveDnsCheckResult> => {
  const domain = domainRaw
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .trim()
    .toLowerCase();

  const nowIso = new Date().toISOString();

  if (!domain) {
    return {
      domain: '',
      isVercelIp: false,
      resolvedIps: [],
      cnameTargets: [],
      status: 'error',
      message: t ? t('admin.vercel.invalidDomain') : 'اسم الدومين غير صحيح أو فارغ.',
      checkedAt: nowIso,
    };
  }

  try {
    // 1. Query A records from Google Public DNS
    const aUrl = `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=A`;
    const aRes = await fetch(aUrl, { headers: { Accept: 'application/json' } });
    const aData = await aRes.json();

    const resolvedIps: string[] = [];
    const cnameTargets: string[] = [];

    if (Array.isArray(aData.Answer)) {
      for (const record of aData.Answer) {
        if (record.type === 1 && record.data) {
          // Type 1 = A record (IPv4)
          resolvedIps.push(record.data.trim());
        } else if (record.type === 5 && record.data) {
          // Type 5 = CNAME record
          cnameTargets.push(record.data.trim().replace(/\.$/, ''));
        }
      }
    }

    // 2. Also check CNAME specifically if it's a subdomain
    if (domain.split('.').length > 2 && cnameTargets.length === 0) {
      try {
        const cnameUrl = `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=CNAME`;
        const cnameRes = await fetch(cnameUrl, { headers: { Accept: 'application/json' } });
        const cnameData = await cnameRes.json();
        if (Array.isArray(cnameData.Answer)) {
          for (const record of cnameData.Answer) {
            if (record.type === 5 && record.data) {
              cnameTargets.push(record.data.trim().replace(/\.$/, ''));
            }
          }
        }
      } catch {}
    }

    // Check if points to Vercel
    const pointsToVercelIp = resolvedIps.some((ip) => VERCEL_ANYCAST_IPS.includes(ip));
    const pointsToVercelCname = cnameTargets.some(
      (c) => c.includes('vercel-dns.com') || c.includes('vercel.app')
    );

    const isVercel = pointsToVercelIp || pointsToVercelCname;

    if (isVercel) {
      return {
        domain,
        isVercelIp: true,
        resolvedIps,
        cnameTargets,
        status: 'pointing_to_vercel',
        rawAnswer: aData,
        message: t ? t('admin.vercel.dnsOk', { ips: resolvedIps.join(', ') || cnameTargets.join(', ') }) : `تم التحقق الفعلي عبر Google DNS: الدومين موجه لسيرفرات Vercel بنجاح (${resolvedIps.join(', ') || cnameTargets.join(', ')}). المتجر شغال ومفعل عالمياً.`,
        checkedAt: nowIso,
      };
    }

    if (resolvedIps.length === 0 && cnameTargets.length === 0) {
      return {
        domain,
        isVercelIp: false,
        resolvedIps: [],
        cnameTargets: [],
        status: 'not_found',
        rawAnswer: aData,
        message: t ? t('admin.vercel.dnsNotFound', { domain }) : `الدومين (${domain}) غير مسجل أو لم يتم إضافة سجلات DNS له بعد. يرجى التوجه لشركة الدومين (Namecheap, GoDaddy, الخ) وإضافة سجل A بالقيمة 76.76.21.21`,
        checkedAt: nowIso,
      };
    }

    return {
      domain,
      isVercelIp: false,
      resolvedIps,
      cnameTargets,
      status: 'not_pointing',
      rawAnswer: aData,
      message: t ? t('admin.vercel.dnsWrongTarget', { ips: resolvedIps.join(', ') }) : `الدومين موجه حالياً إلى (${resolvedIps.join(', ')}). للربط بسيرفرات فيرسل، يجب تغيير سجل A إلى 76.76.21.21 أو CNAME إلى cname.vercel-dns.com`,
      checkedAt: nowIso,
    };
  } catch (err: any) {
    console.error('DNS query error:', err);
    return {
      domain,
      isVercelIp: false,
      resolvedIps: [],
      cnameTargets: [],
      status: 'error',
      message: t ? t('admin.vercel.dnsError', { error: err?.message || 'خطأ في الشبكة' }) : `تعذر الاتصال بسيرفر فحص DNS: ${err?.message || 'خطأ في الشبكة'}.`,
      checkedAt: nowIso,
    };
  }
};

 // TODO Phase 2: Direct Vercel API calls from the browser are disabled. Use a server endpoint instead.

/**
 * Test connection to Vercel API with project credentials
 */
export const testVercelConnection = async (): Promise<{ success: boolean; project?: any; error?: string }> => {
  return { success: false, error: 'TODO: Vercel API must move to a server in Phase 2 - disabled in browser.' };
};

/**
 * Real Vercel API: Add custom domain to the Vercel project
 */
export const addDomainToVercel = async (
  _domainRaw: string
): Promise<{ success: boolean; data?: VercelDomainRecord; error?: string }> => {
  return { success: false, error: 'TODO: Vercel API must move to a server in Phase 2 - disabled in browser.' };
};

/**
 * Real Vercel API: Verify custom domain on Vercel
 */
export const verifyDomainOnVercel = async (
  _domainRaw: string
): Promise<{ success: boolean; verified?: boolean; data?: any; error?: string }> => {
  return { success: false, error: 'TODO: Vercel API must move to a server in Phase 2 - disabled in browser.' };
};

/**
 * Real Vercel API: List all domains attached to this Vercel project
 */
export const listVercelProjectDomains = async (): Promise<{ success: boolean; domains?: VercelDomainRecord[]; error?: string }> => {
  return { success: false, error: 'TODO: Vercel API must move to a server in Phase 2 - disabled in browser.' };
};

/**
 * Generate Vercel CLI command for quick terminal deployment
 */
export const getVercelCliAddCommand = (domain: string): string => {
  const clean = domain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
  return `vercel domains add ${clean}`;
};
