import { Op } from 'sequelize';
import { z } from 'zod/v4';
import { FILL_WEEK_MIN_CANDIDATES, findClashes, resolveEaters } from '@meal-diary/shared';
import type {
  DietaryEater,
  DietaryRecipe,
  FillWeekDraft,
  FillWeekEntry,
  FillWeekSkip,
  SubscriptionPlan,
} from '@meal-diary/shared';
import {
  DailyMeal,
  DailyMealEntry,
  FamilyMember,
  MealDiary,
  Recipe,
  RecipeCategory,
  RecipeIngredient,
} from '../db/models/associations.ts';
import { generateStructured } from './ai/client.ts';
import { assertCanUpdateMealWeek } from './entitlements.service.ts';
import { getWeeklyMeals } from './mealDiary.service.ts';

const MAX_CANDIDATES = 150;
const RECENT_DAYS = 14;
const MAX_REASON_LENGTH = 120;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export class NotEnoughRecipesError extends Error {
  readonly code = 'not_enough_recipes';

  constructor() {
    super('not_enough_recipes');
    this.name = 'NotEnoughRecipesError';
  }
}

interface TargetSlot {
  day_of_week: number;
  meal_slot_id: number;
  name: string;
  eater_ids: number[] | null;
}

interface Candidate {
  id: number;
  name: string;
  categories: string[];
  ingredient_count: number;
  instructions_length: number;
  recent: boolean;
  dietary: DietaryRecipe;
}

export interface FillWeekContext {
  /** Empty, editable slots in day then position order. */
  targets: TargetSlot[];
  /** Every slot in the week, for telling "filled" from "made up" in model output. */
  slotKeys: Set<string>;
  /** Suitable for every eater of every target; not-recent first. */
  candidates: Candidate[];
  profiles: DietaryEater[];
}

export interface FillWeekPick {
  day_of_week: number;
  meal_slot_id: number;
  recipe_id: number;
  reason: string | null;
}

const slotKey = (slot: { day_of_week: number; meal_slot_id: number }) =>
  `${slot.day_of_week}:${slot.meal_slot_id}`;

const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * 86_400_000);
const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

