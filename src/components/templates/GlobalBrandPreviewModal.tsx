// GlobalBrandPreviewModal — «جرّب بيانات متجرك على كل القوالب».
//
// Lets a visitor type their own store data once (name, logo, hero,
// products, contact…) and see it applied across the whole template
// catalogue instead of imagining their brand inside each demo.
//
// Contract (src/context/GlobalBrandPreviewContext, owned by the
// context worker): useGlobalBrandPreview() exposes { data, paused,
// revision, urls, filledCount, active, update, setPaused, clearAll,
// setImage, setProductImage }.
//
// Behaviour notes:
// - Text/product fields live in a LOCAL draft; nothing commits until
//   «تطبيق» (update(patch)) so closing the sheet discards edits.
// - Image uploads commit immediately via setImage/setProductImage
//   (per spec) so previews come straight from context `urls` and the
//   catalogue behind the sheet updates live.
// - Every field is optional: an empty field means "keep each
//   template's own value".
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Check,
  Clock,
  Eraser,
  Image as ImageIcon,
  ImagePlus,
  Mail,
  MapPin,
  Megaphone,
  Package,
  Phone,
  Plus,
  RotateCcw,
  Store,
  Trash,
  Upload,
  X,
} from 'lucide-react';
import { AccessibleModal } from '../ui/AccessibleModal';
import {
  brandPreviewClearCounts,
  useGlobalBrandPreview,
  validateBrandPreviewSocial,
  type GlobalBrandPreviewData,
  type PreviewProductItem,
} from '../../context/GlobalBrandPreviewContext';

export interface GlobalBrandPreviewModalProps {
  /** Live catalogue size (dynamic — never hardcode). */
  templateCount: number;
  onClose: () => void;
  /** Fired after a successful apply (TriggerBar shows the toast). */
  onApplied?: () => void;
}

const MAX_CATEGORIES = 4;
const MAX_PRODUCTS = 12;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ACCENT_SWATCHES = [
  '#F97316',
  '#141517',
  '#0F766E',
  '#1D4ED8',
  '#BE123C',
  '#7C3AED',
  '#B45309',
  '#15803D',
];

/** The 8 Arabic display fonts, as CSS font-family strings. */
const ARABIC_FONTS: Array<{ name: string; family: string }> = [
  { name: 'Cairo', family: "'Cairo', sans-serif" },
  { name: 'Almarai', family: "'Almarai', sans-serif" },
  { name: 'Tajawal', family: "'Tajawal', sans-serif" },
  { name: 'Alexandria', family: "'Alexandria', sans-serif" },
  { name: 'Readex Pro', family: "'Readex Pro', sans-serif" },
  { name: 'IBM Plex Sans Arabic', family: "'IBM Plex Sans Arabic', sans-serif" },
  { name: 'El Messiri', family: "'El Messiri', serif" },
  { name: 'Changa', family: "'Changa', sans-serif" },
];

type TabId = 'identity' | 'images' | 'products' | 'contact';
type ImageKind = 'logo' | 'hero' | 'secondary';

const TABS: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
  { id: 'identity', label: 'الهوية والبراند', icon: <Store size={18} aria-hidden /> },
  { id: 'images', label: 'الصور الأساسية', icon: <ImageIcon size={18} aria-hidden /> },
  { id: 'products', label: 'المنتجات والتصنيفات', icon: <Package size={18} aria-hidden /> },
  { id: 'contact', label: 'التواصل والموقع', icon: <Phone size={18} aria-hidden /> },
];

/** Local draft — mirrors GlobalBrandPreviewData, strings never undefined. */
interface Draft {
  storeName: string;
  heroTitle: string;
  description: string;
  /** null = keep each template's original accent. */
  accentColor: string | null;
  /** null = keep each template's original font. */
  fontFamily: string | null;
  categories: string[];
  mergeCategories: boolean;
  productMergeMode: 'prepend' | 'only_mine';
  products: PreviewProductItem[];
  whatsapp: string;
  contactEmail: string;
  announcement: string;
  location: string;
  hours: string;
  instagram: string;
  facebook: string;
  tiktok: string;
}

const EMPTY_DRAFT: Draft = {
  storeName: '',
  heroTitle: '',
  description: '',
  accentColor: null,
  fontFamily: null,
  categories: [],
  mergeCategories: true,
  productMergeMode: 'prepend',
  products: [],
  whatsapp: '',
  contactEmail: '',
  announcement: '',
  location: '',
  hours: '',
  instagram: '',
  facebook: '',
  tiktok: '',
};

/**
 * Read the initial draft from context data. A few field names have
 * plausible aliases (accent/accentColor, hours/workingHours,
 * compareAt/compareAtPrice, mergeCategories/categoryMergeMode); read
 * any of them so the sheet stays correct whichever spelling the
 * context settled on. Writes send the primary name plus its alias.
 */
