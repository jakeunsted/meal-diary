import { describe, expect, it, vi } from 'vitest';

import type { ShoppingList, ShoppingListItem } from '@/types/shoppingList';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: vi.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  addNetworkStateListener: vi.fn(() => ({ remove: () => undefined })),
}));
vi.mock('@/lib/api/client', () => ({ apiFetch: vi.fn(), ApiError: class extends Error {} }));
vi.mock('@/lib/analytics/posthog', () => ({ captureEvent: vi.fn(), captureException: vi.fn() }));

import { applyBulkAddResult, previewShoppingListAdd } from '@/lib/queries/shoppingList';

const item = (id: number | string, name: string, checked = false): ShoppingListItem =>
  ({ id, name, checked, deleted: false, category: 'fruit_veg', position: 0 }) as ShoppingListItem;

const list = (items: ShoppingListItem[]) => ({ id: 1, items }) as unknown as ShoppingList;

describe('previewShoppingListAdd', () => {
  it('plans the same merge the server makes, skipping checked items', () => {
    const plan = previewShoppingListAdd(
      list([item(1, 'Onions (300 g)'), item(2, 'Milk', true)]),
      [{ name: 'Onions 200 g' }, { name: 'Milk 1 l' }]
    );

    expect(plan.updates).toEqual([{ id: 1, name: 'Onions (500 g)' }]);
    expect(plan.creates).toEqual([{ name: 'Milk 1 l' }]);
    expect(plan.mergedCount).toBe(1);
  });
});

describe('applyBulkAddResult', () => {
  it('swaps temp items for created ones and takes the server copy of renamed items', () => {
    const local = [item(1, 'Onions (500 g)'), item('tmp-1', 'Milk 1 l')];
    const server = [item(9, 'Milk 1 l'), item(1, 'Onions (500 g)')];

    const next = applyBulkAddResult(local, server, {
      tempIds: ['tmp-1'],
      renamedIds: ['1'],
      previousItems: [item(1, 'Onions (300 g)')],
    });

    expect(next.map((entry) => [entry.id, entry.name])).toEqual([
      [1, 'Onions (500 g)'],
      [9, 'Milk 1 l'],
    ]);
  });

  it('undoes a preview rename the server did not make', () => {
    const next = applyBulkAddResult([item(1, 'Onions (500 g)')], [item(9, 'Onions 200 g')], {
      tempIds: [],
      renamedIds: ['1'],
      previousItems: [item(1, 'Onions (300 g)')],
    });

    expect(next.map((entry) => entry.name)).toEqual(['Onions (300 g)', 'Onions 200 g']);
  });
});
