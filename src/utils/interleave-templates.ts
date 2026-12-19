// interleave-templates — Worker C4 (2026-12-11, unified-renderer Phase 2).
//
// Deterministic reordering of the gallery's default "الكل" list so no two
// horizontally adjacent cards (3-column grid) repeat the same storefront
// archetype or the same stage theme, and vertically adjacent cards differ
// where the catalogue allows it.
//
// WHY IT EXISTS — the default order is raw catalog order, so long runs of
// one family / one theme sit side by side (baseline, measured first-hand
// 2026-12-11 over the 143-template catalog: horizontal pairs 95 — same
// archetype 13, same theme 66, both 10; longest light run 28 cards).
// This util is the Root Fix 3 implementation.
//
// LAYOUT ARCHETYPE — `layoutArchetype` does not exist anywhere else in the
// codebase yet; it is defined HERE and derived per template by
// `layoutArchetypeFor`, in this priority order:
//   1. SIGNATURE PARADIGM wins — the 16 templates whose whole storefront
//      is replaced by a paradigm component in FullPageStoreStudio.tsx
//      (~845-866, via the 16 paradigm flags in templateFeatures.ts:
//      bentoGrid / broadsheet / filmstrip / luggageChapters / vsDuel /
//      kineticRibbons / monolithConfigurator + accordionBlinds /
//      dualTrack / galleryDock / archiveTable / studioOS / studioOSLight /
//      spatialCanvas / dispenserBox / ritualConcierge). Each is its own
//      archetype, so two of them can never be "the same archetype".
//   2. PARADIGMS 5–8 CORE LISTS — the spec's archetype groups, each a
//      fixed id list (from the 2026-12-11 gallery spec, paradigms 5–8):
//      vault-drop (7 shoe/streetwear templates), monolith-configurator
//      (extends the sarh signature to the other stone/alabaster stores),
//      spatial-botanical (8 plants/skincare/organic templates),
//      cinematic-gallery (cinehome + all-store — the dark-canvas stores;
//      NOTE all-store is named "dark" by Kareem but computes LIGHT from
//      its bgPage #EAEDED, so it is light on the THEME axis; the
//      archetype axis is independent of the theme axis).
//   3. LAYOUT FAMILY fallback — the template's real layout family
//      (classic / editorial / gallery / market / menu / lookbook, from
//      layoutFamilyForPreset(storeLayoutFor(id))). Two templates that
//      share a family and no signature are the same archetype.
//
// STAGE THEME — 'dark' | 'light', computed by the CALLER from
// templateCardTheme(tmpl).dark (hexLuminance(bgPage) < 0.4). The util
// never reads colours itself, so it stays decoupled from studioData.
//
// HONEST LIMIT — with 29 dark / 114 light templates, 0% same-theme
// horizontal pairs is MATHEMATICALLY IMPOSSIBLE in a 3-column grid: a
// full row needs its middle card dark (L-D-L) to avoid a same-theme
// pair, and 29 darks cover at most 29 of the 48 rows; the remaining 19
// rows are all-light and contribute 18×2 + 1 = 37 same-theme pairs.
// The algorithm therefore guarantees the THEME FLOOR (37) rather than
// 0, and 0 same-archetype horizontal pairs (the largest archetype group
// is 23 templates < 48 rows, so a per-row-distinct arrangement exists).
// Vertical adjacency is a soft goal: dark middles are spread evenly so
// vertical dark-dark adjacencies in the middle column are minimised
// (floor 9 for 29 dark rows over 48), and the repair pass also reduces
// vertical same-archetype pairs where a swap costs nothing horizontally.
//
// CONTRACT — pure function: deterministic (stable, no Math.random, no
// Date, no I/O), total (never throws on any input, including [] and
// singletons), and a permutation: every input template appears exactly
// once in the output (verified by the probe in
// research/unified-renderer-2026-12-11/phase2-c4/probe-interleave.ts).

// Tier membership is single-sourced in config/template-tiers (the
// same set the order/approval locks read); this util only owns the
// ORDER Specials lead in (SPECIAL_FIRST_TEMPLATE_IDS below).
import { isSpecialTemplate } from '../../config/template-tiers';

export type StageTheme = 'dark' | 'light';

/** Minimum shape the interleaver needs per template. Extra fields ride along untouched. */
export interface InterleavableTemplate {
  id: string;
  /** Layout family fallback ('classic' | 'editorial' | 'gallery' | 'market' | 'menu' | 'lookbook'). */
  family: string;
  stageTheme: StageTheme;
  /** Wave 5 (TPL-9/10): sequential-adjacency axes. When supplied, the
   *  gallery order avoids adjacent repeats of category, hero
   *  architecture, display font and brand mark (in addition to the
   *  archetype/theme grid rules). All optional — absent axes are
   *  simply not scored. */
  category?: string;
  arch?: string;
  font?: string;
  mark?: string;
  /** Module 5 structural-diversity axes. When `structural` is
   *  supplied on the interleaved set, the structural solver below
   *  runs instead of the legacy greedy: hard 0 same structural
   *  architecture in any 3x3 window (no repeat within 8 positions,
   *  in both the full pinned sequence and the visible grid sequence
   *  with Specials lifted out), hard 0 adjacent same polarity /
   *  display font, and adjacent same photo-source minimised to its
   *  counting floor (the pinned head and the 87/66 unsplash/pexels
   *  split make 0 mathematically impossible — see solver header). */
  structural?: string;
  polarity?: string;
  photoSource?: string;
}

