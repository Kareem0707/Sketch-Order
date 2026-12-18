import React, { useEffect, useRef, useState } from 'react';
import { imageOverrideKey } from '../../../config/image-overrides';
import { blobToDataUrl, processImageForSlot } from '../../utils/high-res-uploader';

// Inline editing inside the Studio preview (Kareem 2026-12-18):
// click any text -> edit in place; long-press / double-click any
// image -> replace/remove sheet. No sidebar needed.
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
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const originalOfText = (el: Element): string | null => {
      // Walk up to smallest element whose trimmed text is a single copy string
      let node: Element | null = el;
      while (node && node !== root) {
        if (node.closest('[data-copy-locked],[data-inline-ui]')) return null;
        const t = (node.textContent ?? '').trim();
        if (t && t.length <= 800 && node.children.length <= 3) {
          // reverse-map current displayed value to its default key
          const entry = Object.entries(copyOverrides ?? {}).find(([, v]) => v === t);
          return entry ? entry[0] : t;
        }
        node = node.parentElement;
      }
      return null;
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest('[data-inline-ui]')) return;
      if (target.closest('input,textarea,select')) return;
      const img = target.closest('img') as HTMLImageElement | null;
      if (img && e.detail >= 2) return; // dblclick handles image
      const original = originalOfText(target);
      if (!original) return;
      e.preventDefault(); e.stopPropagation();
      const current = copyOverrides?.[original] ?? original;
      setTextEdit({ original, value: current, x: Math.min(e.clientX, window.innerWidth - 320), y: Math.min(e.clientY, window.innerHeight - 220) });
    };
    const openImage = (img: HTMLImageElement) => {
      const original = img.dataset.imageOriginal || img.getAttribute('src') || '';
      if (original) setImgEdit({ original });
    };
    const onDbl = (e: MouseEvent) => {
      const img = (e.target as Element).closest('img') as HTMLImageElement | null;
      if (img) { e.preventDefault(); e.stopPropagation(); openImage(img); }
    };
    const onDown = (e: PointerEvent) => {
      const img = (e.target as Element).closest?.('img') as HTMLImageElement | null;
      if (!img) return;
      pressTimer.current = window.setTimeout(() => openImage(img), 550);
    };
    const clear = () => window.clearTimeout(pressTimer.current);
    root.addEventListener('click', onClick, true);
    root.addEventListener('dblclick', onDbl, true);
    root.addEventListener('pointerdown', onDown, true);
    root.addEventListener('pointerup', clear, true);
    root.addEventListener('pointermove', clear, true);
    return () => {
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('dblclick', onDbl, true);
      root.removeEventListener('pointerdown', onDown, true);
      root.removeEventListener('pointerup', clear, true);
      root.removeEventListener('pointermove', clear, true);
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
      <button type="button" data-inline-ui aria-label="طريقة التعديل" onClick={() => setHint(true)}
        className="absolute top-2 left-2 z-[80] flex h-11 w-11 items-center justify-center rounded-full bg-black/80 text-lg font-black text-white shadow">؟</button>
      {hint && (
        <div data-inline-ui dir="rtl" className="absolute inset-x-3 top-14 z-[81] rounded-2xl border-2 border-black bg-amber-100 p-3 text-sm font-bold text-black shadow-xl">
          <p>✏️ دوس على أي نص في المعاينة عشان تعدّله مكانه على طول.</p>
          <p className="mt-1">🖼️ دوسة مطولة على أي صورة (أو دوسة مزدوجة) عشان تبدّلها بصورة من عندك.</p>
          <button type="button" onClick={dismissHint} className="mt-2 min-h-11 rounded-xl bg-black px-4 font-black text-white">فهمت</button>
        </div>
      )}
      {textEdit && (
        <div data-inline-ui dir="auto" className="fixed z-[90] w-[300px] rounded-2xl border-2 border-black bg-white p-3 shadow-2xl" style={{ left: Math.max(8, textEdit.x), top: Math.max(8, textEdit.y) }}>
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
