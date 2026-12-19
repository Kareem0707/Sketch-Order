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
//   chrome) are excluded entirely, as are dynamic fields (live
//   price/total amounts, explicit product/store-name slots):
//   those are data with dedicated editors, and an override keyed
//   by one amount/name would bleed onto every equal value.
// - marquee/ticker clone text is one sentence repeated for the
//   loop: the key is the single sentence and the replacement is
//   re-expanded with the same repeat count + separator, applied
//   per clone half so the seamless loop geometry survives.
// - originals are remembered per node/attribute, so changing or
//   clearing an override restores the exact default, and an
//   override value that equals another default never chains.
//   A tracked field React rewrote to a NEW default (language
//   flip, marquee/product change) is untracked and re-matched
//   instead of restoring the stale original over it.
// - MutationObserver (debounced) reapplies after lazy chunks,
//   sheets, language flips and cart renders; it disconnects
//   while applying so our own writes cannot loop.
// - values are written via nodeValue/setAttribute only — never
//   innerHTML — so override text cannot inject markup.
import React, { useLayoutEffect, useRef } from 'react';
import {
  expandRepeatedCopyText,
  isDynamicCopyText,
  normalizeRepeatedCopyText,
  type RepeatedCopyText,
} from '../../../config/copy-overrides';

export type CopyOverrides = Record<string, string>;

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'] as const;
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
  repeated: RepeatedCopyText | null;
  /** Suffix kept after a single-unit replacement (" ✦" clone). */
  suffix: string;
  originalText: string;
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

/** Class/id/data-attribute names of an element, lowercased. */
function semanticNames(el: Element): string {
  const parts: string[] = [
    typeof el.className === 'string' ? el.className : '',
    el.id ?? '',
  ];
  for (const attr of Array.from(el.attributes)) {
    if (attr.name.startsWith('data-')) parts.push(attr.name);
  }
  return parts.join(' ').toLowerCase();
}

const EXPLICIT_DYNAMIC_ATTRS = [
  'data-store-name',
  'data-product-name',
  'data-cart-total',
  'data-preview-cart-total',
  'data-fx-price',
  'data-price',
  'data-total',
];
const NAME_TOKEN =
  /(?:product|item|store|brand|shop)[-_](?:name|title)|(?:^|[\s-_])(?:store-name|brand-name|product-name|wordmark)(?:$|[\s-_])/;
const AMOUNT_TOKEN =
  /(?:^|[\s-_])(?:price|total|subtotal|grand|amount|receipt|payable)(?:$|[\s-_])|cart[-_]summary|checkout[-_]summary|totals[-_]/;

/**
 * Is this field live data rather than merchant copy? Shared by
 * the boundary (never replace) and the inline editor (never open
 * the editor; navigation clicks pass through instead).
 *
 * - explicit slots: [data-store-name], [data-cart-total],
 *   [data-fx-price], … and semantic name/price/total classes;
 * - amount text itself (price / total / discount badge) via
 *   isDynamicCopyText, wherever it renders;
 * - with `structural` (inline editor only): a short field inside
 *   a product card (image + price in a compact container), a
 *   cart line, a product-details heading, or a header/footer
 *   brand slot — product/store names have dedicated editors.
 *   The boundary stays narrower so panel copy for paradigm
 *   product descriptions etc. keeps applying.
 */
