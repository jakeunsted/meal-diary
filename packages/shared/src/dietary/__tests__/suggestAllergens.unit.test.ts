import { describe, expect, it } from 'vitest';

import { suggestAllergens } from '../suggestAllergens.ts';

describe('suggestAllergens', () => {
  it('suggests peanuts only for peanut butter (no milk)', () => {
    expect(suggestAllergens(['peanut butter'])).toEqual(['peanuts']);
  });

  it('suggests milk for butter', () => {
    expect(suggestAllergens(['butter'])).toEqual(['milk']);
  });

  it('suggests milk for buttermilk', () => {
    expect(suggestAllergens(['buttermilk'])).toEqual(['milk']);
  });

  it('suggests gluten and soya for soy sauce', () => {
    expect(suggestAllergens(['soy sauce'])).toEqual(['cereals_containing_gluten', 'soya']);
  });

  it('suggests nothing for chicken', () => {
    expect(suggestAllergens(['chicken'])).toEqual([]);
  });

  it('matches plurals and any casing', () => {
    expect(suggestAllergens(['PRAWNS', 'Eggs'])).toEqual(['crustaceans', 'eggs']);
  });

  it('ignores a trailing quantity', () => {
    expect(suggestAllergens(['Butter (50 g)'])).toEqual(['milk']);
  });

  it('matches across punctuation', () => {
    expect(suggestAllergens(['butter, softened'])).toEqual(['milk']);
  });

  it('blocks coconut milk', () => {
    expect(suggestAllergens(['coconut milk'])).toEqual([]);
  });

  it('does not match butter inside butternut squash', () => {
    expect(suggestAllergens(['butternut squash'])).toEqual([]);
  });

  it('folds diacritics', () => {
    expect(suggestAllergens(['Crème fraîche'])).toEqual(['milk']);
  });

  it('dedupes and returns UK_ALLERGENS order across names', () => {
    expect(
      suggestAllergens(['soy sauce', 'Cheddar', 'plain flour', 'milk', 'celery sticks']),
    ).toEqual(['celery', 'cereals_containing_gluten', 'milk', 'soya']);
  });

  it('returns [] for empty input', () => {
    expect(suggestAllergens([])).toEqual([]);
  });
});
