// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6/7: Deep Research & Memory API Client
// ───────────────────────────────────────────────────────────

import {
  API_BASE,
  apiFetch,
  buildAuthHeaders,
  getRefreshToken,
  refreshAccessToken,
} from './api-client';

// ── Research DTOs ───────────────────────────────────────────

export type ResearchDepth = 'quick' | 'standard' | 'deep';
export type ResearchDomain =
  | 'TECHNOLOGY'
  | 'AI_ML'
  | 'SCIENCE'
  | 'SECURITY'
  | 'BUSINESS'
  | 'FINANCE'
  | 'HEALTHCARE'
  | 'POLICY'
  | 'GENERAL';

export interface ResearchSubtaskDTO {
  id: string;
  description: string;
  agentType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  priority: number;
  dependencies: string[];
  modelUsed?: string;
  durationMs?: number;
  resultSummary?: string;
  error?: string;
}

export interface ResearchPlanDTO {
  id: string;
  query: string;
  resolvedQuery: string;
  domain: ResearchDomain;
  depth: ResearchDepth;
  subtasks: ResearchSubtaskDTO[];
  status: string;
  createdAt: string;
}

export interface ResearchSourceDTO {
  id: string;
  title: string;
  type: 'web' | 'academic' | 'dataset' | 'internal' | 'encyclopedia';
  provider: string;
  url?: string;
  snippet: string;
  reliability: number;
  credibilityTier?: 'high' | 'medium' | 'low';
  accessedAt: string;
  suspiciousContentFlagged?: boolean;
}

export interface ResearchFindingDTO {
  id: string;
  statement: string;
  category: 'fact' | 'claim' | 'analysis' | 'uncertain';
  verified: boolean;
  confidence: number;
  credibilityTier?: 'high' | 'medium' | 'low';
  supportingSourceIds: string[];
  supportingSourceCount?: number;
  agentType: string;
  notes?: string;
}

export interface ResearchContradictionDTO {
  topic: string;
  description: string;
  sourceIds: string[];
  severity: 'low' | 'medium' | 'high';
}

export interface ResearchVerificationSummaryDTO {
  verdict: 'APPROVED' | 'NEEDS_REVISION' | 'PARTIAL_EVIDENCE' | 'UNVERIFIED';
  verifiedFactsCount: number;
  unverifiedClaimsCount: number;
  analysisCount: number;
  contradictionsDetected: number;
  missingEvidenceGaps: string[];
  overallScore: number;
}

export interface ResearchReportDTO {
  id: string;
  title: string;
  query: string;
  domain: ResearchDomain;
  executive_summary: string;
  findings: ResearchFindingDTO[];
  verifiedFacts?: ResearchFindingDTO[];
  assumptions?: ResearchFindingDTO[];
  unresolvedFindings?: ResearchFindingDTO[];
  sources: ResearchSourceDTO[];
  contradictions: ResearchContradictionDTO[];
  verification: ResearchVerificationSummaryDTO;
  methodology: string;
  limitations: string[];
  confidence: number;
  verified: boolean;
  metrics: {
    durationMs: number;
    subtasksTotal: number;
    subtasksCompleted: number;
    subtasksFailed: number;
    sourcesCollected: number;
    modelsUsed: string[];
    totalTokens: number;
    totalCostUsd: number;
  };
  plan: ResearchPlanDTO;
  createdAt: string;
}

