// Contrast audit over every template palette + colour scheme
// (Module 3, 2026-12-14). Parses the raw palettes out of
// studioData.ts / studioColorSchemes.ts, derives the safe palette
// with the SAME code the app ships (src/utils/theme-contrast.ts,
// imported via Node's type stripping), and asserts every token
// clears its WCAG floor. Also prints the raw-palette failure counts
// so the before/after stays visible.
//
//   node scripts/audit-template-contrast.mjs
//
// Exit code 1 if any derived token fails its floor.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  applyColorMode,
  blendHex,
  contrastRatio,
  contrastTextOn,
  deriveSafePalette,
} from '../src/utils/theme-contrast.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** @param {string} p */
const read = (p) => readFileSync(join(root, p), 'utf8');

/**
 * @typedef {{ id: string, accent: string, bgPage: string, cardBg: string, textColor: string }} Palette
 * @typedef {ReturnType<typeof deriveSafePalette>} SafePalette
 */

/**
 * @param {string} src
 * @param {string | null} regionStart
 * @param {string | null} regionEnd
 * @param {string} accentKey
 * @returns {Palette[]}
 */
function parsePalettes(src, regionStart, regionEnd, accentKey) {
  const region = src.slice(
    regionStart ? src.indexOf(regionStart) : 0,
    regionEnd ? src.indexOf(regionEnd) : undefined,
  );
  const ids = [...region.matchAll(/\bid:\s*'([^']+)'/g)];
  /** @type {Palette[]} */
  const out = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (let i = 0; i < ids.length; i++) {
    const block = region.slice(ids[i].index, i + 1 < ids.length ? ids[i + 1].index : region.length);
    /** @param {string} k */
    const get = (k) => {
      const m = new RegExp(`${k}:\\s*'(#[0-9A-Fa-f]{6})'`).exec(block);
      return m ? m[1].toUpperCase() : null;
    };
    const p = {
      id: ids[i][1],
      accent: get(accentKey),
      bgPage: get('bgPage'),
      cardBg: get('cardBg'),
      textColor: get('textColor'),
    };
    if (p.accent && p.bgPage && p.cardBg && p.textColor && !seen.has(p.id)) {
      seen.add(p.id);
      out.push(/** @type {Palette} */ (p));
    }
  }
  return out;
}

const templates = parsePalettes(
  read('src/components/studioData.ts'),
  'STUDIO_TEMPLATES_CATALOG',
  'export const STUDIO_TEMPLATES',
  'accentColor',
);
const schemes = parsePalettes(read('src/components/studioColorSchemes.ts'), null, null, 'accent');

// Raw-palette checks: what the un-derived colours would do if used
// directly (opacity-muted, raw accent surface/text, 14% border).
/** @type {[string, (p: Palette) => boolean][]} */
const rawChecks = [
  ['text/bgPage >= 7', (p) => contrastRatio(p.textColor, p.bgPage) >= 7],
  ['text/cardBg >= 7', (p) => contrastRatio(p.textColor, p.cardBg) >= 7],
  ['muted (text@50%)/bgPage >= 4.5', (p) => contrastRatio(blendHex(p.textColor, p.bgPage, 0.5), p.bgPage) >= 4.5],
  ['muted (text@50%)/cardBg >= 4.5', (p) => contrastRatio(blendHex(p.textColor, p.cardBg, 0.5), p.cardBg) >= 4.5],
  ['accentInk/raw accent >= 7', (p) => contrastRatio(contrastTextOn(p.accent), p.accent) >= 7],
  ['accentInk/raw accent >= 4.5', (p) => contrastRatio(contrastTextOn(p.accent), p.accent) >= 4.5],
  ['raw accent as text/cardBg >= 4.5', (p) => contrastRatio(p.accent, p.cardBg) >= 4.5],
  ['raw accent as text/bgPage >= 4.5', (p) => contrastRatio(p.accent, p.bgPage) >= 4.5],
  ['border (text@14%)/cardBg >= 1.5', (p) => contrastRatio(blendHex(p.textColor, p.cardBg, 0.86), p.cardBg) >= 1.5],
];

