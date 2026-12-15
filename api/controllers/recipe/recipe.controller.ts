import type { Request, Response } from 'express';
import {
  parseRecipeSyncValue,
  PHOTO_RECIPE_MEDIA_TYPES,
  SOCIAL_CAPTION_MAX_LENGTH,
  type PhotoRecipeMediaType,
  type RecipeSyncValue,
} from '@meal-diary/shared';
import { User } from '../../db/models/associations.ts';
import * as recipeService from '../../services/recipe.service.ts';
import {
  applyRecipeSync,
  RecipeSyncForbiddenError,
} from '../../services/recipeSync.service.ts';
import * as recipeImportService from '../../services/recipe-import/import.service.ts';
import * as EntitlementsService from '../../services/entitlements.service.ts';
import { handleEntitlementError } from '../../middleware/entitlement.middleware.ts';
import { InvalidRecipeCategoryError } from '../../services/recipeCategories.service.ts';
import {
  InvalidRecipeImportUrlError,
  RecipeImportParseError,
  SocialRecipeDraftError,
  PhotoRecipeDraftError,
} from '../../services/recipe-import/errors.ts';
import { draftSocialRecipe } from '../../services/recipe-import/socialDraft.service.ts';
import { draftPhotoRecipe } from '../../services/recipe-import/photoDraft.service.ts';
import { handleAiError } from '../../services/ai/errors.ts';
import { routeParamInt } from '../../utils/routeParam.ts';

const handleRecipeWriteError = (error: unknown, res: Response): boolean => {
  if (handleEntitlementError(error, res)) {
    return true;
  }
  if (error instanceof InvalidRecipeCategoryError) {
    res.status(400).json({ code: error.code, message: error.message });
    return true;
  }
  if (error instanceof recipeService.RecipeDietaryValidationError) {
    res.status(400).json({ code: error.code, message: error.message, errors: error.errors });
    return true;
  }
  return false;
};

/**
 * Get all recipes for a family group
 */
export const getRecipes = async (req: Request, res: Response) => {
  try {
    const { family_group_id } = req.params;
    const { search } = req.query;

    if (!family_group_id) {
      return res.status(400).json({ message: 'Family group ID is required' });
    }

    const recipes = await recipeService.getRecipesByFamilyGroup(
      routeParamInt(family_group_id),
      search as string | undefined,
      (req.user as User | undefined)?.dataValues.id
    );

    return res.status(200).json(recipes);
  } catch (error) {
    console.error('Error getting recipes:', error);
    return res.status(500).json({ message: 'Failed to get recipes' });
  }
};

/**
 * Get a single recipe by ID
 */
export const getRecipeById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ message: 'Recipe ID is required' });
    }

    const recipe = await recipeService.getRecipeById(
      routeParamInt(id),
      (req.user as User | undefined)?.dataValues.id
    );

    if (!recipe) {
      return res.status(404).json({ message: 'Recipe not found' });
    }

    if (recipe.dataValues.family_group_id !== (req.user as User | undefined)?.dataValues.family_group_id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    return res.status(200).json(recipe);
  } catch (error) {
    console.error('Error getting recipe:', error);
    return res.status(500).json({ message: 'Failed to get recipe' });
  }
};

/**
 * Create a new recipe
 */
export const createRecipe = async (req: Request, res: Response) => {
  try {
    const { family_group_id, name, description, instructions, portions, ingredients, category_ids, allergens, diets, source_url } = req.body;
    const user = req.user as User;

    if (!family_group_id || !name) {
      return res.status(400).json({ message: 'Family group ID and name are required' });
    }

    if (user.dataValues.family_group_id !== parseInt(family_group_id)) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    try {
      await EntitlementsService.assertCanCreateRecipe(
        parseInt(family_group_id),
        user.dataValues.id
      );
    } catch (error) {
      if (handleEntitlementError(error, res)) {
        return;
      }
      throw error;
    }

    const recipe = await recipeService.createRecipe({
      family_group_id,
      created_by: user.dataValues.id,
      name,
      description,
      instructions,
      portions,
      ingredients,
      category_ids,
      allergens,
      diets,
      // Only http(s) links are kept; anything else is dropped rather than rejected.
      source_url: typeof source_url === 'string' && /^https?:\/\//i.test(source_url) ? source_url : null,
    });

    return res.status(201).json(recipe);
  } catch (error) {
    if (handleRecipeWriteError(error, res)) {
      return;
    }
    console.error('Error creating recipe:', error);
    return res.status(500).json({ message: 'Failed to create recipe' });
  }
};

