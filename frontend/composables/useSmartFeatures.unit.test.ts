import { beforeEach, describe, expect, it, vi } from 'vitest';

const track = vi.fn();
const openPaywall = vi.fn();
const refreshEntitlements = vi.fn();
const userStore = {
  user: null as { ai_consent_at?: string | null } | null,
  setAiConsent: vi.fn(),
};
const entitlements = {
  usage: ref<{ aiRemaining?: Record<string, number> } | undefined>(undefined),
  currentPlan: ref('free'),
  refreshEntitlements,
};

vi.mock('./useFeatureFlag', () => ({ useFeatureFlag: () => ({ enabled: ref(true) }) }));

import { useSmartFeatures } from './useSmartFeatures';

describe('useSmartFeatures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('useUserStore', () => userStore);
    vi.stubGlobal('useEntitlements', () => entitlements);
    vi.stubGlobal('useAnalytics', () => ({ track }));
    vi.stubGlobal('usePaywall', () => ({ openPaywall }));
    vi.stubGlobal('useFeatureFlag', () => ({ enabled: ref(true) }));
    userStore.user = { ai_consent_at: null };
    userStore.setAiConsent.mockImplementation(async (allowed: boolean) => {
      userStore.user = { ai_consent_at: allowed ? '2026-12-12T00:00:00Z' : null };
    });
    entitlements.usage.value = { aiRemaining: { fill_my_week: 2 } };
    entitlements.currentPlan.value = 'free';
    const smart = useSmartFeatures();
    smart.sheetSource.value = null;
    smart.resting.value = false;
  });

  it('resolves straight away when this person already allowed smart features', async () => {
    userStore.user = { ai_consent_at: '2026-12-01T00:00:00Z' };
    await expect(useSmartFeatures().ensureConsent('fill_my_week')).resolves.toBe(true);
    expect(track).not.toHaveBeenCalled();
  });

  it('opens the sheet and resolves true after Allow, saving consent', async () => {
    const smart = useSmartFeatures();
    const answer = smart.ensureConsent('fill_my_week');

    expect(smart.sheetSource.value).toBe('fill_my_week');
    expect(track).toHaveBeenCalledWith('ai_consent_viewed', { feature: 'fill_my_week' });

    await smart.answerConsent(true);

    await expect(answer).resolves.toBe(true);
    expect(userStore.setAiConsent).toHaveBeenCalledWith(true);
    expect(track).toHaveBeenCalledWith('ai_consent_given', { feature: 'fill_my_week' });
    expect(smart.sheetSource.value).toBeNull();
  });

  it('resolves false after Not now without saving', async () => {
    const smart = useSmartFeatures();
    const answer = smart.ensureConsent('settings');
    await smart.answerConsent(false);

    await expect(answer).resolves.toBe(false);
    expect(userStore.setAiConsent).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('ai_consent_declined', { feature: 'settings' });
  });

  it('turning the switch off clears consent and sends ai_features_disabled', async () => {
    await useSmartFeatures().disable();
    expect(userStore.setAiConsent).toHaveBeenCalledWith(false);
    expect(track).toHaveBeenCalledWith('ai_features_disabled');
  });

  it('reads the monthly allowance from entitlements', () => {
    const smart = useSmartFeatures();
    expect(smart.remaining('fill_my_week').value).toBe(2);
    expect(smart.remaining('photo_recipe_import').value).toBeNull();
  });

  it('maps a 503 to resting and sends ai_unavailable_shown', async () => {
    const smart = useSmartFeatures();
    const code = await smart.handleAiError('fill_my_week', { statusCode: 503, data: { code: 'ai_unavailable' } });

    expect(code).toBe('ai_unavailable');
    expect(smart.resting.value).toBe(true);
    expect(track).toHaveBeenCalledWith('ai_unavailable_shown', { feature: 'fill_my_week' });
  });

  it('maps a used-up allowance to quota and opens the paywall only on Free', async () => {
    const quotaError = { statusCode: 403, data: { code: 'ENTITLEMENT_REQUIRED', feature: 'fill_my_week', plan: 'free' } };
    const smart = useSmartFeatures();

    expect(await smart.handleAiError('fill_my_week', quotaError)).toBe('quota');
    expect(track).toHaveBeenCalledWith('ai_quota_reached', { feature: 'fill_my_week', plan: 'free' });
    expect(refreshEntitlements).toHaveBeenCalledWith(true);
    expect(openPaywall).toHaveBeenCalledWith('fill_my_week');

    openPaywall.mockClear();
    entitlements.currentPlan.value = 'premium';
    await smart.handleAiError('fill_my_week', quotaError);
    expect(openPaywall).not.toHaveBeenCalled();
  });

  it('clears local consent when the server says it is missing', async () => {
    userStore.user = { ai_consent_at: '2026-12-01T00:00:00Z' };
    const code = await useSmartFeatures().handleAiError('fill_my_week', {
      statusCode: 403,
      data: { code: 'ai_consent_required' },
    });
    expect(code).toBe('ai_consent_required');
    expect(userStore.user?.ai_consent_at).toBeNull();
  });

  it('sends ai_draft_reported with the feature and reason only', () => {
    useSmartFeatures().reportDraft('social_recipe_import', 'wrong');
    expect(track).toHaveBeenCalledWith('ai_draft_reported', { feature: 'social_recipe_import', reason: 'wrong' });
  });
});
