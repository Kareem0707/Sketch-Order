// Sketch Order — Vision tools (2026-12-19): three image-first AI
// helpers for Studio / Brand Preview, standalone and lazy-friendly.
//   1. Logo DNA      — upload a logo, get palette/accent/font/tone,
//                      apply through onApplyLogoDna (chip button).
//   2. Photo product — upload a product photo, get an editable draft,
//                      fill the editor through onFillProduct.
//   3. Inspiration   — brief (+ optional photo) -> top 5 directions,
//                      pick through onPickInspiration.
// Images are compressed client-side to <=800px WebP before upload
// (lib/aiClient). Prices are never invented here: a suggested price
// arrives editable and labelled for review; an absent price stays
// blank for the merchant to set.

import React, { useId, useRef, useState } from 'react';
import { ImagePlus, Lightbulb, Palette, ScanSearch } from 'lucide-react';
import {
  AI_VISION_TIMEOUT_MS,
  aiErrorMessageAr,
  asRecord,
  compressImageForAi,
  pickNumber,
  pickRecordArray,
  pickString,
  pickStringArray,
  postAiJson,
  type AiCompressedImage,
} from '../../lib/aiClient';
import { safeImageUrl } from '../../utils/safe-url';
import { useLanguage } from '../../i18n';
import {
  AI_FONT,
  AiCopyButton,
  AiSpinner,
  AiStatus,
  aiCardCls,
  aiGhostBtnCls,
  aiHintCls,
  aiInputCls,
  aiLabelCls,
  aiPrimaryBtnCls,
  aiRootCls,
  aiTabCls,
  useAiTurnstileGate,
} from './aiShared';

export interface LogoDna {
  accentColor: string | null;
  secondaryColor: string | null;
  palette: string[];
  fontFamily: string | null;
  toneAr: string | null;
  taglineAr: string | null;
  summaryAr: string | null;
}

export interface VisionProductDraft {
  name: string;
  /** Null = the model gave no price; the merchant sets it. */
  price: number | null;
  category: string;
  description: string;
  tag: string;
  sizes: string[];
  features: string[];
}

export interface InspirationItem {
  id: string;
  titleAr: string;
  reasonAr: string;
  templateId: string | null;
  imageUrl: string | null;
  accentColor: string | null;
}

export interface VisionToolsProps {
  endpoint?: string;
  authToken?: string | null;
  turnstileToken?: string | null;
  storeName?: string;
  niche?: string;
  categories?: readonly string[];
  disabled?: boolean;
  /** Apply the extracted logo identity (accent/font/tagline...). */
  onApplyLogoDna?: (dna: LogoDna, image: AiCompressedImage) => void;
  /** Fill the product editor; image.dataUrl is the compressed photo. */
  onFillProduct?: (draft: VisionProductDraft, image: AiCompressedImage) => void;
  onPickInspiration?: (item: InspirationItem) => void;
  onError?: (messageAr: string) => void;
}

type VisionTab = 'logo' | 'product' | 'inspiration';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const cleanHex = (value: string | null): string | null =>
  value && HEX_RE.test(value.trim()) ? value.trim().toUpperCase() : null;

