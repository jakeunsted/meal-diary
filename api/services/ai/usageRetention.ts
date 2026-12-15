import cron from 'node-cron';
import { deleteExpiredUsage } from './usage.service.ts';

/** Deletes AI usage records older than 13 months, daily at 03:15 UTC, in production. */
export const startAiUsageRetentionSchedule = (): void => {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  cron.schedule('15 3 * * *', () => {
    deleteExpiredUsage()
      .then((deleted) => {
        if (deleted > 0) {
          console.log(`AI usage retention: deleted ${deleted} rows`);
        }
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`AI usage retention failed: ${message}`);
      });
  }, { timezone: 'UTC' });
};