const shuffled = <T>(items: T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/** Recipe ids eaten in the 14 days before the week starts. */
const loadRecentRecipeIds = async (familyGroupId: number, weekStartDate: Date): Promise<Set<number>> => {
  const from = addDays(weekStartDate, -RECENT_DAYS);
  const rows = await DailyMealEntry.findAll({
    attributes: ['recipe_id'],
    where: { recipe_id: { [Op.ne]: null } },
    include: [
      {
        model: DailyMeal,
        attributes: ['day_of_week'],
        required: true,
        include: [
          {
            model: MealDiary,
            attributes: ['week_start_date'],
            required: true,
            where: {
              family_group_id: familyGroupId,
              week_start_date: { [Op.gte]: addDays(from, -6), [Op.lt]: weekStartDate },
            },
          },
        ],
      },
    ],
  });

  const ids = new Set<number>();
  for (const row of rows) {
    const day = (row as unknown as { DailyMeal: DailyMeal & { MealDiary: MealDiary } }).DailyMeal;
    const date = addDays(new Date(day.MealDiary.dataValues.week_start_date), day.dataValues.day_of_week - 1);
    if (isoDay(date) >= isoDay(from)) {
      ids.add(row.dataValues.recipe_id as number);
    }
  }
  return ids;
};

/**
 * Finds the empty slots to fill and the recipes that suit everyone eating in them. Code-only: profile
 * data never leaves this function. Throws EntitlementRequiredError for a week the plan can't edit and
 * NotEnoughRecipesError when there are empty slots but under 3 suitable recipes.
 */
export const loadFillWeekContext = async (input: {
  familyGroupId: number;
  userId: number;
  weekStartDate: Date;
  mealSlotIds?: number[];
  today?: Date;
}): Promise<FillWeekContext> => {
  const { familyGroupId, weekStartDate } = input;
  await assertCanUpdateMealWeek(familyGroupId, input.userId, weekStartDate);

  const week = await getWeeklyMeals(familyGroupId, weekStartDate);
  const today = isoDay(input.today ?? new Date());
  const wantedSlots = input.mealSlotIds?.length ? new Set(input.mealSlotIds) : null;

  const slotKeys = new Set<string>();
  const targets: TargetSlot[] = [];
  const thisWeekRecipeIds = new Set<number>();
  for (const day of week) {
    const pastDay = isoDay(addDays(weekStartDate, day.day_of_week - 1)) < today;
    for (const slot of [...day.slots].sort((a, b) => a.position - b.position)) {
      slotKeys.add(slotKey({ day_of_week: day.day_of_week, meal_slot_id: slot.meal_slot_id }));
      if (slot.recipe_id != null) thisWeekRecipeIds.add(slot.recipe_id);
      const empty = !slot.dish?.trim() && slot.recipe_id == null;
      if (empty && !pastDay && (!wantedSlots || wantedSlots.has(slot.meal_slot_id))) {
        targets.push({
          day_of_week: day.day_of_week,
          meal_slot_id: slot.meal_slot_id,
          name: slot.name,
          eater_ids: slot.eater_ids,
        });
      }
    }
  }

  if (targets.length === 0) {
    return { targets, slotKeys, candidates: [], profiles: [] };
  }

  const [profileRows, recipes, recentIds] = await Promise.all([
    FamilyMember.findAll({ where: { family_group_id: familyGroupId } }),
    Recipe.findAll({
      where: { family_group_id: familyGroupId },
      attributes: ['id', 'name', 'instructions', 'allergens', 'diets', 'dietary_reviewed_at'],
      include: [
        { model: RecipeIngredient, as: 'ingredients', attributes: ['name'] },
        { model: RecipeCategory, as: 'categories', attributes: ['name'], through: { attributes: [] } },
      ],
    }),
    loadRecentRecipeIds(familyGroupId, weekStartDate),
  ]);

  const profiles: DietaryEater[] = profileRows.map((row) => row.get({ plain: true }) as DietaryEater);
  const eaters = new Map<string, DietaryEater>();
  for (const target of targets) {
    for (const eater of resolveEaters(target.eater_ids, profiles)) eaters.set(String(eater.id), eater);
  }
  const everyoneEating = [...eaters.values()];

  const suitable: Candidate[] = [];
  for (const recipe of recipes) {
    const plain = recipe.get({ plain: true }) as {
      id: number;
      name: string;
      instructions: string | null;
      ingredients?: { name: string }[];
      categories?: { name: string }[];
    } & DietaryRecipe;
    const dietary: DietaryRecipe = {
      allergens: plain.allergens,
      diets: plain.diets,
      ingredients: plain.ingredients ?? [],
      dietary_reviewed_at: plain.dietary_reviewed_at,
    };
    if (findClashes(dietary, everyoneEating).length > 0) continue;
    suitable.push({
      id: plain.id,
      name: plain.name,
      categories: (plain.categories ?? []).map((category) => category.name),
      ingredient_count: plain.ingredients?.length ?? 0,
      instructions_length: plain.instructions?.length ?? 0,
      recent: recentIds.has(plain.id) || thisWeekRecipeIds.has(plain.id),
      dietary,
    });
  }

  if (suitable.length < FILL_WEEK_MIN_CANDIDATES) {
    throw new NotEnoughRecipesError();
  }

  const candidates = shuffled(suitable)
    .sort((a, b) => Number(a.recent) - Number(b.recent))
    .slice(0, MAX_CANDIDATES);

  return { targets, slotKeys, candidates, profiles };
};

/**
 * Turns picks (model or shuffle) into a draft. Only target slots get entries; unknown recipes,
 * repeats (when there are enough recipes) and clashes for the slot's eaters are dropped into `skipped`.
 */
export const buildDraft = (context: FillWeekContext, picks: FillWeekPick[]): FillWeekDraft => {
  const byId = new Map(context.candidates.map((candidate) => [candidate.id, candidate]));
  const targetKeys = new Set(context.targets.map(slotKey));
  const pickByKey = new Map<string, FillWeekPick>();
  const skipped: FillWeekSkip[] = [];

  for (const pick of picks) {
    const key = slotKey(pick);
    if (targetKeys.has(key)) {
      if (!pickByKey.has(key)) pickByKey.set(key, pick);
    } else if (context.slotKeys.has(key) && !skipped.some((skip) => slotKey(skip) === key)) {
      skipped.push({ day_of_week: pick.day_of_week, meal_slot_id: pick.meal_slot_id, code: 'slot_not_empty' });
    }
  }

  const allowRepeats = context.candidates.length < context.targets.length;
  const used = new Set<number>();
  const entries: FillWeekEntry[] = [];
  for (const target of context.targets) {
    const ref = { day_of_week: target.day_of_week, meal_slot_id: target.meal_slot_id };
    const pick = pickByKey.get(slotKey(target));
    const candidate = pick ? byId.get(pick.recipe_id) : undefined;
    if (!pick) {
      skipped.push({ ...ref, code: 'not_picked' });
    } else if (!candidate) {
      skipped.push({ ...ref, code: 'unknown_recipe' });
    } else if (!allowRepeats && used.has(candidate.id)) {
      skipped.push({ ...ref, code: 'repeat' });
    } else if (findClashes(candidate.dietary, resolveEaters(target.eater_ids, context.profiles)).length > 0) {
      skipped.push({ ...ref, code: 'clash' });
    } else {
      used.add(candidate.id);
      const reason = pick.reason?.trim().slice(0, MAX_REASON_LENGTH) || null;
      entries.push({ ...ref, recipe_id: candidate.id, recipe_name: candidate.name, eater_ids: target.eater_ids, reason });
    }
  }

  return { entries, skipped };
};

/** "Shuffle in": random picks from the same candidates, not-recent first. No AI, no quota. */
export const shuffleFillWeek = (context: FillWeekContext): FillWeekDraft => {
  const pool = context.candidates;
  if (pool.length === 0) return buildDraft(context, []);
  return buildDraft(
    context,
    context.targets.map((target, index) => ({
      day_of_week: target.day_of_week,
      meal_slot_id: target.meal_slot_id,
      recipe_id: pool[index % pool.length].id,
      reason: null,
    }))
  );
};

const draftSchema = z.object({
  entries: z.array(
    z.object({
      day_of_week: z.number().int(),
      meal_slot_id: z.number().int(),
      recipe_id: z.number().int(),
      reason: z.string(),
    })
  ),
});

const SYSTEM_PROMPT = `You plan a family's meals for one week.
Pick one recipe for each slot listed, using only the recipe ids given. Every recipe given already suits the people eating, so don't worry about allergies or diets.
- Variety: don't repeat a recipe in the week unless there are fewer recipes than slots, and mix categories across the days.
- Fit: match recipes to the meal (breakfast recipes for breakfast) when the name or categories suggest it.
- Prefer recipes marked recent: false.
- Quick days: pick quick recipes there, judged by fewer ingredients and shorter instructions.
For each pick give a friendly reason of 12 words or fewer, written to the family. Don't mention ids.`;

/** One structured call. The model sees slots, candidate summaries and quick days: no profile data. */
export const draftFillWeek = async (
  context: FillWeekContext,
  input: { quickDays?: number[]; plan: SubscriptionPlan; familyGroupId: number; userId: number }
): Promise<FillWeekDraft> => {
  if (context.targets.length === 0) return { entries: [], skipped: [] };

  const quick = new Set(input.quickDays ?? []);
  const payload = {
    slots: context.targets.map((target) => ({
      day_of_week: target.day_of_week,
      weekday: WEEKDAYS[target.day_of_week - 1],
      meal_slot_id: target.meal_slot_id,
      meal: target.name,
      quick_day: quick.has(target.day_of_week),
    })),
    recipes: context.candidates.map((candidate) => ({
      id: candidate.id,
      name: candidate.name,
      categories: candidate.categories,
      ingredient_count: candidate.ingredient_count,
      instructions_length: candidate.instructions_length,
      recent: candidate.recent,
    })),
  };

  const output = await generateStructured({
    feature: 'fill_my_week',
    plan: input.plan,
    system: SYSTEM_PROMPT,
    content: JSON.stringify(payload),
    schema: draftSchema,
    familyGroupId: input.familyGroupId,
    userId: input.userId,
  });

  return buildDraft(context, output.entries);
};
