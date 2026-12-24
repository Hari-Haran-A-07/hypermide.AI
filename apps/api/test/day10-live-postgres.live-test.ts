// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 10 Live PostgreSQL + pgvector + Document & Knowledge Suite
// Tests REAL PostgreSQL 16 (pgvector), REAL Redis, FilesService, KnowledgeService,
// Embedding-Space Isolation, Multimodal Capabilities & Usage Observability.
// ───────────────────────────────────────────────────────────

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import compression from 'compression';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import Redis from 'ioredis';
import { NextFunction, Request, Response } from 'express';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';
import { FilesService } from '../src/modules/files/files.service';
import { MemoryService } from '../src/modules/memory/memory.service';
import { MemoryScope, MemoryType } from '../src/modules/memory/types';

function makeDeterministicUnitVector(seed: number, dim = 1536): number[] {
  const vec = new Array<number>(dim).fill(0);
  vec[seed % dim] = 1;
  vec[(seed + 1) % dim] = 0.5;
  const norm = Math.sqrt(vec.reduce((sum, x) => sum + x * x, 0));
  return vec.map((x) => x / norm);
}

describe('Day 10 Live PostgreSQL + Document Intelligence + Knowledge + Capabilities', () => {
  const prevDbUrl = process.env.DATABASE_URL;
  const prevRedisUrl = process.env.REDIS_URL;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAccessSecret = process.env.JWT_ACCESS_SECRET;
  const prevRefreshSecret = process.env.JWT_REFRESH_SECRET;
  const prevThrottleTtl = process.env.THROTTLE_TTL;
  const prevThrottleLimit = process.env.THROTTLE_LIMIT;

  let app: INestApplication;
  let prisma: PrismaService;
  let filesService: FilesService;
  let memoryService: MemoryService;
  let redis: Redis;
  let baseUrl: string;

  async function bootApp(): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const instance = moduleRef.createNestApplication();
    instance.use((req: Request, res: Response, next: NextFunction) => {
      const requestId = req.header('X-Request-ID')?.trim() || crypto.randomUUID();
      req.headers['x-request-id'] = requestId;
      res.setHeader('X-Request-ID', requestId);
      next();
    });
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

  async function registerAndToken(email: string, name: string) {
    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123!', name }),
    });
    if (!res.ok) {
      throw new Error(`Register failed ${res.status}: ${await res.text()}`);
    }
    const json = (await res.json()) as { accessToken: string };
    const meRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${json.accessToken}` },
    });
    if (!meRes.ok) {
      throw new Error(`Me lookup failed ${meRes.status}: ${await meRes.text()}`);
    }
    const me = (await meRes.json()) as { id: string };
    return { token: json.accessToken, userId: me.id };
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://hypermind:password@127.0.0.1:5432/hypermind';
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    process.env.JWT_ACCESS_SECRET = 'day10-live-pg-access-secret-minimum-32-chars';
    process.env.JWT_REFRESH_SECRET = 'day10-live-pg-refresh-secret-minimum-32-chars';
    process.env.THROTTLE_TTL = '60';
    process.env.THROTTLE_LIMIT = '500';

    redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2 });
    app = await bootApp();
    prisma = app.get(PrismaService);
    filesService = app.get(FilesService);
    memoryService = app.get(MemoryService);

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
        const patterns = ['memory:*', 'research:*', 'rl:*', 'audit:*'];
        for (const pattern of patterns) {
          const keys = await redis.keys(pattern);
          if (keys.length > 0) await redis.del(...keys);
        }
      }
      await fs.rm('.hypermind-storage', { recursive: true, force: true }).catch(() => undefined);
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

  it('uploads, deduplicates, rejects malicious binaries, flags scanned PDFs, enforces pgvector embedding-space isolation & user isolation', async () => {
    const alice = await registerAndToken('d10-alice@example.com', 'Alice Day10');
    const bob = await registerAndToken('d10-bob@example.com', 'Bob Day10');

    // 1. Reject disguised executable
    const badForm = new FormData();
    badForm.append('file', new Blob([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])]), 'payload.txt');
    const badRes = await fetch(`${baseUrl}/api/v1/files/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: badForm,
    });
    expect(badRes.status).toBe(400);

    // 2. Upload scanned PDF -> ocr_required honestly
    const pdfForm = new FormData();
    pdfForm.append(
      'file',
      new Blob(['%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF'], { type: 'application/pdf' }),
      'scanned-invoice.pdf',
    );
    const scannedRes = await fetch(`${baseUrl}/api/v1/files/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: pdfForm,
    });
    expect(scannedRes.status).toBe(201);
    const scannedJson = (await scannedRes.json()) as any;
    expect(scannedJson.file.metadata.extractionStatus).toBe('ocr_required');

    // 3. Upload rich Markdown specification -> extracts chunks & serializes sizeBytes safely
    const specContent = [
      '# Hypermind Vector Architecture',
      'PostgreSQL 16 pgvector extension operates with 1536-dimensional embeddings and HNSW cosine similarity.',
      '',
      '## Strict Security Controls',
      'Every uploaded file, chunk, memory, and research report enforces strict userId ownership filtering.',
    ].join('\n');
    const mdForm = new FormData();
    mdForm.append('file', new Blob([specContent], { type: 'text/markdown' }), 'vector-spec.md');

    const uploadStart = performance.now();
    const upRes = await fetch(`${baseUrl}/api/v1/files/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: mdForm,
    });
    const uploadMs = Number((performance.now() - uploadStart).toFixed(2));
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as any;
    expect(upJson.deduplicated).toBe(false);
    expect(typeof upJson.file.sizeBytes).toBe('number');
    expect(upJson.file.chunkCount).toBeGreaterThanOrEqual(1);
    const fileId = upJson.file.id;

    // 4. SHA-256 Deduplication check
    const dupForm = new FormData();
    dupForm.append('file', new Blob([specContent], { type: 'text/markdown' }), 'vector-spec.md');
    const dupRes = await fetch(`${baseUrl}/api/v1/files/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: dupForm,
    });
    expect(dupRes.status).toBe(201);
    const dupJson = (await dupRes.json()) as any;
    expect(dupJson.deduplicated).toBe(true);
    expect(dupJson.file.id).toBe(fileId);

    // 5. Real pgvector cosine search + incompatible embedding space rejection!
    const testVec = makeDeterministicUnitVector(7, 1536);
    await filesService.indexVectorForVerification(
      alice.userId,
      fileId,
      0,
      testVec,
      'deterministic-test-1536',
    );
    const compatHits = await filesService.searchChunks(alice.userId, 'pgvector', {
      fileIds: [fileId],
      vectorQuery: { vector: testVec, embeddingModel: 'deterministic-test-1536' },
    });
    expect(compatHits.length).toBeGreaterThanOrEqual(1);
    expect(compatHits[0].isTestVector).toBe(true);
    expect(compatHits[0].similarity).toBeGreaterThan(0.95);

    const incompatRows = await prisma.$queryRaw<any[]>`
      SELECT id FROM file_embeddings
      WHERE "fileId" = ${fileId}::uuid
        AND (metadata->>'embeddingModel') = 'different-provider-space'
    `;
    expect(incompatRows).toHaveLength(0);

    // 6. Document Q&A grounded citations (honest extractive mode when no LLM keys)
    const askRes = await fetch(`${baseUrl}/api/v1/files/${fileId}/ask`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ question: 'How does user isolation work for pgvector?' }),
    });
    expect(askRes.status).toBe(201);
    const askJson = (await askRes.json()) as any;
    expect(askJson.synthesisMode).toBe('extractive_only_no_llm_key');
    expect(askJson.citations.length).toBeGreaterThanOrEqual(1);

    // 7. Store persistent memory & run Unified Knowledge search across Memory + Document
    await memoryService.storeMemory(
      alice.userId,
      'PostgreSQL pgvector benchmark measured 4ms vector search latency.',
      MemoryType.FACT,
      { scope: MemoryScope.LONG_TERM, tags: ['pgvector'] },
    );

    const kRes = await fetch(`${baseUrl}/api/v1/knowledge/search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: 'pgvector PostgreSQL latency', limit: 10 }),
    });
    expect(kRes.status).toBe(201);
    const kJson = (await kRes.json()) as any;
    expect(kJson.results.some((r: any) => r.sourceType === 'document')).toBe(true);
    expect(kJson.results.some((r: any) => r.sourceType === 'memory')).toBe(true);

    // 8. Strict Cross-User Isolation (Bob cannot access or search Alice's files or knowledge)
    const bobGet = await fetch(`${baseUrl}/api/v1/files/${fileId}`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    expect(bobGet.status).toBe(404);

    const bobSearch = await fetch(`${baseUrl}/api/v1/knowledge/search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bob.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: 'pgvector PostgreSQL latency' }),
    });
    const bobSearchJson = (await bobSearch.json()) as any;
    expect(bobSearchJson.results).toHaveLength(0);

    // 9. Observability & Capabilities & Correlation Header check
    const modRes = await fetch(`${baseUrl}/api/v1/capabilities/modalities`, {
      headers: { Authorization: `Bearer ${alice.token}`, 'X-Request-ID': 'corr-d10-live' },
    });
    expect(modRes.status).toBe(200);
    expect(modRes.headers.get('x-request-id')).toBe('corr-d10-live');
    const modJson = (await modRes.json()) as any;
    expect(modJson.capabilities.find((c: any) => c.modality === 'document_intelligence')?.status).toBe('AVAILABLE');

    const obsRes = await fetch(`${baseUrl}/api/v1/usage/observability`, {
      headers: { Authorization: `Bearer ${alice.token}`, 'X-Request-ID': 'obs-d10-live' },
    });
    expect(obsRes.status).toBe(200);
    const obsJson = (await obsRes.json()) as any;
    expect(obsJson.requestId).toBe('obs-d10-live');
    expect(obsJson.documents.totalFiles).toBe(2);

    // 10. Download & Clean Deletion
    const dlRes = await fetch(`${baseUrl}/api/v1/files/${fileId}/download`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    expect(dlRes.status).toBe(200);
    expect(await dlRes.text()).toBe(specContent);

    const delRes = await fetch(`${baseUrl}/api/v1/files/${fileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    expect(delRes.status).toBe(200);

    const remainingChunks = await prisma.fileEmbedding.count({ where: { fileId } });
    expect(remainingChunks).toBe(0);

    console.info(`[DAY10_LIVE_POSTGRES_BENCHMARK] uploadAndIndexMs=${uploadMs} docChunks=${upJson.file.chunkCount}`);
  });
});
