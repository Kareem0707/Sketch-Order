import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IMAGE_OVERRIDE_MAX_ENTRIES,
  IMAGE_OVERRIDE_MAX_VALUE_LENGTH,
  imageOverrideKey,
} from '../../../config/image-overrides';
import {
  COPY_OVERRIDE_MAX_ENTRIES,
  COPY_OVERRIDE_MAX_VALUE_LENGTH,
  normalizeRepeatedCopyText,
} from '../../../config/copy-overrides';
import { isDynamicCopyField } from '../storefront/CopyOverrideBoundary';
import { blobToDataUrl, processImageForSlot } from '../../utils/high-res-uploader';
import { AccessibleModal } from '../common/AccessibleModal';
import { useLanguage } from '../../i18n';

// Inline editing inside the Studio preview (Kareem 2026-12-18):
// tap any text -> edit the WHOLE sentence/field in place (never a
// word fragment — word styling stays in the separate word styler);
// long-press / double-click any image -> replace/remove sheet.
// Images include <img>, <picture><source>, SVG <image>, video
// posters and CSS background-image on any element, including a
// hero image sitting as a SIBLING under a gradient overlay (the
// ancestor-only probe missed it: the press target is the overlay
// or its headline, the image is neither target nor ancestor).
// Marquee/ticker text is one sentence repeated for the loop:
// the editor key is the single sentence and the boundary
// re-expands it, so the loop never collapses. Dynamic data
// (product name/price, store name, totals) and interactive
// elements (button/a/nav) are NOT copy-editable here — their
// clicks pass through so the preview still navigates like the
// live store; those fields have dedicated editors.
export const INLINE_HELP_EVENT = 'sketch-inline-help';

// Long-press gesture contract (child C, 2026-12-20): 450ms hold,
// cancelled by >8px movement (scroll/drag), a second touch, or
// pointercancel; a ring grows under the finger as feedback so the
// hold never feels dead on iOS, where there is no haptic/vibrate.
export const INLINE_LONG_PRESS_MS = 450;
export const INLINE_LONG_PRESS_CANCEL_PX = 8;

const INLINE_TAGS = new Set([
  'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SMALL', 'MARK', 'A',
  'ABBR', 'CITE', 'CODE', 'DATA', 'DFN', 'KBD', 'Q', 'SAMP', 'SUB',
  'SUP', 'TIME', 'VAR', 'WBR', 'BR', 'FONT',
]);
const FIELD_TAGS = new Set([
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'BUTTON', 'A', 'LI',
  'FIGCAPTION', 'BLOCKQUOTE', 'TD', 'TH', 'LABEL', 'LEGEND',
  'SUMMARY', 'CAPTION', 'DT', 'DD',
]);
const TRACK_SELECTOR =
  '.eo-marquee-track,.fx-marquee-track,.header-ticker-track,' +
  '.sp-marquee-track,.riwaq-track,.at-rail-track';
const INTERACTIVE_SELECTOR =
  'button,a,[role="button"],[role="link"],[role="tab"],' +
  '[role="menuitem"],[role="option"],[role="switch"],summary,label';
const BG_URL = /url\(["']?([^"')]+)["']?\)/;

function isInlineOnly(el: Element): boolean {
  for (const child of Array.from(el.children)) {
    if (!INLINE_TAGS.has(child.tagName)) return false;
    if (!isInlineOnly(child)) return false;
  }
  return true;
}

function firstSrcsetUrl(srcset: string | null): string {
  return (srcset ?? '').split(',')[0]?.trim().split(/\s+/)[0] ?? '';
}

/** Media identity of ONE element (no ancestors, no bg): the
 *  tagged original first, so re-editing a showing replacement
 *  (data URL) still resolves the original slot key. */
