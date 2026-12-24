import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const mockWindow = {
  localStorage: createMemoryStorage(),
  sessionStorage: createMemoryStorage(),
  addEventListener: vi.fn(),
  dispatchEvent: vi.fn(() => true),
};

vi.stubGlobal('window', mockWindow);
vi.stubGlobal(
  'CustomEvent',
  class CustomEvent {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  },
);

import { setAuthTokens } from '@/lib/api/api-client';
import { streamChatCompletion } from '@/lib/api/chat-client';
import {
  askDocument,
  fetchModalities,
  fetchObservability,
  searchUnifiedKnowledge,
  uploadDocument,
} from '@/lib/api/knowledge-client';

describe('Day 10 Frontend Knowledge Hub, Document Q&A & Chat Grounding', () => {
  beforeEach(() => {
    mockWindow.localStorage.clear();
    mockWindow.sessionStorage.clear();
    vi.restoreAllMocks();
    setAuthTokens({ accessToken: 'day10-jwt-token', refreshToken: 'day10-refresh-token' }, true);
  });

  it('uploads document with multipart FormData without forcing application/json Content-Type', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.method).toBe('POST');
      expect((init?.headers as Record<string, string>)['Authorization']).toBe(
        'Bearer day10-jwt-token',
      );
      expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined();
      expect(init?.body).toBeInstanceOf(FormData);
      return new Response(
        JSON.stringify({
          deduplicated: false,
          file: {
            id: 'file-10',
            userId: 'u1',
            filename: 'spec.md',
            mimeType: 'text/markdown',
            fileType: 'DOCUMENT',
            sizeBytes: 120,
            checksum: 'hash',
            isProcessed: true,
            pageCount: 1,
            extractedTextPreview: 'Spec preview',
            metadata: { extractionStatus: 'extracted' },
            chunkCount: 2,
            createdAt: new Date().toISOString(),
          },
        }),
        { status: 201 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['# Spec\nHybrid knowledge details'], 'spec.md', {
      type: 'text/markdown',
    });
    const res = await uploadDocument(file);
    expect(res.deduplicated).toBe(false);
    expect(res.file.filename).toBe('spec.md');
    expect(res.file.chunkCount).toBe(2);
  });

  it('calls unified knowledge search, document ask, modalities matrix, and observability endpoints cleanly', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/knowledge/search')) {
        return new Response(
          JSON.stringify({
            query: 'pgvector',
            total: 1,
            embeddingSpace: null,
            results: [
              {
                id: 'c1',
                sourceType: 'document',
                sourceId: 'f1',
                title: 'spec.md',
                snippet: 'pgvector cosine similarity',
                score: 0.92,
                lexicalScore: 0.9,
                semanticScore: 0.95,
                recencyScore: 0.85,
                injectionFlagged: false,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/files/f1/ask')) {
        return new Response(
          JSON.stringify({
            fileId: 'f1',
            filename: 'spec.md',
            question: 'How fast?',
            answer: '4ms',
            synthesisMode: 'extractive_only_no_llm_key',
            modelUsed: null,
            providerUsed: null,
            citations: [{ chunkId: 'c1', chunkIndex: 0, score: 0.9, excerpt: '4ms latency' }],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/capabilities/modalities')) {
        return new Response(
          JSON.stringify({
            generatedAt: new Date().toISOString(),
            capabilities: [
              { modality: 'document_intelligence', title: 'Document Intelligence', status: 'AVAILABLE', details: 'Ready' },
              { modality: 'audio_tts_stt', title: 'Audio STT/TTS', status: 'UNAVAILABLE', details: 'Not set' },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          requestId: 'req-d10',
          generatedAt: new Date().toISOString(),
          usage: {
            periodDays: 30,
            totalTokens: 100,
            totalCostUsd: 0.001,
            classification: {
              actualProviderUsageCount: 1,
              estimatedCostCount: 0,
              unknownUsageCount: 0,
              pricingNote: 'catalog',
            },
            byProvider: {},
          },
          agentTasks: {},
          documents: { totalFiles: 1, totalChunks: 2 },
          recentAuditEvents: [],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const search = await searchUnifiedKnowledge({ query: 'pgvector', sources: ['document'] });
    expect(search.results[0].sourceType).toBe('document');

    const ask = await askDocument('f1', 'How fast?');
    expect(ask.citations).toHaveLength(1);
    expect(ask.synthesisMode).toBe('extractive_only_no_llm_key');

    const modalities = await fetchModalities();
    expect(modalities.capabilities.find((c) => c.modality === 'audio_tts_stt')?.status).toBe('UNAVAILABLE');

    const obs = await fetchObservability();
    expect(obs.requestId).toBe('req-d10');
    expect(obs.documents.totalFiles).toBe(1);
  });

  it('forwards enableKnowledge, disableFallback, fileIds and parses SSE knowledgeSources', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      'data: {"type":"routing","model":"gpt-4o","provider":"openai","fallbackDisabled":true,"knowledgeSources":[{"sourceType":"document","sourceId":"f1","title":"spec.md","excerpt":"excerpt","score":0.9,"chunkIndex":0}]}\n\n',
      'data: {"type":"token","content":"Verified grounded response"}\n\n',
      'data: {"type":"done","model":"gpt-4o","provider":"openai","fallbackDisabled":true,"knowledgeSources":[{"sourceType":"document","sourceId":"f1","title":"spec.md","excerpt":"excerpt","score":0.9,"chunkIndex":0}]}\n\n',
    ];
    const stream = new ReadableStream({
      start(controller) {
        for (const c of chunks) controller.enqueue(encoder.encode(c));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      expect(parsed.enableKnowledge).toBe(true);
      expect(parsed.disableFallback).toBe(true);
      expect(parsed.fileIds).toEqual(['f1']);
      return new Response(stream, { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    let receivedSources = 0;
    let finalSources = 0;
    await streamChatCompletion(
      {
        model: 'gpt-4o',
        messages: [{ role: 'user', content: 'Check spec' }],
        enableKnowledge: true,
        disableFallback: true,
        fileIds: ['f1'],
      },
      {
        onRouting: (evt) => {
          receivedSources = evt.knowledgeSources?.length ?? 0;
        },
        onToken: () => undefined,
        onDone: (evt) => {
          finalSources = evt.knowledgeSources?.length ?? 0;
        },
        onError: () => {
          throw new Error('Unexpected stream error');
        },
      },
    );

    expect(receivedSources).toBe(1);
    expect(finalSources).toBe(1);
  });

  it('keeps Knowledge Hub accessible, semantic, and wired into Sidebar and Command Menu', () => {
    const knowledgePage = readFileSync(
      path.resolve(process.cwd(), 'app/(workspace)/knowledge/page.tsx'),
      'utf8',
    );
    expect(knowledgePage).toContain('htmlFor="unified-knowledge-query"');
    expect(knowledgePage).toContain('htmlFor="ask-document-input"');
    expect(knowledgePage).toContain('aria-label="Upload document to Knowledge Hub"');

    const sidebar = readFileSync(
      path.resolve(process.cwd(), 'components/workspace/sidebar.tsx'),
      'utf8',
    );
    expect(sidebar).toContain("href: '/knowledge'");

    const commandMenu = readFileSync(
      path.resolve(process.cwd(), 'components/workspace/command-menu.tsx'),
      'utf8',
    );
    expect(commandMenu).toContain("router.push('/knowledge')");

    const settingsPage = readFileSync(
      path.resolve(process.cwd(), 'app/(workspace)/settings/page.tsx'),
      'utf8',
    );
    expect(settingsPage).toContain('Multimodal & Platform Capability Matrix');
    expect(settingsPage).toContain('Observability & Telemetry Snapshot');
  });
});
