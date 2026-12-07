import { describe, expect, it } from 'vitest';

import {
  mergeItemNames,
  mergeKey,
  parseQuantity,
  planShoppingListMerge,
  SHOPPING_ITEM_NAME_MAX_LENGTH,
  type MergeableShoppingItem,
} from '../merge.ts';

describe('parseQuantity', () => {
  it('reads a trailing parenthetical', () => {
    expect(parseQuantity('Onions (300 g)')).toEqual({
      base: 'Onions',
      terms: [{ amount: 300, unit: 'g' }],
    });
  });

  it('reads joined terms', () => {
    expect(parseQuantity('Onions (300 g + 2)')).toEqual({
      base: 'Onions',
      terms: [
        { amount: 300, unit: 'g' },
        { amount: 2, unit: null },
      ],
    });
  });

  it('reads a bare leading quantity', () => {
    expect(parseQuantity('2 onions')).toEqual({ base: 'onions', terms: [{ amount: 2, unit: null }] });
    expect(parseQuantity('200 g flour').terms).toEqual([{ amount: 200, unit: 'g' }]);
    expect(parseQuantity('200g flour')).toEqual({ base: 'flour', terms: [{ amount: 200, unit: 'g' }] });
  });

  it('only treats known units as leading units', () => {
    expect(parseQuantity('2 red onions')).toEqual({
      base: 'red onions',
      terms: [{ amount: 2, unit: null }],
    });
  });

  it('reads a bare trailing quantity', () => {
    expect(parseQuantity('Onions 200 g')).toEqual({ base: 'Onions', terms: [{ amount: 200, unit: 'g' }] });
    expect(parseQuantity('Onions 200g').terms).toEqual([{ amount: 200, unit: 'g' }]);
    expect(parseQuantity('Eggs 6')).toEqual({ base: 'Eggs', terms: [{ amount: 6, unit: null }] });
  });

  it('treats a non-quantity parenthetical as no quantity', () => {
    expect(parseQuantity('Tomatoes (chopped)')).toEqual({ base: 'Tomatoes (chopped)', terms: null });
  });

  it('returns a plain name unchanged', () => {
    expect(parseQuantity('Onions')).toEqual({ base: 'Onions', terms: null });
  });
});

describe('mergeKey', () => {
  it('matches every quantity form', () => {
    for (const name of ['Onions (300 g)', '2 onions', 'Onions 200 g', ' ONION ']) {
      expect(mergeKey(name)).toBe('onion');
    }
  });

  it('strips plurals', () => {
    expect(mergeKey('onions')).toBe(mergeKey('onion'));
    expect(mergeKey('tomatoes')).toBe(mergeKey('tomato'));
    expect(mergeKey('berries')).toBe(mergeKey('berry'));
    expect(mergeKey('pies')).toBe(mergeKey('pie'));
    expect(mergeKey('cookies')).toBe(mergeKey('cookie'));
    expect(mergeKey('glass')).toBe('glass');
  });

  it('folds unicode and whitespace', () => {
    expect(mergeKey(' Onions (300 g) ')).toBe(mergeKey('onion'));
    expect(mergeKey('Crème fraîche')).toBe(mergeKey('creme fraiche'));
  });

  it('returns "" for a blank name', () => {
    expect(mergeKey('   ')).toBe('');
  });
});

describe('mergeItemNames', () => {
  it('adds the same unit', () => {
    expect(mergeItemNames('Onions (300 g)', 'Onions 200 g')).toBe('Onions (500 g)');
    expect(mergeItemNames('Onions 200 g', 'Onions (300 g)')).toBe('Onions (500 g)');
  });

  it('joins different units', () => {
    expect(mergeItemNames('Flour (1 kg)', 'Flour (500 g)')).toBe('Flour (1 kg + 500 g)');
  });

  it('joins count and weight, existing first', () => {
    expect(mergeItemNames('Onions (300 g)', '2 onions')).toBe('Onions (300 g + 2)');
    expect(mergeItemNames('Onions (300 g + 2)', 'Onions 200 g')).toBe('Onions (500 g + 2)');
  });

  it('keeps the existing name when incoming has no quantity', () => {
    expect(mergeItemNames('Onions (300 g)', 'onions')).toBe('Onions (300 g)');
  });

  it('appends incoming quantity when existing has none', () => {
    expect(mergeItemNames('Onions', '2 onions')).toBe('Onions (2)');
  });

  it('rounds float sums', () => {
    expect(mergeItemNames('Milk (0.1 l)', 'Milk (0.2 l)')).toBe('Milk (0.3 l)');
  });
});

describe('planShoppingListMerge', () => {
  it('ignores checked and deleted items', () => {
    const existing: MergeableShoppingItem[] = [
      { id: 1, name: 'Onions (100 g)', checked: true },
      { id: 2, name: 'Onions (100 g)', deleted: true },
    ];
    const plan = planShoppingListMerge(existing, [{ name: 'Onions (200 g)' }]);
    expect(plan).toEqual({ updates: [], creates: [{ name: 'Onions (200 g)' }], mergedCount: 0 });
  });

  it('merges into the first open existing item', () => {
    const existing: MergeableShoppingItem[] = [
      { id: 1, name: 'Onions (300 g)' },
      { id: 2, name: 'Onions (50 g)' },
    ];
    const plan = planShoppingListMerge(existing, [{ name: 'Onions 200 g' }, { name: '2 onions' }]);
    expect(plan.updates).toEqual([{ id: 1, name: 'Onions (500 g + 2)' }]);
    expect(plan.creates).toEqual([]);
    expect(plan.mergedCount).toBe(2);
  });

  it('merges within one batch and counts correctly', () => {
    const plan = planShoppingListMerge(
      [],
      [{ name: 'Flour (500 g)' }, { name: 'Eggs 6' }, { name: 'Flour (250 g)' }, { name: ' ' }],
    );
    expect(plan.creates).toEqual([{ name: 'Flour (750 g)' }, { name: 'Eggs 6' }, { name: ' ' }]);
    expect(plan.mergedCount).toBe(1);
    expect(plan.updates).toEqual([]);
  });

  it('omits updates whose name did not change', () => {
    const plan = planShoppingListMerge([{ id: 1, name: 'Onions (300 g)' }], [{ name: 'onions' }]);
    expect(plan).toEqual({ updates: [], creates: [], mergedCount: 1 });
  });

  it('does not mutate inputs', () => {
    const existing = [{ id: 1, name: 'Onions (300 g)' }];
    const incoming = [{ name: 'Flour (1 kg)' }, { name: 'Flour (1 kg)' }, { name: 'Onions 2' }];
    const before = JSON.stringify({ existing, incoming });
    const plan = planShoppingListMerge(existing, incoming);
    expect(JSON.stringify({ existing, incoming })).toBe(before);
    expect(plan.creates[0]).not.toBe(incoming[0]);
  });

  it('adds a separate item when the merged name would be too long for the column', () => {
    const base = 'x'.repeat(SHOPPING_ITEM_NAME_MAX_LENGTH - 10);
    const existing = [{ id: 1, name: `${base} (1 g)` }];
    const plan = planShoppingListMerge(existing, [{ name: `${base} 2 tbsp` }, { name: `${base} 3 tsp` }]);
    expect(plan.updates).toEqual([]);
    expect(plan.mergedCount).toBe(0);
    expect(plan.creates.map((item) => item.name)).toEqual([`${base} 2 tbsp`, `${base} 3 tsp`]);
  });
});
