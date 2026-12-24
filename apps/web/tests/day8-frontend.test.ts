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
vi.stubGlobal('CustomEvent', class CustomEvent {
  type: string;
  constructor(type: string) {
    this.type = type;
  }
});

import { setAuthTokens } from '@/lib/api/api-client';
import { MODELS, DEFAULT_MODEL_ID, getModelById } from '@/lib/models';
import { classifyChatIntent, streamChatCompletion } from '@/lib/api/chat-client';
import { mapMessageToUI } from '@/lib/api/conversations-client';
import { fetchMemorySummary, updateMemory } from '@/lib/api/research-client';

describe('Day 8 Frontend Routing, Telemetry & Memory UX', () => {
  beforeEach(() => {
    mockWindow.localStorage.clear();
    mockWindow.sessionStorage.clear();
    vi.restoreAllMocks();
    setAuthTokens({ accessToken: 'day8-jwt-token', refreshToken: 'day8-ref-token' }, true);
  });

  it('registers HyperMind Auto Router while preserving default model selection', () => {
    const autoModel = MODELS.find((m) => m.id === 'auto');
    expect(autoModel).toBeDefined();
    expect(autoModel?.apiModelId).toBe('auto');
    expect(getModelById('auto').apiModelId).toBe('auto');
    expect(getModelById('hypermind-auto').id).toBe('auto');
    expect(DEFAULT_MODEL_ID).toBe('claude-sonnet-4');
  });

  it('handles SSE routing and done latency/usage telemetry events', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      'data: {"type":"routing","model":"claude-sonnet-4-20250514","provider":"anthropic","intent":"coding","routingReason":"Detected code syntax"}\n\n',
      'data: {"type":"token","content":"const ok = true;"}\n\n',
      'data: {"type":"done","model":"claude-sonnet-4-20250514","provider":"anthropic","messageId":"m-d8","latencyMs":412,"usage":{"promptTokens":20,"completionTokens":10,"totalTokens":30,"costUsd":0.00021}}\n\n',
    ];
    const stream = new ReadableStream({
      start(controller) {
        for (const c of chunks) controller.enqueue(encoder.encode(c));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream, { status: 200 })));

    let routedModel = '';
    let routedIntent = '';
    let finalLatency = 0;
    let finalTokens = 0;
    let text = '';

    await streamChatCompletion(
      { model: 'auto', messages: [{ role: 'user', content: 'Write TS helper' }] },
      {
        onRouting: (evt) => {
          routedModel = evt.model;
          routedIntent = evt.intent ?? '';
        },
        onToken: (delta) => {
          text += delta;
        },
        onDone: (evt) => {
          finalLatency = evt.latencyMs ?? 0;
          finalTokens = evt.usage?.totalTokens ?? 0;
        },
        onError: () => {
          throw new Error('Unexpected stream error');
        },
      },
    );

    expect(routedModel).toBe('claude-sonnet-4-20250514');
    expect(routedIntent).toBe('coding');
    expect(text).toBe('const ok = true;');
    expect(finalLatency).toBe(412);
    expect(finalTokens).toBe(30);
  });

  it('calls backend routing classifier, memory summary, and memory update endpoints cleanly', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/v1/chat/routing/classify')) {
        return new Response(
          JSON.stringify({
            task: 'coding',
            confidence: 0.9,
            reason: 'Code keywords detected',
            recommendedModel: 'claude-sonnet-4-20250514',
            provider: 'ANTHROPIC',
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/v1/memory/summary')) {
        return new Response(JSON.stringify({ summary: 'PREFERENCE (1):\n- Use TypeScript' }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ message: 'Memory updated' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const routing = await classifyChatIntent('Refactor my TypeScript controller', 'balanced');
    expect(routing.recommendedModel).toBe('claude-sonnet-4-20250514');

    const summary = await fetchMemorySummary();
    expect(summary.summary).toContain('Use TypeScript');

    await updateMemory('mem-1', { content: 'Updated user preference' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/memory/mem-1'),
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('maps persisted backend message tokens and latency cleanly into UI messages', () => {
    const uiMsg = mapMessageToUI({
      id: 'msg-1',
      conversationId: 'conv-1',
      role: 'ASSISTANT',
      content: 'Verified analysis',
      model: 'gpt-4o',
      promptTokens: 50,
      completionTokens: 25,
      totalTokens: 75,
      latencyMs: 640,
      createdAt: '2026-12-21T10:00:00.000Z',
    });

    expect(uiMsg.modelId).toBe('gpt-4o');
    expect(uiMsg.latencyMs).toBe(640);
    expect(uiMsg.usage?.totalTokens).toBe(75);
  });

  it('verifies Day 8 UX features across chat, settings, research, and agent controls', () => {
    const webRoot = path.resolve(__dirname, '..');
    const msgItemSrc = readFileSync(path.join(webRoot, 'components/chat/message-item.tsx'), 'utf8');
    const chatPageSrc = readFileSync(path.join(webRoot, 'app/(workspace)/chat/[id]/page.tsx'), 'utf8');
    const modelSelSrc = readFileSync(path.join(webRoot, 'components/chat/model-selector.tsx'), 'utf8');
    const settingsSrc = readFileSync(path.join(webRoot, 'app/(workspace)/settings/page.tsx'), 'utf8');
    const researchSrc = readFileSync(path.join(webRoot, 'app/(workspace)/research/page.tsx'), 'utf8');
    const agentsSrc = readFileSync(path.join(webRoot, 'app/(workspace)/agents/page.tsx'), 'utf8');

    expect(msgItemSrc).toContain('message.routedIntent');
    expect(chatPageSrc).toContain('Retry');
    expect(chatPageSrc).toContain('onRouting');
    expect(modelSelSrc).toContain('Circuit Open');
    expect(settingsSrc).toContain('Live Provider Health');
    expect(researchSrc).toContain('aria-label="Edit memory"');
    expect(researchSrc).toContain('fetchMemorySummary');
    expect(agentsSrc).toContain('Active & Pending Tasks');
  });
});