/** Boundary neighbours for sequential scoring (flagship pins). */
export interface InterleaveBoundaries<T extends InterleavableTemplate> {
  /** Item displayed immediately before this sequence (e.g. Volt). */
  prev?: T;
  /** Item displayed immediately after this sequence (e.g. Darb). */
  next?: T;
}

// ---------------------------------------------------------------------------
// Archetype derivation (rule 1 → 2 → 3, see the header)
// ---------------------------------------------------------------------------

/** Rule 1 — signature paradigm templates: id → archetype (one per template). */
const SIGNATURE_PARADIGMS: Readonly<Record<string, string>> = {
  // Batch 16 named paradigms (templateFeatures.ts paradigm flags).
  mihwar: 'bento-grid',
  nasaq: 'broadsheet',
  kadr: 'filmstrip',
  sabk: 'luggage-chapters',
  fariq: 'vs-duel',
  riwaq: 'kinetic-ribbons',
  sarh: 'monolith-configurator',
  // Batch 14–15 paradigms (FullPageStoreStudio.tsx paradigm branches).
  athar: 'accordion-blinds',
  diya: 'dual-track',
  madar: 'gallery-dock',
  nawah: 'archive-table',
  port: 'studio-os',
  meter: 'studio-os-light',
  safo: 'spatial-canvas',
  rashfa: 'dispenser-box',
  nada: 'ritual-concierge',
};

/** Rule 2 — paradigms 5–8 core lists: archetype → member template ids. */
const PARADIGM_CORE_LISTS: Readonly<Record<string, readonly string[]>> = {
  'vault-drop': [
    'kicks',
    'sneaker-soul',
    'stylish-shoes',
    'volt-sport',
    'ourfit-streetwear',
    'cero',
    'kode',
  ],
  // sarh itself is rule 1; the list extends the archetype to the other
  // stone/alabaster configurator stores.
  'monolith-configurator': ['watch-studio', '3legant-furniture'],
  'spatial-botanical': [
    'nabta-plants',
    'plantly-plants',
    'flower-delivery',
    'glowy-skincare',
    'glowify',
    'yousuf-beauty',
    'rose-beauty',
    'shopery-grocery',
  ],
  'cinematic-gallery': ['cinehome', 'all-store'],
};

const CORE_ARCHETYPE_BY_ID: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PARADIGM_CORE_LISTS).flatMap(([archetype, ids]) =>
    ids.map((id) => [id, archetype] as const),
  ),
);

/**
 * The layout archetype of a template: signature paradigm wins, then the
 * paradigms 5–8 core lists, then the layout family fallback. Unknown ids
 * fall through to the family, so the function is total.
 */
export function layoutArchetypeFor(template: { id: string; family: string }): string {
  return SIGNATURE_PARADIGMS[template.id] ?? CORE_ARCHETYPE_BY_ID[template.id] ?? template.family;
}

// ---------------------------------------------------------------------------
// Interleave
// ---------------------------------------------------------------------------

const COLUMNS = 3;

interface Annotated<T> {
  item: T;
  index: number;
  archetype: string;
  theme: StageTheme;
  category?: string;
  arch?: string;
  font?: string;
  mark?: string;
}

/** Sequential repeat penalty between two neighbours (Wave 5 axes). */
function seqPenalty(
  a: Pick<Annotated<unknown>, 'category' | 'arch' | 'font' | 'mark'>,
  b: Pick<Annotated<unknown>, 'category' | 'arch' | 'font' | 'mark'>,
): number {
  let penalty = 0;
  if (a.category && a.category === b.category) penalty += 8;
  if (a.arch && a.arch === b.arch) penalty += 8;
  if (a.font && a.font === b.font) penalty += 6;
  if (a.mark && a.mark === b.mark) penalty += 6;
  return penalty;
}

function annotateBoundary<T extends InterleavableTemplate>(
  item: T | undefined,
): Annotated<T> | undefined {
  if (!item) return undefined;
  return {
    item,
    index: -1,
    archetype: layoutArchetypeFor(item),
    theme: item.stageTheme,
    category: item.category,
    arch: item.arch,
    font: item.font,
    mark: item.mark,
  };
}

interface Score {
  hArch: number;
  hTheme: number;
  vArch: number;
  vTheme: number;
  /** Sequential category/arch/font/mark repeat penalty (Wave 5). */
  seq: number;
}

function scoreOrder(
  seq: readonly Annotated<unknown>[],
  prev?: Annotated<unknown>,
  next?: Annotated<unknown>,
): Score {
  let hArch = 0;
  let hTheme = 0;
  let vArch = 0;
  let vTheme = 0;
  let seqPenaltyTotal = 0;
  if (prev && seq.length) seqPenaltyTotal += seqPenalty(prev, seq[0]);
  if (next && seq.length) seqPenaltyTotal += seqPenalty(seq[seq.length - 1], next);
  for (let i = 0; i < seq.length; i++) {
    if (i + 1 < seq.length) seqPenaltyTotal += seqPenalty(seq[i], seq[i + 1]);
    if (i % COLUMNS !== COLUMNS - 1 && i + 1 < seq.length) {
      if (seq[i].archetype === seq[i + 1].archetype) hArch++;
      if (seq[i].theme === seq[i + 1].theme) hTheme++;
    }
    if (i + COLUMNS < seq.length) {
      if (seq[i].archetype === seq[i + COLUMNS].archetype) vArch++;
      if (seq[i].theme === seq[i + COLUMNS].theme) vTheme++;
    }
  }
  return { hArch, hTheme, vArch, vTheme, seq: seqPenaltyTotal };
}

/** Weighted cost: sequential + horizontal violations dominate — a swap
 *  must never buy a vertical fix with a sequential/horizontal one. */
