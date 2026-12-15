import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Op } from 'sequelize';
import { AiUsage } from '../../../db/models/associations.ts';
import { costUsdMicros } from '../../../constants/aiPricing.ts';
import { PLANS } from '../../../constants/subscriptionPlans.ts';
import { aiRemaining } from '../../entitlements.service.ts';
import {
  countMonthlyUsage,
  deleteExpiredUsage,
  getTodayCostMicros,
  recordUsage,
  resetTodayCostCache,
} from '../usage.service.ts';

beforeEach(() => {
  vi.restoreAllMocks();
  resetTodayCostCache();
});

describe('costUsdMicros', () => {
  it('prices Haiku 5.5 at $0.10 in and $0.50 out per million tokens, rounding up', () => {
    expect(costUsdMicros('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 0 })).toBe(100_000);
    expect(costUsdMicros('claude-haiku-5-5', { input_tokens: 0, output_tokens: 1_000_000 })).toBe(500_000);
    expect(costUsdMicros('claude-haiku-5-5', { input_tokens: 3, output_tokens: 0 })).toBe(1);
  });

  it('throws for a model without a price', () => {
    expect(() => costUsdMicros('unknown', { input_tokens: 1, output_tokens: 1 })).toThrow();
  });
});

describe('countMonthlyUsage', () => {
  it('counts only ok rows from the start of the UTC month, with zero for unused features', async () => {
    const findAll = vi.spyOn(AiUsage, 'findAll').mockResolvedValue([
      { feature: 'fill_my_week', count: '2' },
    ] as never);

    const counts = await countMonthlyUsage(7, new Date('2026-12-12T10:00:00Z'));

    expect(counts).toEqual({ fill_my_week: 2, social_recipe_import: 0, photo_recipe_import: 0 });
    const where = (findAll.mock.calls[0][0] as { where: Record<string | symbol, any> }).where;
    expect(where.outcome).toBe('ok');
    expect(where.created_at[Op.gte]).toEqual(new Date('2026-12-01T00:00:00Z'));
  });
});

describe('aiRemaining', () => {
  it('subtracts usage from the plan quota and never goes below zero', () => {
    expect(aiRemaining(PLANS.free, { fill_my_week: 1, social_recipe_import: 5, photo_recipe_import: 1 })).toEqual({
      fill_my_week: 0,
      social_recipe_import: 0,
      photo_recipe_import: 2,
    });
    expect(aiRemaining(PLANS.premium, { fill_my_week: 0, social_recipe_import: 0, photo_recipe_import: 0 })).toEqual({
      fill_my_week: 12,
      social_recipe_import: 40,
      photo_recipe_import: 20,
    });
  });
});

describe('getTodayCostMicros', () => {
  it('caches the sum and adds newly recorded cost', async () => {
    const sum = vi.spyOn(AiUsage, 'sum').mockResolvedValue(1000 as never);
    vi.spyOn(AiUsage, 'create').mockResolvedValue({} as never);
    const now = new Date('2026-12-12T10:00:00Z');

    expect(await getTodayCostMicros(now)).toBe(1000);
    await recordUsage({
      family_group_id: 7,
      user_id: 3,
      feature: 'fill_my_week',
      model: 'claude-haiku-5-5',
      input_tokens: 1,
      output_tokens: 1,
      cache_read_tokens: 0,
      cost_usd_micros: 250,
      outcome: 'ok',
    });
    expect(await getTodayCostMicros(now)).toBe(1250);
    expect(sum).toHaveBeenCalledTimes(1);
  });
});

describe('deleteExpiredUsage', () => {
  it('deletes rows older than 13 months', async () => {
    const destroy = vi.spyOn(AiUsage, 'destroy').mockResolvedValue(4);

    expect(await deleteExpiredUsage(new Date('2026-12-12T10:00:00Z'))).toBe(4);
    const where = (destroy.mock.calls[0][0] as { where: Record<string, any> }).where;
    expect(where.created_at[Op.lt]).toEqual(new Date('2025-11-12T10:00:00Z'));
  });
});
