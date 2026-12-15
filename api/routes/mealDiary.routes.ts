import express from 'express';
import * as mealDiaryController from '../controllers/meal-diary/mealDiary.controller.ts';
import * as mealDiaryService from '../services/mealDiary.service.ts';
import * as fillWeekController from '../controllers/meal-diary/fillWeek.controller.ts';
import { authenticateToken, requireFamilyMember } from '../middleware/auth.middleware.ts';
import { requireAi } from '../middleware/ai.middleware.ts';
import { aiDraftLimiter } from '../middleware/rateLimit.middleware.ts';

const router = express.Router();

/**
 * @openapi
 * components:
 *   schemas:
 *     MealDiary:
 *       type: object
 *       required:
 *         - family_group_id
 *         - week_start_date
 *       properties:
 *         id:
 *           type: integer
 *           description: The auto-generated id of the meal diary
 *         family_group_id:
 *           type: integer
 *           description: The id of the family group this meal diary belongs to
 *         week_start_date:
 *           type: string
 *           format: date
 *           description: The start date of the week for this meal diary
 *         created_at:
 *           type: string
 *           format: date-time
 *           description: The date the meal diary was created
 *         updated_at:
 *           type: string
 *           format: date-time
 *           description: The date the meal diary was last updated
 *     WeeklyMeals:
 *       type: object
 *       properties:
 *         mealDiary:
 *           $ref: '#/components/schemas/MealDiary'
 *         dailyMeals:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/DailyMeal'
 *     WeeklyMealDay:
 *       type: object
 *       properties:
 *         day_of_week:
 *           type: integer
 *           description: The day of the week (1-7, where 1 is Monday)
 *         breakfast:
 *           type: string
 *           nullable: true
 *         lunch:
 *           type: string
 *           nullable: true
 *         dinner:
 *           type: string
 *           nullable: true
 *     EaterIds:
 *       type: array
 *       nullable: true
 *       maxItems: 12
 *       items:
 *         type: integer
 *         minimum: 1
 *       description: >
 *         Family profile ids eating this entry. null means everyone. When not null it is
 *         sorted ascending, deduped and non-empty.
 *       example: [12, 15]
 *     DayMealSlot:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *           description: Entry id, or 0 when the slot has no entry row
 *         meal_slot_id:
 *           type: integer
 *         name:
 *           type: string
 *         position:
 *           type: integer
 *         dish:
 *           type: string
 *           nullable: true
 *         recipe_id:
 *           type: integer
 *           nullable: true
 *         eater_ids:
 *           $ref: '#/components/schemas/EaterIds'
 *         legacy_key:
 *           type: string
 *           nullable: true
 *           enum: [breakfast, lunch, dinner, null]
 *     MealDiarySlotValue:
 *       type: object
 *       required:
 *         - dish
 *         - recipe_id
 *       properties:
 *         dish:
 *           type: string
 *           nullable: true
 *         recipe_id:
 *           type: integer
 *           nullable: true
 *         eater_ids:
 *           allOf:
 *             - $ref: '#/components/schemas/EaterIds'
 *           description: Optional. Leaving the key out means unchanged (older clients).
 *     MealDiarySyncResult:
 *       type: object
 *       properties:
 *         day_of_week:
 *           type: integer
 *         meal_slot_id:
 *           type: integer
 *         status:
 *           type: string
 *           enum: [applied, already_saved, conflict, slot_removed, recipe_rejected]
 *         yours:
 *           allOf:
 *             - $ref: '#/components/schemas/MealDiarySlotValue'
 *           description: Conflict only. Includes eater_ids only when it was sent.
 *         theirs:
 *           allOf:
 *             - $ref: '#/components/schemas/MealDiarySlotValue'
 *           description: Conflict only. The server value; always includes eater_ids.
 *         baseline:
 *           allOf:
 *             - $ref: '#/components/schemas/MealDiarySlotValue'
 *           description: Conflict only. Includes eater_ids only when it was sent.
 *     InvalidEaterIdsError:
 *       type: object
 *       properties:
 *         message:
 *           type: string
 *       example:
 *         message: eater_ids must be null or an array of up to 12 profile ids
 */

