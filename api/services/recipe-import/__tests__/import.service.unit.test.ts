import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../recipe.service.ts', () => ({
  createRecipe: vi.fn(),
}));

vi.mock('../parseRecipeFromUrl.ts', () => ({
  parseRecipeFromUrl: vi.fn(),
}));

import { createRecipe } from '../../recipe.service.ts';
import { parseRecipeFromUrl } from '../parseRecipeFromUrl.ts';
import { importRecipeFromUrl } from '../import.service.ts';

describe('recipe-import/import.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps parsed recipe data into createRecipe', async () => {
    vi.mocked(parseRecipeFromUrl).mockResolvedValue({
      name: 'Imported curry',
      description: 'Weeknight dinner',
      instructions: 'Cook.\n\nServe.',
      portions: 4,
      ingredients: [
        { name: 'Onion', quantity: 1, unit: null },
        { name: 'Curry powder', quantity: 2, unit: 'tsp' },
      ],
    });
    vi.mocked(createRecipe).mockResolvedValue({ id: 42 } as never);

    const result = await importRecipeFromUrl({
      family_group_id: 7,
      created_by: 3,
      url: 'https://example.com/curry',
    });

    expect(parseRecipeFromUrl).toHaveBeenCalledWith('https://example.com/curry');
    expect(vi.mocked(parseRecipeFromUrl).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(createRecipe).mock.invocationCallOrder[0]
    );
    expect(createRecipe).toHaveBeenCalledWith({
      family_group_id: 7,
      created_by: 3,
      name: 'Imported curry',
      description: 'Weeknight dinner',
      instructions: 'Cook.\n\nServe.',
      portions: 4,
      ingredients: [
        { name: 'Onion', quantity: 1, unit: undefined },
        { name: 'Curry powder', quantity: 2, unit: 'tsp' },
      ],
      source_url: 'https://example.com/curry',
    });
    expect(result).toEqual({ id: 42 });
  });

  it('sends no tags, so the recipe saves with [] tags and a null dietary_reviewed_at', async () => {
    vi.mocked(parseRecipeFromUrl).mockResolvedValue({
      name: 'Peanut noodles',
      description: null,
      instructions: null,
      portions: null,
      ingredients: [{ name: 'Peanut butter', quantity: 2, unit: 'tbsp' }],
    } as never);
    vi.mocked(createRecipe).mockResolvedValue({ id: 43 } as never);

    await importRecipeFromUrl({ family_group_id: 7, created_by: 3, url: 'https://example.com/noodles' });

    const input = vi.mocked(createRecipe).mock.calls[0][0];
    expect(input).not.toHaveProperty('allergens');
    expect(input).not.toHaveProperty('diets');
    expect(input).not.toHaveProperty('dietary_reviewed_at');
  });

  it('propagates parser failures without creating a recipe', async () => {
    vi.mocked(parseRecipeFromUrl).mockRejectedValue(new Error('parse failed'));

    await expect(importRecipeFromUrl({
      family_group_id: 7,
      created_by: 3,
      url: 'https://example.com/curry',
    })).rejects.toThrow('parse failed');

    expect(createRecipe).not.toHaveBeenCalled();
  });
});
