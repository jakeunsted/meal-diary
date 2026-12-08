import { beforeEach, describe, expect, it, vi } from 'vitest';

const clearRegisterCode = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

vi.mock('@/lib/auth/registerStorage', () => ({
  clearRegisterCode,
}));

vi.mock('@/lib/analytics/posthog', () => ({
  identifyUser: vi.fn(),
  resetAnalytics: vi.fn(),
  setAnalyticsFamilyGroup: vi.fn(),
}));

vi.mock('@/lib/api/client', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('@/lib/api/queryClient', () => ({
  queryClient: { clear: vi.fn() },
}));

vi.mock('@/lib/billing/purchases', () => ({
  logOutPurchases: vi.fn(),
}));

vi.mock('@/lib/diary/mealDiaryPendingQueue', () => ({
  clearAllMealDiaryPendingQueues: vi.fn(),
}));

vi.mock('@/lib/diary/mealDiarySync', () => ({
  flushMealDiaryPending: vi.fn(),
  resetMealDiarySyncState: vi.fn(),
}));

vi.mock('@/lib/diary/mealDiaryStorage', () => ({
  clearMealDiaryCache: vi.fn(),
}));

vi.mock('@/lib/shopping-list/shoppingListPendingQueue', () => ({
  clearPendingQueue: vi.fn(),
}));

vi.mock('@/lib/shopping-list/shoppingListStorage', () => ({
  clearShoppingListCache: vi.fn(),
}));

vi.mock('@/lib/auth/tokenStorage', () => ({
  clearAuthState: vi.fn(),
  getAuthState: vi.fn(),
  getAccessToken: vi.fn(),
  getRefreshToken: vi.fn(),
  setAuthState: vi.fn(),
}));

import { setAnalyticsFamilyGroup } from '@/lib/analytics/posthog';
import { useAuthStore } from '@/lib/auth/authStore';
import type { User } from '@/types/api';

describe('clearSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deletes a stored family invite code', async () => {
    await useAuthStore.getState().clearSession();
    expect(clearRegisterCode).toHaveBeenCalledOnce();
  });
});

describe('analytics family group', () => {
  it('follows the user when they join or switch family group', () => {
    const user = { id: 1, email: 'a@example.com' } as User;
    useAuthStore.getState().setUser({ ...user, family_group_id: 7 });
    useAuthStore.getState().setUser({ ...user, family_group_id: 7, first_name: 'Sam' });
    useAuthStore.getState().setUser({ ...user, family_group_id: 9 });
    expect(vi.mocked(setAnalyticsFamilyGroup).mock.calls).toEqual([[7], [9]]);
  });
});
