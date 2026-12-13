import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  normalizeMealDiaryDish,
  planMealDiaryMove,
  type MealDiarySlotValue,
} from '@meal-diary/shared';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { captureEvent, captureException } from '@/lib/analytics/posthog';
import { isNetworkError } from '@/lib/auth/httpError';
import { buildSaveDailyMealPayload } from '@/lib/diary/buildSaveDailyMealPayload';
import {
  mealDiaryWeekHasPending,
  recordMealDiaryPendingEdit,
} from '@/lib/diary/mealDiaryPendingQueue';
import { flushMealDiaryPending } from '@/lib/diary/mealDiarySync';
import { saveWeeklyMealsCache } from '@/lib/diary/mealDiaryStorage';
import { bumpMealDiaryFetchRevision } from '@/lib/diary/mealDiaryFetchRevision';
import { applyLocalSlotValue } from '@/lib/diary/mealDiarySlotState';
import { mealDiaryKeys, resolveMealDiaryErrorMessage, useSaveDailyMeal } from '@/lib/queries/mealDiary';
import type { DailyMeal, MealType, SelectedMeal } from '@/types/mealDiary';

const emptySelectedMeal: SelectedMeal = {
  type: null,
  mealSlotId: null,
  dayOfWeek: null,
  name: '',
  recipeId: null,
};

function getExistingMealValues(
  dayMeal: DailyMeal | undefined,
  mealType: MealType | null,
  mealSlotId: number | null
): { name: string; recipeId: number | null } {
  if (!dayMeal) {
    return { name: '', recipeId: null };
  }

  if (mealSlotId != null && dayMeal.slots?.length) {
    const slot = dayMeal.slots.find((entry) => entry.meal_slot_id === mealSlotId);
    return {
      name: slot?.dish || '',
      recipeId: slot?.recipe_id ?? null,
    };
  }

  if (!mealType) {
    return { name: '', recipeId: null };
  }

  const recipeIdKey = `${mealType}_recipe_id` as
    | 'breakfast_recipe_id'
    | 'lunch_recipe_id'
    | 'dinner_recipe_id';

  return {
    name: dayMeal[mealType] || '',
    recipeId: dayMeal[recipeIdKey] ?? null,
  };
}

function resolveMealSlotId(
  weeklyMeals: DailyMeal[],
  dayOfWeek: number,
  mealType: MealType | null,
  mealSlotId: number | null
): number | null {
  if (mealSlotId != null) {
    return mealSlotId;
  }
  if (!mealType) {
    return null;
  }
  const dayMeal = weeklyMeals.find((meal) => meal.day_of_week === dayOfWeek);
  return dayMeal?.slots?.find((slot) => slot.legacy_key === mealType)?.meal_slot_id ?? null;
}

function readDeviceSlotValue(
  weeklyMeals: DailyMeal[],
  dayOfWeek: number,
  mealType: MealType | null,
  mealSlotId: number
): MealDiarySlotValue {
  const dayMeal = weeklyMeals.find((meal) => meal.day_of_week === dayOfWeek);
  const slot = dayMeal?.slots?.find((entry) => entry.meal_slot_id === mealSlotId);
  if (slot) {
    return {
      dish: normalizeMealDiaryDish(slot.dish),
      recipe_id: slot.recipe_id ?? null,
      eater_ids: slot.eater_ids ?? null,
    };
  }
  if (dayMeal && mealType) {
    const recipeIdKey = `${mealType}_recipe_id` as
      | 'breakfast_recipe_id'
      | 'lunch_recipe_id'
      | 'dinner_recipe_id';
    return {
      dish: normalizeMealDiaryDish(dayMeal[mealType]),
      recipe_id: dayMeal[recipeIdKey] ?? null,
    };
  }
  return { dish: null, recipe_id: null };
}

export interface DiarySlotRef {
  dayOfWeek: number;
  mealSlotId: number;
}

/**
 * Queues a move (or swap) as two sync edits: target first, then the source tagged with
 * move_target so the server holds it back if the target conflicts (a duplicate, never a
 * lost entry). Applies both locally.
 */
