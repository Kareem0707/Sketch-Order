# Part 3 Anti-Infostealer — تقرير التنفيذ (2027-01-02)

## Pre-Flight Threat Surface
- التاجر: Supabase JS بالافتراضي localStorage (`src/lib/supabase.ts` بدون persistSession:false) — ده سطح LummaC2 الحقيقي، وعلاجه BFF أدناه.
- الهوية: Google ID token + Supabase Google؛ أدمن/شريك كوكيز HMAC HttpOnly Path=/api (Part 1/2).
- الأسرار: لا VITE_ سرية في الكود؛ audit جديد يثبتها على src+dist.

## المنفّذ
1. **DPoP-lite** `api/_lib/device-proof.ts` + `src/lib/device-proof.ts`: مفتاح ECDSA P-256 غير قابل للتصدير في IndexedDB، إثبات مربوط method/path/body/jti/iat، تحقق سيرفر + jti أحادي الاستخدام. موصول بمسار الصرف/تغيير الوجهة. الإنفاذ بـ`DEVICE_PROOF_REQUIRED=true` بعد enrollment (صفر قفل قبلها).
2. **Merchant BFF** `api/_lib/merchant-bff.ts` + exchange/refresh/logout: كوكي HttpOnly/Secure/SameSite=Strict/Path=/api مربوط cc/ua/jkt. `MERCHANT_BFF_REQUIRED=true` بعد توصيل الواجهة.
3. **Antidetect** `api/_lib/antidetect.ts`: تناقض Sec-CH-UA-Platform مع UA، webdriver، headless → suspect + env_hash. Accept-CH في vercel.json + HSTS preload.
4. **Anti-checker** `api/_lib/anti-checker.ts`: content-type JSON + رفض cross-site fetch على مسارات Part 3؛ `ANTI_CHECKER_STRICT=true` يرفض غياب Sec-Fetch من Chrome UA. جسم فشل موحّد.
5. **Passkeys** `api/_lib/webauthn.ts` + register/auth options/verify: fmt=none، ES256، UV مطلوب، challenge أحادي ذري 5د، clone detection عند signCount>0 فقط (synced passkeys بصفر لا تنكسر).
6. **Password history**: آخر 5 هاشات أدمن مرفوض إعادة استخدامها (degrade قبل SQL).
7. **Secret audit** `scripts/audit-secret-exposure.ts`: PASS على src+dist (أسماء متغيرات في checklist الأدمن ليست تسريبًا؛ القيم وVITE_ السرية تُرفض).
8. **Posture** `GET /api/security/posture`.
9. SQL: `supabase/migrations/20270103_security_part3_anti_stealer.sql` (bound_session_devices, device_proof_jti, user_passkeys, webauthn_challenges, password_history) — إضافي idempotent، RLS service_role فقط. **مش مطبق بعد.**

## تحقق
- `scripts/verify-anti-stealer-part3.ts`: **22/22 PASS** (12 مجموعة).
- بوابات tsc -b --force + app + api + scripts + build: ناجحة. دالة api واحدة (router) — سقف Hobby محفوظ.
- Gemini: FAIL بـ8 ملاحظات؛ الحقيقي منها موثّق أدناه، والباقي بمواصفة كريم (opt-in صفر قفل، fmt=none، password history) أو متعالج (signCount صفر، SameSite=Strict+origin، anti-checker على مسارات auth فقط لا دفع).

## Partial صريح — محتاج كريم
- تشغيل SQL Part 3 مرة في `lztlwvpkenouovafsvzq` (بعد/مع Part 2).
- UI enrollment: زر ربط جهاز + تسجيل passkey + توصيل BFF exchange في واجهة التاجر، ثم تفعيل الأعلام الثلاثة.
- قبل التفعيل: الحماية موجودة كقدرة، والإنفاذ الإلزامي مطفي عمدًا حتى لا يُقفل أحد.
- jti في Postgres (لا Redis إلزامي)؛ عند حمل عالٍ يُنقل لـUpstash.
