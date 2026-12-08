import { describe, expect, it } from 'vitest';

import { DEFAULT_PORTION_BY_AGE_BAND } from '../constants.ts';
import { resolveEaters, scaleQuantity, servingsNeeded } from '../servings.ts';

describe('servingsNeeded', () => {
  it('sums 2 adults + 1 child to 2.5', () => {
    const { adult, child } = DEFAULT_PORTION_BY_AGE_BAND;
    expect(servingsNeeded([{ portion: adult }, { portion: adult }, { portion: child }])).toBe(2.5);
  });

  it('returns 0 for no eaters', () => {
    expect(servingsNeeded([])).toBe(0);
  });
});

describe('scaleQuantity', () => {
  it('scales 400 for 2.5 of 4 portions to 250', () => {
    expect(scaleQuantity(400, 2.5, 4)).toBe(250);
  });

  it('leaves the quantity unscaled when portions is missing, 0 or null', () => {
    expect(scaleQuantity(400, 2.5, undefined)).toBe(400);
    expect(scaleQuantity(400, 2.5, 0)).toBe(400);
    expect(scaleQuantity(400, 2.5, null)).toBe(400);
  });

  it('leaves the quantity unscaled when needed is 0', () => {
    expect(scaleQuantity(400, 0, 4)).toBe(400);
  });

  it('rounds to 1 dp', () => {
    expect(scaleQuantity(100, 1, 3)).toBe(33.3);
  });
});

describe('resolveEaters', () => {
  const family = [{ id: 1 }, { id: 2 }, { id: 3 }];

  it('returns everyone for null or []', () => {
    expect(resolveEaters(null, family)).toEqual(family);
    expect(resolveEaters([], family)).toEqual(family);
  });

  it('falls back to everyone when every id is unknown', () => {
    expect(resolveEaters([99], family)).toEqual(family);
  });

  it('returns a subset and drops unknown ids', () => {
    expect(resolveEaters([3, 1, 99], family)).toEqual([{ id: 1 }, { id: 3 }]);
  });
});
