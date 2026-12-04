import { describe, expect, it } from 'vitest';

import {
  AGE_BANDS,
  DEFAULT_PORTION_BY_AGE_BAND,
  DIETS,
  DIET_LABEL_KEYS,
  MAX_PORTION,
  MIN_PORTION,
  UK_ALLERGENS,
  UK_ALLERGEN_LABEL_KEYS,
  isAgeBand,
  isDiet,
  isUkAllergen,
} from '../constants.ts';

describe('dietary constants', () => {
  it('lists the 14 UK allergens', () => {
    expect(UK_ALLERGENS).toHaveLength(14);
  });

  it('has a label key for every allergen and diet', () => {
    UK_ALLERGENS.forEach((allergen) => expect(UK_ALLERGEN_LABEL_KEYS[allergen]).toBeTruthy());
    DIETS.forEach((diet) => expect(DIET_LABEL_KEYS[diet]).toBeTruthy());
  });

  it('keeps default portions within MIN_PORTION..MAX_PORTION', () => {
    AGE_BANDS.forEach((band) => {
      expect(DEFAULT_PORTION_BY_AGE_BAND[band]).toBeGreaterThanOrEqual(MIN_PORTION);
      expect(DEFAULT_PORTION_BY_AGE_BAND[band]).toBeLessThanOrEqual(MAX_PORTION);
    });
  });

  it('type guards accept known values and reject unknown ones', () => {
    expect(isUkAllergen('milk')).toBe(true);
    expect(isDiet('vegan')).toBe(true);
    expect(isAgeBand('toddler')).toBe(true);
    expect(isUkAllergen('glitter')).toBe(false);
    expect(isDiet('raw')).toBe(false);
    expect(isAgeBand('baby')).toBe(false);
    expect(isUkAllergen(null)).toBe(false);
  });
});
