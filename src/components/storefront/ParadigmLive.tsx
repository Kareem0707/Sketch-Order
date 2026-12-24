// STEP 4: live-store paradigm renderer. Replaces the 32-entry
// paradigmRegistry chunk on /store/:slug — glob-loads only the
// one paradigmLoaders/<flag> module this store needs. Studio/demo/
// covers keep using paradigmRegistry (platform surfaces).
import React, { Suspense, useMemo } from 'react';
import { StoreBrandProvider } from './BrandLogoMark';
import { StoreContactProvider } from '../../lib/storeContact';
import type { ParadigmProps } from './paradigmRegistry';
import type { ParadigmFlag } from './paradigmFlag';

const loaders = import.meta.glob<{ load: () => Promise<{ default: React.ComponentType<ParadigmProps> }> }>(
  './paradigmLoaders/*.ts',
);

export const ParadigmLive: React.FC<{
  flag: ParadigmFlag;
  fallback?: React.ReactNode;
  props: ParadigmProps;
}> = ({ flag, fallback = null, props }) => {
  const Component = useMemo(() => {
    const loader =
      loaders[`./paradigmLoaders/${flag}.ts`] ??
      loaders['./paradigmLoaders/dispenserBox.ts'];
    return React.lazy(() => loader().then((m) => m.load()));
  }, [flag]);
  return (
    <StoreBrandProvider
      brand={{
        logoUrl: props.logoUrl,
        showStoreNameWithLogo: props.showStoreNameWithLogo,
        logoFrameStyle: props.logoFrameStyle,
      }}
    >
      <StoreContactProvider contact={props.storeContact}>
        <Suspense fallback={fallback}>
          <Component {...props} />
        </Suspense>
      </StoreContactProvider>
    </StoreBrandProvider>
  );
};
