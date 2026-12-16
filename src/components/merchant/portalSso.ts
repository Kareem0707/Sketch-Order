import { safeJsonParse } from '../../lib/safe';
// Merchant-portal SSO pass-through — pure decision helpers.
//
// One identity, two artifacts: the GIS profile mirrored in
// localStorage ('sketch_customer_google_account', navbar / مواقعي /
// order form) and the Supabase session (the JWT RLS checks against
// tenant_stores.owner_email). A signed-in user must never be shown a
// second Google gate just because only one artifact exists:
//
//  - Supabase session present  -> gateEmail is set; runGate resolves
//    straight to portal / pending / choose / empty.
//  - GIS profile + a still-valid GIS ID token in sessionStorage ->
//    the portal silently exchanges it for a Supabase session
//    (supabase.auth.signInWithIdToken; Supabase verifies the token
//    server-side, so owner-only security is unchanged — the local
//    profile alone NEVER opens the portal).
//  - GIS profile, token gone/expired -> one GIS One Tap attempt; if
//    Google will not show it, the gate falls back to a single
//    "continue as <email>" Supabase OAuth button (the only path that
//    can mint a session without a live credential).
//
// These helpers are pure so the signed-in states can be verified
// headlessly with fixtures (no live Google/Supabase session needed).

export type PortalGate = 'checking' | 'signin' | 'denied' | 'choose' | 'open';
export type PortalSsoStatus = 'idle' | 'pending' | 'done' | 'failed';

const norm = (email: string | null | undefined): string =>
  (email ?? '').trim().toLowerCase();

/** Decode (NOT verify) the claims of a GIS ID token. Verification is
 *  Supabase's job during signInWithIdToken; this only decides whether
 *  an exchange attempt is worth making. Null on any malformed token. */
export function googleCredentialClaims(
  credential: string | null | undefined,
): { email: string; expMs: number } | null {
  if (!credential) return null;
  const parts = credential.split('.');
  if (parts.length < 2) return null;
  try {
    let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) base64 += '=';
    const payload = safeJsonParse(
      decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join(''),
      ),
    ) as { email?: unknown; exp?: unknown };
    const email = norm(typeof payload.email === 'string' ? payload.email : '');
    const expMs = typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
    if (!email || !expMs) return null;
    return { email, expMs };
  } catch {
    return null;
  }
}

/** A stored GIS credential is exchangeable only for the mirrored
 *  profile's own account and only while comfortably unexpired
 *  (30s skew so it cannot die mid-exchange). */
export function isExchangeableCredential(
  credential: string | null | undefined,
  profileEmail: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  const claims = googleCredentialClaims(credential);
  if (!claims) return false;
  return claims.email === norm(profileEmail) && claims.expMs > nowMs + 30_000;
}

/** Signed in on the site (mirrored profile) but no Supabase session
 *  yet, and the silent pass-through has not definitively failed:
 *  the portal must show "checking", never the Google gate. */
export function ssoPassThroughPending(input: {
  supabaseConfigured: boolean;
  authReady: boolean;
  sessionEmail: string | null | undefined;
  profileEmail: string | null | undefined;
  ssoStatus: PortalSsoStatus;
}): boolean {
  return (
    input.supabaseConfigured &&
    input.authReady &&
    !norm(input.sessionEmail) &&
    !!norm(input.profileEmail) &&
    input.ssoStatus !== 'failed' &&
    input.ssoStatus !== 'done'
  );
}

/** The Google sign-in button belongs ONLY to a genuinely signed-out
 *  gate. Signed-in surfaces (choose / empty / pending / denied as
 *  another account) get store choices, a CTA, or account switching —
 *  never a duplicate Google gate. */
export function shouldShowGoogleGate(input: {
  gate: PortalGate;
  sessionEmail: string | null | undefined;
  profileEmail: string | null | undefined;
  ssoPending: boolean;
}): boolean {
  if (input.ssoPending) return false;
  if (input.gate === 'signin') return true;
  // Denied while signed in (session or mirror) = wrong account:
  // offer switching, not signing in again. Denied signed-out still
  // needs the button.
  if (input.gate === 'denied') {
    return !norm(input.sessionEmail) && !norm(input.profileEmail);
  }
  return false;
}

export type PortalSurface =
  | 'checking'
  | 'signin'
  | 'denied'
  | 'choose'
  | 'empty'
  | 'pending'
  | 'open';

/** Which surface a resolved gate state renders. Signed-in with no
 *  store at all is an empty state with a CTA — not a store picker
 *  with zero choices and a Google button under it. */
export function resolvePortalSurface(input: {
  gate: PortalGate;
  ssoPending: boolean;
  pendingOnly: boolean;
  openedStorePending: boolean;
  myStoresCount: number;
  lifecycleLoading: boolean;
  lifecycleEntriesCount: number;
}): PortalSurface {
  if (input.openedStorePending || input.pendingOnly) return 'pending';
  if (input.ssoPending || input.gate === 'checking') return 'checking';
  if (input.gate === 'open') return 'open';
  if (input.gate === 'choose') {
    return input.myStoresCount === 0 &&
      !input.lifecycleLoading &&
      input.lifecycleEntriesCount === 0
      ? 'empty'
      : 'choose';
  }
  return input.gate;
}
