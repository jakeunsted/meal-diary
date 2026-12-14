import express from 'express';
import * as recipeController from '../controllers/recipe/recipe.controller.ts';
import { authenticateToken, requireFamilyMember } from '../middleware/auth.middleware.ts';
import { requireAi } from '../middleware/ai.middleware.ts';
import { aiDraftLimiter } from '../middleware/rateLimit.middleware.ts';

const router = express.Router();

/**
 * @openapi
 * components:
 *   schemas:
 *     RecipeIngredient:
 *       type: object
 *       required:
 *         - name
 *       properties:
 *         id:
 *           type: integer
 *         name:
 *           type: string
 *           maxLength: 200
 *         quantity:
 *           type: number
 *           nullable: true
 *         unit:
 *           type: string
 *           maxLength: 50
 *           nullable: true
 *     Recipe:
 *       type: object
 *       required:
 *         - family_group_id
 *         - name
 *       properties:
 *         id:
 *           type: integer
 *         family_group_id:
 *           type: integer
 *         created_by:
 *           type: integer
 *         name:
 *           type: string
 *           maxLength: 200
 *         description:
 *           type: string
 *           nullable: true
 *         instructions:
 *           type: string
 *           nullable: true
 *         portions:
 *           type: integer
 *           nullable: true
 *         ingredients:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RecipeIngredient'
 *         categories:
 *           type: array
 *           description: Assigned categories. Starters first, then custom names. Hidden custom categories stay listed with assignable false.
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: integer
 *               name:
 *                 type: string
 *               is_default:
 *                 type: boolean
 *               default_key:
 *                 type: string
 *                 nullable: true
 *               assignable:
 *                 type: boolean
 *         allergens:
 *           $ref: '#/components/schemas/RecipeAllergens'
 *         diets:
 *           $ref: '#/components/schemas/RecipeDiets'
 *         dietary_reviewed_at:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Set when allergens or diets are saved (even as empty arrays). Null means not checked yet.
 *         source_url:
 *           type: string
 *           nullable: true
 *           description: The post or page the recipe was imported from. Set on create only.
 *         created_at:
 *           type: string
 *           format: date-time
 *         updated_at:
 *           type: string
 *           format: date-time
 *     RecipeAllergens:
 *       type: array
 *       description: UK allergen keys, deduped and stored in UK_ALLERGENS order. Defaults to [].
 *       items:
 *         type: string
 *         enum: [celery, cereals_containing_gluten, crustaceans, eggs, fish, lupin, milk, molluscs, mustard, tree_nuts, peanuts, sesame, soya, sulphites]
 *     RecipeDiets:
 *       type: array
 *       description: Diet keys, deduped and stored in DIETS order. Defaults to [].
 *       items:
 *         type: string
 *         enum: [vegetarian, vegan, pescatarian, gluten_free, dairy_free, halal, kosher]
 *     RecipeSyncValue:
 *       type: object
 *       required: [name]
 *       properties:
 *         name:
 *           type: string
 *         description:
 *           type: string
 *           nullable: true
 *         instructions:
 *           type: string
 *           nullable: true
 *         portions:
 *           type: integer
 *           nullable: true
 *         ingredients:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/RecipeIngredient'
 *         category_ids:
 *           type: array
 *           items:
 *             type: integer
 *         allergens:
 *           $ref: '#/components/schemas/RecipeAllergens'
 *         diets:
 *           $ref: '#/components/schemas/RecipeDiets'
 *       description: Omitted allergens or diets are ignored when comparing and never written (older clients).
 *     RecipeDietaryInvalidError:
 *       type: object
 *       properties:
 *         code:
 *           type: string
 *           enum: [recipe_dietary_invalid]
 *         message:
 *           type: string
 *         errors:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               field:
 *                 type: string
 *                 enum: [allergens, diets]
 *               code:
 *                 type: string
 *                 enum: [invalid, unknown_key]
 *       example:
 *         code: recipe_dietary_invalid
 *         message: Invalid allergen or diet tags
 *         errors:
 *           - field: allergens
 *             code: unknown_key
 */

