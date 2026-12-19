// Sketch Order — Merchant AI growth hub (2026-12-19): audit, ad
// copy, WhatsApp copy and pricing suggestions for a signed-in
// merchant. Standalone/lazy; the portal passes the Supabase access
// token as `authToken` and a privacy-safe `context` summary (store
// identity + aggregate numbers — never customer names/phones or
// payment numbers). Output is copy-first: every block has a copy
// button, and a pricing suggestion applies ONLY through the explicit
// onApplyPricingSuggestion callback after merchant review.

import React, { useId, useState } from 'react';
import { BarChart3, Megaphone, MessageCircle, Tags } from 'lucide-react';
import {
  aiErrorMessageAr,
  asRecord,
  pickNumber,
  pickRecordArray,
  pickString,
  postAiJson,
} from '../../lib/aiClient';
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
} from './aiShared';

export type MerchantAiTask = 'audit' | 'ads' | 'whatsapp' | 'pricing';

export interface MerchantAiItem {
  titleAr: string;
  bodyAr: string;
  priorityAr: string | null;
}

export interface MerchantAiCopyBlock {
  labelAr: string;
  text: string;
}

export interface MerchantAiPricingSuggestion {
  productId: string | null;
  productName: string;
  currentPrice: number | null;
  suggestedPrice: number;
  reasonAr: string;
}

export interface MerchantAiResult {
  task: MerchantAiTask;
  titleAr: string;
  summaryAr: string;
  items: MerchantAiItem[];
  copyBlocks: MerchantAiCopyBlock[];
  pricing: MerchantAiPricingSuggestion[];
}

export interface MerchantAiGrowthHubProps {
  endpoint?: string;
  /** Supabase access token of the signed-in merchant. Required to run. */
  authToken?: string | null;
  storeSlug?: string;
  storeName?: string;
  niche?: string;
  /** Aggregate, privacy-safe summary for the model (no customer PII). */
  context?: Record<string, unknown>;
  initialTask?: MerchantAiTask;
  disabled?: boolean;
  onResult?: (result: MerchantAiResult) => void;
  onCopy?: (text: string, labelAr: string) => void;
  /** Explicit apply for one pricing suggestion (merchant-reviewed). */
  onApplyPricingSuggestion?: (suggestion: MerchantAiPricingSuggestion) => void;
  onError?: (messageAr: string) => void;
}

const TASKS: { id: MerchantAiTask; label: string; icon: React.ReactNode; placeholder: string; cta: string }[] = [
  {
    id: 'audit', label: 'فحص المتجر', icon: <BarChart3 size={17} aria-hidden="true" />,
    placeholder: 'مثال: المبيعات واقفة من أسبوعين وعايز أعرف أبدأ منين',
    cta: 'افحص متجري',
  },
  {
    id: 'ads', label: 'نصوص إعلانات', icon: <Megaphone size={17} aria-hidden="true" />,
    placeholder: 'مثال: إعلان لمنتج جديد للشباب على إنستجرام وفيسبوك',
    cta: 'اكتب نصوص الإعلان',
  },
  {
    id: 'whatsapp', label: 'رسائل واتساب', icon: <MessageCircle size={17} aria-hidden="true" />,
    placeholder: 'مثال: رسالة متابعة لعميل سأل ولسه مطلبش، من غير إزعاج',
    cta: 'اكتب الرسائل',
  },
  {
    id: 'pricing', label: 'اقتراح أسعار', icon: <Tags size={17} aria-hidden="true" />,
    placeholder: 'مثال: عايز أراجع أسعار المنتجات البطيئة من غير ما أخسر',
    cta: 'اقترح مراجعة أسعار',
  },
];

