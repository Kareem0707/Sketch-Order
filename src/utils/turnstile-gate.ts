// Turnstile gate (lite): site key + fail-closed local block + copy.
// Split from turnstile-loader (BLOCK1 bundle): the live store needs
// only the gate constants on first paint; the api.js loader rides
// the lazy TurnstileWidget chunk. turnstile-loader re-exports
// everything here, so existing importers are unchanged. Semantics
// are identical: FAIL-CLOSED, no token = blocked, every action.
export const TURNSTILE_SITE_KEY: string = (
  (import.meta.env?.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? ''
).trim();

export const turnstileClientConfigured = (): boolean => TURNSTILE_SITE_KEY.length > 0;

/** Arabic copy shown when a form is submitted before/without a token. */
export const TURNSTILE_WAIT_AR =
  'استنى لحظة — التحقق الأمني لسه بيجهّز. لو ظهرت خانة تحقق كمّلها وبعدين ابعت تاني.';
export const TURNSTILE_FAILED_AR =
  'تعذّر إتمام التحقق الأمني — اضغط «إعادة المحاولة» أو حدّث الصفحة للمتابعة';

export type TurnstileAction =
  | 'admin_login'
  | 'partner_pin_login'
  | 'order_submit'
  | 'order_resend'
  | 'custom_quote'
  | 'support_guest_send'
  | 'order_track'
  | 'store_checkout'
  | 'abuse_report'
  | 'brand_preview_analyze'
  | 'receipt_upload'
  | 'support_upload'
  | 'brand_preview_upload';

export const TURNSTILE_CLIENT_ACTIONS: readonly TurnstileAction[] = [
  'admin_login',
  'partner_pin_login',
  'order_submit',
  'order_resend',
  'custom_quote',
  'support_guest_send',
  'order_track',
  'store_checkout',
  'abuse_report',
  'brand_preview_analyze',
  'receipt_upload',
  'support_upload',
  'brand_preview_upload',
];

/**
 * The one local gate every protected form must use. FAIL-CLOSED:
 * returns true (block submission) whenever there is no token, for
 * every action, regardless of site-key configuration. A token is
 * single-use: owners reset the widget after every submit attempt.
 */
export function turnstileLocalBlock(
  _action: TurnstileAction,
  token: string | null | undefined,
): boolean {
  return !token;
}
