// ---------------------------------------------------------------------------
// ProProductEditor — Module 7 (2026-12-12): the Studio add/edit product
// form. Replaces the old comma-typed sizes + raw-hex colours form:
//
//  - 20 curated colour swatches (5×4 grid, Arabic names) + a native
//    colour wheel for custom colours — hex is never typed.
//  - Per-colour photo galleries (≤4) + a default gallery (≤5, first =
//    main), uploaded through the high-res WebP pipeline or by URL,
//    reorderable by drag or arrow buttons.
//  - Category dropdown over config.categories + inline "+ قسم جديد".
//  - Compare-at price with a live emerald savings badge, visual size
//    chips (clothing / shoes / generic / storage + custom), 3-state
//    stock + optional quantity, promo badge pills, show-in-store
//    toggle, optional SKU, one-click duplicate.
//
// The editor is a controlled draft: it seeds from `initial` (migrating
// legacy colors/imageUrl on open) and hands the parent a complete
// CustomProduct on save. Legacy `colors` is rewritten from the variants
// and `imageUrl` from gallery[0], so every older renderer keeps working.
// ---------------------------------------------------------------------------

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Palette,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CustomProduct,
  ProductColorVariant,
  ProductPromoBadge,
  ProductStockStatus,
} from '../types';
import { useLanguage } from '../i18n';
import {
  CURATED_COLORS,
  MAX_GALLERY_IMAGES,
  MAX_VARIANT_IMAGES,
  defaultGalleryOf,
  isCuratedHex,
  nearestCuratedColor,
  newVariantId,
  savingsOf,
  variantsOf,
} from './storefront/productVariants';
import { UPLOAD_LIMITS, blobToDataUrl, isImageFile, processImageForSlot } from '../utils/high-res-uploader';
import { SketchSelect } from './ui/SketchSelect';
import { toLatinDigits } from '../utils/format-numbers';

/** STEP3-4: Arabic-Indic numerals + thousands separators parse like Latin. */
const parseAmount = (raw: string): number => Number(toLatinDigits(raw).replace(/,/g, '').trim());

const inputCls =
  'w-full rounded-xl border-2 border-black/60 bg-white px-3 py-2 text-sm font-bold text-[#0F0F0F] placeholder:text-zinc-400 focus:outline-none focus:border-[#D9722B]';

const SIZE_TABS: { id: string; labelKey: string; sizes: string[] }[] = [
  { id: 'clothing', labelKey: 'editor.sizeTabClothing', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] },
  { id: 'shoes', labelKey: 'editor.sizeTabShoes', sizes: ['38', '39', '40', '41', '42', '43', '44', '45', '46'] },
  { id: 'generic', labelKey: 'editor.sizeTabGeneric', sizes: ['صغير', 'وسط', 'كبير'] },
  { id: 'storage', labelKey: 'editor.sizeTabStorage', sizes: ['64GB', '128GB', '256GB', '512GB', '1TB'] },
];

const PROMO_OPTIONS: { id: ProductPromoBadge; labelKey: string }[] = [
  { id: 'none', labelKey: 'editor.promoNone' },
  { id: 'best-seller', labelKey: 'editor.promoBest' },
  { id: 'new', labelKey: 'editor.promoNew' },
  { id: 'special-offer', labelKey: 'editor.promoOffer' },
  { id: 'free-shipping', labelKey: 'editor.promoShipping' },
];

const STOCK_OPTIONS: { id: ProductStockStatus; labelKey: string }[] = [
  { id: 'in-stock', labelKey: 'editor.stockIn' },
  { id: 'low-stock', labelKey: 'editor.stockLow' },
  { id: 'sold-out', labelKey: 'editor.stockOut' },
];

