import type { AiErrorCode, AiFeature, SubscriptionPlan } from '@meal-diary/shared';
import { create } from 'zustand';

import { captureEvent } from '@/lib/analytics/posthog';
import { queryClient } from '@/lib/api/queryClient';
import { ApiError } from '@/lib/api/errors';
import { useAuthStore } from '@/lib/auth/authStore';
import { usePaywallStore } from '@/lib/entitlements/paywallStore';
import { entitlementKeys } from '@/lib/queries/profile';
import { setAiConsent } from '@/lib/queries/account';

/** Where the permission sheet was opened from: an AI feature, or the profile switch. */
export type AiConsentSource = AiFeature | 'settings';

export type AiDraftReportReason = 'wrong' | 'unsafe' | 'other';

interface SmartFeaturesState {
  sheetSource: AiConsentSource | null;
  resting: boolean;
}

/**
 * Smart features (AI) on mobile: per-person permission, the "resting" state
 * after a 503, and activity events. Same names and properties as web.
 */
export const useSmartFeaturesStore = create<SmartFeaturesState>(() => ({
  sheetSource: null,
  resting: false,
}));

// ponytail: one pending sheet at a time; a second ensureConsent while it is open answers the first.
let resolvePending: ((allowed: boolean) => void) | null = null;

function saveConsent(aiConsentAt: string | null) {
  const { user, setUser } = useAuthStore.getState();
  if (!user) return;
  const next = { ...user, ai_consent_at: aiConsentAt };
  setUser(next);
  queryClient.setQueryData(['user', user.id], next);
}

export const hasAiConsent = (user: { ai_consent_at?: string | null } | null | undefined) =>
  !!user?.ai_consent_at;

/** Resolves true once this person has allowed smart features, false on "Not now". */
export function ensureConsent(source: AiConsentSource): Promise<boolean> {
  if (hasAiConsent(useAuthStore.getState().user)) return Promise.resolve(true);
  resolvePending?.(false);
  useSmartFeaturesStore.setState({ sheetSource: source });
  captureEvent('ai_consent_viewed', { feature: source });
  return new Promise((resolve) => {
    resolvePending = resolve;
  });
}

export async function answerConsent(allowed: boolean): Promise<void> {
  const source = useSmartFeaturesStore.getState().sheetSource ?? 'settings';
  if (allowed) {
    saveConsent(await setAiConsent(true));
    captureEvent('ai_consent_given', { feature: source });
  } else {
    captureEvent('ai_consent_declined', { feature: source });
  }
  useSmartFeaturesStore.setState({ sheetSource: null });
  resolvePending?.(allowed);
  resolvePending = null;
}

export async function disableSmartFeatures(): Promise<void> {
  saveConsent(await setAiConsent(false));
  captureEvent('ai_features_disabled');
}

/** Call after a successful AI draft so "N left this month" counts it. */
export function refreshAiUsage() {
  void queryClient.invalidateQueries({ queryKey: entitlementKeys.all });
}

/** Maps a failed draft request to a code, updates shared state, and sends the matching event. */
export async function handleAiError(
  feature: AiFeature,
  error: unknown,
  plan: SubscriptionPlan
): Promise<AiErrorCode | 'quota' | 'network'> {
  if (!(error instanceof ApiError)) return 'network';

  if (error.code === 'ENTITLEMENT_REQUIRED') {
    captureEvent('ai_quota_reached', { feature, plan });
    await queryClient.invalidateQueries({ queryKey: entitlementKeys.all });
    if (plan !== 'premium') usePaywallStore.getState().openPaywall(feature);
    return 'quota';
  }
  if (error.status === 503 || error.code === 'ai_unavailable') {
    useSmartFeaturesStore.setState({ resting: true });
    captureEvent('ai_unavailable_shown', { feature });
    return 'ai_unavailable';
  }
  if (error.code === 'ai_consent_required') {
    // Turned off on another device: show the sheet again next time.
    saveConsent(null);
    return 'ai_consent_required';
  }
  if (error.code === 'ai_refused' || error.code === 'ai_invalid_output') return error.code;
  return 'network';
}

export function reportDraft(feature: AiFeature, reason: AiDraftReportReason): void {
  captureEvent('ai_draft_reported', { feature, reason });
}
