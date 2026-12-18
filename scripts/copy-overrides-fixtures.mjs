// @ts-nocheck — plain-Node tooling script (runtime-asserted).
// Copy-overrides fixtures (merchant text editability, 2026-12-18).
// Run: node scripts/copy-overrides-fixtures.mjs
// No network. Imports the REAL config/copy-overrides.ts +
// config/template-tiers.ts (Node >=22.6 strips erasable types)
// and the generated registry; asserts:
//   1. sanitize caps/cleaning (entries, key/value length, HTML,
//      control chars, empty/identical dropped, non-object absent)
//   2. sanitizeConfigCopyOverrides same-ref passthrough when the
//      key is absent; key deleted when nothing survives
//   3. copyOverrides is NOT a locked Special key (survives strip
//      on nexus/inferno, locked design keys still stripped)
//   4. registry: 153 templates, 10 special / 22 paradigm / 121
//      generic, Nexus شبكة المواصفات/الأداء/92 + EN present,
//      Inferno Arabic product copy present, no seal/governorate/
//      class-name pollution in the common set
//   5. Special-first ordering pins + homepage exactly 6 Special
// Exits nonzero on the first failure.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  COPY_OVERRIDE_MAX_ENTRIES,
  COPY_OVERRIDE_MAX_VALUE_LENGTH,
  sanitizeConfigCopyOverrides,
  sanitizeCopyOverrides,
} from '../config/copy-overrides.ts';
import {
  LOCKED_SPECIAL_CONFIG_KEYS,
  SPECIAL_TEMPLATE_IDS,
  planAllowsTemplate,
  requiredPlanForTemplate,
  stripSpecialLockedOverrides,
} from '../config/template-tiers.ts';
import {
  COMMON_GENERIC_COPY,
  COMMON_SPECIAL_COPY,
  TEMPLATE_COPY,
  TEMPLATE_COPY_KIND,
} from '../src/components/studio/copyFieldRegistry.ts';
import {
  FLAGSHIP_TOP_TEMPLATE_IDS,
  SPECIAL_FIRST_TEMPLATE_IDS,
} from '../src/utils/interleave-templates.ts';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

check('sanitize keeps exact ar/en/numeric keys', () => {
  assert.deepEqual(
    sanitizeCopyOverrides({
      'شبكة المواصفات': 'مواصفاتنا',
      'SPEC GRID': 'OUR SPECS',
      92: '99',
    }),
    { 'شبكة المواصفات': 'مواصفاتنا', 'SPEC GRID': 'OUR SPECS', 92: '99' },
  );
});

check('sanitize drops empty/identical/non-string, strips HTML/control', () => {
  assert.deepEqual(
    sanitizeCopyOverrides({
      'أضف للسلة': '',
      'السلة': 'السلة',
      'الشحن': 42,
      'المجموع': '<b>الإجمالي</b>\u0007',
      '<script>x</script>': 'y',
    }),
    { 'المجموع': 'الإجمالي' },
  );
  assert.equal(sanitizeCopyOverrides(null), undefined);
  assert.equal(sanitizeCopyOverrides(['x']), undefined);
  assert.equal(sanitizeCopyOverrides({}), undefined);
});

check('sanitize caps entries and value length', () => {
  const many = {};
  for (let i = 0; i < COPY_OVERRIDE_MAX_ENTRIES + 50; i += 1) {
    many[`نص ${i}`] = 'بديل';
  }
  assert.equal(
    Object.keys(sanitizeCopyOverrides(many)).length,
    COPY_OVERRIDE_MAX_ENTRIES,
  );
  const long = sanitizeCopyOverrides({
    'نص': 'ا'.repeat(COPY_OVERRIDE_MAX_VALUE_LENGTH + 100),
  });
  assert.equal(long['نص'].length, COPY_OVERRIDE_MAX_VALUE_LENGTH);
});

check('config sanitize: absent key = same reference, junk key deleted', () => {
  const clean = { storeName: 'متجر' };
  assert.equal(sanitizeConfigCopyOverrides(clean), clean);
  const junk = { storeName: 'متجر', copyOverrides: 'nope' };
  const out = sanitizeConfigCopyOverrides(junk);
  assert.equal('copyOverrides' in out, false);
  assert.equal(junk.copyOverrides, 'nope'); // input never mutated
});

check('copyOverrides survives Special lock strip; design keys do not', () => {
  assert.equal(LOCKED_SPECIAL_CONFIG_KEYS.includes('copyOverrides'), false);
  const config = {
    storeName: 'Nexus',
    copyOverrides: { 'شبكة المواصفات': 'مواصفاتنا', 92: '99' },
    layoutPreset: 'x',
    sections: { heroBanner: false },
    fontFamily: 'x',
  };
  for (const id of ['nexus', 'inferno', 'atelier']) {
    const out = stripSpecialLockedOverrides({ ...config }, id);
    assert.deepEqual(out.copyOverrides, config.copyOverrides);
    assert.equal('layoutPreset' in out, false);
    assert.equal('sections' in out, false);
    assert.equal('fontFamily' in out, false);
  }
  const flexible = stripSpecialLockedOverrides(config, 'kaira-fashion');
  assert.equal(flexible, config);
});

