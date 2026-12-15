import type { EntitlementFeature } from '@meal-diary/shared';
import { create } from 'zustand';

import { captureEvent } from '@/lib/analytics/posthog';

interface PaywallState {
  activeFeature: EntitlementFeature | null;
  openPaywall: (feature: EntitlementFeature) => void;
  closePaywall: () => void;
}

export const usePaywallStore = create<PaywallState>((set) => ({
  activeFeature: null,
  openPaywall: (feature) => {
    captureEvent('paywall_viewed', { feature });
    set({ activeFeature: feature });
  },
  closePaywall: () => set({ activeFeature: null }),
}));
