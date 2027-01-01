# Master Security Rollout — تقرير (2027-01-02)

## المنفّذ في هذه الشريحة
1. **Step-Up OTP UI**: `src/components/StepUpModal.tsx` + `src/lib/stepUpClient.ts`
   (canonical digest مطابق للسيرفر)، موصولة في `AdminCouponsPanel`:
   403 `STEP_UP_REQUIRED` → مودال كود 6 أرقام (إعادة إرسال بعد 60ث) →
   إعادة المحاولة مرة واحدة بـ`x-step-up-token` في الذاكرة فقط.
   السيرفر يرجع `payload_hash` في جسم 403 فيرتبط الكود بالإجراء والبيانات بالضبط.
2. **NEW_DEVICE_LOGIN** للشريك (PIN) والتاجر (BFF exchange) عند جهاز جديد،
   بالإضافة للأدمن الموجود أصلًا.
3. **حد تصدير**: جداول الطلبات/العملاء في `admin-data` بحد أقصى 100 صف/صفحة.
4. **SQL**: أضيف لـ`20270103` تفعيل RLS على `admin_promo_codes` (إن وجد)
   ودالة `purge_expired_security_artifacts()` — إضافي idempotent.
5. `.env.example`: توثيق `DEVICE_PROOF_PEPPER` و`WEBAUTHN_RP_ID/ORIGINS`.

## تحقق
- tsc -b --force + app + api + scripts: ناجح. build: ناجح (المودال في الباندل).
- Part1 ALL PASS، Part2 16/16، Part3 22/22، secret audit exit 0.
- Gemini: 503 — المراجعة غير منجزة.

## Partial صريح / يدوي على كريم (صفر قفل)
- SQL Part2+Part3 لم يُطبق من هنا (لا أداة DB حية مصرحة في هذه الجلسة):
  شغّل الملفين مرة واحدة في `lztlwvpkenouovafsvzq` فقط، بالترتيب،
  ثم تحقق: `select tablename from pg_tables where tablename in
  ('step_up_challenges','step_up_tokens','user_known_devices','bound_session_devices','user_passkeys');`
- Vercel env: أضف peppers مميزة 32-byte (`STEP_UP_PEPPER`, `DEVICE_PEPPER`,
  `SESSION_BINDING_PEPPER`, `FREEZE_TOKEN_PEPPER`, `DEVICE_PROOF_PEPPER`)
  و`PAYOUT_CHANGE_HOLD_HOURS=24` — لم تُضف من هنا حتى لا تُعرض قيم سرية.
- الأعلام الصارمة تفضل مطفية: `STEP_UP_OTP_REQUIRED` و`DEVICE_PROOF_REQUIRED`
  تُفعّل فقط بعد SQL + env + تجربة OTP حية ناجحة (ترتيب التفعيل الآمن أدناه).
- Supabase Auth: Refresh Token Rotation + Reuse Interval ≤10s من الداشبورد.
- Passkey enrollment UI وBFF wiring في واجهة التاجر: لسه partial.

## ترتيب التفعيل الآمن (3 خطوات)
1. SQL Part2 ثم Part3 في المشروع الصح + peppers في Vercel + redeploy.
2. تجربة حية: صرف عمولة بجلسة قديمة → مودال OTP → كود بالإيميل → نجاح.
3. بعدها فقط `STEP_UP_OTP_REQUIRED=true` ثم (بعد ربط جهاز) `DEVICE_PROOF_REQUIRED=true`.
