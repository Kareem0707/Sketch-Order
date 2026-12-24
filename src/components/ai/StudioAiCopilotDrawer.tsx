// Sketch Order — Studio AI copilot drawer (2026-12-19).
//
// Flow: prompt (typed or chip) -> POST /api/ai/studio-copilot ->
// proposed actions are validated locally (utils/studioAiActions:
// allowlist, Special-template lock, safe URLs, banned labels) ->
// merchant reviews a per-action checklist with a diff preview ->
// onApplyActions fires ONLY for the ticked actions -> a receipt
// lists what changed, with an undo stack of pre-apply snapshots
// handed back through onRestoreSnapshot.
//
// The drawer never mutates Studio state itself; integration owns the
// config. `config` is read for the request context, validation and
// the diff preview; `snapshot` (defaults to config) is what undo
// restores, for integrations whose draft shape differs.

import { useMemo, useState } from 'react';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';
import { createPortal } from 'react-dom';
import { CheckCircle2, RotateCcw, Wand2 } from 'lucide-react';
import type { CustomStoreConfig } from '../../types';
import { aiErrorMessageAr, postAiJson } from '../../lib/aiClient';
import { useLanguage } from '../../i18n';
import {
  applyStudioAiActions,
  buildStudioAiContext,
  describeStudioAiAction,
  parseStudioCopilotReply,
  type StudioAiAction,
  type StudioAiDiffEntry,
} from '../../utils/studioAiActions';
import {
  AI_FONT,
  AiChipRow,
  AiComposer,
  AiHeader,
  AiMessageList,
  AiStatus,
  aiGhostBtnCls,
  aiHintCls,
  aiPrimaryBtnCls,
  aiRootCls,
  newAiMessage,
  useAiPanelKeys,
  type AiChatMessage,
  useAiTurnstileGate,
} from './aiShared';

export interface StudioAiApplyMeta {
  prompt: string;
  /** Diff receipt for the applied actions (empty without `config`). */
  diff: StudioAiDiffEntry[];
  /** Resulting config when `config` was provided; integration may
   *  adopt it wholesale or replay `actions` through its own setter. */
  nextConfig?: CustomStoreConfig;
}

export interface StudioAiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  endpoint?: string;
  authToken?: string | null;
  turnstileToken?: string | null;
  /** Current store config (context + validation + diff preview). */
  config?: CustomStoreConfig | null;
  /** Undo snapshot; defaults to a deep copy of `config`. */
  snapshot?: unknown;
  /** Locked Special template: design actions are rejected locally. */
  isSpecial?: boolean;
  promptChips?: readonly string[];
  disabled?: boolean;
  /**
   * Apply the merchant-approved actions. Return false (or throw) to
   * keep the proposal open and skip the undo snapshot.
   */
  onApplyActions: (
    actions: StudioAiAction[],
    meta: StudioAiApplyMeta,
  ) => boolean | void | Promise<boolean | void>;
  /** Restore a snapshot pushed before an apply (undo). */
  onRestoreSnapshot?: (snapshot: unknown) => void;
  /** Alias for onRestoreSnapshot. */
  onUndo?: (snapshot: unknown) => void;
  /** Notified each time a pre-apply snapshot is taken. */
  onSnapshotTaken?: (snapshot: unknown, actions: StudioAiAction[]) => void;
  onError?: (messageAr: string) => void;
}

const DEFAULT_CHIPS_EN = [
  'Make my store description shorter and clearer',
  'Suggest an accent colour for my niche',
  'Tidy my product names and descriptions',
  'Write an announcement bar without fake promises',
  'Add missing categories for my products',
  'Make my store tone more youthful',
] as const;

const DEFAULT_CHIPS = [
  'خلّي وصف المتجر أقصر وأوضح',
  'اقترح لون تمييز يناسب مجالي',
  'رتّب أسماء المنتجات ووصفها',
  'اكتب نص شريط إعلانات من غير وعود مش حقيقية',
  'ضيف تصنيفات ناقصة لمنتجاتي',
  'خلّي نبرة المتجر شبابية أكتر',
] as const;

interface Proposal {
  prompt: string;
  actions: StudioAiAction[];
  selected: boolean[];
  rejectedCount: number;
  warningsAr: string[];
}

