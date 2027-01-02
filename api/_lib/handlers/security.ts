// Part 2 tailored security routes (router-registered, no new
// serverless function): step-up Email OTP, emergency freeze
// (prefetch-safe), revoke-all for admin/partner/merchant.
// All degradable pre-SQL: challenge answers 503 step_up_unavailable
// until migration + STEP_UP_PEPPER exist; freshness gate remains.
import { randomUUID } from 'node:crypto';
import {
  getAdminSupabase, header, isSameOrigin, parseBody, str,
  supabaseRest, supabaseServiceConfig, verifyGoogleIdToken, verifyUser,
  type ApiRequest, type ApiResponse,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { adminOwnerEmail } from '../admin-owner.ts';
import {
  adminSessionClearCookieHeaders, bumpAdminSessionVersion,
} from '../admin-session.ts';
import {
  partnerSessionClearCookieHeader, partnerSessionCookieValue,
  verifyPartnerSessionToken,
} from '../coupon-analytics.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';
import { checkDurableRateLimitStrict } from '../durable-rate-limit.ts';
import { trustedClientIp } from '../rate-limit.ts';
import { sendNotificationEmail } from '../email.ts';
import {
  constantTimeHexEqual, generateOtpCode, isCriticalAction,
  newStepUpToken, otpHash, payloadHash, stepUpConfigured,
  stepUpTokenHash, type CriticalAction,
} from '../step-up.ts';
import {
  bumpPartnerSessionVersion, freezeTokenHash, logSecurityEvent,
  upsertUserSecurityState,
} from '../security-state.ts';
import { sendSecurityAlert } from '../security-alert.ts';


// Fallback challenge/token store in admin_settings (service_role
// already granted there) for when step_up_* table grants are not
// yet applied live — OTP must not dead-end on a missing GRANT.
// Keys are guarded in admin-data; values hold hashes only.
import { createHash } from 'node:crypto';
const fbKey = (kind: string, id: string): string => `step_up_${kind}_${id}`;
const fbLastKey = (t: string, id: string, a: string): string =>
  `step_up_last_${createHash('sha256').update(`${t}:${id}:${a}`).digest('hex').slice(0, 32)}`;
type Cfg = NonNullable<ReturnType<typeof supabaseServiceConfig>>;
async function fbRead(cfg: Cfg, key: string): Promise<Record<string, unknown> | null> {
  const r = await supabaseRest(cfg,
    `admin_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`, {}, 4000);
  const row = r.ok && Array.isArray(r.data) ? r.data[0] as Record<string, unknown> : null;
  return row && row.value && typeof row.value === 'object'
    ? row.value as Record<string, unknown> : null;
}
async function fbWrite(cfg: Cfg, key: string, value: Record<string, unknown>): Promise<boolean> {
  const r = await supabaseRest(cfg, 'admin_settings?on_conflict=key', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ key, value }),
  }, 4000);
  return r.ok;
}
async function fbCas(cfg: Cfg, key: string, oldV: Record<string, unknown>,
  newV: Record<string, unknown>): Promise<boolean> {
  const r = await supabaseRest(cfg,
    `admin_settings?key=eq.${encodeURIComponent(key)}&value=eq.${encodeURIComponent(JSON.stringify(oldV))}`,
    { method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ value: newV }) }, 4000);
  return r.ok && Array.isArray(r.data) && r.data.length === 1;
}

const fail = (res: ApiResponse, status: number, errorCode: string, messageAr: string,
  extra: Record<string, unknown> = {}): void => {
  res.status(status).json({ ok: false, errorCode, code: errorCode.toUpperCase(), messageAr, ...extra });
};

interface Principal { type: 'admin' | 'partner' | 'merchant'; id: string; binding: string }

