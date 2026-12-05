import { describe, expect, it } from 'vitest';

import { validateFamilyProfileInput } from '../validateFamilyProfile.ts';

const create = (input: Record<string, unknown>) =>
  validateFamilyProfileInput({ display_name: 'Ava', age_band: 'adult', ...input }, 'create');
const errorFor = (input: Record<string, unknown>, field: string) =>
  create(input).errors.find((error) => error.field === field)?.code;

describe('validateFamilyProfileInput', () => {
  it('fills defaults on a valid create', () => {
    const result = validateFamilyProfileInput({ display_name: '  Ava ', age_band: 'child' }, 'create');
    expect(result).toEqual({
      ok: true,
      errors: [],
      value: {
        display_name: 'Ava',
        age_band: 'child',
        portion: 0.5,
        allergens: [],
        diets: [],
        dislikes: [],
      },
    });
  });

  it('rejects empty, long and emoji names', () => {
    expect(errorFor({ display_name: '' }, 'display_name')).toBe('empty');
    expect(errorFor({ display_name: 'a'.repeat(33) }, 'display_name')).toBe('too_long');
    expect(errorFor({ display_name: 'Ava 🍕' }, 'display_name')).toBe('emoji');
    expect(errorFor({ display_name: 42 }, 'display_name')).toBe('empty');
    expect(validateFamilyProfileInput({ age_band: 'adult' }, 'create').errors).toEqual([
      { field: 'display_name', code: 'empty' },
    ]);
  });

  it('rejects an unknown or missing age band', () => {
    expect(errorFor({ age_band: 'baby' }, 'age_band')).toBe('invalid');
    expect(errorFor({ age_band: undefined }, 'age_band')).toBe('invalid');
  });

  it('checks portion type and range', () => {
    expect(errorFor({ portion: 0.2 }, 'portion')).toBe('out_of_range');
    expect(errorFor({ portion: 2.5 }, 'portion')).toBe('out_of_range');
    expect(errorFor({ portion: '1' }, 'portion')).toBe('invalid');
    expect(errorFor({ portion: Number.NaN }, 'portion')).toBe('invalid');
    expect(create({ portion: 0.25 }).ok).toBe(true);
    expect(create({ portion: 2 }).value.portion).toBe(2);
  });

  it('validates and dedupes allergens and diets', () => {
    expect(errorFor({ allergens: ['nuts'] }, 'allergens')).toBe('unknown_key');
    expect(errorFor({ allergens: 'milk' }, 'allergens')).toBe('invalid');
    expect(errorFor({ diets: [1] }, 'diets')).toBe('invalid');
    expect(errorFor({ diets: ['paleo'] }, 'diets')).toBe('unknown_key');
    const result = create({
      allergens: ['milk', 'milk', 'eggs'],
      diets: ['vegan', 'vegan'],
      dietary_consent: true,
    });
    expect(result.value.allergens).toEqual(['milk', 'eggs']);
    expect(result.value.diets).toEqual(['vegan']);
  });

  it('normalises dislikes and enforces limits', () => {
    const many = Array.from({ length: 21 }, (_, index) => `item ${index}`);
    expect(errorFor({ dislikes: many }, 'dislikes')).toBe('too_many');
    expect(errorFor({ dislikes: ['a'.repeat(33)] }, 'dislikes')).toBe('too_long');
    expect(errorFor({ dislikes: 'mushrooms' }, 'dislikes')).toBe('invalid');
    expect(create({ dislikes: [' Mushrooms ', '', '  ', 'mushrooms', 'Jalapeño', 'jalapeno'] }).value.dislikes).toEqual([
      'Mushrooms',
      'Jalapeño',
    ]);
    // 21 entries that dedupe to 20 are fine
    expect(create({ dislikes: [...many.slice(0, 20), 'ITEM 0'] }).ok).toBe(true);
  });

  it('validates only sent keys in update mode', () => {
    expect(validateFamilyProfileInput({}, 'update')).toEqual({ ok: true, value: {}, errors: [] });
    expect(validateFamilyProfileInput({ portion: 1.5 }, 'update').value).toEqual({ portion: 1.5 });
    expect(validateFamilyProfileInput({ age_band: 'teen' }, 'update').value).toEqual({ age_band: 'teen' });
    expect(validateFamilyProfileInput({ display_name: '' }, 'update').errors).toEqual([
      { field: 'display_name', code: 'empty' },
    ]);
  });

  it('requires dietary consent for allergens or diets', () => {
    expect(create({ allergens: ['milk'] }).errors).toEqual([
      { field: 'dietary_consent', code: 'required' },
    ]);
    expect(create({ diets: ['vegan'], dietary_consent: 'yes' }).errors).toEqual([
      { field: 'dietary_consent', code: 'required' },
    ]);
    expect(create({ allergens: ['milk'], dietary_consent: true }).ok).toBe(true);
    expect(
      validateFamilyProfileInput({ diets: ['halal'] }, 'update', { hasExistingConsent: true }).ok
    ).toBe(true);
    expect(validateFamilyProfileInput({ diets: ['halal'] }, 'update').errors).toEqual([
      { field: 'dietary_consent', code: 'required' },
    ]);
  });

  it('needs no consent to clear health data or set dislikes', () => {
    expect(validateFamilyProfileInput({ allergens: [], diets: [] }, 'update').ok).toBe(true);
    expect(create({ dislikes: ['olives'] }).ok).toBe(true);
  });

  it('ignores unknown keys', () => {
    const result = create({ user_id: 5, id: 9, family_group_id: 2 });
    expect(result.ok).toBe(true);
    expect(result.value).not.toHaveProperty('user_id');
    expect(result.value).not.toHaveProperty('id');
  });
});
