import { FEATURE_FLAGS, type AiErrorCode, type AiFeature } from '@meal-diary/shared';
import { extractEntitlementError, getHttpStatusCode } from '~/utils/httpError';

/** Where the permission sheet was opened from: an AI feature, or the profile switch. */
export type AiConsentSource = AiFeature | 'settings';

export type AiDraftReportReason = 'wrong' | 'unsafe' | 'other';

// ponytail: one pending sheet at a time; a second ensureConsent while it is open answers the first.
let resolvePending: ((allowed: boolean) => void) | null = null;

/**
 * Smart features (AI) on web: per-person permission, the monthly allowance,
 * the "resting" state after a 503, and activity events. Feature UIs call
 * `ensureConsent` before a draft request and `handleAiError` on failure.
 */
export const useSmartFeatures = () => {
  const userStore = useUserStore();
  const { usage, currentPlan, refreshEntitlements } = useEntitlements();
  const { track } = useAnalytics();
  const { enabled: aiEnabled } = useFeatureFlag(FEATURE_FLAGS.aiEnabled);

  const sheetSource = useState<AiConsentSource | null>('ai-consent-sheet', () => null);
  const resting = useState('ai-resting', () => false);

  const consented = computed(() => !!userStore.user?.ai_consent_at);

  /** Requests left this month for the family, or null before entitlements load. */
  const remaining = (feature: AiFeature) =>
    computed<number | null>(() => usage.value?.aiRemaining?.[feature] ?? null);

  const ensureConsent = (source: AiConsentSource): Promise<boolean> => {
    if (consented.value) return Promise.resolve(true);
    resolvePending?.(false);
    sheetSource.value = source;
    track('ai_consent_viewed', { feature: source });
    return new Promise((resolve) => {
      resolvePending = resolve;
    });
  };

  const answerConsent = async (allowed: boolean) => {
    const source = sheetSource.value;
    if (allowed) {
      await userStore.setAiConsent(true);
      track('ai_consent_given', { feature: source });
    } else {
      track('ai_consent_declined', { feature: source });
    }
    sheetSource.value = null;
    resolvePending?.(allowed);
    resolvePending = null;
  };

  const disable = async () => {
    await userStore.setAiConsent(false);
    track('ai_features_disabled');
  };

  /**
   * Maps a failed draft request to a code, updates the shared state, and sends
   * the matching event. Call AI routes with `{ silent: true, suppressPaywall: true }`.
   */
  const handleAiError = async (
    feature: AiFeature,
    error: unknown
  ): Promise<AiErrorCode | 'quota' | 'network'> => {
    const status = getHttpStatusCode(error);
    const entitlement = extractEntitlementError(error);
    const e = error as { code?: string; data?: { code?: string; data?: { code?: string } } };
    const code = e?.data?.data?.code ?? e?.data?.code ?? e?.code;

    if (entitlement) {
      track('ai_quota_reached', { feature, plan: currentPlan.value });
      await refreshEntitlements(true);
      if (currentPlan.value !== 'premium') usePaywall().openPaywall(feature);
      return 'quota';
    }
    if (status === 503 || code === 'ai_unavailable') {
      resting.value = true;
      track('ai_unavailable_shown', { feature });
      return 'ai_unavailable';
    }
    if (code === 'ai_consent_required') {
      // Turned off on another device: show the sheet again next time.
      if (userStore.user) userStore.user = { ...userStore.user, ai_consent_at: null };
      return 'ai_consent_required';
    }
    if (code === 'ai_refused' || code === 'ai_invalid_output') return code;
    return 'network';
  };

  /** Call after a successful AI draft so "N left this month" counts it. */
  const refreshUsage = () => refreshEntitlements(true);

  const reportDraft = (feature: AiFeature, reason: AiDraftReportReason) => {
    track('ai_draft_reported', { feature, reason });
  };

  return {
    aiEnabled,
    consented,
    resting,
    sheetSource,
    remaining,
    ensureConsent,
    answerConsent,
    disable,
    handleAiError,
    refreshUsage,
    reportDraft,
  };
};
