// Sketch Order — FIX1 (2026-12-13): unsynced local pending order notice.
//
// When a Google-signed-in client's /api/user/sync response does not
// contain a local pending order, that order is NOT merged into
// مواقعي / track / dashboard lists. It appears ONLY as this
// collapsible notice with two actions:
//   «رفع للسحابة الآن» — replay into POST /api/orders/resend
//                        (userSync.uploadUnsyncedLocalOrder), then
//                        lists re-overwrite from a fresh sync;
//   «حذف»              — drop the quarantined local record.
// Rendered by Navbar (مواقعي dropdown), OrderTrackingPage (طلباتي)
// and ClientMerchantPortal (pending screen + dashboard).
import React, { useRef, useState } from 'react';
import { ChevronDown, CloudUpload, Loader2, Trash2 } from 'lucide-react';
import {
  deleteUnsyncedLocalOrder,
  uploadUnsyncedLocalOrder,
  type UnsyncedLocalOrder,
} from '../../lib/userSync';
import { playClick } from '../../utils/soundEffects';
import { TurnstileWidget } from '../security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../../utils/turnstile-loader';

export const UnsyncedLocalOrderNotice: React.FC<{
  order: UnsyncedLocalOrder;
  isDarkMode: boolean;
  /** Called after upload/delete so the host list refreshes. */
  onChanged?: () => void;
}> = ({ order, isDarkMode, onChanged }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'upload' | 'delete' | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // Module 1 Turnstile (order_resend) — widget mounts when the
  // notice is opened, so the script stays lazy.
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);

  const handleUpload = async () => {
    if (busy) return;
    if (turnstileLocalBlock('order_resend', turnstileTokenRef.current)) {
      setNote({ ok: false, text: TURNSTILE_WAIT_AR });
      return;
    }
    playClick();
    setBusy('upload');
    setNote(null);
    const result = await uploadUnsyncedLocalOrder(
      order.orderCode,
      turnstileTokenRef.current ?? undefined,
    );
    turnstileResetRef.current?.();
    setBusy(null);
    if (result.ok) {
      onChanged?.();
    } else {
      setNote({ ok: false, text: result.messageAr });
    }
  };

  const handleDelete = () => {
    if (busy) return;
    // This local record may be the only copy of the order.
    if (!window.confirm('حذف الطلب المحلي ده نهائياً؟ لو ما اتبعتش للإدارة قبل كده، مش هيبقى له نسخة تانية.')) return;
    playClick();
    setBusy('delete');
    deleteUnsyncedLocalOrder(order.orderCode);
    setBusy(null);
    onChanged?.();
  };

  return (
    <div
      dir="rtl"
      data-unsynced-local-order={order.orderCode}
      className={`rounded-xl border border-dashed text-start ${
        isDarkMode
          ? 'border-amber-500/50 bg-amber-500/10 text-amber-100'
          : 'border-amber-400 bg-neutral-50 text-amber-900'
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          playClick();
          setOpen((prev) => !prev);
        }}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-[11px] font-black cursor-pointer"
      >
        <span>
          يوجد طلب قديم على الجهاز ده (<span dir="ltr" className="">#{order.orderCode}</span>)
          لسه ما وصلش للإدارة
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          strokeWidth={2}
        />
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-[11px] font-bold leading-relaxed opacity-80">
            الطلب ده محفوظ على الجهاز ده بس ومش ظاهر في حسابك
            {order.brandName ? <> — متجر «{order.brandName}»</> : null}
            {order.slug ? (
              <>
                {' '}(<span dir="ltr" className="">/store/{order.slug}</span>)
              </>
            ) : null}
            . ابعته عشان يظهر في مواقعي وطلباتك ويوصل للإدارة، أو احذفه لو مش محتاجه.
          </p>
          <TurnstileWidget
            action="order_resend"
            onToken={(token) => {
              turnstileTokenRef.current = token;
              setTurnstileReady(Boolean(token));
            }}
            resetRef={turnstileResetRef}
            theme={isDarkMode ? 'dark' : 'light'}
            language="ar"
            className="flex justify-center"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy !== null || !turnstileReady}
              onClick={() => void handleUpload()}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black bg-[#C2410C] hover:bg-[#9A3412] text-white disabled:opacity-60 cursor-pointer"
            >
              {busy === 'upload' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              {busy === 'upload' ? 'جاري الإرسال...' : 'إرسال الطلب للإدارة'}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleDelete}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black border-2 disabled:opacity-60 cursor-pointer ${
                isDarkMode
                  ? 'border-zinc-600 text-zinc-200 hover:bg-zinc-800'
                  : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              حذف
            </button>
          </div>
          {note && (
            <p
              role="status"
              className={`text-[11px] font-bold leading-relaxed ${
                note.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {note.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

/** All quarantined notices for one surface (usually zero or one). */
export const UnsyncedLocalOrderNotices: React.FC<{
  orders: UnsyncedLocalOrder[];
  isDarkMode: boolean;
  onChanged?: () => void;
}> = ({ orders, isDarkMode, onChanged }) => {
  if (orders.length === 0) return null;
  return (
    <div className="space-y-1.5">
      {orders.map((order) => (
        <UnsyncedLocalOrderNotice
          key={order.orderCode}
          order={order}
          isDarkMode={isDarkMode}
          onChanged={onChanged}
        />
      ))}
    </div>
  );
};
