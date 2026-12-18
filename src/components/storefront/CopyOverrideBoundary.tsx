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

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode() as Text | null;
      while (node) {
        const current = node.nodeValue ?? '';
        const trimmed = current.trim();
        if (trimmed) {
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