function mediaOriginalOf(
  el: Element,
  imageOverrides?: Record<string, string>,
): string | null {
  const tagged = (el as HTMLElement | SVGElement).dataset?.imageOriginal;
  if (tagged) return tagged;
  if (el.tagName === 'IMG') {
    const img = el as HTMLImageElement;
    const src = img.getAttribute('src') || '';
    if (src && !src.startsWith('data:')) return src;
    const fromSrcset = firstSrcsetUrl(img.getAttribute('srcset'));
    if (fromSrcset && !fromSrcset.startsWith('data:')) return fromSrcset;
    const source = img.closest('picture')?.querySelector('source');
    if (source) {
      const fromSource = mediaOriginalOf(source, imageOverrides);
      if (fromSource) return fromSource;
    }
    if (img.currentSrc && !img.currentSrc.startsWith('data:')) {
      return img.currentSrc;
    }
    // Untagged replacement showing: reverse-lookup its key.
    if (src.startsWith('data:') && imageOverrides) {
      const entry = Object.entries(imageOverrides).find(
        ([, v]) => v === src,
      );
      if (entry) return entry[0];
    }
    return src || null;
  }
  if (el.tagName === 'SOURCE') {
    const fromSrcset = firstSrcsetUrl(el.getAttribute('srcset'));
    return fromSrcset && !fromSrcset.startsWith('data:')
      ? fromSrcset
      : null;
  }
  if (el.tagName === 'PICTURE') {
    const source = el.querySelector('source');
    const img = el.querySelector('img');
    return (
      (source && mediaOriginalOf(source, imageOverrides)) ||
      (img && mediaOriginalOf(img, imageOverrides)) ||
      null
    );
  }
  if (el.tagName === 'image') {
    const href = el.getAttribute('href') || el.getAttribute('xlink:href');
    if (href && !href.startsWith('data:')) return href;
    if (href?.startsWith('data:') && imageOverrides) {
      const entry = Object.entries(imageOverrides).find(
        ([, v]) => v === href,
      );
      if (entry) return entry[0];
    }
    return href;
  }
  if (el.tagName === 'VIDEO') {
    const poster = (el as HTMLVideoElement).getAttribute('poster');
    if (poster && !poster.startsWith('data:')) return poster;
    if (poster?.startsWith('data:') && imageOverrides) {
      const entry = Object.entries(imageOverrides).find(
        ([, v]) => v === poster,
      );
      if (entry) return entry[0];
    }
    return poster;
  }
  return null;
}

/** CSS background-image identity of ONE element, any tag, any
 *  size (small chips and hidden surfaces are real slots too). */
function bgOriginalOf(el: Element): string | null {
  if (!(el instanceof HTMLElement)) return null;
  const tagged = el.dataset?.imageOriginal;
  const bg = getComputedStyle(el).backgroundImage || '';
  const m = bg.match(BG_URL);
  if (m && !m[1].startsWith('data:')) return m[1];
  // Replacement data-URL bg showing: the tag is the original.
  if (m && tagged) return tagged;
  return null;
}

function isLockedTarget(el: Element): boolean {
  return Boolean(el.closest('[data-copy-locked],[data-inline-ui]'));
}

/** Distance from el up to ancestor (Infinity when not contained). */
function distanceTo(el: Element, ancestor: Element): number {
  let node: Element | null = el;
  let hops = 0;
  while (node) {
    if (node === ancestor) return hops;
    node = node.parentElement;
    hops += 1;
  }
  return Infinity;
}

/**
 * Original image URL for a press at (x, y) on `target`:
 * 1. target/ancestor media (img/source/svg/video/tagged slot);
 * 2. the elementFromPoint STACK under the press — a hero image
 *    or bg surface sitting as a sibling under a gradient/text
 *    overlay, guarded to a near common ancestor so a modal's
 *    underlying page image is never picked;
 * 3. sibling media inside a near ancestor whose rect contains
 *    the point (pointer-events:none heroes are absent from the
 *    hit stack);
 * 4. ancestor CSS background (any element, any size).
 */
function imageOriginalAt(
  target: Element,
  root: Element,
  x: number,
  y: number,
  imageOverrides?: Record<string, string>,
): string | null {
  if (isLockedTarget(target)) return null;
  let node: Element | null = target;
  let hops = 0;
  while (node && node !== root && hops < 8) {
    const media = mediaOriginalOf(node, imageOverrides);
    if (media) return media;
    node = node.parentElement;
    hops += 1;
  }
  const nearCommonAncestor = (candidate: Element): boolean => {
    let ancestor: Element | null = target;
    while (ancestor && ancestor !== root) {
      if (
        ancestor.contains(candidate) &&
        distanceTo(target, ancestor) <= 6 &&
        distanceTo(candidate, ancestor) <= 6
      ) {
        return true;
      }
      ancestor = ancestor.parentElement;
    }
    return false;
  };
  if (Number.isFinite(x) && Number.isFinite(y)) {
    const stack = document
      .elementsFromPoint(x, y)
      .filter(
        (el) =>
          root.contains(el) && el !== root && !isLockedTarget(el),
      );
    for (const el of stack) {
      const media = mediaOriginalOf(el, imageOverrides);
      if (media && nearCommonAncestor(el)) return media;
    }
    // Sibling media the hit stack cannot see (pointer-events:
    // none). Only inside near ancestors of the press target, so
    // an open sheet never reaches the page behind it.
    let ancestor: Element | null = target.parentElement;
    let depth = 0;
    while (ancestor && ancestor !== root && depth < 6) {
      const candidates = ancestor.querySelectorAll(
        'img,video,image,[data-image-original]',
      );
      let best: { original: string; area: number } | null = null;
      candidates.forEach((candidate) => {
        if (isLockedTarget(candidate)) return;
        const rect = candidate.getBoundingClientRect();
        if (
          rect.width === 0 ||
          rect.height === 0 ||
          x < rect.left ||
          x > rect.right ||
          y < rect.top ||
          y > rect.bottom
        ) {
          return;
        }
        const area = rect.width * rect.height;
        const tagged = (candidate as HTMLElement).dataset
          ?.imageOriginal;
        if (!tagged && (rect.width < 72 || rect.height < 48)) return;
        const original = mediaOriginalOf(candidate, imageOverrides);
        if (original && (!best || area < best.area)) {
          best = { original, area };
        }
      });
      if (best) return (best as { original: string }).original;
      ancestor = ancestor.parentElement;
      depth += 1;
    }
    for (const el of stack) {
      if (el.contains(target)) continue; // ancestor bg: step 4
      const bg = bgOriginalOf(el);
      if (bg && nearCommonAncestor(el)) return bg;
    }
  }
  node = target;
  hops = 0;
  while (node && node !== root && hops < 8) {
    const bg = bgOriginalOf(node);
    if (bg) return bg;
    node = node.parentElement;
    hops += 1;
  }
  return null;
}

