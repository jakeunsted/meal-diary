import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Transaction } from 'sequelize';
import type { MealDiaryResolveSlot, MealDiarySyncSlot } from '@meal-diary/shared';
import {
  DailyMeal,
  DailyMealEntry,
  FamilyMember,
  MealDiary,
  Recipe,
} from '../../db/models/associations.ts';
import sequelize from '../../db/models/index.ts';
import { assertCanUpdateMealWeek } from '../entitlements.service.ts';
import { getWeeklyMeals, type DailyMealWithDay } from '../mealDiary.service.ts';
import {
  applySlotDishUpdates,
  getActiveMealSlots,
} from '../mealSlots.service.ts';
import {
  MealDiarySyncValidationError,
  parseMealDiaryResolveSlots,
  parseMealDiarySyncSlots,
  resolveMealDiarySync,
  syncMealDiarySlots,
} from '../mealDiarySync.service.ts';

vi.mock('../entitlements.service.ts', () => ({
  assertCanUpdateMealWeek: vi.fn(),
}));

vi.mock('../mealSlots.service.ts', () => ({
  getActiveMealSlots: vi.fn(),
  applySlotDishUpdates: vi.fn(),
}));

vi.mock('../mealDiary.service.ts', () => ({
  getWeeklyMeals: vi.fn(),
}));

const weekStart = new Date('2026-10-19T00:00:00.000Z');

const weekDays: DailyMealWithDay[] = [
  {
    day_of_week: 1,
    breakfast: null,
    lunch: null,
    dinner: 'Soup',
    breakfast_recipe_id: null,
    lunch_recipe_id: null,
    dinner_recipe_id: null,
    slots: [],
  },
];

interface ServerEntry {
  meal_slot_id: number;
  dish: string | null;
  recipe_id: number | null;
  eater_ids?: number[] | null;
}

let serverEntries: ServerEntry[] = [];

const syncInput = (slots: MealDiarySyncSlot[]) =>
  syncMealDiarySlots({
    familyGroupId: 1,
    userId: 7,
    weekStartDate: weekStart,
    slots,
  });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  serverEntries = [];

  vi.mocked(assertCanUpdateMealWeek).mockResolvedValue({ plan: 'free' } as never);
  vi.mocked(getActiveMealSlots).mockResolvedValue([
    { id: 10, name: 'Dinner', position: 3, legacy_key: 'dinner' },
    { id: 11, name: 'Snack', position: 4, legacy_key: null },
  ]);
  vi.mocked(applySlotDishUpdates).mockResolvedValue(undefined);
  vi.mocked(getWeeklyMeals).mockResolvedValue(weekDays);

  vi.spyOn(sequelize, 'transaction').mockImplementation((async (
    callback: (transaction: object) => Promise<unknown>
  ) => callback({})) as never);

  vi.spyOn(MealDiary, 'findOrCreate').mockResolvedValue([
    { dataValues: { id: 9 } },
    false,
  ] as never);

  vi.spyOn(DailyMeal, 'findOrCreate').mockImplementation((async (options: {
    where?: { day_of_week?: number };
  }) => {
    const dayOfWeek = Number(options.where?.day_of_week);
    return [
      {
        dataValues: {
          id: 500 + dayOfWeek,
          day_of_week: dayOfWeek,
        },
      },
      false,
    ];
  }) as never);

  vi.spyOn(DailyMeal, 'findOne').mockImplementation((async (options: {
    where?: { id?: number };
  }) => {
    const id = Number(options.where?.id);
    return {
      dataValues: {
        id,
        day_of_week: id - 500,
        breakfast: null,
        lunch: null,
        dinner: null,
        breakfast_recipe_id: null,
        lunch_recipe_id: null,
        dinner_recipe_id: null,
      },
    };
  }) as never);

  vi.spyOn(DailyMeal, 'update').mockRejectedValue(new Error('unexpected daily meal update'));
  vi.spyOn(DailyMealEntry, 'create').mockRejectedValue(new Error('unexpected entry create'));
  vi.spyOn(DailyMealEntry, 'findOrCreate').mockRejectedValue(
    new Error('unexpected entry findOrCreate')
  );
  vi.spyOn(DailyMealEntry, 'update').mockRejectedValue(new Error('unexpected entry update'));
  vi.spyOn(DailyMealEntry, 'findAll').mockImplementation((async () =>
    serverEntries.map((entry) => ({
      dataValues: {
        daily_meal_id: 501,
        meal_slot_id: entry.meal_slot_id,
        dish: entry.dish,
        recipe_id: entry.recipe_id,
        eater_ids: entry.eater_ids ?? null,
      },
    }))
  ) as never);

  vi.spyOn(Recipe, 'findAll').mockResolvedValue([
    { dataValues: { id: 4 } },
  ] as never);
  vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([
    { dataValues: { id: 12 } },
    { dataValues: { id: 15 } },
    { dataValues: { id: 18 } },
  ] as never);
});