async function resolvePrincipal(
  req: ApiRequest, body: Record<string, unknown>,
): Promise<Principal | null> {
  const admin = await verifyAdminRequest(req).catch(() => null);
  if (admin?.ok) {
    return { type: 'admin', id: admin.email, binding: `admin:${admin.claims.session_version}:${admin.claims.iat}` };
  }
  const partner = verifyPartnerSessionToken(partnerSessionCookieValue(req));
  if (partner?.email) {
    return { type: 'partner', id: partner.email, binding: `partner:${partner.sv ?? 0}:${partner.iat}` };
  }
  const user = await verifyUser(req, body).catch(() => null);
  if (user) {
    return { type: 'merchant', id: user.email, binding: `merchant:${user.sub ?? ''}:${user.iat ?? 0}` };
  }
  return null;
}

export async function stepUpChallengeHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) return fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
  if ((req.method ?? '').toUpperCase() !== 'POST') return fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
  const body = parseBody(req) ?? {};
  const actionRaw = str(body.action, 60);
  if (!isCriticalAction(actionRaw)) return fail(res, 400, 'invalid_action', 'إجراء غير معروف.');
  const action: CriticalAction = actionRaw;
  const ipRate = await checkDurableRateLimitStrict(
    `step-up-challenge:ip:${trustedClientIp(req)}`, 10, 15 * 60);
  if (!ipRate.ok) return fail(res, 503, 'rate_limit_unavailable', 'خدمة الحماية مش متاحة دلوقتي.');
  if (!ipRate.result.allowed) return fail(res, 429, 'rate_limited', 'محاولات كتير — استنى شوية.');
  const principal = await resolvePrincipal(req, body);
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const cfg = supabaseServiceConfig();
  if (!cfg || !stepUpConfigured()) {
    return fail(res, 503, 'step_up_unavailable',
      'التحقق الإضافي بالإيميل لسه مش مهيأ على السيرفر — سجّل دخول حديث من البوابة وحاول تاني.');
  }
  const payloadDigest = str(body.payload_digest ?? body.payloadDigest, 200) ||
    payloadHash(action, body.payload ?? {});
  // Resend cooldown 60s + invalidate prior active challenges.
  const recent = await supabaseRest(cfg,
    `step_up_challenges?principal_type=eq.${principal.type}&principal_id=eq.${encodeURIComponent(principal.id)}&action=eq.${action}&consumed_at=is.null&select=id,created_at&order=created_at.desc&limit=5`,
    {}, 5000);
  const rows = recent.ok && Array.isArray(recent.data) ? recent.data as Record<string, unknown>[] : [];
  if (!recent.ok) {
    const last = await fbRead(cfg, fbLastKey(principal.type, principal.id, action));
    const lastAtFb = last ? Number(last.at) || 0 : 0;
    if (lastAtFb && Date.now() - lastAtFb < 60_000) {
      return fail(res, 429, 'otp_cooldown', 'استنى دقيقة قبل طلب كود جديد.', { retryAfterSec: 60 });
    }
  }
  const lastAt = rows.length ? Date.parse(str(rows[0]?.created_at, 60)) : 0;
  if (lastAt && Date.now() - lastAt < 60_000) {
    return fail(res, 429, 'otp_cooldown', 'استنى دقيقة قبل طلب كود جديد.', { retryAfterSec: 60 });
  }
  for (const row of rows) {
    const id = str(row.id, 60);
    if (id) await supabaseRest(cfg, `step_up_challenges?id=eq.${id}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ consumed_at: new Date().toISOString() }),
    }, 4000).catch(() => undefined);
  }
  const challengeId = randomUUID();
  const code = generateOtpCode();
  const insert = await supabaseRest(cfg, 'step_up_challenges', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      id: challengeId, principal_type: principal.type, principal_id: principal.id,
      session_binding: principal.binding, action, payload_hash: payloadDigest,
      code_hash: otpHash(principal.id, challengeId, code), attempts: 0,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    }),
  }, 5000);
  if (!insert.ok) {
    const okFb = await fbWrite(cfg, fbKey('challenge', challengeId), {
      principal_type: principal.type, principal_id: principal.id,
      session_binding: principal.binding, action, payload_hash: payloadDigest,
      code_hash: otpHash(principal.id, challengeId, code), attempts: 0,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(), consumed_at: null,
    });
    if (!okFb) return fail(res, 503, 'step_up_unavailable', 'التحقق الإضافي مش مهيأ على السيرفر.');
    await fbWrite(cfg, fbLastKey(principal.type, principal.id, action), { at: Date.now() });
  }
  // OTP only to the server-verified principal email, never body email.
  const sent = await sendNotificationEmail({
    to: principal.id, copyToOwner: false,
    subject: 'كود التحقق الإضافي — Sketch Order',
    html: `<div dir="rtl" style="font-family:sans-serif"><p>كود التحقق لإجراء حساس (${action}):</p><h2>${code}</h2><p>صالح 5 دقائق. لو مش إنت، تجاهل الرسالة وجمّد حسابك.</p></div>`,
    text: `كود التحقق الإضافي Sketch Order: ${code} (صالح 5 دقائق)`,
    // The only live EmailJS template is the New Order template: it
    // renders owner/store/order/customer/items/total/links and does
    // NOT render {{message}} or {{subject}}. Put the code in every
    // rendered field so the delivered mail visibly contains it.
    emailJsParams: {
      owner_name: 'Sketch Order Security', store_name: 'كود التحقق الإضافي',
      order_id: code, order_code: code,
      customer_name: 'كود التحقق الإضافي', customer_email: principal.id,
      customer_phone: code, customer_address: `إجراء حساس: ${action}`,
      message: `كود التحقق: ${code}`,
      items: `كود التحقق الإضافي: ${code}\nصالح 5 دقائق فقط.\nالإجراء: ${action}`,
      total: code,
      order_link: 'https://sketchorder.vercel.app/secret-admin',
      portal_link: 'https://sketchorder.vercel.app/secret-admin',
      reply_to: 'sketchorder.eg@gmail.com',
    },
  }).catch(() => null);
  if (!sent || !(sent.ok || sent.ownerCopyDelivered)) {
    // Never leave a live challenge/cooldown behind a failed send:
    // invalidate it so the next click can retry immediately.
    await supabaseRest(cfg, `step_up_challenges?id=eq.${challengeId}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ consumed_at: new Date().toISOString() }),
    }, 4000).catch(() => undefined);
    await fbWrite(cfg, fbLastKey(principal.type, principal.id, action), { at: 0 }).catch(() => false);
    const status = sent?.providerStatus ? ` (EmailJS ${sent.providerStatus})` : '';
    return fail(res, 503, 'otp_send_failed', `معرفناش نبعت الكود${status} — حاول تاني.`, {
      providerStatus: sent?.providerStatus ?? 0,
    });
  }
  res.status(200).json({ ok: true, challengeId, action, expiresInSec: 300 });
}

