import type { Diet, RecipeCategoryStarterKey, UkAllergen } from '@meal-diary/shared';

export interface RecipeIngredient {
  id?: number;
  name: string;
  quantity?: number | null;
  unit?: string | null;
}

export interface RecipeCategory {
  id: number;
  family_group_id: number;
  name: string;
  is_default: boolean;
  default_key: RecipeCategoryStarterKey | null;
  assignable: boolean;
}

export interface RecipeCategoryOnRecipe {
  id: number;
  name: string;
  is_default: boolean;
  default_key: RecipeCategoryStarterKey | null;
  assignable: boolean;
}

export interface Recipe {
  id: number;
  family_group_id: number;
  created_by: number;
  name: string;
  description?: string | null;
  instructions?: string | null;
  portions?: number | null;
  ingredients?: RecipeIngredient[];
  categories?: RecipeCategoryOnRecipe[];
  /** Optional so cached recipes from before tags count as unreviewed with no tags. */
  allergens?: UkAllergen[];
  diets?: Diet[];
  dietary_reviewed_at?: string | null;
  source_url?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CreateRecipePayload {
  name: string;
  description?: string;
  instructions?: string;
  portions?: number;
  ingredients?: RecipeIngredient[];
  category_ids?: number[];
  /** Sending either (even []) marks the recipe reviewed. Omit both when the flag is off. */
  allergens?: UkAllergen[];
  diets?: Diet[];
  /** The post or page a draft came from. Saved on create only. */
  source_url?: string | null;
}

export interface ImportRecipeFromUrlPayload {
  url: string;
}

export interface UpdateRecipePayload {
  name?: string;
  description?: string;
  instructions?: string;
  portions?: number;
  ingredients?: RecipeIngredient[];
  category_ids?: number[];
  /** Sending either (even []) marks the recipe reviewed. Omit both when the flag is off. */
  allergens?: UkAllergen[];
  diets?: Diet[];
}