describe('syncMealDiarySlots', () => {
  it('applies a slot when the server still matches the baseline', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: ' Soup ', recipe_id: null },
        dish: 'Stew',
        recipe_id: 4,
      },
    ]);

    expect(assertCanUpdateMealWeek).toHaveBeenCalledWith(1, 7, weekStart);
    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    expect(result.dailyMeals).toEqual(weekDays);
    expect(result.appliedDays).toEqual([
      { day_of_week: 1, mealTypes: ['dinner'] },
    ]);
    expect(applySlotDishUpdates).toHaveBeenCalledTimes(1);
    expect(applySlotDishUpdates).toHaveBeenCalledWith(
      1,
      501,
      [{ meal_slot_id: 10, dish: 'Stew', recipe_id: 4 }],
      expect.anything()
    );
    expect(DailyMealEntry.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { daily_meal_id: 501 },
        lock: Transaction.LOCK.UPDATE,
      })
    );
    expect(vi.mocked(getWeeklyMeals).mock.invocationCallOrder[0]).toBeGreaterThan(
      vi.mocked(applySlotDishUpdates).mock.invocationCallOrder[0] ?? 0
    );
  });

  it('marks a slot already saved when yours matches the server', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: ' Soup ', recipe_id: null }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Toast', recipe_id: null },
        dish: 'Soup',
        recipe_id: null,
      },
    ]);

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'already_saved' },
    ]);
    expect(result.appliedDays).toEqual([]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
    expect(Recipe.findAll).not.toHaveBeenCalled();
  });

  it('returns a conflict and does not write when the server has moved', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: ' Salad ', recipe_id: null },
        dish: ' Stew ',
        recipe_id: 4,
      },
    ]);

    expect(result.results).toEqual([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        status: 'conflict',
        yours: { dish: 'Stew', recipe_id: 4 },
        theirs: { dish: 'Soup', recipe_id: null, eater_ids: null },
        baseline: { dish: 'Salad', recipe_id: null },
      },
    ]);
    expect(result.appliedDays).toEqual([]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
    expect(DailyMealEntry.create).not.toHaveBeenCalled();
    expect(DailyMealEntry.findOrCreate).not.toHaveBeenCalled();
    expect(DailyMeal.update).not.toHaveBeenCalled();
  });

  it('still applies a second slot on the same day when another slot conflicts', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Salad', recipe_id: null },
        dish: 'Stew',
        recipe_id: null,
      },
      {
        day_of_week: 1,
        meal_slot_id: 11,
        baseline: { dish: null, recipe_id: null },
        dish: ' Toast ',
        recipe_id: null,
      },
    ]);

    expect(result.results).toEqual([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        status: 'conflict',
        yours: { dish: 'Stew', recipe_id: null },
        theirs: { dish: 'Soup', recipe_id: null, eater_ids: null },
        baseline: { dish: 'Salad', recipe_id: null },
      },
      { day_of_week: 1, meal_slot_id: 11, status: 'applied' },
    ]);
    expect(applySlotDishUpdates).toHaveBeenCalledTimes(1);
    expect(applySlotDishUpdates).toHaveBeenCalledWith(
      1,
      501,
      [{ meal_slot_id: 11, dish: 'Toast', recipe_id: null }],
      expect.anything()
    );
    expect(result.appliedDays).toEqual([
      { day_of_week: 1, mealTypes: ['slot_11'] },
    ]);
  });

  it('does not recreate an entry for a removed slot', async () => {
    serverEntries = [{ meal_slot_id: 99, dish: 'Old stew', recipe_id: null }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 99,
        baseline: { dish: null, recipe_id: null },
        dish: 'Stew',
        recipe_id: null,
      },
    ]);

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 99, status: 'slot_removed' },
    ]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
    expect(DailyMealEntry.create).not.toHaveBeenCalled();
    expect(DailyMealEntry.findOrCreate).not.toHaveBeenCalled();
    expect(DailyMealEntry.update).not.toHaveBeenCalled();
    expect(DailyMeal.update).not.toHaveBeenCalled();
  });

  it('rejects a recipe that is not in the family and writes nothing', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Soup', recipe_id: null },
        dish: 'Stew',
        recipe_id: 99,
      },
    ]);

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'recipe_rejected' },
    ]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
  });

  it('returns the current week for an empty slot list without writing', async () => {
    const result = await syncInput([]);

    expect(result.results).toEqual([]);
    expect(result.dailyMeals).toEqual(weekDays);
    expect(result.appliedDays).toEqual([]);
    expect(assertCanUpdateMealWeek).toHaveBeenCalledWith(1, 7, weekStart);
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
    expect(getWeeklyMeals).toHaveBeenCalledWith(1, weekStart);
  });

  it('rejects a past week before any write', async () => {
    vi.mocked(assertCanUpdateMealWeek).mockRejectedValue(
      new Error('ENTITLEMENT_REQUIRED')
    );
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null }];

    await expect(
      syncInput([
        {
          day_of_week: 1,
          meal_slot_id: 10,
          baseline: { dish: 'Soup', recipe_id: null },
          dish: 'Stew',
          recipe_id: null,
        },
      ])
    ).rejects.toThrow('ENTITLEMENT_REQUIRED');

    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(MealDiary.findOrCreate).not.toHaveBeenCalled();
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
    expect(DailyMealEntry.findAll).not.toHaveBeenCalled();
    expect(getWeeklyMeals).not.toHaveBeenCalled();
  });
});

