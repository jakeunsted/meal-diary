import type { NextFunction, Request, Response } from 'express';
import { FEATURE_FLAGS } from '@meal-diary/shared';
import type { AiFeature } from '@meal-diary/shared';
import type User from '../db/models/User.model.ts';
import { AI_ANALYTICS_DISTINCT_ID } from '../services/ai/client.ts';
import { AiError, handleAiError } from '../services/ai/errors.ts';
import { getTodayCostMicros } from '../services/ai/usage.service.ts';
import { assertFeature } from '../services/entitlements.service.ts';
import { getPostHog, isFeatureEnabled, trackEvent } from '../utils/posthog.ts';
import { handleEntitlementError } from './entitlement.middleware.ts';

const DEFAULT_DAILY_BUDGET_USD = 5;

const dailyBudgetMicros = (): number => {
  const budget = Number(process.env.AI_DAILY_BUDGET_USD);
  return (Number.isFinite(budget) && budget >= 0 ? budget : DEFAULT_DAILY_BUDGET_USD) * 1_000_000;
};

/** Kill switch (`ai_enabled`, one global value) and daily budget breaker. Both throw ai_unavailable. */
export const assertAiAvailable = async (): Promise<void> => {
  // ponytail: local dev without a PostHog key would otherwise have AI permanently off.
  const killSwitchOn =
    process.env.NODE_ENV === 'development' && !getPostHog()
      ? true
      : await isFeatureEnabled(AI_ANALYTICS_DISTINCT_ID, FEATURE_FLAGS.aiEnabled);
  if (!killSwitchOn) {
    throw new AiError('ai_unavailable');
  }

  const spent = await getTodayCostMicros();
  const budget = dailyBudgetMicros();
  if (spent >= budget) {
    // ponytail: fires on every blocked request; fine at our traffic, dedupe per day if it gets noisy.
    trackEvent(AI_ANALYTICS_DISTINCT_ID, 'ai_budget_tripped', {
      $process_person_profile: false,
      spent_usd: spent / 1_000_000,
      budget_usd: budget / 1_000_000,
    }).catch(() => {
      /* best-effort */
    });
    throw new AiError('ai_unavailable');
  }
};

/**
 * Guards an AI draft route. Mount after authenticateToken and aiDraftLimiter.
 * The family group is the signed-in user's own; a different `family_group_id` in the path or body is 403.
 * Order: availability (503) → consent (403 ai_consent_required) → monthly quota (403 ENTITLEMENT_REQUIRED).
 * Sets req.entitlements for the handler.
 */
export const requireAi = (feature: AiFeature) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user as User | undefined;
      if (!user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      const familyGroupId = user.dataValues.family_group_id;
      const requested = req.params?.family_group_id ?? req.body?.family_group_id;
      if (!familyGroupId || (requested !== undefined && Number(requested) !== familyGroupId)) {
        res.status(403).json({ message: 'Forbidden' });
        return;
      }

      await assertAiAvailable();

      if (!user.dataValues.ai_consent_at) {
        throw new AiError('ai_consent_required');
      }

      req.entitlements = await assertFeature(familyGroupId, user.dataValues.id, feature);
      next();
    } catch (error) {
      if (handleAiError(error, res) || handleEntitlementError(error, res)) {
        return;
      }
      next(error);
    }
  };
