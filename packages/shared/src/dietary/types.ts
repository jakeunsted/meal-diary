import type { AgeBand, Diet, UkAllergen } from './constants.ts';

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
  /** Null or missing means the tags have not been checked yet. */
  dietary_reviewed_at?: string | Date | null;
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

/** API JSON for a family profile. Fits DietaryEater structurally. */
export interface FamilyProfile {
  id: number;
  family_group_id: number;
  /** Set only for a member's own profile; null for profiles added by hand. */
  user_id: number | null;
  display_name: string;
  age_band: AgeBand;
  portion: number;
  allergens: UkAllergen[];
  diets: Diet[];
  dislikes: string[];
  /** When Article 9 consent for allergens/diets was recorded; null when none. */
  dietary_consent_at: string | null;
  created_at: string;
  updated_at: string;
}
