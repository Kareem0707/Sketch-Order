// Probe for the special-tier colour-token engine
// (src/utils/special-color-tokens.ts, Phase 1 Dual-Tier Templates).
//
// Asserts over hostile merchant accents (white / black / pure
// primaries / mid-grey / invalid) on Inferno's dark surfaces, plus
// light-polarity surfaces, that:
//   - accentText clears >= 4.5:1 on bg AND card
//   - accentInk clears >= 4.5:1 on accentStrong
//   - mutedText clears >= 4.5:1 on bg AND card
//   - glow / surfaceTint / hairline / hairlineStrong are color-mix()
//   - specialAccentVars exposes all --special-* vars, color-mix incl.
//   - an invalid accent falls back to #E63926
//
// Run:  node scripts/special-color-probe.mjs
// Exit code 1 on any failure.
//
// Import path: special-color-tokens.ts imports './theme-contrast'
// extensionless (codebase convention), which Node type-stripping
// cannot resolve (ERR_MODULE_NOT_FOUND, verified 2026-12-16), so
// this probe tries the direct .ts import first and falls back to
// bundling the real shipped modules with rolldown into /tmp —
// the same approach as `npm run verify:catalog`.

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

async function loadEngine() {
  try {
    const tokens = await import(
      pathToFileURL(join(root, 'src/utils/special-color-tokens.ts')).href
    );
    const contrast = await import(
      pathToFileURL(join(root, 'src/utils/theme-contrast.ts')).href
    );
    return { ...tokens, contrastRatio: contrast.contrastRatio, via: 'node type-stripping' };
  } catch {
    const entry = '/tmp/special-color-probe-entry.mjs';
    const bundle = '/tmp/special-color-probe-bundle.mjs';
    writeFileSync(
      entry,
      [
        `export * from ${JSON.stringify(join(root, 'src/utils/special-color-tokens.ts'))};`,
        `export { contrastRatio } from ${JSON.stringify(join(root, 'src/utils/theme-contrast.ts'))};`,
        '',
      ].join('\n'),
    );
    execFileSync(join(root, 'node_modules/.bin/rolldown'), [entry, '-o', bundle], {
      stdio: 'inherit',
    });
    const mod = await import(pathToFileURL(bundle).href);
    return { ...mod, via: 'rolldown bundle (/tmp)' };
  }
}

const { deriveSpecialAccentTokens, specialAccentVars, contrastRatio, via } =
  await loadEngine();

const DARK = { bg: '#080808', card: '#121214' };
const LIGHT = { bg: '#FAFAF7', card: '#FFFFFF' };

const CASES = [
  ...['#E63926', '#FFFFFF', '#000000', '#FFFF00', '#0000FF', '#00FF00', '#FF00FF', '#808080', 'nope'].map(
    (accent) => ({ accent, surfaces: DARK, polarity: 'dark' }),
  ),
  { accent: '#E63926', surfaces: LIGHT, polarity: 'light' },
  { accent: '#FFFF00', surfaces: LIGHT, polarity: 'light' },
];

const EXPECTED_VARS = [
  '--special-accent',
  '--special-accent-strong',
  '--special-accent-ink',
  '--special-accent-text',
  '--special-glow',
  '--special-surface-tint',
  '--special-hairline',
  '--special-hairline-strong',
];

let failures = 0;
/** @param {string} msg */
const fail = (msg) => {
  failures += 1;
  console.error(`  FAIL ${msg}`);
};

console.log(`special-color-probe (engine via ${via})`);
console.log(
  'accent    pol   accentText  txt/bg txt/card  accentStrong accentInk ink/strong  mutedText mut/bg mut/card',
);

for (const { accent, surfaces, polarity } of CASES) {
  const t = deriveSpecialAccentTokens(accent, surfaces);
  const vars = specialAccentVars(t);

  const txtBg = contrastRatio(t.accentText, surfaces.bg);
  const txtCard = contrastRatio(t.accentText, surfaces.card);
  const inkStrong = contrastRatio(t.accentInk, t.accentStrong);
  const mutBg = contrastRatio(t.mutedText, surfaces.bg);
  const mutCard = contrastRatio(t.mutedText, surfaces.card);

  console.log(
    `${accent.padEnd(9)} ${polarity.padEnd(5)} ${t.accentText}     ` +
      `${txtBg.toFixed(2).padStart(5)}  ${txtCard.toFixed(2).padStart(6)}   ` +
      `${t.accentStrong}      ${t.accentInk}   ${inkStrong.toFixed(2).padStart(6)}     ` +
      `${t.mutedText}   ${mutBg.toFixed(2).padStart(5)}  ${mutCard.toFixed(2).padStart(6)}`,
  );

  if (txtBg < 4.5) fail(`${accent}/${polarity}: accentText ${t.accentText} on bg ${surfaces.bg} = ${txtBg.toFixed(2)} < 4.5`);
  if (txtCard < 4.5) fail(`${accent}/${polarity}: accentText ${t.accentText} on card ${surfaces.card} = ${txtCard.toFixed(2)} < 4.5`);
  if (inkStrong < 4.5) fail(`${accent}/${polarity}: accentInk ${t.accentInk} on accentStrong ${t.accentStrong} = ${inkStrong.toFixed(2)} < 4.5`);
  if (mutBg < 4.5) fail(`${accent}/${polarity}: mutedText ${t.mutedText} on bg ${surfaces.bg} = ${mutBg.toFixed(2)} < 4.5`);
  if (mutCard < 4.5) fail(`${accent}/${polarity}: mutedText ${t.mutedText} on card ${surfaces.card} = ${mutCard.toFixed(2)} < 4.5`);

  for (const key of ['glow', 'surfaceTint', 'hairline', 'hairlineStrong']) {
    if (!t[key].startsWith('color-mix(in srgb,')) {
      fail(`${accent}/${polarity}: ${key} is not a color-mix() string: ${t[key]}`);
    }
  }
  for (const name of EXPECTED_VARS) {
    if (!(name in vars)) fail(`${accent}/${polarity}: specialAccentVars missing ${name}`);
  }
  if (!Object.values(vars).some((v) => v.includes('color-mix('))) {
    fail(`${accent}/${polarity}: specialAccentVars contains no color-mix() value`);
  }
  if (accent === 'nope' && t.accent !== '#E63926') {
    fail(`invalid accent fallback: expected #E63926, got ${t.accent}`);
  }
}

// Default-accent snapshot (Inferno untouched): printed so a token
// change that shifts the flagship's default look is visible here.
const dflt = deriveSpecialAccentTokens('#E63926', DARK);
console.log('\ndefault #E63926 on dark:', JSON.stringify(dflt, null, 2));
console.log('default vars:', JSON.stringify(specialAccentVars(dflt), null, 2));

if (failures > 0) {
  console.error(`\nFAIL — ${failures} assertion(s) failed`);
  process.exit(1);
}
console.log(`\nPASS — ${CASES.length} cases, all floors cleared`);
