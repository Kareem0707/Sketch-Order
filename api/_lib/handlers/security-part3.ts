// Part 3 routes (router-registered): device bind, merchant BFF
// exchange/refresh/logout, passkey register/auth, posture.
// Degradable pre-SQL/env: unavailable answers 503, never fake-ok,
// and no existing login path is gated until flags are turned on.
import {
  header, isSameOrigin, parseBody, str, supabaseRest,
  supabaseServiceConfig, verifyUser, type ApiRequest, type ApiResponse,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { partnerSessionCookieValue, verifyPartnerSessionToken } from '../coupon-analytics.ts';
import { isEcJwk, jwkThumbprint, type EcJwk } from '../device-proof.ts';
import { assessRequestEnvironment } from '../antidetect.ts';
import { checkAuthRequest } from '../anti-checker.ts';
import {
  merchantBffConfigured, merchantClaimsOf, merchantClearCookieHeader,
  merchantCookieHeader, mintMerchantToken,
} from '../merchant-bff.ts';
import {
  b64urlToBuf, newChallenge, parseRegistration, verifyAssertion,
} from '../webauthn.ts';
import { logSecurityEvent, readUserSecurityState } from '../security-state.ts';

const fail = (res: ApiResponse, status: number, errorCode: string, messageAr: string,
  extra: Record<string, unknown> = {}): void => {
  res.status(status).json({ ok: false, errorCode, code: errorCode.toUpperCase(), messageAr, ...extra });
};
interface Principal { type: 'admin' | 'partner' | 'merchant'; id: string; binding: string }
async function resolvePrincipal(req: ApiRequest, body: Record<string, unknown>): Promise<Principal | null> {
  const admin = await verifyAdminRequest(req).catch(() => null);
  if (admin?.ok) return { type: 'admin', id: admin.email, binding: `admin:${admin.claims.session_version}:${admin.claims.iat}` };
  const partner = verifyPartnerSessionToken(partnerSessionCookieValue(req));
  if (partner?.email) return { type: 'partner', id: partner.email, binding: `partner:${partner.sv ?? 0}:${partner.iat}` };
  const bff = merchantClaimsOf(req);
  if (bff) return { type: 'merchant', id: bff.email, binding: `merchant:${bff.sub}:${bff.iat}` };
  const user = await verifyUser(req, body).catch(() => null);
  if (user) return { type: 'merchant', id: user.email, binding: `merchant:${user.sub ?? ''}:${user.iat ?? 0}` };
  return null;
}
const guardPost = (req: ApiRequest, res: ApiResponse): Record<string, unknown> | null => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Accept-CH', 'Sec-CH-UA, Sec-CH-UA-Platform, Sec-CH-UA-Mobile, Sec-CH-UA-Model');
  if (!isSameOrigin(req)) { fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.'); return null; }
  if ((req.method ?? '').toUpperCase() !== 'POST') { fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.'); return null; }
  const checker = checkAuthRequest(req);
  if (!checker.ok) { fail(res, 403, 'checker_rejected', 'طلب غير صالح.'); return null; }
  return parseBody(req) ?? {};
};
const rpIdOf = (req: ApiRequest): string =>
  (header(req, 'host').split(':')[0] ?? '').toLowerCase();
const originOf = (req: ApiRequest): string => header(req, 'origin').trim();

export async function deviceBindHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  const principal = await resolvePrincipal(req, body);
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  if (!isEcJwk(body.jwk)) return fail(res, 400, 'invalid_jwk', 'مفتاح الجهاز غير صالح.');
  const cfg = supabaseServiceConfig();
  if (!cfg) return fail(res, 503, 'device_bind_unavailable', 'ربط الجهاز لسه مش مهيأ على السيرفر.');
  const jwk = body.jwk as EcJwk; const jkt = jwkThumbprint(jwk);
  const envVerdict = assessRequestEnvironment(req);
  const ins = await supabaseRest(cfg, 'bound_session_devices?on_conflict=principal_type,principal_id,jwk_thumbprint', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      principal_type: principal.type, principal_id: principal.id,
      session_binding: principal.binding, device_public_jwk: jwk, jwk_thumbprint: jkt,
      country_code: header(req, 'x-vercel-ip-country').trim().toUpperCase(),
      env_hash: envVerdict.envHash, revoked_at: null,
    }),
  }, 5000).catch(() => null);
  if (!ins?.ok) return fail(res, 503, 'device_bind_unavailable', 'ربط الجهاز لسه مش مهيأ على السيرفر.');
  res.status(200).json({ ok: true, jkt, suspect: envVerdict.suspect });
}

