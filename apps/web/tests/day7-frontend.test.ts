import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

// Polyfill browser globals in Node test environment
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

const listeners = new Map<string, ((evt: unknown) => void)[]>();
const mockWindow = {
  localStorage: createMemoryStorage(),
  sessionStorage: createMemoryStorage(),
  addEventListener: (type: string, cb: (evt: unknown) => void) => {
    const arr = listeners.get(type) ?? [];
    arr.push(cb);
    listeners.set(type, arr);
  },
  dispatchEvent: (evt: { type: string }) => {
    for (const cb of listeners.get(evt.type) ?? []) cb(evt);
    return true;
  },
};

vi.stubGlobal('window', mockWindow);
vi.stubGlobal('CustomEvent', class CustomEvent {
  type: string;
  constructor(type: string) {
    this.type = type;
  }
});

import {
  apiFetch,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  setAuthTokens,
  UNAUTHORIZED_EVENT,
} from '@/lib/api/api-client';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  mapConversationToUI,
  mapMessageToUI,
} from '@/lib/api/conversations-client';
import { streamChatCompletion } from '@/lib/api/chat-client';

describe('Day 7 Frontend API Integration, Auth & Accessibility', () => {
  beforeEach(() => {
    mockWindow.localStorage.clear();
    mockWindow.sessionStorage.clear();
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isLoading: false,
      initialized: false,
      error: null,
    });
  });

  it('stores JWT tokens cleanly and supports persistent vs session storage', () => {
    setAuthTokens({ accessToken: 'acc-1', refreshToken: 'ref-1' }, true);
    expect(getAccessToken()).toBe('acc-1');
    expect(mockWindow.localStorage.getItem('hypermind_access_token')).toBe('acc-1');

    setAuthTokens({ accessToken: 'acc-2', refreshToken: 'ref-2' }, false);
    expect(getAccessToken()).toBe('acc-2');
    expect(mockWindow.localStorage.getItem('hypermind_access_token')).toBeNull();
    expect(mockWindow.sessionStorage.getItem('hypermind_access_token')).toBe('acc-2');

    clearAuthTokens();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it('deduplicates concurrent 401 refresh calls and retries request with new token', async () => {
    setAuthTokens({ accessToken: 'expired-acc', refreshToken: 'valid-ref' }, true);

    let refreshCount = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (url.endsWith('/auth/refresh')) {
        refreshCount++;
        return new Response(
          JSON.stringify({ accessToken: 'fresh-acc', refreshToken: 'fresh-ref' }),
          { status: 200 },
        );
      }
      if (authHeader === 'Bearer expired-acc') {
        return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const [r1, r2] = await Promise.all([
      apiFetch<{ ok: boolean }>('/users/me'),
      apiFetch<{ ok: boolean }>('/conversations'),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(refreshCount).toBe(1);
    expect(getAccessToken()).toBe('fresh-acc');
  });

  it('clears tokens and emits unauthorized event when refresh fails', async () => {
    setAuthTokens({ accessToken: 'expired', refreshToken: 'bad-ref' }, true);
    let eventFired = false;
    mockWindow.addEventListener(UNAUTHORIZED_EVENT, () => {
      eventFired = true;
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/auth/refresh')) {
          return new Response(JSON.stringify({ message: 'Invalid refresh' }), { status: 401 });
        }
        return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
      }),
    );

    await expect(apiFetch('/users/me')).rejects.toThrow();
    expect(getAccessToken()).toBeNull();
    expect(eventFired).toBe(true);
  });

  it('authenticates, restores session, and calls backend logout on useAuthStore', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/auth/login')) {
        return new Response(
          JSON.stringify({ accessToken: 'acc-login', refreshToken: 'ref-login' }),
          { status: 200 },
        );
      }
      if (url.endsWith('/users/me')) {
        return new Response(
          JSON.stringify({
            id: 'u-1',
            email: 'ada@hypermind.ai',
            name: 'Ada Lovelace',
            createdAt: '2026-12-21T00:00:00.000Z',
            subscription: { tier: 'PRO', monthlyTokenBudget: 1000000 },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/auth/logout')) {
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAuthStore.getState().login('ada@hypermind.ai', 'StrongPass1!', true);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.email).toBe('ada@hypermind.ai');

    await useAuthStore.getState().logout();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(getAccessToken()).toBeNull();
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/auth/logout'))).toBe(true);
  });

  it('maps backend conversations and parses live SSE token/done events', async () => {
    const mappedMsg = mapMessageToUI({
      id: 'm-1',
      conversationId: 'c-1',
      role: 'ASSISTANT',
      content: 'Hi there',
      model: 'gpt-4o',
      createdAt: '2026-12-21T10:00:00.000Z',
    });
    expect(mappedMsg.role).toBe('assistant');
    expect(mappedMsg.content).toBe('Hi there');

    const mappedConv = mapConversationToUI({
      id: 'c-1',
      userId: 'u-1',
      title: 'Test Thread',
      model: 'gpt-4o',
      provider: 'OPENAI',
      isPinned: true,
      isArchived: false,
      createdAt: '2026-12-21T10:00:00.000Z',
      updatedAt: '2026-12-21T10:00:00.000Z',
      messages: [
        {
          id: 'm-1',
          conversationId: 'c-1',
          role: 'USER',
          content: 'Hello world',
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
    });
    expect(mappedConv.isPinned).toBe(true);
    expect(mappedConv.snippet).toBe('Hello world');

    const encoder = new TextEncoder();
    const ssePayload = [
      'data: {"type":"fallback","model":"deepseek-chat","provider":"deepseek","fallbackFrom":"gpt-4o"}\n\n',
      'data: {"type":"token","content":"Real "}\n\n',
      'data: {"type":"token","content":"stream"}\n\n',
      'data: {"type":"done","model":"deepseek-chat","provider":"deepseek","messageId":"m-2"}\n\n',
    ];
    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of ssePayload) {
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream, { status: 200 })));

    let text = '';
    let doneId = '';
    let fbModel = '';
    await streamChatCompletion(
      { model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] },
      {
        onToken: (delta) => {
          text += delta;
        },
        onFallback: (m) => {
          fbModel = m;
        },
        onDone: (evt) => {
          doneId = evt.messageId ?? '';
        },
        onError: () => {
          throw new Error('Unexpected stream error');
        },
      },
    );

    expect(fbModel).toBe('deepseek-chat');
    expect(text).toBe('Real stream');
    expect(doneId).toBe('m-2');
  });

  it('verifies Phase 9 accessibility attributes and Phase 5/6 removal of chat mocks', () => {
    const webRoot = path.resolve(__dirname, '..');
    const agentsSrc = readFileSync(path.join(webRoot, 'app/(workspace)/agents/page.tsx'), 'utf8');
    const researchSrc = readFileSync(path.join(webRoot, 'app/(workspace)/research/page.tsx'), 'utf8');
    const modelSelSrc = readFileSync(path.join(webRoot, 'components/chat/model-selector.tsx'), 'utf8');
    const chatDetailSrc = readFileSync(path.join(webRoot, 'app/(workspace)/chat/[id]/page.tsx'), 'utf8');
    const msgListSrc = readFileSync(path.join(webRoot, 'components/chat/message-list.tsx'), 'utf8');

    // Research labels
    expect(researchSrc).toContain('htmlFor="research-depth"');
    expect(researchSrc).toContain('htmlFor="research-budget"');
    expect(researchSrc).toContain('htmlFor="research-domain"');
    expect(researchSrc).toContain('htmlFor="memory-content-input"');
    expect(researchSrc).toContain('htmlFor="memory-scope-select"');
    expect(researchSrc).toContain('htmlFor="memory-search-input"');

    // Agents a11y + WebSocket + visibility-aware polling
    expect(agentsSrc).toContain('htmlFor="agents-search-input"');
    expect(agentsSrc).toContain('aria-label="Clear agent search"');
    expect(agentsSrc).toContain('aria-labelledby="agent-timeline-modal-title"');
    expect(agentsSrc).toContain('aria-label="Close timeline modal"');
    expect(agentsSrc).toContain('subscribeAgentEvents');
    expect(agentsSrc).toContain('visibilityState');

    // Model selector search label + button semantics
    expect(modelSelSrc).toContain('htmlFor="model-selector-search"');
    expect(modelSelSrc).toContain('aria-label="Clear model search"');

    // Live chat without mocks or hardcoded reference date
    expect(chatDetailSrc).not.toContain('MOCK_CONVERSATIONS');
    expect(chatDetailSrc).toContain('streamChatCompletion');
    expect(msgListSrc).not.toContain('2026-11-18T20:30:00Z');
  });
});