/** Thumbnail strip with delete + reorder (drag or arrows) + main badge. */
const PhotoStrip: React.FC<{
  images: string[];
  max: number;
  showMainBadge?: boolean;
  onChange: (next: string[]) => void;
  onAddFiles: (files: Iterable<File>) => void;
  busy: boolean;
  addLabel: string;
}> = ({ images, max, showMainBadge, onChange, onAddFiles, busy, addLabel }) => {
  const { t, lang } = useLanguage();
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  // Module 3: external file drag/drop + paste (internal reorder drag
  // has no 'Files' type, so the two never fight).
  const [fileDragging, setFileDragging] = useState(false);
  const fileDragCounterRef = useRef(0);
  const isFileDrag = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');

  const move = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  return (
    <div
      tabIndex={0}
      aria-label={addLabel}
      className={`relative rounded-xl outline-none transition focus-visible:ring-2 focus-visible:ring-[#F97316]/60 ${fileDragging ? 'bg-[#F97316]/10 ring-2 ring-dashed ring-[#F97316]' : ''}`}
      onPaste={(e) => {
        const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
        if (files.length === 0) return;
        e.preventDefault();
        onAddFiles(files);
      }}
      onDragEnter={(e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        fileDragCounterRef.current += 1;
        setFileDragging(true);
      }}
      onDragOver={(e) => {
        if (isFileDrag(e)) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!isFileDrag(e)) return;
        fileDragCounterRef.current = Math.max(0, fileDragCounterRef.current - 1);
        if (fileDragCounterRef.current === 0) setFileDragging(false);
      }}
      onDrop={(e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        fileDragCounterRef.current = 0;
        setFileDragging(false);
        onAddFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {fileDragging && (
        <p className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-[#F97316] bg-[#F97316]/10 px-3 text-center text-sm font-black text-[#C2410C]">
          {lang === 'en' ? 'Drop the image here to upload instantly' : 'افلت الصورة هنا للرفع الفوري'}
        </p>
      )}
      <div className="flex flex-wrap gap-2" data-photo-strip>
        {images.map((src, i) => (
          <div
            key={`${i}-${src.slice(0, 48)}`}
            draggable
            onDragStart={() => setDragIdx(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIdx != null) move(dragIdx, i);
              setDragIdx(null);
            }}
            className="relative w-16 shrink-0"
            data-photo-thumb={i}
          >
            <img
              src={src}
              alt=""
              className="h-16 w-16 rounded-xl border-2 border-black/50 object-cover"
              draggable={false}
            />
            {showMainBadge && i === 0 && (
              <span className="absolute inset-x-0 bottom-5 bg-emerald-600/95 px-1 py-0.5 text-center text-[9px] font-black text-white">
                {t('editor.mainPhoto')}
              </span>
            )}
            <button
              type="button"
              aria-label={t('editor.deletePhoto')}
              onClick={() => onChange(images.filter((_, j) => j !== i))}
              className="absolute -top-1.5 -start-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-red-300 bg-white text-red-500 shadow"
            >
              <X className="h-3 w-3" />
            </button>
            <div className="mt-0.5 flex justify-center gap-1">
              <button
                type="button"
                aria-label={t('editor.moveEarlier')}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
                className="rounded-md border border-black/30 px-1 py-0.5 disabled:opacity-30"
              >
                <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label={t('editor.moveLater')}
                disabled={i === images.length - 1}
                onClick={() => move(i, i + 1)}
                className="rounded-md border border-black/30 px-1 py-0.5 disabled:opacity-30"
              >
                <ArrowLeft className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
        {images.length < max && (
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-black/40 text-[10px] font-black hover:border-[#D9722B] hover:text-[#D9722B] disabled:opacity-50"
            data-add-photos
          >
            <Upload className="h-4 w-4" />
            {busy ? '…' : addLabel}
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) onAddFiles(e.target.files);
          e.target.value = '';
        }}
      />
      {images.length < max && (
        <div className="mt-2 flex gap-1.5">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className={`${inputCls} !py-1.5 text-xs`}
            placeholder={t('editor.photoUrlPh')}
            dir="ltr"
            data-photo-url
          />
          <button
            type="button"
            disabled={!url.trim()}
            onClick={() => {
              onChange([...images, url.trim()].slice(0, max));
              setUrl('');
            }}
            className="shrink-0 rounded-xl border-2 border-black/50 px-3 text-xs font-black disabled:opacity-40"
          >
            {t('editor.add')}
          </button>
        </div>
      )}
      <p className="mt-1 text-[10px] font-bold opacity-50">
        {images.length}/{max} — {t('editor.maxPhotos', { max })}
      </p>
    </div>
  );
};

export interface ProProductEditorProps {
  /** Product being edited, or null for a new product. */
  initial: CustomProduct | null;
  /** Assignable categories (config.categories, may include 'الكل'). */
  categories: string[];
  /** Fallback main photo for a brand-new product with no uploads. */
  fallbackImage: string;
  /** Save the built product; `newCategory` must be added to config.categories. */
  onSave: (product: CustomProduct, newCategory?: string) => void;
  onCancel: () => void;
  /** One-click duplicate of the product being edited (edit mode only). */
  onDuplicate?: (product: CustomProduct) => void;
}

export const ProProductEditor: React.FC<ProProductEditorProps> = ({
  initial,
  categories,
  fallbackImage,
  onSave,
  onCancel,
  onDuplicate,
}) => {
  const { t, lang } = useLanguage();
  const assignable = useMemo(
    () => categories.filter((c) => c && c !== 'الكل'),
    [categories],
  );

  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [price, setPrice] = useState(initial ? String(initial.price) : '');
  const [compareAt, setCompareAt] = useState(
    initial?.originalPrice ? String(initial.originalPrice) : '',
  );
  const [category, setCategory] = useState(
    initial?.category && initial.category !== 'الكل'
      ? initial.category
      : assignable[0] ?? '',
  );
  const [newCategory, setNewCategory] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [gallery, setGallery] = useState<string[]>(
    initial ? defaultGalleryOf(initial) : [],
  );
  // Migration on edit: legacy colors become named variants (nearest
  // curated name when the old name was just the hex), hex preserved.
  const [variants, setVariants] = useState<ProductColorVariant[]>(
    initial ? variantsOf(initial) : [],
  );
  const [colorsOpen, setColorsOpen] = useState(
    () => (initial ? variantsOf(initial).length > 0 : false),
  );
  const [sizes, setSizes] = useState<string[]>(initial?.sizes ?? []);
  const [sizeTab, setSizeTab] = useState('clothing');
  const [customSize, setCustomSize] = useState('');
  const [stockStatus, setStockStatus] = useState<ProductStockStatus>(
    initial?.stockStatus ?? 'in-stock',
  );
  const [stockQuantity, setStockQuantity] = useState(
    initial?.stockQuantity != null ? String(initial.stockQuantity) : '',
  );
  const [promoBadge, setPromoBadge] = useState<ProductPromoBadge>(
    initial?.promoBadge ?? 'none',
  );
  const [visible, setVisible] = useState(initial?.visible !== false);
  const [sku, setSku] = useState(initial?.sku ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [discardArmed, setDiscardArmed] = useState(false);
  const isDirtyNew = !initial && Boolean(name.trim() || description.trim() || price.trim() || gallery.length > 0);

  // Batch A (item 5): a validation error must never be silent or
  // off-screen — bring it into view and focus the offending field.
  useEffect(() => {
    if (!error) return;
    document.querySelector('[data-editor-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const field = !name.trim()
      ? document.querySelector<HTMLInputElement>('[data-editor-name]')
      : !(parseAmount(price) > 0)
        ? document.querySelector<HTMLInputElement>('[data-editor-price]')
        : null;
    field?.focus({ preventScroll: true });
    // Only on a new error, not on every keystroke while it is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  const savings = savingsOf(parseAmount(price), parseAmount(compareAt) || undefined);

  /** Upload through the high-res pipeline (1400px WebP q0.90), capped. */
  const addFiles = async (
    files: Iterable<File>,
    current: string[],
    max: number,
    apply: (next: string[]) => void,
  ) => {
    const room = max - current.length;
    if (room <= 0) return;
    setBusy(true);
    setError('');
    try {
      const added: string[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        if (!isImageFile(file)) {
          setError(t('editor.errImage'));
          continue;
        }
        if (file.size > UPLOAD_LIMITS.product) {
          setError(t('editor.errTooBig', { mb: Math.round(UPLOAD_LIMITS.product / (1024 * 1024)) }));
          continue;
        }
        const processed = await processImageForSlot(file, 'product');
        added.push(await blobToDataUrl(processed.blob));
      }
      if (added.length > 0) apply([...current, ...added].slice(0, max));
    } catch {
      setError(t('editor.errImage'));
    } finally {
      setBusy(false);
    }
  };

  const toggleCurated = (hex: string, nameAr: string) => {
    setVariants((prev) => {
      const existing = prev.find(
        (v) => v.hex.toLowerCase() === hex.toLowerCase(),
      );
      if (existing) return prev.filter((v) => v.id !== existing.id);
      return [...prev, { id: newVariantId(), nameAr, hex, images: [] }];
    });
  };

  const addCustomColor = (hex: string) => {
    if (!hex) return;
    setVariants((prev) => {
      if (prev.some((v) => v.hex.toLowerCase() === hex.toLowerCase())) return prev;
      const curated = CURATED_COLORS.find(
        (c) => c.hex.toLowerCase() === hex.toLowerCase(),
      );
      return [
        ...prev,
        {
          id: newVariantId(),
          nameAr: curated?.nameAr ?? `${t('editor.customColorName')} — ${nearestCuratedColor(hex).nameAr}`,
          hex,
          images: [],
        },
      ];
    });
  };

  const toggleSize = (s: string) =>
    setSizes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const buildProduct = (): CustomProduct | null => {
    const priceNum = parseAmount(price);
    if (!name.trim()) {
      setError(t('editor.errName'));
      return null;
    }
    if (!priceNum || priceNum <= 0) {
      setError(t('editor.errPrice'));
      return null;
    }
    const compareNum = parseAmount(compareAt);
    // Honest validation: an invalid compare-at / stock value used to
    // be silently dropped on save, so the merchant thought it saved.
    if (compareAt.trim() && (!Number.isFinite(compareNum) || compareNum <= priceNum)) {
      setError(lang === 'en' ? 'Compare-at price must be higher than the price — fix it or clear it.' : 'سعر قبل الخصم لازم يكون أكبر من السعر — صلّحه أو امسحه.');
      return null;
    }
    if (stockQuantity.trim() && (!Number.isFinite(parseAmount(stockQuantity)) || parseAmount(stockQuantity) < 0)) {
      setError(lang === 'en' ? 'Stock quantity must be a number of 0 or more — fix it or clear it.' : 'كمية المخزون لازم تكون رقم صفر أو أكتر — صلّحها أو امسحها.');
      return null;
    }
    const finalGallery = (gallery.length > 0 ? gallery : [fallbackImage]).slice(
      0,
      MAX_GALLERY_IMAGES,
    );
    const qty = parseAmount(stockQuantity);
    return {
      ...(initial ?? {}),
      id: initial?.id ?? `prod-${Date.now()}`,
      name: name.trim(),
      description: description.trim() || undefined,
      price: priceNum,
      originalPrice:
        compareAt.trim() && compareNum > priceNum ? compareNum : undefined,
      category: category || assignable[0] || 'المنتجات',
      imageUrl: finalGallery[0],
      gallery: finalGallery,
      colorVariants: variants.length > 0 ? variants : undefined,
      // Legacy mirror so older renderers (dots, cart colour) keep working.
      colors:
        variants.length > 0
          ? variants.map((v) => ({ name: v.nameAr, hex: v.hex }))
          : undefined,
      sizes: sizes.length > 0 ? sizes : undefined,
      stockStatus: stockStatus === 'in-stock' ? undefined : stockStatus,
      stockQuantity:
        stockQuantity.trim() && Number.isFinite(qty) && qty >= 0
          ? Math.round(qty)
          : undefined,
      promoBadge: promoBadge === 'none' ? undefined : promoBadge,
      visible: visible ? undefined : false,
      sku: sku.trim() || undefined,
    };
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const product = buildProduct();
    if (!product) return;
    const isNewCategory =
      product.category && !categories.includes(product.category)
        ? product.category
        : undefined;
    onSave(product, isNewCategory);
  };

  const labelCls = 'block text-xs font-black mb-1';

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-xl border-2 border-dashed border-black/30 p-3"
      data-pro-product-editor
      data-editor-dirty={isDirtyNew ? 'true' : undefined}
    >
      <p className="text-xs font-black">
        {initial ? t('editor.editTitle') : t('editor.addTitle')}
      </p>

      <label className="block">
        <span className={labelCls}>{t('editor.name')}</span>
        <input
          value={name}
          onChange={(e) => { setName(e.target.value); setError(''); }}
          className={inputCls}
          placeholder={t('editor.namePh')}
          data-editor-name
        />
      </label>

      <label className="block">
        <span className={labelCls}>{t('editor.desc')}</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={`${inputCls} resize-none`}
          rows={2}
          placeholder={t('editor.descPh')}
          data-editor-desc
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className={labelCls}>{t('editor.price')}</span>
          <input
            value={price}
            onChange={(e) => { setPrice(e.target.value); setError(''); }}
            className={inputCls}
            inputMode="decimal"
            dir="ltr"
            placeholder="500"
            data-editor-price
          />
        </label>
        <label className="block">
          <span className={labelCls}>{t('editor.compareAt')}</span>
          <input
            value={compareAt}
            onChange={(e) => setCompareAt(e.target.value)}
            className={inputCls}
            inputMode="decimal"
            dir="ltr"
            placeholder="650"
            data-editor-compare-at
          />
        </label>
      </div>
      {savings && (
        <p
          className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800 border border-emerald-300"
          data-savings-badge
        >
          {t('editor.savings', { pct: savings.pct, amount: savings.amount })}
        </p>
      )}

      {/* Category: dropdown over config.categories + inline create. */}
      <div>
        <span className={labelCls}>{t('editor.category')}</span>
        <div className="flex gap-1.5">
          <SketchSelect
            value={category}
            onChange={setCategory}
            className={inputCls}
            wrapperClassName="flex-1"
            theme="light"
            aria-label={t('editor.category')}
            dataAttributes={{ 'data-editor-category': '' }}
            options={[
              ...assignable.map((c) => ({ value: c, label: c })),
              ...(category && !assignable.includes(category)
                ? [{ value: category, label: category }]
                : []),
            ]}
          />
          <button
            type="button"
            onClick={() => setCreatingCategory((v) => !v)}
            className="shrink-0 rounded-xl border-2 border-black/50 px-3 text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B]"
            data-new-category-toggle
          >
            {t('editor.newCategory')}
          </button>
        </div>
        {creatingCategory && (
          <div className="mt-2 flex gap-1.5">
            <input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className={`${inputCls} flex-1 !py-1.5 text-xs`}
              placeholder={t('editor.newCategoryPh')}
              data-new-category-input
            />
            <button
              type="button"
              disabled={!newCategory.trim()}
              onClick={() => {
                setCategory(newCategory.trim());
                setNewCategory('');
                setCreatingCategory(false);
              }}
              className="shrink-0 rounded-xl bg-[#C2410C] px-3 text-xs font-black text-white disabled:opacity-40"
              data-new-category-create
            >
              {t('editor.createCategory')}
            </button>
          </div>
        )}
      </div>

      {/* Default gallery. */}
      <div>
        <span className={labelCls}>{t('editor.gallery')}</span>
        <p className="mb-1.5 text-[11px] font-bold opacity-60">{t('editor.galleryHint')}</p>
        <PhotoStrip
          images={gallery}
          max={MAX_GALLERY_IMAGES}
          showMainBadge
          busy={busy}
          addLabel={t('editor.uploadPhotos')}
          onChange={setGallery}
          onAddFiles={(files) => void addFiles(files, gallery, MAX_GALLERY_IMAGES, setGallery)}
        />
      </div>

      {/* Colours: 20 curated swatches + native wheel, never typed hex. */}
      <div className="rounded-xl border-2 border-black/15">
        <button
          type="button"
          onClick={() => setColorsOpen((v) => !v)}
          aria-expanded={colorsOpen}
          className="flex w-full items-center gap-2 px-3 py-2.5 text-xs font-black"
          data-colors-toggle
        >
          <Palette className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-start">{t('editor.colorsToggle')}</span>
          {variants.length > 0 && (
            <span
              className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C2410C] px-1 text-[11px] font-black text-white"
              data-colors-count
            >
              {variants.length}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform ${colorsOpen ? 'rotate-180' : ''}`}
          />
        </button>
        {colorsOpen && (
          <div className="space-y-3 border-t-2 border-dashed border-black/15 px-3 py-3">
            <p className="text-[11px] font-bold opacity-60">{t('editor.colorsHint')}</p>
            <div className="grid grid-cols-5 gap-2" data-swatch-grid>
              {CURATED_COLORS.map((c) => {
                const active = variants.some(
                  (v) => v.hex.toLowerCase() === c.hex.toLowerCase(),
                );
                return (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.nameAr}
                    aria-label={c.nameAr}
                    aria-pressed={active}
                    data-swatch={c.hex}
                    onClick={() => toggleCurated(c.hex, c.nameAr)}
                    className="relative h-9 w-9 justify-self-center rounded-[10px] border transition-transform hover:scale-110 motion-reduce:transition-none motion-reduce:hover:scale-100"
                    style={{
                      backgroundColor: c.hex,
                      borderColor:
                        c.hex === '#FFFFFF' ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.15)',
                      boxShadow: active ? '0 0 0 2px #fff, 0 0 0 4px #D9722B' : undefined,
                    }}
                  >
                    {active && (
                      <Check
                        className="absolute inset-0 m-auto h-4 w-4"
                        strokeWidth={3.5}
                        style={{
                          color: ['#FFFFFF', '#FACC15', '#E5D3B3', '#D1D5DB', '#38BDF8'].includes(c.hex)
                            ? '#111215'
                            : '#FFFFFF',
                        }}
                      />
                    )}
                    <span className="sr-only">{c.nameAr}</span>
                  </button>
                );
              })}
            </div>
            <label className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-dashed border-black/40 px-3 py-1.5 text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B]">
              {t('editor.customColor')}
              <input
                type="color"
                aria-label={t('editor.customColor')}
                data-custom-color
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                onChange={(e) => addCustomColor(e.target.value)}
              />
            </label>

            {/* Per-colour photo strips. */}
            {variants.map((v) => (
              <div
                key={v.id}
                className="rounded-xl border border-black/15 p-2.5"
                data-variant-strip={v.id}
              >
                <div className="mb-2 flex items-center gap-2">
                  <span
                    className="h-6 w-6 shrink-0 rounded-[8px] border border-black/25"
                    style={{ backgroundColor: v.hex }}
                  />
                  <span className="flex-1 text-xs font-black">{v.nameAr}</span>
                  {!isCuratedHex(v.hex) && (
                    <span className="text-[10px] font-bold opacity-50" dir="ltr">
                      {v.hex}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={t('editor.removeColor')}
                    title={t('editor.removeColor')}
                    onClick={() => setVariants((prev) => prev.filter((x) => x.id !== v.id))}
                    className="rounded-lg border border-red-300 p-1 text-red-500 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {/* M5: per-colour stock (variant stock). Empty = untracked. */}
                <label className="mb-2 flex items-center gap-2 text-[11px] font-black">
                  <span>{lang === 'en' ? 'Stock for this colour:' : 'مخزون اللون ده:'}</span>
                  <input
                    type="number"
                    min="0"
                    data-variant-color-stock={v.id}
                    value={v.stock ?? ''}
                    placeholder={lang === 'en' ? 'Untracked' : 'غير متتبّع'}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const stock = raw.trim() === '' ? undefined : Math.max(0, Math.floor(parseAmount(raw)) || 0);
                      setVariants((prev) => prev.map((x) => (x.id === v.id ? { ...x, stock } : x)));
                    }}
                    className="w-24 rounded-lg border border-black/20 px-2 py-1.5 tabular-nums text-xs font-bold"
                  />
                </label>
                <p className="mb-1.5 flex items-center gap-1 text-[11px] font-black opacity-70">
                  <Camera className="h-3.5 w-3.5" />
                  {t('editor.colorPhotos')} ({v.images.length}/{MAX_VARIANT_IMAGES})
                </p>
                <PhotoStrip
                  images={v.images}
                  max={MAX_VARIANT_IMAGES}
                  busy={busy}
                  addLabel={t('editor.uploadPhotos')}
                  onChange={(next) =>
                    setVariants((prev) =>
                      prev.map((x) => (x.id === v.id ? { ...x, images: next } : x)),
                    )
                  }
                  onAddFiles={(files) =>
                    void addFiles(files, v.images, MAX_VARIANT_IMAGES, (next) =>
                      setVariants((prev) =>
                        prev.map((x) => (x.id === v.id ? { ...x, images: next } : x)),
                      ),
                    )
                  }
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sizes: visual chips per family + custom chip. */}
      <div>
        <span className={labelCls}>{t('editor.sizes')}</span>
        <div className="mb-2 flex flex-wrap gap-1" role="tablist" aria-label={t('editor.sizes')}>
          {SIZE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={sizeTab === tab.id}
              data-size-tab={tab.id}
              onClick={() => setSizeTab(tab.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-black border-2 ${
                sizeTab === tab.id
                  ? 'border-[#D9722B] bg-[#C2410C] text-white'
                  : 'border-black/25 hover:border-black/60'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" data-size-chips>
          {(SIZE_TABS.find((tab) => tab.id === sizeTab)?.sizes ?? []).map((s) => {
            const active = sizes.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={active}
                data-size-chip={s}
                onClick={() => toggleSize(s)}
                className={`min-w-10 rounded-xl border-2 px-2.5 py-1.5 text-xs font-black ${
                  active
                    ? 'border-[#D9722B] bg-[#C2410C] text-white'
                    : 'border-black/25 hover:border-black/60'
                }`}
              >
                {s}
              </button>
            );
          })}
          {/* Sizes outside the active tab (custom / other family) stay visible. */}
          {sizes
            .filter(
              (s) => !(SIZE_TABS.find((tab) => tab.id === sizeTab)?.sizes ?? []).includes(s),
            )
            .map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed="true"
                data-size-chip={s}
                onClick={() => toggleSize(s)}
                className="min-w-10 rounded-xl border-2 border-[#D9722B] bg-[#C2410C] px-2.5 py-1.5 text-xs font-black text-white"
              >
                {s} ✕
              </button>
            ))}
        </div>
        <div className="mt-2 flex gap-1.5">
          <input
            value={customSize}
            onChange={(e) => setCustomSize(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (customSize.trim() && !sizes.includes(customSize.trim())) {
                  setSizes((prev) => [...prev, customSize.trim()]);
                }
                setCustomSize('');
              }
            }}
            className={`${inputCls} flex-1 !py-1.5 text-xs`}
            placeholder={t('editor.customSizePh')}
            data-custom-size
          />
          <button
            type="button"
            disabled={!customSize.trim()}
            onClick={() => {
              if (!sizes.includes(customSize.trim())) {
                setSizes((prev) => [...prev, customSize.trim()]);
              }
              setCustomSize('');
            }}
            className="shrink-0 rounded-xl border-2 border-black/50 px-3 text-xs font-black disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Stock 3-state + optional quantity. */}
      <div>
        <span className={labelCls}>{t('editor.stock')}</span>
        <div className="flex flex-wrap gap-1.5" data-stock-options>
          {STOCK_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={stockStatus === opt.id}
              data-stock={opt.id}
              onClick={() => setStockStatus(opt.id)}
              className={`rounded-full border-2 px-3 py-1.5 text-xs font-black ${
                stockStatus === opt.id
                  ? opt.id === 'sold-out'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : opt.id === 'low-stock'
                      ? 'border-orange-500 bg-orange-500 text-white'
                      : 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-black/25 hover:border-black/60'
              }`}
            >
              {t(opt.labelKey)}
            </button>
          ))}
        </div>
        {stockStatus !== 'in-stock' && (
          <input
            value={stockQuantity}
            onChange={(e) => setStockQuantity(e.target.value)}
            className={`${inputCls} mt-2 !py-1.5 text-xs`}
            inputMode="numeric"
            dir="ltr"
            placeholder={t('editor.stockQty')}
            aria-label={t('editor.stockQty')}
            data-stock-qty
          />
        )}
      </div>

      {/* Promo badge pills. */}
      <div>
        <span className={labelCls}>{t('editor.promo')}</span>
        <div className="flex flex-wrap gap-1.5" data-promo-options>
          {PROMO_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={promoBadge === opt.id}
              data-promo={opt.id}
              onClick={() => setPromoBadge(opt.id)}
              className={`rounded-full border-2 px-3 py-1.5 text-xs font-black ${
                promoBadge === opt.id
                  ? 'border-amber-500 bg-amber-400 text-amber-950'
                  : 'border-black/25 hover:border-black/60'
              }`}
            >
              {t(opt.labelKey)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 items-end gap-2">
        <label className="block">
          <span className={labelCls}>{t('editor.sku')}</span>
          <input
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            className={`${inputCls} !py-1.5 text-xs`}
            dir="ltr"
            placeholder="SKU-001"
            data-editor-sku
          />
        </label>
        <button
          type="button"
          role="switch"
          aria-checked={visible}
          data-visible-toggle
          onClick={() => setVisible((v) => !v)}
          className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-xs font-black ${
            visible
              ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
              : 'border-black/30 bg-zinc-100 text-zinc-500'
          }`}
        >
          {visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          {t('editor.visible')}
        </button>
      </div>
      {!visible && (
        <p className="text-[11px] font-bold text-zinc-500">{t('editor.hiddenNote')}</p>
      )}

      {busy && <p className="text-xs font-bold opacity-60">{t('editor.uploading')}</p>}
      {error && <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400" data-editor-error>{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-[#C2410C] py-2 text-xs font-black text-white hover:bg-[#9A3412] disabled:opacity-50"
          data-editor-save
        >
          <Check className="h-4 w-4" />
          {t('editor.save')}
        </button>
        {initial && onDuplicate && (
          <button
            type="button"
            onClick={() => {
              const product = buildProduct();
              if (product) onDuplicate(product);
            }}
            className="flex items-center gap-1 rounded-xl border-2 border-black/40 px-3 py-2 text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B]"
            data-editor-duplicate
          >
            <Copy className="h-3.5 w-3.5" />
            {t('editor.duplicate')}
          </button>
        )}
        <button
          type="button"
          data-editor-cancel
          onClick={() => {
            // Cancelling a half-typed new product used to wipe it
            // silently; first tap arms the discard, second confirms.
            if (isDirtyNew && !discardArmed) { setDiscardArmed(true); return; }
            onCancel();
          }}
          className={`min-h-11 rounded-xl border-2 px-3 py-2 text-xs font-black ${discardArmed ? 'border-red-500 text-red-600 dark:text-red-400' : 'border-black/40'}`}
        >
          {discardArmed ? (lang === 'en' ? 'Discard typed product?' : 'امسح اللي كتبته؟') : t('editor.cancel')}
        </button>
      </div>
    </form>
  );
};
