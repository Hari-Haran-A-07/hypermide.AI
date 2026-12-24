// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 7 HTTP Application Integration E2E Suite
// Runs real NestJS AppModule + Guards + Pipes + Controllers against
// stateful in-memory Prisma & Redis doubles (PostgreSQL & Redis are not
// running in offline sandbox; live DB tests are documented as separate).
// ───────────────────────────────────────────────────────────

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { randomUUID } from 'crypto';

// Mock ioredis BEFORE importing AppModule so RedisModule uses in-memory storage
const redisMemoryStore = new Map<string, string>();
jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => ({
    get: jest.fn(async (key: string) => redisMemoryStore.get(key) ?? null),
    set: jest.fn(async (key: string, val: string) => {
      redisMemoryStore.set(key, val);
      return 'OK';
    }),
    setex: jest.fn(async (key: string, _ttl: number, val: string) => {
      redisMemoryStore.set(key, val);
      return 'OK';
    }),
    del: jest.fn(async (...keys: string[]) => {
      let count = 0;
      for (const k of keys) {
        if (redisMemoryStore.delete(k)) count++;
      }
      return count;
    }),
    incr: jest.fn(async (key: string) => {
      const next = Number(redisMemoryStore.get(key) ?? '0') + 1;
      redisMemoryStore.set(key, String(next));
      return next;
    }),
    expire: jest.fn(async () => 1),
    on: jest.fn(),
    quit: jest.fn(async () => 'OK'),
    disconnect: jest.fn(),
  }));
});

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { AiService } from '../src/modules/ai/ai.service';

interface InMemoryStore {
  users: any[];
  conversations: any[];
  messages: any[];
  agentTasks: any[];
  executionLogs: any[];
  memories: any[];
  usageRecords: any[];
}

