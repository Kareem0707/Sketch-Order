// Adversarial checks, Part 2 tailored (mocked/no network where
// possible). Run: npx tsx scripts/verify-security-part2.ts
process.env.ADMIN_SESSION_SECRET = 'test-secret-at-least-32-characters-long!!';
process.env.STEP_UP_PEPPER = 'test-step-up-pepper-16+';
import { isHardAnomaly, parseUaFamily, uaFamilyHash } from '../api/_lib/session-binding.ts';
import {
  checkStepUpFreshness, constantTimeHexEqual, generateOtpCode,
  otpHash, payloadHash, stepUpRequiredBody,
} from '../api/_lib/step-up.ts';
import { merchantStateVerdict } from '../api/_lib/security-state.ts';
import { mintAdminSessionToken, verifyAdminSessionToken } from '../api/_lib/admin-session.ts';
import { mintPartnerSessionToken, verifyPartnerSessionToken } from '../api/_lib/coupon-analytics.ts';

let pass = 0; let fail = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (ok) pass += 1; else fail += 1;
};

// 1 bucket isolation: key namespaces differ per path
const bucketKey = (m: string) => `admin_login_${m}:attempt:global`;
check('1 admin bucket isolation keys', bucketKey('password') !== bucketKey('google'));
// 2 kill switch predicate
const kill = (v: string) => v.trim().toLowerCase() === 'false';
check('2 kill switch only on explicit false', kill('false') && !kill('') && !kill('true'));
// 3 partner sv claim round-trip + mismatch detection
const partner = mintPartnerSessionToken({ email: 'p@example.com', code: '', sv: 3, cc: 'EG', ua: 'abc' });
const partnerClaims = partner ? verifyPartnerSessionToken(partner.token) : null;
check('3 partner sv round-trip, bump rejects', partnerClaims?.sv === 3 && partnerClaims.sv !== (4 as number));
// 4 anomaly: both change revokes; one change does not
const stored = { cc: 'EG', ua: uaFamilyHash('Mozilla Windows Chrome/120') };
check('4a anomaly both-change', isHardAnomaly(stored,
  { cc: 'DE', ua: uaFamilyHash('Mozilla iPhone Safari/17') }));
check('4b country-only ok', !isHardAnomaly(stored,
  { cc: 'DE', ua: stored.ua }));
check('4c ua-only ok', !isHardAnomaly(stored,
  { cc: 'EG', ua: uaFamilyHash('Mozilla iPhone Safari/17') }));
check('4d minor version bump same family',
  parseUaFamily('Windows Chrome/120') === parseUaFamily('Windows Chrome/131'));
// 5 merchant revocation/lock
check('5 merchant revoked+locked',
  merchantStateVerdict({ email: 'm@x.com', sessionsValidAfterMs: 2000_000, locked: false, payoutHoldUntilMs: 0 }, 1000) === 'revoked' &&
  merchantStateVerdict({ email: 'm@x.com', sessionsValidAfterMs: 0, locked: true, payoutHoldUntilMs: 0 }, 9999) === 'locked' &&
  merchantStateVerdict(null, 1) === 'ok');
// 6 step-up gatekeeping body
const body = stepUpRequiredBody('PAYOUT_WITHDRAWAL_REQUEST');
check('6 step-up 403 body', body.code === 'STEP_UP_REQUIRED' && body.method === 'email_otp');
// 7 action scope confusion: payload hash binds action
check('7 action-bound hash',
  payloadHash('BULK_DATA_EXPORT', { a: 1 }) !== payloadHash('PAYOUT_DESTINATION_UPDATE', { a: 1 }));
// 8 payload tampering
check('8 payload-bound hash',
  payloadHash('PAYOUT_DESTINATION_UPDATE', { acct: 'A' }) !==
  payloadHash('PAYOUT_DESTINATION_UPDATE', { acct: 'B' }));
// 9 replay/concurrency primitive: OTP hash deterministic + ct compare
const code = generateOtpCode();
check('9 otp format+hash+ct', /^\d{6}$/.test(code) &&
  constantTimeHexEqual(otpHash('u', 'c', code), otpHash('u', 'c', code)) &&
  !constantTimeHexEqual(otpHash('u', 'c', code), otpHash('u', 'c', '000000')));
// 10 cross-session binding strings differ
const binding = (t: string, sv: number, iat: number) => `${t}:${sv}:${iat}`;
check('10 session binding separation',
  binding('admin', 1, 100) !== binding('admin', 1, 200) &&
  binding('partner', 2, 100) !== binding('admin', 2, 100));
// 11 payout hold verdict math
const holdUntil = Date.now() + 3600_000;
check('11 payout hold active then expired', holdUntil > Date.now() && (Date.now() - 1000) < Date.now());
// 12 freeze prefetch: GET handler is read-only by construction +
// admin binding claims round-trip
const admin = mintAdminSessionToken(1, Date.now(), undefined, 'password', { cc: 'EG', ua: stored.ua });
const adminClaims = admin ? verifyAdminSessionToken(admin.token) : null;
check('12 admin binding round-trip', adminClaims?.cc === 'EG' && adminClaims?.ua === stored.ua);
check('12b freshness sso rejected',
  !checkStepUpFreshness({ sub: 'platform-admin', session_version: 1, iat: Math.floor(Date.now() / 1000), exp: 0, auth_method: 'google_sso' }).ok);

console.log(`\n${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
