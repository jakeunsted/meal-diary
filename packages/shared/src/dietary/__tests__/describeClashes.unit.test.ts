import { describe, expect, it } from 'vitest';

import { clashCounts, clashSignature, describeClashes } from '../describeClashes.ts';
import type { EaterClash } from '../types.ts';

// Fake t: echoes key and params so the test pins keys, param names and joining.
const t = (key: string, params: Record<string, string | number>) =>
  Object.keys(params).length ? `${key}(${JSON.stringify(params)})` : key;

const profiles = [
  { id: 11, display_name: 'Ava' },
  { id: 12, display_name: 'Sam' },
];

const ava: EaterClash = { eaterId: 11, allergens: ['milk', 'eggs'], diets: [], dislikes: ['mushroom'] };
const sam: EaterClash = { eaterId: 12, allergens: [], diets: ['vegetarian', 'gluten_free'], dislikes: [] };

describe('describeClashes', () => {
  it('clash badge names the person and the allergen', () => {
    expect(describeClashes([{ ...ava, dislikes: [] }], profiles, t)).toEqual([
      {
        eaterId: 11,
        name: 'Ava',
        lines: [
          'recipeDietary.clashAllergens({"name":"Ava","list":"dietary.allergens.milk, dietary.allergens.eggs"})',
        ],
      },
    ]);
  });

  it('builds diet and dislike lines in clash order', () => {
    const rows = describeClashes([sam, ava], profiles, t);
    expect(rows.map((row) => row.eaterId)).toEqual([12, 11]);
    expect(rows[0].lines).toEqual([
      'recipeDietary.clashDiets({"name":"Sam","list":"dietary.diets.vegetarian, dietary.diets.glutenFree"})',
    ]);
    expect(rows[1].lines[1]).toBe('recipeDietary.clashDislikes({"name":"Ava","list":"mushroom"})');
  });

  it('matches string and number ids, and uses an empty name when the profile is missing', () => {
    expect(describeClashes([{ ...ava, eaterId: '11' }], profiles, t)[0].name).toBe('Ava');
    expect(describeClashes([{ ...ava, eaterId: 99 }], profiles, t)[0].name).toBe('');
  });
});

describe('clashCounts', () => {
  it('sums hits over eaters', () => {
    expect(clashCounts([ava, sam])).toEqual({
      allergen_count: 2,
      diet_count: 2,
      dislike_count: 1,
      eater_count: 2,
    });
    expect(clashCounts([])).toEqual({ allergen_count: 0, diet_count: 0, dislike_count: 0, eater_count: 0 });
  });
});

describe('clashSignature', () => {
  it('ignores order and changes when an eater is removed', () => {
    expect(clashSignature([ava, sam])).toBe(clashSignature([sam, ava]));
    expect(clashSignature([ava])).not.toBe(clashSignature([ava, sam]));
  });
});
