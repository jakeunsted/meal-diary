import { describe, expect, it } from 'vitest';

import {
  mealDiarySlotValuesEqual,
  mealDiarySlotValuesMatch,
  normalizeMealDiaryDish,
  normalizeMealDiaryEaterIds,
  planMealDiaryMove,
  toggleMealDiaryEater,
} from '../../index.ts';

describe('normalizeMealDiaryDish', () => {
  it('trims a dish and treats a blank string as null', () => {
    expect(normalizeMealDiaryDish('  Soup  ')).toBe('Soup');
    expect(normalizeMealDiaryDish('')).toBeNull();
    expect(normalizeMealDiaryDish('   ')).toBeNull();
    expect(normalizeMealDiaryDish(null)).toBeNull();
  });
});

describe('mealDiarySlotValuesMatch', () => {
  it('matches a blank dish with null when the recipe is the same', () => {
    expect(
      mealDiarySlotValuesMatch(
        { dish: '', recipe_id: null },
        { dish: null, recipe_id: null }
      )
    ).toBe(true);
    expect(
      mealDiarySlotValuesMatch(
        { dish: '   ', recipe_id: 4 },
        { dish: null, recipe_id: 4 }
      )
    ).toBe(true);
  });

  it('matches dishes that differ only by surrounding whitespace', () => {
    expect(
      mealDiarySlotValuesMatch(
        { dish: ' Soup ', recipe_id: null },
        { dish: 'Soup', recipe_id: null }
      )
    ).toBe(true);
  });

  it('requires both the normalized dish and the recipe to be equal', () => {
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: null },
        { dish: 'Stew', recipe_id: null }
      )
    ).toBe(false);
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: 4 },
        { dish: 'Soup', recipe_id: null }
      )
    ).toBe(false);
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: 4 },
        { dish: 'Soup', recipe_id: 4 }
      )
    ).toBe(true);
  });
});

describe('normalizeMealDiaryEaterIds', () => {
  it('dedupes, sorts and drops non-positive or non-integer ids', () => {
    expect(normalizeMealDiaryEaterIds([3, 1, 3, 0, -2, 1.5, 2])).toEqual([1, 2, 3]);
  });

  it('treats empty, null and undefined as null', () => {
    expect(normalizeMealDiaryEaterIds([])).toBeNull();
    expect(normalizeMealDiaryEaterIds([0, -1])).toBeNull();
    expect(normalizeMealDiaryEaterIds(null)).toBeNull();
    expect(normalizeMealDiaryEaterIds(undefined)).toBeNull();
  });
});

describe('mealDiarySlotValuesMatch with eater_ids', () => {
  it('ignores eater_ids when either side lacks the key', () => {
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: null, eater_ids: [3] },
        { dish: 'Soup', recipe_id: null }
      )
    ).toBe(true);
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: null },
        { dish: 'Soup', recipe_id: null, eater_ids: null }
      )
    ).toBe(true);
  });

  it('compares eater_ids when both sides have them', () => {
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: null, eater_ids: null },
        { dish: 'Soup', recipe_id: null, eater_ids: [3] }
      )
    ).toBe(false);
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: null, eater_ids: [3, 1] },
        { dish: 'Soup', recipe_id: null, eater_ids: [1, 3] }
      )
    ).toBe(true);
    expect(
      mealDiarySlotValuesMatch(
        { dish: 'Soup', recipe_id: null, eater_ids: [] },
        { dish: 'Soup', recipe_id: null, eater_ids: null }
      )
    ).toBe(true);
  });
});

describe('mealDiarySlotValuesEqual', () => {
  it('is false when only one side has eater_ids', () => {
    expect(
      mealDiarySlotValuesEqual(
        { dish: 'Soup', recipe_id: null, eater_ids: null },
        { dish: 'Soup', recipe_id: null }
      )
    ).toBe(false);
    expect(
      mealDiarySlotValuesEqual(
        { dish: 'Soup', recipe_id: null, eater_ids: [2, 1] },
        { dish: 'Soup', recipe_id: null, eater_ids: [1, 2] }
      )
    ).toBe(true);
    expect(
      mealDiarySlotValuesEqual(
        { dish: 'Soup', recipe_id: null },
        { dish: 'Soup', recipe_id: null }
      )
    ).toBe(true);
  });
});

describe('toggleMealDiaryEater', () => {
  const profileIds = [1, 2, 3];

  it('removes one person from everyone', () => {
    expect(toggleMealDiaryEater(null, profileIds, 2)).toEqual([1, 3]);
  });

  it('collapses to null when the last missing person is re-added', () => {
    expect(toggleMealDiaryEater([3, 1], profileIds, 2)).toBeNull();
  });

  it('returns the input unchanged when removing the last selected person', () => {
    const current = [2];
    expect(toggleMealDiaryEater(current, profileIds, 2)).toBe(current);
  });

  it('ignores ids not in profileIds', () => {
    expect(toggleMealDiaryEater([1, 99], profileIds, 3)).toEqual([1, 3]);
    const current = [1];
    expect(toggleMealDiaryEater(current, profileIds, 99)).toBe(current);
  });
});

describe('planMealDiaryMove', () => {
  const empty = { dish: null, recipe_id: null, eater_ids: null };

  it('moves to an empty target and clears the source to all-null', () => {
    expect(
      planMealDiaryMove({ dish: 'Stew', recipe_id: 4, eater_ids: [2, 5] }, { dish: null, recipe_id: null })
    ).toEqual({
      source: empty,
      target: { dish: 'Stew', recipe_id: 4, eater_ids: [2, 5] },
      swap: false,
    });
  });

  it('swaps with a filled target, carrying eaters both ways', () => {
    expect(
      planMealDiaryMove(
        { dish: 'Stew', recipe_id: 4, eater_ids: [2, 5] },
        { dish: null, recipe_id: 7, eater_ids: [3] }
      )
    ).toEqual({
      source: { dish: null, recipe_id: 7, eater_ids: [3] },
      target: { dish: 'Stew', recipe_id: 4, eater_ids: [2, 5] },
      swap: true,
    });
  });

  it('treats a blank-dish target as empty', () => {
    const plan = planMealDiaryMove(
      { dish: 'Soup', recipe_id: null, eater_ids: null },
      { dish: '   ', recipe_id: null, eater_ids: [1] }
    );
    expect(plan.swap).toBe(false);
    expect(plan.source).toEqual(empty);
  });

  it('always sets eater_ids, defaulting absent to null', () => {
    const plan = planMealDiaryMove({ dish: 'Soup', recipe_id: null }, { dish: 'Toast', recipe_id: null });
    expect(plan.swap).toBe(true);
    expect(plan.source).toEqual({ dish: 'Toast', recipe_id: null, eater_ids: null });
    expect(plan.target).toEqual({ dish: 'Soup', recipe_id: null, eater_ids: null });
  });
});
