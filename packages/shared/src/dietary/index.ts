export {
  AGE_BANDS,
  DEFAULT_PORTION_BY_AGE_BAND,
  DIETS,
  DIET_LABEL_KEYS,
  DIET_SATISFIED_BY,
  MAX_DISLIKES,
  MAX_DISLIKE_LENGTH,
  MAX_FAMILY_PROFILES,
  MAX_PORTION,
  MIN_PORTION,
  UK_ALLERGENS,
  UK_ALLERGEN_LABEL_KEYS,
  isAgeBand,
  isDiet,
  isUkAllergen,
} from './constants.ts';
export type { AgeBand, Diet, UkAllergen } from './constants.ts';

export { findClashes } from './findClashes.ts';
export { resolveEaters, scaleQuantity, servingsNeeded } from './servings.ts';
export { suggestAllergens } from './suggestAllergens.ts';

export type { DietaryEater, DietaryRecipe, EaterClash } from './types.ts';
