import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';

const posthog = vi.hoisted(() => ({
  getPostHog: vi.fn(() => ({})),
  isFeatureEnabled: vi.fn().mockResolvedValue(true),
  trackEvent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../utils/posthog.ts', () => posthog);

const usage = vi.hoisted(() => ({ getTodayCostMicros: vi.fn().mockResolvedValue(0) }));
vi.mock('../../services/ai/usage.service.ts', () => usage);

const assertFeature = vi.hoisted(() => vi.fn());
vi.mock('../../services/entitlements.service.ts', () => {
  class EntitlementRequiredError extends Error {
    readonly code = 'ENTITLEMENT_REQUIRED';
    constructor(readonly feature: string, readonly plan: string) {
      super('ENTITLEMENT_REQUIRED');
    }
  }
  return { assertFeature, EntitlementRequiredError };
});

import { EntitlementRequiredError } from '../../services/entitlements.service.ts';
import { requireAi } from '../ai.middleware.ts';

const user = (overrides: Record<string, unknown> = {}) => ({
  dataValues: { id: 3, family_group_id: 7, ai_consent_at: new Date(), ...overrides },
});

const run = async (req: Partial<Request>) => {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  const fullReq = { params: {}, body: {}, ...req } as Request;
  await requireAi('fill_my_week')(fullReq, res, next);
  return { res, next, req: fullReq };
};

beforeEach(() => {
  vi.clearAllMocks();
  posthog.getPostHog.mockReturnValue({});
  posthog.isFeatureEnabled.mockResolvedValue(true);
  usage.getTodayCostMicros.mockResolvedValue(0);
  assertFeature.mockResolvedValue({ plan: 'premium' });
  delete process.env.AI_DAILY_BUDGET_USD;
});

describe('requireAi', () => {
  it('passes with consent, quota and AI available, and sets entitlements', async () => {
    const { next, res, req } = await run({ user: user() as never });

    expect(next).toHaveBeenCalledWith();
    expect(res.status).not.toHaveBeenCalled();
    expect(assertFeature).toHaveBeenCalledWith(7, 3, 'fill_my_week');
    expect(req.entitlements).toEqual({ plan: 'premium' });
  });

  it('returns 503 ai_unavailable when the ai_enabled kill switch is off', async () => {
    posthog.isFeatureEnabled.mockResolvedValue(false);
    const { res, next } = await run({ user: user() as never });

    expect(posthog.isFeatureEnabled).toHaveBeenCalledWith('meal-diary-api', 'ai_enabled');
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({ code: 'ai_unavailable' });
    expect(next).not.toHaveBeenCalled();
    expect(assertFeature).not.toHaveBeenCalled();
  });

  it('returns 503 and sends an anonymous ai_budget_tripped event over the daily budget', async () => {
    process.env.AI_DAILY_BUDGET_USD = '5';
    usage.getTodayCostMicros.mockResolvedValue(5_000_000);
    const { res } = await run({ user: user() as never });

    expect(res.status).toHaveBeenCalledWith(503);
    expect(posthog.trackEvent).toHaveBeenCalledWith('meal-diary-api', 'ai_budget_tripped', {
      $process_person_profile: false,
      spent_usd: 5,
      budget_usd: 5,
    });
    expect(assertFeature).not.toHaveBeenCalled();
  });

  it('returns 403 ai_consent_required before checking quota', async () => {
    const { res } = await run({ user: user({ ai_consent_at: null }) as never });

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ code: 'ai_consent_required' });
    expect(assertFeature).not.toHaveBeenCalled();
  });

  it('returns 403 for another family group in the path or body', async () => {
    const fromPath = await run({ user: user() as never, params: { family_group_id: '8' } });
    const fromBody = await run({ user: user() as never, body: { family_group_id: 8 } });

    expect(fromPath.res.status).toHaveBeenCalledWith(403);
    expect(fromBody.res.status).toHaveBeenCalledWith(403);
    expect(assertFeature).not.toHaveBeenCalled();
  });

  it('returns the existing entitlement 403 when the monthly quota is used up', async () => {
    assertFeature.mockRejectedValue(new EntitlementRequiredError('fill_my_week', 'free'));
    const { res } = await run({ user: user() as never });

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'ENTITLEMENT_REQUIRED', feature: 'fill_my_week', plan: 'free' })
    );
  });

  it('returns 401 without a user', async () => {
    const { res } = await run({});
    expect(res.status).toHaveBeenCalledWith(401);
  });
});
