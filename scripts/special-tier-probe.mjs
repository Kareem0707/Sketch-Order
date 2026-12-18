// Phase 1 dual-tier templates probe.
// Run: node scripts/special-tier-probe.mjs
// No network. Imports the REAL config/template-tiers.ts (Node
// >=22.6 strips the erasable types natively; verified on
// v24.22.1) and asserts the tier contract end to end:
//   1. inferno + monolith + atelier/stride/nexus/aether/chrono are special
//   2. sample catalog ids / unknown / empty are flexible
//   3. strip removes EVERY locked key, keeps every editable key
//   4. flexible + null configs pass through untouched (same ref)
//   5. input config is never mutated
//   6. studioData stamps tier:'special' exactly once (Inferno)
//      and resolves tier on the exported STUDIO_TEMPLATES map
// Exits nonzero on the first failure.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  LOCKED_SPECIAL_CONFIG_KEYS,
  SPECIAL_TEMPLATE_IDS,
  isFontHighlightOpenSpecialTemplate,
  isSpecialTemplate,
  stripSpecialLockedOverrides,
  templateTierKind,
} from '../config/template-tiers.ts';

let passed = 0;
/**
 * @param {string} name
 * @param {() => void} fn
 */
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log('ok -', name);
};

check('inferno is special (trim/case tolerant)', () => {
  assert.equal(templateTierKind('inferno'), 'special');
  assert.equal(templateTierKind(' Inferno '), 'special');
  assert.equal(templateTierKind('INFERNO'), 'special');
  assert.equal(isSpecialTemplate('inferno'), true);
});

check('SPECIAL_TEMPLATE_IDS holds the 10 special templates', () => {
  assert.deepEqual([...SPECIAL_TEMPLATE_IDS], ['inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether', 'chrono', 'void-raw', 'kutla-studio', 'noise-street']);
});

check('sample others + unknown + empty are flexible', () => {
  for (const id of [
    'naseem-perfume',
    'kicks',
    'darb-bikes',
    'sketch-order',
    'inferno-2',
    'not-a-template',
    '',
    '   ',
    null,
    undefined,
  ]) {
    assert.equal(templateTierKind(id), 'flexible', String(id));
    assert.equal(isSpecialTemplate(id), false, String(id));
  }
});

check('locked key list is the Phase 1 contract (16 keys)', () => {
  assert.deepEqual([...LOCKED_SPECIAL_CONFIG_KEYS], [
    'layoutPreset',
    'layoutOverrides',
    'heroArchetype',
    'designWorld',
    'sections',
    'sectionOrder',
    'fontFamily',
    'motionEffects',
    'buttonStyle',
    'backgroundStyle',
    'backgroundIntensity',
    'colorSchemeId',
    'themeId',
    'textHighlights',
    'soundsEnabled',
    'sizeGuide',
  ]);
});

const editable = {
  storeName: 'Inferno',
  tagline: 'بيتزا حرفية من فرن الطوب',
  accentColor: '#E63926',
  colorMode: 'dark',
  products: [{ id: 'inferno-1' }],
  images: { logo: 'https://example.com/logo.png', hero: 'https://example.com/hero.jpg' },
  whatsappNumber: '01000000000',
  storeLanguage: 'en',
};
const locked = Object.fromEntries(
  LOCKED_SPECIAL_CONFIG_KEYS.map((key) => [key, `locked:${key}`]),
);

check('streetwear trio: font/highlight open, layout still locked', () => {
  for (const id of ['void-raw', 'kutla-studio', 'noise-street']) {
    assert.equal(isFontHighlightOpenSpecialTemplate(id), true, id);
    const out = /** @type {Record<string, unknown>} */ (
      stripSpecialLockedOverrides({ ...editable, ...locked }, id)
    );
    assert.equal(out.fontFamily, locked.fontFamily, id);
    assert.equal(out.textHighlights, locked.textHighlights, id);
    for (const key of LOCKED_SPECIAL_CONFIG_KEYS) {
      if (key === 'fontFamily' || key === 'textHighlights') continue;
      assert.equal(key in out, false, `${id}:${key}`);
    }
  }
  for (const id of ['inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether', 'chrono']) {
    assert.equal(isFontHighlightOpenSpecialTemplate(id), false, id);
    const out = stripSpecialLockedOverrides({ ...editable, ...locked }, id);
    assert.equal('fontFamily' in out, false, id);
    assert.equal('textHighlights' in out, false, id);
  }
});

check('strip removes all locked keys, keeps all editable keys', () => {
  const config = { ...editable, ...locked };
  const stripped = stripSpecialLockedOverrides(config, 'inferno');
  assert.deepEqual(stripped, editable);
  for (const key of LOCKED_SPECIAL_CONFIG_KEYS) {
    assert.equal(key in stripped, false, key);
  }
  // Editable values preserved by reference (shallow copy only).
  assert.equal(stripped.products, editable.products);
  assert.equal(stripped.images, editable.images);
});

check('strip never mutates the input config', () => {
  const config = { ...editable, ...locked };
  stripSpecialLockedOverrides(config, 'inferno');
  assert.deepEqual(config, { ...editable, ...locked });
});

check('flexible config is untouched (same reference)', () => {
  const config = { ...editable, ...locked };
  assert.equal(stripSpecialLockedOverrides(config, 'kicks'), config);
  assert.equal(stripSpecialLockedOverrides(config, 'unknown-id'), config);
  assert.deepEqual(config, { ...editable, ...locked });
});

check('null/undefined config passes through unchanged', () => {
  assert.equal(stripSpecialLockedOverrides(null, 'inferno'), null);
  assert.equal(stripSpecialLockedOverrides(undefined, 'inferno'), undefined);
});

check('special config with no locked keys keeps every key', () => {
  const stripped = stripSpecialLockedOverrides({ ...editable }, ' Inferno ');
  assert.deepEqual(stripped, editable);
});

check("studioData: tier:'special' exactly 10 times, on the 10 specials", () => {
  const src = readFileSync(
    new URL('../src/components/studioData.ts', import.meta.url),
    'utf8',
  );
  const occurrences = src.match(/tier:\s*'special'/g) ?? [];
  assert.equal(occurrences.length, 10);
  // The single stamp sits inside the Inferno meta entry.
  for (const id of ['inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether', 'chrono', 'void-raw', 'kutla-studio', 'noise-street']) {
    const at = src.indexOf(`id: '${id}',`);
    const tierAt = src.indexOf("tier: 'special'", at);
    assert.ok(at !== -1 && tierAt > at && tierAt - at < 400, `tier stamp not in ${id} entry`);
  }
});

check('studioData: exported map stamps resolved tier + helper', () => {
  const src = readFileSync(
    new URL('../src/components/studioData.ts', import.meta.url),
    'utf8',
  );
  assert.ok(src.includes('tier: meta.tier ?? templateTierKind(meta.id)'));
  assert.ok(src.includes('export function tierOfTemplate('));
  assert.ok(src.includes('tier?: TemplateTierKind;'));
});

console.log(`\nPASS ${passed}/${passed} special-tier checks`);
