// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Agents API Client
// ───────────────────────────────────────────────────────────

import { apiFetch } from './api-client';

// ── Types ───────────────────────────────────────────────────

export interface AgentDescriptorDTO {
  type: string;
  name: string;
  description: string;
  capabilities: { name: string; description: string }[];
  supportedModels: string[];
  defaultModel: string;
  riskTier: number;
  permissions: string[];
}

export interface AgentStatsDTO {
  total: number;
  active: number;
  completed: number;
  failed: number;
  idle: number;
  cancelled: number;
  awaitingApproval?: number;
  registeredAgents: number;
}

export interface AgentTaskDTO {
  id: string;
  userId: string;
  agentType: string;
  goal: string;
  status: string;
  riskTier: number;
  requiresApproval: boolean;
  result?: Record<string, unknown>;
  errorMessage?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  subTasks?: { id: string; agentType: string; status: string }[];
}

export interface TaskListResponse {
  tasks: AgentTaskDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface OrchestrationEventDTO {
  id: string;
  type: string;
  taskId: string;
  agentType?: string;
  message: string;
  timestamp: string;
}

// ── API Functions ───────────────────────────────────────────

export async function fetchAgentTypes(signal?: AbortSignal): Promise<AgentDescriptorDTO[]> {
  return apiFetch<AgentDescriptorDTO[]>('/agents', { signal });
}

export async function fetchAgentStats(signal?: AbortSignal): Promise<AgentStatsDTO> {
  return apiFetch<AgentStatsDTO>('/agents/stats', { signal });
}

export async function fetchAgentTasks(params?: {
  status?: string;
  agentType?: string;
  page?: number;
  limit?: number;
}, signal?: AbortSignal): Promise<TaskListResponse> {
  const search = new URLSearchParams();
  if (params?.status) search.set('status', params.status);
  if (params?.agentType) search.set('agentType', params.agentType);
  if (params?.page) search.set('page', String(params.page));
  if (params?.limit) search.set('limit', String(params.limit));
  const qs = search.toString();
  return apiFetch<TaskListResponse>(`/agents/tasks${qs ? `?${qs}` : ''}`, { signal });
}

export async function fetchTaskDetail(taskId: string): Promise<AgentTaskDTO & { executionLogs: unknown[] }> {
  return apiFetch(`/agents/tasks/${taskId}`);
}

export async function createAgentTask(data: {
  agentType: string;
  goal: string;
  context?: string;
  priority?: string;
}): Promise<{ taskId: string; message: string }> {
  return apiFetch('/agents/tasks', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function approveTask(taskId: string): Promise<{ message: string }> {
  return apiFetch(`/agents/tasks/${taskId}/approve`, { method: 'POST' });
}

export async function cancelTask(taskId: string): Promise<{ message: string }> {
  return apiFetch(`/agents/tasks/${taskId}/cancel`, { method: 'POST' });
}

export async function fetchActivityFeed(limit = 50, signal?: AbortSignal): Promise<OrchestrationEventDTO[]> {
  return apiFetch<OrchestrationEventDTO[]>(`/agents/activity?limit=${limit}`, { signal });
}