function cost(s: Score): number {
  return s.seq * 1000 + s.hArch * 100 + s.hTheme * 100 + s.vArch + s.vTheme;
}

/**
 * Reorder `templates` for grid diversity (see the header for the exact
 * guarantees and the theme floor). The input order is the tie-break order:
 * among equally good candidates the earliest input item wins, so the
 * output is stable for a stable input.
 */
export function interleaveTemplatesForDiversity<T extends InterleavableTemplate>(
  templates: readonly T[],
  boundaries?: InterleaveBoundaries<T>,
): T[] {
  const prevBoundary = annotateBoundary(boundaries?.prev);
  const nextBoundary = annotateBoundary(boundaries?.next);
  const n = templates.length;
  if (n <= 1) return [...templates];

  const annotated: Annotated<T>[] = templates.map((item, index) => ({
    item,
    index,
    archetype: layoutArchetypeFor(item),
    theme: item.stageTheme,
    category: item.category,
    arch: item.arch,
    font: item.font,
    mark: item.mark,
  }));

  // Remaining items, grouped by archetype, each group in input order.
  const byArchetype = new Map<string, Annotated<T>[]>();
  for (const a of annotated) {
    const group = byArchetype.get(a.archetype);
    if (group) group.push(a);
    else byArchetype.set(a.archetype, [a]);
  }
  const remainingByArchetype = (archetype: string): number =>
    byArchetype.get(archetype)?.length ?? 0;

  // Dark pool (input order) — darks are spent as row middles. The two
  // arrays below are the live remaining pools; `pick` removes from them.
  const darks = annotated.filter((a) => a.theme === 'dark');
  const lights = annotated.filter((a) => a.theme === 'light');
  // Removing an item from its archetype group once it is placed.
  const removeFromGroup = (a: Annotated<T>): void => {
    const group = byArchetype.get(a.archetype);
    if (!group) return;
    const at = group.indexOf(a);
    if (at >= 0) group.splice(at, 1);
  };
  const removeFromPools = (a: Annotated<T>): void => {
    removeFromGroup(a);
    const di = darks.indexOf(a);
    if (di >= 0) darks.splice(di, 1);
    const li = lights.indexOf(a);
    if (li >= 0) lights.splice(li, 1);
  };

  // Row plan: ceil(n / 3) rows; the last row holds the remainder (1–3).
  const rowCount = Math.ceil(n / COLUMNS);
  const rowSize = (r: number): number =>
    r === rowCount - 1 ? n - COLUMNS * (rowCount - 1) : COLUMNS;

  // Dark-middle rows: evenly spread over the rows that have a middle slot
  // (size ≥ 2), so vertical dark-dark adjacency in the middle column is
  // minimised. Bresenham-style spacing: row r is a dark row when the
  // scaled count ticks over.
  //
  // A dark in a SHORT row (size 2) saves only 1 same-theme pair (LL → LD)
  // while a dark in a FULL row saves 2 (LLL → LDL), so when the dark
  // budget fits inside the full rows the short rows are NOT candidates:
  // with 29 darks / 47 full rows / 1 short row, putting a dark in the
  // short row costs 38 same-theme pairs instead of the 37 floor.
  const darkRows = new Set<number>();
  const rowsWithMiddle = Array.from({ length: rowCount }, (_, r) => r).filter(
    (r) => rowSize(r) >= 2,
  );
  const fullRows = rowsWithMiddle.filter((r) => rowSize(r) === COLUMNS);
  const darkBudget = Math.min(darks.length, rowsWithMiddle.length);
  const rowsForDark = darkBudget <= fullRows.length ? fullRows : rowsWithMiddle;
  for (let k = 0; k < darkBudget; k++) {
    // k-th dark row, spread evenly: position ≈ (k + 0.5) * rows / budget.
    const r = rowsForDark[Math.floor(((k + 0.5) * rowsForDark.length) / darkBudget)];
    darkRows.add(r);
  }

  // Pick the best remaining candidate for a slot.
  // `wantDark` — middle of a dark row (dark preferred, light fallback).
  // `wantLight` — edge slots (light preferred, so darks survive for middles).
  // Hard rule: archetype must differ from `blockedArchetypes` (the row
  // neighbours already placed). Soft rule: prefer an archetype / theme
  // different from the card above (same column, previous row).
  const pick = (
    blockedArchetypes: ReadonlySet<string>,
    above: Annotated<T> | undefined,
    wantDark: boolean,
    prevSeq: Annotated<T> | undefined,
    isLast: boolean,
  ): Annotated<T> | undefined => {
    const pool = wantDark ? darks : lights;
    const otherPool = wantDark ? lights : darks;
    // Candidates are scanned in "largest archetype group first, earliest
    // input order inside the group" — this spreads the big families
    // (classic 23, editorial 22, …) across rows instead of spending them
    // in a clump, which is what makes a per-row-distinct arrangement
    // possible at all.
    const orderedArchetypes = [...byArchetype.keys()]
      .filter((a) => remainingByArchetype(a) > 0)
      .sort((a, b) => {
        const diff = remainingByArchetype(b) - remainingByArchetype(a);
        return diff !== 0 ? diff : a < b ? -1 : 1;
      });
    // Remaining count per category — spending the scarcest categories
    // last is what makes zero sequential category repeats reachable
    // (fashion/general are ~1/4 of the catalog each).
    const remainingByCategory = new Map<string, number>();
    for (const group of byArchetype.values()) {
      for (const c of group) {
        if (c.category) remainingByCategory.set(c.category, (remainingByCategory.get(c.category) ?? 0) + 1);
      }
    }
    const scan = (candidates: readonly Annotated<T>[]): Annotated<T> | undefined => {
      let best: Annotated<T> | undefined;
      let bestPenalty = Infinity;
      for (const arch of orderedArchetypes) {
        for (const c of byArchetype.get(arch) ?? []) {
          if (!candidates.includes(c)) continue;
          if (blockedArchetypes.has(c.archetype)) continue;
          const penalty =
            (above && c.archetype === above.archetype ? 2 : 0) +
            (above && c.theme === above.theme ? 1 : 0) +
            (prevSeq ? seqPenalty(prevSeq, c) * 10 : 0) +
            (isLast && nextBoundary ? seqPenalty(c, nextBoundary) * 10 : 0) +
            // Above-card sequential axes are a soft echo of the same
            // rule (vertical neighbours in the 3-column grid).
            (above ? seqPenalty(above, c) : 0) -
            Math.min(c.category ? (remainingByCategory.get(c.category) ?? 0) : 0, 12) / 12;
          if (!best || penalty < bestPenalty) {
            best = c;
            bestPenalty = penalty;
          }
        }
      }
      return best;
    };
    // Archetype exhaustion inside one pool: any item from that pool,
    // ignoring the row-neighbour block (accept the violation; the repair
    // pass tries to fix it by swapping).
    const anyFrom = (candidates: readonly Annotated<T>[]): Annotated<T> | undefined => {
      for (const arch of orderedArchetypes) {
        const c = (byArchetype.get(arch) ?? []).find((x) => candidates.includes(x));
        if (c) return c;
      }
      return undefined;
    };
    // Theme discipline: the primary pool is exhausted (archetype-valid
    // first, then any item) BEFORE touching the other pool. That is what
    // protects the theme floor — a dark is never spent on an edge slot
    // while a light remains, and a light never steals a dark middle
    // while a dark remains.
    let chosen = scan(pool) ?? anyFrom(pool);
    if (!chosen) chosen = scan(otherPool) ?? anyFrom(otherPool);
    if (!chosen) return undefined;
    removeFromPools(chosen);
    return chosen;
  };

  // Greedy fill, row-major order.
  const placed: Annotated<T>[] = new Array(n);
  let pos = 0;
  for (let r = 0; r < rowCount; r++) {
    const size = rowSize(r);
    const blocked = new Set<string>();
    for (let s = 0; s < size; s++) {
      const above = pos - COLUMNS >= 0 ? placed[pos - COLUMNS] : undefined;
      const isMiddle = size >= 2 && s === 1;
      const wantDark = isMiddle && darkRows.has(r);
      const prevSeq = pos > 0 ? placed[pos - 1] : prevBoundary;
      const chosen = pick(blocked, above, wantDark, prevSeq, pos === n - 1);
      if (!chosen) break; // cannot happen while items remain (guarded)
      placed[pos] = chosen;
      blocked.add(chosen.archetype);
      pos++;
    }
  }

  // Safety net: if the greedy pass ever left a slot empty (defensive —
  // the pools are exhausted only when all items are placed), append the
  // leftovers in input order. The permutation guarantee holds either way.
  const placedSet = new Set(placed.filter(Boolean));
  for (const a of annotated) {
    if (!placedSet.has(a)) {
      const empty = placed.indexOf(undefined as unknown as Annotated<T>);
      if (empty >= 0) placed[empty] = a;
      else placed.push(a);
    }
  }

  // Repair pass — swaps only, so the permutation is preserved.
  // 1) Fix any remaining horizontal same-archetype violation by swapping
  //    the right card of the pair with a card from another row.
  // 2) Reduce vertical violations (archetype, then theme) with swaps
  //    that never increase the horizontal counts.
  // Deterministic scan order, bounded iterations, strict improvement.
  const swap = (i: number, j: number): void => {
    const tmp = placed[i];
    placed[i] = placed[j];
    placed[j] = tmp;
  };
  const rowOf = (i: number): number => Math.floor(i / COLUMNS);

  for (let pass = 0; pass < 10; pass++) {
    let fixed = false;
    for (let i = 0; i + 1 < n; i++) {
      if (i % COLUMNS === COLUMNS - 1) continue;
      if (placed[i].archetype !== placed[i + 1].archetype) continue;
      // Try swapping placed[i+1] with a card from a different row.
      for (let j = 0; j < n; j++) {
        if (rowOf(j) === rowOf(i) || j === i || j === i + 1) continue;
        const before = scoreOrder(placed, prevBoundary, nextBoundary);
        if (before.hArch === 0) break;
        swap(i + 1, j);
        const after = scoreOrder(placed, prevBoundary, nextBoundary);
        if (after.hArch < before.hArch && after.hTheme <= before.hTheme && after.seq <= before.seq) {
          fixed = true;
          break;
        }
        swap(i + 1, j); // revert
      }
      if (scoreOrder(placed, prevBoundary, nextBoundary).hArch === 0) break;
    }
    if (!fixed || scoreOrder(placed, prevBoundary, nextBoundary).hArch === 0) break;
  }

  for (let pass = 0; pass < 20; pass++) {
    const before = scoreOrder(placed, prevBoundary, nextBoundary);
    const beforeCost = cost(before);
    let improved = false;
    outer: for (let i = 0; i + COLUMNS < n; i++) {
      const sameArch = placed[i].archetype === placed[i + COLUMNS].archetype;
      const sameTheme = placed[i].theme === placed[i + COLUMNS].theme;
      if (!sameArch && !sameTheme) continue;
      for (let j = 0; j < n; j++) {
        if (j === i || j === i + COLUMNS || rowOf(j) === rowOf(i)) continue;
        swap(i + COLUMNS, j);
        const after = scoreOrder(placed, prevBoundary, nextBoundary);
        if (
          after.hArch <= before.hArch &&
          after.hTheme <= before.hTheme &&
          cost(after) < beforeCost
        ) {
          improved = true;
          break outer;
        }
        swap(i + COLUMNS, j); // revert
      }
    }
    if (!improved) break;
  }

  // 3) Sequential repair (Wave 5): eliminate any remaining adjacent
  // category/arch/font/mark repeat (incl. flagship boundaries) with
  // swaps that strictly reduce total cost — seq dominates cost(), so
  // a swap can never trade a sequential repeat for a vertical gain.
  for (let pass = 0; pass < 30; pass++) {
    const before = scoreOrder(placed, prevBoundary, nextBoundary);
    if (before.seq === 0) break;
    const beforeCost = cost(before);
    let improved = false;
    outerSeq: for (let i = 0; i < n; i++) {
      const prevItem = i > 0 ? placed[i - 1] : prevBoundary;
      const nextItem = i + 1 < n ? placed[i + 1] : nextBoundary;
      const bad =
        (prevItem && seqPenalty(prevItem, placed[i]) > 0) ||
        (nextItem && seqPenalty(placed[i], nextItem) > 0);
      if (!bad) continue;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        swap(i, j);
        const after = scoreOrder(placed, prevBoundary, nextBoundary);
        if (after.seq < before.seq && cost(after) < beforeCost) {
          improved = true;
          break outerSeq;
        }
        swap(i, j); // revert
      }
    }
    if (!improved) break;
  }

  return placed.map((a) => a.item);
}

