import React, { useState, useEffect, useRef } from 'react';
import { ShieldCheck, Lock, Eye, EyeOff, KeyRound, CheckCircle2, Copy, Check, AlertCircle, X } from 'lucide-react';
import { playCashSound, playClick } from '../utils/soundEffects';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import {
  initGoogleIdentity,
  renderGoogleOfficialButton,
  getActiveGoogleClientId,
} from '../services/googleAuthService';
import { useLanguage } from '../i18n';
import { PLATFORM_ADMIN_EMAIL, isPlatformAdminEmail } from '../../config/admin-auth';

interface SecretAdminGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  isDarkMode?: boolean;
}

const STORAGE_ADMIN_AUTH = 'sketch_admin_authenticated';
const STORAGE_ADMIN_EMAIL = 'sketch_admin_email';
// M4: the HMAC session token minted by POST /api/admin/login. The
// password itself is NEVER stored or checked in the browser —
// login is an API call only, against the cloud credential.
const STORAGE_ADMIN_TOKEN = 'sketch_admin_session_token';
const STORAGE_ADMIN_AUTH_EXPIRES = 'sketch_admin_auth_expires';

/** M3 single-admin lock (config/admin-auth.ts). Compat alias. */
export const AUTHORIZED_OWNER_EMAIL = PLATFORM_ADMIN_EMAIL;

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

/** Decode (NOT verify — the server verifies) the token payload. */
const decodeAdminTokenClaims = (
  token: string,
): { email: string; exp: number } | null => {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return null;
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as { email?: unknown; exp?: unknown };
    if (typeof claims.email !== 'string' || typeof claims.exp !== 'number') return null;
    return { email: claims.email.trim().toLowerCase(), exp: claims.exp };
  } catch {
    return null;
  }
};

/** Email of the Google account currently signed in on this device. */
const currentGoogleEmail = (): string => {
  try {
    const raw = localStorage.getItem('sketch_customer_google_account');
    if (!raw) return '';
    const profile = JSON.parse(raw) as { email?: unknown };
    return typeof profile.email === 'string' ? profile.email.trim().toLowerCase() : '';
  } catch {
    return '';
  }
};

/** The stored HMAC admin session token ('' when none/expired). */
export const getAdminSessionToken = (): string => {
  try {
    const token =
      localStorage.getItem(STORAGE_ADMIN_TOKEN) ||
      sessionStorage.getItem(STORAGE_ADMIN_TOKEN) ||
      '';
    if (!token) return '';
    const claims = decodeAdminTokenClaims(token);
    if (!claims || !isPlatformAdminEmail(claims.email) || Date.now() > claims.exp) {
      return '';
    }
    return token;
  } catch {
    return '';
  }
};

/**
 * Device admin session check (M3+M4): true ONLY with a live
 * /api/admin/login token for kelshafie8743@gmail.com, and never
 * while a DIFFERENT Google account is signed in on this device
 * (no auto access for other Google emails — the لوحة تحكم المنصة
 * entry stays out of the DOM for them). A legacy remembered flag
 * without a token grants nothing.
 */
export const isDeviceAdminAuthenticated = (): boolean => {
  try {
    if (!getAdminSessionToken()) {
      // Legacy flag / expired token: clear so it can never revive.
      localStorage.removeItem(STORAGE_ADMIN_AUTH);
      localStorage.removeItem(STORAGE_ADMIN_AUTH_EXPIRES);
      localStorage.removeItem(STORAGE_ADMIN_TOKEN);
      sessionStorage.removeItem(STORAGE_ADMIN_TOKEN);
      return false;
    }
    const googleEmail = currentGoogleEmail();
    if (googleEmail && !isPlatformAdminEmail(googleEmail)) return false;
    return true;
  } catch {
    return false;
  }
};

