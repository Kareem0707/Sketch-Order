// DPoP-lite device proof (Part 3). Non-extractable WebCrypto key
// stays in the browser IndexedDB; stolen cookies/localStorage
// replayed in an antidetect browser cannot sign. Enforcement is
// opt-in (DEVICE_PROOF_REQUIRED=true) AFTER bind UI + SQL exist,
// so nobody is locked out pre-enrollment (zero-lockout rule).
import { createHash, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import { env, header, supabaseRest, supabaseServiceConfig, type ApiRequest } from './server.ts';

export interface EcJwk { kty: string; crv: string; x: string; y: string }
export interface DeviceProofPayload { iat: number; jti: string; htm: string; htu: string; jkt: string; bh: string }

export const isEcJwk = (v: unknown): v is EcJwk => {
  const j = v as EcJwk | null;
  return !!j && j.kty === 'EC' && j.crv === 'P-256' &&
    typeof j.x === 'string' && typeof j.y === 'string' && j.x.length > 20 && j.y.length > 20;
};

/** RFC 7638 thumbprint for an EC JWK. */
export const jwkThumbprint = (jwk: EcJwk): string =>
  createHash('sha256')
    .update(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }))
    .digest('base64url');

export const bodyHash = (body: unknown): string =>
  createHash('sha256').update(typeof body === 'string' ? body : JSON.stringify(body ?? {})).digest('base64url');

export function parseDeviceProof(raw: string): { payload: DeviceProofPayload; signed: string; sig: Buffer } | null {
  const [p, s, extra] = raw.split('.');
  if (!p || !s || extra) return null;
  try {
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as DeviceProofPayload;
    if (!payload.jti || !payload.htm || !payload.htu || !payload.jkt) return null;
    return { payload, signed: p, sig: Buffer.from(s, 'base64url') };
  } catch { return null; }
}

export type ProofVerdict = { ok: true; jti: string; jkt: string } | { ok: false; reason: string };

/** Pure verification: signature, freshness, method/path/body bind. */
export function verifyDeviceProof(input: {
  headerValue: string; jwk: EcJwk; method: string; path: string; body: unknown; nowSec?: number;
}): ProofVerdict {
  const parsed = parseDeviceProof(input.headerValue);
  if (!parsed) return { ok: false, reason: 'malformed' };
  const { payload, signed, sig } = parsed;
  const now = input.nowSec ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - payload.iat) > 60) return { ok: false, reason: 'stale' };
  if (payload.htm.toUpperCase() !== input.method.toUpperCase()) return { ok: false, reason: 'method_mismatch' };
  if (payload.htu !== input.path) return { ok: false, reason: 'path_mismatch' };
  if (payload.bh !== bodyHash(input.body)) return { ok: false, reason: 'body_mismatch' };
  if (payload.jkt !== jwkThumbprint(input.jwk)) return { ok: false, reason: 'jkt_mismatch' };
  try {
    const key = createPublicKey({ key: input.jwk as never, format: 'jwk' });
    const ok = cryptoVerify('sha256', Buffer.from(signed, 'utf8'),
      { key, dsaEncoding: 'ieee-p1363' }, sig);
    return ok ? { ok: true, jti: payload.jti, jkt: payload.jkt } : { ok: false, reason: 'bad_signature' };
  } catch { return { ok: false, reason: 'bad_key' }; }
}

export const deviceProofRequired = (): boolean =>
  (env().DEVICE_PROOF_REQUIRED || '').trim().toLowerCase() === 'true';

/**
 * Gate for sensitive routes. Degrades to ok when enforcement is
 * off or no device is bound yet (pre-enrollment). When required
 * AND a bound device exists, a missing/forged proof is a hard
 * 401 DEVICE_PROOF_MISMATCH and the jti is single-use (DB insert
 * on unique jti; replay insert conflicts -> reject).
 */
export async function checkDeviceProof(
  req: ApiRequest, principalType: string, principalId: string, path: string, body: unknown,
): Promise<{ ok: true } | { ok: false; status: number; code: string }> {
  if (!deviceProofRequired()) return { ok: true };
  const cfg = supabaseServiceConfig();
  if (!cfg) return { ok: true }; // pre-SQL degrade, never lock out
  const rows = await supabaseRest(cfg,
    `bound_session_devices?principal_type=eq.${principalType}&principal_id=eq.${encodeURIComponent(principalId)}&revoked_at=is.null&select=device_public_jwk,jwk_thumbprint&order=created_at.desc&limit=1`,
    {}, 4000).catch(() => null);
  if (!rows?.ok || !Array.isArray(rows.data) || rows.data.length === 0) return { ok: true };
  const jwk = (rows.data[0] as Record<string, unknown>).device_public_jwk;
  if (!isEcJwk(jwk)) return { ok: true };
  const verdict = verifyDeviceProof({
    headerValue: header(req, 'x-device-proof'), jwk,
    method: req.method ?? 'GET', path, body,
  });
  if (!verdict.ok) return { ok: false, status: 401, code: 'DEVICE_PROOF_MISMATCH' };
  const ins = await supabaseRest(cfg, 'device_proof_jti', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ jti: verdict.jti, jkt: verdict.jkt,
      expires_at: new Date(Date.now() + 90_000).toISOString() }),
  }, 4000).catch(() => null);
  if (ins && !ins.ok && ins.status === 409) return { ok: false, status: 401, code: 'DEVICE_PROOF_MISMATCH' };
  return { ok: true };
}