export function isDynamicCopyField(
  field: Element,
  root: Element,
  text: string,
  structural = false,
): boolean {
  const trimmed = text.trim();
  if (isDynamicCopyText(trimmed)) return true;
  let node: Element | null = field;
  let hops = 0;
  while (node && node !== root && hops < 8) {
    if (EXPLICIT_DYNAMIC_ATTRS.some((a) => node!.hasAttribute(a))) {
      return true;
    }
    const names = semanticNames(node);
    if (hops <= 3 && NAME_TOKEN.test(names)) return true;
    if (
      hops <= 3 &&
      AMOUNT_TOKEN.test(names) &&
      /[0-9٠-٩]/.test(trimmed)
    ) {
      return true;
    }
    if (structural) {
      // Cart line: name/variant/price/qty are all live data.
      if (
        node.hasAttribute('data-cart-line') ||
        /(?:^|[\s-_])cart[-_](?:item|line)(?:$|[\s-_])/.test(names)
      ) {
        return true;
      }
      // Product-details heading = the product name.
      if (
        /^H[1-3]$/.test(field.tagName) &&
        (node.hasAttribute('data-product-details') ||
          node.hasAttribute('data-product-page'))
      ) {
        return true;
      }
      // Header brand slot = the store name. Paradigm headers
      // render it as a bare short <p>/<span> with no semantic
      // class; non-interactive short text inside <header> is
      // the store name/tagline (nav/search/lang are buttons,
      // the announcement ticker is a marquee track).
      if (
        node.tagName === 'HEADER' &&
        trimmed.length <= 80 &&
        /^(?:P|H[1-6]|SPAN|DIV)$/.test(field.tagName) &&
        !field.closest(
          '.eo-marquee-track,.fx-marquee-track,.header-ticker-track,.sp-marquee-track,.riwaq-track,.at-rail-track,button,a,nav',
        )
      ) {
        return true;
      }
      if (
        (node.tagName === 'HEADER' ||
          node.tagName === 'FOOTER' ||
          node.tagName === 'NAV') &&
        trimmed.length <= 80
      ) {
        let inner: Element | null = field;
        while (inner && inner !== node) {
          if (
            inner.hasAttribute('data-header-brand') ||
            /(?:^|[\s-_])(?:brand|logo|store|wordmark)(?:$|[\s-_])/.test(
              semanticNames(inner),
            )
          ) {
            return true;
          }
          inner = inner.parentElement;
        }
      }
    }
    node = node.parentElement;
    hops += 1;
  }
  if (!structural) return false;
  // Copyright line carries the store name + year.
  if (/©|copyright/iu.test(trimmed) && /\d{4}/.test(trimmed)) return true;
  // Rating / review count is computed product data.
  if (/[★⭐]/.test(trimmed) && /[0-9٠-٩]/.test(trimmed)) return true;
  if (
    trimmed.length < 2 ||
    trimmed.length > 180 ||
    !/^(?:H[3-6]|P|SPAN|DIV|FIGCAPTION)$/.test(field.tagName)
  ) {
    return false;
  }
  // Product row/info block: a short field sharing a compact
  // container with a live amount (name next to its price, even
  // with no image in the row — hero outfit lists, cart rows).
  {
    let container: Element | null = field.parentElement;
    let depth = 0;
    while (container && container !== root && depth < 3) {
      if (
        !/^(?:SECTION|MAIN|HEADER|FOOTER|NAV|FORM)$/.test(container.tagName)
      ) {
        const containerText = (container.textContent ?? '').trim();
        if (
          containerText.length <= 300 &&
          !container.querySelector('h1,h2') &&
          /(?:\d[\d,٬.]*\s*(?:ج\.م|جنيه|EGP|LE|£|€|\$)|(?:ج\.م|EGP)\s*\d)/u.test(
            containerText,
          )
        ) {
          return true;
        }
      }
      container = container.parentElement;
      depth += 1;
    }
  }
  // Product card: a compact container holding an image and a
  // price, with this short field inside it (name/category/badge).
  // Section/main/header containers are too broad (hero copy and
  // section headings live there) and never count.
  let container: Element | null = field.parentElement;
  let depth = 0;
  while (container && container !== root && depth < 5) {
    if (
      !/^(?:SECTION|MAIN|HEADER|FOOTER|NAV|FORM)$/.test(container.tagName)
    ) {
      const containerText = (container.textContent ?? '').trim();
      if (containerText.length <= 450 && !container.querySelector('h1,h2')) {
        const images = container.querySelectorAll(
          'img,video,[data-image-original]',
        ).length;
        if (
          images >= 1 &&
          images <= 3 &&
          /(?:\d[\d,٬.]*\s*(?:ج\.م|جنيه|EGP|LE|£|€|\$)|(?:ج\.م|EGP)\s*\d)/u.test(
            containerText,
          )
        ) {
          return true;
        }
      }
    }
    container = container.parentElement;
    depth += 1;
  }
  return false;
}

