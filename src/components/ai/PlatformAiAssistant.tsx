// Sketch Order — Platform AI assistant (2026-12-19): presales chat
// for visitors (packages, templates, how to start, payment) with an
// always-visible human handoff. Standalone/lazy; integration decides
// where it mounts (it must not fight the mascot support widget —
// mount one or route handoff into it via onHumanHandoff).
//
// Honesty rules baked in: the fallback copy never quotes a price or
// an offer (live pricing lives in the pricing section / server
// reply), and a failed request offers the human path instead of
// inventing an answer.

import { useState } from 'react';
import { Headset, Sparkles } from 'lucide-react';
import {
  aiErrorMessageAr,
  asRecord,
  pickRecordArray,
  pickString,
  postAiJson,
} from '../../lib/aiClient';
import {
  AI_FONT,
  AiChipRow,
  AiComposer,
  AiHeader,
  AiMessageList,
  aiGhostBtnCls,
  aiPanelCls,
  aiPrimaryBtnCls,
  aiRootCls,
  newAiMessage,
  useAiPanelKeys,
  type AiChatMessage,
  useAiTurnstileGate,
} from './aiShared';

export type PlatformAiTarget = 'templates' | 'pricing' | 'studio' | 'support';

export interface PlatformAiHandoffContext {
  reason: 'user-request' | 'assistant-suggested' | 'error';
  messages: AiChatMessage[];
  lastQuestion: string | null;
}

export interface PlatformAiAssistantProps {
  endpoint?: string;
  authToken?: string | null;
  turnstileToken?: string | null;
  /** Controlled open state; omit for the built-in launcher. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideLauncher?: boolean;
  launcherLabel?: string;
  /** Extra classes for the launcher (placement vs. the support dock). */
  launcherClassName?: string;
  /** Presales context, e.g. { templateId, plan, niche }. No PII. */
  context?: Record<string, unknown>;
  promptChips?: readonly string[];
  disabled?: boolean;
  /** Hand the conversation to a human (support chat / WhatsApp...). */
  onHumanHandoff?: (context: PlatformAiHandoffContext) => void;
  onNavigate?: (target: PlatformAiTarget) => void;
  onError?: (messageAr: string) => void;
}

const DEFAULT_CHIPS = [
  'إيه الفرق بين الباقات؟',
  'أبدأ متجري إزاي خطوة بخطوة؟',
  'القوالب الخاصة دي يعني إيه؟',
  'الدفع بيتم إزاي؟',
  'أقدر أعدّل النصوص والصور بنفسي؟',
] as const;

const TARGET_LABELS: Record<PlatformAiTarget, string> = {
  templates: 'شوف القوالب',
  pricing: 'شوف الباقات والأسعار',
  studio: 'جرّب الاستوديو',
  support: 'كلّم الدعم',
};

interface SuggestedAction {
  label: string;
  target: PlatformAiTarget;
}

