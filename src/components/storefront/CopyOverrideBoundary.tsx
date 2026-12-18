// CopyOverrideBoundary — merchant text editability (2026-12-18).
//
// Wraps a storefront render (Studio preview, live tenant store,
// demo) and replaces EXACT trimmed text-node matches plus
// placeholder / aria-label / title attributes from
// config.copyOverrides (key = exact default visible string, ar
// and en defaults are separate keys). Absent/empty overrides =
// defaults render unchanged; the wrapper is a display:contents
// div so layout/geometry (incl. flex parents, sticky/fixed
// chrome, container queries) is untouched either way, and adding
// the first override never remounts the storefront.
//
// Safety / hygiene:
// - text nodes inside input/textarea/select/contenteditable/
//   script/style are never touched (form values are merchant/
//   customer data, not copy); placeholder/aria-label/title
//   ATTRIBUTES are replaced everywhere except locked subtrees —
//   a checkout placeholder is visible copy.
// - [data-copy-locked] subtrees (Sketch Order seal / platform
//   chrome) are excluded entirely.
// - originals are remembered per node/attribute, so changing or
//   clearing an override restores the exact default, and an
//   override value that equals another default never chains.
// - MutationObserver (debounced) reapplies after lazy chunks,
//   sheets, language flips and cart renders; it disconnects
//   while applying so our own writes cannot loop.
// - values are written via nodeValue/setAttribute only — never
//   innerHTML — so override text cannot inject markup.
import React, { useLayoutEffect, useRef } from 'react';

export type CopyOverrides = Record<string, string>;

const ATTRS = ['placeholder', 'aria-label', 'title'] as const;
const EXCLUDED_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'OPTION',
]);

interface Tracked {
  original: string;
  applied: string;
}

interface ElementTracked {
  key: string;
  repeat: number;
  nodes: { node: Text; original: string }[];
  applied: string;
}

const INLINE_TAGS = new Set([
  'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SMALL', 'MARK', 'A',
  'ABBR', 'CITE', 'CODE', 'DATA', 'DFN', 'KBD', 'Q', 'SAMP', 'SUB',
  'SUP', 'TIME', 'VAR', 'WBR', 'BR', 'FONT',
]);

function isInlineOnly(el: Element): boolean {
  for (const child of Array.from(el.children)) {
    if (!INLINE_TAGS.has(child.tagName)) return false;
    if (!isInlineOnly(child)) return false;
  }
  return true;
}

/** Whole-field match: exact, or the field repeated N times (marquee
 *  clones render text.repeat(3) in one span). Returns repeat count. */
function repeatCount(text: string, key: string): number {
  if (!key || text.length > 3200) return 0;
  if (text === key) return 1;
  const unit = key.endsWith(' ') || key.endsWith('✦') ? key : `${key} `;
  if (text.startsWith(unit)) {
    const n = Math.round(text.length / unit.length);
    if (n >= 2 && n <= 8 && unit.repeat(n).trim() === text) return n;
  }
  return 0;
}

function isLockedOrExcluded(el: Element | null, root: Element): boolean {
  let node: Element | null = el;
  while (node && node !== root) {
    if (EXCLUDED_TAGS.has(node.tagName)) return true;
    if (node.hasAttribute('data-copy-locked')) return true;
    const editable = node.getAttribute('contenteditable');
    if (editable !== null && editable !== 'false') return true;
    node = node.parentElement;
  }
  return false;
}

function isLocked(el: Element | null, root: Element): boolean {
  let node: Element | null = el;
  while (node && node !== root) {
    if (node.hasAttribute('data-copy-locked')) return true;
    node = node.parentElement;
  }
  return false;
}

/** Preserve the node's original leading/trailing whitespace. */
function withWhitespace(original: string, replacement: string): string {
  const lead = original.match(/^\s*/)?.[0] ?? '';
  const trail = original.match(/\s*$/)?.[0] ?? '';
  return lead + replacement + trail;
}