/** Preserve the node's original leading/trailing whitespace. */
function withWhitespace(original: string, replacement: string): string {
  const lead = original.match(/^\s*/)?.[0] ?? '';
  const trail = original.match(/\s*$/)?.[0] ?? '';
  return lead + replacement + trail;
}

interface Candidate {
  el: Element;
  key: string;
  repeated: RepeatedCopyText | null;
  suffix: string;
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

    // Lookup by exact key AND by single marquee sentence: a legacy
    // key saved as the whole repeated track still resolves, and a
    // repeated field resolves to its single-sentence key.
    const byUnit = new Map<string, { key: string; value: string }>();
    for (const [key, value] of Object.entries(map)) {
      if (typeof value !== 'string' || isDynamicCopyText(key)) continue;
      if (!byUnit.has(key)) byUnit.set(key, { key, value });
      const unit = normalizeRepeatedCopyText(key, 3)?.unit;
      if (unit && unit !== key && !byUnit.has(unit)) {
        byUnit.set(unit, { key, value });
      }
    }

    let observer: MutationObserver | null = null;
    let timer: number | undefined;

    const appliedFor = (
      tracked: Pick<ElementTracked, 'repeated' | 'suffix'>,
      replacement: string,
    ): string => {
      if (!tracked.repeated) return replacement + tracked.suffix;
      // A legacy value saved already-repeated expands from its
      // single sentence, never repeat × repeat.
      const base =
        normalizeRepeatedCopyText(replacement, 3)?.unit ?? replacement;
      return expandRepeatedCopyText(base, tracked.repeated);
    };

