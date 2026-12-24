// CopyTextsPanel — Studio «النصوص» (merchant text editability,
// 2026-12-18). Visible for EVERY template, Special included: copy
// is content, layout stays locked. Fields come from the generated
// registry (scripts/generate-copy-fields.mjs), dynamic-imported
// only when this panel mounts (Panel renders children only while
// open) so the registry never enters home/templates/store/entry
// bundles. Each field edits config.copyOverrides[exactDefault];
// empty input = reset to default. Store name/tagline/products/
// categories stay in their primary editors — exact matches with
// the current name/tagline are hidden here to avoid duplicates.
import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { useLanguage } from '../../i18n';
import {
  COPY_OVERRIDE_MAX_ENTRIES,
  COPY_OVERRIDE_MAX_VALUE_LENGTH,
} from '../../../config/copy-overrides';

type Registry = typeof import('./copyFieldRegistry');

const PAGE = 120;
const ARABIC = /[\u0600-\u06FF]/;

type LangFilter = 'all' | 'ar' | 'en' | 'edited';

export const CopyTextsPanel: React.FC<{
  templateId: string;
  overrides: Record<string, string> | undefined;
  onChange: (next: Record<string, string>) => void;
  /** Current store name/tagline — hidden here (identity panel). */
  excludeKeys: readonly string[];
  dark: boolean;
}> = ({ templateId, overrides, onChange, excludeKeys, dark }) => {
  const { lang: uiLang } = useLanguage();
  const en = uiLang === 'en';
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const [lang, setLang] = useState<LangFilter>('all');
  const [shown, setShown] = useState(PAGE);
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import('./copyFieldRegistry')
      .then((mod) => {
        if (!cancelled) setRegistry(mod);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setShown(PAGE);
  }, [query, lang, templateId]);

  const groups = useMemo(() => {
    if (!registry) return [];
    const kind = registry.TEMPLATE_COPY_KIND[templateId] ?? 'generic';
    const excluded = new Set(excludeKeys.map((k) => k.trim()).filter(Boolean));
    const own = (registry.TEMPLATE_COPY[templateId] ?? []).filter(
      (f) => !excluded.has(f),
    );
    const ownSet = new Set(own);
    const common = (
      kind === 'special'
        ? registry.COMMON_SPECIAL_COPY
        : registry.COMMON_GENERIC_COPY
    ).filter((f) => !excluded.has(f) && !ownSet.has(f));
    const SYSTEM = /إتمام|الدفع عند|ابحث|محافظة|السلة|الطلب|حقوق|©|ص -|م -|ساعة/;
    const essential = own
      .filter((f) => ARABIC.test(f) && f.length >= 8 && f.length <= 70 && !SYSTEM.test(f))
      .slice(0, 8);
    const essentialSet = new Set(essential);
    return [
      { id: 'essential', title: en ? 'Essential texts' : 'النصوص الأساسية', fields: essential },
      {
        id: 'own',
        title:
          en
            ? 'Template texts'
            : kind === 'special'
              ? 'نصوص القالب الخاص'
              : kind === 'paradigm'
                ? 'نصوص القالب'
                : 'نصوص القالب والأقسام',
        fields: own.filter((f) => !essentialSet.has(f)),
      },
      {
        id: 'common',
        title:
          en
            ? 'Cart, order and store texts'
            : kind === 'special'
              ? 'نصوص السلة والطلب'
              : 'نصوص المتجر العامة (سلة، طلب، فوتر…)',
        fields: common,
      },
    ].filter((g) => g.fields.length > 0);
  }, [registry, templateId, excludeKeys, en]);

  const editedCount = overrides ? Object.keys(overrides).length : 0;
  const totalCount = groups.reduce((n, g) => n + g.fields.length, 0);

  const matches = (field: string) => {
    if (lang === 'ar' && !ARABIC.test(field)) return false;
    if (lang === 'en' && ARABIC.test(field)) return false;
    if (lang === 'edited' && !overrides?.[field]) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      field.toLowerCase().includes(q) ||
      (overrides?.[field] ?? '').toLowerCase().includes(q)
    );
  };

  const setField = (field: string, value: string) => {
    const next = { ...(overrides ?? {}) };
    if (!value.trim() || value === field) {
      delete next[field];
    } else {
      if (
        !next[field] &&
        Object.keys(next).length >= COPY_OVERRIDE_MAX_ENTRIES
      ) {
        return;
      }
      next[field] = value.slice(0, COPY_OVERRIDE_MAX_VALUE_LENGTH);
    }
    onChange(next);
  };

  const inputCls = `w-full min-w-0 rounded-xl border-2 px-3 py-2 text-sm font-bold focus:outline-none focus:border-[#D9722B] ${
    dark
      ? 'border-zinc-600 bg-zinc-800 text-white placeholder:text-zinc-500'
      : 'border-black/60 bg-white text-[#0F0F0F] placeholder:text-zinc-400'
  }`;
  const chipCls = (active: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center rounded-full border-2 px-3 py-1 text-[11px] font-black transition-colors ${
      active
        ? 'border-[#D9722B] bg-[#C2410C] text-white'
        : dark
          ? 'border-zinc-600 text-zinc-200'
          : 'border-black/30 text-zinc-700'
    }`;

  if (loadError) {
    return (
      <p className="text-xs font-bold leading-relaxed text-red-500">
        {en ? 'Could not load the text list — refresh and try again.' : 'تعذّر تحميل قائمة النصوص — حدّث الصفحة وحاول تاني.'}
      </p>
    );
  }
  if (!registry) {
    return (
      <p className="py-3 text-center text-xs font-black opacity-60">
        {en ? 'Loading texts…' : 'جاري تحميل النصوص…'}
      </p>
    );
  }

  let budget = shown;
  let hiddenMatches = 0;

  return (
    <div className="min-w-0 space-y-3">
      <p className="text-[11px] font-bold leading-relaxed opacity-70">
        {en
          ? 'Edit every visible store text here — Arabic and English, including section titles, specs and cart/order buttons. Leave a field empty to restore the original. Store name, tagline and products are edited in their own sections. The labels below are your demo/merchant content.'
          : 'كل نص ظاهر في متجرك تقدر تعدّله من هنا — عربي وإنجليزي، بما فيه عناوين الأقسام والمواصفات وأزرار السلة والطلب. سيب الخانة فاضية عشان يرجع النص الأصلي. اسم المتجر والوصف والمنتجات بيتعدلوا من أقسامهم الأساسية.'}
      </p>
      <div className="flex items-center gap-2">
        <span className="shrink-0 rounded-full bg-[#D9722B]/15 px-2.5 py-1 text-[11px] font-black text-[#C2410C]">
          {en ? 'Edited' : 'معدّلة'} {editedCount} {en ? 'of' : 'من'} {totalCount}
        </span>
        {editedCount > 0 && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="flex shrink-0 items-center gap-1 rounded-full border-2 border-black/30 px-2.5 py-1 text-[11px] font-black text-red-500"
          >
            <RotateCcw className="h-3 w-3" />
            {en ? 'Reset all' : 'إعادة الكل للأصلي'}
          </button>
        )}
      </div>
      <label className="relative block">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={en ? 'Search any word visible in the preview…' : 'ابحث عن أي كلمة ظاهرة في المعاينة…'}
          className={`${inputCls} ps-9`}
        />
      </label>
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        <button type="button" className={chipCls(lang === 'all')} onClick={() => setLang('all')}>
          {en ? 'All' : 'الكل'}
        </button>
        <button type="button" className={chipCls(lang === 'ar')} onClick={() => setLang('ar')}>
          {en ? 'Arabic' : 'عربي'}
        </button>
        <button type="button" className={chipCls(lang === 'en')} onClick={() => setLang('en')}>
          English
        </button>
        <button type="button" className={chipCls(lang === 'edited')} onClick={() => setLang('edited')}>
          {en ? 'Edited only' : 'المعدّلة بس'} ({editedCount})
        </button>
      </div>

      <p className="rounded-xl bg-[#D9722B]/10 px-3 py-2 text-[11px] font-black leading-relaxed text-[#C2410C]">
        {en ? 'Inline text editing is on: tap any text in the preview to edit it instantly.' : 'وضع تعديل النصوص المباشر شغال: اضغط على أي نص في المعاينة لتعديله فوراً.'}
      </p>
      {!advanced && !query.trim() && lang === 'all' && (
        <button type="button" onClick={() => setAdvanced(true)} className="w-full rounded-xl border-2 border-black/40 py-2.5 text-xs font-black">
          {en ? 'Edit the remaining template texts (advanced)' : 'تعديل باقي نصوص القالب (متقدم)'} — {Math.max(0, totalCount - 8)} {en ? 'texts' : 'نص'}
        </button>
      )}
      {groups.map((group) => {
        if (group.id !== 'essential' && !advanced && !query.trim() && lang === 'all') return null;
        const visible = group.fields.filter(matches);
        if (visible.length === 0) return null;
        const slice = visible.slice(0, Math.max(0, budget));
        hiddenMatches += visible.length - slice.length;
        budget -= slice.length;
        if (slice.length === 0) return null;
        return (
          <div key={group.id} className="min-w-0 space-y-2">
            <h4 className="pt-1 text-xs font-black opacity-80">
              {group.title} ({visible.length})
            </h4>
            {slice.map((field) => {
              const value = overrides?.[field] ?? '';
              const edited = value !== '';
              const long = field.length > 60 || value.length > 60;
              const dir = ARABIC.test(field) ? 'rtl' : 'ltr';
              return (
                <div
                  key={field}
                  className={`min-w-0 rounded-xl border-2 p-2 ${
                    edited
                      ? 'border-[#D9722B]/70 bg-[#D9722B]/5'
                      : dark
                        ? 'border-zinc-700'
                        : 'border-black/10'
                  }`}
                >
                  <div className="mb-1 flex min-w-0 items-start gap-2">
                    <span
                      dir={dir}
                      className="min-w-0 flex-1 break-words text-[11px] font-black leading-relaxed opacity-70"
                    >
                      {field}
                    </span>
                    {edited && (
                      <button
                        type="button"
                        aria-label={en ? 'Restore original text' : 'إعادة النص الأصلي'}
                        title={en ? 'Restore original text' : 'إعادة النص الأصلي'}
                        onClick={() => setField(field, '')}
                        className="shrink-0 rounded-full border border-black/20 p-1 text-red-500"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  {long ? (
                    <textarea
                      dir={dir}
                      rows={2}
                      value={value}
                      placeholder={field}
                      maxLength={COPY_OVERRIDE_MAX_VALUE_LENGTH}
                      onChange={(e) => setField(field, e.target.value)}
                      className={`${inputCls} resize-y`}
                    />
                  ) : (
                    <input
                      dir={dir}
                      value={value}
                      placeholder={field}
                      maxLength={COPY_OVERRIDE_MAX_VALUE_LENGTH}
                      onChange={(e) => setField(field, e.target.value)}
                      className={inputCls}
                    />
                  )}
                </div>
              );
            })}
          </div>
        );
      })}

      {totalCount > 0 &&
        groups.every((g) => g.fields.every((f) => !matches(f))) && (
          <p className="py-3 text-center text-xs font-black opacity-60">
            {en ? 'No texts match your search.' : 'مفيش نصوص مطابقة لبحثك.'}
          </p>
        )}
      {hiddenMatches > 0 && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="w-full rounded-xl border-2 border-black/40 py-2 text-xs font-black"
        >
          {en ? 'Show more' : 'اعرض المزيد'} ({hiddenMatches} {en ? 'more texts' : 'نص كمان'})
        </button>
      )}
    </div>
  );
};
