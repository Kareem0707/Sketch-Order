// RichTextHighlightEditor (Module 4 — inline word/phrase styler).
//
// Studio section «تلوين وتخصيص خط كلمات محددة»: the merchant taps a
// word from the headline text they actually see — the store name
// (hero-title slots) or the tagline (hero subtitle / tagline-title
// slots) — or types a free phrase, picks a colour / font override /
// italic / weight, and applies. Rules land in
// config.textHighlights, so the Studio preview re-renders in the
// same tick (0ms, plain state) and the rules travel
// Studio -> order -> approval -> live store inside store_config.
// Active rules show as removable pills. 'storyTitle' / 'heroSubtitle'
// are not offered: no story headline exists in the generic
// storefront, and heroSubtitle is the tagline string itself (see
// TextHighlightRule in types/index.ts).
import { useMemo, useState } from 'react';
import { Check, Italic, Type, X } from 'lucide-react';
import type { TextHighlightRule } from '../../types';
import { StyledRichHeadline, rulesForFields } from '../storefront/StyledRichHeadline';
import { playClick } from '../../utils/soundEffects';
import { useLanguage } from '../../i18n';

type EditorTarget = 'heroTitle' | 'tagline';

const SWATCHES = [
  '#E63926', '#22A047', '#F97316', '#D4AF37',
  '#38BDF8', '#A855F7', '#FFFFFF', '#141517',
] as const;

