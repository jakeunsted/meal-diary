import { Recipe, RecipeIngredient, DailyMeal, DailyMealEntry, FamilyGroup } from '../db/models/associations.ts';
import { Op, Transaction } from 'sequelize';
import { validateRecipeDietaryInput, type RecipeDietaryFieldError } from '@meal-diary/shared';
import sequelize from '../db/models/index.ts';
import { assertCanCreateRecipe } from './entitlements.service.ts';
import {
  attachRecipeCategories,
  deleteRecipeCategoryAssignments,
  ensureDefaultRecipeCategories,
  syncRecipeCategoryAssignments,
} from './recipeCategories.service.ts';

export class RecipeDietaryValidationError extends Error {
  readonly code = 'recipe_dietary_invalid';

  constructor(readonly errors: RecipeDietaryFieldError[]) {
    super('Invalid allergen or diet tags');
    this.name = 'RecipeDietaryValidationError';
  }
}

/**
 * Validates allergen and diet tags (throws RecipeDietaryValidationError on a bad key) and returns the
 * column patch: {} when no tags were sent, else the sent tags plus dietary_reviewed_at.
 * Unsent keys are left out, so create falls back to the column default [] and update leaves them alone.
 */
export const recipeDietaryPatchOrThrow = (input: { allergens?: unknown; diets?: unknown }) => {
  const result = validateRecipeDietaryInput(input);
  if (!result.ok) {
    throw new RecipeDietaryValidationError(result.errors);
  }
  return result.sent ? { ...result.value, dietary_reviewed_at: new Date() } : {};
};

export interface IngredientInput {
  id?: number;
  name: string;
  quantity?: number;
  unit?: string;
}

export interface CreateRecipeInput {
  family_group_id: number;
  created_by: number;
  name: string;
  description?: string;
  instructions?: string;
  portions?: number;
  ingredients?: IngredientInput[];
  category_ids?: number[];
  allergens?: unknown;
  diets?: unknown;
  source_url?: string | null;
}

interface UpdateRecipeInput {
  name?: string;
  description?: string;
  instructions?: string;
  portions?: number;
  ingredients?: IngredientInput[];
  category_ids?: number[];
  allergens?: unknown;
  diets?: unknown;
}

/**
 * Get all recipes for a family group
 */
export const getRecipesByFamilyGroup = async (
  familyGroupId: number,
  search?: string,
  requestingUserId?: number
): Promise<Recipe[]> => {
  await ensureDefaultRecipeCategories(familyGroupId);

  const where: any = { family_group_id: familyGroupId };

  if (search) {
    where.name = { [Op.iLike]: `%${search}%` };
  }

  const recipes = await Recipe.findAll({
    where,
    include: [{
      model: RecipeIngredient,
      as: 'ingredients',
    }],
    order: [['name', 'ASC']],
  });

  if (requestingUserId != null) {
    await attachRecipeCategories(recipes, familyGroupId, requestingUserId);
  }

  return recipes;
};

/**
 * Get a single recipe by ID
 */
export const getRecipeById = async (
  recipeId: number,
  requestingUserId?: number
): Promise<Recipe | null> => {
  const recipe = await Recipe.findByPk(recipeId, {
    include: [{
      model: RecipeIngredient,
      as: 'ingredients',
    }],
  });

  if (!recipe) {
    return null;
  }

  const familyGroupId = recipe.dataValues?.family_group_id;
  if (typeof familyGroupId === 'number') {
    await ensureDefaultRecipeCategories(familyGroupId);
    if (requestingUserId != null) {
      await attachRecipeCategories([recipe], familyGroupId, requestingUserId);
    }
  }

  return recipe;
};

/**
 * Create a new recipe with ingredients
 */
