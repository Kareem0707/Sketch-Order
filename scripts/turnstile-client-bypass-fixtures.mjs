// Sketch Order — Turnstile client fail-closed probe (Stage 1 G).
//
// The monitor/enforce mode parser is GONE: the client loader is
// fail-closed for every action. This probe proves, without a
// browser or a build:
//   1. turnstileLocalBlock blocks tokenless (null / undefined /
//      empty) for EVERY client action and passes with a token.
//   2. The client action list matches the server list
//      (api/_lib/turnstile.ts) and includes the upload actions
//      (receipt_upload, support_upload, brand_preview_upload)
//      plus brand_preview_ai.
//   3. No monitor parser / bypass path remains in the loader
//      (no parseTurnstileClientEnforce, no VITE_TURNSTILE_ENFORCE
//      read, no bypass-monitor log marker), and every protected
//      form still gates through turnstileLocalBlock with its
//      server action and forwards the real token.
//   4. Guest AI surfaces + COD quick-order submit buttons are
//      disabled until their token exists (aiShared gate /
//      CodQuickOrder gate), signed-in AI callers skip the widget.
// Run: node scripts/turnstile-client-bypass-fixtures.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TURNSTILE_CLIENT_ACTIONS,
  turnstileLocalBlock,
} from '../src/utils/turnstile-loader.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
/** @param {string} label @param {boolean} cond */
const check = (label, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
  if (!cond) failures += 1;
};
const read = (/** @type {string} */ file) =>
  readFileSync(join(root, file), 'utf8');

// 1) Fail-closed matrix ------------------------------------------
for (const action of TURNSTILE_CLIENT_ACTIONS) {
  check(`tokenless blocks [${action}]`,
    turnstileLocalBlock(action, null) === true &&
    turnstileLocalBlock(action, undefined) === true &&
    turnstileLocalBlock(action, '') === true);
  check(`token passes [${action}]`,
    turnstileLocalBlock(action, 'fresh-token') === false);
}

// 2) Action list parity + upload actions --------------------------
const server = read('api/_lib/turnstile.ts');
const serverBlock = server.match(
  /TURNSTILE_ACTIONS[^=]*=\s*\[([\s\S]*?)\];/,
)?.[1] ?? '';
const serverActions = [...serverBlock.matchAll(/'([a-z_]+)'/g)].map(
  (m) => m[1],
);
check('client actions == server actions',
  JSON.stringify([...TURNSTILE_CLIENT_ACTIONS]) ===
    JSON.stringify(serverActions));
for (const upload of ['receipt_upload', 'support_upload', 'brand_preview_upload']) {
  check(`actions include upload action ${upload}`,
    TURNSTILE_CLIENT_ACTIONS.includes(
      /** @type {never} */ (upload),
    ));
}
check('actions include brand_preview_ai',
  TURNSTILE_CLIENT_ACTIONS.includes('brand_preview_ai'));

// 3) No monitor parser / bypass left ------------------------------
const loader = read('src/utils/turnstile-loader.ts');
check('loader has no monitor parser',
  !loader.includes('parseTurnstileClientEnforce'));
check('loader does not read VITE_TURNSTILE_ENFORCE',
  !loader.includes('import.meta.env?.VITE_TURNSTILE_ENFORCE') &&
  !loader.includes('VITE_TURNSTILE_ENFORCE as'));
check('loader has no bypass-monitor marker',
  !loader.includes('bypass monitor'));
check('server still fail-closed (403 turnstile_failed shape)',
  server.includes("code: 'turnstile_failed'") &&
  server.includes('action_mismatch'));

/** @type {Array<[string, string]>} */
const gates = [
  ['src/components/SecretAdminGateModal.tsx', 'admin_login'],
  ['src/components/OwnerAdminPage.tsx', 'admin_login'],
  ['src/components/admin/IntegrationsModule.tsx', 'admin_login'],
  ['src/components/OrderModal.tsx', 'order_submit'],
  ['src/components/OrderModal.tsx', 'brand_preview_upload'],
  ['src/components/TenantLiveStore.tsx', 'store_checkout'],
  ['src/components/TenantLiveStore.tsx', 'receipt_upload'],
  ['src/components/CustomQuoteModal.tsx', 'custom_quote'],
  ['src/components/support/SupportChatWidget.tsx', 'support_guest_send'],
  ['src/components/support/SupportChatWidget.tsx', 'support_upload'],
  ['src/components/admin/SupportInboxModule.tsx', 'support_upload'],
  ['src/components/OrderTrackingPage.tsx', 'order_track'],
  ['src/components/storefront/ReportAbuseModal.tsx', 'abuse_report'],
  ['src/components/merchant/MyStoreLifecycle.tsx', 'order_resend'],
  ['src/components/merchant/MyStoreLifecycle.tsx', 'receipt_upload'],
  ['src/components/merchant/UnsyncedLocalOrderNotice.tsx', 'order_resend'],
];
for (const [file, action] of gates) {
  const src = read(file);
  check(`${file}: gates via turnstileLocalBlock('${action}')`,
    src.includes(`turnstileLocalBlock('${action}'`));
  check(`${file}: no legacy configured-and-tokenless gate`,
    !src.includes('turnstileClientConfigured() && !turnstileTokenRef'));
}

// 4) Guest AI + COD submit gates ----------------------------------
const aiShared = read('src/components/ai/aiShared.tsx');
check('aiShared guest gate mints brand_preview_ai widget',
  aiShared.includes('useAiTurnstileGate') &&
  aiShared.includes('action="brand_preview_ai"') &&
  aiShared.includes("turnstileLocalBlock('brand_preview_ai'"));
check('aiShared signed-in callers skip widget (guest = !authToken)',
  aiShared.includes('const guest = !authToken'));
for (const file of [
  'VisionTools.tsx',
  'StudioAiCopilotDrawer.tsx',
  'PlatformAiAssistant.tsx',
  'StoreConcierge.tsx',
  'TemplateRecommendationsBanner.tsx',
]) {
  const src = read(`src/components/ai/${file}`);
  check(`ai/${file}: uses gate, forwards token, consumes after attempt`,
    src.includes('useAiTurnstileGate(') &&
    src.includes('aiGate.token') &&
    src.includes('aiGate.consume()') &&
    src.includes('aiGate.ready'));
}
const cod = read('src/components/storefront/CodQuickOrder.tsx');
check('CodQuickOrder submit disabled until store_checkout token',
  cod.includes('useCodTurnstileGate') &&
  cod.includes('!codTurnstileReady'));
const paradigmFiles = readdirSync(join(root, 'src/components/storefront'))
  .filter((name) => name.endsWith('.tsx'));
const gatedParadigms = paradigmFiles.filter((name) =>
  read(`src/components/storefront/${name}`).includes(
    'useCodTurnstileGate()',
  ),
);
check(`paradigm COD forms gated (${gatedParadigms.length} files >= 21)`,
  gatedParadigms.length >= 21);
const tenant = read('src/components/TenantLiveStore.tsx');
check('TenantLiveStore provides COD gate from store_checkout token',
  tenant.includes('CodTurnstileGateProvider') &&
  tenant.includes('ready: turnstileReady'));

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASS');
process.exit(failures ? 1 : 0);