const FONT_CHOICES: { id: string; label: string; labelEn: string; family?: string }[] = [
  { id: 'inherit', label: 'نفس خط المتجر', labelEn: 'Store font' },
  { id: 'editorial', label: 'تحريري Amiri / Playfair', labelEn: 'Editorial Amiri / Playfair', family: "'Amiri', 'Playfair Display', serif" },
  { id: 'geometric', label: 'هندسي IBM Plex', labelEn: 'Geometric IBM Plex', family: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" },
  { id: 'cairo-black', label: 'Cairo Black', labelEn: 'Cairo Black', family: "'Cairo', sans-serif" },
];

const WEIGHT_CHOICES: { id: NonNullable<TextHighlightRule['weight']>; label: string; labelEn: string }[] = [
  { id: 'normal', label: 'عادي', labelEn: 'Normal' },
  { id: 'bold', label: 'عريض', labelEn: 'Bold' },
  { id: 'black', label: 'أسود', labelEn: 'Black' },
];

const MAX_RULES = 24;

const TARGET_LABEL: Record<TextHighlightRule['targetField'], string> = {
  heroTitle: 'اسم المتجر',
  tagline: 'الشعار',
  heroSubtitle: 'الشعار',
  storyTitle: 'القصة',
};
const TARGET_LABEL_EN: Record<TextHighlightRule['targetField'], string> = {
  heroTitle: 'Store name',
  tagline: 'Tagline',
  heroSubtitle: 'Tagline',
  storyTitle: 'Story',
};

export function RichTextHighlightEditor({
  storeName,
  tagline,
  rules,
  onChange,
}: {
  storeName: string;
  tagline: string;
  rules: TextHighlightRule[] | undefined;
  onChange: (next: TextHighlightRule[]) => void;
}) {
  const { lang } = useLanguage();
  const en = lang === 'en';
  const [target, setTarget] = useState<EditorTarget>('tagline');
  const [phrase, setPhrase] = useState('');
  const [colorHex, setColorHex] = useState<string>('#E63926');
  const [fontId, setFontId] = useState('inherit');
  const [italic, setItalic] = useState(false);
  const [weight, setWeight] = useState<NonNullable<TextHighlightRule['weight']>>('black');

  const active = rules ?? [];
  const targetText = target === 'heroTitle' ? storeName : tagline;
  const words = useMemo(() => {
    const seen = new Set<string>();
    return targetText
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w && !seen.has(w) && (seen.add(w), true));
  }, [targetText]);

  const trimmed = phrase.trim();
  const phraseFound = trimmed.length > 0 && targetText.includes(trimmed);
  const atCap = active.length >= MAX_RULES
    && !active.some((r) => r.targetField === target && r.phrase === trimmed);

  const pendingRule: TextHighlightRule = {
    id: '__pending__',
    targetField: target,
    phrase: trimmed,
    colorHex,
    fontFamily: FONT_CHOICES.find((f) => f.id === fontId)?.family,
    italic: italic || undefined,
    weight,
  };

  const apply = () => {
    if (!phraseFound || atCap) return;
    playClick();
    const rule: TextHighlightRule = {
      ...pendingRule,
      id: `hl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    };
    // Re-applying the same phrase on the same target restyles it in
    // place instead of stacking a duplicate the renderer would
    // shadow anyway.
    const rest = active.filter(
      (r) => !(r.targetField === target && r.phrase === trimmed),
    );
    onChange([...rest, rule]);
  };

  const remove = (id: string) => {
    playClick();
    onChange(active.filter((r) => r.id !== id));
  };

  const pickFont = (id: string) => {
    playClick();
    setFontId(id);
    // «Cairo Black» means the black weight too — set it so the label
    // is honest; the merchant can still change the weight after.
    if (id === 'cairo-black') setWeight('black');
  };

  const chipCls = (on: boolean) =>
    `inline-flex min-h-11 max-w-full items-center truncate rounded-full border-2 px-2.5 py-1 text-xs font-black transition-all ${
      on ? 'border-[#D9722B] bg-[#D9722B]/10 text-[#C2410C]' : 'border-black/40 hover:border-black'
    }`;

  return (
    <div className="mt-3 space-y-3 rounded-xl border-2 border-black/15 px-3 py-3">
      <span className="flex items-center gap-2 text-xs font-black">
        <Type className="w-4 h-4" />
        {en ? 'Colour and style specific words' : 'تلوين وتخصيص خط كلمات محددة'}
      </span>
      <p className="text-[11px] font-bold opacity-60 leading-relaxed">
        {en ? 'Pick a word from your store name or tagline and colour or restyle it — it shows in the preview instantly and reaches your store after purchase.' : 'اختار كلمة من اسم المتجر أو الشعار ولوّنها أو غيّر خطها — هتظهر في المعاينة فوراً وتوصل لمتجرك بعد الشراء.'}
      </p>

      {/* Which headline text the rule targets. */}
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={en ? 'Target text' : 'النص المستهدف'}>
        {(
          [
            { id: 'tagline' as EditorTarget, label: en ? 'Tagline' : 'الشعار' },
            { id: 'heroTitle' as EditorTarget, label: en ? 'Store name' : 'اسم المتجر' },
          ]
        ).map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={target === id}
            onClick={() => { playClick(); setTarget(id); setPhrase(''); }}
            className={`px-3 py-2 rounded-xl border-2 text-xs font-black transition-all ${
              target === id
                ? 'border-[#D9722B] bg-[#D9722B]/10 text-[#C2410C]'
                : 'border-black/40 hover:border-black'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tappable words of the current text. */}
      {words.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" aria-label={en ? 'Words in the text' : 'كلمات النص'}>
          {words.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={trimmed === w}
              onClick={() => { playClick(); setPhrase(w); }}
              className={chipCls(trimmed === w)}
            >
              <bdi dir="auto">{w}</bdi>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[11px] font-bold opacity-60">{en ? `Write the ${target === 'heroTitle' ? 'store name' : 'tagline'} first in the Identity section.` : `اكتب ${target === 'heroTitle' ? 'اسم المتجر' : 'الشعار'} الأول من قسم الهوية.`}</p>
      )}

      {/* Free phrase (multi-word allowed). */}
      <input
        value={phrase}
        onChange={(e) => setPhrase(e.target.value)}
        placeholder={en ? 'Or type a phrase yourself…' : 'أو اكتب عبارة بنفسك…'}
        aria-label={en ? 'Free phrase' : 'عبارة حرة'}
        className="w-full min-w-0 rounded-xl border-2 border-black/40 bg-transparent px-3 py-2 text-xs font-black outline-none focus:border-[#D9722B]"
      />
      {trimmed.length > 0 && !phraseFound && (
        <p className="text-[11px] font-bold text-red-500 leading-relaxed">
          {en ? `That phrase is not in the current ${target === 'heroTitle' ? 'store name' : 'tagline'} — it must match the text exactly.` : `العبارة دي مش موجودة في ${target === 'heroTitle' ? 'اسم المتجر' : 'الشعار'} الحالي — لازم تطابق النص بالحرف.`}
        </p>
      )}

      {/* Colour: swatches + native picker. */}
      <div>
        <span className="block text-xs font-black mb-1">{en ? 'Colour' : 'اللون'}</span>
        <div className="flex flex-wrap items-center gap-2">
          {SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              title={hex}
              aria-label={`${en ? 'Colour' : 'لون'} ${hex}`}
              aria-pressed={colorHex === hex}
              onClick={() => { playClick(); setColorHex(hex); }}
              className={`w-9 h-9 rounded-xl border-2 transition-all ${
                colorHex === hex
                  ? 'border-black scale-110 ring-2 ring-[#D9722B]'
                  : 'border-black/40 hover:border-black'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
          <label className="relative w-9 h-9 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 border-dashed border-black/40" title={en ? 'Custom colour' : 'لون مخصص'}>
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(colorHex) ? colorHex : '#E63926'}
              onChange={(e) => setColorHex(e.target.value.toUpperCase())}
              aria-label={en ? 'Custom colour' : 'لون مخصص'}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <span className="flex h-full w-full items-center justify-center text-sm font-black" style={{ color: colorHex }}>+</span>
          </label>
          <span dir="ltr" className="text-[11px] font-black opacity-70">{colorHex}</span>
        </div>
      </div>

      {/* Font override. */}
      <div>
        <span className="block text-xs font-black mb-1">{en ? 'Word font' : 'خط الكلمة'}</span>
        <div className="grid grid-cols-2 gap-2">
          {FONT_CHOICES.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={fontId === f.id}
              onClick={() => pickFont(f.id)}
              className={`min-w-0 truncate px-2 py-2 rounded-xl border-2 text-[11px] font-black transition-all ${
                fontId === f.id
                  ? 'border-[#D9722B] bg-[#D9722B]/10 text-[#C2410C]'
                  : 'border-black/40 hover:border-black'
              }`}
              style={f.family ? { fontFamily: f.family } : undefined}
            >
              {en ? f.labelEn : f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Weight + italic. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5" role="group" aria-label={en ? 'Font weight' : 'سمك الخط'}>
          {WEIGHT_CHOICES.map((w) => (
            <button
              key={w.id}
              type="button"
              aria-pressed={weight === w.id}
              onClick={() => { playClick(); setWeight(w.id); }}
              className={chipCls(weight === w.id)}
              style={{ fontWeight: w.id === 'normal' ? 400 : w.id === 'bold' ? 700 : 900 }}
            >
              {en ? w.labelEn : w.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={italic}
          onClick={() => { playClick(); setItalic((v) => !v); }}
          className={`${chipCls(italic)} inline-flex items-center gap-1`}
        >
          <Italic className="w-3.5 h-3.5" />
          {en ? 'Italic' : 'مائل'}
        </button>
      </div>

      {/* Live mini-preview of the pending rule over the real text. */}
      {targetText.trim() && (
        <p className="rounded-xl bg-black/5 px-3 py-2 text-sm font-black leading-relaxed break-words">
          <StyledRichHeadline
            text={targetText}
            rules={[
              ...rulesForFields(active, [target, ...(target === 'tagline' ? ['heroSubtitle' as const] : [])])
                .filter((r) => r.phrase !== trimmed),
              ...(phraseFound ? [pendingRule] : []),
            ]}
          />
        </p>
      )}

      <button
        type="button"
        disabled={!phraseFound || atCap}
        onClick={apply}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C2410C] px-3 py-2.5 text-xs font-black text-white transition-all enabled:active:scale-95 disabled:opacity-40"
      >
        <Check className="w-4 h-4" />
        {en ? 'Apply to the word' : 'تطبيق على الكلمة'}
      </button>
      {atCap && (
        <p className="text-[11px] font-bold text-red-500">{en ? `You reached the maximum (${MAX_RULES} rules) — remove one first.` : `وصلت للحد الأقصى (${MAX_RULES} قاعدة) — امسح واحدة الأول.`}</p>
      )}

      {/* Active rules as removable pills. */}
      {active.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label={en ? 'Active rules' : 'القواعد المفعّلة'}>
          {active.map((r) => (
            <span
              key={r.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border-2 border-black/15 py-1 ps-2.5 pe-1 text-[11px] font-black"
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full border border-black/30"
                style={{ backgroundColor: r.colorHex }}
              />
              <bdi dir="auto" className="truncate" style={{ color: r.colorHex, fontFamily: r.fontFamily, fontStyle: r.italic ? 'italic' : undefined }}>
                {r.phrase}
              </bdi>
              <span className="shrink-0 opacity-50">{en ? TARGET_LABEL_EN[r.targetField] : TARGET_LABEL[r.targetField]}</span>
              <button
                type="button"
                aria-label={`${en ? 'Delete rule' : 'حذف قاعدة'} ${r.phrase}`}
                onClick={() => remove(r.id)}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-black/10 transition-colors hover:bg-red-500 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default RichTextHighlightEditor;
