import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../mealDiary.service.ts', () => ({ getWeeklyMeals: vi.fn() }));
vi.mock('../entitlements.service.ts', () => ({ assertCanUpdateMealWeek: vi.fn() }));
vi.mock('../ai/client.ts', () => ({ generateStructured: vi.fn() }));

import { DailyMealEntry, FamilyMember, Recipe } from '../../db/models/associations.ts';
import { generateStructured } from '../ai/client.ts';
import { assertCanUpdateMealWeek } from '../entitlements.service.ts';
import { getWeeklyMeals } from '../mealDiary.service.ts';
import {
  buildDraft,
  draftFillWeek,
  loadFillWeekContext,
  NotEnoughRecipesError,
  shuffleFillWeek,
  type FillWeekContext,
} from '../fillWeek.service.ts';

const WEEK = new Date('2026-12-14T00:00:00Z'); // Monday
const TODAY = new Date('2026-12-15T09:00:00Z'); // Tuesday

const slot = (meal_slot_id: number, extra: Record<string, unknown> = {}) => ({
  id: 0,
  meal_slot_id,
  name: meal_slot_id === 1 ? 'Lunch' : 'Dinner',
  position: meal_slot_id,
  dish: null,
  recipe_id: null,
  eater_ids: null,
  legacy_key: null,
  ...extra,
});

const recipe = (id: number, extra: Record<string, unknown> = {}) => ({
  get: () => ({
    id,
    name: `Recipe ${id}`,
    instructions: 'Cook it.',
    allergens: [],
    diets: [],
    dietary_reviewed_at: '2026-01-01',
    ingredients: [{ name: 'rice' }],
    categories: [{ name: 'Mains' }],
    ...extra,
  }),
});

const profile = (id: number, extra: Record<string, unknown> = {}) => ({
  get: () => ({ id, portion: 1, display_name: `Person ${id}`, allergens: [], diets: [], dislikes: [], ...extra }),
});

const context = (overrides: Partial<FillWeekContext> = {}): FillWeekContext => ({
  targets: [
    { day_of_week: 3, meal_slot_id: 2, name: 'Dinner', eater_ids: null },
    { day_of_week: 4, meal_slot_id: 2, name: 'Dinner', eater_ids: [7] },
  ],
  slotKeys: new Set(['3:2', '4:2', '5:2']),
  candidates: [10, 11, 12].map((id) => ({
    id,
    name: `Recipe ${id}`,
    categories: [],
    ingredient_count: 1,
    instructions_length: 10,
    recent: false,
    dietary: { allergens: id === 12 ? ['peanuts'] : [], ingredients: [], dietary_reviewed_at: '2026-01-01' },
  })),
  profiles: [{ id: 7, portion: 1, allergens: ['peanuts'] }],
  ...overrides,
});

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(getWeeklyMeals).mockReset();
  vi.mocked(generateStructured).mockReset();
  vi.mocked(assertCanUpdateMealWeek).mockResolvedValue({} as never);
});

describe('buildDraft', () => {
  it('keeps valid picks with the slot eaters and drops unknown ids, repeats and clashes', () => {
    const draft = buildDraft(context(), [
      { day_of_week: 3, meal_slot_id: 2, recipe_id: 10, reason: '  Quick and cosy  ' },
      { day_of_week: 4, meal_slot_id: 2, recipe_id: 10, reason: 'Again' },
      { day_of_week: 5, meal_slot_id: 2, recipe_id: 11, reason: 'Filled already' },
      { day_of_week: 9, meal_slot_id: 99, recipe_id: 11, reason: 'Made up' },
    ]);

    expect(draft.entries).toEqual([
      { day_of_week: 3, meal_slot_id: 2, recipe_id: 10, recipe_name: 'Recipe 10', eater_ids: null, reason: 'Quick and cosy' },
    ]);
    expect(draft.skipped).toEqual([
      { day_of_week: 5, meal_slot_id: 2, code: 'slot_not_empty' },
      { day_of_week: 4, meal_slot_id: 2, code: 'repeat' },
    ]);
  });

  it('marks clashes for the slot eaters, unknown recipes and missing picks', () => {
    const draft = buildDraft(context({ targets: [...context().targets, { day_of_week: 6, meal_slot_id: 2, name: 'Dinner', eater_ids: null }] }), [
      { day_of_week: 3, meal_slot_id: 2, recipe_id: 999, reason: 'x' },
      { day_of_week: 4, meal_slot_id: 2, recipe_id: 12, reason: 'Peanut stew' },
    ]);

    expect(draft.entries).toEqual([]);
    expect(draft.skipped.map((skip) => skip.code)).toEqual(['unknown_recipe', 'clash', 'not_picked']);
  });
});