describe('resolveMealDiarySync', () => {
  const keepMine = (expectedDish: string): MealDiaryResolveSlot => ({
    day_of_week: 1,
    meal_slot_id: 10,
    dish: 'Stew',
    recipe_id: 4,
    expected: { dish: expectedDish, recipe_id: null },
    baseline: { dish: 'Soup', recipe_id: null },
  });

  it('writes only when the server still matches expected', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Pasta', recipe_id: null }];

    const result = await resolveMealDiarySync({
      familyGroupId: 1,
      userId: 7,
      weekStartDate: weekStart,
      keepMine: [keepMine('Pasta')],
    });

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    expect(applySlotDishUpdates).toHaveBeenCalledWith(
      1,
      501,
      [{ meal_slot_id: 10, dish: 'Stew', recipe_id: 4 }],
      expect.anything()
    );
  });

  it('returns a new conflict and does not write when the server has moved', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Curry', recipe_id: null }];

    const result = await resolveMealDiarySync({
      familyGroupId: 1,
      userId: 7,
      weekStartDate: weekStart,
      keepMine: [keepMine('Pasta')],
    });

    expect(result.results).toEqual([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        status: 'conflict',
        yours: { dish: 'Stew', recipe_id: 4 },
        theirs: { dish: 'Curry', recipe_id: null, eater_ids: null },
        baseline: { dish: 'Soup', recipe_id: null },
      },
    ]);
    expect(result.appliedDays).toEqual([]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
  });
});