export async function stepUpVerifyHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) return fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
  if ((req.method ?? '').toUpperCase() !== 'POST') return fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
  const body = parseBody(req) ?? {};
  const challengeId = str(body.challengeId, 60);
  const code = str(body.code, 10);
  const principal = await resolvePrincipal(req, body);
  if (!principal) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const cfg = supabaseServiceConfig();
  if (!cfg || !stepUpConfigured() || !challengeId || !/^\d{6}$/.test(code)) {
    return fail(res, 403, 'step_up_rejected', 'الكود مش صحيح أو منتهي.');
  }
  const read = await supabaseRest(cfg,
    `step_up_challenges?id=eq.${encodeURIComponent(challengeId)}&principal_type=eq.${principal.type}&principal_id=eq.${encodeURIComponent(principal.id)}&session_binding=eq.${encodeURIComponent(principal.binding)}&consumed_at=is.null&select=id,action,payload_hash,code_hash,attempts,expires_at&limit=1`,
    {}, 5000);
  let row = read.ok && Array.isArray(read.data)
    ? read.data[0] as Record<string, unknown> | undefined : undefined;
  let fbRow: Record<string, unknown> | null = null;
  if (!row) {
    fbRow = await fbRead(cfg, fbKey('challenge', challengeId));
    if (fbRow && fbRow.principal_type === principal.type
      && fbRow.principal_id === principal.id
      && fbRow.session_binding === principal.binding && !fbRow.consumed_at) {
      row = fbRow;
    } else fbRow = null;
  }
  if (!row || Date.parse(str(row.expires_at, 60)) <= Date.now()) {
    return fail(res, 403, 'step_up_rejected', 'الكود مش صحيح أو منتهي.');
  }
  const attempts = Number(row.attempts) || 0;
  if (attempts >= 3) return fail(res, 403, 'step_up_rejected', 'الكود اتقفل بعد محاولات غلط — اطلب كود جديد.');
  // Atomic attempt increment (conditional on attempts value).
  const bump = await supabaseRest(cfg,
    `step_up_challenges?id=eq.${encodeURIComponent(challengeId)}&attempts=eq.${attempts}&consumed_at=is.null`,
    {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ attempts: attempts + 1 }),
    }, 5000);
  if (!bump.ok || !Array.isArray(bump.data) || bump.data.length !== 1) {
    if (!fbRow || !(await fbCas(cfg, fbKey('challenge', challengeId), fbRow,
      { ...fbRow, attempts: attempts + 1 }))) {
      return fail(res, 403, 'step_up_rejected', 'الكود مش صحيح أو منتهي.');
    }
    fbRow = { ...fbRow, attempts: attempts + 1 };
  }
  if (!constantTimeHexEqual(otpHash(principal.id, challengeId, code), str(row.code_hash, 200))) {
    if (attempts + 1 >= 3) {
      await supabaseRest(cfg, `step_up_challenges?id=eq.${encodeURIComponent(challengeId)}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ consumed_at: new Date().toISOString() }),
      }, 4000).catch(() => undefined);
    }
    await logSecurityEvent('STEP_UP_VERIFICATION_REJECTED', principal.type, principal.id, {});
    return fail(res, 403, 'step_up_rejected', 'الكود مش صحيح أو منتهي.');
  }
  // Consume challenge atomically, then mint single-use token.
  const consume = await supabaseRest(cfg,
    `step_up_challenges?id=eq.${encodeURIComponent(challengeId)}&consumed_at=is.null`,
    {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ consumed_at: new Date().toISOString() }),
    }, 5000);
  if (!consume.ok || !Array.isArray(consume.data) || consume.data.length !== 1) {
    if (!fbRow || !(await fbCas(cfg, fbKey('challenge', challengeId), fbRow,
      { ...fbRow, consumed_at: new Date().toISOString() }))) {
      return fail(res, 403, 'step_up_rejected', 'الكود اتستخدم قبل كده.');
    }
  }
  const raw = newStepUpToken();
  const insert = await supabaseRest(cfg, 'step_up_tokens', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      token_hash: stepUpTokenHash(raw), principal_type: principal.type,
      principal_id: principal.id, session_binding: principal.binding,
      action: str(row.action, 60), payload_hash: str(row.payload_hash, 200),
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    }),
  }, 5000);
  if (!insert.ok) {
    const okFb = await fbWrite(cfg, fbKey('token', stepUpTokenHash(raw)), {
      principal_type: principal.type, principal_id: principal.id,
      session_binding: principal.binding, action: str(row.action, 60),
      payload_hash: str(row.payload_hash, 200),
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(), consumed_at: null,
    });
    if (!okFb) return fail(res, 503, 'step_up_unavailable', 'التحقق الإضافي مش مهيأ على السيرفر.');
  }
  res.status(200).json({ ok: true, stepUpToken: raw, expiresInSec: 300 });
}

// --- Emergency freeze: GET read-only, POST executes ---------------
export async function emergencyFreezeHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const method = (req.method ?? 'GET').toUpperCase();
  const cfg = supabaseServiceConfig();
  if (method === 'GET') {
    const token = str(req.query?.token, 200);
    let valid = false;
    if (cfg && token) {
      const read = await supabaseRest(cfg,
        `emergency_action_tokens?token_hash=eq.${freezeTokenHash(token)}&used_at=is.null&select=expires_at&limit=1`,
        {}, 4000);
      const row = read.ok && Array.isArray(read.data)
        ? read.data[0] as Record<string, unknown> | undefined : undefined;
      valid = Boolean(row && Date.parse(str(row.expires_at, 60)) > Date.now());
    }
    // Scanner/prefetch safe: ZERO writes on GET, confirmation UI.
    const esc = token.replace(/[^A-Za-z0-9_-]/g, '');
    const html = valid
      ? `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>تجميد الحساب</title><body style="font-family:sans-serif;text-align:center;padding:40px"><h1>تجميد الحساب وتسجيل الخروج من كل الأجهزة فوراً؟</h1><p>ده هيلغي كل الجلسات ويجمّد أي تحويلات.</p><button id="b" style="font-size:18px;padding:14px 28px">تجميد الحساب الآن</button><p id="m"></p><script>document.getElementById('b').onclick=async()=>{const r=await fetch('/api/auth/emergency-freeze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:'${esc}'})});document.getElementById('m').textContent=r.ok?'اتجمّد الحساب واتلغت كل الجلسات.':'الرابط مش صالح أو اتستخدم قبل كده.';};</script></body></html>`
      : '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body style="font-family:sans-serif;text-align:center;padding:40px"><h1>رابط التجميد مش صالح أو منتهي</h1></body></html>';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (res.end) { res.status(valid ? 200 : 410); res.end(html); }
    else res.status(valid ? 200 : 410).json({ ok: valid, valid });
    return;
  }
  if (method !== 'POST') return fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
  if (!isSameOrigin(req)) return fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
  const body = parseBody(req) ?? {};
  const token = str(body.token ?? req.query?.token, 200);
  if (!cfg || !token) return fail(res, 403, 'freeze_rejected', 'رابط التجميد مش صالح أو منتهي.');
  const nowIso = new Date().toISOString();
  const consume = await supabaseRest(cfg,
    `emergency_action_tokens?token_hash=eq.${freezeTokenHash(token)}&used_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}`,
    {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ used_at: nowIso }),
    }, 5000);
  const row = consume.ok && Array.isArray(consume.data) && consume.data.length === 1
    ? consume.data[0] as Record<string, unknown> : null;
  if (!row) return fail(res, 403, 'freeze_rejected', 'رابط التجميد مش صالح أو اتستخدم قبل كده.');
  const principalType = str(row.principal_type, 20);
  const principalId = str(row.principal_id, 200);
  if (principalType === 'admin') {
    await bumpAdminSessionVersion().catch(() => ({ ok: false as const }));
    await upsertUserSecurityState(principalId, {
      account_security_lock: true, lock_reason: 'EMERGENCY_USER_FREEZE',
      sessions_valid_after: nowIso,
    });
  } else if (principalType === 'partner') {
    const adminCfg = getAdminSupabase();
    if (adminCfg) await bumpPartnerSessionVersion(adminCfg, principalId).catch(() => false);
    await upsertUserSecurityState(principalId, {
      account_security_lock: true, lock_reason: 'EMERGENCY_USER_FREEZE',
      sessions_valid_after: nowIso, payout_frozen_reason: 'EMERGENCY_USER_FREEZE',
    });
  } else {
    await upsertUserSecurityState(principalId, {
      account_security_lock: true, lock_reason: 'EMERGENCY_USER_FREEZE',
      sessions_valid_after: nowIso, payout_frozen_reason: 'EMERGENCY_USER_FREEZE',
    });
    await supabaseGlobalLogout(principalId).catch(() => false);
  }
  await logSecurityEvent('EMERGENCY_ACCOUNT_FROZEN', principalType, principalId, {});
  void sendSecurityAlert(req, adminOwnerEmail(), 'EMERGENCY_ACCOUNT_FROZEN',
    'اتجمّد حساب فورًا من رابط الطوارئ واتلغت كل جلساته.',
    { principalType, principalId }).catch(() => undefined);
  res.status(200).json({ ok: true, frozen: true,
    messageAr: 'اتجمّد الحساب واتلغت كل الجلسات. للاسترجاع كلّم إدارة Sketch Order.' });
}

async function supabaseGlobalLogout(email: string): Promise<boolean> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return false;
  const list = await fetch(`${cfg.url}/auth/v1/admin/users?per_page=200`, {
    headers: {
      apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`,
      'User-Agent': 'SketchOrder-Security',
    },
  }).catch(() => null);
  if (!list?.ok) return false;
  const data = await list.json().catch(() => null) as { users?: { id: string; email?: string }[] } | null;
  const user = data?.users?.find((u) => (u.email ?? '').toLowerCase() === email.toLowerCase());
  if (!user) return false;
  const out = await fetch(`${cfg.url}/auth/v1/admin/users/${user.id}/logout`, {
    method: 'POST',
    headers: {
      apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json', 'User-Agent': 'SketchOrder-Security',
    },
    body: JSON.stringify({ scope: 'global' }),
  }).catch(() => null);
  return Boolean(out?.ok);
}

// --- Revoke-all -----------------------------------------------------
export async function adminRevokeAllHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!isSameOrigin(req)) return fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
  if ((req.method ?? '').toUpperCase() !== 'POST') return fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
  const admin = await verifyAdminRequest(req).catch(() => null);
  if (!admin?.ok) return fail(res, 401, 'admin_session_required', 'سجّل دخول الأدمن الأول.');
  const bumped = await bumpAdminSessionVersion();
  if (!bumped.ok) return fail(res, 503, 'revoke_failed', 'معرفناش نلغي الجلسات — حاول تاني.');
  await logSecurityEvent('ALL_SESSIONS_REVOKED', 'admin', admin.email, {});
  res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
  res.status(200).json({ ok: true });
}

export async function partnerRevokeAllHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!isSameOrigin(req)) return fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
  if ((req.method ?? '').toUpperCase() !== 'POST') return fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
  const partner = verifyPartnerSessionToken(partnerSessionCookieValue(req));
  const credential = header(req, 'x-google-credential');
  const google = !partner && credential
    ? await verifyGoogleIdToken(credential).catch(() => null) : null;
  const email = partner?.email ?? (google ? canonicalizeEmail(google.email) : '');
  if (!email) return fail(res, 401, 'partner_session_required', 'سجّل دخول الشريك الأول.');
  const cfg = getAdminSupabase();
  const bumped = cfg ? await bumpPartnerSessionVersion(cfg, email) : false;
  await logSecurityEvent('PARTNER_SESSION_REVOKED', 'partner', email, { bumped });
  res.setHeader('Set-Cookie', partnerSessionClearCookieHeader(req));
  res.status(200).json({ ok: true, revoked: bumped,
    ...(bumped ? {} : { warningAr: 'إلغاء كل الأجهزة محتاج تحديث قاعدة البيانات — الجلسة الحالية اتقفلت.' }) });
}

export async function merchantRevokeAllHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!isSameOrigin(req)) return fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
  if ((req.method ?? '').toUpperCase() !== 'POST') return fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
  const body = parseBody(req) ?? {};
  const user = await verifyUser(req, body).catch(() => null);
  if (!user) return fail(res, 401, 'session_required', 'سجّل دخول الأول.');
  const stored = await upsertUserSecurityState(user.email, {
    sessions_valid_after: new Date().toISOString(),
  });
  const globalOut = await supabaseGlobalLogout(user.email).catch(() => false);
  await logSecurityEvent('MERCHANT_ALL_SESSIONS_REVOKED', 'merchant', user.email, { stored, globalOut });
  res.status(200).json({ ok: true, stored, globalLogout: globalOut });
}