export function PlatformAiAssistant({
  endpoint = '/api/ai/platform-assistant',
  authToken,
  turnstileToken,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  hideLauncher,
  launcherLabel = 'اسأل قبل ما تبدأ',
  launcherClassName = 'fixed bottom-5 end-5 z-[70]',
  context,
  promptChips = DEFAULT_CHIPS,
  disabled,
  onHumanHandoff,
  onNavigate,
  onError,
}: PlatformAiAssistantProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const panelRef = useAiPanelKeys(open, () => setOpen(false));
  const aiGate = useAiTurnstileGate(authToken, turnstileToken);
  const [messages, setMessages] = useState<AiChatMessage[]>([
    newAiMessage(
      'assistant',
      'أهلاً بيك في Sketch Order. اسألني عن الباقات والقوالب وطريقة البدء والدفع، ولو حابب تكلّم حد من الفريق على طول هحوّلك.',
    ),
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [actions, setActions] = useState<SuggestedAction[]>([]);
  const [handoffSuggested, setHandoffSuggested] = useState(false);
  const [lastQuestion, setLastQuestion] = useState<string | null>(null);

  const handoff = (reason: PlatformAiHandoffContext['reason']) => {
    if (onHumanHandoff) {
      onHumanHandoff({ reason, messages, lastQuestion });
    } else {
      setMessages((prev) => [
        ...prev,
        newAiMessage('assistant', 'تقدر توصل للفريق من زر الدعم في الموقع، وهيردوا عليك بنفسهم.'),
      ]);
    }
  };

  const send = async (raw: string) => {
    const question = raw.trim().slice(0, 2000);
    if (!question || busy || disabled || !aiGate.ready) return;
    setBusy(true);
    setActions([]);
    setHandoffSuggested(false);
    setLastQuestion(question);
    setMessages((prev) => [...prev, newAiMessage('user', question)]);
    setInput('');
    try {
      const payload = await postAiJson<Record<string, unknown>>(
        endpoint,
        {
          message: question,
          context,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text.slice(0, 600) })),
        },
        { authToken, turnstileToken: aiGate.token, timeoutMs: 25_000 },
      );
      const src = asRecord(payload.result ?? payload);
      const reply =
        pickString(src, ['replyAr', 'reply', 'messageAr', 'message', 'text'], 3000) ??
        'سؤالك وصل. لو عايز إجابة دقيقة على حالتك، حوّلك لحد من الفريق؟';
      setMessages((prev) => [...prev, newAiMessage('assistant', reply)]);
      const suggested = pickRecordArray(src, ['suggestedActions', 'actions'], 4)
        .map((item): SuggestedAction | null => {
          const target = pickString(item, ['target', 'id'], 40);
          if (!target || !(target in TARGET_LABELS)) return null;
          const typed = target as PlatformAiTarget;
          return { target: typed, label: pickString(item, ['labelAr', 'label'], 60) ?? TARGET_LABELS[typed] };
        })
        .filter((item): item is SuggestedAction => item !== null);
      setActions(suggested);
      setHandoffSuggested(src.handoffRecommended === true || src.needsHuman === true);
    } catch (error) {
      const message = aiErrorMessageAr(error);
      setMessages((prev) => [
        ...prev,
        newAiMessage('assistant', `${message} ولو حابب، أحوّلك لحد من الفريق دلوقتي.`),
      ]);
      setHandoffSuggested(true);
      onError?.(message);
    } finally {
      setBusy(false);
      aiGate.consume();
    }
  };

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
          <Sparkles size={18} className="text-[#C2410C]" aria-hidden="true" />
          {launcherLabel}
        </button>
      ) : null}

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="مساعد Sketch Order قبل الشراء"
          className={`${aiPanelCls} h-[min(560px,calc(100dvh-1.5rem))]`}
        >
          <AiHeader
            title="مساعد Sketch Order"
            subtitle="باقات، قوالب، بداية ودفع — وتحويل للفريق وقت ما تحب."
            onClose={() => setOpen(false)}
            closeLabel="إغلاق المساعد"
          />
          <AiMessageList messages={messages} busy={busy} busyLabel="بجهّز لك إجابة دقيقة…">
            {actions.length && onNavigate ? (
              <div className="flex flex-wrap gap-2">
                {actions.map((action) => (
                  <button
                    key={action.target}
                    type="button"
                    onClick={() => onNavigate(action.target)}
                    className={aiGhostBtnCls}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}
            {handoffSuggested ? (
              <button type="button" onClick={() => handoff('assistant-suggested')} className={aiPrimaryBtnCls}>
                <Headset size={17} aria-hidden="true" />
                حوّلني لحد من الفريق
              </button>
            ) : null}
          </AiMessageList>
          <div className="shrink-0 space-y-2.5 border-t border-[#E6E3DC] bg-[#FAF9F6] px-3.5 py-3 dark:border-white/10 dark:bg-[#111318]">
            <AiChipRow chips={promptChips} label="أسئلة شائعة" disabled={busy || disabled || !aiGate.ready} onPick={(chip) => void send(chip)} />
            <button type="button" onClick={() => handoff('user-request')} className={aiGhostBtnCls}>
              <Headset size={16} aria-hidden="true" />
              عايز أكلم إنسان
            </button>
          </div>
          {aiGate.widget}
          <AiComposer
            submitDisabled={!aiGate.ready}
            value={input}
            onChange={setInput}
            onSubmit={() => void send(input)}
            placeholder="اسأل عن الباقات أو القوالب أو الدفع…"
            label="سؤالك عن Sketch Order"
            disabled={disabled}
            busy={busy}
          />
        </div>
      ) : null}
    </div>
  );
}

export default PlatformAiAssistant;