interface Receipt {
  labels: string[];
  diff: StudioAiDiffEntry[];
}

const cloneSnapshot = (value: unknown): unknown => {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
};

export function StudioAiCopilotDrawer({
  open,
  onClose,
  endpoint = '/api/ai/studio-copilot',
  authToken,
  turnstileToken,
  config,
  snapshot,
  isSpecial,
  promptChips,
  disabled,
  onApplyActions,
  onRestoreSnapshot,
  onUndo,
  onSnapshotTaken,
  onError,
}: StudioAiCopilotDrawerProps) {
  const { lang } = useLanguage();
  const en = lang === 'en';
  useOverlayHistory(open, onClose);
  const panelRef = useAiPanelKeys(open, onClose);
  const chips = promptChips ?? (en ? DEFAULT_CHIPS_EN : DEFAULT_CHIPS);
  const aiGate = useAiTurnstileGate(authToken, turnstileToken);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    newAiMessage(
      'assistant',
      en ? 'I am your Studio assistant. Tell me what to change in your store and I will propose edits you review one by one before anything applies. Nothing changes behind your back.' : 'أنا مساعد الاستوديو. قولّي عايز تغيّر إيه في متجرك، وهقترح تعديلات تراجعها واحد واحد قبل ما تتطبق. مفيش حاجة بتتغيّر من وراك.',
    ),
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [undoStack, setUndoStack] = useState<unknown[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  const previewDiff = useMemo<StudioAiDiffEntry[]>(() => {
    if (!proposal || !config) return [];
    const chosen = proposal.actions.filter((_, i) => proposal.selected[i]);
    if (!chosen.length) return [];
    return applyStudioAiActions(config, chosen).diff;
  }, [proposal, config]);

  if (!open) return null;

  const send = async (rawPrompt: string) => {
    const prompt = rawPrompt.trim().slice(0, 2000);
    if (!prompt || busy || disabled || !aiGate.ready) return;
    setBusy(true);
    setStatus(null);
    setReceipt(null);
    setProposal(null);
    setMessages((prev) => [...prev, newAiMessage('user', prompt)]);
    setInput('');
    try {
      const payload = await postAiJson<Record<string, unknown>>(
        endpoint,
        {
          prompt,
          isSpecial: Boolean(isSpecial),
          context: buildStudioAiContext(config),
          history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 600) })),
        },
        { authToken, turnstileToken: aiGate.token, timeoutMs: 30_000 },
      );
      const { replyAr, validation, warningsAr } = parseStudioCopilotReply(payload, {
        isSpecial,
        config,
      });
      // Honesty gate: never claim suggestions exist when none survived.
      const honestReply = validation.actions.length
        ? replyAr
        : en ? 'I could not prepare applicable edits for that request. Try a specific change like a colour, description or category.' : 'مقدرتش أجهّز تعديلات قابلة للتطبيق للطلب ده. جرّب تطلب تغيير محدد زي لون أو وصف أو تصنيف.';
      setMessages((prev) => [...prev, newAiMessage('assistant', honestReply)]);
      if (validation.actions.length) {
        setProposal({
          prompt,
          actions: validation.actions,
          selected: validation.actions.map(() => true),
          rejectedCount: validation.rejected.length,
          warningsAr,
        });
      } else {
        setStatus(
          validation.rejected.length
            ? en ? 'The suggestions received were not safe or supported, so nothing was applied. Try phrasing your request more clearly.' : 'الاقتراحات اللي وصلت مكانتش آمنة أو مدعومة، فمطبّقناش حاجة. جرّب تصيغ طلبك بشكل أوضح.'
            : en ? 'No edits were proposed for that request. Try a specific change.' : 'مفيش تعديلات مقترحة للطلب ده. جرّب تطلب تغيير محدد.',
        );
      }
    } catch (error) {
      const message = en ? 'Something went wrong preparing suggestions — try again in a moment.' : aiErrorMessageAr(error);
      setMessages((prev) => [...prev, newAiMessage('assistant', message)]);
      onError?.(message);
    } finally {
      setBusy(false);
      aiGate.consume();
    }
  };

  const applySelected = async () => {
    if (!proposal || applying) return;
    const chosen = proposal.actions.filter((_, i) => proposal.selected[i]);
    if (!chosen.length) return;
    setApplying(true);
    setStatus(null);
    const before = cloneSnapshot(snapshot ?? config ?? null);
    try {
      const result = config ? applyStudioAiActions(config, chosen) : null;
      const outcome = await onApplyActions(chosen, {
        prompt: proposal.prompt,
        diff: result?.diff ?? [],
        nextConfig: result?.config,
      });
      if (outcome === false) {
        setStatus(en ? 'Applying did not finish. The suggestions are still here — review and try again.' : 'التطبيق مكملش. الاقتراحات لسه قدامك، راجعها وجرّب تاني.');
        return;
      }
      if (before !== null && before !== undefined) {
        setUndoStack((prev) => [...prev.slice(-9), before]);
        onSnapshotTaken?.(before, chosen);
      }
      setReceipt({
        labels: chosen.map(describeStudioAiAction),
        diff: result?.diff ?? [],
      });
      setProposal(null);
      setMessages((prev) => [
        ...prev,
        newAiMessage('assistant', en ? `Applied ${chosen.length} edits. The receipt is below, and you can undo any time.` : `اتطبّق ${chosen.length} تعديل. الإيصال تحت، وتقدر ترجع في أي وقت بزر التراجع.`),
      ]);
    } catch (error) {
      const message = aiErrorMessageAr(error);
      setStatus(message);
      onError?.(message);
    } finally {
      setApplying(false);
    }
  };

  const undo = () => {
    const restore = onRestoreSnapshot ?? onUndo;
    if (!restore || !undoStack.length) return;
    const previous = undoStack[undoStack.length - 1];
    restore(cloneSnapshot(previous));
    setUndoStack((prev) => prev.slice(0, -1));
    setReceipt(null);
    setMessages((prev) => [...prev, newAiMessage('assistant', en ? 'Restored your store to before the last apply.' : 'رجعنا لنسخة المتجر قبل آخر تطبيق.')]);
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      data-studio-ai-drawer
      className="fixed inset-0 z-[85] flex items-end justify-start bg-black/50 backdrop-blur-[2px] md:items-stretch"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={en ? 'Studio AI assistant' : 'مساعد الاستوديو الذكي'}
        dir={en ? 'ltr' : 'rtl'}
        style={{ fontFamily: AI_FONT }}
        className={`${aiRootCls} flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-[#FAF9F6] pb-[env(safe-area-inset-bottom,16px)] shadow-[0_24px_64px_rgba(20,21,23,0.35)] dark:bg-[#141517] md:h-full md:max-h-[100dvh] md:w-[min(420px,100vw)] md:rounded-none md:pb-0`}
      >
        <AiHeader
          title={en ? 'Studio assistant' : 'مساعد الاستوديو'}
          subtitle={en ? (isSpecial ? 'Special template: copy, images, products and colour only — design is locked.' : 'Suggestions you review before applying, with instant undo.') : (isSpecial ? 'قالب خاص: النصوص والصور والمنتجات واللون بس، التصميم مقفول.' : 'اقتراحات تراجعها قبل التطبيق، مع تراجع فوري.')}
          onClose={onClose}
          closeLabel={en ? 'Close Studio assistant' : 'إغلاق مساعد الاستوديو'}
        />

        <AiMessageList messages={messages} busy={busy} busyLabel={en ? 'Preparing suggestions for your store…' : 'بجهّز اقتراحات لمتجرك…'}>
          {proposal ? (
            <div className="rounded-2xl border-[1.5px] border-[#141517] bg-white p-3.5 shadow-[3px_3px_0_#141517] dark:border-white/20 dark:bg-[#171A21] dark:shadow-none">
              <p className="flex items-center gap-2 text-[14px] font-black">
                <Wand2 size={17} className="text-[#C2410C]" aria-hidden="true" />
                {en ? 'Proposed edits' : 'تعديلات مقترحة'} ({proposal.actions.length})
              </p>
              <p className={`${aiHintCls} mt-1`}>{en ? 'Tick only what you want to apply. The rest stays as is.' : 'علّم على اللي عايز تطبّقه بس. الباقي هيتساب زي ما هو.'}</p>
              <ul className="mt-3 space-y-2">
                {proposal.actions.map((action, index) => {
                  const diff = previewDiff.find((entry) => entry.action === action);
                  return (
                    <li key={`${action.type}-${index}`}>
                      <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-[#E6E3DC] px-3 py-2.5 dark:border-white/10">
                        <input
                          type="checkbox"
                          checked={proposal.selected[index]}
                          disabled={applying}
                          onChange={(event) =>
                            setProposal((prev) =>
                              prev
                                ? { ...prev, selected: prev.selected.map((v, i) => (i === index ? event.target.checked : v)) }
                                : prev,
                            )
                          }
                          className="mt-1 h-5 w-5 shrink-0 accent-[#D9722B]"
                        />
                        <span className="min-w-0">
                          <span className="block break-words text-[13px] font-black leading-relaxed">
                            {describeStudioAiAction(action)}
                          </span>
                          {diff ? (
                            <span className={`${aiHintCls} block break-words`}>
                              {en ? 'Before' : 'قبل'}: {diff.before} — {en ? 'After' : 'بعد'}: {diff.after}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {proposal.rejectedCount ? (
                <p className={`${aiHintCls} mt-2`}>
                  {en ? `We excluded ${proposal.rejectedCount} unsupported or unsafe suggestions before they reached you.` : `استبعدنا ${proposal.rejectedCount} اقتراح غير مدعوم أو غير آمن قبل ما يوصلك.`}
                </p>
              ) : null}
              {proposal.warningsAr.map((warning) => (
                <p key={warning} className={`${aiHintCls} mt-1`}>{warning}</p>
              ))}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={applying || !proposal.selected.some(Boolean)}
                  onClick={() => void applySelected()}
                  className={aiPrimaryBtnCls}
                >
                  {applying ? (en ? 'Applying…' : 'بنطبّق…') : en ? `Apply selected (${proposal.selected.filter(Boolean).length})` : `طبّق المختار (${proposal.selected.filter(Boolean).length})`}
                </button>
                <button type="button" disabled={applying} onClick={() => setProposal(null)} className={aiGhostBtnCls}>
                  {en ? 'Not now' : 'سيبها دلوقتي'}
                </button>
              </div>
            </div>
          ) : null}

          {receipt ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 dark:border-emerald-400/30 dark:bg-emerald-950/30" role="status">
              <p className="flex items-center gap-2 text-[14px] font-black text-emerald-900 dark:text-emerald-100">
                <CheckCircle2 size={17} aria-hidden="true" />
                {en ? 'Edit receipt' : 'إيصال التعديلات'}
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-[13px] font-bold leading-relaxed text-emerald-900 dark:text-emerald-100">
                {(receipt.diff.length ? receipt.diff.map((entry) => entry.labelAr) : receipt.labels).map((label) => (
                  <li key={label} className="break-words">{label}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </AiMessageList>

        <div className="shrink-0 space-y-2.5 border-t border-[#E6E3DC] bg-[#FAF9F6] px-3.5 py-3 dark:border-white/10 dark:bg-[#111318]">
          <AiChipRow chips={chips} label={en ? 'Ready requests' : 'طلبات جاهزة'} disabled={busy || disabled || !aiGate.ready} onPick={(chip) => void send(chip)} />
          {undoStack.length ? (
            <button type="button" onClick={undo} disabled={!onRestoreSnapshot && !onUndo} className={aiGhostBtnCls}>
              <RotateCcw size={16} aria-hidden="true" />
              {en ? 'Undo last apply' : 'تراجع عن آخر تطبيق'} ({undoStack.length})
            </button>
          ) : null}
          <AiStatus message={status} tone="error" />
        </div>

        {aiGate.widget}
        <AiComposer
          submitDisabled={!aiGate.ready}
          value={input}
          onChange={setInput}
          onSubmit={() => void send(input)}
          placeholder={en ? 'Example: shorten the description and change the accent to dark orange' : 'مثال: خلّي الوصف أقصر وغيّر لون التمييز لبرتقالي غامق'}
          label={en ? 'Ask for a store edit' : 'اطلب تعديل على متجرك'}
          disabled={disabled}
          busy={busy}
        />
      </div>
    </div>,
    document.body,
  );
}

export default StudioAiCopilotDrawer;