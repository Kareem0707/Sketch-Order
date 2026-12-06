// Simplified fly-to-cart (Task 7): a small dot flies from the clicked
// button to the cart button. Transform/opacity only (Web Animations API),
// no React state, no external assets. Uses the clicked button
// (document.activeElement after a button click) as the start point and the
// first `.store-cart-fab` (or the header cart button) as the target.
// No-op when either end is missing, and skipped entirely under
// prefers-reduced-motion.
export function flyToCart(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const fromEl = document.activeElement as HTMLElement | null;
  const from = fromEl?.getBoundingClientRect();
  const targetEl =
    document.querySelector('.store-cart-fab') ?? document.querySelector('[aria-label="السلة"]');
  const target = targetEl?.getBoundingClientRect();
  if (!from || !target) return;
  const dot = document.createElement('div');
  dot.style.cssText = `position: fixed; left: ${from.left + from.width / 2 - 6}px; top: ${
    from.top + from.height / 2 - 6
  }px; width: 12px; height: 12px; border-radius: 9999px; background: var(--acc, #D9722B); z-index: 9999; pointer-events: none; box-shadow: 0 2px 8px rgba(0,0,0,0.25);`;
  document.body.appendChild(dot);
  const dx = target.left + target.width / 2 - (from.left + from.width / 2);
  const dy = target.top + target.height / 2 - (from.top + from.height / 2);
  const anim = dot.animate(
    [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      {
        transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(0.9)`,
        opacity: 1,
        offset: 0.5,
      },
      { transform: `translate(${dx}px, ${dy}px) scale(0.4)`, opacity: 0.4 },
    ],
    { duration: 550, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
  );
  anim.onfinish = () => dot.remove();
  window.setTimeout(() => dot.remove(), 700);
}
