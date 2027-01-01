// Part 3 adversarial tests (mocked, zero network). Run:
// npx rolldown scripts/verify-anti-stealer-part3.ts --no-codeSplitting -o /tmp/p3.mjs && node /tmp/p3.mjs
import { generateKeyPairSync, createHash, sign as cryptoSign } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { verifyDeviceProof, jwkThumbprint, bodyHash, type EcJwk } from '../api/_lib/device-proof.ts';
import { assessEnvironment } from '../api/_lib/antidetect.ts';
import { assessAuthRequest, uniformAuthFailure } from '../api/_lib/anti-checker.ts';
import { verifyAssertion, parseRegistration, sha256 } from '../api/_lib/webauthn.ts';
import { scanText } from './audit-secret-exposure.ts';

let pass = 0; let fail = 0;
const t = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`); };

const kp = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = kp.publicKey.export({ format: 'jwk' }) as unknown as EcJwk;
const attacker = generateKeyPairSync('ec', { namedCurve: 'P-256' });
function proof(key: typeof kp.privateKey, j: EcJwk, path: string, body: unknown, jti = 'j1'): string {
  const payload = { iat: Math.floor(Date.now() / 1000), jti, htm: 'POST', htu: path, jkt: jwkThumbprint(j), bh: bodyHash(body) };
  const signed = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = cryptoSign('sha256', Buffer.from(signed), { key, dsaEncoding: 'ieee-p1363' });
  return `${signed}.${sig.toString('base64url')}`;
}
const body = { amount: 100 };
const good = proof(kp.privateKey, jwk, '/api/admin/coupons/payout', body);

// 1 cookie replay without proof (same EG) -> mismatch
t('1 replay-no-proof rejected', !verifyDeviceProof({ headerValue: '', jwk, method: 'POST', path: '/api/admin/coupons/payout', body }).ok);
t('1b valid proof accepted', verifyDeviceProof({ headerValue: good, jwk, method: 'POST', path: '/api/admin/coupons/payout', body }).ok);
// 2 forged wrong key
t('2 wrong-key rejected', !verifyDeviceProof({ headerValue: proof(attacker.privateKey, jwk, '/api/admin/coupons/payout', body), jwk, method: 'POST', path: '/api/admin/coupons/payout', body }).ok);
// 3 tamper body/path
t('3 body tamper rejected', !verifyDeviceProof({ headerValue: good, jwk, method: 'POST', path: '/api/admin/coupons/payout', body: { amount: 999 } }).ok);
t('3b path tamper rejected', !verifyDeviceProof({ headerValue: good, jwk, method: 'POST', path: '/api/admin/settings', body }).ok);
// 4 merchant BFF required flag shape (pure): cookie names/flags in source
const bffSrc = readFileSync('api/_lib/merchant-bff.ts', 'utf8');
t('4 BFF HttpOnly Strict Path=/api', /HttpOnly; Secure; SameSite=Strict; Path=\/api/.test(bffSrc) && bffSrc.includes('MERCHANT_BFF_REQUIRED'));
// 5 antidetect contradiction + webdriver
t('5 sec-ch contradiction suspect', assessEnvironment({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', secChPlatform: '"macOS"', clientEnv: {}, country: 'EG' }).suspect);
t('5b webdriver suspect', assessEnvironment({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', secChPlatform: '"Windows"', clientEnv: { webdriver: true }, country: 'EG' }).suspect);
t('5c consistent EG not suspect', !assessEnvironment({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130', secChPlatform: '"Windows"', clientEnv: {}, country: 'EG' }).suspect);
// 6 unseen device gate exists in step-up/device bind flow (source assert)
const part3Src = readFileSync('api/_lib/handlers/security-part3.ts', 'utf8');
t('6 device bind + posture routes present', part3Src.includes('deviceBindHandler') && part3Src.includes('securityPostureHandler'));
// 7 anti-checker
t('7 cross-site fetch rejected', !assessAuthRequest({ method: 'POST', contentType: 'application/json', secFetchSite: 'cross-site', secFetchMode: 'cors', userAgent: 'Chrome/130', strict: false }).ok);
t('7b wrong content-type rejected', !assessAuthRequest({ method: 'POST', contentType: 'text/plain', secFetchSite: 'same-origin', secFetchMode: 'cors', userAgent: 'Chrome/130', strict: false }).ok);
t('7c strict missing sec-fetch rejected', !assessAuthRequest({ method: 'POST', contentType: 'application/json', secFetchSite: '', secFetchMode: '', userAgent: 'Mozilla Chrome/130', strict: true }).ok);
t('7d uniform failure shape', uniformAuthFailure().errorCode === 'invalid_credentials');
// 8 password history wired
const cpSrc = readFileSync('api/_lib/handlers/admin-change-password.ts', 'utf8');
t('8 password history last-5 wired', cpSrc.includes('password_history') && cpSrc.includes('password_reused') && cpSrc.includes('limit=5'));

// WebAuthn helpers
const rpId = 'sketchorder.vercel.app'; const origin = `https://${rpId}`;
const challenge = 'test-challenge-123';
function authData(signCount: number, withAttested = false): Buffer {
  const head = Buffer.alloc(37);
  sha256(Buffer.from(rpId)).copy(head, 0);
  head[32] = 0x05 | (withAttested ? 0x40 : 0); // UP+UV (+AT)
  head.writeUInt32BE(signCount, 33);
  if (!withAttested) return head;
  const credId = Buffer.from('cred-123');
  const aaguid = Buffer.alloc(16);
  const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
  // COSE key CBOR: map(5) 1:2, 3:-7, -1:1, -2:x, -3:y
  const x = Buffer.from(jwk.x, 'base64url'); const y = Buffer.from(jwk.y, 'base64url');
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), x,
    Buffer.from([0x22, 0x58, 0x20]), y,
  ]);
  return Buffer.concat([head, aaguid, len, credId, cose]);
}
function clientData(type: string): Buffer {
  return Buffer.from(JSON.stringify({ type, challenge, origin }));
}
// 9 passkey assertion + registration
const ad = authData(5); const cd = clientData('webauthn.get');
const sig = cryptoSign('sha256', Buffer.concat([ad, sha256(cd)]), { key: kp.privateKey, dsaEncoding: 'der' });
t('9 assertion accepted', verifyAssertion({ clientDataJSON: cd, authenticatorData: ad, signature: sig, jwk, expectedChallenge: challenge, expectedOrigin: origin, rpId, storedSignCount: 4 }).ok);
t('9b wrong challenge rejected', !verifyAssertion({ clientDataJSON: cd, authenticatorData: ad, signature: sig, jwk, expectedChallenge: 'other', expectedOrigin: origin, rpId, storedSignCount: 4 }).ok);
// registration fmt none: CBOR map {fmt:"none", attStmt:{}, authData:bytes}
function cborText(s: string): Buffer { const b = Buffer.from(s); return Buffer.concat([Buffer.from([0x60 + b.length]), b]); }
function cborBytes(b: Buffer): Buffer {
  const head = b.length < 256 ? Buffer.from([0x58, b.length]) : Buffer.from([0x59, b.length >> 8, b.length & 255]);
  return Buffer.concat([head, b]);
}
const regAuth = authData(0, true);
const attObj = Buffer.concat([
  Buffer.from([0xa3]), cborText('fmt'), cborText('none'),
  cborText('attStmt'), Buffer.from([0xa0]),
  cborText('authData'), cborBytes(regAuth),
]);
const reg = parseRegistration({ clientDataJSON: clientData('webauthn.create'), attestationObject: attObj, expectedChallenge: challenge, expectedOrigin: origin, rpId });
t('9c registration fmt-none parsed', reg.ok && reg.jwk.x === jwk.x);
// 10 clone detection
t('10 clone signCount rejected', verifyAssertion({ clientDataJSON: cd, authenticatorData: ad, signature: sig, jwk, expectedChallenge: challenge, expectedOrigin: origin, rpId, storedSignCount: 5 }).reason === 'clone_detected');
// 11 secret audit
t('11 secret audit catches leak', scanText('x.ts', 'SUPABASE_SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"').length > 0);
t('11b secret audit clean passes', scanText('x.ts', 'const k = VITE_SUPABASE_URL').length === 0);
// 12 function cap: only router.ts top-level in api/
const top = readdirSync('api').filter((f) => f.endsWith('.ts'));
t('12 single api function (router only)', top.length === 1 && top[0] === 'router.ts');

console.log(`\n${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
void createHash;
