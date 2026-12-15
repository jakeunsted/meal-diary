import { beforeEach, describe, expect, it, vi } from 'vitest';

const captureEvent = vi.hoisted(() => vi.fn());
const setAiConsent = vi.hoisted(() => vi.fn());
const openPaywall = vi.hoisted(() => vi.fn());
const invalidateQueries = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));

vi.mock('@/lib/analytics/posthog', () => ({ captureEvent }));
vi.mock('@/lib/queries/account', () => ({ setAiConsent }));
vi.mock('@/lib/queries/profile', () => ({ entitlementKeys: { all: ['entitlements'] } }));
vi.mock('@/lib/api/queryClient', () => ({ queryClient: { setQueryData: vi.fn(), invalidateQueries } }));
vi.mock('@/lib/entitlements/paywallStore', () => ({ usePaywallStore: { getState: () => ({ openPaywall }) } }));
vi.mock('@/lib/auth/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      user: auth.user,
      setUser: (user: Record<string, unknown>) => {
        auth.user = user;
      },
    }),
  },
}));

import { ApiError } from '@/lib/api/errors';
import {
  answerConsent,
  disableSmartFeatures,
  ensureConsent,
  handleAiError,
  reportDraft,
  useSmartFeaturesStore,
} from '@/lib/ai/smartFeatures';

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { id: 19, ai_consent_at: null };
  useSmartFeaturesStore.setState({ sheetSource: null, resting: false });
  setAiConsent.mockImplementation(async (allowed: boolean) => (allowed ? '2026-12-12T00:00:00Z' : null));
});

describe('smart features consent', () => {
  it('opens the sheet, saves consent on Allow and resolves true', async () => {
    const answer = ensureConsent('fill_my_week');
    expect(useSmartFeaturesStore.getState().sheetSource).toBe('fill_my_week');
    expect(captureEvent).toHaveBeenCalledWith('ai_consent_viewed', { feature: 'fill_my_week' });

    await answerConsent(true);

    await expect(answer).resolves.toBe(true);
    expect(auth.user?.ai_consent_at).toBe('2026-12-12T00:00:00Z');
    expect(captureEvent).toHaveBeenCalledWith('ai_consent_given', { feature: 'fill_my_week' });
    expect(useSmartFeaturesStore.getState().sheetSource).toBeNull();
  });

  it('resolves false on Not now without saving', async () => {
    const answer = ensureConsent('settings');
    await answerConsent(false);
    await expect(answer).resolves.toBe(false);
    expect(setAiConsent).not.toHaveBeenCalled();
    expect(captureEvent).toHaveBeenCalledWith('ai_consent_declined', { feature: 'settings' });
  });

  it('skips the sheet when consent is already given, and the switch off clears it', async () => {
    auth.user = { id: 19, ai_consent_at: '2026-12-01T00:00:00Z' };
    await expect(ensureConsent('fill_my_week')).resolves.toBe(true);

    await disableSmartFeatures();
    expect(auth.user?.ai_consent_at).toBeNull();
    expect(captureEvent).toHaveBeenCalledWith('ai_features_disabled');
  });
});

describe('handleAiError', () => {
  it('maps a 503 to resting', async () => {
    const code = await handleAiError('fill_my_week', new ApiError(503, 'x', { code: 'ai_unavailable' }), 'free');
    expect(code).toBe('ai_unavailable');
    expect(useSmartFeaturesStore.getState().resting).toBe(true);
    expect(captureEvent).toHaveBeenCalledWith('ai_unavailable_shown', { feature: 'fill_my_week' });
  });

  it('maps a used-up allowance to quota and opens the paywall only on Free', async () => {
    const quota = new ApiError(403, 'x', { code: 'ENTITLEMENT_REQUIRED', feature: 'fill_my_week' });
    expect(await handleAiError('fill_my_week', quota, 'free')).toBe('quota');
    expect(captureEvent).toHaveBeenCalledWith('ai_quota_reached', { feature: 'fill_my_week', plan: 'free' });
    expect(invalidateQueries).toHaveBeenCalled();
    expect(openPaywall).toHaveBeenCalledWith('fill_my_week');

    openPaywall.mockClear();
    await handleAiError('fill_my_week', quota, 'premium');
    expect(openPaywall).not.toHaveBeenCalled();
  });

  it('clears local consent when the server says it is missing', async () => {
    auth.user = { id: 19, ai_consent_at: '2026-12-01T00:00:00Z' };
    const code = await handleAiError('fill_my_week', new ApiError(403, 'x', { code: 'ai_consent_required' }), 'free');
    expect(code).toBe('ai_consent_required');
    expect(auth.user?.ai_consent_at).toBeNull();
  });

  it('treats non-API errors as network', async () => {
    expect(await handleAiError('fill_my_week', new TypeError('offline'), 'free')).toBe('network');
  });
});

it('reportDraft sends the feature and reason only', () => {
  reportDraft('photo_recipe_import', 'unsafe');
  expect(captureEvent).toHaveBeenCalledWith('ai_draft_reported', { feature: 'photo_recipe_import', reason: 'unsafe' });
});
