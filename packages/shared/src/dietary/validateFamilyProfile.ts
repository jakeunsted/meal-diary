import { getMealSlotNameError, normalizeMealSlotName } from '../mealSlots/validate.ts';
import type { MealSlotNameError } from '../mealSlots/types.ts';
import { foldText } from '../text.ts';
import {
  DEFAULT_PORTION_BY_AGE_BAND,
  MAX_DISLIKES,
  MAX_DISLIKE_LENGTH,
  MAX_PORTION,
  MIN_PORTION,
  isAgeBand,
  isDiet,
  isUkAllergen,
} from './constants.ts';
import type { AgeBand, Diet, UkAllergen } from './constants.ts';

export type FamilyProfileField =
  | 'display_name'
  | 'age_band'
  | 'portion'
  | 'allergens'
  | 'diets'
  | 'dislikes'
  | 'dietary_consent';

export type FamilyProfileErrorCode =
  | MealSlotNameError
  | 'invalid'
  | 'out_of_range'
  | 'unknown_key'
  | 'too_many'
  | 'required';

export interface FamilyProfileFieldError {
  field: FamilyProfileField;
  code: FamilyProfileErrorCode;
}

export interface FamilyProfileValues {
  display_name: string;
  age_band: AgeBand;
  portion: number;
  allergens: UkAllergen[];
  diets: Diet[];
  dislikes: string[];
}

export interface FamilyProfileValidationOptions {
  /** True when the stored profile already has dietary_consent_at set. */
  hasExistingConsent: boolean;
}

export interface FamilyProfileValidationResult {
  ok: boolean;
  /** Full on create (defaults applied); only the sent keys on update. */
  value: Partial<FamilyProfileValues>;
  /** At most one per field. */
  errors: FamilyProfileFieldError[];
}

export const validateKeys = <T extends string>(
  raw: unknown,
  isKey: (value: unknown) => value is T
): { value?: T[]; code?: FamilyProfileErrorCode } => {
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
    return { code: 'invalid' };
  }
  if (!raw.every(isKey)) {
    return { code: 'unknown_key' };
  }
  return { value: [...new Set(raw as T[])] };
};

const validateDislikes = (raw: unknown): { value?: string[]; code?: FamilyProfileErrorCode } => {
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
    return { code: 'invalid' };
  }
  const seen = new Set<string>();
  const value: string[] = [];
  for (const entry of raw as string[]) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (trimmed.length > MAX_DISLIKE_LENGTH) return { code: 'too_long' };
    const key = foldText(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    value.push(trimmed);
  }
  if (value.length > MAX_DISLIKES) return { code: 'too_many' };
  return { value };
};

/**
 * Shared by API, web and mobile so every surface reports the same field errors.
 * Unknown keys (id, user_id, family_group_id) are ignored.
 *
 * Allergens and diets are special category (health) data: sending either as a
 * non-empty array needs `dietary_consent: true` unless consent is already recorded
 * (UK GDPR Article 9(2)(a)). Dislikes need no consent.
 */
export function validateFamilyProfileInput(
  input: Record<string, unknown>,
  mode: 'create' | 'update',
  options: FamilyProfileValidationOptions = { hasExistingConsent: false }
): FamilyProfileValidationResult {
  const isCreate = mode === 'create';
  const sent = (key: FamilyProfileField) => input[key] !== undefined;
  const value: Partial<FamilyProfileValues> = {};
  const errors: FamilyProfileFieldError[] = [];

  if (isCreate || sent('display_name')) {
    const raw = input.display_name;
    const code = typeof raw === 'string' ? getMealSlotNameError(raw) : 'empty';
    if (code) errors.push({ field: 'display_name', code });
    else value.display_name = normalizeMealSlotName(raw as string);
  }

  if (isCreate || sent('age_band')) {
    if (isAgeBand(input.age_band)) value.age_band = input.age_band;
    else errors.push({ field: 'age_band', code: 'invalid' });
  }

  if (sent('portion')) {
    const raw = input.portion;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      errors.push({ field: 'portion', code: 'invalid' });
    } else if (raw < MIN_PORTION || raw > MAX_PORTION) {
      errors.push({ field: 'portion', code: 'out_of_range' });
    } else {
      value.portion = raw;
    }
  } else if (isCreate && value.age_band) {
    value.portion = DEFAULT_PORTION_BY_AGE_BAND[value.age_band];
  }

  const arrayFields = [
    ['allergens', (raw: unknown) => validateKeys(raw, isUkAllergen)],
    ['diets', (raw: unknown) => validateKeys(raw, isDiet)],
    ['dislikes', validateDislikes],
  ] as const;
  for (const [field, validate] of arrayFields) {
    if (!sent(field)) {
      if (isCreate) value[field] = [] as never;
      continue;
    }
    const result = validate(input[field]);
    if (result.code) errors.push({ field, code: result.code });
    else value[field] = result.value as never;
  }

  const sendsHealthData = (value.allergens?.length ?? 0) > 0 || (value.diets?.length ?? 0) > 0;
  if (sendsHealthData && !options.hasExistingConsent && input.dietary_consent !== true) {
    errors.push({ field: 'dietary_consent', code: 'required' });
  }

  return { ok: errors.length === 0, value, errors };
}
