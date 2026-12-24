// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Auth Session Zustand Store
// ───────────────────────────────────────────────────────────

import { create } from 'zustand';
import {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  refreshAccessToken,
  UNAUTHORIZED_EVENT,
} from '@/lib/api/api-client';
import { loginApi, logoutApi, registerApi } from '@/lib/api/auth-client';
import {
  fetchUserProfile,
  updateUserProfile,
  type UserProfileDTO,
} from '@/lib/api/conversations-client';
import {
  fetchMySubscription,
  fetchUserPreferences,
  type AssistantPreferencesDTO,
  type EffectiveSubscriptionDTO,
} from '@/lib/api/day11-client';
import { disconnectWorkspaceSocket } from '@/lib/ws/socket-client';

export interface AuthState {
  user: UserProfileDTO | null;
  preferences: AssistantPreferencesDTO | null;
  subscription: EffectiveSubscriptionDTO | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  initialized: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshDay11State: () => Promise<void>;
  setPreferences: (prefs: AssistantPreferencesDTO) => void;
  setSubscription: (sub: EffectiveSubscriptionDTO) => void;
  updateProfile: (data: { name?: string; avatarUrl?: string; systemPrompt?: string }) => Promise<void>;
  clearError: () => void;
}

let initializePromise: Promise<void> | null = null;
let listenerAttached = false;

export const useAuthStore = create<AuthState>()((set, get) => {
  if (typeof window !== 'undefined' && !listenerAttached) {
    listenerAttached = true;
    window.addEventListener(UNAUTHORIZED_EVENT, () => {
      disconnectWorkspaceSocket();
      set({
        user: null,
        preferences: null,
        subscription: null,
        isAuthenticated: false,
        isLoading: false,
        initialized: true,
      });
    });
  }

  return {
    user: null,
    preferences: null,
    subscription: null,
    isAuthenticated: false,
    isLoading: false,
    initialized: false,
    error: null,

    initialize: async () => {
      if (get().initialized) return;
      if (initializePromise) return initializePromise;

      initializePromise = (async () => {
        set({ isLoading: true, error: null });
        try {
          let token = getAccessToken();
          if (!token && getRefreshToken()) {
            token = await refreshAccessToken();
          }
          if (!token) {
            set({
              user: null,
              preferences: null,
              subscription: null,
              isAuthenticated: false,
              isLoading: false,
              initialized: true,
            });
            return;
          }

          const [profile, preferences, subscription] = await Promise.all([
            fetchUserProfile(),
            fetchUserPreferences().catch(() => null),
            fetchMySubscription().catch(() => null),
          ]);
          set({
            user: profile,
            preferences,
            subscription,
            isAuthenticated: true,
            isLoading: false,
            initialized: true,
          });
        } catch {
          clearAuthTokens();
          set({
            user: null,
            preferences: null,
            subscription: null,
            isAuthenticated: false,
            isLoading: false,
            initialized: true,
          });
        } finally {
          initializePromise = null;
        }
      })();

      return initializePromise;
    },

    login: async (email, password, rememberMe = true) => {
      set({ isLoading: true, error: null });
      try {
        await loginApi({ email, password, rememberMe });
        const [profile, preferences, subscription] = await Promise.all([
          fetchUserProfile(),
          fetchUserPreferences().catch(() => null),
          fetchMySubscription().catch(() => null),
        ]);
        set({
          user: profile,
          preferences,
          subscription,
          isAuthenticated: true,
          isLoading: false,
          initialized: true,
        });
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Unable to sign in';
        set({ isLoading: false, error: message });
        throw err;
      }
    },

    register: async (name, email, password) => {
      set({ isLoading: true, error: null });
      try {
        await registerApi({ name, email, password });
        const [profile, preferences, subscription] = await Promise.all([
          fetchUserProfile(),
          fetchUserPreferences().catch(() => null),
          fetchMySubscription().catch(() => null),
        ]);
        set({
          user: profile,
          preferences,
          subscription,
          isAuthenticated: true,
          isLoading: false,
          initialized: true,
        });
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Unable to register account';
        set({ isLoading: false, error: message });
        throw err;
      }
    },

    logout: async () => {
      set({ isLoading: true });
      await logoutApi();
      disconnectWorkspaceSocket();
      set({
        user: null,
        preferences: null,
        subscription: null,
        isAuthenticated: false,
        isLoading: false,
        initialized: true,
        error: null,
      });
    },

    refreshProfile: async () => {
      if (!getAccessToken()) return;
      const [profile, preferences, subscription] = await Promise.all([
        fetchUserProfile(),
        fetchUserPreferences().catch(() => null),
        fetchMySubscription().catch(() => null),
      ]);
      set({ user: profile, preferences, subscription, isAuthenticated: true });
    },

    refreshDay11State: async () => {
      if (!getAccessToken()) return;
      const [preferences, subscription] = await Promise.all([
        fetchUserPreferences().catch(() => null),
        fetchMySubscription().catch(() => null),
      ]);
      set({
        ...(preferences ? { preferences } : {}),
        ...(subscription ? { subscription } : {}),
      });
    },

    setPreferences: (preferences) => set({ preferences }),
    setSubscription: (subscription) => set({ subscription }),

    updateProfile: async (data) => {
      const updated = await updateUserProfile(data);
      set({ user: updated });
    },

    clearError: () => set({ error: null }),
  };
});

export default useAuthStore;