// Derived-token checks: the floors deriveSafePalette guarantees.
/** @type {[string, (p: Palette, s: SafePalette) => boolean][]} */
const derivedChecks = [
  ['text/cardBg >= 7', (p, s) => contrastRatio(s.text, p.cardBg) >= 7],
  ['text/bgPage >= 7', (p, s) => contrastRatio(s.text, p.bgPage) >= 7],
  ['muted/cardBg >= 4.5', (p, s) => contrastRatio(s.muted, p.cardBg) >= 4.5],
  ['muted/bgPage >= 4.5', (p, s) => contrastRatio(s.muted, p.bgPage) >= 4.5],
  ['accentInk/accentStrong >= 7', (_p, s) => contrastRatio(s.accentInk, s.accentStrong) >= 7],
  ['accentText/cardBg >= 4.5', (p, s) => contrastRatio(s.accentText, p.cardBg) >= 4.5],
  ['accentText/bgPage >= 4.5', (p, s) => contrastRatio(s.accentText, p.bgPage) >= 4.5],
  ['priceColor/cardBg >= 7', (p, s) => contrastRatio(s.priceColor, p.cardBg) >= 7],
  ['border/cardBg >= 1.5', (p, s) => contrastRatio(s.border, p.cardBg) >= 1.5],
  ['border/bgPage >= 1.5', (p, s) => contrastRatio(s.border, p.bgPage) >= 1.5],
  ['borderStrong/cardBg >= 3', (p, s) => contrastRatio(s.borderStrong, p.cardBg) >= 3],
  ['borderStrong/bgPage >= 3', (p, s) => contrastRatio(s.borderStrong, p.bgPage) >= 3],
];

let failures = 0;
// Colour-mode flips (Studio dark/light toggle): every palette flipped
// to its opposite mode must clear the same derived floors, and the
// flipped RAW text (many branches read textColor directly) must clear
// 7:1 on both flipped surfaces. Same-as-native is identity, already
// covered by the native checks below.
for (const [label, palettes] of /** @type {[string, Palette[]][]} */ ([['templates', templates], ['colour schemes', schemes]])) {
  const flipped = palettes.map((p) => {
    const f = applyColorMode(p, applyColorMode(p).dark ? 'light' : 'dark');
    return { ...p, id: `${p.id}->${f.mode}`, bgPage: f.bgPage, cardBg: f.cardBg, textColor: f.textColor };
  });
  console.log(`\n== ${label} flipped colour mode: ${flipped.length} palettes ==`);
  for (const [name, fn] of /** @type {[string, (p: Palette) => boolean][]} */ ([
    ['raw text/cardBg >= 7', (p) => contrastRatio(p.textColor, p.cardBg) >= 7],
    ['raw text/bgPage >= 7', (p) => contrastRatio(p.textColor, p.bgPage) >= 7],
  ])) {
    const fails = flipped.filter((p) => !fn(p));
    failures += fails.length;
    console.log(`  ${name}: FAIL ${fails.length}/${flipped.length}` + (fails.length ? ` [${fails.map((f) => f.id).join(', ')}]` : ''));
  }
  for (const [name, fn] of derivedChecks) {
    const fails = flipped.filter((p) => !fn(p, deriveSafePalette(p)));
    failures += fails.length;
    console.log(
      `  derived ${name}: FAIL ${fails.length}/${flipped.length}` +
        (fails.length ? ` [${fails.map((f) => f.id).join(', ')}]` : ''),
    );
  }
}
for (const [label, palettes] of /** @type {[string, Palette[]][]} */ ([['templates', templates], ['colour schemes', schemes]])) {
  console.log(`\n== ${label}: ${palettes.length} palettes ==`);
  console.log('-- raw palette (before derivation) --');
  for (const [name, fn] of rawChecks) {
    const fails = palettes.filter((p) => !fn(p));
    console.log(`  ${name}: FAIL ${fails.length}/${palettes.length}`);
  }
  console.log('-- derived safe palette (after) --');
  for (const [name, fn] of derivedChecks) {
    const fails = palettes.filter((p) => !fn(p, deriveSafePalette(p)));
    failures += fails.length;
    console.log(
      `  ${name}: FAIL ${fails.length}/${palettes.length}` +
        (fails.length ? ` [${fails.map((f) => f.id).join(', ')}]` : ''),
    );
  }
}

if (failures > 0) {
  console.error(`\nAUDIT FAILED: ${failures} derived-token violations`);
  process.exit(1);
}
console.log('\nAUDIT PASSED: every derived token clears its floor on every palette.');