/**
 * @openapi
 * /recipes/family/{family_group_id}:
 *   get:
 *     summary: Get all recipes for a family group
 *     tags: [Recipes]
 *     parameters:
 *       - in: path
 *         name: family_group_id
 *         schema:
 *           type: integer
 *         required: true
 *         description: The family group ID
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search recipes by name
 *     responses:
 *       200:
 *         description: List of recipes
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Recipe'
 *       400:
 *         description: Family group ID is required
 *       500:
 *         description: Failed to get recipes
 */
router.get('/family/:family_group_id', authenticateToken, requireFamilyMember, async (req, res, next) => {
  try {
    await recipeController.getRecipes(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /recipes/{id}:
 *   get:
 *     summary: Get a recipe by ID
 *     tags: [Recipes]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: integer
 *         required: true
 *         description: The recipe ID
 *     responses:
 *       200:
 *         description: The recipe
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Recipe'
 *       404:
 *         description: Recipe not found
 *       500:
 *         description: Failed to get recipe
 */
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    await recipeController.getRecipeById(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /recipes:
 *   post:
 *     summary: Create a new recipe
 *     tags: [Recipes]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - family_group_id
 *               - name
 *             properties:
 *               family_group_id:
 *                 type: integer
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *               instructions:
 *                 type: string
 *               portions:
 *                 type: integer
 *               ingredients:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     name:
 *                       type: string
 *                     quantity:
 *                       type: number
 *                     unit:
 *                       type: string
 *               category_ids:
 *                 type: array
 *                 description: Omitted leaves the recipe uncategorized. An empty array clears categories.
 *                 items:
 *                   type: integer
 *               allergens:
 *                 $ref: '#/components/schemas/RecipeAllergens'
 *               diets:
 *                 $ref: '#/components/schemas/RecipeDiets'
 *             description: Sending allergens or diets (even []) sets dietary_reviewed_at. A missing one becomes []. dietary_reviewed_at in the body is ignored.
 *     responses:
 *       201:
 *         description: The created recipe
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Recipe'
 *       400:
 *         description: Missing required fields, or recipe_dietary_invalid
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RecipeDietaryInvalidError'
 *       500:
 *         description: Failed to create recipe
 */
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    await recipeController.createRecipe(req, res);
  } catch (error) {
    next(error);
  }
});

router.post('/import-from-url', authenticateToken, async (req, res, next) => {
  try {
    await recipeController.importRecipeFromUrl(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /recipes/import-social-draft:
 *   post:
 *     summary: Draft a recipe from an Instagram or TikTok post or a pasted caption
 *     description: Send exactly one of url or caption. Saves nothing; save with POST /recipes and source_url.
 *     tags: [Recipes]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [family_group_id]
 *             properties:
 *               family_group_id: { type: integer }
 *               url: { type: string }
 *               caption: { type: string, maxLength: 8000 }
 *     responses:
 *       200:
 *         description: The draft, with missing fields and warnings
 *       400:
 *         description: Bad body, invalid URL, or social_caption_too_long
 *       403:
 *         description: ai_consent_required, or ENTITLEMENT_REQUIRED (monthly quota used)
 *       422:
 *         description: not_a_social_post, social_post_unavailable, social_caption_missing or ai_refused
 *       502:
 *         description: ai_invalid_output
 *       503:
 *         description: ai_unavailable
 */
router.post(
  '/import-social-draft',
  authenticateToken,
  aiDraftLimiter,
  requireAi('social_recipe_import'),
  async (req, res, next) => {
    try {
      await recipeController.draftSocialRecipeFromPost(req, res);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /recipes/import-photo-draft:
 *   post:
 *     summary: Draft a recipe from one photo of a recipe page
 *     description: The photo is held in memory for the call only and never stored. Saves nothing.
 *     tags: [Recipes]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [family_group_id, image, media_type]
 *             properties:
 *               family_group_id: { type: integer }
 *               image: { type: string, description: 'Base64 image, at most 8 MB decoded' }
 *               media_type: { type: string, enum: [image/jpeg, image/png, image/webp] }
 *     responses:
 *       200:
 *         description: The draft, with missing fields and warnings
 *       400:
 *         description: photo_invalid or photo_too_large
 *       403:
 *         description: ai_consent_required, or ENTITLEMENT_REQUIRED (monthly quota used)
 *       422:
 *         description: ai_refused
 *       502:
 *         description: ai_invalid_output
 *       503:
 *         description: ai_unavailable
 */
router.post(
  '/import-photo-draft',
  authenticateToken,
  aiDraftLimiter,
  requireAi('photo_recipe_import'),
  async (req, res, next) => {
    try {
      await recipeController.draftRecipeFromPhoto(req, res);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @openapi
 * /recipes/{id}:
 *   put:
 *     summary: Update a recipe
 *     tags: [Recipes]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: integer
 *         required: true
 *         description: The recipe ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *               instructions:
 *                 type: string
 *               portions:
 *                 type: integer
 *               ingredients:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     name:
 *                       type: string
 *                     quantity:
 *                       type: number
 *                     unit:
 *                       type: string
 *               category_ids:
 *                 type: array
 *                 description: Omitted keeps current assignments. An empty array clears them.
 *                 items:
 *                   type: integer
 *               allergens:
 *                 $ref: '#/components/schemas/RecipeAllergens'
 *               diets:
 *                 $ref: '#/components/schemas/RecipeDiets'
 *             description: Sending allergens or diets (even []) sets dietary_reviewed_at. A missing one is left alone. dietary_reviewed_at in the body is ignored.
 *     responses:
 *       200:
 *         description: The updated recipe
 *       400:
 *         description: recipe_dietary_invalid
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RecipeDietaryInvalidError'
 *       404:
 *         description: Recipe not found
 *       500:
 *         description: Failed to update recipe
 */
router.put('/:id', authenticateToken, async (req, res, next) => {
  try {
    await recipeController.updateRecipe(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /recipes/{id}/sync:
 *   post:
 *     summary: Apply an offline recipe edit
 *     tags: [Recipes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [baseline, recipe]
 *             properties:
 *               baseline:
 *                 $ref: '#/components/schemas/RecipeSyncValue'
 *               recipe:
 *                 $ref: '#/components/schemas/RecipeSyncValue'
 *     responses:
 *       200:
 *         description: Applied, already saved, conflict, or not found. Tags carried in recipe are written and stamp dietary_reviewed_at.
 *       400:
 *         description: Invalid recipe sync payload, or recipe_dietary_invalid
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RecipeDietaryInvalidError'
 * /recipes/{id}/sync/resolve:
 *   post:
 *     summary: Keep an offline recipe edit that still matches the reviewed server value
 *     tags: [Recipes]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [baseline, recipe, expected]
 *             properties:
 *               baseline:
 *                 $ref: '#/components/schemas/RecipeSyncValue'
 *               recipe:
 *                 $ref: '#/components/schemas/RecipeSyncValue'
 *               expected:
 *                 $ref: '#/components/schemas/RecipeSyncValue'
 *     responses:
 *       200:
 *         description: Applied, already saved, conflict, or not found
 *       400:
 *         description: Invalid recipe sync payload, or recipe_dietary_invalid
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RecipeDietaryInvalidError'
 */
router.post('/:id/sync/resolve', authenticateToken, async (req, res, next) => {
  try {
    await recipeController.resolveRecipeSync(req, res);
  } catch (error) {
    next(error);
  }
});

router.post('/:id/sync', authenticateToken, async (req, res, next) => {
  try {
    await recipeController.syncRecipe(req, res);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /recipes/{id}:
 *   delete:
 *     summary: Delete a recipe
 *     tags: [Recipes]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: integer
 *         required: true
 *         description: The recipe ID
 *     responses:
 *       200:
 *         description: Recipe deleted successfully
 *       404:
 *         description: Recipe not found
 *       500:
 *         description: Failed to delete recipe
 */
router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    await recipeController.deleteRecipe(req, res);
  } catch (error) {
    next(error);
  }
});

export default router;
