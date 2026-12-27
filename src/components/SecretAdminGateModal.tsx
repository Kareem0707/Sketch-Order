import React, { useState, useEffect, useRef } from 'react';
import '../platform.css';
import { ShieldCheck, Lock, Eye, EyeOff, KeyRound, CheckCircle2, Copy, Check, AlertCircle, X, Loader2 } from 'lucide-react';
import { playCashSound, playClick } from '../utils/soundEffects';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
import {
  initGoogleIdentity,
  removeGoogleIdentityHandler,
  storeGoogleProfile,
  renderGoogleOfficialButton,
  getActiveGoogleClientId,
  loadGoogleIdentityScript,
} from '../services/googleAuthService';
import { useLanguage } from '../i18n';
import type { GoogleUserProfile } from '../types';
import {
  adminLoginViaApi,
  fetchAdminSession,
} from '../lib/adminSession';
import { TurnstileWidget } from './security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../utils/turnstile-loader';
// Task A: session helpers moved to lib/adminSession.ts (so the App
// shell need not import this modal); re-exported for compat.
// Stage 1 M5: cookie-only session — no token is stored or read in
// JS, and no owner email exists client-side to compare or display.
export {
  adminLoginViaApi,
  adminLogoutViaApi,
  getAdminSessionToken,
  isDeviceAdminAuthenticated,
  setDeviceAdminAuthenticated,
  storeAdminSession,
  type AdminLoginResult,
} from '../lib/adminSession';
import { getAdminGateUrl } from '../config/siteUrl';

interface SecretAdminGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  isDarkMode?: boolean;
}

const GoogleGIcon = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.15C3.25 21.36 7.34 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.26C.46 8.16 0 9.94 0 12s.46 3.84 1.26 5.42l4.02-3.15z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.25 2.64 1.26 6.58l4.02 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
    />
  </svg>
);

// M10 audit: record the gate login (dynamic import keeps the audit
// module out of the public bundle's critical path; local mirror
// records it even without a Supabase session). No email is logged
// from the client — the server audit is authoritative.
const logGateLogin = (via: string): void => {
  void import('../lib/admin/auditLog')
    .then(({ logAdminAction }) =>
      logAdminAction(
        'ADMIN_LOGIN',
        'settings',
        'تسجيل دخول أدمن من البوابة',
        { via },
      ),
    )
    .catch(() => undefined);
};