// ---------------------------------------------------------------------------
// Flagship pins (Module 2, 2026-12-13; top-8 showcase 2026-12-14;
// Inferno flagship 2026-12-15; SPECIAL FIRST 2026-12-18, Kareem
// «خلي السبيشيال هو اللي معروض في الاول») — default "الكل" ordering
// only.
//
// The default gallery (home showcase strip + /templates "الكل") opens
// with the 7 Special Templates — Inferno, Monolith, Atelier, Stride,
// Nexus, Aether, Chrono (homepage shows exactly the first six) —
// then the previous showcase flagships Naseem, Maskan, Codebase,
// Kicks, Nabta, Sitra, Sketch, Volt — and closes with Darb
// strictly last (#144 of 144); everything between keeps the
// interleave above. Maskan (maskan-furniture) is NOT in the 144
// catalog: it was removed by the 2026-12-10 >70% dedup (keeper
// 3legant-furniture), so its pin is skipped by pinFlagshipTemplates
// and the eight present flagships occupy positions 1-8 in the
// specified relative order (after the 7 Special Templates).
// Restoring Maskan needs no code change here — the id already sits
// after Inferno. Volt is the electronics template 'volt' (not Volta
// 'volt-sport', not VoltLab).
// Category-filtered views, search, favorites and "الأقسام الأكبر"
// do NOT use the flagship/Darb pins — the flexible rest keeps its
// view order (catalog order, or largest-niche-first for الأقسام
// الأكبر), so Darb is not forced last inside its own category.
// Specials are the one exception in EVERY view: partitionSpecialFirst
// below lifts them ahead of the rest (Worker D, 2026-12-19) — raw
// catalog order alone buried them at catalogIndex 110-119, i.e.
// near the END of their own category/search results.
// ---------------------------------------------------------------------------