describe('shuffleFillWeek', () => {
  it('fills every target without repeats when there are enough recipes', () => {
    const ctx = context({ candidates: context().candidates.slice(0, 2) });
    const draft = shuffleFillWeek(ctx);

    expect(draft.entries).toHaveLength(2);
    expect(new Set(draft.entries.map((entry) => entry.recipe_id)).size).toBe(2);
    expect(draft.entries.every((entry) => entry.reason === null)).toBe(true);
  });
});

describe('loadFillWeekContext', () => {
  it('targets only empty slots from today on and drops recipes that clash with anyone eating', async () => {
    vi.mocked(getWeeklyMeals).mockResolvedValue([
      { day_of_week: 1, slots: [slot(2)] }, // past
      { day_of_week: 2, slots: [slot(1), slot(2, { recipe_id: 20 })] }, // lunch empty, dinner filled
      { day_of_week: 3, slots: [slot(2, { dish: 'Takeaway' })] }, // filled by text
      { day_of_week: 4, slots: [slot(2, { eater_ids: [7] })] },
    ] as never);
    vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([
      profile(7, { allergens: ['peanuts'] }),
      profile(8, { dislikes: ['mushroom'] }),
    ] as never);
    vi.spyOn(Recipe, 'findAll').mockResolvedValue([
      recipe(20),
      recipe(21),
      recipe(22),
      recipe(23, { allergens: ['peanuts'] }),
      recipe(24, { ingredients: [{ name: 'Mushrooms' }] }),
      recipe(25),
    ] as never);
    vi.spyOn(DailyMealEntry, 'findAll').mockResolvedValue([] as never);

    const ctx = await loadFillWeekContext({ familyGroupId: 1, userId: 2, weekStartDate: WEEK, today: TODAY });

    expect(ctx.targets.map((target) => `${target.day_of_week}:${target.meal_slot_id}`)).toEqual(['2:1', '4:2']);
    expect(ctx.candidates.map((candidate) => candidate.id).sort()).toEqual([20, 21, 22, 25]);
    // 20 is already in this week, so it goes last.
    expect(ctx.candidates.at(-1)?.id).toBe(20);
    expect(assertCanUpdateMealWeek).toHaveBeenCalledWith(1, 2, WEEK);
  });

  it('throws not_enough_recipes with under 3 suitable recipes', async () => {
    vi.mocked(getWeeklyMeals).mockResolvedValue([{ day_of_week: 5, slots: [slot(2)] }] as never);
    vi.spyOn(FamilyMember, 'findAll').mockResolvedValue([] as never);
    vi.spyOn(Recipe, 'findAll').mockResolvedValue([recipe(1), recipe(2)] as never);
    vi.spyOn(DailyMealEntry, 'findAll').mockResolvedValue([] as never);

    await expect(
      loadFillWeekContext({ familyGroupId: 1, userId: 2, weekStartDate: WEEK, today: TODAY })
    ).rejects.toBeInstanceOf(NotEnoughRecipesError);
  });

  it('skips the recipe queries when no slot is empty', async () => {
    vi.mocked(getWeeklyMeals).mockResolvedValue([{ day_of_week: 5, slots: [slot(2, { recipe_id: 3 })] }] as never);
    const findAll = vi.spyOn(Recipe, 'findAll');

    const ctx = await loadFillWeekContext({ familyGroupId: 1, userId: 2, weekStartDate: WEEK, today: TODAY });

    expect(ctx.targets).toEqual([]);
    expect(findAll).not.toHaveBeenCalled();
  });
});

describe('draftFillWeek', () => {
  it('sends slots and recipe summaries only, never profile data, and validates the output', async () => {
    vi.mocked(generateStructured).mockResolvedValue({
      entries: [{ day_of_week: 3, meal_slot_id: 2, recipe_id: 11, reason: 'Light midweek' }],
    });

    const draft = await draftFillWeek(context(), { quickDays: [3], plan: 'free', familyGroupId: 1, userId: 2 });

    const call = vi.mocked(generateStructured).mock.calls[0][0];
    expect(call.feature).toBe('fill_my_week');
    const sent = String(call.content);
    expect(sent).not.toMatch(/peanuts|eater|allerg|Person/i);
    expect(JSON.parse(sent).slots[0]).toMatchObject({ day_of_week: 3, quick_day: true, weekday: 'Wednesday' });
    expect(draft.entries).toEqual([
      { day_of_week: 3, meal_slot_id: 2, recipe_id: 11, recipe_name: 'Recipe 11', eater_ids: null, reason: 'Light midweek' },
    ]);
    expect(draft.skipped).toEqual([{ day_of_week: 4, meal_slot_id: 2, code: 'not_picked' }]);
  });

  it('makes no AI call when there is nothing to fill', async () => {
    const draft = await draftFillWeek(context({ targets: [] }), { plan: 'free', familyGroupId: 1, userId: 2 });

    expect(draft).toEqual({ entries: [], skipped: [] });
    expect(generateStructured).not.toHaveBeenCalled();
  });
});