function parseResult(task: MerchantAiTask, payload: unknown): MerchantAiResult {
  const root = asRecord(payload);
  const src = asRecord(root.result ?? root);
  const items = pickRecordArray(src, ['items', 'recommendations', 'findings', 'actions'], 12).map((item) => ({
    titleAr: pickString(item, ['titleAr', 'title'], 160) ?? 'ملحوظة',
    bodyAr: pickString(item, ['bodyAr', 'body', 'description', 'text'], 900) ?? '',
    priorityAr: pickString(item, ['priorityAr', 'priority'], 40),
  })).filter((item) => item.bodyAr || item.titleAr);
  const copyBlocks = pickRecordArray(src, ['copyBlocks', 'copies', 'texts', 'messages', 'variants'], 8)
    .map((block, index) => ({
      labelAr: pickString(block, ['labelAr', 'label', 'title'], 80) ?? `نص ${index + 1}`,
      text: pickString(block, ['text', 'body', 'copy'], 2000) ?? '',
    }))
    .filter((block) => block.text);
  // A plain string list of copy variants is also a valid shape.
  if (!copyBlocks.length && Array.isArray(src.copy)) {
    src.copy.slice(0, 8).forEach((text, index) => {
      if (typeof text === 'string' && text.trim()) {
        copyBlocks.push({ labelAr: `نص ${index + 1}`, text: text.trim().slice(0, 2000) });
      }
    });
  }
  const pricing = pickRecordArray(src, ['pricing', 'priceSuggestions', 'prices'], 20)
    .map((row): MerchantAiPricingSuggestion | null => {
      const suggested = pickNumber(row, ['suggestedPrice', 'newPrice', 'price']);
      const name = pickString(row, ['productName', 'name', 'title'], 120);
      if (suggested === null || suggested < 0 || suggested > 1_000_000 || !name) return null;
      const current = pickNumber(row, ['currentPrice', 'oldPrice']);
      return {
        productId: pickString(row, ['productId', 'id'], 120),
        productName: name,
        currentPrice: current !== null && current >= 0 ? current : null,
        suggestedPrice: Math.round(suggested * 100) / 100,
        reasonAr: pickString(row, ['reasonAr', 'reason'], 400) ?? '',
      };
    })
    .filter((row): row is MerchantAiPricingSuggestion => row !== null);
  return {
    task,
    titleAr: pickString(src, ['titleAr', 'title'], 160) ?? TASKS.find((t) => t.id === task)?.label ?? 'النتيجة',
    summaryAr: pickString(src, ['summaryAr', 'summary', 'overview'], 1200) ?? '',
    items,
    copyBlocks,
    pricing,
  };
}