export const SecretAdminGateModal: React.FC<SecretAdminGateModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  isDarkMode = false,
}) => {
  const { t, lang } = useLanguage();

  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [successUser, setSuccessUser] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  // S2c: Google is the primary path; password is a secondary toggle.
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  // 429 (rate_limited / admin_login_locked): disable + countdown
  // from Retry-After; no localStorage lockout counters.
  const [retryAfterSec, setRetryAfterSec] = useState(0);
  useEffect(() => {
    if (retryAfterSec <= 0) return;
    const id = window.setInterval(
      () => setRetryAfterSec((v) => Math.max(0, v - 1)),
      1000,
    );
    return () => window.clearInterval(id);
  }, [retryAfterSec > 0]);
  // Cookie-session probe on open: a valid cookie enters directly
  // (no re-login), so Kareem's entry survives reloads/devices with
  // a live session. 'checking' avoids flashing the login form.
  const [sessionCheck, setSessionCheck] = useState<'checking' | 'done'>('checking');
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);
  // Module 1 Turnstile (admin_login): one fresh token for either
  // path; submit stays disabled until it exists (fail-closed).
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const retryAfterRef = useRef(0);
  retryAfterRef.current = retryAfterSec;

  // Lock scrolling only while the modal is actually open. The component
  // stays mounted (it returns null when closed), so locking
  // unconditionally would lock the whole page from the moment it loads.
  useBodyScrollLock(isOpen);
  useOverlayHistory(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    setSessionCheck('checking');
    setAdminEmail('');
    setPassword('');
    setShowPasswordForm(false);
    setErrorMsg('');
    setIsSuccess(false);
    void fetchAdminSession(true)
      .then((session) => {
        if (!mounted) return;
        if (session.authenticated) {
          onSuccessRef.current();
          return;
        }
        setSessionCheck('done');
      })
      .catch(() => {
        if (mounted) setSessionCheck('done');
      });
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  // Initialize Google Identity for Admin Verification
  useEffect(() => {
    if (!isOpen || sessionCheck !== 'done') return;

    let mounted = true;
    const clientId = getActiveGoogleClientId();

    const handleGoogleSuccess = (profile: GoogleUserProfile, credential?: string) => {
      if (!mounted) return;
      // No client-side email comparison: the credential is verified
      // server-side against the owner env; a non-owner account gets
      // the same generic 401 as any other credential failure.
      if (retryAfterRef.current > 0) return;
      if (turnstileLocalBlock('admin_login', turnstileTokenRef.current)) {
        setErrorMsg(TURNSTILE_WAIT_AR);
        return;
      }
      void (async () => {
        setLoginBusy(true);
        setErrorMsg('');
        const result = credential
          ? await adminLoginViaApi({
              credential,
              turnstileToken: turnstileTokenRef.current ?? undefined,
            })
          : { ok: false, status: 0, messageAr: t('gate.002') };
        turnstileResetRef.current?.();
        if (!mounted) return;
        setLoginBusy(false);
        if (!result.ok) {
          if (result.status === 429 && result.retryAfterSec) {
            setRetryAfterSec(result.retryAfterSec);
          }
          setErrorMsg(result.messageAr || t('gate.002'));
          return;
        }
        // Only a server-verified owner becomes platform identity.
        storeGoogleProfile(profile);
        playCashSound();
        setIsSuccess(true);
        setSuccessUser(profile.name || '');
        logGateLogin('google-gate');
        window.dispatchEvent(
          new CustomEvent('sketch-client-google-change', { detail: profile }),
        );
        setTimeout(() => {
          onSuccessRef.current();
        }, 1200);
      })();
    };

    const tryInitGoogle = () => {
      const ok = initGoogleIdentity(handleGoogleSuccess, clientId, { persistIdentity: false });
      if (ok && googleBtnContainerRef.current) {
        // Clear before re-render: the effect re-runs on language/theme
        // change, and renderButton appends a new button each call.
        googleBtnContainerRef.current.innerHTML = '';
        renderGoogleOfficialButton(googleBtnContainerRef.current, {
          theme: isDarkMode ? 'filled_black' : 'outline',
          size: 'large',
          text: 'signin_with',
          width: 280,
          locale: lang,
        });
      }
    };

    // Lazy GSI (Task C): load the script on demand (admin gate is a
    // platform/auth surface), then render the button.
    void loadGoogleIdentityScript().then(() => {
      if (mounted) tryInitGoogle();
    });
    return () => {
      mounted = false;
      removeGoogleIdentityHandler(handleGoogleSuccess);
    };
  }, [isOpen, sessionCheck, isDarkMode, lang, t]);

  // Escape closes like the × (never mid-login / on the success
  // beat). Backdrop click is wired on the overlay below.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loginBusy && !isSuccess) {
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loginBusy, isSuccess]);

  if (!isOpen) return null;

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (retryAfterSec > 0) return;
    setErrorMsg('');
    if (turnstileLocalBlock('admin_login', turnstileTokenRef.current)) {
      setErrorMsg(TURNSTILE_WAIT_AR);
      return;
    }
    // API-only login: the server verifies against the cloud
    // credential and sets the HttpOnly cookie; nothing is compared
    // or stored in web storage here, and failures are generic.
    void (async () => {
      setLoginBusy(true);
      const result = await adminLoginViaApi({
        email: adminEmail.trim().toLowerCase(),
        password,
        turnstileToken: turnstileTokenRef.current ?? undefined,
      });
      turnstileResetRef.current?.();
      setLoginBusy(false);
      if (!result.ok) {
        if (result.status === 429 && result.retryAfterSec) {
          setRetryAfterSec(result.retryAfterSec);
        }
        setErrorMsg(result.messageAr || t('gate.002'));
        return;
      }
      playCashSound();
      setIsSuccess(true);
      setSuccessUser(t('gate.001'));
      setPassword('');
      logGateLogin('password-gate');
      setTimeout(() => {
        onSuccessRef.current();
      }, 900);
    })();
  };

  const secretLinkFull = getAdminGateUrl();

  const handleCopySecretLink = () => {
    playClick();
    navigator.clipboard.writeText(secretLinkFull);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const inputCls = `w-full min-w-0 px-4 py-3 rounded-2xl border-2 text-base transition-all focus:outline-hidden ${
    isDarkMode
      ? 'bg-zinc-900 border-zinc-700 text-white focus:border-[#F97316]'
      : 'bg-zinc-50 border-zinc-300 text-zinc-900 focus:border-[#F97316]'
  }`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center overflow-y-auto overscroll-contain p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loginBusy && !isSuccess) onClose();
      }}
    >
      <div
        className={`w-full max-w-[420px] m-auto py-6 sm:py-8 rounded-3xl border-3 sketch-border-2 shadow-2xl relative transition-all ${
          isDarkMode
            ? 'bg-[#18181B] border-[#F97316]/70 text-zinc-100 shadow-[6px_6px_0px_#FAF8F5]'
            : 'bg-white border-[#0F0F0F] text-slate-900 shadow-[6px_6px_0px_#0F0F0F]'
        }`}
      >
        {/* M4: single-column gate, capped + padded so 360/390/430px
            viewports never overflow sideways. */}
        <div className="flex flex-col gap-4 w-full max-w-[420px] mx-auto px-4">
          {/* Top Header Badge */}
          <div className="flex items-center justify-between pb-4 border-b border-dashed border-zinc-700/30">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 shrink-0 rounded-2xl bg-[#F97316]/15 border-2 border-[#F97316] flex items-center justify-center text-[#C2410C] sketch-border-circle shadow-inner">
                <Lock className="w-5 h-5 animate-pulse" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-black tracking-widest uppercase bg-[#F97316]/15 text-[#C2410C] dark:text-[#E88B4D] px-2.5 py-0.5 rounded-full border border-[#F97316]/30">
                  SKETCH ORDER
                </span>
                <h2 className="text-lg font-black mt-0.5 w-full min-w-0 text-start leading-relaxed">{t('gate.006')}</h2>
              </div>
            </div>
            <button
              onClick={() => {
                playClick();
                onClose();
              }}
              className="shrink-0 text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-1 rounded-xl transition-colors"
              title={t('gate.003')}
              aria-label={t('gate.003')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {isSuccess ? (
            <div className="py-8 text-center space-y-4 animate-in zoom-in-95 duration-300">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center text-emerald-500">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-black text-emerald-500">{t('gate.007')}</h3>
              <p className="text-xs text-zinc-400 font-bold w-full min-w-0 leading-relaxed">{t('gate.008')}{' '}<span className="text-[#E88B4D]">{successUser}</span>
              </p>
              <p className="text-[11px] text-zinc-500 w-full min-w-0 leading-relaxed">{t('gate.009')}</p>
            </div>
          ) : sessionCheck === 'checking' ? (
            <div className="py-10 flex flex-col items-center gap-3" aria-busy="true">
              <Loader2 className="w-6 h-6 animate-spin text-[#C2410C] dark:text-[#E88B4D]" />
              <p className="text-xs font-bold text-zinc-500 w-full min-w-0 text-center leading-relaxed">
                {lang === 'ar' ? 'جاري التحقق من الجلسة…' : 'Checking your session…'}
              </p>
            </div>
          ) : (
            <>
              {/* Neutral owner-access copy (no email anywhere). */}
              <div className="p-3.5 rounded-2xl bg-[#F97316]/10 border border-[#F97316]/25 text-[#9A3412] dark:text-[#FDBA74]">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" />
                  <p className="text-xs font-bold w-full min-w-0 text-start leading-relaxed">{t('gate.011')}</p>
                </div>
              </div>

              {/* Error Message Box */}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="w-full min-w-0 text-start leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {retryAfterSec > 0 && (
                <p className="text-xs font-black text-amber-600 dark:text-amber-400 w-full min-w-0 text-center leading-relaxed" role="status">
                  {lang === 'ar'
                    ? `محاولات كتير — استنى ${retryAfterSec} ثانية وحاول تاني.`
                    : `Too many attempts — wait ${retryAfterSec}s and try again.`}
                </p>
              )}

              {/* Turnstile: own centered block above every submit,
                  never in a row with text. */}
              <div className="w-full flex justify-center">
                <div className="w-[300px] max-w-full min-h-[65px] overflow-hidden">
                  <TurnstileWidget
                    action="admin_login"
                    onToken={(token) => {
                      turnstileTokenRef.current = token;
                      setTurnstileToken(token);
                    }}
                    resetRef={turnstileResetRef}
                    theme={isDarkMode ? 'dark' : 'light'}
                    language={lang}
                    className="flex justify-center"
                  />
                </div>
              </div>

              {/* PRIMARY: Google sign-in, prominent. */}
              <div className="flex flex-col items-center gap-3 w-full">
                <div className="flex items-center gap-2 text-sm font-black">
                  <GoogleGIcon />
                  <span className="min-w-0 text-start leading-relaxed">{t('gate.012')}</span>
                </div>
                <div className="flex flex-col items-center justify-center min-h-[50px] w-full">
                  <div ref={googleBtnContainerRef} className="mx-auto flex justify-center max-w-full overflow-hidden"></div>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 w-full min-w-0 text-center leading-relaxed">
                  {t('gate.014')}
                </p>
              </div>

              {/* SECONDARY: password toggle. */}
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setShowPasswordForm((v) => !v);
                  setErrorMsg('');
                }}
                aria-expanded={showPasswordForm}
                className="w-full py-2.5 px-4 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 text-xs font-black text-zinc-600 dark:text-zinc-300 flex items-center justify-center gap-1.5 transition-colors hover:border-[#F97316]"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span className="min-w-0 leading-relaxed">
                  {lang === 'ar' ? 'دخول بديل بكلمة السر' : 'Alternative sign-in with password'}
                </span>
              </button>

              {showPasswordForm && (
                <form onSubmit={handlePasswordSubmit} autoComplete="off" className="flex flex-col gap-4 w-full">
                  <div className="w-full min-w-0">
                    <label className="block text-xs font-black mb-1.5 w-full min-w-0 text-start leading-relaxed">
                      <span>{t('admin.022')}</span>
                    </label>
                    <input
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      required
                      dir="ltr"
                      autoComplete="off" name="sketch-admin-owner-email" data-lpignore="true" data-1p-ignore="true"
                      className={inputCls}
                    />
                  </div>
                  <div className="w-full min-w-0">
                    <label className="block text-xs font-black mb-1.5 w-full min-w-0 text-start leading-relaxed">
                      <span>{t('gate.015')}</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t('gate.004')}
                        required
                        autoComplete="off" name="sketch-admin-owner-password" data-lpignore="true" data-1p-ignore="true"
                        className={`${inputCls} pl-11 tracking-wider`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loginBusy || !turnstileToken || retryAfterSec > 0}
                    className="w-full py-3 px-4 bg-[#C2410C] hover:bg-[#C2410C] active:scale-98 text-white font-black rounded-2xl border-2 border-[#9A3412] shadow-md transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span className="min-w-0 leading-relaxed">{t('gate.017')}</span>
                  </button>
                </form>
              )}

              {/* Secret Link Display & 1-Click Copy */}
              <div className="pt-3 border-t border-zinc-700/20 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <span className="min-w-0 text-start leading-relaxed">{t('gate.018')}</span>
                  <button
                    type="button"
                    onClick={handleCopySecretLink}
                    className="shrink-0 text-[#C2410C] hover:text-[#C2410C] flex items-center gap-1 text-[11px]"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? t('portal.063') : t('gate.005')}</span>
                  </button>
                </div>
                <div
                  className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 text-[11px] text-zinc-700 dark:text-zinc-300 truncate select-all cursor-pointer"
                  onClick={handleCopySecretLink}
                  dir="ltr"
                >
                  {secretLinkFull}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
