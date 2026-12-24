// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 9 Database, Embedding & Provider Hardening Tests
// ───────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import { ModelProvider } from '@prisma/client';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { MemoryService } from '../src/modules/memory/memory.service';
import { AiService } from '../src/modules/ai/ai.service';
import { SecurityService } from '../src/shared/security/security.service';
import { ResearchService } from '../src/modules/research/research.service';
import { ExternalSearchService } from '../src/modules/research/external-search.service';

describe('Day 9 Hardening — Prisma Middleware, Embedding Normalization & AiService Safety', () => {
  describe('PrismaService soft-delete scoping & cleanDatabase FK ordering', () => {
    it('applies soft-delete middleware only to models with deletedAt columns', async () => {
      const middlewares: Array<(params: Record<string, unknown>, next: (p: Record<string, unknown>) => Promise<unknown>) => Promise<unknown>> = [];
      const service = new PrismaService();
      (service as unknown as { $use: (fn: typeof middlewares[number]) => void }).$use = (fn) => {
        middlewares.push(fn);
      };
      (service as unknown as { $connect: jest.Mock }).$connect = jest.fn(async () => undefined);

      await service.onModuleInit();
      expect(middlewares.length).toBeGreaterThanOrEqual(2);
      const next = jest.fn(async (p) => p);
      const dispatch = (idx: number, params: Record<string, unknown>): Promise<unknown> =>
        idx < middlewares.length
          ? middlewares[idx](params, (updated) => dispatch(idx + 1, updated))
          : next(params);

      // Soft-delete model (Conversation): delete -> update with deletedAt
      await dispatch(0, { model: 'Conversation', action: 'delete', args: { where: { id: 'c1' } } });
      expect(next).toHaveBeenLastCalledWith(
        expect.objectContaining({
          model: 'Conversation',
          action: 'update',
          args: expect.objectContaining({
            data: expect.objectContaining({ deletedAt: expect.any(Date) }),
          }),
        }),
      );

      // Non-soft-delete model (AgentTask): delete stays hard delete
      await dispatch(0, { model: 'AgentTask', action: 'delete', args: { where: { id: 't1' } } });
      expect(next).toHaveBeenLastCalledWith(
        expect.objectContaining({
          model: 'AgentTask',
          action: 'delete',
        }),
      );

      // Query filter applies deletedAt=null on MemoryRecord but not on ApiKey
      await dispatch(0, { model: 'MemoryRecord', action: 'findMany', args: { where: { userId: 'u1' } } });
      expect(next).toHaveBeenLastCalledWith(
        expect.objectContaining({
          args: { where: { userId: 'u1', deletedAt: null } },
        }),
      );

      await dispatch(0, { model: 'ApiKey', action: 'findMany', args: { where: { userId: 'u1' } } });
      expect(next).toHaveBeenLastCalledWith(
        expect.objectContaining({
          args: { where: { userId: 'u1' } },
        }),
      );

      // Zero-arg deleteMany / findMany (where params.args is undefined) must not throw TypeError
      await expect(dispatch(0, { model: 'Conversation', action: 'deleteMany' })).resolves.toBeDefined();
      expect(next).toHaveBeenLastCalledWith(
        expect.objectContaining({
          action: 'updateMany',
          args: expect.objectContaining({ data: expect.objectContaining({ deletedAt: expect.any(Date) }) }),
        }),
      );

      await expect(dispatch(0, { model: 'User', action: 'findMany' })).resolves.toBeDefined();
      expect(next).toHaveBeenLastCalledWith(
        expect.objectContaining({
          args: { where: { deletedAt: null } },
        }),
      );
    });

    it('deletes tables child-to-parent in cleanDatabase() and refuses production', async () => {
      const prevEnv = process.env.NODE_ENV;
      try {
        const service = new PrismaService();
        const callOrder: string[] = [];
        const tableNames = [
          'auditLog',
          'usageRecord',
          'executionLog',
          'agentTask',
          'memoryRecord',
          'fileEmbedding',
          'file',
          'message',
          'conversation',
          'conversationFolder',
          'apiKey',
          'promoRedemption',
          'promoCampaign',
          'ageAssuranceRecord',
          'userPreference',
          'subscription',
          'project',
          'user',
        ];
        for (const name of tableNames) {
          Object.defineProperty(service, name, {
            value: {
              deleteMany: jest.fn(async () => {
                callOrder.push(name);
                return { count: 0 };
              }),
            },
            configurable: true,
          });
        }

        process.env.NODE_ENV = 'test';
        await service.cleanDatabase();
        expect(callOrder.indexOf('executionLog')).toBeLessThan(callOrder.indexOf('agentTask'));
        expect(callOrder.indexOf('message')).toBeLessThan(callOrder.indexOf('conversation'));
        expect(callOrder.indexOf('memoryRecord')).toBeLessThan(callOrder.indexOf('user'));
        expect(callOrder[callOrder.length - 1]).toBe('user');

        process.env.NODE_ENV = 'production';
        await expect(service.cleanDatabase()).rejects.toThrow('cleanDatabase is only allowed in test environment');
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });

  describe('MemoryService embedding dimension alignment & provider fallback', () => {
    const makeMemoryService = (env: Record<string, string | undefined> = {}) => {
      const prismaMock = {
        memoryRecord: { create: jest.fn(), findMany: jest.fn(async () => []), count: jest.fn(async () => 0) },
      };
      const configMock = { get: jest.fn((k: string) => env[k]) };
      return new MemoryService(prismaMock as never, null, configMock as never, new SecurityService());
    };

    const cosineSimilarity = (a: number[], b: number[]): number => {
      let dot = 0;
      let na = 0;
      let nb = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
      }
      return dot / (Math.sqrt(na) * Math.sqrt(nb));
    };

    it('zero-pads 768-dim vectors to 1536 while preserving exact cosine similarity and L2-normalizes oversized vectors', () => {
      const svc = makeMemoryService();
      const v768a = Array.from({ length: 768 }, (_, i) => Math.sin(i * 0.1));
      const v768b = Array.from({ length: 768 }, (_, i) => Math.cos(i * 0.1));

      const paddedA = svc.normalizeVectorDimension(v768a);
      const paddedB = svc.normalizeVectorDimension(v768b);
      expect(paddedA).toHaveLength(1536);
      expect(paddedB).toHaveLength(1536);
      expect(paddedA.slice(768).every((v) => v === 0)).toBe(true);
      expect(Math.abs(cosineSimilarity(v768a, v768b) - cosineSimilarity(paddedA, paddedB))).toBeLessThan(1e-12);

      // Oversized 3072-dim vector with non-finite values
      const oversized = [Number.NaN, Number.POSITIVE_INFINITY, ...Array.from({ length: 3070 }, () => 2)];
      const normalized = svc.normalizeVectorDimension(oversized);
      expect(normalized).toHaveLength(1536);
      expect(normalized[0]).toBe(0);
      expect(normalized[1]).toBe(0);
      const l2Norm = Math.sqrt(normalized.reduce((s, v) => s + v * v, 0));
      expect(Math.abs(l2Norm - 1)).toBeLessThan(1e-9);
    });

    it('uses OpenAI text-embedding-3-small primarily and falls back to Google text-embedding-004 cleanly', async () => {
      const svc = makeMemoryService({
        OPENAI_API_KEY: 'sk-test-openai-unit-1234',
        GOOGLE_AI_API_KEY: 'AIzaSyTestGoogleUnitKey123456',
      });
      const google768 = Array.from({ length: 768 }, (_, i) => (i % 2 === 0 ? 0.5 : -0.25));

      (svc as unknown as { openai: { embeddings: { create: jest.Mock } } }).openai = {
        embeddings: {
          create: jest.fn(async () => ({
            data: [{ embedding: Array.from({ length: 1536 }, () => 0.1) }],
          })),
        },
      };
      (svc as unknown as { google: { getGenerativeModel: jest.Mock } }).google = {
        getGenerativeModel: jest.fn(() => ({
          embedContent: jest.fn(async () => ({ embedding: { values: google768 } })),
        })),
      };

      const generateEmbedding = (text: string) =>
        (svc as unknown as { generateEmbedding: (t: string) => Promise<number[]> }).generateEmbedding(text);

      const primary = await generateEmbedding('TypeScript architecture');
      expect(primary).toHaveLength(1536);
      expect(primary[0]).toBeCloseTo(0.1);

      // Force OpenAI failure -> fallback to Google 768-dim padded cleanly to 1536
      (svc as unknown as { openai: { embeddings: { create: jest.Mock } } }).openai.embeddings.create.mockRejectedValueOnce(
        new Error('429 rate limit'),
      );
      const fallback = await generateEmbedding('pgvector hybrid index');
      expect(fallback).toHaveLength(1536);
      expect(fallback[0]).toBeCloseTo(0.5);
      expect(fallback[768]).toBe(0);
    });
  });

  describe('AiService Anthropic formatting, key redaction & SSE disconnect lifecycle', () => {
    const makeAi = () =>
      new AiService(
        {
          usageRecord: { create: jest.fn(async () => ({})), aggregate: jest.fn(async () => ({ _sum: { totalTokens: 0 } })) },
          user: { findUnique: jest.fn(async () => null) },
        } as never,
        { get: jest.fn(() => undefined) } as never,
      );

    it('folds multiple system messages, converts model roles, and enforces user-first alternation for Anthropic', () => {
      const ai = makeAi();
      const format = (msgs: { role: string; content: string }[]) =>
        (ai as unknown as {
          formatAnthropicPayload: (m: { role: string; content: string }[]) => {
            system?: string;
            messages: { role: 'user' | 'assistant'; content: string }[];
          };
        }).formatAnthropicPayload(msgs);

      const res1 = format([
        { role: 'system', content: 'Rule A' },
        { role: 'model', content: 'Prior assistant greeting' },
        { role: 'user', content: 'First question' },
        { role: 'user', content: 'Follow-up detail' },
        { role: 'system', content: 'Rule B' },
      ]);
      expect(res1.system).toBe('Rule A\n\nRule B');
      expect(res1.messages).toEqual([
        { role: 'user', content: 'Continue based on context.' },
        { role: 'assistant', content: 'Prior assistant greeting' },
        { role: 'user', content: 'First question\n\nFollow-up detail' },
      ]);

      const systemOnly = format([{ role: 'system', content: 'Only system' }]);
      expect(systemOnly.messages).toEqual([{ role: 'user', content: 'Respond cleanly.' }]);
    });

    it('redacts OpenAI, Anthropic, Google, and Bearer secrets in normalizeProviderError()', () => {
      const ai = makeAi();
      const normalize = (p: ModelProvider, e: unknown) =>
        (ai as unknown as { normalizeProviderError: (p: ModelProvider, e: unknown) => Error }).normalizeProviderError(p, e);

      const err = normalize(
        ModelProvider.OPENAI,
        new Error('Auth failed with sk-ant-secretToken123456, sk-projAbCdEfGhIjKl, AIzaSySecretGoogleKey12345678, Bearer jwt.token.sig'),
      );
      expect(err.message).toContain('[OPENAI]');
      expect(err.message).not.toContain('secretToken');
      expect(err.message).not.toContain('projAbCdEfGhIjKl');
      expect(err.message).not.toContain('AIzaSySecret');
      expect(err.message).not.toContain('jwt.token.sig');
      expect(err.message).toContain('[REDACTED_KEY]');
      expect(err.message).toContain('Bearer [REDACTED]');
    });

    it('ignores req close events while honoring req aborted during SSE streaming', async () => {
      const ai = makeAi();
      jest.spyOn(ai, 'isProviderConfigured').mockImplementation((p) => p === ModelProvider.ANTHROPIC);

      const req = new EventEmitter();
      const res = new EventEmitter() as EventEmitter & {
        writableEnded: boolean;
        setHeader: jest.Mock;
        write: jest.Mock;
        end: jest.Mock;
      };
      res.writableEnded = false;
      res.setHeader = jest.fn();
      res.write = jest.fn();
      res.end = jest.fn(() => {
        res.writableEnded = true;
      });

      let signalAbortedAfterReqClose = true;
      const streamSpy = jest
        .spyOn(ai as unknown as { streamAnthropic: (...a: unknown[]) => Promise<unknown> }, 'streamAnthropic')
        .mockImplementation(async (_dto: unknown, _res: unknown, _userId: unknown, signal?: AbortSignal) => {
          // Express emits `close` on IncomingMessage when request body drains; this must NOT abort SSE
          req.emit('close');
          await new Promise((r) => setTimeout(r, 10));
          signalAbortedAfterReqClose = Boolean(signal?.aborted);
          return {
            content: 'Completed cleanly without false abort',
            promptTokens: 5,
            completionTokens: 5,
            costUsd: 0,
            aborted: signalAbortedAfterReqClose,
          };
        });

      await ai.streamChat(
        { model: 'claude-sonnet-4-20250514', messages: [{ role: 'user', content: 'Hello SSE' }] } as never,
        res as never,
        'user-1',
        req as never,
      );

      expect(signalAbortedAfterReqClose).toBe(false);
      const written = res.write.mock.calls.map((c) => String(c[0])).join('');
      expect(written).toContain('"type":"done"');
      expect(res.end).toHaveBeenCalled();

      // Now verify premature req 'aborted' flips AbortSignal and omits 'done'
      const reqAborted = new EventEmitter();
      const resAborted = new EventEmitter() as typeof res;
      resAborted.writableEnded = false;
      resAborted.setHeader = jest.fn();
      resAborted.write = jest.fn();
      resAborted.end = jest.fn();

      let signalAbortedOnReqAbort = false;
      streamSpy.mockImplementationOnce(async (_dto: unknown, _res: unknown, _userId: unknown, signal?: AbortSignal) => {
        reqAborted.emit('aborted');
        signalAbortedOnReqAbort = Boolean(signal?.aborted);
        return { content: '', promptTokens: 0, completionTokens: 0, costUsd: 0, aborted: signalAbortedOnReqAbort };
      });

      await ai.streamChat(
        { model: 'claude-sonnet-4-20250514', messages: [{ role: 'user', content: 'Cancel me' }] } as never,
        resAborted as never,
        'user-1',
        reqAborted as never,
      );

      expect(signalAbortedOnReqAbort).toBe(true);
      const abortedWrites = resAborted.write.mock.calls.map((c) => String(c[0])).join('');
      expect(abortedWrites).not.toContain('"type":"done"');
    });
  });

  describe('Research history isolation & ExternalSearch HTTPS normalization', () => {
    it('filters non-research orchestrator AgentTasks out of research history and drops non-report payloads', async () => {
      const now = new Date();
      const prismaMock = {
        agentTask: {
          findMany: jest.fn(async () => [
            {
              id: '00000000-0000-4000-8000-000000000001',
              userId: 'user-1',
              agentType: 'RESEARCH',
              goal: 'Plain agent dashboard launch',
              status: 'COMPLETED',
              requiresApproval: false,
              approvedAt: null,
              plan: null,
              result: { outputs: [], summary: 'Agent output', verified: true },
              errorMessage: null,
              createdAt: now,
              startedAt: now,
              completedAt: now,
            },
            {
              id: '00000000-0000-4000-8000-000000000002',
              userId: 'user-1',
              agentType: 'RESEARCH',
              goal: 'Genuine deep research mission',
              status: 'COMPLETED',
              requiresApproval: false,
              approvedAt: null,
              plan: { domain: 'AI_ML', depth: 'quick', subtasks: [{ id: 'sub-1' }] },
              result: {
                title: 'Deep Research',
                query: 'Genuine deep research mission',
                domain: 'AI_ML',
                executive_summary: 'Summary',
                findings: [],
                sources: [],
                contradictions: [],
                limitations: [],
                methodology: 'DAG',
                confidence: 0.9,
                verification: { verdict: 'APPROVED', verifiedCount: 0, unverifiedCount: 0, flaggedClaims: 0, qualityScore: 1, notes: '' },
                metrics: { durationMs: 100, sourcesCollected: 0, totalTokens: 0, totalCostUsd: 0 },
                createdAt: now.toISOString(),
              },
              errorMessage: null,
              createdAt: now,
              startedAt: now,
              completedAt: now,
            },
          ]),
          count: jest.fn(async () => 2),
        },
      };

      const research = new ResearchService(
        prismaMock as never,
        { get: jest.fn(), setex: jest.fn() } as never,
        { selectAgentForCapability: jest.fn() } as never,
        { getAllDescriptors: jest.fn(() => []) } as never,
        { getConfiguredProviders: jest.fn(() => ['wikipedia', 'arxiv']) } as never,
        { getConfiguredProviders: jest.fn(() => []), getAvailableModels: jest.fn(() => []) } as never,
        {} as never,
        {} as never,
        { emitAgentUpdate: jest.fn() } as never,
        new SecurityService(),
      );

      const history = await research.getResearchHistory('user-1');
      expect(history.items).toHaveLength(1);
      expect(history.items[0].id).toBe('00000000-0000-4000-8000-000000000002');
      expect(history.items[0].report?.verification.verdict).toBe('APPROVED');
    });

    it('normalizes http://arxiv.org/ feed IDs to https://arxiv.org/', async () => {
      const ext = new ExternalSearchService(
        { get: jest.fn(() => undefined) } as never,
        {} as never,
        {} as never,
        new SecurityService(),
      );
      jest
        .spyOn(ext as unknown as { fetchTextWithTimeout: (u: string) => Promise<string> }, 'fetchTextWithTimeout')
        .mockResolvedValueOnce(
          `<feed><entry><title>HNSW Paper</title><summary>Sub-linear vector search</summary><id>http://arxiv.org/abs/1603.09320v4</id></entry></feed>`,
        );
      const sources = await (ext as unknown as { searchArxiv: (q: string, l: number) => Promise<Array<{ url?: string }>> }).searchArxiv('hnsw', 1);
      expect(sources).toHaveLength(1);
      expect(sources[0].url).toBe('https://arxiv.org/abs/1603.09320v4');
    });
  });
});