export function MerchantAiGrowthHub({
  endpoint = '/api/ai/merchant-advisor',
  authToken,
  storeSlug,
  storeName,
  niche,
  context,
  initialTask = 'audit',
  disabled,
  onResult,
  onCopy,
  onApplyPricingSuggestion,
  onError,
}: MerchantAiGrowthHubProps) {
  const [task, setTask] = useState<MerchantAiTask>(initialTask);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MerchantAiResult | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const briefId = useId();
  const activeTask = TASKS.find((t) => t.id === task) ?? TASKS[0] as (typeof TASKS)[number];
  const signedIn = Boolean(authToken);

  const run = async () => {
    if (busy || disabled || !signedIn) return;
    setBusy(true);
    setStatus(null);
    try {
      const payload = await postAiJson<Record<string, unknown>>(
        endpoint,
        {
          task,
          brief: brief.trim().slice(0, 1000) || undefined,
          storeSlug,
          storeName: storeName?.slice(0, 80),
          niche,
          context,
        },
        { authToken, timeoutMs: 35_000 },
      );
      const parsed = parseResult(task, payload);
      if (!parsed.summaryAr && !parsed.items.length && !parsed.copyBlocks.length && !parsed.pricing.length) {
        throw new Error('الرد وصل فاضي. جرّب تكتب هدفك بشكل أوضح وتعيد المحاولة.');
      }
      setResult(parsed);
      onResult?.(parsed);
    } catch (error) {
      const message = aiErrorMessageAr(error);
      setStatus(message);
      onError?.(message);
    } finally {
      setBusy(false);
    }
  };

  const copyAllText = result
    ? [
        result.titleAr,
        result.summaryAr,
        ...result.items.map((item) => `- ${item.titleAr}: ${item.bodyAr}`),
        ...result.copyBlocks.map((block) => `${block.labelAr}:\n${block.text}`),
      ].filter(Boolean).join('\n\n')
    : '';

  return (
    <section dir="rtl" style={{ fontFamily: AI_FONT }} className={`${aiRootCls} ${aiCardCls}`} aria-label="مساعد نمو المتجر">
      <h3 className="text-[16px] font-black">مساعد نمو متجرك</h3>
      <p className={`${aiHintCls} mt-1`}>
        فحص، نصوص إعلانات وواتساب، ومراجعة أسعار. كل نتيجة للمراجعة والنسخ — مفيش حاجة بتتنشر أو بتتغيّر لوحدها.
      </p>

      <div className="mt-3 flex flex-wrap gap-1 rounded-2xl border border-[#E6E3DC] p-1 dark:border-white/10" role="tablist" aria-label="مهام مساعد النمو">
        {TASKS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={task === item.id}
            disabled={disabled || busy}
            onClick={() => { setTask(item.id); setStatus(null); }}
            className={`${aiTabCls(task === item.id)} min-w-[calc(50%-0.25rem)] sm:min-w-0`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        <label className={aiLabelCls} htmlFor={briefId}>هدفك أو المشكلة (اختياري)</label>
        <textarea
          id={briefId}
          rows={3}
          value={brief}
          disabled={disabled || busy || !signedIn}
          onChange={(event) => setBrief(event.target.value.slice(0, 1000))}
          placeholder={activeTask.placeholder}
          className={`${aiInputCls} resize-none`}
        />
      </div>

      {!signedIn ? (
        <div className="mt-3">
          <AiStatus tone="error" message="سجّل دخولك بحساب صاحب المتجر عشان تستخدم مساعد النمو. بيانات متجرك مش بتتشارك من غير حسابك." />
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={disabled || busy || !signedIn} onClick={() => void run()} className={aiPrimaryBtnCls}>
          {activeTask.cta}
        </button>
        {busy ? <AiSpinner label="بنجهّز النتيجة من بيانات متجرك…" /> : null}
      </div>

      <div className="mt-3">
        <AiStatus message={status} tone="error" />
      </div>

      {result ? (
        <div className="mt-4 space-y-4" aria-live="polite">
          <div>
            <h4 className="break-words text-[15px] font-black">{result.titleAr}</h4>
            {result.summaryAr ? (
              <p className="mt-1 whitespace-pre-wrap break-words text-[14px] font-bold leading-relaxed">{result.summaryAr}</p>
            ) : null}
          </div>

          {result.items.length ? (
            <ol className="space-y-2.5">
              {result.items.map((item, index) => (
                <li key={`${item.titleAr}-${index}`} className="rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5 dark:border-white/10 dark:bg-white/5">
                  <p className="flex flex-wrap items-center gap-2 text-[14px] font-black">
                    <span className="min-w-0 break-words">{item.titleAr}</span>
                    {item.priorityAr ? (
                      <span className="rounded-full border border-[#D9722B]/50 bg-orange-50 px-2 py-0.5 text-[11px] font-black text-[#9A3412] dark:bg-[#2A1D12] dark:text-[#FDBA74]">
                        {item.priorityAr}
                      </span>
                    ) : null}
                  </p>
                  {item.bodyAr ? (
                    <p className="mt-1 whitespace-pre-wrap break-words text-[13px] font-bold leading-relaxed text-[#3F434C] dark:text-[#C9CED8]">{item.bodyAr}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}

          {result.copyBlocks.length ? (
            <div className="space-y-2.5">
              {result.copyBlocks.map((block) => (
                <div key={block.labelAr} className="rounded-2xl border border-[#E6E3DC] p-3.5 dark:border-white/10">
                  <p className="text-[13px] font-black">{block.labelAr}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[14px] font-bold leading-relaxed">{block.text}</p>
                  <AiCopyButton
                    text={block.text}
                    label="انسخ النص"
                    className="mt-2.5"
                    onCopied={(ok) => { if (ok) onCopy?.(block.text, block.labelAr); }}
                  />
                </div>
              ))}
            </div>
          ) : null}

          {result.pricing.length ? (
            <div className="space-y-2.5">
              <p className={aiHintCls}>أسعار مقترحة للمراجعة بس. قارنها بتكلفتك وهامشك قبل أي تطبيق.</p>
              {result.pricing.map((row) => (
                <div key={`${row.productId ?? row.productName}-${row.suggestedPrice}`} className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] p-3.5 dark:border-white/10 dark:bg-white/5">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14px] font-black">{row.productName}</span>
                    <span className="block text-[13px] font-bold tabular-nums text-[#5A5E68] dark:text-[#A7ADB8]">
                      {row.currentPrice !== null ? `الحالي ${row.currentPrice} ج.م — ` : ''}
                      المقترح {row.suggestedPrice} ج.م
                    </span>
                    {row.reasonAr ? <span className={`${aiHintCls} block`}>{row.reasonAr}</span> : null}
                  </span>
                  {onApplyPricingSuggestion && row.productId ? (
                    <button type="button" disabled={disabled} onClick={() => onApplyPricingSuggestion(row)} className={aiGhostBtnCls}>
                      طبّق السعر ده
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          <AiCopyButton text={copyAllText} label="انسخ النتيجة كلها" onCopied={(ok) => { if (ok) onCopy?.(copyAllText, result.titleAr); }} />
        </div>
      ) : null}
    </section>
  );
}

export default MerchantAiGrowthHub;
