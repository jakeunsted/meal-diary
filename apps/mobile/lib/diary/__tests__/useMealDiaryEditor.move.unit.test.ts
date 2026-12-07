import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DailyMeal, DayMealSlot } from '@/types/mealDiary';

const storage = vi.hoisted(() => {
  const store = new Map<string, string>();
  return {
    store,
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: async (key: string) => {
      store.delete(key);
    },
    getAllKeys: async () => [...store.keys()],
    multiRemove: async (keys: string[]) => {
      for (const key of keys) {
        store.delete(key);
      }
    },
  };
});

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: vi.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  addNetworkStateListener: vi.fn(() => ({ remove: () => undefined })),
}));
vi.mock('@/lib/api/client', () => ({ apiFetch: vi.fn(), ApiError: class extends Error {} }));
vi.mock('@/lib/analytics/posthog', () => ({ captureEvent: vi.fn(), captureException: vi.fn() }));

import {
  clearAllMealDiaryPendingQueues,
  getMealDiaryPendingSlots,
} from '@/lib/diary/mealDiaryPendingQueue';
import { queueMealDiaryMove } from '@/lib/diary/useMealDiaryEditor';
import { mealDiaryKeys } from '@/lib/queries/mealDiary';

const WEEK = '2026-12-07';
const FAMILY_ID = 7;

const slot = (
  dish: string | null,
  recipeId: number | null = null,
  eaterIds: number[] | null = null
): DayMealSlot => ({
  id: 10,
  meal_slot_id: 10,
  name: 'Dinner',
  position: 0,
  dish,
  recipe_id: recipeId,
  eater_ids: eaterIds,
  legacy_key: 'dinner',
});

const day = (dayOfWeek: number, dinner: DayMealSlot): DailyMeal => ({
  day_of_week: dayOfWeek,
  week_start_date: WEEK,
  breakfast: null,
  lunch: null,
  dinner: dinner.dish,
  breakfast_recipe_id: null,
  lunch_recipe_id: null,
  dinner_recipe_id: dinner.recipe_id,
  slots: [dinner],
});

const MONDAY = { dayOfWeek: 1, mealSlotId: 10 };
const WEDNESDAY = { dayOfWeek: 3, mealSlotId: 10 };
const FRIDAY = { dayOfWeek: 5, mealSlotId: 10 };

describe('queueMealDiaryMove', () => {
  beforeEach(async () => {
    storage.store.clear();
    await clearAllMealDiaryPendingQueues();
  });

  it('queues the target then the source, each with its full baseline', async () => {
    const queryClient = new QueryClient();
    const week = [day(1, slot('Stew', 4, [2, 5])), day(3, slot(null))];

    const { swap, meals } = await queueMealDiaryMove(
      queryClient,
      FAMILY_ID,
      WEEK,
      week,
      MONDAY,
      WEDNESDAY
    );

    expect(swap).toBe(false);
    expect(getMealDiaryPendingSlots(FAMILY_ID)).toEqual([
      {
        week_start_date: WEEK,
        day_of_week: 3,
        meal_slot_id: 10,
        baseline: { dish: null, recipe_id: null, eater_ids: null },
        dish: 'Stew',
        recipe_id: 4,
        eater_ids: [2, 5],
      },
      {
        week_start_date: WEEK,
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Stew', recipe_id: 4, eater_ids: [2, 5] },
        dish: null,
        recipe_id: null,
        eater_ids: null,
        move_target: { day_of_week: 3, meal_slot_id: 10 },
      },
    ]);

    expect(meals[0].slots?.[0]).toMatchObject({ dish: null, recipe_id: null, eater_ids: null });
    expect(meals[0].dinner).toBeNull();
    expect(meals[1].slots?.[0]).toMatchObject({ dish: 'Stew', recipe_id: 4, eater_ids: [2, 5] });
    expect(meals[1].dinner).toBe('Stew');
    expect(queryClient.getQueryData(mealDiaryKeys.weekly(FAMILY_ID, WEEK))).toEqual(meals);
  });

  it('swaps with a filled target', async () => {
    const week = [day(1, slot('Stew', 4)), day(3, slot('Tacos'))];

    const { swap, meals } = await queueMealDiaryMove(
      new QueryClient(),
      FAMILY_ID,
      WEEK,
      week,
      MONDAY,
      WEDNESDAY
    );

    expect(swap).toBe(true);
    expect(meals[0].slots?.[0]).toMatchObject({ dish: 'Tacos', recipe_id: null });
    expect(meals[1].slots?.[0]).toMatchObject({ dish: 'Stew', recipe_id: 4 });
  });

  it('keeps the original baseline when a pending slot moves again', async () => {
    const queryClient = new QueryClient();
    const week = [day(1, slot('Stew', 4)), day(3, slot(null)), day(5, slot(null))];

    const first = await queueMealDiaryMove(queryClient, FAMILY_ID, WEEK, week, MONDAY, WEDNESDAY);
    await queueMealDiaryMove(queryClient, FAMILY_ID, WEEK, first.meals, WEDNESDAY, FRIDAY);

    const pending = getMealDiaryPendingSlots(FAMILY_ID);
    const byDay = Object.fromEntries(pending.map((entry) => [entry.day_of_week, entry]));
    // Wednesday is back to its server value, so it drops out of the queue.
    expect(Object.keys(byDay).sort()).toEqual(['1', '5']);
    expect(byDay[1].baseline).toEqual({ dish: 'Stew', recipe_id: 4, eater_ids: null });
    expect(byDay[5]).toMatchObject({
      baseline: { dish: null, recipe_id: null, eater_ids: null },
      dish: 'Stew',
      recipe_id: 4,
    });
  });
});