function ImagePicker({
  label,
  hint,
  image,
  busy,
  disabled,
  onPick,
}: {
  label: string;
  hint: string;
  image: AiCompressedImage | null;
  busy: boolean;
  disabled?: boolean;
  onPick: (file: File) => void;
}) {
  const { lang } = useLanguage();
  const en = lang === 'en';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const id = useId();
  return (
    <div>
      <span className={aiLabelCls} id={id}>{label}</span>
      <button
        type="button"
        disabled={disabled || busy}
        aria-describedby={`${id}-hint`}
        onClick={() => inputRef.current?.click()}
        className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-dashed border-[#D9722B]/60 bg-orange-50/60 px-3 py-2.5 text-start transition-colors hover:bg-orange-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] disabled:opacity-50 dark:bg-[#2A1D12]/60 dark:hover:bg-[#2A1D12]"
      >
        {image ? (
          <img src={safeImageUrl(image.dataUrl) || undefined} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-[#E6E3DC] object-cover dark:border-white/15" />
        ) : (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white text-[#C2410C] dark:bg-white/10" aria-hidden="true">
            <ImagePlus size={22} />
          </span>
        )}
        <span className="min-w-0">
          <span className="block text-[14px] font-black text-[#141517] dark:text-white">
            {image ? (en ? 'Change image' : 'غيّر الصورة') : (en ? 'Choose an image' : 'اختار صورة')}
          </span>
          <span id={`${id}-hint`} className={aiHintCls}>{hint}</span>
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onPick(file);
        }}
      />
    </div>
  );
}

export function VisionTools({
  endpoint = '/api/ai/vision-analyze',
  authToken,
  turnstileToken,
  storeName,
  niche,
  categories,
  disabled,
  onApplyLogoDna,
  onFillProduct,
  onPickInspiration,
  onError,
}: VisionToolsProps) {
  const { lang } = useLanguage();
  const en = lang === 'en';
  const aiGate = useAiTurnstileGate(authToken, turnstileToken);
  const [tab, setTab] = useState<VisionTab>('logo');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'info' | 'error' | 'success'>('info');

  const [logoImage, setLogoImage] = useState<AiCompressedImage | null>(null);
  const [logoDna, setLogoDna] = useState<LogoDna | null>(null);

  const [productImage, setProductImage] = useState<AiCompressedImage | null>(null);
  const [productHint, setProductHint] = useState('');
  const [draft, setDraft] = useState<VisionProductDraft | null>(null);
  const [draftPrice, setDraftPrice] = useState('');

  const [brief, setBrief] = useState('');
  const [inspirationImage, setInspirationImage] = useState<AiCompressedImage | null>(null);
  const [inspiration, setInspiration] = useState<InspirationItem[]>([]);

  const fail = (error: unknown) => {
    const message = en ? 'Something went wrong reading that image — try a clearer one.' : aiErrorMessageAr(error);
    setStatus(message);
    setStatusTone('error');
    onError?.(message);
  };

  const compress = async (
    file: File,
    setImage: (image: AiCompressedImage) => void,
  ): Promise<AiCompressedImage | null> => {
    try {
      const image = await compressImageForAi(file);
      setImage(image);
      setStatus(null);
      return image;
    } catch (error) {
      fail(error);
      return null;
    }
  };

  const callVision = async (mode: string, image: AiCompressedImage | null, extra: Record<string, unknown>) => {
    const payload = await postAiJson<Record<string, unknown>>(
      endpoint,
      {
        mode,
        storeName: storeName?.slice(0, 80),
        niche,
        categories: categories?.slice(0, 24),
        ...extra,
        ...(image
          ? { image: { mimeType: image.mimeType, dataBase64: image.base64 } }
          : {}),
      },
      { authToken, turnstileToken: aiGate.token, timeoutMs: AI_VISION_TIMEOUT_MS },
    );
    return asRecord(payload.result ?? payload);
  };
  // Single-use guest token: reset after every analyze attempt.
  const callVisionGated = async (
    mode: string,
    image: AiCompressedImage | null,
    extra: Record<string, unknown>,
  ) => {
    try {
      return await callVision(mode, image, extra);
    } finally {
      aiGate.consume();
    }
  };

  const analyzeLogo = async () => {
    if (!logoImage || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const result = await callVisionGated('logo_dna', logoImage, {});
      const dnaRecord = asRecord(result.dna ?? result);
      const palette = pickStringArray(dnaRecord, ['palette', 'colors'], 6, 7)
        .map((hex) => cleanHex(hex))
        .filter((hex): hex is string => Boolean(hex));
      const dna: LogoDna = {
        accentColor: cleanHex(pickString(dnaRecord, ['accentColor', 'primaryColor'], 7)) ?? palette[0] ?? null,
        secondaryColor: cleanHex(pickString(dnaRecord, ['secondaryColor'], 7)) ?? palette[1] ?? null,
        palette,
        fontFamily: pickString(dnaRecord, ['fontFamily', 'fontSuggestion'], 120),
        toneAr: pickString(dnaRecord, ['toneAr', 'tone'], 200),
        taglineAr: pickString(dnaRecord, ['taglineAr', 'tagline'], 160),
        summaryAr: pickString(dnaRecord, ['summaryAr', 'summary', 'description'], 500),
      };
      if (!dna.accentColor && !dna.summaryAr && !dna.toneAr) {
        throw new Error(en ? 'We could not read the logo identity from that image. Try a clearer logo image.' : 'معرفناش نقرأ هوية الشعار من الصورة دي. جرّب صورة أوضح للشعار نفسه.');
      }
      setLogoDna(dna);
      setStatus(en ? 'Logo identity read. Review the colours and tone, then apply if it fits.' : 'قرينا هوية الشعار. راجع الألوان والنبرة، وطبّقها لو مناسبة.');
      setStatusTone('success');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const analyzeProduct = async () => {
    if (!productImage || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const result = await callVisionGated('photo_to_product', productImage, {
        hint: productHint.trim().slice(0, 300) || undefined,
      });
      const src = asRecord(result.product ?? result);
      const price = pickNumber(src, ['price', 'suggestedPrice']);
      const next: VisionProductDraft = {
        name: pickString(src, ['name', 'title'], 90) ?? '',
        price: price !== null && price >= 0 && price <= 1_000_000 ? price : null,
        category: pickString(src, ['category'], 60) ?? categories?.[0] ?? '',
        description: pickString(src, ['description'], 600) ?? '',
        tag: pickString(src, ['tag'], 40) ?? '',
        sizes: pickStringArray(src, ['sizes'], 12, 24),
        features: pickStringArray(src, ['features'], 8, 160),
      };
      if (!next.name && !next.description) {
        throw new Error(en ? 'We could not extract product data from that image. Try a closer product photo.' : 'معرفناش نطلع بيانات منتج من الصورة دي. جرّب صورة أقرب للمنتج نفسه.');
      }
      setDraft(next);
      setDraftPrice(next.price !== null ? String(next.price) : '');
      setStatus(en ? 'Product draft ready. Edit anything before filling the editor.' : 'جهّزنا مسودة المنتج. عدّل أي حاجة قبل ما تعبّيها في المحرر.');
      setStatusTone('success');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const analyzeInspiration = async () => {
    if (busy || (!brief.trim() && !inspirationImage)) return;
    setBusy(true);
    setStatus(null);
    try {
      const result = await callVisionGated('match_inspiration', inspirationImage, {
        brief: brief.trim().slice(0, 600),
        limit: 5,
      });
      const items = pickRecordArray(result, ['items', 'inspiration', 'recommendations', 'directions'], 5)
        .map((item, index): InspirationItem => ({
          id: pickString(item, ['id', 'templateId'], 80) ?? `inspiration-${index}`,
          titleAr: pickString(item, ['titleAr', 'title', 'name'], 120) ?? (en ? `Direction ${index + 1}` : `اتجاه ${index + 1}`),
          reasonAr: pickString(item, ['reasonAr', 'reason', 'description'], 400) ?? '',
          templateId: pickString(item, ['templateId'], 80),
          imageUrl: safeImageUrl(item.imageUrl ?? item.image) || null,
          accentColor: cleanHex(pickString(item, ['accentColor'], 7)),
        }))
        .slice(0, 5);
      if (!items.length) {
        throw new Error(en ? 'No suggestions ready right now. Describe your business more clearly and try again.' : 'مفيش اقتراحات جاهزة دلوقتي. اكتب وصف أوضح لنشاطك وجرّب تاني.');
      }
      setInspiration(items);
      setStatus(en ? `These are the strongest ${items.length} directions for your business. Pick the one that pulls you.` : `دي أقوى ${items.length} اتجاهات لنشاطك. اختار اللي يشدّك.`);
      setStatusTone('success');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const tabs: { id: VisionTab; label: string; icon: React.ReactNode }[] = [
    { id: 'logo', label: en ? 'Logo identity' : 'هوية الشعار', icon: <Palette size={17} aria-hidden="true" /> },
    { id: 'product', label: en ? 'Photo to product' : 'صورة لمنتج', icon: <ScanSearch size={17} aria-hidden="true" /> },
    { id: 'inspiration', label: en ? 'Inspiration' : 'إلهام', icon: <Lightbulb size={17} aria-hidden="true" /> },
  ];

  return (
    <section dir={en ? 'ltr' : 'rtl'} style={{ fontFamily: AI_FONT }} className={`${aiRootCls} ${aiCardCls}`} aria-label={en ? 'Smart image tools' : 'أدوات الصور الذكية'}>
      <h3 className="text-[16px] font-black">{en ? 'Smart image tools' : 'أدوات الصور الذكية'}</h3>
      <p className={`${aiHintCls} mt-1`}>
        {en ? 'Upload an image and we will read it for you. It is resized in your browser before sending, and nothing applies to your store without your tap.' : 'ارفع صورة وهنقرأها لك. الصورة بتتصغّر في متصفحك قبل ما تتبعت، ومفيش حاجة بتتطبق على متجرك غير بضغطة منك.'}
      </p>
      {aiGate.widget}

      <div className="mt-3 flex gap-1 rounded-2xl border border-[#E6E3DC] p-1 dark:border-white/10" role="tablist" aria-label={en ? 'Image tools' : 'أدوات الصور'}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            disabled={disabled || busy}
            onClick={() => { setTab(item.id); setStatus(null); }}
            className={aiTabCls(tab === item.id)}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {tab === 'logo' ? (
          <>
            <ImagePicker
              label={en ? 'Logo image' : 'صورة الشعار'}
              hint={en ? 'A clear logo on a simple background gives a more accurate colour read.' : 'شعار واضح على خلفية بسيطة بيدّي قراءة أدق للألوان.'}
              image={logoImage}
              busy={busy}
              disabled={disabled}
              onPick={(file) => void compress(file, (image) => { setLogoImage(image); setLogoDna(null); })}
            />
            <button type="button" disabled={disabled || busy || !logoImage || !aiGate.ready} onClick={() => void analyzeLogo()} className={aiPrimaryBtnCls}>
              {en ? 'Read logo identity' : 'اقرأ هوية الشعار'}
            </button>
            {logoDna ? (
              <div className="space-y-3 rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5 dark:border-white/10 dark:bg-white/5">
                {logoDna.palette.length ? (
                  <div className="flex flex-wrap items-center gap-2" aria-label={en ? 'Logo colours' : 'ألوان الشعار'}>
                    {logoDna.palette.map((hex) => (
                      <span key={hex} className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E3DC] bg-white py-1 pe-2.5 ps-1 text-[12px] font-black tabular-nums dark:border-white/15 dark:bg-[#171A21]" dir="ltr">
                        <span className="h-5 w-5 rounded-full border border-black/10" style={{ backgroundColor: hex }} aria-hidden="true" />
                        {hex}
                      </span>
                    ))}
                  </div>
                ) : null}
                {logoDna.summaryAr ? <p className="text-[14px] font-bold leading-relaxed">{logoDna.summaryAr}</p> : null}
                {logoDna.toneAr ? <p className={aiHintCls}>{en ? 'Brand tone' : 'نبرة البراند'}: <bdi dir="auto">{logoDna.toneAr}</bdi></p> : null}
                {logoDna.fontFamily ? <p className={aiHintCls}>{en ? 'Suggested font' : 'خط مقترح'}: <span dir="ltr">{logoDna.fontFamily}</span></p> : null}
                {logoDna.taglineAr ? <p className={aiHintCls}>{en ? 'Suggested short description' : 'وصف مختصر مقترح'}: «<bdi dir="auto">{logoDna.taglineAr}</bdi>»</p> : null}
                <button
                  type="button"
                  disabled={disabled || !onApplyLogoDna || !logoImage}
                  onClick={() => { if (logoImage) onApplyLogoDna?.(logoDna, logoImage); }}
                  className={aiPrimaryBtnCls}
                >
                  {en ? 'Apply logo identity to the store' : 'طبّق هوية الشعار على المتجر'}
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {tab === 'product' ? (
          <>
            <ImagePicker
              label={en ? 'Product image' : 'صورة المنتج'}
              hint={en ? 'One clear photo of the product itself, no people or distracting background.' : 'صورة واحدة واضحة للمنتج نفسه، من غير ناس أو خلفية مشتتة.'}
              image={productImage}
              busy={busy}
              disabled={disabled}
              onPick={(file) => void compress(file, (image) => { setProductImage(image); setDraft(null); })}
            />
            <div>
              <label className={aiLabelCls} htmlFor={`${uid}-vision-product-hint`}>{en ? 'Helpful detail (optional)' : 'معلومة تساعدنا (اختياري)'}</label>
              <input
                id={`${uid}-vision-product-hint`}
                value={productHint}
                onChange={(event) => setProductHint(event.target.value.slice(0, 300))}
                placeholder={en ? 'Example: cotton fabric, sizes M to 2XL' : 'مثال: خامة قطن، مقاسات من M لحد 2XL'}
                disabled={disabled || busy}
                className={aiInputCls}
              />
            </div>
            <button type="button" disabled={disabled || busy || !productImage || !aiGate.ready} onClick={() => void analyzeProduct()} className={aiPrimaryBtnCls}>
              {en ? 'Turn photo into product data' : 'حوّل الصورة لبيانات منتج'}
            </button>
            {draft ? (
              <div className="space-y-3 rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5 dark:border-white/10 dark:bg-white/5">
                <div>
                  <label className={aiLabelCls} htmlFor={`${uid}-vision-draft-name`}>{en ? 'Product name' : 'اسم المنتج'}</label>
                  <input id={`${uid}-vision-draft-name`} value={draft.name} disabled={disabled}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value.slice(0, 90) })} className={aiInputCls} />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={aiLabelCls} htmlFor={`${uid}-vision-draft-price`}>{en ? 'Price in EGP' : 'السعر بالجنيه'}</label>
                    <input id={`${uid}-vision-draft-price`} inputMode="decimal" dir="ltr" value={draftPrice} disabled={disabled}
                      onChange={(event) => setDraftPrice(event.target.value.replace(/[^\d.]/g, '').slice(0, 10))}
                      placeholder={en ? 'Set your price' : 'حط سعرك'} className={`${aiInputCls} text-end tabular-nums`} />
                    <p className={`${aiHintCls} mt-1`}>
                      {draft.price !== null ? (en ? 'Suggested price from the photo — review before filling.' : 'سعر مقترح من الصورة — راجعه قبل التعبئة.') : (en ? 'No suggested price — set your own.' : 'مفيش سعر مقترح، حط سعرك بنفسك.')}
                    </p>
                  </div>
                  <div>
                    <label className={aiLabelCls} htmlFor={`${uid}-vision-draft-category`}>{en ? 'Category' : 'التصنيف'}</label>
                    <input id={`${uid}-vision-draft-category`} value={draft.category} disabled={disabled}
                      onChange={(event) => setDraft({ ...draft, category: event.target.value.slice(0, 60) })} className={aiInputCls} />
                  </div>
                </div>
                <div>
                  <label className={aiLabelCls} htmlFor={`${uid}-vision-draft-desc`}>{en ? 'Description' : 'الوصف'}</label>
                  <textarea id={`${uid}-vision-draft-desc`} rows={3} value={draft.description} disabled={disabled}
                    onChange={(event) => setDraft({ ...draft, description: event.target.value.slice(0, 600) })}
                    className={`${aiInputCls} resize-none`} />
                </div>
                {draft.sizes.length ? <p className={aiHintCls}>{en ? 'Suggested sizes' : 'مقاسات مقترحة'}: {draft.sizes.join(en ? ', ' : '، ')}</p> : null}
                {draft.features.length ? (
                  <ul className="list-inside list-disc space-y-1 text-[13px] font-bold leading-relaxed">
                    {draft.features.map((feature) => <li key={feature}>{feature}</li>)}
                  </ul>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={disabled || !onFillProduct || !productImage || !draft.name.trim()}
                    onClick={() => {
                      if (!productImage) return;
                      const parsed = draftPrice.trim() ? Number(draftPrice) : NaN;
                      onFillProduct?.(
                        { ...draft, price: Number.isFinite(parsed) && parsed >= 0 ? parsed : null },
                        productImage,
                      );
                    }}
                    className={aiPrimaryBtnCls}
                  >
                    {en ? 'Fill this data into the product editor' : 'عبّي البيانات دي في محرر المنتج'}
                  </button>
                  <AiCopyButton text={[draft.name, draft.description].filter(Boolean).join('\n')} label={en ? 'Copy name and description' : 'انسخ الاسم والوصف'} />
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {tab === 'inspiration' ? (
          <>
            <div>
              <label className={aiLabelCls} htmlFor={`${uid}-vision-brief`}>{en ? 'Your business and the taste you like' : 'نشاطك والذوق اللي عاجبك'}</label>
              <textarea
                id={`${uid}-vision-brief`}
                rows={3}
                value={brief}
                disabled={disabled || busy}
                onChange={(event) => setBrief(event.target.value.slice(0, 600))}
                placeholder={en ? 'Example: youthful hoodie brand, dark bold taste, sells on Instagram' : 'مثال: براند هوديز شبابي، ذوق غامق وجريء، بيبيع على إنستجرام'}
                className={`${aiInputCls} resize-none`}
              />
            </div>
            <ImagePicker
              label={en ? 'Inspiration image (optional)' : 'صورة ملهمة (اختياري)'}
              hint={en ? 'A screenshot of a style you like, or a photo of your work.' : 'سكرين شوت لستايل عاجبك أو صورة من شغلك.'}
              image={inspirationImage}
              busy={busy}
              disabled={disabled}
              onPick={(file) => void compress(file, setInspirationImage)}
            />
            <button type="button" disabled={disabled || busy || (!brief.trim() && !inspirationImage) || !aiGate.ready} onClick={() => void analyzeInspiration()} className={aiPrimaryBtnCls}>
              {en ? 'Get the top 5 directions' : 'هات أقوى 5 اتجاهات'}
            </button>
            {inspiration.length ? (
              <ol className="space-y-2.5">
                {inspiration.map((item, index) => (
                  <li key={item.id} className="flex min-w-0 gap-3 rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-3 dark:border-white/10 dark:bg-white/5">
                    {item.imageUrl ? (
                      <img src={safeImageUrl(item.imageUrl) || undefined} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl text-[18px] font-black text-white"
                        style={{ backgroundColor: item.accentColor ?? '#141517' }} aria-hidden="true">
                        {index + 1}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[14px] font-black">{item.titleAr}</span>
                      {item.reasonAr ? <span className={`${aiHintCls} mt-0.5 block`}>{item.reasonAr}</span> : null}
                      <button type="button" disabled={disabled || !onPickInspiration}
                        onClick={() => onPickInspiration?.(item)} className={`${aiGhostBtnCls} mt-2`}>
                        {en ? 'Choose this direction' : 'اختار الاتجاه ده'}
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
          </>
        ) : null}

        {busy ? <AiSpinner label={en ? 'Reading the image and preparing suggestions…' : 'بنقرأ الصورة ونجهّز الاقتراح…'} /> : null}
        <AiStatus message={status} tone={statusTone} />
      </div>
    </section>
  );
}

export default VisionTools;
