// CodTurnstileGate — Stage 1 store_checkout Turnstile gate for
// COD quick-order, in its own tiny module (Stage 1 K bundle).
//
// TenantLiveStore provides { ready, requestToken }: ready flips
// true only when its store_checkout widget minted a token, and
// requestToken mounts that widget (lazy). Every COD submit button
// (CodQuickOrder form + paradigm custom forms via
// useCodTurnstileGate) stays disabled until ready — the handler
// guard in TenantLiveStore.handleCodSubmit remains as defence in
// depth. No provider (Studio preview / demo stub) = ready, so
// previews never lock.
//
// Why separate: TenantLiveStore is in the store static closure;
// importing the provider from CodQuickOrder.tsx dragged the whole
// COD form + SketchSelect into that closure. CodQuickOrder
// re-exports these symbols so paradigm importers are unchanged.
import { createContext, useContext, useEffect } from 'react';

export interface CodTurnstileGate {
  ready: boolean;
  requestToken: () => void;
}

export const CodTurnstileGateContext = createContext<CodTurnstileGate>({
  ready: true,
  requestToken: () => {},
});

export const CodTurnstileGateProvider = CodTurnstileGateContext.Provider;

/** Consume the gate + ask TenantLiveStore to mount its widget. */
export function useCodTurnstileGate(): boolean {
  const gate = useContext(CodTurnstileGateContext);
  const { requestToken } = gate;
  useEffect(() => {
    requestToken();
  }, [requestToken]);
  return gate.ready;
}