function draftFromData(data: GlobalBrandPreviewData | null | undefined): Draft {
  const raw = (data ?? {}) as unknown as Record<string, unknown>;
  const str = (...keys: string[]): string => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'string') return value;
    }
    return '';
  };
  const nullableStr = (...keys: string[]): string | null => {
    const value = str(...keys);
    return value.trim() ? value : null;
  };
  const categories = Array.isArray(raw.categories)
    ? raw.categories.filter((c): c is string => typeof c === 'string').slice(0, MAX_CATEGORIES)
    : [];
  const products = Array.isArray(raw.products)
    ? (raw.products as Array<Record<string, unknown>>)
        .slice(0, MAX_PRODUCTS)
        .map((p, index) => ({
          id: typeof p.id === 'string' && p.id ? p.id : `preview-product-${index + 1}`,
          title: typeof p.title === 'string' ? p.title : '',
          price: typeof p.price === 'number' ? p.price : Number(p.price) || 0,
          compareAt:
            typeof p.compareAt === 'number'
              ? p.compareAt
              : typeof p.compareAtPrice === 'number'
                ? p.compareAtPrice
                : undefined,
          category: typeof p.category === 'string' ? p.category : '',
          description: typeof p.description === 'string' ? p.description : '',
        }))
    : [];
  return {
    storeName: str('storeName'),
    heroTitle: str('heroTitle'),
    description: str('description'),
    accentColor: nullableStr('accentColor', 'accent'),
    fontFamily: nullableStr('fontFamily', 'font'),
    categories,
    mergeCategories:
      typeof raw.mergeCategories === 'boolean'
        ? raw.mergeCategories
        : typeof raw.categoryMergeMode === 'boolean'
          ? raw.categoryMergeMode
          : true,
    productMergeMode: raw.productMergeMode === 'only_mine' ? 'only_mine' : 'prepend',
    products,
    whatsapp: str('whatsappPhone', 'whatsapp'),
    contactEmail: str('contactEmail', 'email'),
    announcement: str('announcementBar', 'announcement'),
    location: str('locationText', 'location'),
    hours: str('hours', 'workingHours'),
    instagram: str('instagramUrl', 'instagram'),
    facebook: str('facebookUrl', 'facebook'),
    tiktok: str('tiktokUrl', 'tiktok'),
  };
}

