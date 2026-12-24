// StyledRichHeadline (Module 4 — inline word/phrase styler).
//
// Renders a headline string with merchant styling rules applied:
// every exact occurrence of a rule's phrase is wrapped in a <span>
// carrying its colour / font / italic / weight. Pure React nodes —
// no dangerouslySetInnerHTML, so merchant text can never inject
// markup. Matching rules:
//   - exact, case-sensitive substring match (what the merchant typed
//     in the Studio is what gets styled — no fuzzy surprises);
//   - longest phrase first, so a multi-word phrase wins over a
//     single word inside it;
//   - claimed ranges never overlap: once a span of text is styled by
//     one rule, later rules cannot re-wrap inside it (no nested
//     double-wrap, no split spans);
//   - every occurrence of a phrase is styled, not just the first.
// Bidi safety: the whole headline sits in a <bdi> so a mixed
// Arabic/English headline keeps its own direction inside whatever
// block hosts it, and each styled phrase is its own <bdi> so an
// English phrase inside an Arabic headline (or vice versa) cannot
// reorder the surrounding words. dir="auto" on both lets the first
// strong character decide, per the Unicode bidi algorithm.
//
// Field mapping (see TextHighlightRule in types/index.ts): callers
// pass the rules for the slot they render. `rulesForFields` below is
// the shared filter so Studio preview and the live store select the
// exact same rules for the same slot.
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import type { TextHighlightRule } from '../../types';

/** Rules from a config that apply to any of the given target fields. */
// SEC27: hard caps so a hostile/oversized merchant config can
// never turn headline styling into quadratic work: at most 8
// rules, phrases at most 60 chars, matching is linear indexOf
// (never a RegExp built from user input).
export const MAX_HIGHLIGHT_RULES = 8;
export const MAX_HIGHLIGHT_PHRASE = 60;
const MAX_HIGHLIGHT_CLAIMS = 64;

const isUsableRule = (r: TextHighlightRule): boolean =>
  typeof r?.phrase === 'string' &&
  r.phrase.trim().length > 0 &&
  r.phrase.length <= MAX_HIGHLIGHT_PHRASE;

export function rulesForFields(
  rules: TextHighlightRule[] | undefined,
  fields: TextHighlightRule['targetField'][],
): TextHighlightRule[] {
  if (!rules?.length) return [];
  return rules
    .filter((r) => fields.includes(r.targetField) && isUsableRule(r))
    .slice(0, MAX_HIGHLIGHT_RULES);
}

const WEIGHTS: Record<NonNullable<TextHighlightRule['weight']>, number> = {
  normal: 400,
  bold: 700,
  black: 900,
};

function ruleStyle(rule: TextHighlightRule): CSSProperties {
  const style: CSSProperties = {};
  // Only plain hex colours; anything else is dropped, never injected.
  if (/^#[0-9a-fA-F]{3,8}$/.test(rule.colorHex ?? '')) style.color = rule.colorHex;
  if (rule.fontFamily && /^[A-Za-z0-9 ,'"-]+$/.test(rule.fontFamily)) {
    style.fontFamily = rule.fontFamily;
  }
  if (rule.italic) style.fontStyle = 'italic';
  if (rule.weight) style.fontWeight = WEIGHTS[rule.weight];
  return style;
}

interface ClaimedRange {
  start: number;
  end: number;
  rule: TextHighlightRule;
}

export function StyledRichHeadline({
  text,
  rules,
}: {
  text: string;
  rules?: TextHighlightRule[];
}): ReactNode {
  // Module 4: a rule's own fontFamily is the one deliberate override
  // of the inherited store font — make sure that family is actually
  // loaded (idempotent; no-op for families index.html preloads).
  const ruleFonts = (rules ?? [])
    .map((r) => r.fontFamily)
    .filter(Boolean)
    .join('|');
  useEffect(() => {
    if (ruleFonts) {
      void import('../../utils/dynamic-fonts').then((m) => {
        for (const stack of ruleFonts.split('|')) m.ensureGoogleFontLoaded(stack);
      });
    }
  }, [ruleFonts]);
  const active = (rules ?? []).filter(isUsableRule).slice(0, MAX_HIGHLIGHT_RULES);
  if (!text || active.length === 0) return text;

  // Longest phrase first; ties keep the merchant's rule order (the
  // later-applied rule in the Studio list wins a same-length clash
  // only if it claims first — stable sort + claim check below).
  const sorted = [...active].sort((a, b) => b.phrase.length - a.phrase.length);

  const claimed: ClaimedRange[] = [];
  const overlaps = (start: number, end: number) =>
    claimed.some((c) => start < c.end && end > c.start);

  for (const rule of sorted) {
    if (claimed.length >= MAX_HIGHLIGHT_CLAIMS) break;
    let from = 0;
    for (;;) {
      if (claimed.length >= MAX_HIGHLIGHT_CLAIMS) break;
      const idx = text.indexOf(rule.phrase, from);
      if (idx === -1) break;
      const end = idx + rule.phrase.length;
      if (!overlaps(idx, end)) claimed.push({ start: idx, end, rule });
      // Advance past this occurrence either way: occurrences of the
      // same phrase never overlap each other in the output, and a
      // rejected (already-claimed) hit must not loop forever.
      from = idx + 1;
    }
  }
  if (claimed.length === 0) return text;

  claimed.sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let cursor = 0;
  claimed.forEach((c, i) => {
    if (c.start > cursor) parts.push(text.slice(cursor, c.start));
    parts.push(
      <bdi key={`${c.rule.id}-${c.start}-${i}`} dir="auto" style={ruleStyle(c.rule)}>
        {text.slice(c.start, c.end)}
      </bdi>,
    );
    cursor = c.end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));

  return <bdi dir="auto">{parts}</bdi>;
}

export default StyledRichHeadline;
