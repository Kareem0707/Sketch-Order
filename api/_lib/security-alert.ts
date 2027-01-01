// Out-of-band security alerts (Part 2). Non-blocking: failure is
// logged secret-free and never crashes the business operation.
// No freeze link is minted here — emergency freeze needs the SQL
// token store (supabase/blast-radius-step-up.sql); faking a link
// that cannot revoke would be worse than none.
import { adminNotificationEmail, sendNotificationEmail } from './email.ts';
import { logAdminAudit } from './admin-guard.ts';
import type { ApiRequest } from './server.ts';

export type SecurityEvent =
  | 'PAYOUT_RECORDED'
  | 'PAYOUT_DESTINATION_CHANGED'
  | 'BACKUP_RESTORE_EXECUTED'
  | 'STEP_UP_REJECTED';

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function sendSecurityAlert(
  req: ApiRequest,
  actor: string,
  event: SecurityEvent,
  summaryAr: string,
  metadata: Record<string, unknown> = {},
): Promise<boolean> {
  try {
    await logAdminAudit(req, actor, event, 'security', null, summaryAr, metadata);
  } catch { /* audit best-effort */ }
  try {
    const result = await sendNotificationEmail({
      to: adminNotificationEmail(),
      copyToOwner: true,
      subject: `تنبيه أمان Sketch Order — ${event}`,
      html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.9"><h2>تنبيه أمان</h2><p>${esc(summaryAr)}</p><p>الوقت: ${new Date().toISOString()}</p><p>لو ده مش إنت: سجّل خروج من كل الأجهزة فورًا من لوحة الأدمن وغيّر كلمة سر الأدمن.</p></div>`,
      text: `تنبيه أمان Sketch Order\n${summaryAr}\nالوقت: ${new Date().toISOString()}\nلو ده مش إنت: سجّل خروج من كل الأجهزة فورًا وغيّر كلمة سر الأدمن.`,
      emailJsParams: {
        owner_name: 'Sketch Order',
        store_name: 'تنبيه أمان',
        order_id: event,
        customer_name: 'Sketch Order Security',
        customer_email: adminNotificationEmail(),
        message: summaryAr,
        items: summaryAr,
        order_link: '',
        portal_link: '',
        reply_to: adminNotificationEmail(),
      },
    });
    return Boolean(result.ok || result.ownerCopyDelivered);
  } catch {
    console.warn(JSON.stringify({ event: 'SECURITY_ALERT_FAILED', type: event }));
    return false;
  }
}

export const maskDestination = (value: string): string =>
  value.length <= 4 ? '****' : `****${value.slice(-4)}`;