export async function queueMealDiaryMove(
  queryClient: QueryClient,
  familyGroupId: number,
  weekKey: string,
  weeklyMeals: DailyMeal[],
  from: DiarySlotRef,
  to: DiarySlotRef
): Promise<{ swap: boolean; meals: DailyMeal[] }> {
  bumpMealDiaryFetchRevision(familyGroupId, weekKey);
  const sourceValue = readDeviceSlotValue(weeklyMeals, from.dayOfWeek, null, from.mealSlotId);
  const targetValue = readDeviceSlotValue(weeklyMeals, to.dayOfWeek, null, to.mealSlotId);
  const plan = planMealDiaryMove(sourceValue, targetValue);
  const moveTarget = { day_of_week: to.dayOfWeek, meal_slot_id: to.mealSlotId };
  const edits: Array<[DiarySlotRef, MealDiarySlotValue, MealDiarySlotValue, typeof moveTarget?]> = [
    [to, targetValue, plan.target],
    [from, sourceValue, plan.source, moveTarget],
  ];
  let meals = weeklyMeals;
  for (const [slot, baseline, value, target] of edits) {
    await recordMealDiaryPendingEdit(familyGroupId, {
      week_start_date: weekKey,
      day_of_week: slot.dayOfWeek,
      meal_slot_id: slot.mealSlotId,
      baseline,
      dish: value.dish,
      recipe_id: value.recipe_id,
      eater_ids: value.eater_ids ?? null,
      ...(target ? { move_target: target } : {}),
    });
    meals = applyLocalSlotValue(
      meals,
      weekKey,
      slot.dayOfWeek,
      slot.mealSlotId,
      null,
      value.dish,
      value.recipe_id,
      value.eater_ids ?? null
    );
  }
  queryClient.setQueryData(mealDiaryKeys.weekly(familyGroupId, weekKey), meals);
  await saveWeeklyMealsCache(familyGroupId, weekKey, meals);
  return { swap: plan.swap, meals };
}

/** Queues reviewed Fill my week picks as sync edits (eaters untouched), applies them locally, then flushes. */
export async function applyFillWeekEntries(
  queryClient: QueryClient,
  familyGroupId: number,
  weekKey: string,
  weeklyMeals: DailyMeal[],
  entries: { day_of_week: number; meal_slot_id: number; recipe_id: number; dish: string }[]
): Promise<void> {
  bumpMealDiaryFetchRevision(familyGroupId, weekKey);
  let meals = weeklyMeals;
  for (const entry of entries) {
    await recordMealDiaryPendingEdit(familyGroupId, {
      week_start_date: weekKey,
      day_of_week: entry.day_of_week,
      meal_slot_id: entry.meal_slot_id,
      baseline: dishBaseline(readDeviceSlotValue(meals, entry.day_of_week, null, entry.meal_slot_id)),
      dish: entry.dish,
      recipe_id: entry.recipe_id,
    });
    meals = applyLocalSlotValue(meals, weekKey, entry.day_of_week, entry.meal_slot_id, null, entry.dish, entry.recipe_id);
  }
  queryClient.setQueryData(mealDiaryKeys.weekly(familyGroupId, weekKey), meals);
  await saveWeeklyMealsCache(familyGroupId, weekKey, meals);
  void flushMealDiaryPending(queryClient, familyGroupId);
}

function dishBaseline({ dish, recipe_id }: MealDiarySlotValue): MealDiarySlotValue {
  return { dish, recipe_id };
}