function createStatefulMockPrisma() {
  const store: InMemoryStore = {
    users: [],
    conversations: [],
    messages: [],
    agentTasks: [],
    executionLogs: [],
    memories: [],
    usageRecords: [],
  };

  return {
    store,
    $connect: jest.fn(async () => undefined),
    $disconnect: jest.fn(async () => undefined),
    user: {
      findUnique: jest.fn(async ({ where, select }: any) => {
        const user =
          store.users.find(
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
        const now = new Date();
        const created = {
          id: randomUUID(),
          email: data.email,
          name: data.name,
          avatarUrl: null,
          passwordHash: data.passwordHash,
          refreshTokenHash: null,
          failedLoginAttempts: 0,
          lastLoginAt: null,
          byokEnabled: false,
          systemPrompt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          subscription: {
            tier: data.subscription?.create?.tier ?? 'FREE',
            monthlyTokenBudget: BigInt(100000),
          },
        };
        store.users.push(created);
        return created;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const user = store.users.find((u) => u.id === where.id);
        if (!user) throw new Error('User not found');
        if (data.failedLoginAttempts?.increment) {
          user.failedLoginAttempts += data.failedLoginAttempts.increment;
        }
        Object.assign(user, {
          ...data,
          ...(data.failedLoginAttempts?.increment
            ? { failedLoginAttempts: user.failedLoginAttempts }
            : {}),
          updatedAt: new Date(),
        });
        return user;
      }),
    },
    conversation: {
      findMany: jest.fn(async ({ where, include }: any) => {
        const matches = store.conversations.filter(
          (c) =>
            c.userId === where.userId &&
            c.deletedAt === null &&
            (where.isArchived === undefined || c.isArchived === where.isArchived) &&
            (!where.title?.contains ||
              c.title.toLowerCase().includes(where.title.contains.toLowerCase())),
        );
        return matches.map((c) => ({
          ...c,
          ...(include?.messages
            ? {
                messages: store.messages
                  .filter((m) => m.conversationId === c.id && m.deletedAt === null)
                  .slice(-1),
              }
            : {}),
          ...(include?._count
            ? {
                _count: {
                  messages: store.messages.filter(
                    (m) => m.conversationId === c.id && m.deletedAt === null,
                  ).length,
                },
              }
            : {}),
        }));
      }),
      count: jest.fn(async ({ where }: any) =>
        store.conversations.filter(
          (c) => c.userId === where.userId && c.deletedAt === null,
        ).length,
      ),
      create: jest.fn(async ({ data }: any) => {
        const now = new Date();
        const conv = {
          id: randomUUID(),
          userId: data.userId,
          title: data.title ?? 'New Conversation',
          model: data.model ?? 'gpt-4o',
          provider: data.provider ?? 'OPENAI',
          systemPrompt: data.systemPrompt ?? null,
          isPinned: false,
          isArchived: false,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        store.conversations.push(conv);
        return conv;
      }),
      findFirst: jest.fn(async ({ where, include }: any) => {
        const conv =
          store.conversations.find(
            (c) =>
              c.id === where.id &&
              c.userId === where.userId &&
              c.deletedAt === null,
          ) ?? null;
        if (!conv) return null;
        if (include?.messages) {
          return {
            ...conv,
            messages: store.messages.filter(
              (m) => m.conversationId === conv.id && m.deletedAt === null,
            ),
          };
        }
        return conv;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const conv = store.conversations.find((c) => c.id === where.id);
        if (!conv) throw new Error('Conversation not found');
        Object.assign(conv, data, { updatedAt: new Date() });
        return conv;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const conv of store.conversations) {
          if (conv.id === where.id) {
            Object.assign(conv, data);
            count++;
          }
        }
        return { count };
      }),
    },
    message: {
      create: jest.fn(async ({ data }: any) => {
        const msg = {
          id: randomUUID(),
          conversationId: data.conversationId,
          role: data.role,
          content: data.content,
          model: data.model ?? null,
          provider: data.provider ?? null,
          promptTokens: data.promptTokens ?? 0,
          completionTokens: data.completionTokens ?? 0,
          totalTokens: data.totalTokens ?? 0,
          latencyMs: data.latencyMs ?? null,
          finishReason: data.finishReason ?? null,
          createdAt: new Date(),
          deletedAt: null,
        };
        store.messages.push(msg);
        return msg;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        store.messages.filter(
          (m) => m.conversationId === where.conversationId && m.deletedAt === null,
        ),
      ),
    },
    agentTask: {
      findMany: jest.fn(async ({ where }: any) =>
        store.agentTasks.filter((t) => !where?.userId || t.userId === where.userId),
      ),
      findFirst: jest.fn(async ({ where }: any) =>
        store.agentTasks.find(
          (t) =>
            (!where.id || t.id === where.id) &&
            (!where.userId || t.userId === where.userId),
        ) ?? null,
      ),
      count: jest.fn(async ({ where }: any) =>
        store.agentTasks.filter(
          (t) =>
            (!where?.userId || t.userId === where.userId) &&
            (!where?.status || t.status === where.status),
        ).length,
      ),
      create: jest.fn(async ({ data }: any) => {
        const task = {
          id: data.id ?? randomUUID(),
          createdAt: new Date(),
          startedAt: null,
          completedAt: null,
          ...data,
        };
        store.agentTasks.push(task);
        return task;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const task = store.agentTasks.find((t) => t.id === where.id);
        if (!task) throw new Error('Task not found');
        Object.assign(task, data);
        return task;
      }),
    },
    executionLog: {
      create: jest.fn(async ({ data }: any) => {
        const log = { id: randomUUID(), createdAt: new Date(), ...data };
        store.executionLogs.push(log);
        return log;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        store.executionLogs.filter((l) => !where?.taskId || l.taskId === where.taskId),
      ),
    },
    memoryRecord: {
      create: jest.fn(async ({ data }: any) => {
        const mem = {
          id: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          ...data,
        };
        store.memories.push(mem);
        return mem;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        store.memories.filter(
          (m) => m.userId === where.userId && m.deletedAt === null,
        ),
      ),
      findFirst: jest.fn(async ({ where }: any) =>
        store.memories.find(
          (m) =>
            m.id === where.id && m.userId === where.userId && m.deletedAt === null,
        ) ?? null,
      ),
      count: jest.fn(async ({ where }: any) =>
        store.memories.filter(
          (m) => m.userId === where.userId && m.deletedAt === null,
        ).length,
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const mem = store.memories.find((m) => m.id === where.id);
        if (mem) Object.assign(mem, data);
        return mem;
      }),
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    usageRecord: {
      create: jest.fn(async ({ data }: any) => {
        const rec = { id: randomUUID(), createdAt: new Date(), ...data };
        store.usageRecords.push(rec);
        return rec;
      }),
      findMany: jest.fn(async ({ where }: any) =>
        store.usageRecords.filter((r) => r.userId === where.userId),
      ),
    },
  };
}

describe('Day 7 Full HTTP API Integration (E2E with Stateful In-Memory Prisma & Redis Doubles)', () => {
  let app: INestApplication;
  let mockPrisma: ReturnType<typeof createStatefulMockPrisma>;

  let userAToken = '';
  let userARefresh = '';
  let userBToken = '';
  let conversationId = '';

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = 'e2e-access-secret-min-32-characters-long';
    process.env.JWT_REFRESH_SECRET = 'e2e-refresh-secret-min-32-characters-long';
    process.env.THROTTLE_TTL = '60';
    process.env.THROTTLE_LIMIT = '200';
    process.env.NODE_ENV = 'test';

    mockPrisma = createStatefulMockPrisma();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated requests to protected routes with HTTP 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);
    await request(app.getHttpServer()).get('/api/v1/conversations').expect(401);
    await request(app.getHttpServer()).get('/api/v1/usage/summary').expect(401);
    await request(app.getHttpServer()).get('/api/v1/agents').expect(401);
    await request(app.getHttpServer()).post('/api/v1/chat/stream').send({ model: 'gpt-4o', messages: [] }).expect(401);
  });

  it('registers users, prevents case-insensitive duplicates, validates DTOs, logs in, refreshes & logs out', async () => {
    // DTO whitelist enforcement
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'ada@hypermind.ai',
        name: 'Ada Lovelace',
        password: 'StrongPassword1!',
        unexpectedField: 'hack',
      })
      .expect(400);

    // Valid register User A
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'Ada@HyperMind.ai',
        name: 'Ada Lovelace',
        password: 'StrongPassword1!',
      })
      .expect(201);

    expect(regA.body.accessToken).toBeDefined();
    expect(regA.body.refreshToken).toBeDefined();
    userAToken = regA.body.accessToken;
    userARefresh = regA.body.refreshToken;

    // Duplicate email with different case returns 409
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'ada@hypermind.ai',
        name: 'Duplicate',
        password: 'StrongPassword1!',
      })
      .expect(409);

    // Invalid password rejected with 401
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'ada@hypermind.ai', password: 'WrongPassword!' })
      .expect(401);

    // Valid login
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'ADA@hypermind.ai', password: 'StrongPassword1!' })
      .expect(200);
    userAToken = loginA.body.accessToken;
    userARefresh = loginA.body.refreshToken;

    // Refresh rotation
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${userARefresh}`)
      .expect(200);
    userAToken = refreshRes.body.accessToken;
    userARefresh = refreshRes.body.refreshToken;

    // Register User B for cross-user isolation tests
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'bob@hypermind.ai',
        name: 'Bob Builder',
        password: 'StrongPassword1!',
      })
      .expect(201);
    userBToken = regB.body.accessToken;
  });

  it('returns profile (with serialized budget), updates profile, and fetches real notifications', async () => {
    const profileRes = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    expect(profileRes.body.email).toBe('ada@hypermind.ai');
    expect(profileRes.body.subscription).toEqual({
      tier: 'FREE',
      monthlyTokenBudget: 100000,
    });

    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Ada Byron', systemPrompt: 'Answer with rigor.' })
      .expect(200);
    expect(patchRes.body.name).toBe('Ada Byron');

    const notifRes = await request(app.getHttpServer())
      .get('/api/v1/users/me/notifications')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(Array.isArray(notifRes.body)).toBe(true);
  });

  it('creates, lists, updates, isolates, and deletes conversations & messages', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Quantum Architecture', model: 'gpt-4o' })
      .expect(201);
    conversationId = created.body.id;
    expect(conversationId).toBeDefined();

    // User B cannot access User A's conversation or post messages into it
    await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ role: 'USER', content: 'Attempt cross-user injection' })
      .expect(404);

    // User A posts message & lists
    await request(app.getHttpServer())
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ role: 'USER', content: 'First message in thread' })
      .expect(201);

    const msgs = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}/messages`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(msgs.body).toHaveLength(1);
    expect(msgs.body[0].content).toBe('First message in thread');

    // Rename & list
    const renamed = await request(app.getHttpServer())
      .patch(`/api/v1/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Updated Quantum Thread', isPinned: true })
      .expect(200);
    expect(renamed.body.title).toBe('Updated Quantum Thread');

    const listA = await request(app.getHttpServer())
      .get('/api/v1/conversations')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(listA.body.total).toBe(1);
  });

  it('streams SSE chat with mocked provider + ContextService and persists assistant reply', async () => {
    const aiService = app.get(AiService);
    jest.spyOn(aiService, 'isProviderConfigured').mockImplementation((p) => p === 'OPENAI');
    jest.spyOn(aiService as any, 'streamOpenAICompatible').mockImplementation(
      async (_client: any, _dto: any, res: any, userId: string) => {
        res.write(`data: ${JSON.stringify({ type: 'token', content: 'Hello ' })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'token', content: 'from OpenAI!' })}\n\n`);
        await mockPrisma.usageRecord.create({
          data: {
            userId,
            provider: 'OPENAI',
            model: 'gpt-4o',
            promptTokens: 12,
            completionTokens: 8,
            totalTokens: 20,
            costUsd: 0.00011,
          },
        });
        return {
          content: 'Hello from OpenAI!',
          promptTokens: 12,
          completionTokens: 8,
          costUsd: 0.00011,
          aborted: false,
        };
      },
    );

    const sseRes = await request(app.getHttpServer())
      .post('/api/v1/chat/stream')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        conversationId,
        model: 'gpt-4o',
        messages: [
          { role: 'user', content: 'First message in thread' },
          { role: 'user', content: 'Say hello from OpenAI' },
        ],
      })
      .expect(200);

    expect(sseRes.headers['content-type']).toContain('text/event-stream');
    expect(sseRes.text).toContain('"type":"token","content":"Hello "');
    expect(sseRes.text).toContain('"type":"done"');
    expect(sseRes.text).toContain(conversationId);

    const thread = await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(thread.body.messages.some((m: any) => m.content === 'Hello from OpenAI!')).toBe(true);

    // Usage endpoint reflects persisted usage
    const usageRes = await request(app.getHttpServer())
      .get('/api/v1/usage/summary')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(usageRes.body.totalTokens).toBe(20);
    expect(usageRes.body.totalCost).toBeCloseTo(0.00011, 6);
  });

  it('returns genuine HTTP 404 for missing agent tasks and enforces user isolation on memory/tasks', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/agents/tasks/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(404);

    // Memory isolation
    const memRes = await request(app.getHttpServer())
      .post('/api/v1/memory')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        content: 'User A strictly private research preference',
        type: 'PREFERENCE',
        scope: 'LONG_TERM',
        consentGiven: true,
      })
      .expect(201);

    const listB = await request(app.getHttpServer())
      .get('/api/v1/memory')
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);
    expect(listB.body.memories).toHaveLength(0);

    await request(app.getHttpServer())
      .delete(`/api/v1/memory/${memRes.body.id}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);
  });

  it('soft deletes conversation and invalidates refresh token on logout', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(204);

    // Refresh token no longer accepted after logout
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${userARefresh}`)
      .expect(401);
  });

  it('enforces ThrottlerGuard HTTP 429 rate limiting on auth login endpoint', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'throttle-check@hypermind.ai', password: 'WrongPassword!' });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });
});
