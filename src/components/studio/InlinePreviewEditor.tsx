import React, { useEffect, useRef, useState } from 'react';
import { imageOverrideKey } from '../../../config/image-overrides';
import { blobToDataUrl, processImageForSlot } from '../../utils/high-res-uploader';

// Inline editing inside the Studio preview (Kareem 2026-12-18):
// tap any text -> edit the WHOLE sentence/field in place (never a
// word fragment — word styling stays in the separate word styler);
// long-press / double-click any image -> replace/remove sheet.
// Images include <img>, <picture><source>, SVG <image>, video
// posters and CSS background-image heroes (the old img-only probe
// is why hero long-press silently failed: most heroes are
// background-image divs under gradient overlays).
export const INLINE_HELP_EVENT = 'sketch-inline-help';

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

function isInlineOnly(el: Element): boolean {
  for (const child of Array.from(el.children)) {
    if (!INLINE_TAGS.has(child.tagName)) return false;
    if (!isInlineOnly(child)) return false;
  }
  return true;
}

const BG_URL = /url\(["']?([^"')]+)["']?\)/;

/** Original image URL for a press target: img/source/svg/poster/bg. */
function imageOriginalAt(target: Element, root: Element): string | null {
  let node: Element | null = target;
  let hops = 0;
  while (node && node !== root && hops < 8) {
    if (node.closest('[data-copy-locked],[data-inline-ui]')) return null;
    const tagged = (node as HTMLElement).dataset?.imageOriginal;
    if (tagged) return tagged;
    if (node.tagName === 'IMG') {
      const img = node as HTMLImageElement;
      const src = img.getAttribute('src') || img.currentSrc || '';
      if (src && !src.startsWith('data:')) return src;
      const srcset = img.getAttribute('srcset') || '';
      const first = srcset.split(',')[0]?.trim().split(/\s+/)[0];
      if (first) return first;
      if (src) return src;
    }
    if (node.tagName === 'image') {
      const href = node.getAttribute('href') || node.getAttribute('xlink:href');
      if (href) return href;
    }
    if (node.tagName === 'VIDEO') {
      const poster = (node as HTMLVideoElement).getAttribute('poster');
      if (poster) return poster;
    }
    // CSS background (inline or class-driven hero): only treat as an
    // image slot when the element is a real visual surface, so a
    // press on a small chip/gradient never opens the sheet.
    const el = node as HTMLElement;
    if (el.offsetWidth >= 72 && el.offsetHeight >= 48) {
      const bg = getComputedStyle(el).backgroundImage || '';
      const m = bg.match(BG_URL);
      if (m && !m[1].startsWith('data:')) return m[1];
    }
    node = node.parentElement;
    hops += 1;
  }
  return null;
}