/** Persist a login-minted token (remember = local, else session). */
export const storeAdminSession = (
  token: string,
  expiresAt: string,
  rememberDevice = true,
): void => {
  try {
    const claims = decodeAdminTokenClaims(token);
    if (!claims || !isPlatformAdminEmail(claims.email)) return;
    const store = rememberDevice ? localStorage : sessionStorage;
    const other = rememberDevice ? sessionStorage : localStorage;
    other.removeItem(STORAGE_ADMIN_TOKEN);
    store.setItem(STORAGE_ADMIN_TOKEN, token);
    localStorage.setItem(STORAGE_ADMIN_AUTH, 'true');
    localStorage.setItem(STORAGE_ADMIN_EMAIL, PLATFORM_ADMIN_EMAIL);
    localStorage.setItem(
      STORAGE_ADMIN_AUTH_EXPIRES,
      String(Date.parse(expiresAt) || claims.exp),
    );
  } catch {}
};

export const setDeviceAdminAuthenticated = (auth: boolean): void => {
  if (auth) return; // access is granted only via storeAdminSession()
  try {
    localStorage.removeItem(STORAGE_ADMIN_AUTH);
    localStorage.removeItem(STORAGE_ADMIN_AUTH_EXPIRES);
    localStorage.removeItem(STORAGE_ADMIN_EMAIL);
    localStorage.removeItem(STORAGE_ADMIN_TOKEN);
    sessionStorage.removeItem(STORAGE_ADMIN_TOKEN);
  } catch {}
};

/**
 * POST /api/admin/login — the ONLY frontend login path. The server
 * enforces the single admin email and verifies the password
 * against the cloud credential (admin_settings.admin_credentials);
 * no password is stored or compared in the browser.
 */
export interface AdminLoginResult {
  ok: boolean;
  messageAr: string;
  token?: string;
  expiresAt?: string;
}

export const adminLoginViaApi = async (
  payload: { email: string; password: string } | { credential: string },
): Promise<AdminLoginResult> => {
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      token?: string;
      expiresAt?: string;
      messageAr?: string;
    } | null;
    if (!res.ok || !data?.ok || !data.token) {
      return {
        ok: false,
        messageAr: data?.messageAr || 'تسجيل دخول الأدمن فشل — حاول تاني.',
      };
    }
    return { ok: true, messageAr: '', token: data.token, expiresAt: data.expiresAt || '' };
  } catch {
    return {
      ok: false,
      messageAr: 'خدمة تسجيل دخول الأدمن مش متاحة دلوقتي — اتأكد من الاتصال وحاول تاني.',
    };
  }
};