/** Special Templates first (Kareem 2026-12-18 «خلي السبيشيال هو
 * اللي معروض في الاول»): the 10 locked-design flagships lead every
 * default surface — homepage showcase (exactly 6 = Inferno,
 * Monolith, Atelier, Stride, Nexus, Aether; Chrono #7, then the
 * 2026-12-18 streetwear trio Void #8, Kutla #9, Noise #10 in the
 * gallery Special section), gallery «الكل» and the Studio picker —
 * then the previous showcase flagships in their settled order:
 * Naseem, Maskan, Codebase, Kicks, Nabta, Sitra, Sketch, Volt. */
export const SPECIAL_FIRST_TEMPLATE_IDS: readonly string[] = [
  'inferno',
  'monolith',
  'atelier',
  'stride',
  'nexus',
  'aether',
  'chrono',
  'void-raw',
  'kutla-studio',
  'noise-street',
];

export interface SpecialFirstPartition<T> {
  /** Special templates present in the input, in settled
   *  SPECIAL_FIRST_TEMPLATE_IDS order (Inferno first). */
  special: T[];
  /** Every non-Special input item, in its original input order. */
  rest: T[];
  /** special ++ rest — the order a result list renders in. */
  ordered: T[];
}

/**
 * Special-first partition for EVERY template result list (gallery
 * «الكل», category pills, search, favorites, «الأقسام الأكبر»):
 * Specials lead in the settled canonical order, the rest keeps
 * exactly the order the caller already computed for that view
 * (interleave / catalog / largest-niche), and the caller renders
 * `special`, a divider with both counts, then `rest`.
 *
 * Pure and permutation-preserving: items are returned by reference
 * (no field — title, tagline, likes — is read beyond `id` or
 * rewritten), duplicates in the input stay duplicated, and a
 * Special id missing from SPECIAL_FIRST_TEMPLATE_IDS (tier added
 * in config/template-tiers before its order slot is settled)
 * still leads, after the canonical ten, in input order.
 */
