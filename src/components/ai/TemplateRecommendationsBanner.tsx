// Sketch Order — Template recommendations banner (2026-12-19): top-5
// template picks for a merchant brief, as a dismissible banner with
// an inner scroll rail (the page itself never moves sideways).
// Standalone/lazy. Items may be passed in precomputed (Brand Preview
// analysis) or fetched from /api/ai/template-recommendations when a
// brief/niche is given. A failed fetch renders nothing — a banner
// must never break the templates page. Template names stay English
// one-word (platform rule); reasons are Egyptian Arabic. Special
// templates are labelled Pro, matching the server-side tier gate.

import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  aiErrorMessageAr,
  asRecord,
  pickNumber,
  pickRecordArray,
  pickString,
  postAiJson,
} from '../../lib/aiClient';
import { safeImageUrl } from '../../utils/safe-url';
import { AI_FONT, AiSpinner, aiGhostBtnCls, aiHintCls, aiRootCls, useAiTurnstileGate } from './aiShared';

export interface TemplateRecommendation {
  templateId: string;
  /** English one-word template name, as everywhere on the platform. */
  name: string;
  reasonAr: string;
  score: number | null;
  imageUrl: string | null;
  accentColor: string | null;
  tier: 'flexible' | 'special' | null;
  priceTier: 'standard' | 'pro' | 'custom' | null;
}

