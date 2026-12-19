// Sketch Order — brand-preview LITE hooks (bundle diet, 2026-12-19).
//
// Modules that ride the home/store first-paint closures (userScope
// via the support widget, ImageOverrideBoundary / SmartStoreImage
// on every storefront) must not statically import the full
// brandPreviewRegistry (plan normalizers + product floor + copy
// bank, ~14 KB gz): on a bought store / the home page there is no
// active preview, so that code was dead weight. This module holds
// only the two cross-cutting hooks those surfaces need:
//
//  1. The media-wipe chain (account switch / sign-out). One chain,
//     owned here; the registry re-exports it so every queuer /
//     awaiter shares the exact same sequencing.
//  2. The niche image-fallback delegate. The registry registers
//     its real implementation when it loads (which always happens
//     before a preview can be active: the context publishes the
//     snapshot through the registry). Until then the delegate
//     returns null — identical to the old behaviour on surfaces
//     where no preview engine/snapshot existed.

let wipeChain: Promise<void> = Promise.resolve();

export function queueBrandPreviewMediaWipe(
  task: () => Promise<void>,
): Promise<void> {
  wipeChain = wipeChain.then(task, task).catch(() => {
    // A failed wipe must not wedge later wipes/uploads; the meta is
    // already gone and the next wipe retries the IDB clear.
  });
  return wipeChain;
}

/** Resolves once every wipe queued so far (incl. ones queued while
 *  waiting) has finished. */
export async function whenBrandPreviewWipesSettled(): Promise<void> {
  let tail: Promise<void>;
  do {
    tail = wipeChain;
    await tail;
  } while (tail !== wipeChain);
}

type NicheImageFallbackImpl = (
  failedUrl: string | null | undefined,
  exclude?: readonly string[],
) => string | null;

let nicheImageFallbackImpl: NicheImageFallbackImpl | null = null;

/** Called once by brandPreviewRegistry at module load. */
export function registerNicheImageFallbackLite(
  impl: NicheImageFallbackImpl,
): void {
  nicheImageFallbackImpl = impl;
}

export function nextNicheImageFallbackLite(
  failedUrl: string | null | undefined,
  exclude: readonly string[] = [],
): string | null {
  return nicheImageFallbackImpl
    ? nicheImageFallbackImpl(failedUrl, exclude)
    : null;
}