/**
 * Import a recipe from a URL
 */
export const importRecipeFromUrl = async (req: Request, res: Response) => {
  try {
    const { family_group_id, url } = req.body;
    const user = req.user as User;

    if (!family_group_id || !url) {
      return res.status(400).json({ message: 'Family group ID and URL are required' });
    }

    if (user.dataValues.family_group_id !== parseInt(family_group_id, 10)) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    try {
      await EntitlementsService.assertCanCreateRecipe(
        parseInt(family_group_id, 10),
        user.dataValues.id
      );
    } catch (error) {
      if (handleEntitlementError(error, res)) {
        return;
      }
      throw error;
    }

    const recipe = await recipeImportService.importRecipeFromUrl({
      family_group_id: parseInt(family_group_id, 10),
      created_by: user.dataValues.id,
      url,
    });

    return res.status(201).json(recipe);
  } catch (error) {
    if (handleEntitlementError(error, res)) {
      return;
    }

    if (error instanceof InvalidRecipeImportUrlError) {
      return res.status(400).json({ message: error.message });
    }

    if (error instanceof RecipeImportParseError) {
      return res.status(422).json({ message: error.message });
    }

    console.error('Error importing recipe from URL:', error);
    return res.status(500).json({ message: 'Failed to import recipe from URL' });
  }
};

/**
 * Update an existing recipe
 */
export const updateRecipe = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, instructions, portions, ingredients, category_ids, allergens, diets } = req.body;
    const user = req.user as User | undefined;

    if (!id) {
      return res.status(400).json({ message: 'Recipe ID is required' });
    }

    // Verify recipe exists and belongs to the user's family
    const existingRecipe = await recipeService.getRecipeById(routeParamInt(id), user?.dataValues.id);
    if (!existingRecipe) {
      return res.status(404).json({ message: 'Recipe not found' });
    }

    if (!user || existingRecipe.dataValues.family_group_id !== user.dataValues.family_group_id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const recipe = await recipeService.updateRecipe(routeParamInt(id), {
      name,
      description,
      instructions,
      portions,
      ingredients,
      category_ids,
      allergens,
      diets,
    }, user.dataValues.id);

    return res.status(200).json(recipe);
  } catch (error) {
    if (handleRecipeWriteError(error, res)) {
      return;
    }
    console.error('Error updating recipe:', error);
    return res.status(500).json({ message: 'Failed to update recipe' });
  }
};

const readRecipeSyncBody = (
  body: { baseline?: unknown; recipe?: unknown; expected?: unknown },
  withExpected: boolean
): { baseline: RecipeSyncValue; recipe: RecipeSyncValue; expected: RecipeSyncValue | null } | null => {
  const baseline = parseRecipeSyncValue(body?.baseline);
  const recipe = parseRecipeSyncValue(body?.recipe);
  const expected = withExpected ? parseRecipeSyncValue(body?.expected) : null;
  if (!baseline || !recipe || (withExpected && !expected)) {
    return null;
  }
  return { baseline, recipe, expected };
};

const syncRecipeEdit = async (
  req: Request,
  res: Response,
  withExpected: boolean
) => {
  try {
    const user = req.user as User | undefined;
    const familyGroupId = user?.dataValues.family_group_id;
    if (!user || !familyGroupId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const parsed = readRecipeSyncBody(req.body ?? {}, withExpected);
    if (!parsed) {
      return res.status(400).json({ message: 'Invalid recipe sync payload' });
    }

    const result = await applyRecipeSync({
      recipeId: routeParamInt(req.params.id),
      userId: user.dataValues.id,
      familyGroupId,
      baseline: parsed.baseline,
      recipe: parsed.recipe,
      reference: withExpected ? parsed.expected! : parsed.baseline,
    });
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof RecipeSyncForbiddenError) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    if (handleRecipeWriteError(error, res)) {
      return;
    }
    console.error('Error syncing recipe:', error);
    return res.status(500).json({ message: 'Failed to sync recipe' });
  }
};