export function partitionSpecialFirst<T extends { id: string }>(
  items: readonly T[],
): SpecialFirstPartition<T> {
  const rank = new Map(SPECIAL_FIRST_TEMPLATE_IDS.map((id, i) => [id, i] as const));
  const special: { item: T; index: number }[] = [];
  const rest: T[] = [];
  items.forEach((item, index) => {
    if (isSpecialTemplate(item.id)) special.push({ item, index });
    else rest.push(item);
  });
  special.sort((a, b) => {
    const diff =
      (rank.get(a.item.id) ?? SPECIAL_FIRST_TEMPLATE_IDS.length) -
      (rank.get(b.item.id) ?? SPECIAL_FIRST_TEMPLATE_IDS.length);
    return diff !== 0 ? diff : a.index - b.index;
  });
  const specialItems = special.map(({ item }) => item);
  return { special: specialItems, rest, ordered: [...specialItems, ...rest] };
}

export const FLAGSHIP_TOP_TEMPLATE_IDS: readonly string[] = [
  ...SPECIAL_FIRST_TEMPLATE_IDS,
  'naseem-perfume',
  'maskan-furniture',
  'codebase-dev',
  'kicks',
  'nabta-plants',
  'sitra-modest',
  'sketch-order',
  'volt',
];

/** Alias naming the 2026-12-14 showcase contract explicitly. */
export const SHOWCASE_TOP_8_TEMPLATE_IDS = FLAGSHIP_TOP_TEMPLATE_IDS;

/** Pinned strictly last in the default "الكل" order: Darb. */
export const FLAGSHIP_LAST_TEMPLATE_ID = 'darb-bikes';

/**
 * Pin the showcase flagships first (in FLAGSHIP_TOP_TEMPLATE_IDS
 * order) and Darb last (#144); the middle keeps its input order untouched. Total and
 * permutation-preserving: ids missing from the input are skipped, every
 * input item appears exactly once.
 */
export function pinFlagshipTemplates<T extends { id: string }>(items: readonly T[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item] as const));
  const pinned = new Set<string>([...FLAGSHIP_TOP_TEMPLATE_IDS, FLAGSHIP_LAST_TEMPLATE_ID]);
  const top = FLAGSHIP_TOP_TEMPLATE_IDS.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
  const middle = items.filter((item) => !pinned.has(item.id));
  const lastItem = byId.get(FLAGSHIP_LAST_TEMPLATE_ID);
  return [...top, ...middle, ...(lastItem ? [lastItem] : [])];
}

// ---------------------------------------------------------------------------
// Structural-diversity solver (Module 5, 2026-12-19).
//
// Orders the non-pinned gallery set under hard constraints, given
// the settled pinned head (Specials + flagships) and Darb last:
//   - 0 same structural architecture in any 3x3 grid window. A 3x3
//     window in the 3-column grid is 9 consecutive positions, so
//     this is exactly "no structural repeat within 8 positions".
//     Enforced in BOTH sequences the visitor sees: the full pinned
//     sequence, and the visible flexible grid (Specials lifted into
//     their own section, so the grid head is the 7 flagships).
//   - 0 adjacent same hero polarity and 0 adjacent same display
//     font, including the Volt -> first and last -> Darb boundaries.
//     (Inside the pinned head itself polarity repeats twice —
//     Inferno/Monolith dark, Sketch/Volt dark — that order is
//     settled product behaviour and is reported, not hidden.)
//   - Adjacent same photo-source minimised to its counting floor.
//     0 is impossible: covers are 87 unsplash / 66 pexels, the
//     pinned head alone is a 10-pexels run then a 7-unsplash run
//     (15 repeats), and the 135-card middle (79 unsplash /
//     56 pexels, unsplash on both boundaries) needs >= 24 repeats
//     by pigeonhole. Floor for the whole gallery = 39; the solver
//     reaches it (scripts/structural-diversity.ts proves it).
// Soft goals, in weight order: photo-source repeats, adjacent
// category / hero-architecture / brand-mark repeats, same stage
// theme horizontally and vertically, same layout archetype
// vertically. Greedy placement with urgency terms, then bounded
// deterministic swap repair that never breaks a hard constraint.
// ---------------------------------------------------------------------------

interface StructuralContext<T extends InterleavableTemplate> {
  /** Pinned head of the full sequence (Specials + flagships). */
  prefix: readonly T[];
  /** Pinned head of the visible grid (flagships only). */
  visiblePrefix: readonly T[];
  /** Pinned last card (Darb), if present. */
  next?: T;
}

function structuralHardOk<T extends InterleavableTemplate>(
  candidate: T,
  placed: readonly T[],
  visiblePlaced: readonly T[],
  remainingAfter: number,
  next: T | undefined,
): boolean {
  // 3x3 window: no structural repeat within the previous 8, in
  // either sequence.
  for (const seq of [placed, visiblePlaced]) {
    for (let i = Math.max(0, seq.length - 8); i < seq.length; i++) {
      if (seq[i].structural && seq[i].structural === candidate.structural) return false;
    }
  }
  const prev = placed[placed.length - 1];
  if (prev) {
    if (candidate.polarity && prev.polarity === candidate.polarity) return false;
    if (candidate.font && prev.font === candidate.font) return false;
  }
  if (next) {
    // Darb's architecture must stay out of the final 8 middle slots
    // or the closing 3x3 window repeats it.
    if (remainingAfter < 8 && candidate.structural === next.structural) return false;
    if (remainingAfter === 0) {
      if (candidate.polarity && next.polarity === candidate.polarity) return false;
      if (candidate.font && next.font === candidate.font) return false;
    }
  }
  return true;
}