export async function merchantExchangeHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  const user = await verifyUser(req, body).catch(() => null);
  if (!user) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  if (!merchantBffConfigured()) return fail(res, 503, 'bff_unavailable', 'جلسة التاجر الآمنة لسه مش مهيأة.');
  const token = mintMerchantToken(req, user.email, user.sub ?? '', str(body.jkt, 100));
  if (!token) return fail(res, 503, 'bff_unavailable', 'جلسة التاجر الآمنة لسه مش مهيأة.');
  void import('../security-state.ts').then(async (m) => {
    const v = await m.noteKnownDevice(req, 'merchant', user.email);
    if (v === 'new') { const a = await import('../security-alert.ts');
      await a.sendSecurityAlert(req, user.email, 'NEW_DEVICE_LOGIN', 'تسجيل دخول تاجر من جهاز/دولة جديدة.', { principalType: 'merchant', principalId: user.email }); }
  }).catch(() => undefined);
  res.setHeader('Set-Cookie', merchantCookieHeader(token));
  res.status(200).json({ ok: true, email: user.email });
}
export async function merchantRefreshHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  const claims = merchantClaimsOf(req);
  if (!claims) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const token = mintMerchantToken(req, claims.email, claims.sub, claims.jkt);
  if (!token) return fail(res, 503, 'bff_unavailable', 'جلسة التاجر الآمنة لسه مش مهيأة.');
  res.setHeader('Set-Cookie', merchantCookieHeader(token));
  res.status(200).json({ ok: true });
}
export async function merchantLogoutHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  res.setHeader('Set-Cookie', merchantClearCookieHeader());
  res.status(200).json({ ok: true });
}

// --- Passkeys ----------------------------------------------------
async function mintChallenge(
  principal: Principal, purpose: 'register' | 'auth',
): Promise<string | null> {
  const cfg = supabaseServiceConfig(); if (!cfg) return null;
  const challenge = newChallenge();
  const ins = await supabaseRest(cfg, 'webauthn_challenges', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      challenge, principal_type: principal.type, principal_id: principal.id,
      purpose, expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    }),
  }, 5000).catch(() => null);
  return ins?.ok ? challenge : null;
}
async function consumeChallenge(challenge: string, purpose: string): Promise<boolean> {
  const cfg = supabaseServiceConfig(); if (!cfg || !challenge) return false;
  const nowIso = new Date().toISOString();
  const res = await supabaseRest(cfg,
    `webauthn_challenges?challenge=eq.${encodeURIComponent(challenge)}&purpose=eq.${purpose}&consumed_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}`,
    { method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ consumed_at: nowIso }) }, 5000).catch(() => null);
  return !!res?.ok && Array.isArray(res.data) && res.data.length === 1;
}

export async function passkeyRegisterOptionsHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  const principal = await resolvePrincipal(req, body);
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const challenge = await mintChallenge(principal, 'register');
  if (!challenge) return fail(res, 503, 'passkey_unavailable', 'مفاتيح المرور لسه مش مهيأة على السيرفر.');
  res.status(200).json({ ok: true, options: {
    challenge, rp: { id: rpIdOf(req), name: 'Sketch Order' },
    user: { id: Buffer.from(principal.id).toString('base64url'), name: principal.id, displayName: principal.id },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
    attestation: 'none', timeout: 300000,
  } });
}
export async function passkeyRegisterVerifyHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  const principal = await resolvePrincipal(req, body);
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const clientDataJSON = b64urlToBuf(str(body.clientDataJSON, 8000));
  let challenge = '';
  try { challenge = str((JSON.parse(clientDataJSON.toString('utf8')) as Record<string, unknown>).challenge, 200); } catch { /* reject below */ }
  if (!await consumeChallenge(challenge, 'register')) {
    return fail(res, 401, 'passkey_challenge_invalid', 'تحدي مفتاح المرور غير صالح أو مستخدم قبل كده.');
  }
  const parsed = parseRegistration({
    clientDataJSON, attestationObject: b64urlToBuf(str(body.attestationObject, 20000)),
    expectedChallenge: challenge, expectedOrigin: originOf(req), rpId: rpIdOf(req),
  });
  if (!parsed.ok) return fail(res, 400, 'passkey_invalid', 'تسجيل مفتاح المرور فشل.');
  const cfg = supabaseServiceConfig(); if (!cfg) return fail(res, 503, 'passkey_unavailable', 'مفاتيح المرور لسه مش مهيأة.');
  const ins = await supabaseRest(cfg, 'user_passkeys', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      principal_type: principal.type, principal_id: principal.id,
      credential_id: parsed.credentialId, public_key: parsed.jwk,
      sign_count: parsed.signCount, transports: Array.isArray(body.transports) ? body.transports : [],
    }),
  }, 5000).catch(() => null);
  if (!ins?.ok) return fail(res, 503, 'passkey_unavailable', 'حفظ مفتاح المرور فشل.');
  await logSecurityEvent('PASSKEY_REGISTERED', principal.type, principal.id, {}).catch(() => undefined);
  res.status(200).json({ ok: true, credentialId: parsed.credentialId });
}
export async function passkeyAuthOptionsHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  const principal = await resolvePrincipal(req, body);
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const challenge = await mintChallenge(principal, 'auth');
  if (!challenge) return fail(res, 503, 'passkey_unavailable', 'مفاتيح المرور لسه مش مهيأة على السيرفر.');
  res.status(200).json({ ok: true, options: {
    challenge, rpId: rpIdOf(req), userVerification: 'required', timeout: 300000,
  } });
}
export async function passkeyAuthVerifyHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = guardPost(req, res); if (!body) return;
  const principal = await resolvePrincipal(req, body);
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const credentialId = str(body.credentialId, 500);
  const cfg = supabaseServiceConfig(); if (!cfg) return fail(res, 503, 'passkey_unavailable', 'مفاتيح المرور لسه مش مهيأة.');
  const rows = await supabaseRest(cfg,
    `user_passkeys?credential_id=eq.${encodeURIComponent(credentialId)}&principal_type=eq.${principal.type}&principal_id=eq.${encodeURIComponent(principal.id)}&select=public_key,sign_count&limit=1`,
    {}, 5000).catch(() => null);
  const row = rows?.ok && Array.isArray(rows.data) ? rows.data[0] as Record<string, unknown> | undefined : undefined;
  if (!row || !isEcJwk(row.public_key)) return fail(res, 401, 'passkey_invalid', 'مفتاح المرور غير معروف.');
  const clientDataJSON = b64urlToBuf(str(body.clientDataJSON, 8000));
  let challenge = '';
  try { challenge = str((JSON.parse(clientDataJSON.toString('utf8')) as Record<string, unknown>).challenge, 200); } catch { /* reject below */ }
  if (!await consumeChallenge(challenge, 'auth')) {
    return fail(res, 401, 'passkey_challenge_invalid', 'تحدي مفتاح المرور غير صالح أو مستخدم قبل كده.');
  }
  const verdict = verifyAssertion({
    clientDataJSON, authenticatorData: b64urlToBuf(str(body.authenticatorData, 8000)),
    signature: b64urlToBuf(str(body.signature, 8000)), jwk: row.public_key as EcJwk,
    expectedChallenge: challenge, expectedOrigin: originOf(req), rpId: rpIdOf(req),
    storedSignCount: Number(row.sign_count ?? 0),
  });
  if (!verdict.ok) {
    if (verdict.reason === 'clone_detected') {
      await logSecurityEvent('CRITICAL_PASSKEY_CLONE_DETECTED', principal.type, principal.id, {}).catch(() => undefined);
    }
    return fail(res, 401, 'passkey_invalid', 'التحقق بمفتاح المرور فشل.');
  }
  await supabaseRest(cfg, `user_passkeys?credential_id=eq.${encodeURIComponent(credentialId)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ sign_count: verdict.signCount ?? 0, last_used_at: new Date().toISOString() }),
  }, 4000).catch(() => undefined);
  res.status(200).json({ ok: true, method: 'passkey' });
}

export async function securityPostureHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if ((req.method ?? '').toUpperCase() !== 'GET') return fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
  const principal = await resolvePrincipal(req, {});
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const cfg = supabaseServiceConfig();
  let hasPasskey = false; let deviceBound = false; let knownDevices = 0;
  if (cfg) {
    const q = `principal_type=eq.${principal.type}&principal_id=eq.${encodeURIComponent(principal.id)}`;
    const [pk, dev, known] = await Promise.all([
      supabaseRest(cfg, `user_passkeys?${q}&select=id&limit=1`, {}, 4000).catch(() => null),
      supabaseRest(cfg, `bound_session_devices?${q}&revoked_at=is.null&select=id&limit=1`, {}, 4000).catch(() => null),
      supabaseRest(cfg, `user_known_devices?principal_id=eq.${encodeURIComponent(principal.id)}&select=id`, {}, 4000).catch(() => null),
    ]);
    hasPasskey = !!pk?.ok && Array.isArray(pk.data) && pk.data.length > 0;
    deviceBound = !!dev?.ok && Array.isArray(dev.data) && dev.data.length > 0;
    knownDevices = known?.ok && Array.isArray(known.data) ? known.data.length : 0;
  }
  const state = await readUserSecurityState(principal.id).catch(() => null);
  res.status(200).json({ ok: true, posture: {
    has_passkey: hasPasskey, device_bound_active: deviceBound,
    known_devices_count: knownDevices,
    payout_hold_active: !!state?.payoutHoldUntilMs && state.payoutHoldUntilMs > Date.now(),
    account_locked: !!state?.locked,
  } });
}
