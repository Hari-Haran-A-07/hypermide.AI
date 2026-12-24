// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Workspace Conversations, Notifications & Capabilities Store
// ───────────────────────────────────────────────────────────

import { create } from 'zustand';
import type { Conversation } from '@/lib/mock-data';
import {
  listConversations,
  createConversation,
  updateConversation,
  deleteConversation,
  fetchUserNotifications,
  mapConversationToUI,
  type UserNotificationDTO,
} from '@/lib/api/conversations-client';
import {
  fetchBackendModels,
  fetchBackendProviders,
  type BackendModelCapabilityDTO,
  type BackendProviderStatusDTO,
} from '@/lib/api/chat-client';

export interface ConversationsState {
  conversations: Conversation[];
  notifications: UserNotificationDTO[];
  dismissedNotificationIds: string[];
  backendModels: BackendModelCapabilityDTO[];
  backendProviders: BackendProviderStatusDTO[];
  isLoading: boolean;
  hasLoaded: boolean;
  error: string | null;

  loadWorkspaceData: (force?: boolean) => Promise<void>;
  refreshConversations: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  createNewConversation: (payload?: {
    title?: string;
    model?: string;
    languageOverride?: string | null;
  }) => Promise<Conversation>;
  renameConversation: (id: string, title: string) => Promise<void>;
  removeConversation: (id: string) => Promise<void>;
  upsertConversation: (conv: Conversation) => void;
  markNotificationsRead: () => void;
  reset: () => void;
}

export const useConversationsStore = create<ConversationsState>()((set, get) => ({
  conversations: [],
  notifications: [],
  dismissedNotificationIds: [],
  backendModels: [],
  backendProviders: [],
  isLoading: false,
  hasLoaded: false,
  error: null,

  loadWorkspaceData: async (force = false) => {
    if (get().isLoading || (!force && get().hasLoaded)) return;
    set({ isLoading: true, error: null });
    try {
      const [convRes, notifRes, modelsRes, providersRes] = await Promise.allSettled([
        listConversations({ limit: 50 }),
        fetchUserNotifications(15),
        fetchBackendModels(),
        fetchBackendProviders(),
      ]);

      set({
        conversations:
          convRes.status === 'fulfilled'
            ? convRes.value.conversations.map(mapConversationToUI)
            : get().conversations,
        notifications:
          notifRes.status === 'fulfilled' ? notifRes.value : get().notifications,
        backendModels:
          modelsRes.status === 'fulfilled' ? modelsRes.value : get().backendModels,
        backendProviders:
          providersRes.status === 'fulfilled' ? providersRes.value : get().backendProviders,
        isLoading: false,
        hasLoaded: true,
      });
    } catch (err: unknown) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to load workspace data',
      });
    }
  },

  refreshConversations: async () => {
    const convRes = await listConversations({ limit: 50 });
    set({
      conversations: convRes.conversations.map(mapConversationToUI),
      hasLoaded: true,
    });
  },

  refreshNotifications: async () => {
    const notifs = await fetchUserNotifications(15);
    set({ notifications: notifs });
  },

  createNewConversation: async (payload) => {
    const created = await createConversation(payload);
    const mapped = mapConversationToUI(created);
    set((state) => ({
      conversations: [mapped, ...state.conversations.filter((c) => c.id !== mapped.id)],
    }));
    return mapped;
  },

  renameConversation: async (id, title) => {
    const updated = await updateConversation(id, { title });
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id ? { ...c, title: updated.title, updatedAt: updated.updatedAt } : c,
      ),
    }));
  },

  removeConversation: async (id) => {
    await deleteConversation(id);
    set((state) => ({
      conversations: state.conversations.filter((c) => c.id !== id),
    }));
  },

  upsertConversation: (conv) => {
    set((state) => {
      const exists = state.conversations.some((c) => c.id === conv.id);
      if (exists) {
        return {
          conversations: state.conversations.map((c) => (c.id === conv.id ? conv : c)),
        };
      }
      return { conversations: [conv, ...state.conversations] };
    });
  },

  markNotificationsRead: () => {
    set((state) => ({
      dismissedNotificationIds: Array.from(
        new Set([
          ...state.dismissedNotificationIds,
          ...state.notifications.map((n) => n.id),
        ]),
      ),
    }));
  },

  reset: () =>
    set({
      conversations: [],
      notifications: [],
      dismissedNotificationIds: [],
      backendModels: [],
      backendProviders: [],
      isLoading: false,
      hasLoaded: false,
      error: null,
    }),
}));