/** Soft cost of a full middle ordering (lower is better). */
function structuralSoftCost<T extends InterleavableTemplate>(
  middle: readonly T[],
  context: StructuralContext<T>,
): number {
  const seq: T[] = [
    ...(context.prefix[context.prefix.length - 1]
      ? [context.prefix[context.prefix.length - 1] as T]
      : []),
    ...middle,
    ...(context.next ? [context.next] : []),
  ];
  let cost = 0;
  for (let i = 0; i + 1 < seq.length; i++) {
    const a = seq[i];
    const b = seq[i + 1];
    if (a.photoSource && a.photoSource === b.photoSource) cost += 100;
    if (a.category && a.category === b.category) cost += 30;
    if (a.arch && a.arch === b.arch) cost += 30;
    if (a.mark && a.mark === b.mark) cost += 20;
    // Horizontal grid neighbours (same row of the visible grid):
    // the middle starts after the visible prefix, so row phase is
    // offset by the visible prefix length.
    const visibleIndex = context.visiblePrefix.length + i - 1;
    if (visibleIndex >= 0 && visibleIndex % COLUMNS !== COLUMNS - 1) {
      if (a.stageTheme === b.stageTheme) cost += 3;
    }
  }
  // Vertical neighbours in the visible grid.
  const visible: T[] = [...context.visiblePrefix, ...middle, ...(context.next ? [context.next] : [])];
  for (let i = 0; i + COLUMNS < visible.length; i++) {
    if (visible[i].stageTheme === visible[i + COLUMNS].stageTheme) cost += 1;
    if (layoutArchetypeFor(visible[i]) === layoutArchetypeFor(visible[i + COLUMNS])) cost += 2;
  }
  return cost;
}

/** Hard-constraint violations in a middle ordering (0 = legal). */
function structuralViolations<T extends InterleavableTemplate>(
  middle: readonly T[],
  context: StructuralContext<T>,
): number {
  let violations = 0;
  for (const prefix of [context.prefix, context.visiblePrefix]) {
    const seq = [...prefix, ...middle, ...(context.next ? [context.next] : [])];
    for (let i = 0; i < seq.length; i++) {
      for (let j = i + 1; j <= Math.min(i + 8, seq.length - 1); j++) {
        if (seq[i].structural && seq[i].structural === seq[j].structural) violations++;
      }
    }
  }
  const seq = [
    ...(context.prefix[context.prefix.length - 1]
      ? [context.prefix[context.prefix.length - 1] as T]
      : []),
    ...middle,
    ...(context.next ? [context.next] : []),
  ];
  for (let i = 0; i + 1 < seq.length; i++) {
    if (seq[i].polarity && seq[i].polarity === seq[i + 1].polarity) violations++;
    if (seq[i].font && seq[i].font === seq[i + 1].font) violations++;
  }
  return violations;
}

