// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 10: Knowledge, Document Intelligence & Capabilities Client
// ───────────────────────────────────────────────────────────

import {
  API_BASE,
  apiFetch,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  refreshAccessToken,
  UNAUTHORIZED_EVENT,
} from './api-client';

export interface UploadedFileItem {
  id: string;
  userId: string;
  filename: string;
  mimeType: string;
  fileType: string;
  sizeBytes: number;
  checksum: string | null;
  isProcessed: boolean;
  pageCount: number | null;
  extractedTextPreview: string | null;
  metadata: Record<string, unknown>;
  chunkCount?: number;
  createdAt: string;
}

export interface DocumentChunkItem {
  id: string;
  chunkIndex: number;
  chunkText: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DocumentDetailItem extends UploadedFileItem {
  extractedText: string;
  chunks: DocumentChunkItem[];
}

export interface DocumentAskCitation {
  chunkId: string;
  chunkIndex: number;
  sectionTitle?: string;
  pageNumber?: number;
  score: number;
  excerpt: string;
}

export interface DocumentAskResponse {
  fileId: string;
  filename: string;
  question: string;
  answer: string;
  synthesisMode: 'ai_grounded' | 'extractive_only_no_llm_key' | 'insufficient_document_text';
  modelUsed: string | null;
  providerUsed: string | null;
  citations: DocumentAskCitation[];
}

export type KnowledgeSourceType = 'memory' | 'document' | 'research' | 'conversation';

export interface KnowledgeSearchResult {
  id: string;
  sourceType: KnowledgeSourceType;
  sourceId: string;
  title: string;
  snippet: string;
  score: number;
  lexicalScore: number;
  semanticScore: number;
  recencyScore: number;
  chunkIndex?: number;
  sectionTitle?: string;
  pageNumber?: number;
  embeddingModel?: string;
  isTestVector?: boolean;
  injectionFlagged: boolean;
  createdAt?: string;
}

export interface EmbeddingSpaceInfo {
  embeddingModel: string;
  embeddingProvider: string;
  embeddingDimension: number;
  embeddingVersion: string;
  isTestVector: boolean;
}

export interface KnowledgeSourcesSummary {
  sources: {
    memory: { count: number; enabled: boolean };
    document: { count: number; chunkCount: number; enabled: boolean };
    research: { count: number; enabled: boolean };
    conversation: { count: number; enabled: boolean };
  };
  activeEmbeddingSpace: EmbeddingSpaceInfo;
}

export interface ModalityCapability {
  modality: string;
  title: string;
  status: 'VERIFIED' | 'AVAILABLE' | 'CONFIGURED' | 'UNAVAILABLE' | 'BLOCKED';
  details: string;
  supportedFormats?: string[];
  providers?: string[];
  limitationReason?: string;
}

export interface ModalitiesResponse {
  generatedAt: string;
  capabilities: ModalityCapability[];
}

export interface ObservabilitySnapshot {
  requestId: string | null;
  generatedAt: string;
  usage: {
    periodDays: number;
    totalTokens: number;
    totalCostUsd: number;
    classification: {
      actualProviderUsageCount: number;
      estimatedCostCount: number;
      unknownUsageCount: number;
      pricingNote: string;
    };
    byProvider: Record<string, { tokens: number; costUsd: number; requests: number }>;
  };
  agentTasks: Record<string, number>;
  documents: {
    totalFiles: number;
    totalChunks: number;
  };
  recentAuditEvents: Array<{
    id: string;
    action: string;
    resource: string;
    outcome: string;
    timestamp: string;
  }>;
}

export async function uploadDocument(
  file: File,
  signal?: AbortSignal,
): Promise<{ deduplicated: boolean; file: UploadedFileItem }> {
  const sendUpload = (tokenOverride?: string) => {
    const formData = new FormData();
    formData.append('file', file);
    const token = tokenOverride ?? getAccessToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return fetch(`${API_BASE}/api/v1/files/upload`, {
      method: 'POST',
      headers,
      body: formData,
      signal,
    });
  };

  let res = await sendUpload();
  if (res.status === 401 && getRefreshToken()) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      res = await sendUpload(nextToken);
    } else {
      clearAuthTokens();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
      }
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      typeof errBody?.message === 'string'
        ? errBody.message
        : Array.isArray(errBody?.message)
          ? errBody.message.join(', ')
          : `Upload failed with status ${res.status}`;
    throw new Error(msg);
  }

  return res.json();
}

export async function listFiles(signal?: AbortSignal): Promise<UploadedFileItem[]> {
  return apiFetch<UploadedFileItem[]>('/files', { signal });
}

export async function getFileDetail(
  fileId: string,
  signal?: AbortSignal,
): Promise<DocumentDetailItem> {
  return apiFetch<DocumentDetailItem>(`/files/${encodeURIComponent(fileId)}`, { signal });
}

export async function askDocument(
  fileId: string,
  question: string,
  opts?: { model?: string; budget?: 'economy' | 'balanced' | 'quality'; limit?: number },
  signal?: AbortSignal,
): Promise<DocumentAskResponse> {
  return apiFetch<DocumentAskResponse>(`/files/${encodeURIComponent(fileId)}/ask`, {
    method: 'POST',
    signal,
    body: JSON.stringify({ question, ...opts }),
  });
}

export async function reindexFile(fileId: string): Promise<{ fileId: string; chunkCount: number }> {
  return apiFetch(`/files/${encodeURIComponent(fileId)}/reindex`, { method: 'POST' });
}

export async function deleteFile(fileId: string): Promise<{ deleted: boolean; fileId: string }> {
  return apiFetch(`/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
}

export async function searchUnifiedKnowledge(
  payload: {
    query: string;
    sources?: KnowledgeSourceType[];
    fileIds?: string[];
    limit?: number;
    minScore?: number;
  },
  signal?: AbortSignal,
): Promise<{
  query: string;
  total: number;
  embeddingSpace: EmbeddingSpaceInfo | null;
  results: KnowledgeSearchResult[];
}> {
  return apiFetch('/knowledge/search', {
    method: 'POST',
    signal,
    body: JSON.stringify(payload),
  });
}

export async function getKnowledgeSources(
  signal?: AbortSignal,
): Promise<KnowledgeSourcesSummary> {
  return apiFetch<KnowledgeSourcesSummary>('/knowledge/sources', { signal });
}

export async function fetchModalities(signal?: AbortSignal): Promise<ModalitiesResponse> {
  return apiFetch<ModalitiesResponse>('/capabilities/modalities', { signal });
}

export async function fetchObservability(
  signal?: AbortSignal,
): Promise<ObservabilitySnapshot> {
  return apiFetch<ObservabilitySnapshot>('/usage/observability', { signal });
}