describe('meal diary sync eater_ids', () => {
  it('applies an eaters-only edit and writes eater_ids', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Lasagne', recipe_id: 4, eater_ids: null }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Lasagne', recipe_id: 4, eater_ids: null },
        dish: 'Lasagne',
        recipe_id: 4,
        eater_ids: [15, 12],
      },
    ]);

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    expect(applySlotDishUpdates).toHaveBeenCalledWith(
      1,
      501,
      [{ meal_slot_id: 10, dish: 'Lasagne', recipe_id: 4, eater_ids: [12, 15] }],
      expect.anything()
    );
    expect(FamilyMember.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ where: { family_group_id: 1 }, attributes: ['id'] })
    );
  });

  it('drops unknown ids, and all-unknown becomes null', async () => {
    serverEntries = [
      { meal_slot_id: 10, dish: 'Lasagne', recipe_id: null, eater_ids: null },
      { meal_slot_id: 11, dish: 'Fruit', recipe_id: null, eater_ids: [12] },
    ];

    await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Lasagne', recipe_id: null, eater_ids: null },
        dish: 'Lasagne',
        recipe_id: null,
        eater_ids: [12, 99],
      },
      {
        day_of_week: 1,
        meal_slot_id: 11,
        baseline: { dish: 'Fruit', recipe_id: null, eater_ids: [12] },
        dish: 'Fruit',
        recipe_id: null,
        eater_ids: [98, 99],
      },
    ]);

    expect(vi.mocked(applySlotDishUpdates).mock.calls.map((call) => call[2])).toEqual([
      [{ meal_slot_id: 10, dish: 'Lasagne', recipe_id: null, eater_ids: [12] }],
      [{ meal_slot_id: 11, dish: 'Fruit', recipe_id: null, eater_ids: null }],
    ]);
  });

  it('does not load profiles when no slot sends a list', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: [12] }];

    await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Soup', recipe_id: null, eater_ids: [12] },
        dish: 'Soup',
        recipe_id: null,
        eater_ids: null,
      },
    ]);

    expect(FamilyMember.findAll).not.toHaveBeenCalled();
    expect(applySlotDishUpdates).toHaveBeenCalledWith(
      1,
      501,
      [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: null }],
      expect.anything()
    );
  });

  it('applies an older-client edit without eater_ids and leaves them alone', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: [12] }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Soup', recipe_id: null },
        dish: 'Stew',
        recipe_id: null,
      },
    ]);

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    const update = vi.mocked(applySlotDishUpdates).mock.calls[0][2][0];
    expect(update).toEqual({ meal_slot_id: 10, dish: 'Stew', recipe_id: null });
    expect(update.eater_ids).toBeUndefined();
  });

  it('still applies a dish edit with a dish-only baseline after a concurrent eater change', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: [15] }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Soup', recipe_id: null },
        dish: 'Stew',
        recipe_id: null,
      },
    ]);

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
  });

  it('conflicts when eaters changed since an eater baseline', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: [15] }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Soup', recipe_id: null, eater_ids: null },
        dish: 'Soup',
        recipe_id: null,
        eater_ids: [12],
      },
    ]);

    expect(result.results).toEqual([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        status: 'conflict',
        yours: { dish: 'Soup', recipe_id: null, eater_ids: [12] },
        theirs: { dish: 'Soup', recipe_id: null, eater_ids: [15] },
        baseline: { dish: 'Soup', recipe_id: null, eater_ids: null },
      },
    ]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
  });

  it('omits eater_ids from yours and baseline in a conflict when not sent', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Curry', recipe_id: null, eater_ids: [15] }];

    const result = await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Soup', recipe_id: null },
        dish: 'Stew',
        recipe_id: null,
      },
    ]);

    const conflict = result.results[0];
    expect(conflict.theirs).toEqual({ dish: 'Curry', recipe_id: null, eater_ids: [15] });
    expect(conflict.yours).not.toHaveProperty('eater_ids');
    expect(conflict.baseline).not.toHaveProperty('eater_ids');
  });

  it('stores eater_ids null when dish and recipe are cleared', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: [12] }];

    await syncInput([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: 'Soup', recipe_id: null, eater_ids: [12] },
        dish: null,
        recipe_id: null,
        eater_ids: [12],
      },
    ]);

    expect(applySlotDishUpdates).toHaveBeenCalledWith(
      1,
      501,
      [{ meal_slot_id: 10, dish: null, recipe_id: null, eater_ids: null }],
      expect.anything()
    );
  });

  it('applies resolve keep_mine with eater_ids', async () => {
    serverEntries = [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: [15] }];

    const result = await resolveMealDiarySync({
      familyGroupId: 1,
      userId: 7,
      weekStartDate: weekStart,
      keepMine: [
        {
          day_of_week: 1,
          meal_slot_id: 10,
          dish: 'Soup',
          recipe_id: null,
          eater_ids: [12, 18],
          expected: { dish: 'Soup', recipe_id: null, eater_ids: [15] },
          baseline: { dish: 'Soup', recipe_id: null, eater_ids: null },
        },
      ],
    });

    expect(result.results).toEqual([
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    expect(applySlotDishUpdates).toHaveBeenCalledWith(
      1,
      501,
      [{ meal_slot_id: 10, dish: 'Soup', recipe_id: null, eater_ids: [12, 18] }],
      expect.anything()
    );
  });

  it('throws a validation error for malformed eater_ids', () => {
    const slot = (eater_ids: unknown, baselineEaters?: unknown) => ({
      day_of_week: 1,
      meal_slot_id: 10,
      baseline: { dish: null, recipe_id: null, ...(baselineEaters === undefined ? {} : { eater_ids: baselineEaters }) },
      dish: 'Stew',
      recipe_id: null,
      eater_ids,
    });
    const message = 'eater_ids must be null or an array of up to 12 profile ids';

    for (const bad of ['all', 3, [], [0], [1.5], ['3'], Array.from({ length: 13 }, (_, i) => i + 1)]) {
      expect(() => parseMealDiarySyncSlots([slot(bad)])).toThrow(MealDiarySyncValidationError);
      expect(() => parseMealDiarySyncSlots([slot(bad)])).toThrow(message);
    }
    expect(() => parseMealDiarySyncSlots([slot(undefined, 'x')])).toThrow(message);
    expect(() =>
      parseMealDiaryResolveSlots([
        { ...slot([1]), expected: { dish: null, recipe_id: null, eater_ids: {} } },
      ])
    ).toThrow(message);
  });

  it('parses eater_ids: absent stays absent, null stays null, lists are normalized', () => {
    const [absent, none, list] = parseMealDiarySyncSlots([
      { day_of_week: 1, meal_slot_id: 10, baseline: { dish: null, recipe_id: null }, dish: 'A', recipe_id: null },
      { day_of_week: 1, meal_slot_id: 11, baseline: { dish: null, recipe_id: null, eater_ids: null }, dish: 'B', recipe_id: null, eater_ids: null },
      { day_of_week: 1, meal_slot_id: 12, baseline: { dish: null, recipe_id: null, eater_ids: [3] }, dish: 'C', recipe_id: null, eater_ids: [5, 2, 5] },
    ]);

    expect(absent).not.toHaveProperty('eater_ids');
    expect(absent.baseline).not.toHaveProperty('eater_ids');
    expect(none.eater_ids).toBeNull();
    expect(none.baseline.eater_ids).toBeNull();
    expect(list.eater_ids).toEqual([2, 5]);
    expect(list.baseline.eater_ids).toEqual([3]);
  });
});