export function interleaveStructural<T extends InterleavableTemplate>(
  rest: readonly T[],
  context: StructuralContext<T>,
): T[] {
  // Deterministic restarts: the greedy can paint itself into a
  // corner in the tail (every remaining card blocked by the window
  // or an adjacency rule). Each attempt perturbs the soft weights
  // and tie-breaks; the first hard-legal ordering with the lowest
  // soft cost wins. Attempt 0 is the tuned default and normally
  // succeeds alone.
  let bestMiddle: T[] | undefined;
  let bestObjective = Infinity;
  for (let attempt = 0; attempt < 16; attempt++) {
    const remaining = [...rest];
    const placed: T[] = [...context.prefix];
    const visiblePlaced: T[] = [...context.visiblePrefix];
    const middle: T[] = [];
    const counts = new Map<string, number>();
    const bump = (key: string | undefined, delta: number) => {
      if (key) counts.set(key, (counts.get(key) ?? 0) + delta);
    };
    for (const t of remaining) {
      bump(`s:${t.structural}`, 1);
      bump(`p:${t.photoSource}`, 1);
      bump(`o:${t.polarity}`, 1);
      bump(`f:${t.font}`, 1);
    }
    const hash = (id: string): number => {
      let h = attempt * 2654435761;
      for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
      return (h % 1000) / 1000;
    };
    const photoWeight = 100 - attempt * 4;
    const categoryWeight = 30 + (attempt % 3) * 12;
    const urgency = 2 + (attempt % 4) * 0.7;

    while (remaining.length > 0) {
      const prev = placed[placed.length - 1];
      let best: T | undefined;
      let bestScore = Infinity;
      for (const candidate of remaining) {
        if (
          !structuralHardOk(candidate, placed, visiblePlaced, remaining.length - 1, context.next)
        ) {
          continue;
        }
        let score = attempt === 0 ? 0 : hash(candidate.id) * attempt * 0.6;
        if (prev) {
          if (candidate.photoSource && candidate.photoSource === prev.photoSource) score += photoWeight;
          if (candidate.category && candidate.category === prev.category) score += categoryWeight;
          if (candidate.arch && candidate.arch === prev.arch) score += 30;
          if (candidate.mark && candidate.mark === prev.mark) score += 20;
          if (candidate.stageTheme === prev.stageTheme) score += 4;
        }
        // Urgency: spend architectures / sources / polarities with
        // the most cards left first, or the tail cannot satisfy
        // the window and adjacency rules.
        score -= (counts.get(`s:${candidate.structural}`) ?? 0) * urgency;
        score -= (counts.get(`p:${candidate.photoSource}`) ?? 0) * 0.3;
        score -= (counts.get(`o:${candidate.polarity}`) ?? 0) * 0.2;
        score -= (counts.get(`f:${candidate.font}`) ?? 0) * 0.2;
        if (score < bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      if (!best) break; // cornered: discard this attempt
      remaining.splice(remaining.indexOf(best), 1);
      bump(`s:${best.structural}`, -1);
      bump(`p:${best.photoSource}`, -1);
      bump(`o:${best.polarity}`, -1);
      bump(`f:${best.font}`, -1);
      middle.push(best);
      placed.push(best);
      visiblePlaced.push(best);
    }
    if (remaining.length > 0) continue;

    // Swap repair: strictly reduce the objective (hard violations
    // dominate, then soft cost). Only positions that currently
    // contribute an adjacency repeat are swap sources, so this
    // stays cheap enough for the gallery's first paint.
    // A completed greedy attempt is hard-legal by construction
    // (every placement passed structuralHardOk); repair only has
    // to keep it legal, which a local check around the two swapped
    // positions decides — full revalidation per swap would cost
    // ~1s on the gallery's first paint.
    const swapLegal = (i: number, j: number): boolean => {
      for (const prefix of [context.prefix, context.visiblePrefix]) {
        const seq = [...prefix, ...middle, ...(context.next ? [context.next] : [])];
        for (const pos of [prefix.length + i, prefix.length + j]) {
          for (let k = Math.max(0, pos - 8); k <= Math.min(pos + 8, seq.length - 1); k++) {
            if (k !== pos && seq[k].structural && seq[k].structural === seq[pos].structural) {
              return false;
            }
          }
        }
      }
      const seq = [
        ...(context.prefix[context.prefix.length - 1]
          ? [context.prefix[context.prefix.length - 1] as T]
          : []),
        ...middle,
        ...(context.next ? [context.next] : []),
      ];
      for (const pos of [i + 1, j + 1]) {
        for (const k of [pos - 1, pos]) {
          if (k < 0 || k + 1 >= seq.length) continue;
          if (seq[k].polarity && seq[k].polarity === seq[k + 1].polarity) return false;
          if (seq[k].font && seq[k].font === seq[k + 1].font) return false;
        }
      }
      return true;
    };
    let current = structuralSoftCost(middle, context);
    let evaluations = 0;
    for (let pass = 0; pass < 40 && current > 0 && evaluations < 600; pass++) {
      const seq: T[] = [
        ...(context.prefix[context.prefix.length - 1]
          ? [context.prefix[context.prefix.length - 1] as T]
          : []),
        ...middle,
        ...(context.next ? [context.next] : []),
      ];
      const bad = new Set<number>();
      for (let i = 0; i + 1 < seq.length; i++) {
        const a = seq[i];
        const b = seq[i + 1];
        if (
          (a.photoSource && a.photoSource === b.photoSource) ||
          (a.category && a.category === b.category) ||
          (a.arch && a.arch === b.arch) ||
          (a.mark && a.mark === b.mark) ||
          (a.polarity && a.polarity === b.polarity) ||
          (a.font && a.font === b.font)
        ) {
          if (i - 1 >= 0) bad.add(i - 1);
          if (i < middle.length) bad.add(i);
        }
      }
      let improved = false;
      outer: for (const i of bad) {
        for (let j = 0; j < middle.length && evaluations < 600; j++) {
          if (j === i) continue;
          evaluations++;
          const tmp = middle[i];
          middle[i] = middle[j];
          middle[j] = tmp;
          const next = structuralSoftCost(middle, context);
          if (next < current && swapLegal(i, j)) {
            current = next;
            improved = true;
            break outer;
          }
          middle[j] = middle[i];
          middle[i] = tmp;
        }
      }
      if (!improved) break;
    }
    if (current < bestObjective) {
      bestObjective = current;
      bestMiddle = [...middle];
      if (structuralViolations(middle, context) === 0) break;
    }
  }
  // Total-permutation fallback (heavily filtered subsets where no
  // attempt completes): legacy interleave order.
  return bestMiddle ?? interleaveTemplatesForDiversity(rest, {
    prev: context.prefix[context.prefix.length - 1],
    next: context.next,
  });
}

/**
 * Default "الكل" gallery order: showcase flagships pinned, the remaining
 * templates interleaved for grid diversity (unchanged algorithm), Darb
 * strictly last.
 */
export function interleaveWithFlagshipPins<T extends InterleavableTemplate>(
  templates: readonly T[],
): T[] {
  const pinned = new Set<string>([...FLAGSHIP_TOP_TEMPLATE_IDS, FLAGSHIP_LAST_TEMPLATE_ID]);
  const rest = templates.filter((t) => !pinned.has(t.id));
  const byId = new Map(templates.map((t) => [t.id, t] as const));
  const topPresent = FLAGSHIP_TOP_TEMPLATE_IDS.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
  // Sequential scoring spans the pin boundaries: last flagship (Volt)
  // -> first interleaved card, and last interleaved card -> Darb.
  const boundaries: InterleaveBoundaries<T> = {
    prev: topPresent[topPresent.length - 1],
    next: byId.get(FLAGSHIP_LAST_TEMPLATE_ID),
  };
  // Module 5: when the caller supplies structural architectures,
  // the structural solver orders the middle under the 3x3-window /
  // polarity / font hard constraints (photo-source at its floor).
  // The visible grid lifts Specials into their own section, so its
  // pinned head is the flagships after the Specials.
  const orderedRest =
    rest.length > 0 && rest.every((t) => t.structural)
      ? interleaveStructural(rest, {
          prefix: topPresent,
          visiblePrefix: topPresent.filter(
            (t) => !SPECIAL_FIRST_TEMPLATE_IDS.includes(t.id),
          ),
          next: boundaries.next,
        })
      : interleaveTemplatesForDiversity(rest, boundaries);
  return pinFlagshipTemplates([
    ...templates.filter((t) => pinned.has(t.id)),
    ...orderedRest,
  ]);
}
