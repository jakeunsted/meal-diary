import { describe, expect, it } from 'vitest';
import { recipeTagsSavedProperties } from '../suggestAllergens.ts';

describe('recipeTagsSavedProperties', () => {
  const formData = {
    allergens: ['milk', 'peanuts', 'sesame'],
    diets: ['vegetarian'],
    ingredients: [{ name: 'peanut butter' }, { name: 'butter' }],
  };

  it('counts saved allergens that were suggested in suggest mode', () => {
    expect(recipeTagsSavedProperties(formData, true, 'create')).toEqual({
      allergen_count: 3,
      diet_count: 1,
      accepted_suggestions: 2,
      source: 'create',
    });
  });

  it('reports no accepted suggestions outside suggest mode', () => {
    expect(recipeTagsSavedProperties(formData, false, 'edit').accepted_suggestions).toBe(0);
  });
});
