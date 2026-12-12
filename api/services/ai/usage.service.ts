import { Op, fn, col } from 'sequelize';
import { AI_FEATURES } from '@meal-diary/shared';
import type { AiFeature } from '@meal-diary/shared';
import { AiUsage } from '../../db/models/associations.ts';
import type { AiUsageAttributes } from '../../db/models/AiUsage.model.ts';

/** Usage records older than this are deleted (privacy policy: 13 months). */
export const AI_USAGE_RETENTION_MONTHS = 13;

const startOfUtcMonth = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

const startOfUtcDay = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** Successful requests this calendar month (UTC), per feature. Only `ok` rows count towards the quota. */
export const countMonthlyUsage = async (
  familyGroupId: number,
  now: Date = new Date()
): Promise<Record<AiFeature, number>> => {
  const rows = (await AiUsage.findAll({
    attributes: ['feature', [fn('COUNT', col('id')), 'count']],
    where: {
      family_group_id: familyGroupId,
      outcome: 'ok',
      created_at: { [Op.gte]: startOfUtcMonth(now) },
    },
    group: ['feature'],
    raw: true,
  })) as unknown as Array<{ feature: AiFeature; count: string | number }>;

  const counts = Object.fromEntries(AI_FEATURES.map((feature) => [feature, 0])) as Record<AiFeature, number>;
  for (const row of rows) {
    counts[row.feature] = Number(row.count);
  }
  return counts;
};

let todayCache: { day: number; micros: number; expiresAt: number } | null = null;
const TODAY_CACHE_MS = 60_000;

/** Today's spend (UTC) across every family, cached for 60 s. Used by the daily budget breaker. */
export const getTodayCostMicros = async (now: Date = new Date()): Promise<number> => {
  const day = startOfUtcDay(now).getTime();
  if (todayCache && todayCache.day === day && todayCache.expiresAt > now.getTime()) {
    return todayCache.micros;
  }
  const micros = Number(
    (await AiUsage.sum('cost_usd_micros', { where: { created_at: { [Op.gte]: new Date(day) } } })) ?? 0
  );
  todayCache = { day, micros, expiresAt: now.getTime() + TODAY_CACHE_MS };
  return micros;
};

/** Test hook. */
export const resetTodayCostCache = (): void => {
  todayCache = null;
};

export const recordUsage = async (row: Omit<AiUsageAttributes, 'id' | 'created_at'>): Promise<void> => {
  await AiUsage.create(row);
  if (todayCache) {
    todayCache.micros += row.cost_usd_micros;
  }
};

export const deleteExpiredUsage = async (now: Date = new Date()): Promise<number> => {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - AI_USAGE_RETENTION_MONTHS);
  return AiUsage.destroy({ where: { created_at: { [Op.lt]: cutoff } } });
};
