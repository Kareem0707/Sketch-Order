// Sketch Order — Turnstile client monitor-bypass probe.
//
// Proves, without a browser or a build:
//   1. Mode parsing (parseTurnstileClientEnforce): monitor values
//      and UNSET never block locally; enforce values block every
//      action; a comma list blocks only the listed actions; a typo
//      fails closed — mirroring api/_lib/turnstile.ts for every
//      non-empty value.
//   2. Every local-blocking form routes through turnstileLocalBlock
//      with its server action, and no form still gates on
//      `turnstileClientConfigured() && !turnstileTokenRef` (the old
//      monitor-mode lockout).
//   3. Forms still forward the real token when present
//      (`turnstileTokenRef.current ?? undefined`, or the
//      x-turnstile-token header for order_track) — bypass never
//      fabricates a token.
// Run: node scripts/turnstile-client-bypass-fixtures.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TURNSTILE_CLIENT_ACTIONS,
  parseTurnstileClientEnforce,
  turnstileLocalBlock,
} from '../src/utils/turnstile-loader.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
/** @param {string} label @param {boolean} cond */
const check = (label, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
  if (!cond) failures += 1;
};

// 1) Mode matrix -------------------------------------------------
for (const action of TURNSTILE_CLIENT_ACTIONS) {
  check(`unset -> monitor (no local block) [${action}]`,
    parseTurnstileClientEnforce(undefined, action) === false &&
    parseTurnstileClientEnforce('', action) === false);
  for (const raw of ['monitor', '0', 'off', 'false', ' MONITOR ']) {
    check(`'${raw}' -> no local block [${action}]`,
      parseTurnstileClientEnforce(raw, action) === false);
  }
  for (const raw of ['1', 'on', 'all', 'enforce', 'true']) {
    check(`'${raw}' -> local block [${action}]`,
      parseTurnstileClientEnforce(raw, action) === true);
  }
  check(`typo -> fail closed [${action}]`,
    parseTurnstileClientEnforce('monitro', action) === true);
}
check('list blocks only listed actions',
  parseTurnstileClientEnforce('admin_login, order_submit', 'admin_login') === true &&
  parseTurnstileClientEnforce('admin_login, order_submit', 'store_checkout') === false);
check('list ignores unknown entries beside known ones (server parity)',
  parseTurnstileClientEnforce('admin_login,bogus', 'admin_login') === true &&
  parseTurnstileClientEnforce('admin_login,bogus', 'order_track') === false);

// Unconfigured client (no VITE_TURNSTILE_SITE_KEY in node): the gate
// never blocks and never logs a bypass.
let warns = 0;
const origWarn = console.warn;
console.warn = () => { warns += 1; };
const unconfiguredBlock = turnstileLocalBlock('store_checkout', null);
console.warn = origWarn;
check('unconfigured site key -> no block, no bypass log',
  unconfiguredBlock === false && warns === 0);

// 2) + 3) Form coverage ------------------------------------------
/** @type {Array<[string, string, number]>} */
const gates = [
  ['src/components/SecretAdminGateModal.tsx', 'admin_login', 2],
  ['src/components/OwnerAdminPage.tsx', 'admin_login', 1],
  ['src/components/OrderModal.tsx', 'order_submit', 1],
  ['src/components/TenantLiveStore.tsx', 'store_checkout', 2],
  ['src/components/CustomQuoteModal.tsx', 'custom_quote', 1],
  ['src/components/support/SupportChatWidget.tsx', 'support_guest_send', 1],
  ['src/components/OrderTrackingPage.tsx', 'order_track', 1],
  ['src/components/storefront/ReportAbuseModal.tsx', 'abuse_report', 1],
  ['src/components/merchant/MyStoreLifecycle.tsx', 'order_resend', 1],
  ['src/components/merchant/UnsyncedLocalOrderNotice.tsx', 'order_resend', 1],
];
for (const [file, action, expected] of gates) {
  const src = readFileSync(join(root, file), 'utf8');
  const needle = `turnstileLocalBlock('${action}', turnstileTokenRef.current)`;
  const count = src.split(needle).length - 1;
  check(`${file}: ${expected} gate(s) via turnstileLocalBlock('${action}')`,
    count === expected);
  check(`${file}: no legacy configured-and-tokenless gate`,
    !src.includes('turnstileClientConfigured() && !turnstileTokenRef'));
  const forwards = file.endsWith('OrderTrackingPage.tsx')
    ? src.includes("headers['x-turnstile-token'] = turnstileTokenRef.current")
    : src.includes('turnstileTokenRef.current ?? undefined');
  check(`${file}: forwards real token when present`, forwards);
}

// Bypass marker exists exactly once, in the shared gate.
const loader = readFileSync(join(root, 'src/utils/turnstile-loader.ts'), 'utf8');
check('loader logs [turnstile-client] bypass monitor marker',
  loader.includes('`[turnstile-client] bypass monitor action=${action}`'));

// Server enforcement untouched in behavior: fail-closed contract
// strings still present (this probe does not edit api/).
const server = readFileSync(join(root, 'api/_lib/turnstile.ts'), 'utf8');
check('server still fail-closed (403 captcha_failed path present)',
  server.includes("errorCode: 'captcha_failed'") &&
  server.includes('if (!known.length) return true;'));

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASS');
process.exit(failures ? 1 : 0);