export const CopyOverrideBoundary: React.FC<{
  overrides?: CopyOverrides | null;
  children: React.ReactNode;
}> = ({ overrides, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const textTracked = useRef(new WeakMap<Text, Tracked>());
  const attrTracked = useRef(
    new WeakMap<Element, Map<string, Tracked>>(),
  );
  const elementTracked = useRef(new WeakMap<Element, ElementTracked>());
  const elementSeen = useRef(new Set<Element>());
  const hadOverrides = useRef(false);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const map: CopyOverrides =
      overrides && typeof overrides === 'object' ? overrides : {};
    const has = Object.keys(map).length > 0;
    if (!has && !hadOverrides.current) return;
    hadOverrides.current = has;

    let observer: MutationObserver | null = null;
    let timer: number | undefined;

    const apply = () => {
      // Disconnect while applying: our writes must not retrigger.
      observer?.disconnect();

      // WHOLE-FIELD pass (2026-12-18): a sentence split across word
      // spans (hero/about) or repeated in a marquee clone never
      // matches a single text node, so the exact-node pass below
      // silently dropped whole-sentence overrides. Match the field
      // element itself (all-inline children), write the replacement
      // into its first text node and blank the rest; originals are
      // remembered per node so clearing restores every fragment.
      if (has) {
        const keys = Object.keys(map);
        const candidates: { el: Element; key: string; repeat: number }[] = [];
        const elWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let el = elWalker.nextNode() as Element | null;
        while (el) {
          const trackedEl = elementTracked.current.get(el);
          if (!trackedEl && !isLockedOrExcluded(el, root) && isInlineOnly(el)) {
            const text = (el.textContent ?? '').trim();
            if (text && text.length <= 3200) {
              for (const key of keys) {
                const repeat = repeatCount(text, key);
                if (repeat) { candidates.push({ el, key, repeat }); break; }
              }
            }
          }
          el = elWalker.nextNode() as Element | null;
        }
        // Outermost field wins (a matching ancestor is the field;
        // matching descendants are its fragments/clones inside it).
        const chosen = candidates.filter(
          (c) => !candidates.some((o) => o !== c && o.el.contains(c.el)),
        );
        for (const { el: field, key, repeat } of chosen) {
          const replacement = map[key];
          if (typeof replacement !== 'string') continue;
          const applied = repeat > 1
            ? (replacement.endsWith(' ') ? replacement : `${replacement} `).repeat(repeat).trim()
            : replacement;
          const nodes: { node: Text; original: string }[] = [];
          const tw = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
          let tn = tw.nextNode() as Text | null;
          while (tn) { nodes.push({ node: tn, original: tn.nodeValue ?? '' }); tn = tw.nextNode() as Text | null; }
          if (!nodes.length) continue;
          nodes.forEach((entry, i) => {
            const next = i === 0 ? applied : '';
            if (entry.node.nodeValue !== next) entry.node.nodeValue = next;
          });
          elementTracked.current.set(field, { key, repeat, nodes, applied });
          elementSeen.current.add(field);
        }
      }
      // Restore fields whose override was cleared/changed away.
      for (const field of Array.from(elementSeen.current)) {
        const trackedEl = elementTracked.current.get(field);
        if (!trackedEl) { elementSeen.current.delete(field); continue; }
        const replacement = has ? map[trackedEl.key] : undefined;
        if (typeof replacement === 'string') {
          const applied = trackedEl.repeat > 1
            ? (replacement.endsWith(' ') ? replacement : `${replacement} `).repeat(trackedEl.repeat).trim()
            : replacement;
          if (applied !== trackedEl.applied) {
            trackedEl.nodes.forEach((entry, i) => {
              const next = i === 0 ? applied : '';
              if (entry.node.nodeValue !== next) entry.node.nodeValue = next;
            });
            trackedEl.applied = applied;
          }
        } else {
          trackedEl.nodes.forEach((entry) => {
            if (entry.node.nodeValue !== entry.original) entry.node.nodeValue = entry.original;
          });
          elementTracked.current.delete(field);
          elementSeen.current.delete(field);
        }
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode() as Text | null;
      while (node) {
        const current = node.nodeValue ?? '';
        const trimmed = current.trim();
        // Nodes owned by the whole-field pass are never re-matched
        // (no chaining when a replacement equals another default).
        let owned = false;
        for (let a: Element | null = node.parentElement; a && a !== root; a = a.parentElement) {
          if (elementTracked.current.has(a)) { owned = true; break; }
        }
        if (trimmed && !owned) {
          const tracked = textTracked.current.get(node);
          // React rewrote the node to a new default (language flip,
          // product change): current is neither our applied value
          // nor the remembered original -> treat it as fresh.
          const fresh =
            !tracked ||
            current === tracked.applied ||
            current === tracked.original;
          const original = fresh && tracked ? tracked.original : current;
          const originalKey = original.trim();
          const replacement = has ? map[originalKey] : undefined;
          if (typeof replacement === 'string') {
            if (!isLockedOrExcluded(node.parentElement, root)) {
              const next = withWhitespace(original, replacement);
              if (current !== next) node.nodeValue = next;
              textTracked.current.set(node, { original, applied: next });
            }
          } else if (tracked && fresh && current !== original) {
            // Override cleared/changed away: restore the default.
            node.nodeValue = original;
            textTracked.current.delete(node);
          } else if (tracked && !fresh) {
            textTracked.current.delete(node);
          }
        }
        node = walker.nextNode() as Text | null;
      }

      const els = root.querySelectorAll(
        '[placeholder],[aria-label],[title]',
      );
      els.forEach((el) => {
        if (isLocked(el, root)) return;
        for (const attr of ATTRS) {
          const current = el.getAttribute(attr);
          if (current === null) continue;
          const trimmed = current.trim();
          if (!trimmed) continue;
          let perEl = attrTracked.current.get(el);
          const tracked = perEl?.get(attr);
          const fresh =
            !tracked ||
            current === tracked.applied ||
            current === tracked.original;
          const original = fresh && tracked ? tracked.original : current;
          const replacement = has ? map[original.trim()] : undefined;
          if (typeof replacement === 'string') {
            const next = withWhitespace(original, replacement);
            if (current !== next) el.setAttribute(attr, next);
            if (!perEl) {
              perEl = new Map();
              attrTracked.current.set(el, perEl);
            }
            perEl.set(attr, { original, applied: next });
          } else if (tracked && fresh && current !== original) {
            el.setAttribute(attr, original);
            perEl?.delete(attr);
          } else if (tracked && !fresh) {
            perEl?.delete(attr);
          }
        }
      });

      if (has && observer) {
        observer.observe(root, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: [...ATTRS],
        });
      }
    };

    apply();

    if (has && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => {
        window.clearTimeout(timer);
        timer = window.setTimeout(apply, 40);
      });
      observer.observe(root, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: [...ATTRS],
      });
    }

    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [overrides]);

  return (
    <div ref={rootRef} data-copy-boundary style={{ display: 'contents' }}>
      {children}
    </div>
  );
};
