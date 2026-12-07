export interface MealDiarySlotValue {
  dish: string | null;
  recipe_id: number | null;
  /** Who is eating. null = everyone. Absent = unchanged / not sent (older clients). */
  eater_ids?: number[] | null;
}

export interface MealDiarySlotRef {
  day_of_week: number;
  meal_slot_id: number;
}

export interface MealDiarySyncSlot {
  day_of_week: number;
  meal_slot_id: number;
  baseline: MealDiarySlotValue;
  dish: string | null;
  recipe_id: number | null;
  eater_ids?: number[] | null;
  /** Set on a move's source edit: the server holds it back (as a conflict) unless this target lands. */
  move_target?: MealDiarySlotRef;
}

export interface MealDiarySyncRequest {
  week_start_date: string;
  slots: MealDiarySyncSlot[];
}

export type MealDiarySyncStatus =
  | 'applied'
  | 'already_saved'
  | 'conflict'
  | 'slot_removed'
  | 'recipe_rejected';

export interface MealDiarySyncResult {
  day_of_week: number;
  meal_slot_id: number;
  status: MealDiarySyncStatus;
  /** Present only when status is conflict. Dish is trimmed; a blank dish is null. */
  yours?: MealDiarySlotValue;
  /** Server value. Present only when status is conflict. */
  theirs?: MealDiarySlotValue;
  /** Submitted baseline. Present only when status is conflict. */
  baseline?: MealDiarySlotValue;
}

export interface MealDiaryResolveSlot {
  day_of_week: number;
  meal_slot_id: number;
  dish: string | null;
  recipe_id: number | null;
  eater_ids?: number[] | null;
  expected: MealDiarySlotValue;
  baseline: MealDiarySlotValue;
}

export interface MealDiaryResolveRequest {
  week_start_date: string;
  keep_mine: MealDiaryResolveSlot[];
}

/** Trim a dish and treat a blank string as null. Non-strings are null. */
export const normalizeMealDiaryDish = (
  dish: string | null | undefined
): string | null => {
  if (typeof dish !== 'string') {
    return null;
  }
  const trimmed = dish.trim();
  return trimmed.length === 0 ? null : trimmed;
};

/** Keep positive integers, dedupe and sort ascending. Empty, null or undefined is null (everyone). */
export const normalizeMealDiaryEaterIds = (
  ids: readonly number[] | null | undefined
): number[] | null => {
  if (!ids) {
    return null;
  }
  const kept = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].sort(
    (left, right) => left - right
  );
  return kept.length === 0 ? null : kept;
};

const sameEaterIds = (left: number[] | null, right: number[] | null): boolean =>
  left === null || right === null
    ? left === right
    : left.length === right.length && left.every((id, index) => id === right[index]);

/**
 * Shared equality check for a diary slot.
 * Both dishes are normalized, then dish and recipe_id must both be equal.
 * eater_ids are compared only when both sides carry the key.
 */
export const mealDiarySlotValuesMatch = (
  left: MealDiarySlotValue,
  right: MealDiarySlotValue
): boolean =>
  normalizeMealDiaryDish(left.dish) === normalizeMealDiaryDish(right.dish) &&
  (left.recipe_id ?? null) === (right.recipe_id ?? null) &&
  (left.eater_ids === undefined ||
    right.eater_ids === undefined ||
    sameEaterIds(
      normalizeMealDiaryEaterIds(left.eater_ids),
      normalizeMealDiaryEaterIds(right.eater_ids)
    ));

/** Strict equality: values match and both sides either carry eater_ids or both leave it out. */
export const mealDiarySlotValuesEqual = (
  left: MealDiarySlotValue,
  right: MealDiarySlotValue
): boolean =>
  mealDiarySlotValuesMatch(left, right) &&
  (left.eater_ids === undefined) === (right.eater_ids === undefined);

/**
 * Toggle one profile in an eater list. null = everyone.
 * Removing the last selected person returns current unchanged; selecting everyone collapses to null.
 */
export const toggleMealDiaryEater = (
  current: number[] | null,
  profileIds: readonly number[],
  profileId: number
): number[] | null => {
  if (!profileIds.includes(profileId)) {
    return current;
  }
  const selected = new Set(
    current === null ? profileIds : current.filter((id) => profileIds.includes(id))
  );
  if (selected.has(profileId)) {
    selected.delete(profileId);
  } else {
    selected.add(profileId);
  }
  if (selected.size === 0) {
    return current;
  }
  if (profileIds.every((id) => selected.has(id))) {
    return null;
  }
  return normalizeMealDiaryEaterIds([...selected]);
};

const withEaterIdsSet = (value: MealDiarySlotValue): MealDiarySlotValue => ({
  dish: value.dish,
  recipe_id: value.recipe_id ?? null,
  eater_ids: value.eater_ids ?? null,
});

/**
 * Plan a diary move from source to target slot.
 * A filled target (dish or recipe after normalizing) swaps; an empty target moves and clears the source.
 * eater_ids is always set on both outputs.
 */
export const planMealDiaryMove = (
  source: MealDiarySlotValue,
  target: MealDiarySlotValue
): { source: MealDiarySlotValue; target: MealDiarySlotValue; swap: boolean } => {
  const swap = normalizeMealDiaryDish(target.dish) !== null || (target.recipe_id ?? null) !== null;
  return {
    source: swap ? withEaterIdsSet(target) : { dish: null, recipe_id: null, eater_ids: null },
    target: withEaterIdsSet(source),
    swap,
  };
};
