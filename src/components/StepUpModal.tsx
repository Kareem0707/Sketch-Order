import React from 'react';
import { STEP_UP_EVENT, resolveStepUpToken, type StepUpRequest } from '../lib/stepUpClient';

// Email-OTP step-up modal: opens on STEP_UP_REQUIRED, requests a
// challenge bound to action+payload_hash, verifies, resolves the
// single-use token in memory only (never storage).
export const StepUpModal: React.FC = () => {
  const [req, setReq] = React.useState<StepUpRequest | null>(null);
  const [challengeId, setChallengeId] = React.useState('');
  const [code, setCode] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [cooldown, setCooldown] = React.useState(0);

  const sendCode = React.useCallback(async (r: StepUpRequest) => {
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/auth/step-up/challenge', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: r.action, payload_digest: r.payloadHash }),
      });
      const data = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok || !data.challengeId) {
        setErr(typeof data.messageAr === 'string' ? data.messageAr : 'معرفناش نبعت الكود — سجّل دخول حديث من البوابة وحاول تاني.');
        if (res.status === 429) setCooldown(60);
      } else { setChallengeId(String(data.challengeId)); setCooldown(60); }
    } catch { setErr('مفيش اتصال بالسيرفر دلوقتي.'); }
    setBusy(false);
  }, []);

  React.useEffect(() => {
    const on = (e: Event) => {
      const r = (e as CustomEvent<StepUpRequest>).detail;
      setReq(r); setCode(''); setChallengeId(''); void sendCode(r);
    };
    window.addEventListener(STEP_UP_EVENT, on);
    return () => window.removeEventListener(STEP_UP_EVENT, on);
  }, [sendCode]);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, [cooldown > 0]);

  if (!req) return null;
  const close = (token: string | null) => { setReq(null); resolveStepUpToken(token); };
  const verify = async () => {
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/auth/step-up/verify', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId, code: code.trim() }),
      });
      const data = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (res.ok && data.stepUpToken) close(String(data.stepUpToken));
      else setErr(typeof data.messageAr === 'string' ? data.messageAr : 'الكود مش صحيح أو منتهي.');
    } catch { setErr('مفيش اتصال بالسيرفر دلوقتي.'); }
    setBusy(false);
  };
  return (
    <div dir="rtl" className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="تحقق إضافي">
      <div className="w-full max-w-sm rounded-2xl border-[1.5px] border-[#141517] bg-white p-5 shadow-[4px_4px_0_#141517]">
        <h2 className="text-base font-black">تحقق إضافي — Step-Up Verification</h2>
        <p className="mt-1 text-xs font-bold text-[#5A5E68]">بعتنا كود 6 أرقام لإيميلك المسجل. الكود صالح 5 دقائق ومرتبط بالإجراء ده بس.</p>
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric" autoComplete="one-time-code" dir="ltr" placeholder="------"
          className="mt-4 w-full rounded-xl border border-[#E6E3DC] px-3 py-3 text-center text-xl font-black tracking-[0.4em] outline-none focus:border-[#F97316]" />
        {err ? <p className="mt-2 text-xs font-black text-red-700">{err}</p> : null}
        <div className="mt-4 flex gap-2">
          <button type="button" disabled={busy || code.length !== 6 || !challengeId} onClick={() => void verify()}
            className="flex-1 rounded-xl bg-[#F97316] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">تأكيد</button>
          <button type="button" disabled={busy || cooldown > 0} onClick={() => void sendCode(req)}
            className="rounded-xl border border-[#E6E3DC] px-4 py-2.5 text-sm font-black disabled:opacity-50">
            {cooldown > 0 ? `إعادة (${cooldown})` : 'إعادة إرسال'}</button>
          <button type="button" onClick={() => close(null)}
            className="rounded-xl border border-[#E6E3DC] px-4 py-2.5 text-sm font-black">إلغاء</button>
        </div>
      </div>
    </div>
  );
};
export default StepUpModal;
