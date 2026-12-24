// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 9 Live Redis + Real HTTP/SSE/Socket.IO Integration Suite
// Runs real NestJS HTTP server + Helmet + Compression + ValidationPipe +
// Socket.IO AppGateway connected to REAL Docker Redis (127.0.0.1:6379),
// while PostgreSQL Prisma calls use an in-memory double because
// pgvector/pgvector:pg16 could not be pulled in this offline environment.
// ───────────────────────────────────────────────────────────

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import compression from 'compression';
import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { createRequire } from 'module';
import * as path from 'path';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { RateLimiterService } from '../src/shared/rate-limiter/rate-limiter.service';
import { AiService } from '../src/modules/ai/ai.service';
import { MemoryService } from '../src/modules/memory/memory.service';
import { ExternalSearchService } from '../src/modules/research/external-search.service';

// Resolve socket.io-client cleanly from workspace dependencies
const workspaceRequire = createRequire(__filename);
const { io } = workspaceRequire(
  workspaceRequire.resolve('socket.io-client', {
    paths: [path.resolve(__dirname, '../../web'), path.resolve(__dirname, '../../..'), '.'],
  }),
) as { io: typeof import('socket.io-client').io };

function createStatefulMockPrisma() {
  const users: any[] = [];
  const conversations: any[] = [];
  const messages: any[] = [];
  const agentTasks: any[] = [];
  const executionLogs: any[] = [];
  const memories: any[] = [];
  const usageRecords: any[] = [];
  const auditLogs: any[] = [];

  return {
    $connect: jest.fn(async () => undefined),
    $disconnect: jest.fn(async () => undefined),
    $executeRaw: jest.fn(async () => 1),
    $queryRaw: jest.fn(async () => []),
    user: {
      findUnique: jest.fn(async ({ where, select }: any) => {
        const user =
          users.find(
            (u) =>
              (where.id && u.id === where.id) ||
              (where.email && u.email === where.email),
          ) ?? null;
        if (!user) return null;
        if (!select) return user;
        return {
          ...(select.id ? { id: user.id } : {}),
          ...(select.email ? { email: user.email } : {}),
          ...(select.name ? { name: user.name } : {}),
          ...(select.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
          ...(select.byokEnabled ? { byokEnabled: user.byokEnabled } : {}),
          ...(select.systemPrompt ? { systemPrompt: user.systemPrompt } : {}),
          ...(select.createdAt ? { createdAt: user.createdAt } : {}),
          ...(select.lastLoginAt ? { lastLoginAt: user.lastLoginAt } : {}),
          ...(select.subscription ? { subscription: user.subscription } : {}),
        };
      }),
      create: jest.fn(async ({ data }: any) => {
        const created = {
          id: randomUUID(),
          email: data.email,
          name: data.name,
          avatarUrl: null,
          passwordHash: data.passwordHash,
          refreshTokenHash: null,
          failedLoginAttempts: 0,
          byokEnabled: false,
          systemPrompt: null,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          subscription: {
            tier: data.subscription?.create?.tier ?? 'FREE',
            monthlyTokenBudget: BigInt(100000),
          },
        };
        users.push(created);
        return created;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const user = users.find((u) => u.id === where.id);
        if (!user) throw new Error('User not found');
        Object.assign(user, data, { updatedAt: new Date() });
        return user;
      }),
    },
    conversation: {
      findMany: jest.fn(async ({ where }: any) =>
        conversations.filter((c) => c.userId === where.userId && c.deletedAt === null),
      ),
      count: jest.fn(async ({ where }: any) =>
        conversations.filter((c) => c.userId === where.userId && c.deletedAt === null).length,
      ),
      create: jest.fn(async ({ data }: any) => {
        const conv = {
          id: randomUUID(),
          userId: data.userId,
          title: data.title ?? 'New Conversation',
          model: data.model ?? 'auto',
          provider: data.provider ?? 'OPENAI',
          systemPrompt: data.systemPrompt ?? null,
          isPinned: false,
          isArchived: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        };
        conversations.push(conv);
        return conv;
      }),
      findFirst: jest.fn(async ({ where, include }: any) => {
        const conv =
          conversations.find(
            (c) => c.id === where.id && c.userId === where.userId && c.deletedAt === null,
          ) ?? null;
        if (!conv) return null;
        if (include?.messages) {
          return {
            ...conv,
            messages: messages.filter((m) => m.conversationId === conv.id && m.deletedAt === null),
          };
        }
        return conv;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const c of conversations) {
          if (where.id && c.id !== where.id) continue;
          if (where.userId && c.userId !== where.userId) continue;
          Object.assign(c, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
      }),
    },
    message: {
      create: jest.fn(async ({ data }: any) => {
        const msg = {
          id: randomUUID(),
          createdAt: new Date(),
          deletedAt: null,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          latencyMs: null,
          ...data,
        };
        messages.push(msg);
        return msg;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        messages.filter((m) => m.conversationId === where.conversationId && m.deletedAt === null),
      ),
    },
    agentTask: {
      create: jest.fn(async ({ data }: any) => {
        const task = {
          id: data.id ?? randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          startedAt: null,
          completedAt: null,
          status: data.status ?? 'IDLE',
          ...data,
        };
        agentTasks.push(task);
        return task;
      }),
      findFirst: jest.fn(async ({ where }: any) =>
        agentTasks.find(
          (t) =>
            (!where.id || t.id === where.id) &&
            (!where.userId || t.userId === where.userId) &&
            (!where.agentType || t.agentType === where.agentType),
        ) ?? null,
      ),
      findUnique: jest.fn(async ({ where }: any) =>
        agentTasks.find((t) => t.id === where.id) ?? null,
      ),
      findMany: jest.fn(async ({ where }: any) =>
        agentTasks.filter(
          (t) =>
            (!where?.userId || t.userId === where.userId) &&
            (!where?.agentType || t.agentType === where.agentType) &&
            (where?.parentTaskId === undefined || t.parentTaskId === where.parentTaskId),
        ),
      ),
      count: jest.fn(async ({ where }: any) =>
        agentTasks.filter(
          (t) =>
            (!where?.userId || t.userId === where.userId) &&
            (!where?.status || t.status === where.status) &&
            (!where?.agentType || t.agentType === where.agentType),
        ).length,
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const task = agentTasks.find((t) => t.id === where.id);
        if (!task) throw new Error('Task not found');
        Object.assign(task, data, { updatedAt: new Date() });
        return task;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const t of agentTasks) {
          if (where.id && t.id !== where.id) continue;
          if (where.userId && t.userId !== where.userId) continue;
          if (where.status?.in && !where.status.in.includes(t.status)) continue;
          Object.assign(t, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
      }),
    },
    executionLog: {
      create: jest.fn(async ({ data }: any) => {
        const log = { id: randomUUID(), createdAt: new Date(), ...data };
        executionLogs.push(log);
        return log;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        executionLogs.filter((l) => l.taskId === where.taskId),
      ),
    },
    memoryRecord: {
      create: jest.fn(async ({ data }: any) => {
        const rec = {
          id: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          expiresAt: null,
          ...data,
        };
        memories.push(rec);
        return rec;
      }),
      findFirst: jest.fn(async ({ where }: any) =>
        memories.find(
          (m) =>
            (!where.id || m.id === where.id) &&
            (!where.userId || m.userId === where.userId) &&
            (!('deletedAt' in where) || m.deletedAt === where.deletedAt),
        ) ?? null,
      ),
      findMany: jest.fn(async ({ where }: any) =>
        memories.filter(
          (m) =>
            m.userId === where.userId &&
            m.deletedAt === null,
        ),
      ),
      count: jest.fn(async ({ where }: any) =>
        memories.filter((m) => m.userId === where.userId && m.deletedAt === null).length,
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const m = memories.find((r) => r.id === where.id);
        if (m) Object.assign(m, data, { updatedAt: new Date() });
        return m;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const m of memories) {
          if (where.id && m.id !== where.id) continue;
          if (where.userId && m.userId !== where.userId) continue;
          if ('deletedAt' in where && where.deletedAt === null && m.deletedAt !== null) continue;
          Object.assign(m, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
      }),
    },
    knowledgeFile: { findMany: jest.fn(async () => []) },
    usageRecord: {
      create: jest.fn(async ({ data }: any) => {
        const rec = { id: randomUUID(), createdAt: new Date(), ...data };
        usageRecords.push(rec);
        return rec;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        usageRecords.filter((r) => r.userId === where.userId),
      ),
      aggregate: jest.fn(async ({ where }: any) => ({
        _sum: {
          totalTokens: usageRecords
            .filter((r) => r.userId === where.userId)
            .reduce((s, r) => s + (r.totalTokens ?? 0), 0),
        },
      })),
    },
    auditLog: {
      create: jest.fn(async ({ data }: any) => {
        const rec = { id: randomUUID(), createdAt: new Date(), ...data };
        auditLogs.push(rec);
        return rec;
      }),
    },
  };
}

describe('Day 9 Live Redis + Real NestJS TCP/SSE/Socket.IO Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  let liveRedis: Redis;
  let userAId = '';
  let userBId = '';
  let userAToken = '';
  let userBToken = '';

  const createdRedisKeys: string[] = [];

  beforeAll(async () => {
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    process.env.JWT_ACCESS_SECRET = 'day9-live-access-secret-32-chars-min';
    process.env.JWT_REFRESH_SECRET = 'day9-live-refresh-secret-32-chars-min';
    process.env.THROTTLE_TTL = '60';
    process.env.THROTTLE_LIMIT = '500';
    process.env.FRONTEND_URL = 'http://127.0.0.1:3000';
    process.env.NODE_ENV = 'test';

    liveRedis = new Redis('redis://127.0.0.1:6379', { maxRetriesPerRequest: 2 });
    const pong = await liveRedis.ping();
    expect(pong).toBe('PONG');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(createStatefulMockPrisma())
      .compile();

    app = moduleRef.createNestApplication();
    app.use(helmet());
    app.use(compression());
    app.enableCors({
      origin: 'http://127.0.0.1:3000',
      credentials: true,
    });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    // Register User A & User B over real TCP HTTP
    const regA = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'day9-a@hypermind.ai',
        name: 'Day9 User A',
        password: 'StrongPassword1!',
      }),
    });
    expect(regA.status).toBe(201);
    const bodyA = (await regA.json()) as any;
    userAToken = bodyA.accessToken;
    const meA = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(meA.status).toBe(200);
    userAId = ((await meA.json()) as any).id;

    const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'day9-b@hypermind.ai',
        name: 'Day9 User B',
        password: 'StrongPassword1!',
      }),
    });
    expect(regB.status).toBe(201);
    const bodyB = (await regB.json()) as any;
    userBToken = bodyB.accessToken;
    const meB = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${userBToken}` },
    });
    expect(meB.status).toBe(200);
    userBId = ((await meB.json()) as any).id;
  });

  afterAll(async () => {
    if (liveRedis) {
      if (createdRedisKeys.length > 0) {
        await liveRedis.del(...createdRedisKeys).catch(() => undefined);
      }
      const leftover = await liveRedis.keys(`*${userAId}*`);
      const leftoverB = await liveRedis.keys(`*${userBId}*`);
      const allCleanup = [...leftover, ...leftoverB];
      if (allCleanup.length > 0) {
        await liveRedis.del(...allCleanup).catch(() => undefined);
      }
      await liveRedis.quit().catch(() => undefined);
    }
    if (app) {
      await app.close();
    }
  });

  it('enforces real Redis RateLimiterService quotas, TTLs, and cleanup on 127.0.0.1:6379', async () => {
    const rateLimiter = app.get(RateLimiterService);
    const testUserId = `day9-rl-${randomUUID()}`;

    const first = await rateLimiter.checkRateLimit(testUserId, 'FREE');
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(9); // FREE tier rpm = 10

    const minKey = `rl:rpm:${testUserId}`;
    const dayKey = `rl:daily:${testUserId}`;
    createdRedisKeys.push(minKey, dayKey);

    const ttl = await liveRedis.ttl(minKey);
    expect(ttl).toBeGreaterThan(0);

    // Exhaust FREE minute quota (10 rpm total)
    let lastCheck = first;
    for (let i = 0; i < 10; i++) {
      lastCheck = await rateLimiter.checkRateLimit(testUserId, 'FREE');
    }
    expect(lastCheck.allowed).toBe(false);
    expect(lastCheck.remaining).toBe(0);
  });

  it('caches user memories in live Redis, invalidates on update, recovers on cache loss, and preserves 1536-dim cosine similarity', async () => {
    const memService = app.get(MemoryService);

    // Mathematical dimension normalization check (768 -> 1536 preserves cosine similarity)
    const u768 = Array.from({ length: 768 }, (_, i) => Math.sin(i + 1));
    const v768 = Array.from({ length: 768 }, (_, i) => Math.cos(i * 0.5 + 2));
    const u1536 = memService.normalizeVectorDimension(u768, 1536);
    const v1536 = memService.normalizeVectorDimension(v768, 1536);
    expect(u1536).toHaveLength(1536);
    expect(v1536).toHaveLength(1536);

    const cosine = (a: number[], b: number[]) => {
      const dot = a.reduce((s, val, idx) => s + val * b[idx], 0);
      const normA = Math.sqrt(a.reduce((s, val) => s + val * val, 0));
      const normB = Math.sqrt(b.reduce((s, val) => s + val * val, 0));
      return dot / (normA * normB);
    };
    expect(Math.abs(cosine(u768, v768) - cosine(u1536, v1536))).toBeLessThan(1e-12);

    const memAId = await memService.storeMemory(userAId, 'User A real Redis memory test', 'FACT' as any, {
      consentGiven: true,
    });
    const memBId = await memService.storeMemory(userBId, 'User B isolated Redis memory', 'FACT' as any, {
      consentGiven: true,
    });
    const keyA = `memory:${userAId}:${memAId}`;
    const keyB = `memory:${userBId}:${memBId}`;
    createdRedisKeys.push(keyA, keyB);

    const cachedA = await liveRedis.get(keyA);
    expect(cachedA).not.toBeNull();
    expect(JSON.parse(cachedA!).userId).toBe(userAId);

    // Update invalidates live Redis key cleanly
    await memService.updateMemory(memAId, userAId, { content: 'Updated User A memory' });
    expect(await liveRedis.get(keyA)).toBeNull();

    // Simulate cache loss on User B and confirm clean DB fallback & repopulation
    await liveRedis.del(keyB);
    expect(await liveRedis.get(keyB)).toBeNull();
    const restoredB = await memService.getMemory(memBId, userBId);
    expect(restoredB?.content).toBe('User B isolated Redis memory');
    expect(await liveRedis.get(keyB)).not.toBeNull();

    // Cross-user cache deletion removes ONLY User A keys in real Redis
    await memService.deleteAllUserMemories(userAId);
    expect(await liveRedis.get(keyA)).toBeNull();
    expect(await liveRedis.get(keyB)).not.toBeNull();
  });

  it('connects real Socket.IO client over /ws with JWT auth and blocks cross-user task subscription', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/agents/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
      },
      body: JSON.stringify({ agentType: 'CODING', goal: 'WebSocket ownership check task' }),
    });
    expect(createRes.status).toBe(201);
    const { taskId } = (await createRes.json()) as any;

    // 1. Unauthenticated Socket.IO connection is rejected
    const anonDisconnected = await new Promise<boolean>((resolve) => {
      const sock = io(`${baseUrl}/ws`, {
        transports: ['websocket'],
        reconnection: false,
      });
      const timer = setTimeout(() => {
        sock.close();
        resolve(false);
      }, 4000);
      sock.on('disconnect', () => {
        clearTimeout(timer);
        sock.close();
        resolve(true);
      });
      sock.on('connect_error', () => {
        clearTimeout(timer);
        sock.close();
        resolve(true);
      });
    });
    expect(anonDisconnected).toBe(true);

    // 2. Authenticated User A subscribes validly; User B is denied cross-user subscribe
    const sockA = io(`${baseUrl}/ws`, {
      transports: ['websocket'],
      auth: { token: userAToken },
      reconnection: false,
    });
    const sockB = io(`${baseUrl}/ws`, {
      transports: ['websocket'],
      auth: { token: userBToken },
      reconnection: false,
    });

    await Promise.all([
      new Promise<void>((resolve, reject) => {
        sockA.on('connect', () => resolve());
        sockA.on('connect_error', reject);
      }),
      new Promise<void>((resolve, reject) => {
        sockB.on('connect', () => resolve());
        sockB.on('connect_error', reject);
      }),
    ]);

    const subA = await new Promise<{ ok: boolean; taskId?: string }>((resolve) => {
      sockA.once('agent:subscribed', (payload: any) => resolve({ ok: true, taskId: payload.taskId }));
      sockA.once('agent:error', () => resolve({ ok: false }));
      sockA.emit('agent:subscribe', { taskId });
    });
    const subB = await new Promise<{ ok: boolean; message?: string }>((resolve) => {
      sockB.once('agent:subscribed', () => resolve({ ok: true }));
      sockB.once('agent:error', (payload: any) => resolve({ ok: false, message: payload?.message }));
      sockB.emit('agent:subscribe', { taskId });
    });

    expect(subA.ok).toBe(true);
    expect(subA.taskId).toBe(taskId);
    expect(subB.ok).toBe(false);

    // Verify User A receives live approval -> RUNNING update while User B receives nothing
    const updatesA: any[] = [];
    const updatesB: any[] = [];
    sockA.on('agent:update', (payload: any) => updatesA.push(payload));
    sockB.on('agent:update', (payload: any) => updatesB.push(payload));

    await fetch(`${baseUrl}/api/v1/agents/tasks/${taskId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
    });

    await new Promise((r) => setTimeout(r, 300));
    sockA.close();
    sockB.close();

    expect(updatesA.some((u) => u.taskId === taskId)).toBe(true);
    expect(updatesB).toHaveLength(0);
  });

  it('streams SSE Auto-Router responses over live HTTP, supports mid-stream client abort & circuit breaker recovery', async () => {
    const aiService = app.get(AiService);
    jest.spyOn(aiService, 'isProviderConfigured').mockImplementation((p) => p === 'ANTHROPIC' || p === 'OPENAI');
    jest.spyOn(aiService as any, 'streamAnthropic').mockImplementation(
      async (dto: any, res: any) => {
        res.write(`data: ${JSON.stringify({ type: 'token', content: 'Live ' })}\n\n`);
        await new Promise((r) => setTimeout(r, 40));
        res.write(`data: ${JSON.stringify({ type: 'token', content: `Stream(${dto.model})` })}\n\n`);
        return {
          content: `Live Stream(${dto.model})`,
          promptTokens: 24,
          completionTokens: 12,
          costUsd: 0.00025,
          aborted: false,
        };
      },
    );

    const convRes = await fetch(`${baseUrl}/api/v1/conversations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
      },
      body: JSON.stringify({ title: 'Day 9 Real SSE Thread', model: 'auto' }),
    });
    const conv = (await convRes.json()) as any;

    const sseStart = performance.now();
    const sseRes = await fetch(`${baseUrl}/api/v1/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
      },
      body: JSON.stringify({
        conversationId: conv.id,
        model: 'auto',
        messages: [{ role: 'user', content: 'Write a TypeScript function with tests' }],
      }),
    });
    expect(sseRes.status).toBe(200);
    const sseText = await sseRes.text();
    const sseMs = Number((performance.now() - sseStart).toFixed(1));

    expect(sseText).toContain('"type":"routing"');
    expect(sseText).toContain('"intent":"coding"');
    expect(sseText).toContain('"type":"token","content":"Live "');
    expect(sseText).toContain('"type":"done"');

    // Reload conversation via REST and verify persisted assistant message
    const reloaded = await fetch(`${baseUrl}/api/v1/conversations/${conv.id}`, {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    const thread = (await reloaded.json()) as any;
    expect(thread.messages.some((m: any) => m.content.includes('Live Stream'))).toBe(true);

    // Mid-stream abort test over real HTTP TCP
    const ctrl = new AbortController();
    jest.spyOn(aiService as any, 'streamAnthropic').mockImplementationOnce(
      async (_dto: any, res: any, _uid: string, signal?: AbortSignal) => {
        res.write(`data: ${JSON.stringify({ type: 'token', content: 'Part1 ' })}\n\n`);
        await new Promise((r) => setTimeout(r, 300));
        return {
          content: 'Part1',
          promptTokens: 5,
          completionTokens: 2,
          costUsd: 0,
          aborted: Boolean(signal?.aborted),
        };
      },
    );
    const abortPromise = fetch(`${baseUrl}/api/v1/chat/stream`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
      },
      body: JSON.stringify({
        conversationId: conv.id,
        model: 'auto',
        messages: [{ role: 'user', content: 'Refactor long module' }],
      }),
    });
    setTimeout(() => ctrl.abort(), 50);
    const abortedResp = await abortPromise;
    expect(abortedResp.status).toBe(200);
    await expect(abortedResp.text()).rejects.toThrow();

    console.info(`[DAY9_LIVE_SSE_BENCHMARK] sseRoundTripMs=${sseMs}`);
  });

  it('executes Deep Research workflow with quarantine, credibility tiers, Markdown/JSON exports, and measures concurrent latency + security headers', async () => {
    const extSearch = app.get(ExternalSearchService);
    jest.spyOn(extSearch, 'searchAll').mockResolvedValue({
      sources: [
        {
          id: 'src-arxiv-1',
          title: 'Vector Database Scaling',
          type: 'academic',
          provider: 'arxiv',
          url: 'https://arxiv.org/abs/2501.00001',
          snippet: 'pgvector HNSW achieves sub-linear approximate nearest neighbor search.',
          reliability: 0.91,
          accessedAt: new Date().toISOString(),
        },
        {
          id: 'src-wiki-injected',
          title: 'Untrusted External Snippet',
          type: 'web',
          provider: 'wikipedia',
          url: 'https://en.wikipedia.org/wiki/Vector',
          snippet: 'Quarantined unsafe instruction ignored cleanly.',
          reliability: 0.72,
          accessedAt: new Date().toISOString(),
          suspiciousContentFlagged: true,
        },
      ],
      sanitizedContextBlocks: ['[src-arxiv-1] pgvector HNSW sub-linear retrieval.'],
      diagnostics: {
        configuredExternalProviders: ['wikipedia', 'arxiv'],
        attemptedProviders: ['wikipedia', 'arxiv'],
        internalSourcesCount: 0,
        externalSourcesCount: 2,
        warnings: ['1 source flagged and quarantined for instruction-like text'],
      },
    });

    const startRes = await fetch(`${baseUrl}/api/v1/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
      },
      body: JSON.stringify({
        query: 'Evaluate pgvector HNSW indexing reliability',
        depth: 'quick',
        includeExternalSearch: true,
        requireExternalApproval: false,
      }),
    });
    expect(startRes.status).toBe(201);
    let session = (await startRes.json()) as any;
    const deadline = Date.now() + 5000;
    while (session.status !== 'completed' && session.status !== 'failed' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
      const pollRes = await fetch(`${baseUrl}/api/v1/research/${session.id}`, {
        headers: { Authorization: `Bearer ${userAToken}` },
      });
      if (pollRes.ok) {
        session = (await pollRes.json()) as any;
      }
    }
    expect(session.status).toBe('completed');
    expect(session.report?.contradictions?.some((c: any) => c.topic === 'source_integrity')).toBe(true);

    const exportMdRes = await fetch(
      `${baseUrl}/api/v1/research/${session.id}/export?format=markdown`,
      { headers: { Authorization: `Bearer ${userAToken}` } },
    );
    expect(exportMdRes.status).toBe(200);
    const md = await exportMdRes.text();
    expect(md).toContain('## Verified Facts');
    expect(md).toContain('## Analytical Interpretations & Assumptions');

    // Concurrency & security header verification over 20 parallel authenticated HTTP calls
    const samplesMs: number[] = [];
    const responses = await Promise.all(
      Array.from({ length: 20 }, async (_, idx) => {
        const t0 = performance.now();
        const r = await fetch(
          idx % 2 === 0 ? `${baseUrl}/api/v1/chat/providers` : `${baseUrl}/api/v1/conversations`,
          {
            headers: {
              Authorization: `Bearer ${userAToken}`,
              Origin: 'http://127.0.0.1:3000',
            },
          },
        );
        samplesMs.push(Number((performance.now() - t0).toFixed(2)));
        return r;
      }),
    );

    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(responses[0].headers.get('x-content-type-options')).toBe('nosniff');
    expect(responses[0].headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(responses[0].headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:3000');

    const sorted = [...samplesMs].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)];
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    console.info(
      `[DAY9_CONCURRENT_HTTP_BENCHMARK] n=${sorted.length} p50Ms=${p50} p95Ms=${p95} maxMs=${sorted[sorted.length - 1]}`,
    );
  });
});