check('registry covers 153 templates with the right kinds', () => {
  const kinds = Object.values(TEMPLATE_COPY_KIND);
  assert.equal(kinds.length, 153);
  assert.equal(kinds.filter((k) => k === 'special').length, 10);
  assert.equal(kinds.filter((k) => k === 'paradigm').length, 22);
  assert.equal(kinds.filter((k) => k === 'generic').length, 121);
  for (const fields of Object.values(TEMPLATE_COPY)) {
    assert.ok(fields.length > 0);
  }
});

check('Nexus fields present (ar + en + numeric spec values)', () => {
  const nexus = new Set([...TEMPLATE_COPY.nexus, ...COMMON_SPECIAL_COPY]);
  for (const required of [
    'شبكة المواصفات', 'الأداء', 'البطارية', 'جودة الصوت', 'المتانة',
    '92', '88', '95', '84',
    'SPEC GRID', 'Performance', 'Battery', 'Sound quality', 'Durability',
  ]) {
    assert.ok(nexus.has(required), `missing ${required}`);
  }
});

check('Inferno Arabic product copy is editable via registry', () => {
  const inferno = new Set(TEMPLATE_COPY.inferno);
  assert.ok(inferno.has('سجق مدخن إنفيرنو'));
  assert.ok(inferno.has('عسل حار سيجنتشر، ريحان طازج، موزاريلا مضاعفة، سجق مدخن.'));
});

check('common set has no seal/governorate/class pollution', () => {
  for (const banned of ['Sketch Order', 'مبني بـ', 'القاهرة', 'Cairo']) {
    assert.equal(COMMON_GENERIC_COPY.includes(banned), false, banned);
  }
  for (const field of COMMON_GENERIC_COPY) {
    assert.equal(field.includes('['), false, field);
    assert.equal(field.includes('&&'), false, field);
  }
});

check('Special first: pins + homepage exactly six Special', () => {
  assert.deepEqual([...SPECIAL_FIRST_TEMPLATE_IDS], [
    'inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether', 'chrono',
    'void-raw', 'kutla-studio', 'noise-street',
  ]);
  assert.deepEqual(
    [...FLAGSHIP_TOP_TEMPLATE_IDS.slice(0, 10)],
    [...SPECIAL_FIRST_TEMPLATE_IDS],
  );
  const homeLite = readFileSync(
    new URL('../src/components/homeFlagshipsLite.ts', import.meta.url),
    'utf8',
  );
  const homeIds = [...homeLite.matchAll(/"id": "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(homeIds, [
    'inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether',
  ]);
  const galleryIndex = readFileSync(
    new URL('../src/components/galleryIndexLite.ts', import.meta.url),
    'utf8',
  );
  const galleryIds = [...galleryIndex.matchAll(/"id":"([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(galleryIds.slice(0, 10), [...SPECIAL_FIRST_TEMPLATE_IDS]);
  assert.equal(galleryIds[galleryIds.length - 1], 'darb-bikes');
});

check('streetwear trio copy present in registry', () => {
  const has = (id, field) =>
    new Set([...(TEMPLATE_COPY[id] ?? []), ...COMMON_SPECIAL_COPY]).has(field);
  assert.ok(has('void-raw', 'مختبر القماش'));
  assert.ok(has('kutla-studio', 'مكتشف المقاس'));
  assert.ok(has('noise-street', 'فيت تشيك اليوم'));
  for (const id of ['void-raw', 'kutla-studio', 'noise-street']) {
    assert.equal(TEMPLATE_COPY_KIND[id], 'special', id);
  }
});

check('Special templates are Pro-category only (2026-12-18)', () => {
  assert.equal(SPECIAL_TEMPLATE_IDS.size, 10);
  for (const id of SPECIAL_TEMPLATE_IDS) {
    assert.equal(requiredPlanForTemplate(id), 'pro', id);
    assert.equal(planAllowsTemplate('standard', id), false, id);
    assert.equal(planAllowsTemplate('economy', id), false, id);
    assert.equal(planAllowsTemplate('pro', id), true, id);
    assert.equal(planAllowsTemplate('custom', id), true, id);
  }
  for (const id of Object.keys(TEMPLATE_COPY_KIND)) {
    if (!SPECIAL_TEMPLATE_IDS.has(id)) {
      assert.equal(requiredPlanForTemplate(id), null, id);
      assert.equal(planAllowsTemplate('standard', id), true, id);
    }
  }
});

check('Monolith/Void drop copy clear + editable in registry', () => {
  assert.ok(TEMPLATE_COPY.monolith.includes('تسوق تشكيلة الدروب'));
  assert.ok(!TEMPLATE_COPY.monolith.includes('تسوق الدروب'));
  assert.ok(TEMPLATE_COPY['void-raw'].some((x) => x.includes('تشكيلة الدروب المحدودة')));
});

check('Atelier revealing dress photos replaced with modest set', () => {
  const gallery = readFileSync(
    new URL('../src/components/galleryLite/atelier.ts', import.meta.url),
    'utf8',
  );
  for (const gone of ['11203484', '12633690', '35538618', '19895956', '15591288']) {
    assert.ok(!gallery.includes(gone), gone);
  }
  for (const kept of ['10689371', '17734329', '9218397', '30173375', '8386648']) {
    assert.ok(gallery.includes(kept), kept);
  }
  assert.ok(gallery.includes('قطع طويلة راقية'));
});

console.log(`copy-overrides fixtures: ${passed} passed`);