export interface TemplateRecommendationsBannerProps {
  endpoint?: string;
  authToken?: string | null;
  turnstileToken?: string | null;
  /** Precomputed picks; when present no fetch happens. */
  items?: readonly TemplateRecommendation[];
  brief?: string;
  niche?: string;
  storeName?: string;
  /** Fetch when items are absent and a brief/niche exists. Default true. */
  autoFetch?: boolean;
  titleAr?: string;
  disabled?: boolean;
  onPickTemplate: (item: TemplateRecommendation) => void;
  onDismiss?: () => void;
  onError?: (messageAr: string) => void;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function parseItems(payload: unknown): TemplateRecommendation[] {
  const src = asRecord(asRecord(payload).result ?? payload);
  return pickRecordArray(src, ['items', 'recommendations', 'templates'], 5)
    .map((item): TemplateRecommendation | null => {
      const templateId = pickString(item, ['templateId', 'id', 'slug'], 80);
      if (!templateId) return null;
      const tierRaw = pickString(item, ['tier'], 20);
      const priceTierRaw = pickString(item, ['priceTier'], 20);
      const accent = pickString(item, ['accentColor'], 7);
      return {
        templateId,
        name: pickString(item, ['name', 'nameEn'], 40) ?? templateId,
        reasonAr: pickString(item, ['reasonAr', 'reason', 'description'], 320) ?? '',
        score: pickNumber(item, ['score', 'matchScore']),
        imageUrl: safeImageUrl(item.imageUrl ?? item.previewImage ?? item.image) || null,
        accentColor: accent && HEX_RE.test(accent) ? accent.toUpperCase() : null,
        tier: tierRaw === 'special' || tierRaw === 'flexible' ? tierRaw : null,
        priceTier:
          priceTierRaw === 'standard' || priceTierRaw === 'pro' || priceTierRaw === 'custom'
            ? priceTierRaw
            : null,
      };
    })
    .filter((item): item is TemplateRecommendation => item !== null)
    .slice(0, 5);
}

export function TemplateRecommendationsBanner({
  endpoint = '/api/ai/template-recommendations',
  authToken,
  turnstileToken,
  items: itemsProp,
  brief,
  niche,
  storeName,
  autoFetch = true,
  titleAr = 'قوالب تناسب نشاطك',
  disabled,
  onPickTemplate,
  onDismiss,
  onError,
}: TemplateRecommendationsBannerProps) {
  const [fetched, setFetched] = useState<TemplateRecommendation[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const requestRef = useRef(0);
  const aiGate = useAiTurnstileGate(authToken, turnstileToken);
  const fetchedKeyRef = useRef<string | null>(null);
  const [retrySeq, setRetrySeq] = useState(0);

  const shouldFetch =
    autoFetch && !itemsProp?.length && Boolean(brief?.trim() || niche);

  useEffect(() => {
    // Guests: no fetch until the Turnstile token exists (submit
    // equivalent for this auto-fetch banner); signed-in skip.
    if (!shouldFetch || !aiGate.ready) return;
    const fetchKey = `${endpoint}|${brief ?? ''}|${niche ?? ''}|${storeName ?? ''}`;
    if (fetchedKeyRef.current === fetchKey) return;
    fetchedKeyRef.current = fetchKey;
    const seq = (requestRef.current += 1);
    setLoading(true);
    setFailed(false);
    postAiJson<Record<string, unknown>>(
      endpoint,
      { brief: brief?.trim().slice(0, 600), niche, storeName: storeName?.slice(0, 80), limit: 5 },
      { authToken, turnstileToken: aiGate.token, timeoutMs: 25_000 },
    )
      .then((payload) => {
        if (requestRef.current !== seq) return;
        setFetched(parseItems(payload));
      })
      .catch((error: unknown) => {
        if (requestRef.current !== seq) return;
        setFailed(true);
        onError?.(aiErrorMessageAr(error));
      })
      .finally(() => {
        if (requestRef.current === seq) setLoading(false);
        aiGate.consume();
      });
    // One fetch per brief/niche identity; callbacks are not deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldFetch, endpoint, brief, niche, storeName, aiGate.ready, retrySeq]);

  const items = (itemsProp?.length ? [...itemsProp] : fetched ?? []).slice(0, 5);

  if (dismissed) return null;
  // Guest waiting on / failed Turnstile: keep the widget (with its
  // exact Arabic retry prompt) visible instead of vanishing.
  if (shouldFetch && aiGate.guest && !items.length && (failed || !aiGate.ready)) {
    return (
      <section dir="rtl" style={{ fontFamily: AI_FONT }} aria-label={titleAr} className={`${aiRootCls} max-w-full rounded-[24px] border-[1.5px] border-[#141517] bg-[#FAF9F6] p-4 dark:border-white/20 dark:bg-[#14171E]`}>
        <p className={aiHintCls}>{failed ? 'تعذّر جلب الترشيحات دلوقتي.' : 'بنجهّز ترشيحات تناسب نشاطك…'}</p>
        {aiGate.widget}
        {failed ? (
          <button type="button" disabled={!aiGate.ready} className={aiGhostBtnCls}
            onClick={() => { fetchedKeyRef.current = null; setFailed(false); setRetrySeq((n) => n + 1); }}>
            إعادة المحاولة
          </button>
        ) : null}
      </section>
    );
  }
  if (failed) return null;
  if (!loading && !items.length) return null;

  return (
    <section
      dir="rtl"
      style={{ fontFamily: AI_FONT }}
      aria-label={titleAr}
      aria-busy={loading}
      className={`${aiRootCls} max-w-full overflow-hidden rounded-[24px] border-[1.5px] border-[#141517] bg-[#FAF9F6] p-4 shadow-[3px_3px_0_#141517] dark:border-white/20 dark:bg-[#14171E] dark:shadow-none`}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C2410C] text-white" aria-hidden="true">
          <Sparkles size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-black leading-6">{titleAr}</span>
          <span className={`${aiHintCls} block`}>
            أقوى 5 اختيارات على حسب نشاطك. الترشيح بداية كويسة، والقرار الأخير ليك بعد ما تشوف المعاينة.
          </span>
        </span>
        <button
          type="button"
          aria-label="إخفاء الترشيحات"
          onClick={() => {
            setDismissed(true);
            onDismiss?.();
          }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5A5E68] transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] dark:text-[#A7ADB8] dark:hover:bg-white/10"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      {loading ? (
        <div className="mt-4">
          <AiSpinner label="بنرتّب القوالب على حسب نشاطك…" />
        </div>
      ) : (
        <ol className="touch-scroll-x -mx-4 mt-4 flex max-w-[calc(100%+2rem)] gap-3 overflow-x-auto px-4 pb-1">
          {items.map((item, index) => (
            <li
              key={item.templateId}
              className="flex w-[min(240px,78vw)] shrink-0 flex-col overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white dark:border-white/10 dark:bg-[#1C2029]"
            >
              {item.imageUrl ? (
                <img src={item.imageUrl} alt="" loading="lazy" className="h-28 w-full object-cover" />
              ) : (
                <span
                  className="flex h-28 w-full items-center justify-center text-[22px] font-black text-white"
                  style={{ backgroundColor: item.accentColor ?? '#141517' }}
                  dir="ltr"
                  aria-hidden="true"
                >
                  {item.name}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col p-3">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-black" dir="ltr">{item.name}</span>
                  <span className="rounded-full bg-[#141517] px-2 py-0.5 text-[11px] font-black tabular-nums text-white dark:bg-white dark:text-[#141517]">
                    {index + 1}
                  </span>
                  {item.tier === 'special' ? (
                    <span className="rounded-full border border-[#D9722B]/50 bg-orange-50 px-2 py-0.5 text-[11px] font-black text-[#9A3412] dark:bg-[#2A1D12] dark:text-[#FDBA74]">
                      قالب خاص — باقة احترافية
                    </span>
                  ) : item.priceTier === 'pro' ? (
                    <span className="rounded-full border border-[#E6E3DC] px-2 py-0.5 text-[11px] font-black text-[#5A5E68] dark:border-white/15 dark:text-[#A7ADB8]">
                      باقة احترافية
                    </span>
                  ) : null}
                  {item.score !== null ? (
                    <span className="text-[11px] font-black tabular-nums text-[#5A5E68] dark:text-[#A7ADB8]">
                      توافق {Math.round(item.score <= 1 ? item.score * 100 : item.score)}%
                    </span>
                  ) : null}
                </span>
                {item.reasonAr ? (
                  <span className={`${aiHintCls} mt-1.5 block flex-1 break-words`}>{item.reasonAr}</span>
                ) : (
                  <span className="flex-1" />
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPickTemplate(item)}
                  className={`${aiGhostBtnCls} mt-3 w-full`}
                >
                  جرّب القالب ده
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default TemplateRecommendationsBanner;
