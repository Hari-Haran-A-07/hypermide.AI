// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Real AI Chat Streaming & Model Capabilities Client
// ───────────────────────────────────────────────────────────

import {
  API_BASE,
  apiFetch,
  buildAuthHeaders,
  clearAuthTokens,
  getRefreshToken,
  refreshAccessToken,
  UNAUTHORIZED_EVENT,
} from './api-client';

export interface BackendModelCapabilityDTO {
  model: string;
  provider: string;
  configured: boolean;
  supportsStreaming: boolean;
  supportsStructuredOutput: boolean;
  supportsSystemPrompt: boolean;
  supportsVision: boolean;
  contextWindow: number;
  costPer1MInput: number;
  costPer1MOutput: number;
  tier: 'economy' | 'balanced' | 'quality';
}

export interface BackendProviderStatusDTO {
  provider: string;
  configured: boolean;
  healthy?: boolean;
  circuitOpen?: boolean;
  consecutiveFailures?: number;
  successCount?: number;
  failureCount?: number;
  avgLatencyMs?: number;
  lastError?: string;
}

export interface ChatStreamPayload {
  model: string;
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  conversationId?: string;
  temperature?: number;
  maxTokens?: number;
  systemPrompt?: string;
  persistMessages?: boolean;
  budget?: 'economy' | 'balanced' | 'quality';
  preferredProvider?: 'OPENAI' | 'ANTHROPIC' | 'GOOGLE' | 'DEEPSEEK' | 'CUSTOM';
  disableFallback?: boolean;
  enableKnowledge?: boolean;
  fileIds?: string[];
  languageOverride?: string;
}

export interface ChatKnowledgeAttribution {
  sourceType: string;
  sourceId: string;
  title: string;
  excerpt: string;
  score: number;
  chunkIndex?: number;
}

export interface ChatStreamEvent {
  type: 'token' | 'done' | 'error' | 'usage' | 'fallback' | 'routing';
  content?: string;
  model?: string;
  provider?: string;
  conversationId?: string;
  messageId?: string;
  intent?: string;
  routingReason?: string;
  fallbackDisabled?: boolean;
  fallbackUsed?: boolean;
  assistantName?: string;
  language?: string;
  direction?: 'ltr' | 'rtl';
  knowledgeSources?: ChatKnowledgeAttribution[];
  latencyMs?: number;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number;
  };
  fallbackFrom?: string;
  error?: string;
}

export interface ChatStreamHandlers {
  signal?: AbortSignal;
  onToken: (delta: string) => void;
  onRouting?: (event: {
    model: string;
    provider?: string;
    intent?: string;
    routingReason?: string;
    fallbackDisabled?: boolean;
    assistantName?: string;
    language?: string;
    direction?: 'ltr' | 'rtl';
    knowledgeSources?: ChatKnowledgeAttribution[];
  }) => void;
  onFallback?: (model: string, provider: string, fallbackFrom?: string) => void;
  onDone?: (event: ChatStreamEvent) => void;
  onError: (message: string) => void;
}

export async function classifyChatIntent(
  prompt: string,
  budget: 'economy' | 'balanced' | 'quality' = 'balanced',
): Promise<{
  task: string;
  confidence: number;
  reason: string;
  recommendedModel: string;
  provider: string;
}> {
  const qs = new URLSearchParams({ prompt, budget }).toString();
  return apiFetch(`/chat/routing/classify?${qs}`);
}

export async function fetchBackendModels(
  signal?: AbortSignal,
): Promise<BackendModelCapabilityDTO[]> {
  return apiFetch<BackendModelCapabilityDTO[]>('/chat/models', { signal });
}

export async function fetchBackendProviders(
  signal?: AbortSignal,
): Promise<BackendProviderStatusDTO[]> {
  return apiFetch<BackendProviderStatusDTO[]>('/chat/providers', { signal });
}

export async function streamChatCompletion(
  payload: ChatStreamPayload,
  handlers: ChatStreamHandlers,
): Promise<void> {
  const executeStreamRequest = (tokenOverride?: string) => {
    const headers = buildAuthHeaders();
    if (tokenOverride) {
      headers['Authorization'] = `Bearer ${tokenOverride}`;
    }
    return fetch(`${API_BASE}/api/v1/chat/stream`, {
      method: 'POST',
      headers,
      signal: handlers.signal,
      body: JSON.stringify(payload),
    });
  };

  let res: Response;
  try {
    res = await executeStreamRequest();
    if (res.status === 401 && getRefreshToken()) {
      const nextToken = await refreshAccessToken();
      if (nextToken) {
        res = await executeStreamRequest(nextToken);
      }
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    handlers.onError(
      err instanceof Error ? err.message : 'Unable to reach AI streaming endpoint',
    );
    return;
  }

  if (res.status === 401) {
    clearAuthTokens();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    handlers.onError('Authentication expired. Please sign in again.');
    return;
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      typeof errBody?.message === 'string'
        ? errBody.message
        : Array.isArray(errBody?.message)
          ? errBody.message.join(', ')
          : `Streaming request failed (${res.status})`;
    handlers.onError(msg);
    return;
  }

  if (!res.body) {
    handlers.onError('Empty response stream received from server');
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finished = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const rawEvent of events) {
        const lines = rawEvent
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line.startsWith('data:'));

        for (const line of lines) {
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr) as ChatStreamEvent;
            if (parsed.type === 'token' && parsed.content) {
              handlers.onToken(parsed.content);
            } else if (parsed.type === 'routing' && parsed.model) {
              handlers.onRouting?.({
                model: parsed.model,
                provider: parsed.provider,
                intent: parsed.intent,
                routingReason: parsed.routingReason,
                fallbackDisabled: parsed.fallbackDisabled,
                knowledgeSources: parsed.knowledgeSources,
              });
            } else if (parsed.type === 'fallback' && parsed.model) {
              handlers.onFallback?.(
                parsed.model,
                parsed.provider ?? 'unknown',
                parsed.fallbackFrom,
              );
            } else if (parsed.type === 'error') {
              finished = true;
              handlers.onError(
                parsed.error ?? 'AI provider failed during streaming',
              );
            } else if (parsed.type === 'done') {
              finished = true;
              handlers.onDone?.(parsed);
            }
          } catch {
            // Skip malformed SSE keepalive frames
          }
        }
      }
    }

    if (!finished && !handlers.signal?.aborted) {
      handlers.onDone?.({ type: 'done' });
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    if (!handlers.signal?.aborted) {
      handlers.onError(
        err instanceof Error ? err.message : 'Stream interrupted unexpectedly',
      );
    }
  } finally {
    reader.releaseLock();
  }
}
