// WebAuthn passkeys (Part 3), zero new libraries: Node crypto
// verifies ES256 assertions; registration accepts fmt='none'
// attestation (platform authenticators) and extracts the COSE
// EC2 public key. Challenges are single-use rows (atomic PATCH).
import { createHash, createPublicKey, randomBytes, verify as cryptoVerify } from 'node:crypto';
import type { EcJwk } from './device-proof.ts';

export const newChallenge = (): string => randomBytes(32).toString('base64url');
export const sha256 = (b: Buffer): Buffer => createHash('sha256').update(b).digest();
export const b64urlToBuf = (s: string): Buffer => Buffer.from(s, 'base64url');

export interface ClientData { type: string; challenge: string; origin: string }
export function parseClientData(buf: Buffer): ClientData | null {
  try {
    const v = JSON.parse(buf.toString('utf8')) as ClientData;
    return v.type && v.challenge && v.origin ? v : null;
  } catch { return null; }
}

export interface AuthData {
  rpIdHash: Buffer; flags: number; signCount: number;
  credentialId?: Buffer; coseKey?: Buffer; rest: Buffer;
}
export function parseAuthData(buf: Buffer): AuthData | null {
  if (buf.length < 37) return null;
  const flags = buf[32] ?? 0;
  const out: AuthData = {
    rpIdHash: buf.subarray(0, 32), flags,
    signCount: buf.readUInt32BE(33), rest: buf.subarray(37),
  };
  if (flags & 0x40) { // AT: attested credential data
    if (buf.length < 55) return null;
    const credLen = buf.readUInt16BE(53);
    out.credentialId = buf.subarray(55, 55 + credLen);
    out.coseKey = buf.subarray(55 + credLen);
  }
  return out;
}

// Minimal CBOR decoder for attestation objects + COSE keys.
export function cborDecode(buf: Buffer, offset = 0): { value: unknown; next: number } {
  const head = buf[offset] ?? 0;
  const major = head >> 5; const minor = head & 0x1f;
  let pos = offset + 1; let len = minor;
  if (minor === 24) { len = buf[pos] ?? 0; pos += 1; }
  else if (minor === 25) { len = buf.readUInt16BE(pos); pos += 2; }
  else if (minor === 26) { len = buf.readUInt32BE(pos); pos += 4; }
  else if (minor === 27) { len = Number(buf.readBigUInt64BE(pos)); pos += 8; }
  switch (major) {
    case 0: return { value: len, next: pos };
    case 1: return { value: -1 - len, next: pos };
    case 2: return { value: buf.subarray(pos, pos + len), next: pos + len };
    case 3: return { value: buf.subarray(pos, pos + len).toString('utf8'), next: pos + len };
    case 4: {
      const arr: unknown[] = [];
      for (let i = 0; i < len; i++) { const r = cborDecode(buf, pos); arr.push(r.value); pos = r.next; }
      return { value: arr, next: pos };
    }
    case 5: {
      const map = new Map<unknown, unknown>();
      for (let i = 0; i < len; i++) {
        const k = cborDecode(buf, pos); pos = k.next;
        const v = cborDecode(buf, pos); pos = v.next;
        map.set(k.value, v.value);
      }
      return { value: map, next: pos };
    }
    case 7: return { value: minor === 20 ? false : minor === 21 ? true : null, next: pos };
    default: throw new Error('cbor_unsupported');
  }
}

/** COSE EC2 key (kty=2, alg=-7, crv=1) -> JWK. */
export function coseToJwk(cose: Buffer): EcJwk | null {
  try {
    const { value } = cborDecode(cose);
    const map = value as Map<number, unknown>;
    if (map.get(1) !== 2 || map.get(-1) !== 1) return null;
    const x = map.get(-2) as Buffer; const y = map.get(-3) as Buffer;
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y)) return null;
    return { kty: 'EC', crv: 'P-256', x: x.toString('base64url'), y: y.toString('base64url') };
  } catch { return null; }
}

export interface AssertionVerdict { ok: boolean; reason?: string; signCount?: number }

/** Verify a WebAuthn assertion (ES256) end to end. */
export function verifyAssertion(input: {
  clientDataJSON: Buffer; authenticatorData: Buffer; signature: Buffer;
  jwk: EcJwk; expectedChallenge: string; expectedOrigin: string; rpId: string;
  storedSignCount: number;
}): AssertionVerdict {
  const cd = parseClientData(input.clientDataJSON);
  if (!cd || cd.type !== 'webauthn.get') return { ok: false, reason: 'client_data' };
  if (cd.challenge !== input.expectedChallenge) return { ok: false, reason: 'challenge_mismatch' };
  if (cd.origin !== input.expectedOrigin) return { ok: false, reason: 'origin_mismatch' };
  const ad = parseAuthData(input.authenticatorData);
  if (!ad) return { ok: false, reason: 'auth_data' };
  if (!ad.rpIdHash.equals(sha256(Buffer.from(input.rpId)))) return { ok: false, reason: 'rp_id_mismatch' };
  if (!(ad.flags & 0x01)) return { ok: false, reason: 'user_presence' };
  if (!(ad.flags & 0x04)) return { ok: false, reason: 'user_verification' };
  if (ad.signCount > 0 && input.storedSignCount > 0 && ad.signCount <= input.storedSignCount) {
    return { ok: false, reason: 'clone_detected', signCount: ad.signCount };
  }
  try {
    const key = createPublicKey({ key: input.jwk as never, format: 'jwk' });
    const signed = Buffer.concat([input.authenticatorData, sha256(input.clientDataJSON)]);
    // WebAuthn ES256 signatures are ASN.1 DER.
    const ok = cryptoVerify('sha256', signed, { key, dsaEncoding: 'der' }, input.signature);
    return ok ? { ok: true, signCount: ad.signCount } : { ok: false, reason: 'bad_signature' };
  } catch { return { ok: false, reason: 'bad_key' }; }
}

/** Parse fmt='none' registration; returns credential + JWK. */
export function parseRegistration(input: {
  clientDataJSON: Buffer; attestationObject: Buffer;
  expectedChallenge: string; expectedOrigin: string; rpId: string;
}): { ok: true; credentialId: string; jwk: EcJwk; signCount: number } | { ok: false; reason: string } {
  const cd = parseClientData(input.clientDataJSON);
  if (!cd || cd.type !== 'webauthn.create') return { ok: false, reason: 'client_data' };
  if (cd.challenge !== input.expectedChallenge) return { ok: false, reason: 'challenge_mismatch' };
  if (cd.origin !== input.expectedOrigin) return { ok: false, reason: 'origin_mismatch' };
  try {
    const { value } = cborDecode(input.attestationObject);
    const att = value as Map<string, unknown>;
    if (att.get('fmt') !== 'none') return { ok: false, reason: 'attestation_format_unsupported' };
    const authData = att.get('authData') as Buffer;
    const ad = parseAuthData(authData);
    if (!ad?.credentialId || !ad.coseKey) return { ok: false, reason: 'auth_data' };
    if (!ad.rpIdHash.equals(sha256(Buffer.from(input.rpId)))) return { ok: false, reason: 'rp_id_mismatch' };
    if (!(ad.flags & 0x04)) return { ok: false, reason: 'user_verification' };
    const jwk = coseToJwk(ad.coseKey);
    if (!jwk) return { ok: false, reason: 'cose_key' };
    return { ok: true, credentialId: ad.credentialId.toString('base64url'), jwk, signCount: ad.signCount };
  } catch { return { ok: false, reason: 'attestation_parse' }; }
}
