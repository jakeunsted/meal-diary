import { describe, expect, it } from 'vitest';
import {
  mergeRecipePendingEdit,
  normalizeRecipeSyncValue,
  overlayRecipe,
  parseRecipeSyncValue,
  recipeSyncValuesMatch,
  toRecipeSyncValue,
} from '../sync.ts';

const soup = toRecipeSyncValue({
  name: ' Soup ',
  description: ' ',
  instructions: 'Simmer',
  portions: 2,
  ingredients: [
    { name: ' Onion ', quantity: '1', unit: '' },
    { name: '  ', quantity: 1, unit: 'g' },
  ],
  category_ids: [4, 2, 4],
});

describe('recipe sync values', () => {
  it('normalizes text, drops blank ingredients, and sorts category ids', () => {
    expect(soup).toEqual({
      name: 'Soup',
      description: null,
      instructions: 'Simmer',
      portions: 2,
      ingredients: [{ name: 'Onion', quantity: 1, unit: null }],
      category_ids: [2, 4],
    });
    expect(parseRecipeSyncValue({ name: '  ' })).toBeNull();
    expect(parseRecipeSyncValue(null)).toBeNull();
  });

  it('matches the same recipe even when category order differs', () => {
    const reordered = toRecipeSyncValue({
      name: 'Soup',
      instructions: 'Simmer',
      portions: 2,
      ingredients: [{ name: 'Onion', quantity: 1, unit: null }],
      categories: [{ id: 4 }, { id: 2 }],
    });
    expect(recipeSyncValuesMatch(soup, reordered)).toBe(true);
    expect(recipeSyncValuesMatch(soup, { ...soup, name: 'Stew' })).toBe(false);
  });

  it('keeps the first baseline and drops an edit that returns to it', () => {
    const queued = mergeRecipePendingEdit([], {
      recipeId: 8,
      baseline: soup,
      recipe: { ...soup, name: 'Stew' },
    });
    const replaced = mergeRecipePendingEdit(queued, {
      recipeId: 8,
      baseline: { ...soup, name: 'Ignored' },
      recipe: { ...soup, name: 'Chowder' },
    });
    expect(replaced).toEqual([
      { recipeId: 8, baseline: soup, recipe: { ...soup, name: 'Chowder' } },
    ]);
    expect(mergeRecipePendingEdit(replaced, {
      recipeId: 8,
      baseline: soup,
      recipe: soup,
    })).toEqual([]);
  });
});

describe('recipe sync tags', () => {
  const tagged = { ...soup, allergens: ['milk'], diets: ['vegetarian'] };

  it('ignores a tag key missing from either side', () => {
    expect(recipeSyncValuesMatch(soup, tagged)).toBe(true);
    expect(recipeSyncValuesMatch(tagged, soup)).toBe(true);
    expect(recipeSyncValuesMatch({ ...soup, allergens: ['milk'] }, { ...soup, diets: ['vegan'] })).toBe(true);
    expect(recipeSyncValuesMatch(soup, { ...tagged, name: 'Stew' })).toBe(false);
  });

  it('compares tags present on both sides', () => {
    expect(recipeSyncValuesMatch(tagged, { ...tagged, allergens: ['milk', 'milk'] })).toBe(true);
    expect(recipeSyncValuesMatch(tagged, { ...tagged, allergens: [] })).toBe(false);
    expect(recipeSyncValuesMatch(tagged, { ...tagged, diets: ['vegan'] })).toBe(false);
  });

  it('normalize dedupes and sorts tags and keeps unknown strings', () => {
    const normalized = normalizeRecipeSyncValue({ ...soup, allergens: ['peanuts', 'milk', 'peanuts', 'nuts'], diets: [] });
    expect(normalized.allergens).toEqual(['milk', 'nuts', 'peanuts']);
    expect(normalized.diets).toEqual([]);
    expect('allergens' in normalizeRecipeSyncValue(soup)).toBe(false);
  });

  it('parseRecipeSyncValue rejects non-array tags', () => {
    expect(parseRecipeSyncValue({ name: 'Soup', allergens: 'milk' })).toBeNull();
    expect(parseRecipeSyncValue({ name: 'Soup', diets: [1] })).toBeNull();
    expect(parseRecipeSyncValue({ name: 'Soup', allergens: ['milk'] })?.allergens).toEqual(['milk']);
    expect(parseRecipeSyncValue({ name: 'Soup' })).not.toHaveProperty('allergens');
  });

  it('toRecipeSyncValue omits absent tags', () => {
    expect(soup).not.toHaveProperty('allergens');
    expect(soup).not.toHaveProperty('diets');
    expect(toRecipeSyncValue({ name: 'Soup', allergens: ['milk'], diets: undefined })).toMatchObject({ allergens: ['milk'] });
    expect(toRecipeSyncValue({ name: 'Soup', allergens: ['milk'] })).not.toHaveProperty('diets');
  });

  it('overlayRecipe marks a tagged edit reviewed, in UK order, but not a server value', () => {
    const recipe: { id: number; categories: never[]; dietary_reviewed_at: string | null; allergens?: string[] } = { id: 1, categories: [], dietary_reviewed_at: null };
    const shown = overlayRecipe(recipe, { ...soup, allergens: ['peanuts', 'celery'], diets: [] });
    expect(shown.allergens).toEqual(['celery', 'peanuts']);
    expect(shown.dietary_reviewed_at).toEqual(expect.any(String));
    expect(overlayRecipe(recipe, { ...soup, allergens: [] }, false).dietary_reviewed_at).toBeNull();
    expect(overlayRecipe(recipe, soup).dietary_reviewed_at).toBeNull();
  });

  it('overlayRecipe applies tags only when present', () => {
    const recipe = { id: 1, allergens: ['eggs'], diets: ['vegan'], categories: [] };
    expect(overlayRecipe(recipe, soup)).toMatchObject({ allergens: ['eggs'], diets: ['vegan'] });
    expect(overlayRecipe(recipe, { ...soup, allergens: ['milk'] })).toMatchObject({ allergens: ['milk'], diets: ['vegan'] });
  });
});