function newProductId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `preview-product-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

const inputClass =
  'min-h-11 w-full rounded-xl border border-black/10 bg-white px-3.5 py-2.5 text-base text-[#141517] placeholder:text-[#5A5E68]/70 outline-none transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/30 dark:border-white/15 dark:bg-white/5 dark:text-white dark:placeholder:text-white/40';
const labelClass = 'mb-1.5 block text-sm font-bold text-[#141517] dark:text-white';
const hintClass = 'mt-1 text-xs leading-5 text-[#5A5E68] dark:text-white/55';
const errorClass = 'mt-1.5 text-sm font-semibold text-red-600 dark:text-red-400';

export const GlobalBrandPreviewModal: React.FC<GlobalBrandPreviewModalProps> = ({
  templateCount,
  onClose,
  onApplied,
}) => {
  const { data, urls, paused, generation, update, setPaused, clearAll, setImage, setProductImage } =
    useGlobalBrandPreview();
  const [tab, setTab] = useState<TabId>('identity');
  const [draft, setDraft] = useState<Draft>(() => draftFromData(data));
  const [categoryInput, setCategoryInput] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const categoryInputRef = useRef<HTMLInputElement>(null);
  // Generation guard: if the profile was wiped/replaced under this
  // open sheet (account switch, clear, another tab), the local draft
  // belongs to the previous profile — reset it instead of letting
  // «تطبيق» resurrect the old merchant's data.
  const generationRef = useRef(generation);
  useEffect(() => {
    if (generationRef.current === generation) return;
    generationRef.current = generation;
    setDraft(draftFromData(data));
    setCategoryInput('');
    setConfirmClear(false);
    setErrors({
      form: 'البيانات اتغيّرت أو اتبدّل الحساب — راجع البيانات قبل التطبيق.',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const filledLocal = useMemo(() => {
    let count = 0;
    const texts = [
      draft.storeName,
      draft.heroTitle,
      draft.description,
      draft.whatsapp,
      draft.contactEmail,
      draft.announcement,
      draft.location,
      draft.hours,
      draft.instagram,
      draft.facebook,
      draft.tiktok,
    ];
    count += texts.filter((t) => t.trim()).length;
    if (draft.accentColor) count += 1;
    if (draft.fontFamily) count += 1;
    if (draft.categories.length) count += 1;
    count += draft.products.filter((p) => p.title.trim() || p.price > 0).length;
    if (urls?.logo) count += 1;
    if (urls?.hero) count += 1;
    if (urls?.secondary) count += 1;
    count += Object.keys(urls?.products ?? {}).length;
    return count;
  }, [draft, urls]);

  const setSlotError = (slot: string, message: string | null) =>
    setErrors((prev) => {
      const next = { ...prev };
      if (message) next[slot] = message;
      else delete next[slot];
      return next;
    });

  const validateFile = (slot: string, file: File): boolean => {
    if (!file.type.startsWith('image/')) {
      setSlotError(slot, 'الملف ده مش صورة. اختار صورة بصيغة JPG أو PNG أو WebP.');
      return false;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setSlotError(slot, 'الصورة كبيرة أوي (أكتر من 10 ميجا). جرّب صورة أصغر.');
      return false;
    }
    setSlotError(slot, null);
    return true;
  };

  const handleImage = async (kind: ImageKind, file: File | null) => {
    if (file && !validateFile(kind, file)) return;
    setBusySlot(kind);
    try {
      await setImage(kind, file);
      setSlotError(kind, null);
    } catch (err) {
      setSlotError(
        kind,
        err instanceof Error && err.message
          ? err.message
          : 'معرفناش نرفع الصورة. جرّب تاني، ولو المشكلة فضلت جرّب صورة تانية.',
      );
    } finally {
      setBusySlot(null);
    }
  };

  const handleProductImage = async (productId: string, file: File | null) => {
    const slot = `product-${productId}`;
    if (file && !validateFile(slot, file)) return;
    setBusySlot(slot);
    try {
      await setProductImage(productId, file);
      setSlotError(slot, null);
    } catch (err) {
      setSlotError(
        slot,
        err instanceof Error && err.message ? err.message : 'معرفناش نرفع صورة المنتج. جرّب تاني.',
      );
    } finally {
      setBusySlot(null);
    }
  };

  const addCategory = () => {
    const value = categoryInput.trim();
    if (!value) return;
    if (draft.categories.length >= MAX_CATEGORIES) {
      setSlotError('categories', `الحد الأقصى ${MAX_CATEGORIES} تصنيفات.`);
      return;
    }
    if (draft.categories.includes(value)) {
      setSlotError('categories', 'التصنيف ده مضاف بالفعل.');
      return;
    }
    setSlotError('categories', null);
    set('categories', [...draft.categories, value]);
    setCategoryInput('');
    categoryInputRef.current?.focus();
  };

  const updateProduct = (id: string, patch: Partial<PreviewProductItem>) =>
    set(
      'products',
      draft.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );

  const removeProduct = (id: string) => {
    set(
      'products',
      draft.products.filter((p) => p.id !== id),
    );
    // Best-effort: drop its uploaded image from the preview too.
    void Promise.resolve(setProductImage(id, null)).catch(() => undefined);
  };

  const apply = () => {
    // Social links must belong to their own network (@handle is
    // expanded to that network's domain); a wrong-domain link is a
    // visible error here, never silently dropped at apply time.
    const socialChecks = [
      ['instagram', validateBrandPreviewSocial('instagram', draft.instagram)],
      ['facebook', validateBrandPreviewSocial('facebook', draft.facebook)],
      ['tiktok', validateBrandPreviewSocial('tiktok', draft.tiktok)],
    ] as const;
    const nextErrors: Record<string, string> = {};
    for (const [field, result] of socialChecks) {
      if (result.errorAr) nextErrors[field] = result.errorAr;
    }
    const email = draft.contactEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.contactEmail = 'الإيميل ده شكله مش مظبوط — راجعه وحاول تاني.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...nextErrors }));
      setTab('contact');
      return;
    }
    const patch = {
      storeName: draft.storeName.trim(),
      heroTitle: draft.heroTitle.trim(),
      description: draft.description.trim(),
      accentColor: draft.accentColor,
      accent: draft.accentColor,
      fontFamily: draft.fontFamily,
      font: draft.fontFamily,
      categories: draft.categories,
      mergeCategories: draft.mergeCategories,
      categoryMergeMode: draft.mergeCategories,
      productMergeMode: draft.productMergeMode,
      products: draft.products
        .filter((p) => p.title.trim() || p.price > 0)
        .map((p) => ({
          ...p,
          title: p.title.trim(),
          compareAtPrice: p.compareAt,
          category: p.category?.trim() ?? '',
          description: p.description?.trim() ?? '',
        })),
      whatsapp: draft.whatsapp.trim(),
      contactEmail: email,
      email,
      announcement: draft.announcement.trim(),
      location: draft.location.trim(),
      hours: draft.hours.trim(),
      workingHours: draft.hours.trim(),
      instagram: draft.instagram.trim(),
      facebook: draft.facebook.trim(),
      tiktok: draft.tiktok.trim(),
    };
    const applied = update(
      patch as Partial<GlobalBrandPreviewData>,
      generationRef.current,
    );
    if (!applied) {
      setErrors((prev) => ({
        ...prev,
        form: 'البيانات اتغيّرت أو اتبدّل الحساب — راجع البيانات قبل التطبيق.',
      }));
      return;
    }
    // Paused rule: «تطبيق» unpauses — applying means "show this on
    // the templates", never an applied-but-invisible profile.
    if (paused) setPaused(false);
    onApplied?.();
    onClose();
  };

  const committedClearCounts = brandPreviewClearCounts({ data });
  const clearCounts = {
    products: Math.max(
      committedClearCounts.products,
      draft.products.filter((prod) => prod.title.trim()).length,
    ),
    images: Math.max(
      committedClearCounts.images,
      (urls?.logo ? 1 : 0) +
        (urls?.hero ? 1 : 0) +
        (urls?.secondary ? 1 : 0) +
        Object.keys(urls?.products ?? {}).length,
    ),
  };
  const clearEverything = () => {
    // Our own clear bumps the generation; pre-accept that exact
    // bump so the guard above does not warn about our own action.
    generationRef.current = generation + 1;
    clearAll();
    setDraft(EMPTY_DRAFT);
    setCategoryInput('');
    setErrors({});
    setConfirmClear(false);
  };

  /** Upload card used for logo / hero / secondary. */
  const renderImageCard = (
    kind: ImageKind,
    title: string,
    hint: string,
    previewUrl: string | undefined,
    aspectClass: string,
  ) => {
    const inputId = `${uid}-${kind}-input`;
    const busy = busySlot === kind;
    return (
      <div>
        <span className={labelClass}>{title}</span>
        <div
          className={`relative w-full overflow-hidden rounded-2xl border border-dashed border-black/20 bg-black/[0.03] dark:border-white/20 dark:bg-white/5 ${aspectClass}`}
        >
          {previewUrl ? (
            <img src={previewUrl} alt={title} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#5A5E68] dark:text-white/50">
              <ImagePlus size={28} aria-hidden />
              <span className="text-sm font-semibold">لسه مفيش صورة</span>
            </div>
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-sm font-bold text-white">
              جارٍ الرفع…
            </div>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <label
            htmlFor={inputId}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#141517] px-4 text-sm font-bold text-white transition hover:bg-black dark:bg-white dark:text-[#141517]"
          >
            <Upload size={16} aria-hidden />
            {previewUrl ? 'تغيير الصورة' : 'رفع صورة'}
          </label>
          <input
            id={inputId}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = '';
              if (file) void handleImage(kind, file);
            }}
          />
          {previewUrl && (
            <button
              type="button"
              onClick={() => void handleImage(kind, null)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-black/15 px-4 text-sm font-bold text-[#141517] transition hover:border-[#F97316] hover:text-[#F97316] dark:border-white/20 dark:text-white"
            >
              <RotateCcw size={16} aria-hidden />
              استرجاع الأصلية
            </button>
          )}
        </div>
        <p className={hintClass}>{hint}</p>
        {errors[kind] && (
          <p role="alert" className={errorClass}>
            {errors[kind]}
          </p>
        )}
      </div>
    );
  };

  return (
    <AccessibleModal
      label="جرّب بيانات متجرك على كل القوالب"
      onClose={onClose}
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      panelClassName="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white text-[#141517] shadow-2xl dark:bg-[#141517] dark:text-white sm:max-w-[680px] sm:rounded-3xl"
    >
      {/* Header */}
      <div className="flex shrink-0 items-start gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-black leading-7">جرّب بيانات متجرك على كل القوالب</h2>
          <p className="mt-1 text-sm leading-6 text-[#5A5E68] dark:text-white/60">
            كل الحقول اختيارية — املأ اللي تحب تشوفه بس، والباقي يفضل زي ما هو في كل قالب من الـ
            {templateCount} قالب.
          </p>
          {paused && (
            <p className="mt-2 rounded-xl bg-amber-500/15 px-3 py-2 text-sm font-bold leading-6 text-amber-700 dark:text-amber-300">
              المعاينة متوقفة مؤقتًا دلوقتي — أول ما تضغط «تطبيق» هتشتغل وتظهر على القوالب.
            </p>
          )}
          {errors.form && (
            <p role="alert" className={errorClass}>
              {errors.form}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/10 text-[#141517] transition hover:border-[#F97316] hover:text-[#F97316] dark:border-white/15 dark:text-white"
        >
          <X size={20} aria-hidden />
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="أقسام بيانات المتجر"
        className="flex shrink-0 gap-1.5 overflow-x-auto px-5 pb-3 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold transition ${
                selected
                  ? 'bg-[#F97316] text-white'
                  : 'bg-black/[0.04] text-[#141517] hover:bg-black/[0.08] dark:bg-white/10 dark:text-white dark:hover:bg-white/15'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-1 sm:px-6">
        {tab === 'identity' && (
          <div role="tabpanel" className="space-y-5">
            <div>
              <label htmlFor={`${uid}-storeName`} className={labelClass}>
                اسم المتجر
              </label>
              <input
                id={`${uid}-storeName`}
                className={inputClass}
                value={draft.storeName}
                onChange={(e) => set('storeName', e.target.value)}
                placeholder="مثال: نبتة"
                autoComplete="organization"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-heroTitle`} className={labelClass}>
                العنوان الرئيسي
              </label>
              <input
                id={`${uid}-heroTitle`}
                className={inputClass}
                value={draft.heroTitle}
                onChange={(e) => set('heroTitle', e.target.value)}
                placeholder="مثال: ستايلك يبدأ من هنا"
              />
              <p className={hintClass}>بيظهر في أول قسم في كل قالب بدل العنوان التجريبي.</p>
            </div>
            <div>
              <label htmlFor={`${uid}-description`} className={labelClass}>
                وصف المتجر
              </label>
              <textarea
                id={`${uid}-description`}
                className={`${inputClass} min-h-24 resize-y`}
                value={draft.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="سطرين عن متجرك ومنتجاتك…"
                rows={3}
              />
            </div>

            {renderImageCard(
              'logo',
              'شعار المتجر (اللوجو)',
              'يفضّل صورة مربعة بخلفية شفافة أو بيضاء.',
              urls?.logo,
              'aspect-[16/7] sm:aspect-[16/5]',
            )}

            {/* Accent */}
            <fieldset>
              <legend className={labelClass}>لون البراند الأساسي</legend>
              <div className="space-y-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                  <input
                    type="radio"
                    name={`${uid}-accent-mode`}
                    checked={draft.accentColor === null}
                    onChange={() => set('accentColor', null)}
                    className="h-5 w-5 accent-[#F97316]"
                  />
                  الإبقاء على لون كل قالب الأصلي
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                  <input
                    type="radio"
                    name={`${uid}-accent-mode`}
                    checked={draft.accentColor !== null}
                    onChange={() => set('accentColor', draft.accentColor ?? '#F97316')}
                    className="h-5 w-5 accent-[#F97316]"
                  />
                  لون مخصص لبراندي
                </label>
                {draft.accentColor !== null && (
                  <div className="flex flex-wrap items-center gap-2 ps-8">
                    {ACCENT_SWATCHES.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`اختيار اللون ${color}`}
                        aria-pressed={draft.accentColor === color}
                        onClick={() => set('accentColor', color)}
                        className={`flex h-11 w-11 items-center justify-center rounded-full border-2 transition ${
                          draft.accentColor === color
                            ? 'border-[#F97316] ring-2 ring-[#F97316]/40'
                            : 'border-black/10 dark:border-white/20'
                        }`}
                        style={{ backgroundColor: color }}
                      >
                        {draft.accentColor === color && (
                          <Check size={18} className="text-white drop-shadow" aria-hidden />
                        )}
                      </button>
                    ))}
                    <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-black/15 px-3 text-sm font-bold dark:border-white/20">
                      لون آخر
                      <input
                        type="color"
                        aria-label="اختيار لون مخصص"
                        value={draft.accentColor}
                        onChange={(e) => set('accentColor', e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                    </label>
                    <span dir="ltr" className="text-sm font-semibold text-[#5A5E68] dark:text-white/60">
                      <bdi>{draft.accentColor.toUpperCase()}</bdi>
                    </span>
                  </div>
                )}
              </div>
            </fieldset>

            {/* Font */}
            <fieldset>
              <legend className={labelClass}>خط المتجر</legend>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                <input
                  type="radio"
                  name={`${uid}-font-mode`}
                  checked={draft.fontFamily === null}
                  onChange={() => set('fontFamily', null)}
                  className="h-5 w-5 accent-[#F97316]"
                />
                الإبقاء على خط كل قالب الأصلي
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ARABIC_FONTS.map((font) => {
                  const selected = draft.fontFamily === font.family;
                  return (
                    <button
                      key={font.family}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => set('fontFamily', font.family)}
                      className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-2.5 transition ${
                        selected
                          ? 'border-[#F97316] bg-[#F97316]/10 ring-1 ring-[#F97316]/50'
                          : 'border-black/10 hover:border-black/25 dark:border-white/15 dark:hover:border-white/35'
                      }`}
                    >
                      <span className="text-lg leading-6" style={{ fontFamily: font.family }}>
                        متجرك
                      </span>
                      <span dir="ltr" className="text-xs font-semibold text-[#5A5E68] dark:text-white/55">
                        {font.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        )}

        {tab === 'images' && (
          <div role="tabpanel" className="space-y-6">
            {renderImageCard(
              'hero',
              'الصورة الرئيسية (الهيرو)',
              'أول صورة كبيرة في القالب. يفضّل صورة عريضة بجودة عالية.',
              urls?.hero,
              'aspect-video',
            )}
            {renderImageCard(
              'secondary',
              'صورة ثانوية',
              'بتظهر في أقسام تانية من القالب زي «عن المتجر» أو العروض.',
              urls?.secondary,
              'aspect-video',
            )}
            <p className="rounded-2xl bg-black/[0.03] px-4 py-3 text-sm leading-6 text-[#5A5E68] dark:bg-white/5 dark:text-white/60">
              الصور بتتطبق فورًا على القوالب وانت بترفعها، و«استرجاع الأصلية» بيرجّع صورة كل قالب
              زي ما كانت.
            </p>
          </div>
        )}

        {tab === 'products' && (
          <div role="tabpanel" className="space-y-6">
            {/* Categories */}
            <div>
              <span className={labelClass}>
                تصنيفات متجرك{' '}
                <span className="font-semibold text-[#5A5E68] dark:text-white/55">
                  ({draft.categories.length}/{MAX_CATEGORIES})
                </span>
              </span>
              {draft.categories.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2">
                  {draft.categories.map((category) => (
                    <span
                      key={category}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#141517] py-1 pe-2 ps-4 text-sm font-bold text-white dark:bg-white dark:text-[#141517]"
                    >
                      {category}
                      <button
                        type="button"
                        aria-label={`حذف تصنيف ${category}`}
                        onClick={() =>
                          set(
                            'categories',
                            draft.categories.filter((c) => c !== category),
                          )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/20 dark:hover:bg-black/10"
                      >
                        <X size={15} aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  ref={categoryInputRef}
                  className={inputClass}
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCategory();
                    }
                  }}
                  placeholder="اكتب تصنيف واضغط Enter"
                  aria-label="إضافة تصنيف"
                  disabled={draft.categories.length >= MAX_CATEGORIES}
                />
                <button
                  type="button"
                  onClick={addCategory}
                  disabled={draft.categories.length >= MAX_CATEGORIES || !categoryInput.trim()}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#F97316] px-4 text-sm font-bold text-white transition enabled:hover:bg-[#EA580C] disabled:opacity-40"
                >
                  <Plus size={16} aria-hidden />
                  إضافة
                </button>
              </div>
              {errors.categories && (
                <p role="alert" className={errorClass}>
                  {errors.categories}
                </p>
              )}
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-black/[0.03] px-4 py-3 dark:bg-white/5">
                <div>
                  <p className="text-sm font-bold">دمج مع تصنيفات القالب</p>
                  <p className="mt-0.5 text-xs leading-5 text-[#5A5E68] dark:text-white/55">
                    {draft.mergeCategories
                      ? 'تصنيفاتك هتتضاف جنب تصنيفات كل قالب.'
                      : 'تصنيفاتك هتحل محل تصنيفات كل قالب بالكامل.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.mergeCategories}
                  aria-label="دمج مع تصنيفات القالب"
                  onClick={() => set('mergeCategories', !draft.mergeCategories)}
                  className={`relative h-8 w-14 shrink-0 rounded-full transition ${
                    draft.mergeCategories ? 'bg-[#F97316]' : 'bg-black/20 dark:bg-white/25'
                  }`}
                >
                  <span
                    className="absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all"
                    style={{ insetInlineStart: draft.mergeCategories ? '1.75rem' : '0.25rem' }}
                  />
                </button>
              </div>
            </div>

            {/* Product merge mode */}
            <fieldset>
              <legend className={labelClass}>منتجاتك تظهر إزاي في القوالب؟</legend>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                <input
                  type="radio"
                  name={`${uid}-product-merge-mode`}
                  checked={draft.productMergeMode === 'prepend'}
                  onChange={() => set('productMergeMode', 'prepend')}
                  className="h-5 w-5 accent-[#F97316]"
                />
                منتجاتي الأول، ومنتجات القالب التجريبية تكمّل الشكل
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-base font-semibold">
                <input
                  type="radio"
                  name={`${uid}-product-merge-mode`}
                  checked={draft.productMergeMode === 'only_mine'}
                  onChange={() => set('productMergeMode', 'only_mine')}
                  className="h-5 w-5 accent-[#F97316]"
                />
                منتجاتي بس، من غير منتجات القالب التجريبية
              </label>
            </fieldset>

            {/* Products */}
            <div>
              <span className={labelClass}>
                منتجاتك{' '}
                <span className="font-semibold text-[#5A5E68] dark:text-white/55">
                  ({draft.products.length}/{MAX_PRODUCTS})
                </span>
              </span>
              <div className="space-y-3">
                {draft.products.map((product, index) => {
                  const thumb = urls?.products?.[product.id];
                  const inputId = `${uid}-product-${product.id}-input`;
                  const slot = `product-${product.id}`;
                  return (
                    <div
                      key={product.id}
                      className="rounded-2xl border border-black/10 p-3 dark:border-white/12"
                    >
                      <div className="flex items-start gap-3">
                        <div className="shrink-0">
                          <label
                            htmlFor={inputId}
                            aria-label={`رفع صورة منتج ${index + 1}`}
                            className="relative flex h-16 w-16 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-black/20 bg-black/[0.03] text-[#5A5E68] transition hover:border-[#F97316] hover:text-[#F97316] dark:border-white/20 dark:bg-white/5 dark:text-white/50"
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt=""
                                className="absolute inset-0 h-full w-full object-cover"
                              />
                            ) : (
                              <ImagePlus size={22} aria-hidden />
                            )}
                            {busySlot === slot && (
                              <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[11px] font-bold text-white">
                                جارٍ الرفع…
                              </span>
                            )}
                          </label>
                          <input
                            id={inputId}
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(event) => {
                              const file = event.target.files?.[0] ?? null;
                              event.target.value = '';
                              if (file) void handleProductImage(product.id, file);
                            }}
                          />
                          {thumb && (
                            <button
                              type="button"
                              onClick={() => void handleProductImage(product.id, null)}
                              className="mt-1 flex min-h-11 w-16 items-center justify-center text-xs font-bold text-[#5A5E68] transition hover:text-[#F97316] dark:text-white/60"
                            >
                              استرجاع الأصلية
                            </button>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <input
                            className={inputClass}
                            value={product.title}
                            onChange={(e) => updateProduct(product.id, { title: e.target.value })}
                            placeholder={`اسم المنتج ${index + 1}`}
                            aria-label={`اسم المنتج ${index + 1}`}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              className={inputClass}
                              value={product.price || ''}
                              onChange={(e) =>
                                updateProduct(product.id, {
                                  price: Number(e.target.value.replace(/[^\d.]/g, '')) || 0,
                                })
                              }
                              placeholder="السعر"
                              aria-label={`سعر المنتج ${index + 1}`}
                              inputMode="decimal"
                              dir="ltr"
                            />
                            <input
                              className={inputClass}
                              value={product.compareAt || ''}
                              onChange={(e) =>
                                updateProduct(product.id, {
                                  compareAt:
                                    Number(e.target.value.replace(/[^\d.]/g, '')) || undefined,
                                })
                              }
                              placeholder="السعر قبل الخصم"
                              aria-label={`السعر قبل الخصم للمنتج ${index + 1}`}
                              inputMode="decimal"
                              dir="ltr"
                            />
                          </div>
                          <input
                            className={inputClass}
                            value={product.category ?? ''}
                            onChange={(e) => updateProduct(product.id, { category: e.target.value })}
                            placeholder="التصنيف"
                            aria-label={`تصنيف المنتج ${index + 1}`}
                            list={`${uid}-category-list`}
                          />
                          <input
                            className={inputClass}
                            value={product.description ?? ''}
                            onChange={(e) =>
                              updateProduct(product.id, { description: e.target.value })
                            }
                            placeholder="وصف قصير (اختياري)"
                            aria-label={`وصف المنتج ${index + 1}`}
                          />
                        </div>
                        <button
                          type="button"
                          aria-label={`حذف المنتج ${index + 1}`}
                          onClick={() => removeProduct(product.id)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/10 text-[#5A5E68] transition hover:border-red-500 hover:text-red-600 dark:border-white/15 dark:text-white/60"
                        >
                          <Trash size={18} aria-hidden />
                        </button>
                      </div>
                      {errors[slot] && (
                        <p role="alert" className={errorClass}>
                          {errors[slot]}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              <datalist id={`${uid}-category-list`}>
                {draft.categories.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
              <button
                type="button"
                disabled={draft.products.length >= MAX_PRODUCTS}
                onClick={() =>
                  set('products', [
                    ...draft.products,
                    { id: newProductId(), title: '', price: 0, category: '', description: '' },
                  ])
                }
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-black/25 text-sm font-bold text-[#141517] transition enabled:hover:border-[#F97316] enabled:hover:text-[#F97316] disabled:opacity-40 dark:border-white/25 dark:text-white"
              >
                <Plus size={16} aria-hidden />
                إضافة منتج
                {draft.products.length >= MAX_PRODUCTS && ` (وصلت للحد الأقصى ${MAX_PRODUCTS})`}
              </button>
              <p className={hintClass}>
                {draft.productMergeMode === 'only_mine'
                  ? 'القوالب هتعرض منتجاتك بس.'
                  : 'منتجاتك هتظهر في أول القوالب، وباقي منتجات القالب التجريبية تكمل الشكل.'}
              </p>
            </div>
          </div>
        )}

        {tab === 'contact' && (
          <div role="tabpanel" className="space-y-5">
            <div>
              <label htmlFor={`${uid}-whatsapp`} className={labelClass}>
                رقم واتساب
              </label>
              <input
                id={`${uid}-whatsapp`}
                className={inputClass}
                value={draft.whatsapp}
                onChange={(e) => set('whatsapp', e.target.value)}
                placeholder="01xxxxxxxxx"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
              />
              {draft.whatsapp.trim() && (
                <p className={hintClass}>
                  الرقم زي ما هيظهر: <bdi>{draft.whatsapp.trim()}</bdi>
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-contactEmail`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={16} aria-hidden />
                  الإيميل
                </span>
              </label>
              <input
                id={`${uid}-contactEmail`}
                className={inputClass}
                value={draft.contactEmail}
                onChange={(e) => set('contactEmail', e.target.value)}
                placeholder="store@example.com"
                type="email"
                inputMode="email"
                autoComplete="email"
                dir="ltr"
              />
              {errors.contactEmail && (
                <p role="alert" className={errorClass}>
                  {errors.contactEmail}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-announcement`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Megaphone size={16} aria-hidden />
                  شريط الإعلان
                </span>
              </label>
              <input
                id={`${uid}-announcement`}
                className={inputClass}
                value={draft.announcement}
                onChange={(e) => set('announcement', e.target.value)}
                placeholder="مثال: شحن مجاني داخل القاهرة هذا الأسبوع"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-location`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={16} aria-hidden />
                  العنوان / الموقع
                </span>
              </label>
              <input
                id={`${uid}-location`}
                className={inputClass}
                value={draft.location}
                onChange={(e) => set('location', e.target.value)}
                placeholder="مثال: مدينة نصر، القاهرة"
                autoComplete="street-address"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-hours`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={16} aria-hidden />
                  مواعيد العمل
                </span>
              </label>
              <input
                id={`${uid}-hours`}
                className={inputClass}
                value={draft.hours}
                onChange={(e) => set('hours', e.target.value)}
                placeholder="مثال: يوميًا من 10 صباحًا لـ 11 مساءً"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-instagram`} className={labelClass}>
                <span className="inline-flex items-center gap-1.5">
                  <AtSign size={16} aria-hidden />
                  إنستجرام
                </span>
              </label>
              <input
                id={`${uid}-instagram`}
                className={inputClass}
                value={draft.instagram}
                onChange={(e) => set('instagram', e.target.value)}
                placeholder="@yourstore"
                dir="ltr"
                autoComplete="off"
              />
              {errors.instagram ? (
                <p role="alert" className={errorClass}>
                  {errors.instagram}
                </p>
              ) : (
                <p className={hintClass}>اكتب اسم الحساب (@yourstore) أو رابط إنستجرام كامل.</p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-facebook`} className={labelClass}>
                فيسبوك
              </label>
              <input
                id={`${uid}-facebook`}
                className={inputClass}
                value={draft.facebook}
                onChange={(e) => set('facebook', e.target.value)}
                placeholder="facebook.com/yourstore"
                dir="ltr"
                autoComplete="off"
              />
              {errors.facebook ? (
                <p role="alert" className={errorClass}>
                  {errors.facebook}
                </p>
              ) : (
                <p className={hintClass}>اكتب اسم الصفحة أو رابط فيسبوك كامل.</p>
              )}
            </div>
            <div>
              <label htmlFor={`${uid}-tiktok`} className={labelClass}>
                تيك توك
              </label>
              <input
                id={`${uid}-tiktok`}
                className={inputClass}
                value={draft.tiktok}
                onChange={(e) => set('tiktok', e.target.value)}
                placeholder="@yourstore"
                dir="ltr"
                autoComplete="off"
              />
              {errors.tiktok ? (
                <p role="alert" className={errorClass}>
                  {errors.tiktok}
                </p>
              ) : (
                <p className={hintClass}>اكتب اسم الحساب (@yourstore) أو رابط تيك توك كامل.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sticky footer */}
      <div className="shrink-0 border-t border-black/10 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 dark:border-white/12 dark:bg-[#141517] sm:px-6">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-[#5A5E68] dark:text-white/60" aria-live="polite">
            {filledLocal > 0 ? `${filledLocal} عنصر مُدخل` : 'لسه مدخلتش أي بيانات'}
          </p>
          {confirmClear ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-red-600 dark:text-red-400">
                هيتمسح {clearCounts.products} منتج و{clearCounts.images} صورة وكل البيانات؟
              </span>
              <button
                type="button"
                onClick={clearEverything}
                className="inline-flex min-h-11 items-center rounded-full bg-red-600 px-3.5 text-sm font-bold text-white transition hover:bg-red-700"
              >
                أيوه، مسح الكل
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="inline-flex min-h-11 items-center rounded-full border border-black/15 px-3.5 text-sm font-bold dark:border-white/20"
              >
                إلغاء
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() =>
                filledLocal > 2 || clearCounts.products > 0 || clearCounts.images > 0
                  ? setConfirmClear(true)
                  : clearEverything()
              }
              disabled={filledLocal === 0}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-[#5A5E68] transition enabled:hover:text-red-600 disabled:opacity-40 dark:text-white/60"
            >
              <Eraser size={16} aria-hidden />
              مسح الكل
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={apply}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#F97316] px-5 text-base font-black text-white shadow-lg shadow-[#F97316]/25 transition hover:bg-[#EA580C] active:scale-[0.99]"
        >
          <Check size={20} aria-hidden />
          تطبيق على الـ{templateCount} قالب الآن
        </button>
      </div>
    </AccessibleModal>
  );
};

export default GlobalBrandPreviewModal;
