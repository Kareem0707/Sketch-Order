// Sketch Order — referral system client (2026-12-15).
//
// Every active store's referral coupon is {SLUG}SK (config/referral,
// shared with the API): the buyer gets 10% in platform checkout, the
// referrer is credited when the referred store is approved/paid, and
// 2 credited referrals unlock the free 2nd-template claim + the
// structure/layout editor (Studio + portal, locked before that).
//
// Validation prefers POST /api/referral (authoritative, self-referral
// aware) and falls back to the public active-store lookup + the
// validate_referral_code RPC, so checkout still validates before the
// referral SQL runs. Status/claim are owner-scoped API calls with the
// same verified identity as user sync (Supabase session Bearer and/or
// the tab-session GIS credential — a bare email is never sent as proof).
import { useCallback, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabase';
import { isPlatformAdminEmail } from '../../config/admin-auth';
import {
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_UNLOCK_THRESHOLD,
  isReferralCodeShape,
  normalizeReferralCode,
  parseReferralCode,
  referralCodeForSlug,
} from '../../config/referral';

export {
  REFERRAL_DISCOUNT_PCT,
  REFERRAL_UNLOCK_THRESHOLD,
  isReferralCodeShape,
  normalizeReferralCode,
  parseReferralCode,
  referralCodeForSlug,
};

export interface ReferralValidationResult {
  valid: boolean;
  reason: 'ok' | 'not_referral_code' | 'store_not_found' | 'store_not_active' | 'self_referral';
  code: string;
  discountPct: number | null;
  referrerSlug: string;
  referrerStoreName: string;
  source: 'api' | 'rpc' | 'cloud' | 'none';
}

/** Validate a typed referral code for this buyer (checkout). */
export async function validateReferralCode(
  rawCode: string,
  buyer: { slug?: string; email?: string } = {},
): Promise<ReferralValidationResult> {
  const code = normalizeReferralCode(rawCode);
  const referrerSlug = parseReferralCode(code);
  const base: ReferralValidationResult = {
    valid: false,
    reason: 'not_referral_code',
    code,
    discountPct: null,
    referrerSlug,
    referrerStoreName: '',
    source: 'none',
  };
  if (!referrerSlug) return base;

  try {
    const res = await fetch('/api/referral', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'validate',
        code,
        buyerSlug: buyer.slug ?? '',
        buyerEmail: buyer.email ?? '',
      }),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && body && body.ok === true) {
      const valid = body.valid === true;
      return {
        valid,
        reason: (typeof body.reason === 'string'
          ? body.reason
          : valid
            ? 'ok'
            : 'store_not_found') as ReferralValidationResult['reason'],
        code,
        discountPct: valid ? REFERRAL_DISCOUNT_PCT : null,
        referrerSlug,
        referrerStoreName:
          typeof body.referrerStoreName === 'string' ? body.referrerStoreName : '',
        source: 'api',
      };
    }
  } catch {
    // API unreachable — public fallbacks below.
  }

  if (isSupabaseConfigured && supabase) {
    // SECURITY DEFINER RPC (referral-system.sql): active store -> ok.
    try {
      const { data, error } = await supabase.rpc('validate_referral_code', {
        p_code: code,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0] as {
          status?: string;
          referrer_store_name?: string | null;
        };
        if (row.status === 'ok' || row.status === 'inactive') {
          const self =
            (buyer.slug ?? '').trim().toLowerCase() === referrerSlug;
          return {
            valid: row.status === 'ok' && !self,
            reason: self
              ? 'self_referral'
              : row.status === 'ok'
                ? 'ok'
                : 'store_not_active',
            code,
            discountPct:
              row.status === 'ok' && !self ? REFERRAL_DISCOUNT_PCT : null,
            referrerSlug,
            referrerStoreName: row.referrer_store_name ?? '',
            source: 'rpc',
          };
        }
        return { ...base, reason: 'store_not_found', source: 'rpc' };
      }
    } catch {
      // RPC missing pre-SQL — direct public lookup below.
    }
    // Active stores are public (storefront); owner_email is only
    // compared locally for the self-referral message, the server
    // re-checks authoritatively at submit either way.
    try {
      const { data, error } = await supabase
        .from('tenant_stores')
        .select('subdomain,brand_name,owner_email,status')
        .eq('subdomain', referrerSlug)
        .maybeSingle();
      if (!error && data) {
        const self =
          (buyer.slug ?? '').trim().toLowerCase() === referrerSlug ||
          (!!buyer.email &&
            typeof data.owner_email === 'string' &&
            data.owner_email.trim().toLowerCase() ===
              buyer.email.trim().toLowerCase());
        const active = data.status === 'active';
        return {
          valid: active && !self,
          reason: self ? 'self_referral' : active ? 'ok' : 'store_not_active',
          code,
          discountPct: active && !self ? REFERRAL_DISCOUNT_PCT : null,
          referrerSlug,
          referrerStoreName: typeof data.brand_name === 'string' ? data.brand_name : '',
          source: 'cloud',
        };
      }
      if (!error) return { ...base, reason: 'store_not_found', source: 'cloud' };
    } catch {
      // Offline — report not found; checkout shows the invalid copy.
    }
  }
  return { ...base, reason: 'store_not_found' };
}

// ---------------------------------------------------------------------------
// Owner status + free-template claim (verified identity, like userSync)
// ---------------------------------------------------------------------------

export interface ReferralStoreStatus {
  slug: string;
  brandName: string;
  status: string;
  referralCode: string;
  credited: number;
  pending: number;
}

