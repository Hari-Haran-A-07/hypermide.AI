// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 9 Live PostgreSQL + pgvector + Live Wikipedia/arXiv Research Suite
// Connects AppModule directly to REAL PostgreSQL 16 (pgvector), REAL Docker Redis,
// and REAL public external search endpoints (Wikipedia + arXiv) — ZERO Prisma mocks.
// ───────────────────────────────────────────────────────────

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import compression from 'compression';
import Redis from 'ioredis';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { MemoryService } from '../src/modules/memory/memory.service';
import { MemoryScope, MemoryType } from '../src/modules/memory/types';
import { ExternalSearchService } from '../src/modules/research/external-search.service';

describe('Day 9 Live PostgreSQL + pgvector + Live External Research', () => {
  const prevDbUrl = process.env.DATABASE_URL;
  const prevRedisUrl = process.env.REDIS_URL;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAccessSecret = process.env.JWT_ACCESS_SECRET;
  const prevRefreshSecret = process.env.JWT_REFRESH_SECRET;
  const prevThrottleTtl = process.env.THROTTLE_TTL;
  const prevThrottleLimit = process.env.THROTTLE_LIMIT;

  let app: INestApplication;
  let prisma: PrismaService;
  let memoryService: MemoryService;
  let externalSearch: ExternalSearchService;
  let redis: Redis;
  let baseUrl: string;

  async function bootApp(): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const instance = moduleRef.createNestApplication();
    instance.use(helmet());
    instance.use(compression());
    instance.enableCors({ origin: 'http://127.0.0.1:3000', credentials: true });
    instance.setGlobalPrefix('api/v1');
    instance.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await instance.listen(0, '127.0.0.1');
    return instance;
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://hypermind:password@127.0.0.1:5432/hypermind';
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    process.env.JWT_ACCESS_SECRET = 'day9-live-pg-access-secret-minimum-32-chars';
    process.env.JWT_REFRESH_SECRET = 'day9-live-pg-refresh-secret-minimum-32-chars';
    process.env.THROTTLE_TTL = '60';
    process.env.THROTTLE_LIMIT = '500';

    redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2 });
    app = await bootApp();
    prisma = app.get(PrismaService);
    memoryService = app.get(MemoryService);
    externalSearch = app.get(ExternalSearchService);

    await prisma.cleanDatabase();
    const addr = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.cleanDatabase();
      }
      if (redis) {
        const patterns = ['memory:*', 'research:*', 'rl:*'];
        for (const pattern of patterns) {
          const keys = await redis.keys(pattern);
          if (keys.length > 0) await redis.del(...keys);
        }
      }
    } finally {
      if (app) await app.close();
      if (redis) await redis.quit();
      process.env.DATABASE_URL = prevDbUrl;
      process.env.REDIS_URL = prevRedisUrl;
      process.env.NODE_ENV = prevNodeEnv;
      process.env.JWT_ACCESS_SECRET = prevAccessSecret;
      process.env.JWT_REFRESH_SECRET = prevRefreshSecret;
      process.env.THROTTLE_TTL = prevThrottleTtl;
      process.env.THROTTLE_LIMIT = prevThrottleLimit;
    }
  });

  it('verifies real PostgreSQL pgvector extensions, soft-delete scoping, hard delete, and persistence across restart', async () => {
    const extRows = await prisma.$queryRaw<Array<{ extname: string; extversion: string }>>`
      SELECT extname, extversion FROM pg_extension
      WHERE extname IN ('vector', 'pg_trgm', 'uuid-ossp')
      ORDER BY extname
    `;
    expect(extRows.map((r) => r.extname)).toEqual(['pg_trgm', 'uuid-ossp', 'vector']);

    // Register User A & create real conversation + message
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pg-user-a@hypermind.ai',
        password: 'StrongPassword9!',
        name: 'Postgres User A',
      }),
    });
    expect(regRes.status).toBe(201);
    const { accessToken: tokenA } = (await regRes.json()) as { accessToken: string };

    const meRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(meRes.status).toBe(200);
    const userA = (await meRes.json()) as { id: string; email: string };

    // Create two conversations + messages, soft-delete one via Prisma middleware
    const softConv = await prisma.conversation.create({
      data: { userId: userA.id, title: 'To Soft Delete', model: 'auto' },
    });
    await prisma.conversation.delete({ where: { id: softConv.id } });

    const visibleSoft = await prisma.conversation.findFirst({ where: { id: softConv.id } });
    expect(visibleSoft).toBeNull();
    const rawSoft = await prisma.$queryRaw<Array<{ deletedAt: Date | null }>>`
      SELECT "deletedAt" FROM conversations WHERE id = ${softConv.id}::uuid
    `;
    expect(rawSoft).toHaveLength(1);
    expect(rawSoft[0].deletedAt).not.toBeNull();

    // Non-soft-delete model (AgentTask) hard-deletes cleanly without Unknown argument deletedAt
    const tempTask = await prisma.agentTask.create({
      data: { userId: userA.id, agentType: 'CODING', goal: 'Hard delete validation' },
    });
    await prisma.agentTask.delete({ where: { id: tempTask.id } });
    const rawTask = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM agent_tasks WHERE id = ${tempTask.id}::uuid
    `;
    expect(rawTask).toHaveLength(0);

    // Persist an active conversation + message, reboot NestJS app, and verify session/readback
    const activeConvRes = await fetch(`${baseUrl}/api/v1/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ title: 'Persistent Postgres Thread', model: 'auto' }),
    });
    expect(activeConvRes.status).toBe(201);
    const activeConv = (await activeConvRes.json()) as { id: string };

    await prisma.message.create({
      data: {
        conversationId: activeConv.id,
        role: 'USER',
        content: 'Verify Postgres persistence after NestJS restart',
      },
    });

    // Reboot NestJS backend cleanly against the same live Postgres instance
    await app.close();
    app = await bootApp();
    prisma = app.get(PrismaService);
    memoryService = app.get(MemoryService);
    externalSearch = app.get(ExternalSearchService);
    const addr2 = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr2.port}`;

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pg-user-a@hypermind.ai', password: 'StrongPassword9!' }),
    });
    expect(loginRes.status).toBe(200);
    const { accessToken: tokenA2 } = (await loginRes.json()) as { accessToken: string };

    const convReadRes = await fetch(`${baseUrl}/api/v1/conversations/${activeConv.id}`, {
      headers: { Authorization: `Bearer ${tokenA2}` },
    });
    expect(convReadRes.status).toBe(200);
    const reloadedConv = (await convReadRes.json()) as {
      id: string;
      messages: Array<{ content: string }>;
    };
    expect(reloadedConv.messages.some((m) => m.content.includes('Verify Postgres persistence'))).toBe(true);
  });

  it('stores 1536-dim vectors in real pgvector, ranks cosine similarity (<=>), enforces user isolation, and recovers on Redis flush', async () => {
    const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'pg-user-b@hypermind.ai',
        password: 'StrongPassword9!',
        name: 'Postgres User B',
      }),
    });
    expect(regB.status).toBe(201);
    const { accessToken: tokenB } = (await regB.json()) as { accessToken: string };

    const loginA = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pg-user-a@hypermind.ai', password: 'StrongPassword9!' }),
    });
    const { accessToken: tokenA } = (await loginA.json()) as { accessToken: string };

    const [meA, meB] = await Promise.all([
      fetch(`${baseUrl}/api/v1/users/me`, { headers: { Authorization: `Bearer ${tokenA}` } }).then((r) => r.json()) as Promise<{ id: string }>,
      fetch(`${baseUrl}/api/v1/users/me`, { headers: { Authorization: `Bearer ${tokenB}` } }).then((r) => r.json()) as Promise<{ id: string }>,
    ]);

    // Deterministic unit-test embeddings testing REAL SQL pgvector storage + <=> cosine distance + 768->1536 alignment
    const hasEmbSpy = jest
      .spyOn(memoryService as unknown as { hasEmbeddingProvider: () => boolean }, 'hasEmbeddingProvider')
      .mockReturnValue(true);
    const genEmbSpy = jest
      .spyOn(memoryService as unknown as { generateEmbedding: (t: string) => Promise<number[]> }, 'generateEmbedding')
      .mockImplementation(async (text: string) => {
        if (text.includes('pgvector indexing query')) {
          const v = Array.from({ length: 768 }, (_, i) => (i === 0 ? 0.98 : i === 1 ? 0.2 : 0));
          return memoryService.normalizeVectorDimension(v);
        }
        if (text.toLowerCase().includes('hnsw') || text.toLowerCase().includes('confidential')) {
          const v = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
          return memoryService.normalizeVectorDimension(v);
        }
        const v = Array.from({ length: 768 }, (_, i) => (i === 1 ? 1 : 0));
        return memoryService.normalizeVectorDimension(v);
      });

    try {
      const storeStart = performance.now();
      const memA1 = await memoryService.storeMemory(
        meA.id,
        'pgvector HNSW approximate nearest neighbor index cuts latency',
        MemoryType.FACT,
        { scope: MemoryScope.LONG_TERM, consentGiven: true },
      );
      const memA2 = await memoryService.storeMemory(
        meA.id,
        'NestJS JWT guards validate authenticated bearer requests',
        MemoryType.FACT,
        { scope: MemoryScope.LONG_TERM, consentGiven: true },
      );
      const memB1 = await memoryService.storeMemory(
        meB.id,
        'Confidential User B secret vector HNSW record',
        MemoryType.FACT,
        { scope: MemoryScope.LONG_TERM, consentGiven: true },
      );
      const storeMs = Number((performance.now() - storeStart).toFixed(2));

      // Verify SQL embedding column actually populated cleanly in Postgres (no silent fallback)
      const vecCheck = await prisma.$queryRaw<Array<{ has_vec: boolean }>>`
        SELECT (embedding IS NOT NULL) AS has_vec
        FROM memory_records
        WHERE id = ${memA1}::uuid AND "userId" = ${meA.id}::uuid
      `;
      expect(vecCheck[0]?.has_vec).toBe(true);

      const searchStart = performance.now();
      const hits = await memoryService.searchRelevantMemories(meA.id, 'pgvector indexing query', 5);
      const searchMs = Number((performance.now() - searchStart).toFixed(2));
      console.info(`[DAY9_LIVE_PGVECTOR_BENCHMARK] store3Ms=${storeMs} vectorSearchMs=${searchMs}`);

      expect(hits.map((h) => h.id)).toContain(memA1);
      expect(hits.map((h) => h.id)).toContain(memA2);
      expect(hits.map((h) => h.id)).not.toContain(memB1);
      expect(hits[0].id).toBe(memA1);
      expect(hits[0].similarity).toBeGreaterThan(0.95);
      expect(hits[0].similarity).toBeGreaterThan(hits[1].similarity);

      // Verify Redis cache invalidation on update + cache-loss recovery from Postgres
      await memoryService.updateMemory(memA1, meA.id, {
        content: 'Updated pgvector HNSW approximate nearest neighbor strategy',
      });
      const cachedAfterUpdate = await redis.get(`memory:${meA.id}:${memA1}`);
      expect(cachedAfterUpdate).toBeNull();

      const recovered = await memoryService.getMemory(memA1, meA.id);
      expect(recovered?.content).toContain('Updated pgvector HNSW');

      // Delete Redis cache key and verify Postgres recovery again
      await redis.del(`memory:${meA.id}:${memA1}`);
      const recoveredWithoutRedis = await memoryService.getMemory(memA1, meA.id);
      expect(recoveredWithoutRedis?.content).toContain('Updated pgvector HNSW');

      // Cross-user isolation check
      expect(await memoryService.getMemory(memB1, meA.id)).toBeNull();
    } finally {
      hasEmbSpy.mockRestore();
      genEmbSpy.mockRestore();
    }
  });

  it('executes LIVE external research against real Wikipedia & arXiv HTTPS APIs, persists to Postgres, and exports verified reports', async () => {
    const loginA = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pg-user-a@hypermind.ai', password: 'StrongPassword9!' }),
    });
    const { accessToken: tokenA } = (await loginA.json()) as { accessToken: string };
    const loginB = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pg-user-b@hypermind.ai', password: 'StrongPassword9!' }),
    });
    const { accessToken: tokenB } = (await loginB.json()) as { accessToken: string };

    const meA = (await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    }).then((r) => r.json())) as { id: string };

    // 1. Direct live ExternalSearchService call (REAL Wikipedia + arXiv HTTPS, zero mocks)
    const liveSearchStart = performance.now();
    const extResult = await externalSearch.searchAll(meA.id, 'Hierarchical navigable small world', {
      includeExternal: true,
      maxPerProvider: 3,
    });
    const liveSearchMs = Number((performance.now() - liveSearchStart).toFixed(2));
    expect(extResult.diagnostics.attemptedProviders).toContain('wikipedia');
    expect(extResult.diagnostics.attemptedProviders).toContain('arxiv');
    expect(extResult.sources.length).toBeGreaterThanOrEqual(2);
    expect(extResult.sources.some((s) => s.provider === 'wikipedia' && s.url?.startsWith('https://en.wikipedia.org/'))).toBe(true);
    expect(extResult.sources.some((s) => s.provider === 'arxiv' && s.url?.startsWith('https://arxiv.org/'))).toBe(true);
    console.info(
      `[DAY9_LIVE_EXTERNAL_RESEARCH] liveSearchMs=${liveSearchMs} sources=${extResult.sources.length} providers=${extResult.sources.map((s) => s.provider).join(',')}`,
    );

    // 2. Full REST ResearchService orchestration persisted in real Postgres + Redis using real external search
    const startRes = await fetch(`${baseUrl}/api/v1/research`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        query: 'Hierarchical navigable small world vector search',
        depth: 'quick',
        includeExternalSearch: true,
        requireExternalApproval: false,
      }),
    });
    expect(startRes.status).toBe(201);
    let session = (await startRes.json()) as {
      id: string;
      status: string;
      report?: {
        sources: Array<{ provider: string; url?: string }>;
        verifiedFacts?: unknown[];
        findings: unknown[];
      };
    };

    const deadline = Date.now() + 20000;
    while (session.status !== 'completed' && session.status !== 'failed' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
      const pollRes = await fetch(`${baseUrl}/api/v1/research/${session.id}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      if (pollRes.ok) {
        session = (await pollRes.json()) as typeof session;
      }
    }

    expect(session.status).toBe('completed');
    expect((session.report?.sources.length ?? 0)).toBeGreaterThanOrEqual(2);
    expect(
      session.report?.sources.some((s) => s.provider === 'wikipedia' || s.provider === 'arxiv'),
    ).toBe(true);

    // Verify Postgres rows written for agent_tasks & execution_logs
    const pgLogs = await prisma.executionLog.findMany({ where: { taskId: session.id } });
    expect(pgLogs.length).toBeGreaterThan(0);

    // Cross-user research ownership isolation check
    const crossUserRes = await fetch(`${baseUrl}/api/v1/research/${session.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossUserRes.status).toBe(404);

    // Verify live Markdown & JSON report exports
    const mdRes = await fetch(`${baseUrl}/api/v1/research/${session.id}/export?format=markdown`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(mdRes.status).toBe(200);
    const mdText = await mdRes.text();
    expect(mdText).toContain('## Sources (');
    expect(mdText).toMatch(/https:\/\/(en\.wikipedia\.org|arxiv\.org)\//);

    const jsonRes = await fetch(`${baseUrl}/api/v1/research/${session.id}/export?format=json`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(jsonRes.status).toBe(200);
    const jsonPayload = JSON.parse(await jsonRes.text()) as {
      sources?: Array<{ provider: string }>;
    };
    expect(jsonPayload.sources?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});
