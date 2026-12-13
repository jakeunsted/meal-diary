import { defineStore } from 'pinia';
import type { User } from '~/types/User'
import { useAuthStore } from '~/stores/auth';
import { browserStorage } from '~/utils/browserStorage';
import { useApi } from '~/composables/useApi';

interface UserState {
  user: User | null;
  isLoading: boolean;
  error: string | null;
  lastFetchTime: number | null;
}

export const useUserStore = defineStore('user', {
  state: (): UserState => ({
    user: null,
    isLoading: false,
    error: null,
    lastFetchTime: null,
  }),

  getters: {
    getUser: (state) => state.user,
    getFullName: (state) => {
      if (!state.user) return '';
      return `${state.user.first_name || ''} ${state.user.last_name || ''}`.trim() || state.user.username;
    },
    getUsersFamilyGroup: (state) => {
      if (!state.user) return '';
      return state.user.family_group_id;
    },
    isAuthenticated: (state) => !!state.user,
  },

  actions: {
    async fetchUser(forceRefresh = false) {
      try {
        const authStore = useAuthStore();
        if (!authStore.user?.id) {
          throw new Error('No authenticated user found');
        }

        // Check if we have cached data and it's not too old (5 minutes)
        const now = Date.now();
        const cacheAge = this.lastFetchTime ? now - this.lastFetchTime : Infinity;
        const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

        if (!forceRefresh && this.user && cacheAge < CACHE_DURATION) {
          return this.user;
        }
        
        this.isLoading = true;
        this.error = null;
        const { api } = useApi();
        const response = await api<User>(`/api/user/${authStore.user.id}`);
        this.user = response;
        this.lastFetchTime = now;

        if (import.meta.client) {
          browserStorage.set('userData', JSON.stringify({
            user: response,
            lastFetchTime: now
          }));
        }

        return response;
      } catch (err) {
        this.error = err instanceof Error ? err.message : 'Failed to fetch user';
        throw err;
      } finally {
        this.isLoading = false;
      }
    },

    async loadFromStorage() {
      if (import.meta.client) {
        try {
          const value = browserStorage.get('userData');
          if (value) {
            const { user, lastFetchTime } = JSON.parse(value);
            this.user = user;
            this.lastFetchTime = lastFetchTime;
            return true;
          }
        } catch (error) {
          console.error('Failed to load user data from storage:', error);
          browserStorage.remove('userData');
        }
      }
      return false;
    },

    async updateUser(userData: Partial<User>) {
      try {
        const authStore = useAuthStore();
        if (!authStore.user?.id) {
          throw new Error('No authenticated user found');
        }

        this.isLoading = true;
        this.error = null;
        const { api } = useApi();
        const response = await api<User>(`/api/user/${authStore.user.id}`, {
          method: 'PUT',
          body: userData,
        });
        this.user = response;
        this.lastFetchTime = Date.now();

        // Update storage
        if (import.meta.client) {
          browserStorage.set('userData', JSON.stringify({
            user: response,
            lastFetchTime: this.lastFetchTime
          }));
        }

        return response;
      } catch (err) {
        this.error = err instanceof Error ? err.message : 'Failed to update user';
        throw err;
      } finally {
        this.isLoading = false;
      }
    },

    async setAiConsent(allowed: boolean) {
      const { api } = useApi();
      const { ai_consent_at } = await api<{ ai_consent_at: string | null }>('/api/user/me/ai-consent', {
        method: 'PUT',
        body: { allowed },
      });
      if (this.user) {
        this.user = { ...this.user, ai_consent_at };
        if (import.meta.client) {
          browserStorage.set('userData', JSON.stringify({ user: this.user, lastFetchTime: this.lastFetchTime }));
        }
      }
      return ai_consent_at;
    },

    async updateUserAvatar(avatarUrl: string) {
      return this.updateUser({ avatar_url: avatarUrl });
    },

    clearUser() {
      this.user = null;
      this.error = null;
      this.lastFetchTime = null;
      if (import.meta.client) {
        browserStorage.remove('userData');
      }
    },
  },
});