export interface ReferralStatus {
  email: string;
  stores: ReferralStoreStatus[];
  creditedCount: number;
  pendingCount: number;
  threshold: number;
  unlocked: boolean;
  isAdmin: boolean;
  claim: { storeSlug: string; templateSlug: string; claimedAt: string } | null;
  claimAvailable: boolean;
  schemaMissing: boolean;
  referrals: {
    referredSlug: string;
    status: string;
    creditedAt: string | null;
    createdAt: string | null;
  }[];
}

async function authPayload(): Promise<{
  headers: Record<string, string>;
  credential: string;
  hasIdentity: boolean;
}> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let hasIdentity = false;
  try {
    const { data } = (await supabase?.auth.getSession()) ?? {
      data: { session: null },
    };
    if (data.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
      hasIdentity = true;
    }
  } catch {
    // GIS credential below may still identify the owner.
  }
  let credential = '';
  try {
    credential = sessionStorage.getItem('sketch_google_credential') ?? '';
  } catch {
    credential = '';
  }
  if (credential) hasIdentity = true;
  return { headers, credential, hasIdentity };
}

async function postReferral(
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; body: Record<string, unknown> | null }> {
  const { headers, credential, hasIdentity } = await authPayload();
  if (!hasIdentity) return { ok: false, body: null };
  try {
    const res = await fetch('/api/referral', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...payload,
        ...(credential ? { credential } : {}),
      }),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok && body?.ok === true, body };
  } catch {
    return { ok: false, body: null };
  }
}

function sanitizeStatus(raw: unknown): ReferralStatus | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0;
  const stores = Array.isArray(r.stores)
    ? (r.stores as Record<string, unknown>[]).map((s) => ({
        slug: typeof s.slug === 'string' ? s.slug : '',
        brandName: typeof s.brandName === 'string' ? s.brandName : '',
        status: typeof s.status === 'string' ? s.status : '',
        referralCode:
          typeof s.referralCode === 'string'
            ? s.referralCode
            : referralCodeForSlug(typeof s.slug === 'string' ? s.slug : ''),
        credited: num(s.credited),
        pending: num(s.pending),
      }))
    : [];
  const claimRaw =
    r.claim && typeof r.claim === 'object'
      ? (r.claim as Record<string, unknown>)
      : null;
  return {
    email: typeof r.email === 'string' ? r.email : '',
    stores,
    creditedCount: num(r.creditedCount),
    pendingCount: num(r.pendingCount),
    threshold: num(r.threshold) || REFERRAL_UNLOCK_THRESHOLD,
    unlocked: r.unlocked === true,
    isAdmin: r.isAdmin === true,
    claim: claimRaw
      ? {
          storeSlug: typeof claimRaw.storeSlug === 'string' ? claimRaw.storeSlug : '',
          templateSlug:
            typeof claimRaw.templateSlug === 'string' ? claimRaw.templateSlug : '',
          claimedAt: typeof claimRaw.claimedAt === 'string' ? claimRaw.claimedAt : '',
        }
      : null,
    claimAvailable: r.claimAvailable === true,
    schemaMissing: r.schemaMissing === true,
    referrals: Array.isArray(r.referrals)
      ? (r.referrals as Record<string, unknown>[]).map((x) => ({
          referredSlug: typeof x.referredSlug === 'string' ? x.referredSlug : '',
          status: typeof x.status === 'string' ? x.status : 'pending',
          creditedAt: typeof x.creditedAt === 'string' ? x.creditedAt : null,
          createdAt: typeof x.createdAt === 'string' ? x.createdAt : null,
        }))
      : [],
  };
}

/** Owner referral status, or null when signed out / unreachable. */
export async function fetchReferralStatus(): Promise<ReferralStatus | null> {
  const { ok, body } = await postReferral({ action: 'status' });
  return ok && body ? sanitizeStatus(body.referral) : null;
}

export interface ClaimFreeTemplateResult {
  ok: boolean;
  messageAr: string;
  status: ReferralStatus | null;
}

/** Claim (and apply) the free 2nd template for one of my stores. */
export async function claimFreeTemplate(
  storeSlug: string,
  templateSlug: string,
): Promise<ClaimFreeTemplateResult> {
  const { ok, body } = await postReferral({
    action: 'claim',
    storeSlug,
    templateSlug,
  });
  return {
    ok,
    messageAr:
      typeof body?.messageAr === 'string'
        ? body.messageAr
        : 'حصلت مشكلة أثناء الاستلام — حاول تاني.',
    status: body ? sanitizeStatus(body.referral) : null,
  };
}

/**
 * Layout-unlock hook for Studio/portal. Locked until the verified
 * owner status says 2+ credited referrals; the platform admin is
 * never locked out of supporting a client. `emailHint` (stored
 * Google profile / portal gate email) only drives the admin bypass
 * and refetch-on-account-change — the status itself is server-verified.
 */
export function useReferralStatus(emailHint?: string | null): {
  status: ReferralStatus | null;
  loading: boolean;
  unlocked: boolean;
  refresh: () => void;
} {
  const [status, setStatus] = useState<ReferralStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    // Never carry the previous account's credited count / unlock
    // into a new identity while the fresh status loads.
    setStatus(null);
    setLoading(true);
    void fetchReferralStatus().then((next) => {
      if (cancelled) return;
      setStatus(next);
      setLoading(false);
    });
    const onGoogleChange = () => refresh();
    window.addEventListener('sketch-client-google-change', onGoogleChange);
    return () => {
      cancelled = true;
      window.removeEventListener('sketch-client-google-change', onGoogleChange);
    };
  }, [emailHint, tick, refresh]);

  const unlocked =
    isPlatformAdminEmail(emailHint) || status?.unlocked === true;
  return { status, loading, unlocked, refresh };
}