export const createRecipe = async (input: CreateRecipeInput): Promise<Recipe> => {
  const dietary = recipeDietaryPatchOrThrow(input);
  const transaction = await sequelize.transaction();

  try {
    const familyGroup = await FamilyGroup.findByPk(input.family_group_id, {
      transaction,
      lock: Transaction.LOCK.UPDATE,
    });
    if (!familyGroup) {
      throw new Error('Family group not found');
    }

    await assertCanCreateRecipe(input.family_group_id, input.created_by, transaction);

    const recipe = await Recipe.create({
      family_group_id: input.family_group_id,
      created_by: input.created_by,
      name: input.name,
      description: input.description,
      instructions: input.instructions,
      portions: input.portions,
      source_url: input.source_url && input.source_url.length <= 2048 ? input.source_url : null,
      ...dietary,
    }, { transaction });

    if (input.ingredients && input.ingredients.length > 0) {
      await RecipeIngredient.bulkCreate(
        input.ingredients.map(ingredient => ({
          recipe_id: recipe.dataValues.id,
          name: ingredient.name,
          quantity: ingredient.quantity,
          unit: ingredient.unit,
        })),
        { transaction }
      );
    }

    if (input.category_ids !== undefined) {
      await syncRecipeCategoryAssignments(
        recipe.dataValues.id,
        input.family_group_id,
        input.created_by,
        input.category_ids,
        transaction
      );
    }

    await transaction.commit();

    // Re-fetch with ingredients
    const fullRecipe = await getRecipeById(recipe.dataValues.id, input.created_by);
    return fullRecipe!;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

/**
 * Update an existing recipe
 */
export const updateRecipe = async (
  recipeId: number,
  input: UpdateRecipeInput,
  requestingUserId: number
): Promise<Recipe> => {
  const dietary = recipeDietaryPatchOrThrow(input);
  const transaction = await sequelize.transaction();

  try {
    const recipe = await Recipe.findByPk(recipeId, { transaction });
    if (!recipe) {
      throw new Error('Recipe not found');
    }

    await recipe.update({
      name: input.name !== undefined ? input.name : recipe.dataValues.name,
      description: input.description !== undefined ? input.description : recipe.dataValues.description,
      instructions: input.instructions !== undefined ? input.instructions : recipe.dataValues.instructions,
      portions: input.portions !== undefined ? input.portions : recipe.dataValues.portions,
      ...dietary,
    }, { transaction });

    if (input.ingredients !== undefined) {
      // Remove existing ingredients and re-create
      await RecipeIngredient.destroy({
        where: { recipe_id: recipeId },
        transaction,
      });

      if (input.ingredients.length > 0) {
        await RecipeIngredient.bulkCreate(
          input.ingredients.map(ingredient => ({
            recipe_id: recipeId,
            name: ingredient.name,
            quantity: ingredient.quantity,
            unit: ingredient.unit,
          })),
          { transaction }
        );
      }
    }

    if (input.category_ids !== undefined) {
      await syncRecipeCategoryAssignments(
        recipeId,
        recipe.dataValues.family_group_id,
        requestingUserId,
        input.category_ids,
        transaction
      );
    }

    await transaction.commit();

    const fullRecipe = await getRecipeById(recipeId, requestingUserId);
    return fullRecipe!;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

/**
 * Delete a recipe and clear references from daily meals
 */
export const deleteRecipe = async (recipeId: number): Promise<void> => {
  const transaction = await sequelize.transaction();

  try {
    // Clear recipe references from daily meals
    await DailyMeal.update(
      { breakfast: '' } as any,
      { where: { breakfast_recipe_id: recipeId }, transaction }
    );
    await DailyMeal.update(
      { lunch: '' } as any,
      { where: { lunch_recipe_id: recipeId }, transaction }
    );
    await DailyMeal.update(
      { dinner: '' } as any,
      { where: { dinner_recipe_id: recipeId }, transaction }
    );
    // Sequelize.literal used to set nullable FK columns to NULL
    const { literal } = await import('sequelize');
    await sequelize.query(
      `UPDATE daily_meals SET breakfast_recipe_id = NULL WHERE breakfast_recipe_id = $1`,
      { bind: [recipeId], transaction }
    );
    await sequelize.query(
      `UPDATE daily_meals SET lunch_recipe_id = NULL WHERE lunch_recipe_id = $1`,
      { bind: [recipeId], transaction }
    );
    await sequelize.query(
      `UPDATE daily_meals SET dinner_recipe_id = NULL WHERE dinner_recipe_id = $1`,
      { bind: [recipeId], transaction }
    );

    await DailyMealEntry.update(
      { dish: '', recipe_id: null, eater_ids: null },
      { where: { recipe_id: recipeId }, transaction }
    );

    // Delete ingredients (cascade should handle this, but explicit is safer)
    await RecipeIngredient.destroy({
      where: { recipe_id: recipeId },
      transaction,
    });

    await deleteRecipeCategoryAssignments(recipeId, transaction);

    // Delete the recipe
    await Recipe.destroy({
      where: { id: recipeId },
      transaction,
    });

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};
