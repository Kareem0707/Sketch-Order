import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const partner = readFileSync('src/pages/PartnerDashboardPage.tsx', 'utf8');
const admin = readFileSync('src/components/admin/AdminCouponsPanel.tsx', 'utf8');
const adminApi = readFileSync('api/_lib/handlers/admin-coupons.ts', 'utf8');
const partnerApi = readFileSync('api/_lib/handlers/partner-dashboard.ts', 'utf8');

// Regression: API shape is coupons[]; parser must aggregate it, not
// only flat fields (that rendered M10 as code='' discount=0 zeros).
assert.match(partner, /const coupons = asArr\(data\.coupons\)/);
assert.match(partner, /coupons\.flatMap\(\(coupon\) => asArr\(coupon\.orders/);
assert.match(partner, /sumAnalytics\('earned'\)/);
assert.match(partner, /primary\.discountPct/);
// Admin analytics must include orders, not totals alone.
assert.match(adminApi, /orders: orders\.map/);
// Payout details + reference image end to end.
for (const token of ['partnerPayoutMethod', 'partnerPayoutNumber', 'referenceImagePath', 'upload-payout-reference']) {
  assert.ok(admin.includes(token) || adminApi.includes(token), token);
}
assert.match(admin, /أسلوب تحويل العمولة/);
assert.match(admin, /صورة مرجع التحويل/);
assert.match(partnerApi, /referenceImageUrl/);
assert.match(partner, /referenceImageUrl/);
console.log('partner coupon M10 regression: PASS');