interface TextEditState {
  original: string;
  value: string;
  x: number;
  y: number;
  dir: string;
  lang?: string;
}

export const InlinePreviewEditor: React.FC<{
  copyOverrides?: Record<string, string>;
  onCopyChange: (next: Record<string, string>) => void;
  imageOverrides?: Record<string, string>;
  onImageChange: (next: Record<string, string>) => void;
  children: React.ReactNode;
}> = ({ copyOverrides, onCopyChange, imageOverrides, onImageChange, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [textEdit, setTextEdit] = useState<TextEditState | null>(null);
  const [imgEdit, setImgEdit] = useState<{ original: string } | null>(null);
  const { lang: uiLang } = useLanguage();
  const en = uiLang === 'en';
  // Help is strictly opt-in (Studio top-bar ?): auto-opening it on a
  // first visit covered the Products form and blocked merchant work.
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Value no longer rendered (help is a modal now); the setter stays
  // because the rect computation also clamps the inline text editor.
  const [, setVisibleRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [pressFeedback, setPressFeedback] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const pressTimer = useRef<number | undefined>(undefined);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const pressLast = useRef<{ x: number; y: number } | null>(null);
  const pressTarget = useRef<Element | null>(null);
  const pressPointerId = useRef<number | null>(null);
  const pressFiredAt = useRef(0);
  const suppressClickUntil = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const textAnchor = useRef<Element | null>(null);
  const textEditRef = useRef<TextEditState | null>(null);
  const imgEditRef = useRef<{ original: string } | null>(null);
  const pausedTracks = useRef(
    new Map<HTMLElement, string>(),
  );
  textEditRef.current = textEdit;
  imgEditRef.current = imgEdit;

  // Studio top-bar «؟» (desktop + mobile) reopens the hint — the
  // in-preview button alone disappeared on PC (scaled/clipped frame).
  useEffect(() => {
    const open = () => setHint(true);
    window.addEventListener(INLINE_HELP_EVENT, open);
    return () => window.removeEventListener(INLINE_HELP_EVENT, open);
  }, []);

  const pauseTrack = (track: Element | null) => {
    if (!(track instanceof HTMLElement)) return;
    if (!pausedTracks.current.has(track)) {
      pausedTracks.current.set(track, track.style.animationPlayState);
    }
    track.style.animationPlayState = 'paused';
  };
  const resumeTracks = () => {
    pausedTracks.current.forEach((previous, track) => {
      track.style.animationPlayState = previous;
    });
    pausedTracks.current.clear();
  };
  // A marquee paused for an edit resumes when the editor closes.
  useEffect(() => {
    if (!textEdit && !imgEdit) resumeTracks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textEdit, imgEdit]);

  // Help hint + button stay FIXED to the visible preview rect
  // (root clipped by every overflow ancestor + the viewport), so
  // scrolling the preview never scrolls them away. The inline
  // popup repositions to its anchor field on scroll/resize/panel
  // toggle (root resize) and closes if the field leaves view.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        let rect = root.getBoundingClientRect();
        let ancestor: Element | null = root.parentElement;
        while (ancestor && ancestor !== document.body) {
          const style = getComputedStyle(ancestor);
          if (
            /(auto|scroll|hidden|clip)/.test(
              `${style.overflow} ${style.overflowX} ${style.overflowY}`,
            )
          ) {
            const clip = ancestor.getBoundingClientRect();
            const left = Math.max(rect.left, clip.left);
            const top = Math.max(rect.top, clip.top);
            const right = Math.min(rect.right, clip.right);
            const bottom = Math.min(rect.bottom, clip.bottom);
            rect = {
              left,
              top,
              right,
              bottom,
              width: Math.max(0, right - left),
              height: Math.max(0, bottom - top),
              x: left,
              y: top,
              toJSON: () => ({}),
            } as DOMRect;
          }
          ancestor = ancestor.parentElement;
        }
        const left = Math.max(rect.left, 0);
        const top = Math.max(rect.top, 0);
        const width = Math.min(rect.right, window.innerWidth) - left;
        const height = Math.min(rect.bottom, window.innerHeight) - top;
        const next =
          width >= 80 && height >= 80
            ? { left, top, width, height }
            : null;
        setVisibleRect((previous) =>
          previous &&
          next &&
          Math.abs(previous.left - next.left) < 1 &&
          Math.abs(previous.top - next.top) < 1 &&
          Math.abs(previous.width - next.width) < 1 &&
          Math.abs(previous.height - next.height) < 1
            ? previous
            : next,
        );
        const anchor = textAnchor.current;
        if (textEditRef.current && anchor) {
          if (!anchor.isConnected) {
            textAnchor.current = null;
            setTextEdit(null);
            return;
          }
          const anchorRect = anchor.getBoundingClientRect();
          const inView =
            anchorRect.bottom > top &&
            anchorRect.top < top + height &&
            anchorRect.right > left &&
            anchorRect.left < left + width;
          if (!inView) {
            textAnchor.current = null;
            setTextEdit(null);
            return;
          }
          const x = Math.max(
            8,
            Math.min(anchorRect.left, window.innerWidth - 308),
          );
          const y = Math.max(
            8,
            Math.min(anchorRect.bottom + 8, window.innerHeight - 228),
          );
          setTextEdit((previous) =>
            previous &&
            (Math.abs(previous.x - x) > 2 || Math.abs(previous.y - y) > 2)
              ? { ...previous, x, y }
              : previous,
          );
        }
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(update)
        : null;
    resizeObserver?.observe(root);
    if (root.parentElement) resizeObserver?.observe(root.parentElement);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      resizeObserver?.disconnect();
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const trackOf = (el: Element): Element | null => {
      const track = el.closest(TRACK_SELECTOR);
      return track && root.contains(track) ? track : null;
    };
    // WHOLE-field resolution: climb from the tapped node while the
    // parent is still one text field (all-inline children, one
    // sentence), stopping at the field/block element — and never
    // climbing into a marquee track (the clone half is the field,
    // its repeated text normalizes to the single sentence). A
    // word span inside a hero <h1> therefore edits the full
    // headline, and a fragment inside an about <p> the paragraph.
    const resolveText = (
      el: Element,
    ): { field: Element; original: string; current: string } | null => {
      if (isLockedTarget(el)) return null;
      const track = trackOf(el);
      const limit = track ? 3200 : 800;
      let node: Element | null = el;
      let best: Element | null = null;
      while (node && node !== root) {
        const t = (node.textContent ?? '').trim();
        if (t && t.length <= limit && isInlineOnly(node)) best = node;
        if (FIELD_TAGS.has(node.tagName)) {
          if (t && t.length <= limit) best = node;
          break;
        }
        // Never climb OUT of a dynamic slot (price/store/product
        // name) into its row — the row text is not a sentence.
        if (t && isDynamicCopyField(node, root, t, true)) {
          best = node;
          break;
        }
        const parent: Element | null = node.parentElement;
        if (!parent || parent === root || parent === track) break;
        const pt = (parent.textContent ?? '').trim();
        // Parent holds more than this field (sibling fields/cards):
        // stop — the current node is the whole field. A flex/grid
        // parent is a row of separate fields (index/name/price),
        // never one sentence, marquee clones excepted.
        if (!pt || pt.length > limit || !isInlineOnly(parent)) break;
        if (
          !track &&
          !FIELD_TAGS.has(parent.tagName) &&
          /(?:flex|grid|table)/.test(getComputedStyle(parent).display)
        ) {
          break;
        }
        node = parent;
      }
      if (!best) return null;
      const text = (best.textContent ?? '').trim();
      if (!text) return null;
      const repeated = normalizeRepeatedCopyText(text, track ? 3 : 12);
      const unit =
        repeated?.unit ??
        (track ? text.replace(/\s*[✦•·|]$/u, '').trim() : text);
      if (!unit || unit.length > 800) return null;
      // Product/store/price/total data: not copy, click passes.
      if (isDynamicCopyField(best, root, unit, true)) return null;
      const entries = Object.entries(copyOverrides ?? {});
      const entry =
        entries.find(([k]) => k === unit) ??
        entries.find(
          ([k]) => normalizeRepeatedCopyText(k, 3)?.unit === unit,
        ) ??
        entries.find(([, v]) => v === text || v === unit);
      const current = entry
        ? (normalizeRepeatedCopyText(entry[1], 3)?.unit ?? entry[1])
        : unit;
      return { field: best, original: unit, current };
    };
    const storeDirOf = (el: Element): { dir: string; lang?: string } => {
      const scoped =
        el.closest('[data-store-language]') ??
        root.querySelector('[data-store-language]');
      const dir =
        scoped?.getAttribute('dir') ??
        el.closest('[dir]')?.getAttribute('dir') ??
        'auto';
      const lang =
        scoped?.getAttribute('lang') ??
        scoped?.getAttribute('data-store-language') ??
        undefined;
      return { dir, lang: lang ?? undefined };
    };
    const pressOnText = (el: Element): boolean => {
      if (mediaOriginalOf(el, imageOverrides)) return false;
      if (FIELD_TAGS.has(el.tagName) || INLINE_TAGS.has(el.tagName)) {
        return Boolean((el.textContent ?? '').trim());
      }
      return Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && Boolean(n.textContent?.trim()),
      );
    };
    const openText = (
      resolved: { field: Element; original: string; current: string },
      x: number,
      y: number,
    ) => {
      suppressClickUntil.current = Date.now() + 700;
      pauseTrack(trackOf(resolved.field));
      textAnchor.current = resolved.field;
      setError(null);
      const { dir, lang } = storeDirOf(resolved.field);
      setTextEdit({
        original: resolved.original,
        value: resolved.current,
        x: Math.max(8, Math.min(x, window.innerWidth - 308)),
        y: Math.max(8, Math.min(y, window.innerHeight - 228)),
        dir,
        lang,
      });
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element;
      // Editor UI (cancel/save/sheet) always receives its clicks —
      // the suppress window must never swallow them (cancel bug:
      // pointerup on إلغاء re-armed suppression while imgEdit was
      // open, so the following click was preventDefaulted).
      if (target.closest('[data-inline-ui]')) return;
      if (Date.now() < suppressClickUntil.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Single-tap text editing (Kareem 2026-12-23): a tap directly
      // on non-interactive editable text opens its editor and never
      // falls through to the image underneath. Interactive elements
      // (nav/CTA/category buttons, links) keep tap-to-navigate;
      // their labels remain long-press editable via openAt below.
      if (target.closest(INTERACTIVE_SELECTOR + ',input,textarea,select')) return;
      if (!pressOnText(target)) return;
      const resolved = resolveText(target);
      if (!resolved) return;
      e.preventDefault();
      e.stopPropagation();
      openText(resolved, e.clientX, e.clientY);
    };
    const openImage = (original: string) => {
      suppressClickUntil.current = Date.now() + 700;
      setError(null);
      setTextEdit(null);
      textAnchor.current = null;
      setImgEdit({ original });
    };
    const onDbl = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest('[data-inline-ui]')) return;
      if (pressOnText(target) && resolveText(target)) return;
      const original = imageOriginalAt(
        target,
        root,
        e.clientX,
        e.clientY,
        imageOverrides,
      );
      if (original) {
        e.preventDefault();
        e.stopPropagation();
        pauseTrack(trackOf(target));
        openImage(original);
      }
    };
    // Open the editor for a press at (x, y). Priority (2026-12-23):
    // text directly under the press wins over any image beneath it;
    // interactive elements are never hijacked by the image probe
    // (long-press on a button label edits that label; a plain tap
    // still navigates). Bare image area -> image sheet. Shared by
    // the 450ms timer and the contextmenu fallback.
    const openAt = (x: number, y: number, pressEl: Element): boolean => {
      const hit = document.elementFromPoint(x, y);
      const hitEl = hit && root.contains(hit) ? hit : pressEl;
      const interactive = hitEl.closest(INTERACTIVE_SELECTOR);
      const resolved = resolveText(hitEl);
      if (resolved && (pressOnText(hitEl) || interactive)) {
        openText(resolved, x, y);
        return true;
      }
      if (interactive) return false;
      if (hitEl.closest('[data-studio-editable-text],button,a,input,[role="button"]')) return false;
      const original = imageOriginalAt(hitEl, root, x, y, imageOverrides);
      if (original) {
        pauseTrack(trackOf(hitEl));
        openImage(original);
        return true;
      }
      if (!resolved) return false;
      openText(resolved, x, y);
      return true;
    };
    const cancelPress = () => {
      window.clearTimeout(pressTimer.current);
      pressStart.current = null;
      pressLast.current = null;
      pressTarget.current = null;
      pressPointerId.current = null;
      setPressFeedback(null);
      if (!textEditRef.current && !imgEditRef.current) resumeTracks();
    };
    const beginPress = (
      x: number,
      y: number,
      target: Element,
      pointerId: number | null,
    ) => {
      if (target.closest('[data-inline-ui]')) return;
      if (target.closest('input,textarea,select')) return;
      if (isLockedTarget(target)) return;
      // A second finger cancels the hold (pinch/scroll intent).
      if (pressStart.current) {
        cancelPress();
        return;
      }
      // Freeze the marquee under the finger so the press target
      // cannot slide away before the long-press fires.
      pauseTrack(trackOf(target));
      pressStart.current = { x, y };
      pressLast.current = { x, y };
      pressTarget.current = target;
      pressPointerId.current = pointerId;
      setPressFeedback({ x, y });
      window.clearTimeout(pressTimer.current);
      pressTimer.current = window.setTimeout(() => {
        const point = pressLast.current ?? pressStart.current;
        const pressEl = pressTarget.current;
        pressStart.current = null;
        pressTarget.current = null;
        pressPointerId.current = null;
        setPressFeedback(null);
        if (!point || !pressEl) return;
        pressFiredAt.current = Date.now();
        if (openAt(point.x, point.y, pressEl)) {
          try {
            navigator.vibrate?.(10);
          } catch {
            // iOS has no vibrate — the ring + modal are the feedback.
          }
        } else if (!textEditRef.current && !imgEditRef.current) {
          resumeTracks();
        }
      }, INLINE_LONG_PRESS_MS);
    };
    const movePress = (x: number, y: number) => {
      if (!pressStart.current) return;
      pressLast.current = { x, y };
      // >8px is a scroll/drag, not a hold. Micro-jitter under the
      // threshold keeps the press alive (finger tremor on iPhone).
      if (
        Math.hypot(x - pressStart.current.x, y - pressStart.current.y) >
        INLINE_LONG_PRESS_CANCEL_PX
      ) {
        cancelPress();
      }
    };
    const endPress = (target?: Element) => {
      if (target?.closest?.('[data-inline-ui]')) {
        cancelPress();
        return;
      }
      // The release click after a long-press sheet must not also
      // open the editor under it, however long the press was held.
      if (imgEditRef.current || textEditRef.current) {
        suppressClickUntil.current = Date.now() + 700;
      }
      const wasPressing = pressStart.current !== null;
      window.clearTimeout(pressTimer.current);
      pressStart.current = null;
      pressTarget.current = null;
      pressPointerId.current = null;
      setPressFeedback(null);
      // Keep a marquee paused while its editor/sheet is open;
      // the close effect resumes it.
      if (wasPressing && !textEditRef.current && !imgEditRef.current) {
        window.setTimeout(() => {
          if (!textEditRef.current && !imgEditRef.current) resumeTracks();
        }, 60);
      }
    };
    const onDown = (e: PointerEvent) => {
      // Mouse: left button only (right-click is the contextmenu
      // fallback). Touch/pen: primary pointer only.
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!e.isPrimary) {
        cancelPress();
        return;
      }
      beginPress(e.clientX, e.clientY, e.target as Element, e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (
        pressPointerId.current !== null &&
        e.pointerId !== pressPointerId.current
      ) {
        return;
      }
      movePress(e.clientX, e.clientY);
    };
    const clear = (e?: PointerEvent) => {
      if (
        e &&
        pressPointerId.current !== null &&
        e.pointerId !== pressPointerId.current
      ) {
        return;
      }
      endPress(e?.target as Element | undefined);
    };
    // Touch fallback for engines without Pointer Events (older
    // iOS Safari): same 450ms/8px contract on touchstart/move/end.
    // When Pointer Events exist they already handled the press, so
    // the touch path only arms when no pointer press is active and
    // the browser has no PointerEvent constructor.
    const hasPointerEvents = typeof window.PointerEvent === 'function';
    const onTouchStart = (e: TouchEvent) => {
      if (hasPointerEvents) return;
      if (e.touches.length !== 1) {
        cancelPress();
        return;
      }
      const touch = e.touches[0];
      if (touch) {
        beginPress(touch.clientX, touch.clientY, e.target as Element, null);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (hasPointerEvents) return;
      const touch = e.touches[0];
      if (touch) movePress(touch.clientX, touch.clientY);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (hasPointerEvents) return;
      endPress(e.target as Element);
    };
    const onContext = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest('[data-inline-ui]')) return;
      if (target.closest('input,textarea,select')) return;
      // iOS callout / desktop menu never shows over the editable
      // preview; right-click (or an iOS contextmenu the pointer
      // timer missed) opens the same editor as a fallback. A
      // contextmenu trailing our own fired long-press is ignored.
      e.preventDefault();
      if (Date.now() - pressFiredAt.current < 800) return;
      if (textEditRef.current || imgEditRef.current) return;
      cancelPress();
      if (openAt(e.clientX, e.clientY, target)) {
        pressFiredAt.current = Date.now();
      }
    };
    const onSelectStart = (e: Event) => {
      const target = e.target as Element;
      if (target.closest('[data-inline-ui],input,textarea,select')) return;
      e.preventDefault();
    };
    const onDragStart = (e: Event) => {
      if ((e.target as Element).closest?.('img')) e.preventDefault();
    };
    const onWindowBlur = () => cancelPress();
    root.addEventListener('click', onClick, true);
    root.addEventListener('dblclick', onDbl, true);
    root.addEventListener('pointerdown', onDown, true);
    root.addEventListener('pointerup', clear, true);
    root.addEventListener('pointercancel', clear, true);
    root.addEventListener('pointermove', onMove, true);
    root.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    root.addEventListener('touchmove', onTouchMove, { capture: true, passive: true });
    root.addEventListener('touchend', onTouchEnd, true);
    root.addEventListener('touchcancel', onTouchEnd, true);
    root.addEventListener('contextmenu', onContext, true);
    root.addEventListener('selectstart', onSelectStart, true);
    root.addEventListener('dragstart', onDragStart, true);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.clearTimeout(pressTimer.current);
      setPressFeedback(null);
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('dblclick', onDbl, true);
      root.removeEventListener('pointerdown', onDown, true);
      root.removeEventListener('pointerup', clear, true);
      root.removeEventListener('pointercancel', clear, true);
      root.removeEventListener('pointermove', onMove, true);
      root.removeEventListener('touchstart', onTouchStart, true);
      root.removeEventListener('touchmove', onTouchMove, true);
      root.removeEventListener('touchend', onTouchEnd, true);
      root.removeEventListener('touchcancel', onTouchEnd, true);
      root.removeEventListener('contextmenu', onContext, true);
      root.removeEventListener('selectstart', onSelectStart, true);
      root.removeEventListener('dragstart', onDragStart, true);
      window.removeEventListener('blur', onWindowBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copyOverrides, imageOverrides]);

  const closeText = () => {
    setTextEdit(null);
    textAnchor.current = null;
    setError(null);
  };
  const saveText = () => {
    if (!textEdit) return;
    const next = { ...(copyOverrides ?? {}) };
    const v = textEdit.value.trim();
    // Drop any legacy repeated-track key for this sentence.
    for (const key of Object.keys(next)) {
      if (
        key !== textEdit.original &&
        normalizeRepeatedCopyText(key, 3)?.unit === textEdit.original
      ) {
        delete next[key];
      }
    }
    if (!v || v === textEdit.original) {
      delete next[textEdit.original];
    } else {
      if (v.length > COPY_OVERRIDE_MAX_VALUE_LENGTH) {
        setError(
          en ? `Text is too long — maximum ${COPY_OVERRIDE_MAX_VALUE_LENGTH} characters.` : `النص طويل زيادة — الحد الأقصى ${COPY_OVERRIDE_MAX_VALUE_LENGTH} حرف.`,
        );
        return;
      }
      const isNew = !(textEdit.original in next);
      if (isNew && Object.keys(next).length >= COPY_OVERRIDE_MAX_ENTRIES) {
        setError(
          en ? `You reached ${COPY_OVERRIDE_MAX_ENTRIES} edited texts in this store — remove an old edit first to add this one.` : `وصلت لحد ${COPY_OVERRIDE_MAX_ENTRIES} نص معدّل في المتجر ده — امسح تعديل قديم الأول عشان تقدر تضيف ده.`,
        );
        return;
      }
      next[textEdit.original] = v;
    }
    onCopyChange(next);
    closeText();
  };
  const pickImage = async (file: File | undefined) => {
    if (!file || !imgEdit) return;
    const key = imageOverrideKey(imgEdit.original);
    const isNew = !(key in (imageOverrides ?? {}));
    if (
      isNew &&
      Object.keys(imageOverrides ?? {}).length >= IMAGE_OVERRIDE_MAX_ENTRIES
    ) {
      setError(
        en ? `You reached ${IMAGE_OVERRIDE_MAX_ENTRIES} edited images in this store — restore an original first to replace this one.` : `وصلت لحد ${IMAGE_OVERRIDE_MAX_ENTRIES} صورة معدّلة في المتجر ده — رجّع صورة أصلية الأول عشان تقدر تبدّل دي.`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const processed = await processImageForSlot(file, 'hero');
      const dataUrl = await blobToDataUrl(processed.blob);
      if (dataUrl.length > IMAGE_OVERRIDE_MAX_VALUE_LENGTH) {
        setError(en ? 'That image is too large after processing — try a smaller one.' : 'الصورة دي كبيرة زيادة بعد المعالجة — جرّب صورة أصغر.');
        return;
      }
      onImageChange({ ...(imageOverrides ?? {}), [key]: dataUrl });
      setImgEdit(null);
    } catch {
      setError(en ? 'We could not prepare that image — try another one.' : 'معرفناش نجهّز الصورة دي — جرّب صورة تانية.');
    } finally {
      setBusy(false);
    }
  };
  const removeImage = () => {
    if (!imgEdit) return;
    const next = { ...(imageOverrides ?? {}) };
    delete next[imageOverrideKey(imgEdit.original)];
    onImageChange(next);
    setImgEdit(null);
    setError(null);
  };
  const dismissHint = () => {
    setHint(false);
    try {
      localStorage.setItem('sketch-inline-hint', 'seen');
    } catch {
      /* noop */
    }
  };

  return (
    <div ref={rootRef} className="inline-preview-editor relative" data-inline-editor>
      {children}
      {pressFeedback && (
        <span
          aria-hidden="true"
          data-inline-longpress-feedback
          className="inline-longpress-ring"
          style={{ left: pressFeedback.x, top: pressFeedback.y }}
        />
      )}
      {/* Help (2026-12-23): the old yellow sticky-note was positioned
          inside the preview rect and got sliced behind the inspector
          column; the floating in-preview «؟» could clip with the
          scaled frame. Both are gone — the Studio top-bar «؟» (and the
          first-visit hint) now open a portalled AccessibleModal that
          is viewport-clamped, focus-trapped and Esc-closable. */}
      <AccessibleModal
        open={hint}
        onClose={dismissHint}
        title={en ? 'How to edit' : 'طريقة التعديل'}
        closeLabel={en ? 'Close how to edit' : 'إغلاق طريقة التعديل'}
        dir={en ? 'ltr' : 'rtl'}
      >
        <div data-inline-ui data-inline-help-note className="space-y-2 text-sm font-bold leading-relaxed">
          <p>{en ? '✏️ Tap any text in the preview to edit the whole sentence in place (navigation buttons: long-press).' : '✏️ دوسة واحدة على أي نص في المعاينة عشان تعدّل الجملة كلها مكانها على طول (أزرار التنقل: دوسة مطولة).'}</p>
          <p>{en ? '🖼️ Long-press the image itself — even the big hero image — to replace it with your own.' : '🖼️ دوسة مطولة على الصورة نفسها — حتى صورة الهيرو الكبيرة — عشان تبدّلها بصورة من عندك.'}</p>
          <button type="button" onClick={dismissHint} className="mt-2 min-h-11 w-full rounded-xl bg-black px-4 font-black text-white">{en ? 'Got it' : 'فهمت'}</button>
        </div>
      </AccessibleModal>
      {textEdit && typeof document !== 'undefined' && createPortal(
        <div
          data-inline-ui
          data-inline-text-editor
          role="dialog"
          aria-label={en ? 'Edit text' : 'تعديل النص'}
          dir={textEdit.dir}
          lang={textEdit.lang}
          className="fixed z-[90] w-[300px] max-w-[calc(100vw-16px)] rounded-2xl border-2 border-black bg-white p-3 shadow-2xl"
          style={{ left: textEdit.x, top: textEdit.y }}
        >
          <textarea
            autoFocus
            value={textEdit.value}
            rows={3}
            onChange={(e) => {
              setError(null);
              setTextEdit({ ...textEdit, value: e.target.value });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                saveText();
              }
              if (e.key === 'Escape') closeText();
            }}
            className="w-full rounded-xl border-2 border-black/30 p-2 text-base font-bold text-black"
          />
          {error && (
            <p role="alert" dir={en ? 'ltr' : 'rtl'} className="mt-2 rounded-xl bg-red-50 p-2 text-sm font-bold text-red-700">
              {error}
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={saveText} className="min-h-11 flex-1 rounded-xl bg-black font-black text-white">{en ? 'Save' : 'حفظ'}</button>
            <button type="button" onClick={closeText} className="min-h-11 flex-1 rounded-xl border-2 border-black/30 font-black text-black">{en ? 'Cancel' : 'إلغاء'}</button>
          </div>
        </div>, document.body)}
      {imgEdit && typeof document !== 'undefined' && createPortal(
        <div data-inline-ui data-inline-image-editor role="dialog" aria-label={en ? 'Replace image' : 'تبديل الصورة'} dir={en ? 'ltr' : 'rtl'} className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom,12px))] z-[90] mx-auto max-w-md rounded-2xl border-2 border-black bg-white p-3 shadow-2xl">
          <p className="text-sm font-black text-black">{en ? 'Replace this image' : 'تبديل الصورة دي'}</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void pickImage(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {error && (
            <p role="alert" className="mt-2 rounded-xl bg-red-50 p-2 text-sm font-bold text-red-700">
              {error}
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="min-h-11 flex-1 rounded-xl bg-black font-black text-white disabled:opacity-50">{busy ? (en ? 'Uploading…' : 'جاري الرفع…') : (en ? 'Upload a replacement' : 'ارفع صورة بديلة')}</button>
            <button type="button" onClick={removeImage} className="min-h-11 rounded-xl border-2 border-red-300 px-3 font-black text-red-600">{en ? 'Original' : 'الأصلية'}</button>
            <button type="button" onClick={() => { setImgEdit(null); setError(null); }} className="min-h-11 rounded-xl border-2 border-black/30 px-3 font-black text-black">{en ? 'Cancel' : 'إلغاء'}</button>
          </div>
        </div>, document.body)}
    </div>
  );
};
