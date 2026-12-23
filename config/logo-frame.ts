// Logo frame style (2026-12-23): merchant-chosen presentation for
// images.logo in storefront headers/footers. Shared client + API so
// order submit / approval sanitize identically. Absent = 'auto'
// (frameless when contrast allows, sleek adaptive plate otherwise).
export type LogoFrameStyleId = 'auto' | 'soft' | 'circle';

export const LOGO_FRAME_STYLES: readonly LogoFrameStyleId[] = [
  'auto',
  'soft',
  'circle',
];

export function normalizeLogoFrameStyle(
  value: unknown,
): LogoFrameStyleId | undefined {
  return value === 'auto' || value === 'soft' || value === 'circle'
    ? value
    : undefined;
}