/**
 * Apply an offline recipe edit when the server still matches its baseline.
 */
export const syncRecipe = async (req: Request, res: Response) => syncRecipeEdit(req, res, false);

/**
 * Keep an offline recipe edit when the server still matches the reviewed value.
 */
export const resolveRecipeSync = async (req: Request, res: Response) => syncRecipeEdit(req, res, true);

/**
 * Delete a recipe
 */
export const deleteRecipe = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({ message: 'Recipe ID is required' });
    }

    const existingRecipe = await recipeService.getRecipeById(routeParamInt(id));
    if (!existingRecipe) {
      return res.status(404).json({ message: 'Recipe not found' });
    }

    if (existingRecipe.dataValues.family_group_id !== (req.user as User | undefined)?.dataValues.family_group_id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    await recipeService.deleteRecipe(routeParamInt(id));

    return res.status(200).json({ message: 'Recipe deleted successfully' });
  } catch (error) {
    console.error('Error deleting recipe:', error);
    return res.status(500).json({ message: 'Failed to delete recipe' });
  }
};

/**
 * Draft a recipe from one Instagram or TikTok post or a pasted caption. Saves nothing.
 * Mounted behind requireAi('social_recipe_import'), which checks the family, consent and quota
 * and sets req.entitlements.
 */
export const draftSocialRecipeFromPost = async (req: Request, res: Response) => {
  try {
    const { family_group_id, url, caption } = req.body ?? {};
    const user = req.user as User;
    const hasUrl = typeof url === 'string' && url.trim() !== '';
    const hasCaption = typeof caption === 'string' && caption.trim() !== '';

    if (!family_group_id || hasUrl === hasCaption) {
      return res.status(400).json({ message: 'Family group ID and either a post URL or a caption are required' });
    }
    if (hasCaption && caption.length > SOCIAL_CAPTION_MAX_LENGTH) {
      return res.status(400).json({ code: 'social_caption_too_long', message: 'Caption is too long' });
    }

    const draft = await draftSocialRecipe({
      url: hasUrl ? url : undefined,
      caption: hasCaption ? caption : undefined,
      plan: req.entitlements!.plan,
      familyGroupId: user.dataValues.family_group_id!,
      userId: user.dataValues.id,
    });
    return res.status(200).json(draft);
  } catch (error) {
    if (error instanceof InvalidRecipeImportUrlError) {
      return res.status(400).json({ message: error.message });
    }
    if (error instanceof SocialRecipeDraftError) {
      const message = {
        not_a_social_post: 'Not an Instagram or TikTok post',
        social_post_unavailable: 'This post cannot be read',
        social_caption_missing: 'This post has no caption',
      }[error.code];
      return res.status(422).json({ code: error.code, message });
    }
    if (handleAiError(error, res) || handleEntitlementError(error, res)) return;
    console.error('Error drafting social recipe:', error instanceof Error ? error.name : 'unknown');
    return res.status(500).json({ message: 'Failed to preview social recipe' });
  }
};

export const draftRecipeFromPhoto = async (req: Request, res: Response) => {
  try {
    const { family_group_id, image, media_type } = req.body ?? {};
    const user = req.user as User;
    if (
      !family_group_id ||
      typeof image !== 'string' ||
      !image ||
      !PHOTO_RECIPE_MEDIA_TYPES.includes(media_type)
    ) {
      return res.status(400).json({ code: 'photo_invalid', message: 'Family group ID and a JPEG, PNG or WebP photo are required' });
    }

    const draft = await draftPhotoRecipe({
      image,
      mediaType: media_type as PhotoRecipeMediaType,
      plan: req.entitlements!.plan,
      familyGroupId: user.dataValues.family_group_id!,
      userId: user.dataValues.id,
    });
    return res.status(200).json(draft);
  } catch (error) {
    if (error instanceof PhotoRecipeDraftError) {
      const message = { photo_invalid: 'This photo cannot be read', photo_too_large: 'This photo is too large' }[error.code];
      return res.status(400).json({ code: error.code, message });
    }
    if (handleAiError(error, res) || handleEntitlementError(error, res)) return;
    console.error('Error drafting photo recipe:', error instanceof Error ? error.name : 'unknown');
    return res.status(500).json({ message: 'Failed to preview photo recipe' });
  }
};