/**
 * @openapi
 * /meal-diaries:
 *   post:
 *     summary: Create a new meal diary
 *     tags: [MealDiaries]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - family_group_id
 *               - week_start_date
 *             properties:
 *               family_group_id:
 *                 type: integer
 *                 description: The id of the family group this meal diary belongs to
 *               week_start_date:
 *                 type: string
 *                 format: date
 *                 description: The start date of the week for this meal diary
 *     responses:
 *       201:
 *         description: The created meal diary
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MealDiary'
 *       400:
 *         description: Family group ID and week start date are required
 *       500:
 *         description: Failed to create meal diary
 */
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    await mealDiaryController.createMealDiary(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /meal-diaries/{family_group_id}:
 *   get:
 *     summary: Get meal diary by family group ID
 *     tags: [MealDiaries]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema:
 *           type: integer
 *         required: true
 *         description: The family group ID
 *     responses:
 *       200:
 *         description: The meal diary
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MealDiary'
 *       400:
 *         description: Family group ID is required
 *       500:
 *         description: Failed to get meal diary
 */
router.get('/:family_group_id', authenticateToken, requireFamilyMember, async (req, res, next) => {
  try {
    await mealDiaryController.getMealDiaryByFamilyGroupId(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /meal-diaries/{family_group_id}/daily-meals:
 *   get:
 *     summary: Get weekly meals for a family group
 *     tags: [MealDiaries]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema:
 *           type: integer
 *         required: true
 *         description: The family group ID
 *       - in: query
 *         name: week_start_date
 *         schema:
 *           type: string
 *           format: date
 *         required: true
 *         description: The start date of the week
 *     responses:
 *       200:
 *         description: The weekly meals
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   day_of_week:
 *                     type: integer
 *                     minimum: 1
 *                     maximum: 7
 *                     description: The day of the week (1-7, where 1 is Monday)
 *                   breakfast:
 *                     type: string
 *                     nullable: true
 *                     description: The breakfast meal
 *                   lunch:
 *                     type: string
 *                     nullable: true
 *                     description: The lunch meal
 *                   dinner:
 *                     type: string
 *                     nullable: true
 *                     description: The dinner meal
 *                   slots:
 *                     type: array
 *                     items:
 *                       $ref: '#/components/schemas/DayMealSlot'
 *               example:
 *                 - day_of_week: 1
 *                   breakfast: null
 *                   lunch: null
 *                   dinner: null
 *                 - day_of_week: 2
 *                   breakfast: null
 *                   lunch: null
 *                   dinner: null
 *                 - day_of_week: 3
 *                   breakfast: null
 *                   lunch: null
 *                   dinner: null
 *                 - day_of_week: 4
 *                   breakfast: null
 *                   lunch: null
 *                   dinner: null
 *                 - day_of_week: 5
 *                   breakfast: null
 *                   lunch: null
 *                   dinner: null
 *                 - day_of_week: 6
 *                   breakfast: null
 *                   lunch: null
 *                   dinner: null
 *                 - day_of_week: 7
 *                   breakfast: null
 *                   lunch: null
 *                   dinner: null
 *       400:
 *         description: Family group ID and week start date are required
 *       500:
 *         description: Failed to get weekly meals
 */
router.get('/:family_group_id/daily-meals', authenticateToken, requireFamilyMember, async (req, res, next) => {
  try {
    await mealDiaryController.getWeeklyMealsForFamilyGroup(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /meal-diaries/{family_group_id}/daily-meals:
 *   patch:
 *     summary: Update a specific day's meals for a family group
 *     description: >
 *       Legacy route. slot_updates[] are cut down to meal_slot_id, dish and recipe_id, so
 *       eater_ids sent here is ignored. Clearing a slot's dish and recipe still resets its
 *       eater_ids to null. Eater edits go through POST /daily-meals/sync.
 *     tags: [MealDiaries]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema:
 *           type: integer
 *         required: true
 *         description: The family group ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - week_start_date
 *               - day_of_week
 *             properties:
 *               week_start_date:
 *                 type: string
 *                 format: date
 *                 description: The start date of the week
 *               day_of_week:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 7
 *                 description: The specific day of the week to update (1-7, where 1 is Monday)
 *               breakfast:
 *                 type: string
 *                 nullable: true
 *                 description: The breakfast meal
 *                 default: ""
 *               lunch:
 *                 type: string
 *                 nullable: true
 *                 description: The lunch meal
 *                 default: ""
 *               dinner:
 *                 type: string
 *                 nullable: true
 *                 description: The dinner meal
 *                 default: ""
 *     responses:
 *       200:
 *         description: The updated daily meal for the specific day
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: integer
 *                   description: The ID of the daily meal
 *                 meal_diary_id:
 *                   type: integer
 *                   description: The ID of the meal diary
 *                 day_of_week:
 *                   type: integer
 *                   description: The day of the week (1-7)
 *                 breakfast:
 *                   type: string
 *                   nullable: true
 *                   description: The breakfast meal
 *                 lunch:
 *                   type: string
 *                   nullable: true
 *                   description: The lunch meal
 *                 dinner:
 *                   type: string
 *                   nullable: true
 *                   description: The dinner meal
 *                 created_at:
 *                   type: string
 *                   format: date-time
 *                   description: The date the daily meal was created
 *                 updated_at:
 *                   type: string
 *                   format: date-time
 *                   description: The date the daily meal was last updated
 *               example:
 *                 id: 42
 *                 meal_diary_id: 15
 *                 day_of_week: 3
 *                 breakfast: "Oatmeal with fruit"
 *                 lunch: "Chicken salad"
 *                 dinner: "Pasta with vegetables"
 *                 created_at: "2023-03-01T12:00:00.000Z"
 *                 updated_at: "2023-03-05T15:30:00.000Z"
 *       400:
 *         description: Family group ID, week start date, and day of week are required
 *       500:
 *         description: Failed to update daily meal
 */
router.patch('/:family_group_id/daily-meals', authenticateToken, requireFamilyMember, async (req, res, next) => {
  try {
    await mealDiaryController.updateDailyMealForFamilyGroup(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /meal-diaries/{family_group_id}/daily-meals/sync:
 *   post:
 *     summary: Apply offline diary edits for one week
 *     tags: [MealDiaries]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema:
 *           type: integer
 *         required: true
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - week_start_date
 *               - slots
 *             properties:
 *               week_start_date:
 *                 type: string
 *                 format: date
 *               slots:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - day_of_week
 *                     - meal_slot_id
 *                     - baseline
 *                     - dish
 *                     - recipe_id
 *                   properties:
 *                     day_of_week:
 *                       type: integer
 *                       minimum: 1
 *                       maximum: 7
 *                     meal_slot_id:
 *                       type: integer
 *                     dish:
 *                       type: string
 *                       nullable: true
 *                     recipe_id:
 *                       type: integer
 *                       nullable: true
 *                     eater_ids:
 *                       allOf:
 *                         - $ref: '#/components/schemas/EaterIds'
 *                       description: >
 *                         Optional. Leaving the key out means unchanged. Ids not in the family are
 *                         dropped (an empty result becomes null). Reset to null when dish and recipe are empty.
 *                     baseline:
 *                       $ref: '#/components/schemas/MealDiarySlotValue'
 *           example:
 *             week_start_date: '2026-10-19'
 *             slots:
 *               - day_of_week: 3
 *                 meal_slot_id: 9
 *                 dish: Lasagne
 *                 recipe_id: 41
 *                 eater_ids: [12, 15]
 *                 baseline:
 *                   dish: Lasagne
 *                   recipe_id: 41
 *                   eater_ids: null
 *     responses:
 *       200:
 *         description: The week after applied writes, plus one result per slot
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 dailyMeals:
 *                   type: array
 *                   items:
 *                     type: object
 *                 results:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/MealDiarySyncResult'
 *       400:
 *         description: Invalid family, week, or slot payload (including malformed eater_ids). Nothing is written.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/InvalidEaterIdsError'
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Access denied, or the week is outside the current plan
 */
router.post('/:family_group_id/daily-meals/sync', authenticateToken, requireFamilyMember, async (req, res, next) => {
  try {
    await mealDiaryController.syncDailyMealsForFamilyGroup(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /meal-diaries/{family_group_id}/daily-meals/sync/resolve:
 *   post:
 *     summary: Keep offline edits that still match the reviewed server value
 *     tags: [MealDiaries]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema:
 *           type: integer
 *         required: true
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - week_start_date
 *               - keep_mine
 *             properties:
 *               week_start_date:
 *                 type: string
 *                 format: date
 *               keep_mine:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - day_of_week
 *                     - meal_slot_id
 *                     - dish
 *                     - recipe_id
 *                     - expected
 *                     - baseline
 *                   properties:
 *                     day_of_week:
 *                       type: integer
 *                     meal_slot_id:
 *                       type: integer
 *                     dish:
 *                       type: string
 *                       nullable: true
 *                     recipe_id:
 *                       type: integer
 *                       nullable: true
 *                     eater_ids:
 *                       allOf:
 *                         - $ref: '#/components/schemas/EaterIds'
 *                       description: Optional. Leaving the key out means unchanged.
 *                     expected:
 *                       $ref: '#/components/schemas/MealDiarySlotValue'
 *                     baseline:
 *                       $ref: '#/components/schemas/MealDiarySlotValue'
 *     responses:
 *       200:
 *         description: The week after applied writes, plus one result per slot
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 dailyMeals:
 *                   type: array
 *                   items:
 *                     type: object
 *                 results:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/MealDiarySyncResult'
 *       400:
 *         description: Invalid family, week, or slot payload (including malformed eater_ids). Nothing is written.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/InvalidEaterIdsError'
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Access denied, or the week is outside the current plan
 */
router.post('/:family_group_id/daily-meals/sync/resolve', authenticateToken, requireFamilyMember, async (req, res, next) => {
  try {
    await mealDiaryController.resolveDailyMealSyncForFamilyGroup(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * components:
 *   schemas:
 *     FillWeekRequest:
 *       type: object
 *       required: [week_start_date]
 *       properties:
 *         week_start_date:
 *           type: string
 *           format: date
 *         meal_slot_ids:
 *           type: array
 *           items: { type: integer }
 *           description: Only these meal slots. Omitted means every slot.
 *         quick_days:
 *           type: array
 *           items: { type: integer, minimum: 1, maximum: 7 }
 *           description: Days that want quick recipes (draft only).
 *     FillWeekDraft:
 *       type: object
 *       properties:
 *         entries:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               day_of_week: { type: integer }
 *               meal_slot_id: { type: integer }
 *               recipe_id: { type: integer }
 *               recipe_name: { type: string }
 *               eater_ids: { $ref: '#/components/schemas/EaterIds' }
 *               reason: { type: string, nullable: true }
 *         skipped:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               day_of_week: { type: integer }
 *               meal_slot_id: { type: integer }
 *               code:
 *                 type: string
 *                 enum: [not_picked, unknown_recipe, repeat, clash, slot_not_empty]
 */

/**
 * @openapi
 * /meal-diaries/{family_group_id}/fill-week/draft:
 *   post:
 *     summary: Draft recipes for the week's empty slots with AI
 *     description: >
 *       Writes nothing to the diary. Only empty slots on today or later get entries, from family
 *       recipes that suit everyone eating there (checked in code, before and after the AI call).
 *       Apply kept entries through POST /daily-meals/sync.
 *     tags: [MealDiaries]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema: { type: integer }
 *         required: true
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/FillWeekRequest' }
 *     responses:
 *       200:
 *         description: The draft
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/FillWeekDraft' }
 *       403:
 *         description: ai_consent_required, quota used (ENTITLEMENT_REQUIRED) or a week outside the plan
 *       422:
 *         description: not_enough_recipes or ai_refused
 *       502:
 *         description: ai_invalid_output
 *       503:
 *         description: ai_unavailable (offer shuffle instead)
 */
router.post(
  '/:family_group_id/fill-week/draft',
  authenticateToken,
  aiDraftLimiter,
  requireAi('fill_my_week'),
  async (req, res, next) => {
    try {
      await fillWeekController.draftFillWeekForFamilyGroup(req, res);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /meal-diaries/{family_group_id}/fill-week/shuffle:
 *   post:
 *     summary: Fill the week's empty slots at random from suitable recipes, without AI
 *     description: Same candidates and checks as the draft. No AI, no quota. Writes nothing to the diary.
 *     tags: [MealDiaries]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema: { type: integer }
 *         required: true
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/FillWeekRequest' }
 *     responses:
 *       200:
 *         description: The draft (reasons are null)
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/FillWeekDraft' }
 *       403:
 *         description: Access denied, or a week outside the plan
 *       422:
 *         description: not_enough_recipes
 */
router.post('/:family_group_id/fill-week/shuffle', authenticateToken, requireFamilyMember, async (req, res, next) => {
  try {
    await fillWeekController.shuffleFillWeekForFamilyGroup(req, res);
  } catch (error) {
    next(error);
  }
});

export default router;
