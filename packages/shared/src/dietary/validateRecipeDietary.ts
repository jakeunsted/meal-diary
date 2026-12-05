import { DIETS, UK_ALLERGENS, isDiet, isUkAllergen } from './constants.ts';
import type { Diet, UkAllergen } from './constants.ts';
import { validateKeys } from './validateFamilyProfile.ts';

export interface RecipeDietaryFieldError {
  field: 'allergens' | 'diets';
  code: 'invalid' | 'unknown_key';
}

export interface RecipeDietaryInput {
  allergens?: unknown;
  diets?: unknown;
}

export interface RecipeDietaryValues {
  allergens?: UkAllergen[];
  diets?: Diet[];
}

export interface RecipeDietaryValidationResult {
  ok: boolean;
  /** True when either key was sent (even []), which marks the recipe as reviewed. */
  sent: boolean;
  /** Only the sent keys, deduped and in UK_ALLERGENS / DIETS order. */
  value: RecipeDietaryValues;
  /** At most one per field. */
  errors: RecipeDietaryFieldError[];
}

/** Shared by API create, update and sync so every path rejects the same tags. */
export function validateRecipeDietaryInput(input: RecipeDietaryInput): RecipeDietaryValidationResult {
  const value: RecipeDietaryValues = {};
  const errors: RecipeDietaryFieldError[] = [];

  if (input.allergens !== undefined) {
    const result = validateKeys(input.allergens, isUkAllergen);
    if (result.value) value.allergens = UK_ALLERGENS.filter((key) => result.value!.includes(key));
    else errors.push({ field: 'allergens', code: result.code as RecipeDietaryFieldError['code'] });
  }
  if (input.diets !== undefined) {
    const result = validateKeys(input.diets, isDiet);
    if (result.value) value.diets = DIETS.filter((key) => result.value!.includes(key));
    else errors.push({ field: 'diets', code: result.code as RecipeDietaryFieldError['code'] });
  }

  return {
    ok: errors.length === 0,
    sent: input.allergens !== undefined || input.diets !== undefined,
    value,
    errors,
  };
}
