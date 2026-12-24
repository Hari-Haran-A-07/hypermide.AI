// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Conversations, Messages, Users & Usage Client
// ───────────────────────────────────────────────────────────

import { apiFetch } from './api-client';
import type { Conversation, ChatMessage } from '@/lib/mock-data';
import { getModelByApiId, DEFAULT_MODEL_ID } from '@/lib/models';

export interface UserProfileDTO {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  byokEnabled?: boolean;
  systemPrompt?: string | null;
  createdAt: string;
  lastLoginAt?: string | null;
  subscription?: {
    tier: string;
    monthlyTokenBudget: number;
  };
}

export interface UserNotificationDTO {
  id: string;
  type: 'agent' | 'approval' | 'warning';
  title: string;
  description: string;
  timestamp: string;
  taskId: string;
  status: string;
}

export interface BackendMessageDTO {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL';
  content: string;
  model?: string | null;
  provider?: string | null;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  latencyMs?: number | null;
  finishReason?: string | null;
  createdAt: string;
}

export interface BackendConversationDTO {
  id: string;
  userId: string;
  title: string;
  model: string;
  provider: string;
  systemPrompt?: string | null;
  isPinned: boolean;
  isArchived: boolean;
  metadata?: { languageOverride?: string | null } | null;
  createdAt: string;
  updatedAt: string;
  messages?: BackendMessageDTO[];
  _count?: { messages: number };
}

export interface UsageSummaryDTO {
  periodDays: number;
  totalCost: number;
  totalTokens: number;
  byProvider: Record<
    string,
    { tokens: number; costUsd: number; requests: number }
  >;
  records: {
    id: string;
    provider: string;
    model: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: string | number;
    createdAt: string;
  }[];
}

export function mapMessageToUI(msg: BackendMessageDTO): ChatMessage {
  const modelMatch = msg.model ? getModelByApiId(msg.model) : undefined;
  const totalTokens =
    msg.totalTokens ?? ((msg.promptTokens ?? 0) + (msg.completionTokens ?? 0));
  return {
    id: msg.id,
    role:
      msg.role === 'ASSISTANT'
        ? 'assistant'
        : msg.role === 'SYSTEM'
          ? 'system'
          : 'user',
    content: msg.content,
    createdAt: msg.createdAt,
    modelId: modelMatch?.id ?? msg.model ?? undefined,
    status: 'sent',
    latencyMs: msg.latencyMs ?? undefined,
    usage:
      totalTokens > 0
        ? {
            promptTokens: msg.promptTokens ?? 0,
            completionTokens: msg.completionTokens ?? 0,
            totalTokens,
          }
        : undefined,
  };
}

export function mapConversationToUI(conv: BackendConversationDTO): Conversation {
  const modelMatch = getModelByApiId(conv.model);
  const mappedMessages = (conv.messages ?? []).map(mapMessageToUI);
  const lastContent = mappedMessages[mappedMessages.length - 1]?.content;

  return {
    id: conv.id,
    title: conv.title,
    modelId: modelMatch?.id ?? DEFAULT_MODEL_ID,
    updatedAt: conv.updatedAt,
    createdAt: conv.createdAt,
    isPinned: conv.isPinned,
    messages: mappedMessages,
    snippet: lastContent ? lastContent.slice(0, 100) : undefined,
  };
}

export async function fetchUserProfile(signal?: AbortSignal): Promise<UserProfileDTO> {
  return apiFetch<UserProfileDTO>('/users/me', { signal });
}

export async function updateUserProfile(
  data: { name?: string; avatarUrl?: string; systemPrompt?: string },
): Promise<UserProfileDTO> {
  return apiFetch<UserProfileDTO>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function fetchUserNotifications(
  limit = 15,
  signal?: AbortSignal,
): Promise<UserNotificationDTO[]> {
  return apiFetch<UserNotificationDTO[]>(`/users/me/notifications?limit=${limit}`, {
    signal,
  });
}

export async function fetchUsageSummary(
  days = 30,
  signal?: AbortSignal,
): Promise<UsageSummaryDTO> {
  return apiFetch<UsageSummaryDTO>(`/usage/summary?days=${days}`, { signal });
}

export async function listConversations(
  params?: { page?: number; limit?: number; search?: string; archived?: boolean },
  signal?: AbortSignal,
): Promise<{ conversations: BackendConversationDTO[]; total: number; page: number; limit: number }> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.search) qs.set('search', params.search);
  if (params?.archived !== undefined) qs.set('archived', String(params.archived));
  const query = qs.toString();
  return apiFetch(`/conversations${query ? `?${query}` : ''}`, { signal });
}

export async function createConversation(payload?: {
  title?: string;
  model?: string;
  provider?: string;
  systemPrompt?: string;
  languageOverride?: string | null;
}): Promise<BackendConversationDTO> {
  return apiFetch<BackendConversationDTO>('/conversations', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export async function getConversation(
  id: string,
  signal?: AbortSignal,
): Promise<BackendConversationDTO> {
  return apiFetch<BackendConversationDTO>(`/conversations/${id}`, { signal });
}

export async function updateConversation(
  id: string,
  payload: {
    title?: string;
    isPinned?: boolean;
    isArchived?: boolean;
    model?: string;
    languageOverride?: string | null;
  },
): Promise<BackendConversationDTO> {
  return apiFetch<BackendConversationDTO>(`/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteConversation(id: string): Promise<void> {
  return apiFetch<void>(`/conversations/${id}`, { method: 'DELETE' });
}

export async function listMessages(
  conversationId: string,
  signal?: AbortSignal,
): Promise<BackendMessageDTO[]> {
  return apiFetch<BackendMessageDTO[]>(`/conversations/${conversationId}/messages`, {
    signal,
  });
}

export async function createMessage(
  conversationId: string,
  payload: { role: 'USER' | 'ASSISTANT' | 'SYSTEM'; content: string; model?: string },
): Promise<BackendMessageDTO> {
  return apiFetch<BackendMessageDTO>(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