    const apply = () => {
      // Disconnect while applying: our writes must not retrigger.
      observer?.disconnect();

      // Untrack fields React rewrote to a new default (language
      // flip, new marquee/product text): current text is neither
      // our applied value nor the remembered original. Without
      // this the restore pass would stamp the stale original
      // back over the new default.
      for (const field of Array.from(elementSeen.current)) {
        const trackedEl = elementTracked.current.get(field);
        if (!trackedEl) {
          elementSeen.current.delete(field);
          continue;
        }
        const current = (field.textContent ?? '').trim();
        if (
          current !== trackedEl.applied.trim() &&
          current !== trackedEl.originalText
        ) {
          elementTracked.current.delete(field);
          elementSeen.current.delete(field);
        }
      }

      // WHOLE-FIELD pass (2026-12-18): a sentence split across word
      // spans (hero/about) or repeated in a marquee clone never
      // matches a single text node, so the exact-node pass below
      // silently dropped whole-sentence overrides. Match the field
      // element itself (all-inline children), write the replacement
      // into its first text node and blank the rest; originals are
      // remembered per node so clearing restores every fragment.
      if (has) {
        const candidates: Candidate[] = [];
        const elWalker = document.createTreeWalker(
          root,
          NodeFilter.SHOW_ELEMENT,
        );
        let el = elWalker.nextNode() as Element | null;
        while (el) {
          if (
            !elementTracked.current.has(el) &&
            !isLockedOrExcluded(el, root) &&
            isInlineOnly(el)
          ) {
            const text = (el.textContent ?? '').trim();
            if (text && text.length <= 3200) {
              let candidate: Candidate | null = null;
              // Repeated loop text first: even a legacy key saved
              // as the whole track must re-expand, never collapse
              // to the single replacement sentence.
              const repeated = normalizeRepeatedCopyText(text, 3);
              const repeatedHit = repeated
                ? byUnit.get(repeated.unit)
                : undefined;
              const exact = byUnit.get(text);
              if (repeated && repeatedHit) {
                candidate = {
                  el,
                  key: repeatedHit.key,
                  repeated,
                  suffix: '',
                };
              } else if (exact) {
                candidate = {
                  el,
                  key: exact.key,
                  repeated: null,
                  suffix: '',
                };
              } else {
                // One clone unit carrying its loop ornament
                // ("tagline ✦" inside the header ticker): match
                // the sentence, keep the ornament as suffix so
                // every clone span (and its flex gap) survives.
                const ornament = text.match(/^(.+?)(\s*[✦•·|])$/u);
                const ornamentHit = ornament
                  ? byUnit.get(ornament[1].trim())
                  : undefined;
                if (ornament && ornamentHit) {
                  candidate = {
                    el,
                    key: ornamentHit.key,
                    repeated: null,
                    suffix: ornament[2],
                  };
                }
              }
              if (
                candidate &&
                !isDynamicCopyField(el, root, text)
              ) {
                candidates.push(candidate);
              }
            }
          }
          el = elWalker.nextNode() as Element | null;
        }
        // Innermost same-key field wins: a marquee track (two
        // halves × three) and each clone half both match — apply
        // per half so both halves stay identical and the loop
        // geometry (padding/gaps/translate-50%) is preserved.
        // Sentence fragments never match the whole key, so the
        // outer field still wins there.
        const chosen = candidates.filter(
          (c) =>
            !candidates.some(
              (o) => o !== c && o.key === c.key && c.el.contains(o.el),
            ),
        );
        for (const candidate of chosen) {
          const { el: field, key, repeated, suffix } = candidate;
          const replacement = map[key];
          if (typeof replacement !== 'string') continue;
          const applied = appliedFor({ repeated, suffix }, replacement);
          const nodes: { node: Text; original: string }[] = [];
          const tw = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
          let tn = tw.nextNode() as Text | null;
          while (tn) {
            nodes.push({ node: tn, original: tn.nodeValue ?? '' });
            tn = tw.nextNode() as Text | null;
          }
          if (!nodes.length) continue;
          const originalText = (field.textContent ?? '').trim();
          nodes.forEach((entry, i) => {
            const next = i === 0 ? applied : '';
            if (entry.node.nodeValue !== next) entry.node.nodeValue = next;
          });
          elementTracked.current.set(field, {
            key,
            repeated,
            suffix,
            originalText,
            nodes,
            applied,
          });
          elementSeen.current.add(field);
        }
      }
      // Restore fields whose override was cleared/changed away.
      for (const field of Array.from(elementSeen.current)) {
        const trackedEl = elementTracked.current.get(field);
        if (!trackedEl) {
          elementSeen.current.delete(field);
          continue;
        }
        const replacement = has ? map[trackedEl.key] : undefined;
        if (typeof replacement === 'string') {
          const applied = appliedFor(trackedEl, replacement);
          if (applied !== trackedEl.applied) {
            trackedEl.nodes.forEach((entry, i) => {
              const next = i === 0 ? applied : '';
              if (entry.node.nodeValue !== next) {
                entry.node.nodeValue = next;
              }
            });
            trackedEl.applied = applied;
          }
        } else {
          trackedEl.nodes.forEach((entry) => {
            if (entry.node.nodeValue !== entry.original) {
              entry.node.nodeValue = entry.original;
            }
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
        for (
          let a: Element | null = node.parentElement;
          a && a !== root;
          a = a.parentElement
        ) {
          if (elementTracked.current.has(a)) {
            owned = true;
            break;
          }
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
          const hit = has ? byUnit.get(originalKey) : undefined;
          const replacement = hit?.value;
          if (typeof replacement === 'string') {
            if (
              !isLockedOrExcluded(node.parentElement, root) &&
              !(
                node.parentElement &&
                isDynamicCopyField(node.parentElement, root, originalKey)
              )
            ) {
              // A lone repeated text node (no whole-field match)
              // still re-expands into its loop shape.
              const repeated = normalizeRepeatedCopyText(originalKey, 3);
              const expanded =
                repeated && !normalizeRepeatedCopyText(replacement, 3)
                  ? expandRepeatedCopyText(replacement, repeated)
                  : replacement;
              const next = withWhitespace(original, expanded);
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
          const hit = has ? byUnit.get(original.trim()) : undefined;
          const replacement = hit?.value;
          if (
            typeof replacement === 'string' &&
            !isDynamicCopyField(el, root, original.trim())
          ) {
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
