import { describe, expect, it } from 'vitest';

import { findClashes, isRecipeSafeForEveryone } from '../findClashes.ts';
import { resolveEaters } from '../servings.ts';
import type { DietaryEater } from '../types.ts';

const eater = (overrides: Partial<DietaryEater> = {}): DietaryEater => ({
  id: 1,
  portion: 1,
  ...overrides,
});

describe('findClashes', () => {
  it('flags an allergen hit', () => {
    expect(findClashes({ allergens: ['milk'] }, [eater({ allergens: ['milk'] })])).toEqual([
      { eaterId: 1, allergens: ['milk'], diets: [], dislikes: [] },
    ]);
  });

  it('flags a vegetarian on an untagged recipe', () => {
    expect(findClashes({}, [eater({ diets: ['vegetarian'] })])[0].diets).toEqual([
      'vegetarian',
    ]);
  });

  it('flags a vegan on a vegetarian-only recipe', () => {
    expect(
      findClashes({ diets: ['vegetarian'] }, [eater({ diets: ['vegan'] })])[0].diets,
    ).toEqual(['vegan']);
  });

  it('lets a vegan recipe satisfy a vegetarian', () => {
    expect(findClashes({ diets: ['vegan'] }, [eater({ diets: ['vegetarian'] })])).toEqual([]);
  });

  it('lets a vegan recipe satisfy dairy_free', () => {
    expect(findClashes({ diets: ['vegan'] }, [eater({ diets: ['dairy_free'] })])).toEqual([]);
  });

  it('matches a dislike inside an ingredient name', () => {
    expect(
      findClashes({ ingredients: [{ name: 'Chestnut mushrooms' }] }, [
        eater({ dislikes: ['mushroom'] }),
      ])[0].dislikes,
    ).toEqual(['mushroom']);
  });

  it('returns [] with no eaters', () => {
    expect(findClashes({ allergens: ['milk'] }, [])).toEqual([]);
  });

  it('checks the whole family when eaters resolve from null', () => {
    const family = [
      eater({ id: 1, allergens: ['milk'] }),
      eater({ id: 2, allergens: ['eggs'] }),
    ];
    const clashes = findClashes({ allergens: ['milk', 'eggs'] }, resolveEaters(null, family));
    expect(clashes.map((clash) => clash.eaterId)).toEqual([1, 2]);
  });

  it('ignores unknown allergen and diet keys', () => {
    expect(
      findClashes({ allergens: ['glitter'], diets: ['raw'] }, [
        eater({ allergens: ['glitter'], diets: ['raw'] }),
      ]),
    ).toEqual([]);
  });

  it('omits eaters with no hits', () => {
    const clashes = findClashes({ allergens: ['milk'] }, [
      eater({ id: 1 }),
      eater({ id: 2, allergens: ['milk'] }),
    ]);
    expect(clashes.map((clash) => clash.eaterId)).toEqual([2]);
  });
});

describe('isRecipeSafeForEveryone', () => {
  const reviewed = '2026-12-05T10:00:00.000Z';

  it('is false when the recipe is unreviewed', () => {
    expect(isRecipeSafeForEveryone({ dietary_reviewed_at: null }, [])).toBe(false);
    expect(isRecipeSafeForEveryone({}, [eater()])).toBe(false);
  });

  it('is false on an allergen, diet or dislike clash', () => {
    const recipe = {
      dietary_reviewed_at: reviewed,
      allergens: ['milk'],
      ingredients: [{ name: 'Chestnut mushrooms' }],
    };
    expect(isRecipeSafeForEveryone(recipe, [eater({ allergens: ['milk'] })])).toBe(false);
    expect(isRecipeSafeForEveryone(recipe, [eater({ diets: ['vegetarian'] })])).toBe(false);
    expect(isRecipeSafeForEveryone(recipe, [eater({ dislikes: ['mushroom'] })])).toBe(false);
  });

  it('is true when reviewed with no clash or no eaters', () => {
    const recipe = { dietary_reviewed_at: new Date(reviewed), allergens: ['milk'], diets: ['vegan'] };
    expect(isRecipeSafeForEveryone(recipe, [eater({ allergens: ['peanuts'], diets: ['vegetarian'] })])).toBe(true);
    expect(isRecipeSafeForEveryone(recipe, [])).toBe(true);
  });
});
