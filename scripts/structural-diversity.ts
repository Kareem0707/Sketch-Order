// Structural diversity verification (Modules 5+6, 2026-12-19).
//
// Asserts the Module 5 contract over the REAL gallery data path
// (GALLERY_INDEX traits -> classifyStructuralArchitectures ->
// interleaveWithFlagshipPins, exactly as TemplatesShowcasePage
// builds it):
//   - denominator 153 templates, 16 structural architectures,
//     every architecture <= 10 templates, distinct desktop AND
//     mobile structure signatures per architecture;
//   - gallery ordering is a permutation of the 153, Specials first
//     in settled order, Darb strictly last;
//   - 0 same structural architecture in any 3x3 grid window, in
//     both the full pinned sequence (145 windows) and the visible
//     flexible grid with Specials lifted out (135 windows);
//   - 0 adjacent same display font (152 pairs); adjacent same
//     hero polarity only inside the settled pinned head (2 pairs:
//     Inferno/Monolith, Sketch/Volt), 0 in the interleaved middle
//     and across both pin boundaries;
//   - adjacent same photo-source at its counting floor: covers are
//     87 unsplash / 66 pexels, the pinned head is a 10-pexels run
//     + 7-unsplash run (15 repeats) and the 135-card middle
//     (79/56, unsplash on both boundaries) needs >= 24 repeats by
//     pigeonhole, so the floor is 39 and the solver must hit it;
//   - no sm:/md:/lg:/xl: viewport-breakpoint classes in
//     src/components/storefront except the two deliberate dual-mode
//     chrome components (StorefrontHeader / BottomBarSystem), whose
//     lg: classes must each be paired with an @[64rem] container
//     equivalent so a framed preview follows the frame, not the
//     viewport. Counts for the generic renderer shells outside that
//     directory (TenantLiveStore / Studio / Demo) are reported,
//     not asserted zero — converting them is a separate batch.
//
// Run (rolldown bundles the TS entry; no esbuild in this repo):
//   npm run verify:structural
// Exit 0 + stats JSON on pass; exit 1 with every failure listed.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GALLERY_INDEX } from '../src/components/galleryIndexLite';
import {
  STRUCTURAL_ARCHITECTURES,
  STRUCTURAL_ARCHITECTURE_BY_ID,
  classifyStructuralArchitectures,
  photoSourceFor,
  structuralAffinity,
} from '../src/config/structural-architectures';
import { brandMarkFor } from '../src/config/brand-logos';
import { heroPolarityForTemplate } from '../src/lib/heroArchetypeLite';
import {
  FLAGSHIP_LAST_TEMPLATE_ID,
  SPECIAL_FIRST_TEMPLATE_IDS,
  interleaveWithFlagshipPins,
} from '../src/utils/interleave-templates';

const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);

// --- Classification -------------------------------------------------------
if (GALLERY_INDEX.length !== 153) fail(`gallery index ${GALLERY_INDEX.length}, expected 153`);
if (STRUCTURAL_ARCHITECTURES.length !== 16) {
  fail(`structural architectures ${STRUCTURAL_ARCHITECTURES.length}, expected 16`);
}
const desktopSigs = new Set(STRUCTURAL_ARCHITECTURES.map((a) => a.desktop));
const mobileSigs = new Set(STRUCTURAL_ARCHITECTURES.map((a) => a.mobile));
if (desktopSigs.size !== 16) fail(`distinct desktop signatures ${desktopSigs.size}, expected 16`);
if (mobileSigs.size !== 16) fail(`distinct mobile signatures ${mobileSigs.size}, expected 16`);
for (const a of STRUCTURAL_ARCHITECTURES) {
  if (a.desktop === a.mobile) fail(`${a.id}: desktop and mobile signatures identical`);
  if (a.cap !== 10) fail(`${a.id}: cap ${a.cap}, expected 10`);
}

const structuralById = classifyStructuralArchitectures(
  GALLERY_INDEX.map((tmpl) => ({
    id: tmpl.id,
    arch: tmpl.arch,
    family: tmpl.family,
    heroStyle: tmpl.heroStyle,
    cardStyle: tmpl.cardStyle,
    designWorld: tmpl.designWorld,
    niche: tmpl.niche,
  })),
);
if (structuralById.size !== 153) fail(`classified ${structuralById.size}, expected 153`);
const counts: Record<string, number> = {};
for (const id of structuralById.values()) counts[id] = (counts[id] ?? 0) + 1;
for (const a of STRUCTURAL_ARCHITECTURES) {
  const n = counts[a.id] ?? 0;
  if (n === 0) fail(`${a.id}: empty architecture`);
  if (n > a.cap) fail(`${a.id}: ${n} templates over cap ${a.cap}`);
}
let primaryAffinity = 0;
for (const tmpl of GALLERY_INDEX) {
  const arch = STRUCTURAL_ARCHITECTURE_BY_ID[structuralById.get(tmpl.id)!];
  const affinity = structuralAffinity(
    {
      id: tmpl.id, arch: tmpl.arch, family: tmpl.family,
      heroStyle: tmpl.heroStyle, cardStyle: tmpl.cardStyle,
      designWorld: tmpl.designWorld, niche: tmpl.niche,
    },
    arch,
  );
  if (affinity >= 50) primaryAffinity++;
}

