// Adversarial unit checks for the 2027-01-01 auth-hardening slice:
// HIBP k-anonymity (mocked fetch — no network), padding ignored,
// fail modes, NFKC password hashing/verify + legacy fallback.
// Run: rolldown scripts/verify-auth-hardening.ts --no-codeSplitting
//        -o /tmp/verify-auth-hardening.mjs && node /tmp/verify-auth-hardening.mjs
import { createHash } from 'node:crypto';
import { checkPasswordNotBreached } from '../api/_lib/breached-password.ts';
import {
  hashAdminPassword,
  validateAdminPassword,
  verifyAdminPasswordHash,
} from '../api/_lib/admin-password.ts';

let failures = 0;
const check = (name: string, ok: boolean): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failures += 1;
};

const sha1 = (s: string): string =>
  createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase();

// --- HIBP: breached password rejected, only 5-char prefix sent ---
{
  const pw = 'Password12345678!';
  const full = sha1(pw);
  let seenUrl = '';
  let seenPadding = '';
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seenUrl = String(url);
    seenPadding = String(
      (init?.headers as Record<string, string>)?.['Add-Padding'] ?? '',
    );
    return new Response(
      `${full.slice(5)}:12345\n${'A'.repeat(35)}:0\n${'B'.repeat(35)}:7\n`,
      { status: 200 },
    );
  }) as typeof fetch;
  const verdict = await checkPasswordNotBreached(pw);
  check('hibp breached rejected', !verdict.ok && verdict.reason === 'breached');
  check('hibp only prefix sent', seenUrl.endsWith(full.slice(0, 5)) && !seenUrl.includes(full.slice(5)));
  check('hibp Add-Padding true', seenPadding === 'true');
}

// --- HIBP: padding COUNT=0 match is NOT a breach ---
{
  const pw = 'Un1que!Passphrase-xyz-987';
  const full = sha1(pw);
  globalThis.fetch = (async () =>
    new Response(`${full.slice(5)}:0\n`, { status: 200 })) as typeof fetch;
  const verdict = await checkPasswordNotBreached(pw);
  check('hibp padding ignored', verdict.ok && verdict.checked);
}

// --- HIBP: outage degraded_log allows, strict rejects ---
{
  globalThis.fetch = (async () =>
    new Response('err', { status: 503 })) as typeof fetch;
  delete process.env.HIBP_FAIL_MODE;
  const degraded = await checkPasswordNotBreached('Whatever!1234567');
  check('hibp outage degraded allows unchecked', degraded.ok && !degraded.checked);
  process.env.HIBP_FAIL_MODE = 'strict';
  const strict = await checkPasswordNotBreached('Whatever!1234567');
  check('hibp outage strict rejects', !strict.ok);
  delete process.env.HIBP_FAIL_MODE;
}

// --- NFKC: composed/decomposed + ligature equivalence ---
{
  const composed = 'Café-Secret!12345'; // é single codepoint
  const decomposed = 'Café-Secret!12345'; // e + combining acute
  const stored = hashAdminPassword(composed);
  check('nfkc verify decomposed against composed hash', verifyAdminPasswordHash(decomposed, stored));
  check('nfkc wrong password rejected', !verifyAdminPasswordHash('Café-Secret!99999', stored));
  check('policy min16 enforced', !validateAdminPassword('Short!123').ok);
  check('policy strong accepted', validateAdminPassword(composed).ok);
  check('malformed stored hash rejected', !verifyAdminPasswordHash(composed, 'zz:zz'));
  check('oversized password rejected (DoS bound)', !verifyAdminPasswordHash('x'.repeat(500), stored));
}

console.log(failures ? `\n${failures} FAILURES` : '\nALL PASS');
process.exit(failures ? 1 : 0);