describe('meal diary sync parsing', () => {
  it('rejects a slots value that is not an array', () => {
    expect(() => parseMealDiarySyncSlots(null)).toThrow(MealDiarySyncValidationError);
    expect(() => parseMealDiarySyncSlots(null)).toThrow('slots must be an array');
  });

  it('rejects a day outside 1-7 and a dish longer than 200 characters', () => {
    expect(() =>
      parseMealDiarySyncSlots([
        {
          day_of_week: 0,
          meal_slot_id: 10,
          baseline: { dish: null, recipe_id: null },
          dish: 'Stew',
          recipe_id: null,
        },
      ])
    ).toThrow('day_of_week must be between 1 and 7');

    expect(() =>
      parseMealDiarySyncSlots([
        {
          day_of_week: 1,
          meal_slot_id: 10,
          baseline: { dish: null, recipe_id: null },
          dish: 'a'.repeat(201),
          recipe_id: null,
        },
      ])
    ).toThrow('dish must be 200 characters or fewer');
  });

  it('normalizes a blank dish to null', () => {
    expect(
      parseMealDiarySyncSlots([
        {
          day_of_week: 1,
          meal_slot_id: 10,
          baseline: { dish: '  ', recipe_id: null },
          dish: '   ',
          recipe_id: null,
        },
      ])
    ).toEqual([
      {
        day_of_week: 1,
        meal_slot_id: 10,
        baseline: { dish: null, recipe_id: null },
        dish: null,
        recipe_id: null,
      },
    ]);
  });

  it('rejects keep_mine when it is not an array', () => {
    expect(() => parseMealDiaryResolveSlots(undefined)).toThrow(
      'keep_mine must be an array'
    );
  });
});

