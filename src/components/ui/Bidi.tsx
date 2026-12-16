// RTL-1/2 (Pass B, 2026-12-16): bidi isolation for Latin/number runs
// inside Arabic copy. Phone numbers, emails, order codes, URLs and
// negative amounts rendered bare inside RTL text reorder visually
// (+20 1xx… flips, "-250 ج.م" puts the minus on the wrong side, an
// email's trailing punctuation jumps). <Bdi> isolates unknown-
// direction user text; <Ltr> pins known-LTR identifiers (phone /
// email / order code / URL) and negative amounts.
import React from 'react';

export const Bdi: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => <bdi className={className}>{children}</bdi>;

/** Known-LTR run (phone, email, order code, URL, signed amount). */
export const Ltr: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <bdi dir="ltr" className={className} style={{ unicodeBidi: 'isolate' }}>
    {children}
  </bdi>
);

/** Props to spread on tel/email/url inputs so typing stays LTR. */
export const LTR_INPUT_PROPS = {
  dir: 'ltr',
  style: { textAlign: 'left' as const, unicodeBidi: 'isolate' as const },
} as const;
