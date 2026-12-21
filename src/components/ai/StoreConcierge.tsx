// Sketch Order — Store concierge (2026-12-19): shopper chat inside
// a tenant storefront. Standalone/lazy; mount it behind React.lazy
// so a store visit pays nothing until the shopper opens it.
//
// Grounding rule: the model only ever picks product IDs. Cards render
// name/price/image from the LOCAL `products` prop, so an invented
// product or price can never reach a shopper. If the endpoint is
// down, a plain local catalogue search answers instead and says so.

import { useMemo, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import type { CustomProduct } from '../../types';
import {
  aiErrorMessageAr,
  asRecord,
  pickRecordArray,
  pickString,
  postAiJson,
} from '../../lib/aiClient';
import { safeImageUrl } from '../../utils/safe-url';
import {
  AI_FONT,
  AiChipRow,
  AiComposer,
  AiHeader,
  AiMessageList,
  AiStatus,
  aiGhostBtnCls,
  aiHintCls,
  aiPanelCls,
  aiRootCls,
  newAiMessage,
  useAiPanelKeys,
  type AiChatMessage,
  useAiTurnstileGate,
} from './aiShared';

export interface StoreConciergePick {
  product: CustomProduct;
  reasonAr: string | null;
}

export interface StoreConciergeProps {
  endpoint?: string;
  turnstileToken?: string | null;
  storeName: string;
  storeSlug?: string;
  /** The store's real catalogue; cards render only from here. */
  products: readonly CustomProduct[];
  currency?: string;
  accentColor?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideLauncher?: boolean;
  launcherLabel?: string;
  launcherClassName?: string;
  promptChips?: readonly string[];
  disabled?: boolean;
  /** Add the picked product to the store cart. */
  onAddToCart: (product: CustomProduct) => void;
  onOpenProduct?: (product: CustomProduct) => void;
  onError?: (messageAr: string) => void;
}

const DEFAULT_CHIPS = [
  'رشّحلي حاجة هدية',
  'إيه المتاح في حدود ميزانية صغيرة؟',
  'عايز حاجة للاستخدام اليومي',
  'قارنلي بين أنسب اختيارين',
] as const;

const visibleProducts = (products: readonly CustomProduct[]): CustomProduct[] =>
  products.filter((p) => p.visible !== false && p.name.trim());

/** Honest local fallback: token overlap over the real catalogue. */
function localSearch(products: readonly CustomProduct[], query: string): CustomProduct[] {
  const tokens = query.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
  if (!tokens.length) return [];
  return visibleProducts(products)
    .map((product) => {
      const haystack = `${product.name} ${product.category} ${product.description ?? ''} ${product.tag ?? ''}`.toLowerCase();
      const score = tokens.reduce((sum, token) => sum + (haystack.includes(token) ? 1 : 0), 0);
      return { product, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((entry) => entry.product);
}

export function StoreConcierge({
  endpoint = '/api/ai/store-concierge',
  turnstileToken,
  storeName,
  storeSlug,
  products,
  currency = 'ج.م',
  accentColor,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  hideLauncher,
  launcherLabel = 'محتار؟ اسألنا',
  launcherClassName = 'fixed bottom-5 end-5 z-[70]',
  promptChips = DEFAULT_CHIPS,
  disabled,
  onAddToCart,
  onOpenProduct,
  onError,
}: StoreConciergeProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const panelRef = useAiPanelKeys(open, () => setOpen(false));
  // Shoppers are guests: always Turnstile-gated.
  const aiGate = useAiTurnstileGate(null, turnstileToken);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    newAiMessage('assistant', `أهلاً بيك في ${storeName}. قولّي بتدوّر على إيه أو ميزانيتك كام، وهرشّح لك من منتجات المتجر نفسه.`),
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<StoreConciergePick[]>([]);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const catalogue = useMemo(() => visibleProducts(products), [products]);
  const byId = useMemo(() => new Map(catalogue.map((p) => [p.id, p])), [catalogue]);

  const send = async (raw: string) => {
    const question = raw.trim().slice(0, 1000);
    if (!question || busy || disabled || !aiGate.ready) return;
    setBusy(true);
    setNotice(null);
    setPicks([]);
    setAddedId(null);
    setMessages((prev) => [...prev, newAiMessage('user', question)]);
    setInput('');
    try {
      const payload = await postAiJson<Record<string, unknown>>(
        endpoint,
        {
          message: question,
          storeName: storeName.slice(0, 80),
          storeSlug,
          // Minimal catalogue: enough to choose, nothing private.
          products: catalogue.slice(0, 60).map((p) => ({
            id: p.id,
            name: p.name,
            price: p.price,
            category: p.category,
            description: (p.description ?? '').slice(0, 200),
            sizes: p.sizes?.slice(0, 12),
            stockStatus: p.stockStatus ?? 'in-stock',
          })),
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 400) })),
        },
        { turnstileToken: aiGate.token, timeoutMs: 25_000 },
      );
      const src = asRecord(payload.result ?? payload);
      const reply =
        pickString(src, ['replyAr', 'reply', 'messageAr', 'message', 'text'], 2000) ??
        'دي أنسب اختيارات من المتجر لطلبك.';
      const rawPicks = pickRecordArray(src, ['picks', 'recommendations', 'products'], 6);
      const idList = Array.isArray(src.productIds)
        ? src.productIds.filter((id): id is string => typeof id === 'string').map((id) => ({ productId: id }))
        : [];
      const resolved: StoreConciergePick[] = [];
      const seen = new Set<string>();
      for (const item of [...rawPicks, ...idList]) {
        const id = pickString(asRecord(item), ['productId', 'id'], 120);
        const product = id ? byId.get(id) : undefined;
        if (!product || seen.has(product.id)) continue;
        seen.add(product.id);
        resolved.push({
          product,
          reasonAr: pickString(asRecord(item), ['reasonAr', 'reason'], 300),
        });
        if (resolved.length >= 4) break;
      }
      setMessages((prev) => [...prev, newAiMessage('assistant', reply)]);
      setPicks(resolved);
      if (!resolved.length) {
        setNotice('مفيش منتج مطابق تمامًا في المتجر دلوقتي. جرّب توصف اللي عايزه بكلمات تانية.');
      }
    } catch (error) {
      // Endpoint down: search the real catalogue locally and say so.
      const matches = localSearch(catalogue, question);
      const message = aiErrorMessageAr(error);
      onError?.(message);
      if (matches.length) {
        setMessages((prev) => [
          ...prev,
          newAiMessage('assistant', 'المساعد مش متاح لحظيًا، فدوّرت لك في منتجات المتجر مباشرة. دي أقرب حاجات لطلبك:'),
        ]);
        setPicks(matches.map((product) => ({ product, reasonAr: null })));
      } else {
        setMessages((prev) => [
          ...prev,
          newAiMessage('assistant', `${message} جرّب تكتب اسم أو نوع المنتج اللي بتدوّر عليه.`),
        ]);
      }
    } finally {
      setBusy(false);
      aiGate.consume();
    }
  };

  const accent = accentColor && /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#D9722B';

  return (
    <div dir="rtl" style={{ fontFamily: AI_FONT }} className={aiRootCls}>
      {!hideLauncher && !open ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className={`${launcherClassName} inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-[#141517] bg-white px-4 py-2 text-[14px] font-black text-[#141517] shadow-[3px_3px_0_#141517] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] disabled:opacity-50 dark:border-white/25 dark:bg-[#171A21] dark:text-white dark:shadow-none`}
        >
          <Sparkles size={18} style={{ color: accent }} aria-hidden="true" />
          {launcherLabel}
        </button>
      ) : null}

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={`مساعد التسوق في ${storeName}`}
          className={`${aiPanelCls} h-[min(560px,calc(100dvh-1.5rem))]`}
        >
          <AiHeader
            title={`مساعد ${storeName}`}
            subtitle="ترشيحات من منتجات المتجر نفسه، بالأسعار الحقيقية."
            onClose={() => setOpen(false)}
            closeLabel="إغلاق مساعد التسوق"
          />
          <AiMessageList messages={messages} busy={busy} busyLabel="بدوّر لك في منتجات المتجر…">
            {picks.length ? (
              <ul className="space-y-2.5">
                {picks.map(({ product, reasonAr }) => {
                  const soldOut = product.stockStatus === 'sold-out';
                  const image = safeImageUrl(product.imageUrl);
                  return (
                    <li key={product.id} className="flex min-w-0 gap-3 rounded-2xl border border-[#E6E3DC] bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#1C2029]">
                      {image ? (
                        <img src={image} alt="" loading="lazy" className="h-[72px] w-[72px] shrink-0 rounded-xl object-cover" />
                      ) : (
                        <span className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-xl bg-[#FAF9F6] text-[12px] font-black text-[#5A5E68] dark:bg-white/5" aria-hidden="true">
                          {storeName.slice(0, 2)}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[14px] font-black leading-snug">{product.name}</span>
                        <span className="mt-0.5 block text-[14px] font-black tabular-nums" style={{ color: accent }}>
                          {product.price} {currency}
                          {product.originalPrice && product.originalPrice > product.price ? (
                            <span className="ms-2 text-[12px] font-bold text-[#5A5E68] line-through dark:text-[#A7ADB8]">
                              {product.originalPrice} {currency}
                            </span>
                          ) : null}
                        </span>
                        {reasonAr ? <span className={`${aiHintCls} mt-0.5 block`}>{reasonAr}</span> : null}
                        {soldOut ? <span className={`${aiHintCls} mt-0.5 block`}>خلص من المخزون حاليًا.</span> : null}
                        <span className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={disabled || soldOut}
                            onClick={() => {
                              onAddToCart(product);
                              setAddedId(product.id);
                            }}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-black text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
                            style={{ backgroundColor: accent }}
                          >
                            <Plus size={16} aria-hidden="true" />
                            {addedId === product.id ? 'اتضاف للسلة' : 'ضيف للسلة'}
                          </button>
                          {onOpenProduct ? (
                            <button type="button" disabled={disabled} onClick={() => onOpenProduct(product)} className={aiGhostBtnCls}>
                              شوف التفاصيل
                            </button>
                          ) : null}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <AiStatus message={notice} />
          </AiMessageList>
          <div className="shrink-0 border-t border-[#E6E3DC] bg-[#FAF9F6] px-3.5 py-3 dark:border-white/10 dark:bg-[#111318]">
            <AiChipRow chips={promptChips} label="طلبات جاهزة" disabled={busy || disabled || !aiGate.ready} onPick={(chip) => void send(chip)} />
          </div>
          {aiGate.widget}
          <AiComposer
            submitDisabled={!aiGate.ready}
            value={input}
            onChange={setInput}
            onSubmit={() => void send(input)}
            placeholder="بتدوّر على إيه؟ اكتب النوع أو الميزانية…"
            label="اسأل مساعد التسوق"
            disabled={disabled}
            busy={busy}
          />
        </div>
      ) : null}
    </div>
  );
}

export default StoreConcierge;