export function useMealDiaryEditor() {
  const queryClient = useQueryClient();
  const [selectedMeal, setSelectedMeal] = useState<SelectedMeal>(emptySelectedMeal);
  const [openedWithMeal, setOpenedWithMeal] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveDailyMealMutation = useSaveDailyMeal();

  const isModalVisible =
    (selectedMeal.type !== null || selectedMeal.mealSlotId !== null) &&
    selectedMeal.dayOfWeek !== null;

  const openMealEditor = useCallback(
    (
      mealType: MealType | null,
      dayOfWeek: number,
      weeklyMeals: DailyMeal[],
      mealSlotId: number | null = null
    ) => {
      const dayMeal = weeklyMeals.find((meal) => meal.day_of_week === dayOfWeek);
      const existing = getExistingMealValues(dayMeal, mealType, mealSlotId);

      setSelectedMeal({
        type: mealType,
        mealSlotId,
        dayOfWeek,
        name: existing.name,
        recipeId: existing.recipeId,
      });
      setOpenedWithMeal(!!(existing.name.trim() || existing.recipeId));
      setSaveError(null);
    },
    []
  );

  const closeMealEditor = useCallback(() => {
    setSelectedMeal(emptySelectedMeal);
    setSaveError(null);
  }, []);

  const updateMealName = useCallback((name: string) => {
    setSelectedMeal((current) => ({
      ...current,
      name,
      recipeId: null,
    }));
  }, []);

  const updateRecipeSelection = useCallback((recipeId: number | null, name: string) => {
    setSelectedMeal((current) => ({
      ...current,
      recipeId,
      name,
    }));
  }, []);

  const queueOfflineEdit = useCallback(
    async (
      familyGroupId: number,
      weekKey: string,
      weeklyMeals: DailyMeal[],
      mealType: MealType | null,
      dayOfWeek: number,
      mealName: string,
      recipeId: number | null,
      mealSlotId: number
    ) => {
      const dish = normalizeMealDiaryDish(mealName);
      const nextRecipeId = recipeId ?? null;
      bumpMealDiaryFetchRevision(familyGroupId, weekKey);
      await recordMealDiaryPendingEdit(familyGroupId, {
        week_start_date: weekKey,
        day_of_week: dayOfWeek,
        meal_slot_id: mealSlotId,
        baseline: dishBaseline(readDeviceSlotValue(weeklyMeals, dayOfWeek, mealType, mealSlotId)),
        dish,
        recipe_id: nextRecipeId,
      });
      const nextMeals = applyLocalSlotValue(
        weeklyMeals,
        weekKey,
        dayOfWeek,
        mealSlotId,
        mealType,
        dish,
        nextRecipeId
      );
      queryClient.setQueryData(mealDiaryKeys.weekly(familyGroupId, weekKey), nextMeals);
      await saveWeeklyMealsCache(familyGroupId, weekKey, nextMeals);
    },
    [queryClient]
  );

  /** Eater edits always go through the sync queue (the legacy PATCH ignores eaters). */
  const setSlotEaters = useCallback(
    async (
      familyGroupId: number,
      weekKey: string,
      weeklyMeals: DailyMeal[],
      dayOfWeek: number,
      mealSlotId: number,
      eaterIds: number[] | null,
      eaterCount: number
    ) => {
      const current = readDeviceSlotValue(weeklyMeals, dayOfWeek, null, mealSlotId);
      bumpMealDiaryFetchRevision(familyGroupId, weekKey);
      await recordMealDiaryPendingEdit(familyGroupId, {
        week_start_date: weekKey,
        day_of_week: dayOfWeek,
        meal_slot_id: mealSlotId,
        baseline: current,
        dish: current.dish,
        recipe_id: current.recipe_id,
        eater_ids: eaterIds,
      });
      const nextMeals = applyLocalSlotValue(
        weeklyMeals,
        weekKey,
        dayOfWeek,
        mealSlotId,
        null,
        current.dish,
        current.recipe_id,
        eaterIds
      );
      queryClient.setQueryData(mealDiaryKeys.weekly(familyGroupId, weekKey), nextMeals);
      await saveWeeklyMealsCache(familyGroupId, weekKey, nextMeals);
      void flushMealDiaryPending(queryClient, familyGroupId);
      captureEvent('diary_eaters_set', {
        eater_count: eaterCount,
        is_everyone: eaterIds === null,
      });
    },
    [queryClient]
  );

  /** Returns whether it was a swap, for the screen's announcement. */
  const moveSlot = useCallback(
    async (
      familyGroupId: number,
      weekKey: string,
      weeklyMeals: DailyMeal[],
      from: DiarySlotRef,
      to: DiarySlotRef,
      method: 'drag' | 'menu'
    ) => {
      const { swap } = await queueMealDiaryMove(
        queryClient,
        familyGroupId,
        weekKey,
        weeklyMeals,
        from,
        to
      );
      void flushMealDiaryPending(queryClient, familyGroupId);
      captureEvent('diary_entry_moved', { method, swap });
      return swap;
    },
    [queryClient]
  );

  const performSave = useCallback(
    async (
      familyGroupId: number,
      weekKey: string,
      weeklyMeals: DailyMeal[],
      mealType: MealType | null,
      dayOfWeek: number,
      mealName: string,
      recipeId: number | null,
      mealSlotId: number | null,
      recordSavedEvent = false
    ) => {
      setSaveError(null);
      const resolvedMealSlotId = resolveMealSlotId(
        weeklyMeals,
        dayOfWeek,
        mealType,
        mealSlotId
      );
      if (
        Platform.OS !== 'web' &&
        resolvedMealSlotId != null &&
        (await mealDiaryWeekHasPending(familyGroupId, weekKey))
      ) {
        await queueOfflineEdit(
          familyGroupId,
          weekKey,
          weeklyMeals,
          mealType,
          dayOfWeek,
          mealName,
          recipeId,
          resolvedMealSlotId
        );
        if (recordSavedEvent) {
          captureEvent('diary_meal_saved');
        }
        closeMealEditor();
        return;
      }

      try {
        const payload = buildSaveDailyMealPayload(
          weeklyMeals,
          weekKey,
          dayOfWeek,
          mealType,
          mealName,
          recipeId,
          mealSlotId
        );

        await saveDailyMealMutation.mutateAsync({ familyGroupId, payload });
        if (recordSavedEvent) {
          captureEvent('diary_meal_saved');
        }
        closeMealEditor();
      } catch (error) {
        if (Platform.OS !== 'web' && resolvedMealSlotId != null && isNetworkError(error)) {
          await queueOfflineEdit(
            familyGroupId,
            weekKey,
            weeklyMeals,
            mealType,
            dayOfWeek,
            mealName,
            recipeId,
            resolvedMealSlotId
          );
          if (recordSavedEvent) {
            captureEvent('diary_meal_saved');
          }
          closeMealEditor();
          return;
        }
        captureException(error, { category: 'diary' });
        setSaveError(resolveMealDiaryErrorMessage(error));
      }
    },
    [closeMealEditor, queueOfflineEdit, saveDailyMealMutation]
  );

  const handleSave = useCallback(
    async (familyGroupId: number | undefined, weekKey: string, weeklyMeals: DailyMeal[]) => {
      if (
        !familyGroupId ||
        selectedMeal.dayOfWeek === null ||
        (selectedMeal.type === null && selectedMeal.mealSlotId === null)
      ) {
        return;
      }

      await performSave(
        familyGroupId,
        weekKey,
        weeklyMeals,
        selectedMeal.type,
        selectedMeal.dayOfWeek,
        selectedMeal.name,
        selectedMeal.recipeId,
        selectedMeal.mealSlotId,
        true
      );
    },
    [performSave, selectedMeal]
  );

  const handleClear = useCallback(
    async (familyGroupId: number | undefined, weekKey: string, weeklyMeals: DailyMeal[]) => {
      if (
        !familyGroupId ||
        selectedMeal.dayOfWeek === null ||
        (selectedMeal.type === null && selectedMeal.mealSlotId === null)
      ) {
        return;
      }

      setSelectedMeal((current) => ({
        ...current,
        name: '',
        recipeId: null,
      }));

      await performSave(
        familyGroupId,
        weekKey,
        weeklyMeals,
        selectedMeal.type,
        selectedMeal.dayOfWeek,
        '',
        null,
        selectedMeal.mealSlotId
      );
    },
    [performSave, selectedMeal.dayOfWeek, selectedMeal.mealSlotId, selectedMeal.type]
  );

  return {
    selectedMeal,
    openedWithMeal,
    isModalVisible,
    isSaving: saveDailyMealMutation.isPending,
    saveError,
    openMealEditor,
    closeMealEditor,
    updateMealName,
    updateRecipeSelection,
    handleSave,
    handleClear,
    setSlotEaters,
    moveSlot,
  };
}