describe('meal diary sync moves', () => {
  const stew = { dish: 'Stew', recipe_id: 4, eater_ids: [12, 15] };
  const empty = { dish: null, recipe_id: null, eater_ids: null };

  // Server entries per day (daily_meal_id is 500 + day_of_week).
  const mockDays = (entriesByDay: Record<number, ServerEntry[]>) => {
    vi.spyOn(DailyMealEntry, 'findAll').mockImplementation((async (options: {
      where?: { daily_meal_id?: number };
    }) => {
      const dailyMealId = Number(options.where?.daily_meal_id);
      return (entriesByDay[dailyMealId - 500] ?? []).map((entry) => ({
        dataValues: {
          daily_meal_id: dailyMealId,
          meal_slot_id: entry.meal_slot_id,
          dish: entry.dish,
          recipe_id: entry.recipe_id,
          eater_ids: entry.eater_ids ?? null,
        },
      }));
    }) as never);
  };

  // Monday dinner -> Wednesday dinner, target queued before the source clear.
  const moveSlots = (
    targetBaseline: MealDiarySyncSlot['baseline'],
    targetValue: typeof stew,
    sourceValue: MealDiarySyncSlot['baseline']
  ): MealDiarySyncSlot[] => [
    { day_of_week: 3, meal_slot_id: 10, baseline: targetBaseline, ...targetValue },
    {
      day_of_week: 1,
      meal_slot_id: 10,
      baseline: stew,
      dish: sourceValue.dish,
      recipe_id: sourceValue.recipe_id,
      eater_ids: sourceValue.eater_ids,
      move_target: { day_of_week: 3, meal_slot_id: 10 },
    },
  ];

  it('applies a move to an empty slot as two edits in one payload', async () => {
    mockDays({ 1: [{ meal_slot_id: 10, ...stew }], 3: [] });

    const result = await syncInput(moveSlots(empty, stew, empty));

    expect(result.results).toEqual([
      { day_of_week: 3, meal_slot_id: 10, status: 'applied' },
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    expect(result.appliedDays).toEqual([
      { day_of_week: 1, mealTypes: ['dinner'] },
      { day_of_week: 3, mealTypes: ['dinner'] },
    ]);
    expect(sequelize.transaction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(applySlotDishUpdates).mock.calls.map((call) => [call[1], call[2]])).toEqual([
      [503, [{ meal_slot_id: 10, dish: 'Stew', recipe_id: 4, eater_ids: [12, 15] }]],
      [501, [{ meal_slot_id: 10, dish: null, recipe_id: null, eater_ids: null }]],
    ]);
  });

  it('applies a swap with values and eaters exchanged', async () => {
    const pasta = { dish: 'Pasta', recipe_id: null, eater_ids: [18] };
    mockDays({ 1: [{ meal_slot_id: 10, ...stew }], 3: [{ meal_slot_id: 10, ...pasta }] });

    const result = await syncInput(moveSlots(pasta, stew, pasta));

    expect(result.results).toEqual([
      { day_of_week: 3, meal_slot_id: 10, status: 'applied' },
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    expect(vi.mocked(applySlotDishUpdates).mock.calls.map((call) => [call[1], call[2]])).toEqual([
      [503, [{ meal_slot_id: 10, dish: 'Stew', recipe_id: 4, eater_ids: [12, 15] }]],
      [501, [{ meal_slot_id: 10, dish: 'Pasta', recipe_id: null, eater_ids: [18] }]],
    ]);
  });

  it('writes neither slot when the week entitlement is denied', async () => {
    vi.mocked(assertCanUpdateMealWeek).mockRejectedValue(new Error('ENTITLEMENT_REQUIRED'));
    mockDays({ 1: [{ meal_slot_id: 10, ...stew }], 3: [] });

    await expect(syncInput(moveSlots(empty, stew, empty))).rejects.toThrow(
      'ENTITLEMENT_REQUIRED'
    );

    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(DailyMealEntry.findAll).not.toHaveBeenCalled();
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
  });

  const curry = { dish: 'Curry', recipe_id: null, eater_ids: null };
  const targetConflict = {
    day_of_week: 3,
    meal_slot_id: 10,
    status: 'conflict',
    yours: stew,
    theirs: curry,
    baseline: empty,
  };
  const heldSource = {
    day_of_week: 1,
    meal_slot_id: 10,
    status: 'conflict',
    yours: empty,
    theirs: stew,
    baseline: stew,
  };

  it('holds back the source clear when the target changed meanwhile, so the dish is not lost', async () => {
    mockDays({ 1: [{ meal_slot_id: 10, ...stew }], 3: [{ meal_slot_id: 10, ...curry }] });

    const result = await syncInput(moveSlots(empty, stew, empty));

    expect(result.results).toEqual([targetConflict, heldSource]);
    expect(result.appliedDays).toEqual([]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
  });

  it('decides the target first even when the source edit comes first in the payload', async () => {
    mockDays({ 1: [{ meal_slot_id: 10, ...stew }], 3: [{ meal_slot_id: 10, ...curry }] });

    const result = await syncInput([...moveSlots(empty, stew, empty)].reverse());

    expect(result.results).toEqual([targetConflict, heldSource]);
    expect(applySlotDishUpdates).not.toHaveBeenCalled();
  });

  it('still clears the source for clients that send no move_target', async () => {
    mockDays({ 1: [{ meal_slot_id: 10, ...stew }], 3: [{ meal_slot_id: 10, ...curry }] });
    const [target, { move_target: _moveTarget, ...source }] = moveSlots(empty, stew, empty);

    const result = await syncInput([target, source]);

    expect(result.results).toEqual([
      targetConflict,
      { day_of_week: 1, meal_slot_id: 10, status: 'applied' },
    ]);
    expect(vi.mocked(applySlotDishUpdates).mock.calls.map((call) => call[1])).toEqual([501]);
  });

  it('clears the source when the target was already synced in an earlier request', async () => {
    mockDays({ 1: [{ meal_slot_id: 10, ...stew }], 3: [{ meal_slot_id: 10, ...stew }] });
    const [, source] = moveSlots(empty, stew, empty);

    const result = await syncInput([source]);

    expect(result.results).toEqual([{ day_of_week: 1, meal_slot_id: 10, status: 'applied' }]);
  });

  it('parses move_target and rejects a malformed one', () => {
    const slot = { day_of_week: 1, meal_slot_id: 10, baseline: stew, dish: null, recipe_id: null };
    expect(
      parseMealDiarySyncSlots([{ ...slot, move_target: { day_of_week: '3', meal_slot_id: 10 } }])[0]
        .move_target
    ).toEqual({ day_of_week: 3, meal_slot_id: 10 });
    expect(parseMealDiarySyncSlots([slot])[0]).not.toHaveProperty('move_target');
    expect(() => parseMealDiarySyncSlots([{ ...slot, move_target: { day_of_week: 9 } }])).toThrow();
  });

  it('conflicts on the source when it changed meanwhile', async () => {
    mockDays({
      1: [{ meal_slot_id: 10, dish: 'Stew', recipe_id: 4, eater_ids: [18] }],
      3: [],
    });

    const result = await syncInput(moveSlots(empty, stew, empty));

    expect(result.results).toEqual([
      { day_of_week: 3, meal_slot_id: 10, status: 'applied' },
      {
        day_of_week: 1,
        meal_slot_id: 10,
        status: 'conflict',
        yours: empty,
        theirs: { dish: 'Stew', recipe_id: 4, eater_ids: [18] },
        baseline: stew,
      },
    ]);
    expect(vi.mocked(applySlotDishUpdates).mock.calls.map((call) => call[1])).toEqual([503]);
  });
});