// --- Gallery ordering (same construction as TemplatesShowcasePage) -------
const entries = GALLERY_INDEX.map((tmpl) => ({
  id: tmpl.id,
  family: tmpl.family,
  stageTheme: tmpl.dark ? ('dark' as const) : ('light' as const),
  category: tmpl.category,
  arch: tmpl.arch,
  font: tmpl.displayFont,
  mark: brandMarkFor({
    templateSlug: tmpl.id,
    niche: tmpl.niche ?? undefined,
    category: tmpl.category,
    storeName: tmpl.name,
  }),
  structural: structuralById.get(tmpl.id),
  polarity: heroPolarityForTemplate(tmpl.id, tmpl.niche ?? undefined),
  photoSource: photoSourceFor(tmpl.previewImage),
  tmpl,
}));
const ordered = interleaveWithFlagshipPins(entries);
if (ordered.length !== 153) fail(`ordered ${ordered.length}, expected 153`);
if (new Set(ordered.map((e) => e.id)).size !== 153) fail('ordering is not a permutation of 153');
const head = ordered.slice(0, SPECIAL_FIRST_TEMPLATE_IDS.length).map((e) => e.id);
if (JSON.stringify(head) !== JSON.stringify([...SPECIAL_FIRST_TEMPLATE_IDS])) {
  fail(`special head ${head.join(',')}, expected settled Special-first order`);
}
if (ordered[ordered.length - 1].id !== FLAGSHIP_LAST_TEMPLATE_ID) {
  fail(`last card ${ordered[ordered.length - 1].id}, expected ${FLAGSHIP_LAST_TEMPLATE_ID}`);
}

// 3x3 windows: 9 consecutive positions, all distinct architectures.
const windowViolations = (seq: typeof ordered): number => {
  let bad = 0;
  for (let i = 0; i + 9 <= seq.length; i++) {
    if (new Set(seq.slice(i, i + 9).map((e) => e.structural)).size < 9) bad++;
  }
  return bad;
};
const fullWindows = ordered.length - 8;
const fullBad = windowViolations(ordered);
if (fullBad !== 0) fail(`full sequence 3x3 violations ${fullBad}/${fullWindows}, expected 0`);
const visible = ordered.filter((e) => !SPECIAL_FIRST_TEMPLATE_IDS.includes(e.id));
const visibleWindows = visible.length - 8;
const visibleBad = windowViolations(visible);
if (visibleBad !== 0) fail(`visible grid 3x3 violations ${visibleBad}/${visibleWindows}, expected 0`);

// Adjacency.
const adjacentRepeats = (seq: typeof ordered, pick: (e: (typeof ordered)[number]) => string | undefined) =>
  seq.reduce((n, e, i) => (i > 0 && pick(e) !== undefined && pick(e) === pick(seq[i - 1]) ? n + 1 : n), 0);
const fontRepeats = adjacentRepeats(ordered, (e) => e.font);
if (fontRepeats !== 0) fail(`adjacent same font ${fontRepeats}/152, expected 0`);
const polarityRepeats = adjacentRepeats(ordered, (e) => e.polarity);
// Pinned head = 17 cards (10 Specials + 7 flagships); repeats are
// only allowed inside it. Middle + boundaries must be 0.
const pinnedHead = 17;
const polarityMiddle = adjacentRepeats(ordered.slice(pinnedHead - 1), (e) => e.polarity);
if (polarityMiddle !== 0) fail(`adjacent same polarity in middle/boundaries ${polarityMiddle}, expected 0`);
if (polarityRepeats !== 2) fail(`adjacent same polarity total ${polarityRepeats}, expected 2 (pinned head only)`);

