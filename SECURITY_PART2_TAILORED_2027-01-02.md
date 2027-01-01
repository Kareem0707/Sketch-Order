# Part 2 Tailored Security — Implementation Report (2027-01-02)

## Pre-flight map
Single Vercel router `api/router.ts` (function count unchanged), Node
crypto, Supabase service-role REST, Upstash/Postgres rate limits.
Admin: HMAC cookie + live session_version. Partner: PIN/Google +
HMAC cookie. Merchant: Google ID token / Supabase Google. High-risk:
admin coupons payout/upsert (destination+PIN), backup restore,
admin change-password, admin settings/data. Email: EmailJS+Resend.

## Implemented (degradable pre-SQL, zero lockout)
1. Admin buckets split `admin_login_password`/`admin_login_google`
   (attempt+failure+lock each); `ADMIN_PASSWORD_LOGIN_ENABLED=false`
   kill-switch, generic 401 after Turnstile, Google unaffected.
2. Cookie binding cc (`x-vercel-ip-country`) + ua-family HMAC in
   admin+partner claims; hard anomaly = country AND ua both change
   → session_version bump, audit, alert, reject. Travel or browser
   update alone never revokes (per spec).
3. Partner `sv` claim + live compare when column exists; bump on
   PIN rotate/clear, anomaly, freeze, revoke-all.
4. Merchant `user_security_state` lock + sessions_valid_after in
   verifyUser (10s cache; schema-miss degrades, transient DB error
   fails closed); merchant revoke-all + Supabase global logout.
5. Step-up Email OTP challenge/verify (60s cooldown, prior
   invalidated, 5min, HMAC, atomic attempts max3, constant-time,
   atomic consume) + single-use token bound principal+session+
   action+payload, atomic conditional-PATCH consume wired into
   payout/destination/PIN handlers. Absent token falls back to the
   30-min fresh-admin-login gate until OTP UI ships;
   `STEP_UP_OTP_REQUIRED=true` makes token mandatory.
6. Payout cooling-off: destination change sets 24h hold
   (`PAYOUT_CHANGE_HOLD_HOURS`); payout endpoint 423 held/locked.
7. Known-device tracking + NEW_DEVICE_LOGIN alert (admin login;
   partner noted), alerts + signed webhook + freeze link post-SQL.
8. Emergency freeze: GET read-only HTML confirm (zero writes),
   POST same-origin atomic consume → lock/revoke per principal.
9. Revoke-all: `admin|partner|merchant/sessions/revoke-all`.
10. Registry expanded (ADMIN_CHANGE_PASSWORD etc.); bulk export
    remains client-side CSV (no server export endpoint to gate).

## Files
New: `api/_lib/session-binding.ts`, `api/_lib/security-state.ts`,
`api/_lib/handlers/security.ts`,
`supabase/migrations/20270102_security_part2_blast_radius.sql`,
`scripts/verify-security-part2.ts`, this report.
Modified: `api/router.ts`, `api/_lib/server.ts`,
`admin-session.ts`, `coupon-analytics.ts`, `auth-verify.ts`,
`security-alert.ts`, `step-up.ts`, `admin-sso-bridge.ts`,
`handlers/admin-login.ts`, `handlers/partner-dashboard.ts`,
`handlers/admin-coupons.ts`, `.env.example`.

## SQL / env (Kareem manual)
Run migration once in live project `lztlwvpkenouovafsvzq` ONLY.
Env optional: ADMIN_PASSWORD_LOGIN_ENABLED, STEP_UP_PEPPER (>=16),
STEP_UP_OTP_REQUIRED, DEVICE_PEPPER, SESSION_BINDING_PEPPER,
FREEZE_TOKEN_PEPPER, PAYOUT_CHANGE_HOLD_HOURS,
SECURITY_ALERT_WEBHOOK_URL/SECRET.
Supabase dashboard: refresh-token reuse interval <=10s; verify
Google provider only for merchant accounts.

## Tests
`npx tsx scripts/verify-security-part2.ts` 16/16 PASS (12 spec
groups; DB-atomic paths verified by construction + conditional
PATCH, live DB proof needs migration applied).
Gates: tsc -b --force, app, api, scripts, build PASS.

## Gemini review
FAIL 5 findings. Fixed: transient state-read fail-closed,
10s cache, STEP_UP_OTP_REQUIRED flag. By-spec/intentional:
AND-anomaly (spec), header-omission fallback until OTP UI
(flag closes it). Freeze POST same-origin: confirm page is
same-origin fetch; token itself is the capability.