export const InlinePreviewEditor: React.FC<{
  copyOverrides?: Record<string, string>;
  onCopyChange: (next: Record<string, string>) => void;
  imageOverrides?: Record<string, string>;
  onImageChange: (next: Record<string, string>) => void;
  children: React.ReactNode;
}> = ({ copyOverrides, onCopyChange, imageOverrides, onImageChange, children }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [textEdit, setTextEdit] = useState<{ original: string; value: string; x: number; y: number } | null>(null);
  const [imgEdit, setImgEdit] = useState<{ original: string } | null>(null);
  const [hint, setHint] = useState(() => { try { return localStorage.getItem('sketch-inline-hint') !== 'seen'; } catch { return true; } });
  const [busy, setBusy] = useState(false);
  const pressTimer = useRef<number | undefined>(undefined);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntil = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

  // Studio top-bar «؟» (desktop + mobile) reopens the hint — the
  // in-preview button alone disappeared on PC (scaled/clipped frame).
  useEffect(() => {
    const open = () => setHint(true);
    window.addEventListener(INLINE_HELP_EVENT, open);
    return () => window.removeEventListener(INLINE_HELP_EVENT, open);
  }, []);

  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    // WHOLE-field resolution: climb from the tapped node while the
    // parent is still one text field (all-inline children, one
    // sentence), stopping at the field/block element. A word span
    // inside a hero <h1> therefore edits the full headline, and a
    // fragment inside an about <p> edits the full paragraph.
    const originalOfText = (el: Element): string | null => {
      if (el.closest('[data-copy-locked],[data-inline-ui]')) return null;
      let node: Element | null = el;
      let best: Element | null = null;
      while (node && node !== root) {
        const t = (node.textContent ?? '').trim();
        if (t && t.length <= 800 && isInlineOnly(node)) best = node;
        if (FIELD_TAGS.has(node.tagName)) { if (t && t.length <= 800) best = node; break; }
        const parent: Element | null = node.parentElement;
        if (!parent || parent === root) break;
        const pt = (parent.textContent ?? '').trim();
        // Parent holds more than this field (sibling fields/cards):
        // stop — the current node is the whole field.
        if (!pt || pt.length > 800 || !isInlineOnly(parent)) break;
        node = parent;
      }
      if (!best) return null;
      const t = (best.textContent ?? '').trim();
      if (!t) return null;
      const entry = Object.entries(copyOverrides ?? {}).find(([, v]) => v === t);
      return entry ? entry[0] : t;
    };
    const onClick = (e: MouseEvent) => {
      if (Date.now() < suppressClickUntil.current) { e.preventDefault(); e.stopPropagation(); return; }
      const target = e.target as Element;
      if (target.closest('[data-inline-ui]')) return;
      if (target.closest('input,textarea,select')) return;
      if (e.detail >= 2 && imageOriginalAt(target, root)) return; // dblclick handles image
      const original = originalOfText(target);
      if (!original) return;
      e.preventDefault(); e.stopPropagation();
      const current = copyOverrides?.[original] ?? original;
      setTextEdit({ original, value: current, x: Math.min(e.clientX, window.innerWidth - 320), y: Math.min(e.clientY, window.innerHeight - 220) });
    };
    const openImage = (original: string) => {
      suppressClickUntil.current = Date.now() + 700;
      setImgEdit({ original });
    };
    const onDbl = (e: MouseEvent) => {
      const original = imageOriginalAt(e.target as Element, root);
      if (original) { e.preventDefault(); e.stopPropagation(); openImage(original); }
    };
    const onDown = (e: PointerEvent) => {
      const original = imageOriginalAt(e.target as Element, root);
      if (!original) return;
      pressStart.current = { x: e.clientX, y: e.clientY };
      window.clearTimeout(pressTimer.current);
      pressTimer.current = window.setTimeout(() => openImage(original), 550);
    };
    const onMove = (e: PointerEvent) => {
      // Only a real drag/scroll cancels — micro-jitter must not
      // (the old any-move cancel killed most hero long-presses).
      if (!pressStart.current) return;
      if (Math.hypot(e.clientX - pressStart.current.x, e.clientY - pressStart.current.y) > 12) {
        window.clearTimeout(pressTimer.current);
        pressStart.current = null;
      }
    };
    const clear = () => { window.clearTimeout(pressTimer.current); pressStart.current = null; };
    const onContext = (e: Event) => {
      if (imageOriginalAt(e.target as Element, root)) e.preventDefault();
    };
    const onDragStart = (e: Event) => {
      if ((e.target as Element).closest?.('img')) e.preventDefault();
    };
    root.addEventListener('click', onClick, true);
    root.addEventListener('dblclick', onDbl, true);
    root.addEventListener('pointerdown', onDown, true);
    root.addEventListener('pointerup', clear, true);
    root.addEventListener('pointercancel', clear, true);
    root.addEventListener('pointermove', onMove, true);
    root.addEventListener('contextmenu', onContext, true);
    root.addEventListener('dragstart', onDragStart, true);
    return () => {
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('dblclick', onDbl, true);
      root.removeEventListener('pointerdown', onDown, true);
      root.removeEventListener('pointerup', clear, true);
      root.removeEventListener('pointercancel', clear, true);
      root.removeEventListener('pointermove', onMove, true);
      root.removeEventListener('contextmenu', onContext, true);
      root.removeEventListener('dragstart', onDragStart, true);
    };
  }, [copyOverrides]);

  const saveText = () => {
    if (!textEdit) return;
    const next = { ...(copyOverrides ?? {}) };
    const v = textEdit.value.trim();
    if (!v || v === textEdit.original) delete next[textEdit.original];
    else next[textEdit.original] = v;
    onCopyChange(next); setTextEdit(null);
  };
  const pickImage = async (file: File | undefined) => {
    if (!file || !imgEdit) return;
    setBusy(true);
    try {
      const processed = await processImageForSlot(file, 'hero');
      const dataUrl = await blobToDataUrl(processed.blob);
      onImageChange({ ...(imageOverrides ?? {}), [imageOverrideKey(imgEdit.original)]: dataUrl });
      setImgEdit(null);
    } finally { setBusy(false); }
  };
  const removeImage = () => {
    if (!imgEdit) return;
    const next = { ...(imageOverrides ?? {}) };
    delete next[imageOverrideKey(imgEdit.original)];
    onImageChange(next); setImgEdit(null);
  };
  const dismissHint = () => { setHint(false); try { localStorage.setItem('sketch-inline-hint', 'seen'); } catch { /* noop */ } };

  return (
    <div ref={rootRef} className="relative" data-inline-editor>
      {children}
      <button type="button" data-inline-ui data-inline-help aria-label="طريقة التعديل" onClick={() => setHint(true)}
        className="absolute top-2 left-2 z-[80] flex h-11 w-11 items-center justify-center rounded-full bg-black/80 text-lg font-black text-white shadow">؟</button>
      {hint && (
        <div data-inline-ui dir="rtl" className="absolute inset-x-3 top-14 z-[81] rounded-2xl border-2 border-black bg-amber-100 p-3 text-sm font-bold text-black shadow-xl">
          <p>✏️ دوس على أي نص في المعاينة عشان تعدّل الجملة كلها مكانها على طول.</p>
          <p className="mt-1">🖼️ دوسة مطولة على أي صورة — حتى صورة الهيرو الكبيرة — أو دوسة مزدوجة عشان تبدّلها بصورة من عندك.</p>
          <button type="button" onClick={dismissHint} className="mt-2 min-h-11 rounded-xl bg-black px-4 font-black text-white">فهمت</button>
        </div>
      )}
      {textEdit && (
        <div data-inline-ui dir="auto" className="fixed z-[90] w-[300px] max-w-[calc(100vw-16px)] rounded-2xl border-2 border-black bg-white p-3 shadow-2xl" style={{ left: Math.max(8, textEdit.x), top: Math.max(8, textEdit.y) }}>
          <textarea autoFocus value={textEdit.value} rows={3} maxLength={800}
            onChange={(e) => setTextEdit({ ...textEdit, value: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveText(); } if (e.key === 'Escape') setTextEdit(null); }}
            className="w-full rounded-xl border-2 border-black/30 p-2 text-base font-bold text-black" />
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={saveText} className="min-h-11 flex-1 rounded-xl bg-black font-black text-white">حفظ</button>
            <button type="button" onClick={() => setTextEdit(null)} className="min-h-11 flex-1 rounded-xl border-2 border-black/30 font-black text-black">إلغاء</button>
          </div>
        </div>
      )}
      {imgEdit && (
        <div data-inline-ui dir="rtl" className="fixed inset-x-3 bottom-3 z-[90] mx-auto max-w-md rounded-2xl border-2 border-black bg-white p-3 shadow-2xl">
          <p className="text-sm font-black text-black">تبديل الصورة دي</p>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="min-h-11 flex-1 rounded-xl bg-black font-black text-white disabled:opacity-50">{busy ? 'جاري الرفع…' : 'ارفع صورة بديلة'}</button>
            <button type="button" onClick={removeImage} className="min-h-11 rounded-xl border-2 border-red-300 px-3 font-black text-red-600">الأصلية</button>
            <button type="button" onClick={() => setImgEdit(null)} className="min-h-11 rounded-xl border-2 border-black/30 px-3 font-black text-black">إلغاء</button>
          </div>
        </div>
      )}
    </div>
  );
};