// M10 audit: record the gate login (dynamic import keeps the audit
// module out of the public bundle's critical path; local mirror
// records it even without a Supabase session).
const logGateLogin = (via: string, email?: string): void => {
  void import('../lib/admin/auditLog')
    .then(({ logAdminAction }) =>
      logAdminAction(
        'ADMIN_LOGIN',
        'settings',
        email ? `تسجيل دخول أدمن من البوابة (${email})` : 'تسجيل دخول أدمن من البوابة',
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

  const [adminEmail, setAdminEmail] = useState(PLATFORM_ADMIN_EMAIL);
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [successUser, setSuccessUser] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState<'google' | 'password'>('google');
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);

  // Lock scrolling only while the modal is actually open. The component
  // stays mounted (it returns null when closed), so locking
  // unconditionally would lock the whole page from the moment it loads.
  useBodyScrollLock(isOpen);

  // Initialize Google Identity for Admin Verification
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    const clientId = getActiveGoogleClientId();

    const handleGoogleSuccess = (profile: any, credential?: string) => {
      if (!mounted) return;
      const email = (profile.email || '').toLowerCase().trim();

      // M3 single-admin lock: any other Google email is refused
      // here AND by /api/admin/login (403) — no auto access.
      if (!isPlatformAdminEmail(email)) {
        setErrorMsg(t('gate.019', { email, owner: AUTHORIZED_OWNER_EMAIL }));
        return;
      }
      // Mint the HMAC session token server-side (credential is
      // verified by the API; the browser never grants itself).
      void (async () => {
        setLoginBusy(true);
        const result = credential
          ? await adminLoginViaApi({ credential })
          : { ok: false, messageAr: t('gate.002') };
        if (!mounted) return;
        setLoginBusy(false);
        if (!result.ok || !result.token) {
          setErrorMsg(result.messageAr || t('gate.002'));
          return;
        }
        playCashSound();
        setIsSuccess(true);
        setSuccessUser(`${profile.name} (${email})`);
        storeAdminSession(result.token, result.expiresAt || '', rememberDevice);
        logGateLogin('google-gate', email);
        window.dispatchEvent(
          new CustomEvent('sketch-client-google-change', { detail: profile }),
        );
        setTimeout(() => {
          onSuccess();
        }, 1200);
      })();
    };

    const tryInitGoogle = () => {
      const ok = initGoogleIdentity(handleGoogleSuccess, clientId);
      if (ok && googleBtnContainerRef.current) {
        // Clear before re-render: the effect re-runs on language/theme
        // change, and renderButton appends a new button each call.
        googleBtnContainerRef.current.innerHTML = '';
        renderGoogleOfficialButton(googleBtnContainerRef.current, {
          theme: isDarkMode ? 'filled_black' : 'outline',
          size: 'large',
          text: 'signin_with',
          width: 320,
          locale: lang,
        });
      }
    };

    // Retry briefly if SDK loading
    const timer = setTimeout(tryInitGoogle, 300);
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [isOpen, isDarkMode, onSuccess, lang]);

  if (!isOpen) return null;

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    // M4: API-only login. The server enforces the single admin
    // email and verifies against the cloud credential; nothing is
    // compared or stored in localStorage here.
    void (async () => {
      setLoginBusy(true);
      const result = await adminLoginViaApi({
        email: adminEmail.trim().toLowerCase(),
        password,
      });
      setLoginBusy(false);
      if (!result.ok || !result.token) {
        setErrorMsg(result.messageAr || t('gate.002'));
        return;
      }
      playCashSound();
      setIsSuccess(true);
      setSuccessUser(t('gate.001'));
      storeAdminSession(result.token, result.expiresAt || '', rememberDevice);
      setPassword('');
      logGateLogin('password-gate', PLATFORM_ADMIN_EMAIL);
      setTimeout(() => {
        onSuccess();
      }, 900);
    })();
  };

  const secretLinkFull = `${typeof window !== 'undefined' ? window.location.origin : 'https://sketchorder.vercel.app'}/#secret-admin`;

  const handleCopySecretLink = () => {
    playClick();
    navigator.clipboard.writeText(secretLinkFull);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center overflow-y-auto overscroll-contain p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className={`w-full max-w-md m-auto p-6 sm:p-8 rounded-3xl border-3 sketch-border-2 shadow-2xl relative transition-all ${
          isDarkMode
            ? 'bg-[#18181B] border-amber-500/70 text-zinc-100 shadow-[6px_6px_0px_#FAF8F5]'
            : 'bg-white border-[#0F0F0F] text-slate-900 shadow-[6px_6px_0px_#0F0F0F]'
        }`}
      >
        {/* Top Header Badge */}
        <div className="flex items-center justify-between mb-5 pb-4 border-b border-dashed border-zinc-700/30">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border-2 border-amber-500 flex items-center justify-center text-amber-500 sketch-border-circle shadow-inner">
              <Lock className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <span className="text-[10px] font-black tracking-widest uppercase bg-amber-500/20 text-amber-600 dark:text-amber-400 px-2.5 py-0.5 rounded-full border border-amber-500/30">
                SECRET VAULT ACCESS
              </span>
              <h2 className="text-lg font-black mt-0.5">{t('gate.006')}</h2>
            </div>
          </div>
          <button
            onClick={() => {
              playClick();
              onClose();
            }}
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-1 rounded-xl transition-colors"
            title={t('gate.003')}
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
            <p className="text-xs text-zinc-400 font-bold">{t('gate.008')}{' '}<span className="text-amber-400 font-mono">{successUser}</span>
            </p>
            <p className="text-[11px] text-zinc-500">{t('gate.009')}</p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Owner email requirement banner */}
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200 space-y-1.5">
              <div className="flex items-center gap-2 font-black">
                <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
                <span>{t('gate.010')}</span>
              </div>
              <p className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-1 rounded-lg border border-amber-500/20 text-center" dir="ltr">
                {AUTHORIZED_OWNER_EMAIL}
              </p>
              <p className="text-[10px] opacity-80 leading-relaxed">{t('gate.011')}</p>
            </div>

            {/* Error Message Box */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs font-bold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
            )}

            {/* Method Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-black">
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setActiveTab('google');
                  setErrorMsg('');
                }}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition-all ${
                  activeTab === 'google'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <GoogleGIcon />
                <span>{t('gate.012')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setActiveTab('password');
                  setErrorMsg('');
                }}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  activeTab === 'password'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{t('gate.013')}</span>
              </button>
            </div>

            {/* TAB 1: GOOGLE SIGN-IN */}
            {activeTab === 'google' && (
              <div className="space-y-4 text-center py-2">
                <div className="flex flex-col items-center justify-center min-h-[50px]">
                  <div ref={googleBtnContainerRef} className="mx-auto flex justify-center"></div>
                </div>

                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{t('gate.014')}{' '}<strong className="text-zinc-800 dark:text-zinc-200">{AUTHORIZED_OWNER_EMAIL}</strong>
                </p>

                <label className="flex items-center justify-center gap-2 cursor-pointer text-xs select-none">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded-md cursor-pointer"
                  />
                  <span className="text-zinc-600 dark:text-zinc-300 font-medium">{t('gate.016')}</span>
                </label>
              </div>
            )}

            {/* TAB 2: MASTER PASSWORD OVERRIDE */}
            {activeTab === 'password' && (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-black mb-1.5">
                    <span>{t('admin.022')}</span>
                  </label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    required
                    dir="ltr"
                    autoComplete="username"
                    className={`w-full px-4 py-3 rounded-2xl border-2 text-sm font-mono transition-all focus:outline-hidden ${
                      isDarkMode
                        ? 'bg-zinc-900 border-zinc-700 text-white focus:border-amber-500'
                        : 'bg-zinc-50 border-zinc-300 text-zinc-900 focus:border-amber-500'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-black mb-1.5 flex items-center justify-between">
                    <span>{t('gate.015')}</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('gate.004')}
                      required
                      autoFocus
                      className={`w-full px-4 py-3 pl-11 rounded-2xl border-2 text-sm font-mono tracking-wider transition-all focus:outline-hidden ${
                        isDarkMode
                          ? 'bg-zinc-900 border-zinc-700 text-white focus:border-amber-500'
                          : 'bg-zinc-50 border-zinc-300 text-zinc-900 focus:border-amber-500'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs select-none">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded-md cursor-pointer"
                  />
                  <span className="text-zinc-600 dark:text-zinc-300 font-medium">{t('gate.016')}</span>
                </label>

                <div className="pt-2 flex gap-2">
                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="flex-1 py-3 px-4 bg-amber-500 hover:bg-amber-600 active:scale-98 text-slate-950 font-black rounded-2xl border-2 border-amber-600 shadow-md transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{t('gate.017')}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Secret Link Display & 1-Click Copy */}
            <div className="pt-3 border-t border-zinc-700/20 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
                <span>{t('gate.018')}</span>
                <button
                  type="button"
                  onClick={handleCopySecretLink}
                  className="text-amber-500 hover:text-amber-600 flex items-center gap-1 font-mono text-[11px]"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? t('portal.063') : t('gate.005')}</span>
                </button>
              </div>
              <div
                className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-800 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 truncate select-all cursor-pointer"
                onClick={handleCopySecretLink}
                dir="ltr"
              >
                {secretLinkFull}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
