import { describe, expect, it } from 'vitest';

import { validateRecipeDietaryInput } from '../validateRecipeDietary.ts';

describe('validateRecipeDietaryInput', () => {
  it('rejects an unknown key', () => {
    expect(validateRecipeDietaryInput({ allergens: ['nuts'] })).toMatchObject({
      ok: false,
      errors: [{ field: 'allergens', code: 'unknown_key' }],
    });
  });

  it('rejects a non-array or a non-string entry', () => {
    expect(validateRecipeDietaryInput({ allergens: 'milk', diets: ['vegan', 3] }).errors).toEqual([
      { field: 'allergens', code: 'invalid' },
      { field: 'diets', code: 'invalid' },
    ]);
    expect(validateRecipeDietaryInput({ diets: null }).errors).toEqual([
      { field: 'diets', code: 'invalid' },
    ]);
  });

  it('dedupes and returns constant order', () => {
    expect(
      validateRecipeDietaryInput({ allergens: ['peanuts', 'celery', 'peanuts'], diets: ['vegan', 'vegetarian'] }),
    ).toEqual({
      ok: true,
      sent: true,
      value: { allergens: ['celery', 'peanuts'], diets: ['vegetarian', 'vegan'] },
      errors: [],
    });
  });

  it('reports sent: false for {}', () => {
    expect(validateRecipeDietaryInput({})).toEqual({ ok: true, sent: false, value: {}, errors: [] });
  });

  it('reports sent: true for { allergens: [] }', () => {
    expect(validateRecipeDietaryInput({ allergens: [] })).toEqual({
      ok: true,
      sent: true,
      value: { allergens: [] },
      errors: [],
    });
  });
});