// Photo-source floor, derived from the real counts (not hardcoded
// magic): pinned-head repeats + pigeonhole floor of the middle.
const sourceCounts: Record<string, number> = {};
for (const e of ordered) sourceCounts[e.photoSource] = (sourceCounts[e.photoSource] ?? 0) + 1;
const headSourceRepeats = adjacentRepeats(ordered.slice(0, pinnedHead), (e) => e.photoSource);
const middle = ordered.slice(pinnedHead, -1);
const middleSources: Record<string, number> = {};
for (const e of middle) middleSources[e.photoSource] = (middleSources[e.photoSource] ?? 0) + 1;
const middleMajority = Math.max(...Object.values(middleSources));
const middleMinority = middle.length - middleMajority;
// Both boundaries (Volt, Darb) are the majority source. Counting
// the segment boundary-to-boundary, majority cards can form at
// most (minority + 1) blocks, so same-source adjacencies inside
// the segment are at least majority - (minority + 1), plus the
// two boundary adjacencies when an end card is majority — the
// exact floor incl. boundaries is majority - minority + 1
// (79 - 56 + 1 = 24 for the current catalog).
const middleFloor = middleMajority - middleMinority + 1;
const photoFloor = headSourceRepeats + middleFloor;
const photoRepeats = adjacentRepeats(ordered, (e) => e.photoSource);
if (photoRepeats !== photoFloor) {
  fail(`adjacent same photo-source ${photoRepeats}, expected counting floor ${photoFloor}`);
}
const categoryRepeats = adjacentRepeats(ordered, (e) => e.category);
const heroArchRepeats = adjacentRepeats(ordered, (e) => e.arch);

// --- Breakpoint leaks in storefront components ----------------------------
const DUAL_MODE_ALLOWLIST = new Set(['StorefrontHeader.tsx', 'BottomBarSystem.tsx']);
const breakpointRe = /(?<![@\w-])(?:sm|md|lg|xl):/g;
let storefrontBreakpointHits = 0;
let dualModePaired = 0;
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
for (const file of walk('src/components/storefront')) {
  if (!/\.(tsx|ts)$/.test(file)) continue;
  const base = file.split('/').pop() ?? file;
  const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const line of source.split('\n')) {
    const code = line.replace(/\/\/.*$/, '');
    const hits = code.match(breakpointRe) ?? [];
    if (hits.length === 0) continue;
    if (DUAL_MODE_ALLOWLIST.has(base)) {
      // Every lg: class must ride with an @[64rem] container twin.
      if (!code.includes('@[64rem]') && !code.includes('@max-[64rem]')) {
        fail(`${file}: unpaired viewport breakpoint: ${line.trim()}`);
      } else {
        dualModePaired += hits.length;
      }
    } else {
      storefrontBreakpointHits += hits.length;
      fail(`${file}: viewport breakpoint leak: ${line.trim()}`);
    }
  }
}
// Reported, not asserted: generic renderer shells outside the
// storefront component directory still use viewport breakpoints.
const shellBreakpointCounts: Record<string, number> = {};
for (const file of [
  'src/components/TenantLiveStore.tsx',
  'src/components/FullPageStoreStudio.tsx',
  'src/components/DemoStorefront.tsx',
]) {
  const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  shellBreakpointCounts[file] = (code.match(breakpointRe) ?? []).length;
}

const stats = {
  templates: GALLERY_INDEX.length,
  architectures: STRUCTURAL_ARCHITECTURES.length,
  architectureCounts: Object.fromEntries(
    STRUCTURAL_ARCHITECTURES.map((a) => [a.id, counts[a.id] ?? 0]),
  ),
  primaryAffinityAssignments: `${primaryAffinity}/153`,
  ordering: {
    head: head,
    last: ordered[ordered.length - 1].id,
    fullWindows: `${fullWindows - fullBad}/${fullWindows} clean`,
    visibleGridWindows: `${visibleWindows - visibleBad}/${visibleWindows} clean`,
    adjacentSameFont: fontRepeats,
    adjacentSamePolarity: polarityRepeats,
    adjacentSamePolarityMiddle: polarityMiddle,
    adjacentSamePhotoSource: photoRepeats,
    photoSourceFloor: photoFloor,
    photoSourceCounts: sourceCounts,
    adjacentSameCategory: categoryRepeats,
    adjacentSameHeroArch: heroArchRepeats,
  },
  breakpoints: {
    storefrontComponentLeaks: storefrontBreakpointHits,
    dualModePairedLg: dualModePaired,
    shellCountsReportedOnly: shellBreakpointCounts,
  },
};
console.log(JSON.stringify(stats, null, 2));
if (failures.length) {
  console.log(`\nFAIL (${failures.length}):`);
  for (const f of failures.slice(0, 80)) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(
  '\nPASS: 153 templates in 16 structural architectures (cap 10), ' +
    '0 same architecture in any 3x3 window (full + visible grid), ' +
    '0 adjacent same font, polarity repeats only in the pinned head, ' +
    'photo-source repeats at the counting floor, no unpaired ' +
    'viewport breakpoints in storefront components.',
);
