// FLOW-41: merchant shipping settings for paradigm/quick-COD
// components. TenantLiveStore (and Studio preview) provide the
// store's merchantSettings — whose shippingFees come from
// tenant_stores.shipping_rates_json — so every paradigm COD form
// charges the merchant/governorate fee instead of flat 50.
import React from 'react';
import type { MerchantStoreSettings } from '../../types';

export interface ShippingSettingsValue {
  settings: MerchantStoreSettings | undefined;
  /** Merchant COD extra fee (EGP), 0 when unset. */
  codExtraFeeEgp: number;
}

const ShippingSettingsContext = React.createContext<ShippingSettingsValue>({
  settings: undefined,
  codExtraFeeEgp: 0,
});

export const ShippingSettingsProvider: React.FC<{
  settings: MerchantStoreSettings | undefined;
  codExtraFeeEgp?: number;
  children: React.ReactNode;
}> = ({ settings, codExtraFeeEgp = 0, children }) => (
  <ShippingSettingsContext.Provider value={{ settings, codExtraFeeEgp }}>
    {children}
  </ShippingSettingsContext.Provider>
);

export function useShippingSettings(): ShippingSettingsValue {
  return React.useContext(ShippingSettingsContext);
}
