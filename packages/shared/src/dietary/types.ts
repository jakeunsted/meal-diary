import type { Diet, UkAllergen } from './constants.ts';

/**
 * Structural and minimal so Sequelize instances, API JSON and client types all fit.
 * A missing array is treated as [].
 */
export interface DietaryEater {
  id: number | string;
  portion: number;
  allergens?: readonly string[] | null;
  diets?: readonly string[] | null;
  dislikes?: readonly string[] | null;
}

export interface DietaryRecipe {
  allergens?: readonly string[] | null;
  diets?: readonly string[] | null;
  ingredients?: readonly { name: string }[] | null;
}

export interface EaterClash {
  eaterId: number | string;
  /** Eater allergens ∩ recipe allergen tags, UK_ALLERGENS order. */
  allergens: UkAllergen[];
  /** Eater diets the recipe tags don't satisfy, DIETS order. */
  diets: Diet[];
  /** The eater's dislike strings (as entered) that hit an ingredient. */
  dislikes: string[];
}