export interface ResearchSessionDTO {
  id: string;
  userId: string;
  query: string;
  domain: ResearchDomain;
  depth: ResearchDepth;
  status:
    | 'planning'
    | 'awaiting_approval'
    | 'executing'
    | 'collecting'
    | 'verifying'
    | 'synthesizing'
    | 'completed'
    | 'failed'
    | 'cancelled';
  requiresApproval: boolean;
  approvedAt?: string;
  progressPercent: number;
  currentStage: string;
  activeAgents: string[];
  plan: ResearchPlanDTO;
  report?: ResearchReportDTO;
  errorMessage?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

export interface ResearchHistoryResponseDTO {
  items: ResearchSessionDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ResearchCapabilitiesDTO {
  searchProviders: string[];
  aiProviders: { provider: string; configured: boolean }[];
  models: {
    model: string;
    provider: string;
    configured: boolean;
    supportsStreaming: boolean;
    supportsStructuredOutput: boolean;
    contextWindow: number;
    tier: string;
  }[];
  registeredAgents: {
    type: string;
    name: string;
    riskTier: number;
  }[];
}

export interface ExecutionLogDTO {
  id: string;
  taskId: string;
  stepIndex: number;
  stepType: string;
  toolName?: string;
  thinkingText?: string;
  durationMs?: number;
  createdAt: string;
}

// ── Memory DTOs ─────────────────────────────────────────────

export interface MemoryEntryDTO {
  id: string;
  userId: string;
  type: 'FACT' | 'PREFERENCE' | 'SKILL' | 'CONTEXT' | 'CONVERSATION' | 'RESEARCH';
  scope: 'SHORT_TERM' | 'WORKING' | 'LONG_TERM' | 'PERMANENT';
  content: string;
  source?: string;
  confidence: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  consentGiven?: boolean;
}

export interface MemoryProfileDTO {
  userId: string;
  totalMemories: number;
  byType: Record<string, number>;
  byScope: Record<string, number>;
  oldestMemory?: string;
  newestMemory?: string;
}

// ── Research API Functions ──────────────────────────────────

export async function startResearch(payload: {
  query: string;
  depth?: ResearchDepth;
  domain?: ResearchDomain;
  includeExternalSearch?: boolean;
  requireExternalApproval?: boolean;
  modelBudget?: 'economy' | 'balanced' | 'quality';
  saveToMemory?: boolean;
  consentGiven?: boolean;
  context?: string;
}): Promise<ResearchSessionDTO> {
  return apiFetch<ResearchSessionDTO>('/research', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchResearchHistory(params?: {
  page?: number;
  limit?: number;
  status?: string;
}): Promise<ResearchHistoryResponseDTO> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set('page', String(params.page));
  if (params?.limit) sp.set('limit', String(params.limit));
  if (params?.status) sp.set('status', params.status);
  const qs = sp.toString();
  return apiFetch<ResearchHistoryResponseDTO>(`/research${qs ? `?${qs}` : ''}`);
}

export async function fetchResearchDetail(id: string): Promise<ResearchSessionDTO> {
  return apiFetch<ResearchSessionDTO>(`/research/${id}`);
}

export async function fetchResearchLogs(id: string): Promise<ExecutionLogDTO[]> {
  return apiFetch<ExecutionLogDTO[]>(`/research/${id}/logs`);
}

export async function approveResearch(id: string): Promise<ResearchSessionDTO> {
  return apiFetch<ResearchSessionDTO>(`/research/${id}/approve`, { method: 'POST' });
}

export async function cancelResearch(id: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(`/research/${id}/cancel`, { method: 'POST' });
}

export async function fetchResearchCapabilities(): Promise<ResearchCapabilitiesDTO> {
  return apiFetch<ResearchCapabilitiesDTO>('/research/capabilities');
}

export async function exportResearchReport(
  id: string,
  format: 'markdown' | 'json' = 'markdown',
): Promise<{ content: string; filename: string }> {
  let res = await fetch(`${API_BASE}/api/v1/research/${id}/export?format=${format}`, {
    headers: buildAuthHeaders(),
  });
  if (res.status === 401 && getRefreshToken()) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      res = await fetch(`${API_BASE}/api/v1/research/${id}/export?format=${format}`, {
        headers: { ...buildAuthHeaders(), Authorization: `Bearer ${nextToken}` },
      });
    }
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Export failed (${res.status})`);
  }
  const content = await res.text();
  const ext = format === 'json' ? 'json' : 'md';
  return { content, filename: `hypermind-research-${id.slice(0, 8)}.${ext}` };
}

// ── Memory API Functions ────────────────────────────────────

export async function fetchMemoryProfile(): Promise<MemoryProfileDTO> {
  return apiFetch<MemoryProfileDTO>('/memory/profile');
}

export async function fetchMemorySummary(): Promise<{ summary: string }> {
  return apiFetch<{ summary: string }>('/memory/summary');
}

export async function fetchMemories(params?: {
  type?: string;
  page?: number;
  limit?: number;
}): Promise<{ memories: MemoryEntryDTO[]; total: number }> {
  const sp = new URLSearchParams();
  if (params?.type) sp.set('type', params.type);
  if (params?.page) sp.set('page', String(params.page));
  if (params?.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  return apiFetch<{ memories: MemoryEntryDTO[]; total: number }>(`/memory${qs ? `?${qs}` : ''}`);
}

export async function searchMemories(query: string, limit = 10) {
  return apiFetch<
    { id: string; content: string; type: string; confidence: number; similarity: number }[]
  >(`/memory/search?q=${encodeURIComponent(query)}&limit=${limit}`);
}

export async function createMemory(payload: {
  content: string;
  type?: MemoryEntryDTO['type'];
  scope?: MemoryEntryDTO['scope'];
  consentGiven?: boolean;
}): Promise<{ id: string; message: string }> {
  return apiFetch('/memory', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateMemory(
  id: string,
  payload: { content?: string; type?: MemoryEntryDTO['type'] },
): Promise<{ message: string }> {
  return apiFetch(`/memory/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteMemory(id: string): Promise<{ message: string }> {
  return apiFetch(`/memory/${id}`, { method: 'DELETE' });
}
