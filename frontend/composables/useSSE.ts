import { useAuthStore } from '~/stores/auth';
import { useMealDiaryStore } from '~/stores/mealDiary';
import { useShoppingListStore } from '~/stores/shoppingList';
import { useUserStore } from '~/stores/user';

/**
 * Composable for managing Server-Sent Events (SSE) connection
 * Handles setup, event handlers, and cleanup for real-time updates
 */
export const useSSE = () => {
  const authStore = useAuthStore();
  const mealDiaryStore = useMealDiaryStore();
  const shoppingListStore = useShoppingListStore();
  const userStore = useUserStore();
  const { $sse } = useNuxtApp();
  const router = useRouter();

  let sseConnection: { close: () => void } | null = null;

  /**
   * Setup SSE connection with all event handlers
   */
  const setupSSEConnection = async (familyGroupId: number) => {
    // Initialize stores
    await mealDiaryStore.hydrateFromStorage();
    await shoppingListStore.fetchShoppingList();

    // Setup global SSE connection for meal diary and shopping list
    if (!sseConnection) {
      sseConnection = $sse.setup(familyGroupId, {
        // Shopping list item events
        'add-item': (data) => {
          // Ignore events triggered by the current user
          const actorId = data.actorUserId ?? data.item?.created_by;
          if (actorId === authStore.user?.id) return;

          if (!shoppingListStore.shoppingList || !data.item) {
            return;
          }

          const existingIndex = shoppingListStore.shoppingList.items.findIndex(
            item => item.id === data.item.id
          );

          if (existingIndex === -1) {
            shoppingListStore.shoppingList.items.push(data.item);
          } else {
            shoppingListStore.shoppingList.items[existingIndex] = data.item;
          }

          shoppingListStore.saveToLocalStorage();
        },
        'delete-item': (data) => {
          // Ignore events triggered by the current user
          const actorId = data.actorUserId ?? data.item?.created_by;
          if (actorId === authStore.user?.id) return;

          if (!shoppingListStore.shoppingList || !data.item?.id) {
            return;
          }

          shoppingListStore.shoppingList.items = shoppingListStore.shoppingList.items.filter(
            item => item.id !== data.item.id
          );
          shoppingListStore.saveToLocalStorage();
        },
        'check-item': (data) => {
          // Ignore events triggered by the current user to avoid clobbering local state
          if (data.actorUserId != null && data.actorUserId === authStore.user?.id) return;

          if (!shoppingListStore.shoppingList || !data.item?.id) {
            return;
          }

          const index = shoppingListStore.shoppingList.items.findIndex(
            item => item.id === data.item.id
          );

          if (index !== -1) {
            shoppingListStore.shoppingList.items[index] = {
              ...shoppingListStore.shoppingList.items[index],
              checked: true
            };
            shoppingListStore.saveToLocalStorage();
          }
        },
        'uncheck-item': (data) => {
          // Ignore events triggered by the current user to avoid clobbering local state
          if (data.actorUserId != null && data.actorUserId === authStore.user?.id) return;

          if (!shoppingListStore.shoppingList || !data.item?.id) {
            return;
          }

          const index = shoppingListStore.shoppingList.items.findIndex(
            item => item.id === data.item.id
          );

          if (index !== -1) {
            shoppingListStore.shoppingList.items[index] = {
              ...shoppingListStore.shoppingList.items[index],
              checked: false
            };
            shoppingListStore.saveToLocalStorage();
          }
        },
        'move-item': (data) => {
          // Ignore events triggered by the current user to avoid clobbering an in-flight local drag
          if (data.actorUserId != null && data.actorUserId === authStore.user?.id) return;

          if (!shoppingListStore.shoppingList || !data.item?.id) {
            return;
          }

          const index = shoppingListStore.shoppingList.items.findIndex(
            item => item.id === data.item.id
          );

          if (index !== -1) {
            shoppingListStore.shoppingList.items[index] = {
              ...shoppingListStore.shoppingList.items[index],
              category: data.item.category,
              position: data.item.position
            };
            shoppingListStore.saveToLocalStorage();
          }
        },
        'rename-item': (data) => {
          // Another member's recipe add merged into this item ("Onions (300 g)" → "Onions (500 g)")
          if (data.actorUserId != null && data.actorUserId === authStore.user?.id) return;

          if (!shoppingListStore.shoppingList || !data.item?.id) {
            return;
          }

          const index = shoppingListStore.shoppingList.items.findIndex(
            item => item.id === data.item.id
          );

          if (index !== -1) {
            shoppingListStore.shoppingList.items[index] = {
              ...shoppingListStore.shoppingList.items[index],
              name: data.item.name
            };
            shoppingListStore.saveToLocalStorage();
          }
        },

        // Meal diary events
        'update-daily-meal': (data) => mealDiaryStore.handleDailyMealUpdate(data.dailyMeal),
        'meal-slots-updated': () => {
          void mealDiaryStore.fetchWeeklyMeals(mealDiaryStore.currentWeekStart || undefined);
        },
        'initial': (data) => {
          if (data.mealDiary) {
            mealDiaryStore.updateMealsFromEvents(data.mealDiary);
          }
        },
        'ping': (data) => {
          // Keep connection alive
        }
      });
    }
  };

  /**
   * Close SSE connection
   */
  const closeSSEConnection = () => {
    if (sseConnection) {
      $sse.close();
      sseConnection = null;
    }
  };

  /**
   * Initialize SSE connection when user is authenticated
   */
  const initializeSSE = () => {
    watch(() => authStore.isAuthenticated, async (isAuthenticated) => {
      if (isAuthenticated) {
        const currentRoute = router.currentRoute.value;
        
        // Don't initialize stores on registration pages
        if (currentRoute.path?.startsWith('/registration')) {
          return;
        }
        
        // Check auth store first - if user doesn't have family_group_id, don't initialize
        if (!authStore.user?.family_group_id) {
          return;
        }
        
        // Ensure user data is loaded
        if (!userStore.user) {
          await userStore.loadFromStorage();
          if (!userStore.user) {
            await userStore.fetchUser();
          }
        }
        
        // Double-check user store has family_group_id (should match auth store)
        if (!userStore.user?.family_group_id) {
          return;
        }
        
        // Setup SSE connection if user has a family group
        if (userStore.user?.family_group_id) {
          await setupSSEConnection(userStore.user.family_group_id);
        }
      } else {
        closeSSEConnection();
      }
    }, { immediate: true });
  };

  /**
   * Cleanup SSE connection on unmount
   */
  const cleanupSSE = () => {
    onUnmounted(() => {
      closeSSEConnection();
    });
  };

  return {
    initializeSSE,
    cleanupSSE,
    closeSSEConnection
  };
};

