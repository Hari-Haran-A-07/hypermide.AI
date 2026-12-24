// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Advanced Memory Service
// ───────────────────────────────────────────────────────────
import {
  Injectable,
  Logger,
  Optional,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SecurityService } from '../../shared/security/security.service';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';
import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { ConfigService } from '@nestjs/config';
import {
  MemoryType,
  MemoryScope,
  MemoryEntry,
  MemoryProfile,
  MemorySearchQuery,
} from './types';

export interface MemorySearchResult {
  id: string;
  content: string;
  type: string;
  scope?: MemoryScope;
  confidence: number;
  similarity: number;
  relevanceScore?: number;
}

@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);
  private readonly VECTOR_DIM = 1536;
  private google: GoogleGenerativeAI | null = null;
  private openai: OpenAI | null = null;
  private readonly CACHE_TTL = 3600;
  private readonly security: SecurityService;

  constructor(
    private prisma: PrismaService,
    @InjectRedis() private redis: Redis,
    private config: ConfigService,
    @Optional() securityService?: SecurityService,
  ) {
    const googleKey = this.config.get<string>('GOOGLE_AI_API_KEY');
    if (googleKey && !googleKey.startsWith('AIza...') && googleKey.trim().length > 8) {
      this.google = new GoogleGenerativeAI(googleKey);
    }
    const openaiKey = this.config.get<string>('OPENAI_API_KEY');
    if (openaiKey && !openaiKey.startsWith('sk-...') && openaiKey.trim().length > 8) {
      this.openai = new OpenAI({ apiKey: openaiKey });
    }
    this.security = securityService ?? new SecurityService(redis);
  }

  hasEmbeddingProvider(): boolean {
    return this.openai !== null || this.google !== null;
  }

  getActiveEmbeddingSpace(): {
    embeddingModel: string;
    embeddingProvider: string;
    embeddingDimension: number;
    embeddingVersion: string;
    isTestVector: boolean;
  } {
    if (this.openai) {
      return {
        embeddingModel: 'text-embedding-3-small',
        embeddingProvider: 'openai',
        embeddingDimension: this.VECTOR_DIM,
        embeddingVersion: 'v1',
        isTestVector: false,
      };
    }
    if (this.google) {
      return {
        embeddingModel: 'text-embedding-004',
        embeddingProvider: 'google',
        embeddingDimension: this.VECTOR_DIM,
        embeddingVersion: 'v1',
        isTestVector: false,
      };
    }
    return {
      embeddingModel: 'lexical-only',
      embeddingProvider: 'local',
      embeddingDimension: 0,
      embeddingVersion: 'v1',
      isTestVector: false,
    };
  }

  private cacheKey(userId: string, memoryId: string): string {
    return `memory:${userId}:${memoryId}`;
  }

  // ═══════════════════════════════════════════════════════════
  //  MEMORY CRUD (Strict User Isolation + Consent + Safety)
  // ═══════════════════════════════════════════════════════════

  async storeMemory(
    userId: string,
    rawContent: string,
    type: MemoryType | string = MemoryType.FACT,
    opts?: {
      scope?: MemoryScope;
      source?: string;
      confidence?: number;
      tags?: string[];
      consentGiven?: boolean;
      expiresAt?: Date;
    },
  ): Promise<string> {
    if (!userId) {
      throw new BadRequestException('Authenticated userId is required');
    }

    const content = this.security.sanitizeInput(rawContent, 8000);
    const scope = opts?.scope ?? MemoryScope.LONG_TERM;

    // Prompt-injection guard on stored memory content
    const injectionCheck = this.security.detectPromptInjection(content);
    if (injectionCheck.isSuspicious) {
      await this.security.logAuditEvent(userId, 'MEMORY_STORE', 'memory_records', 'BLOCKED', {
        reason: 'prompt_injection_detected',
        patterns: injectionCheck.matchedPatterns,
      });
      throw new BadRequestException(
        'Memory content blocked: unsafe instruction-override pattern detected',
      );
    }

    // Credential & sensitive-data protection + explicit consent enforcement
    const sensitiveScan = this.security.detectSensitiveData(content);
    if (sensitiveScan.hasCredentials) {
      await this.security.logAuditEvent(userId, 'MEMORY_STORE', 'memory_records', 'BLOCKED', {
        reason: 'credential_pattern_detected',
        categories: sensitiveScan.categories,
      });
      throw new BadRequestException(
        'Cannot store raw API keys, passwords, or private credentials in persistent memory',
      );
    }

    const needsConsent = sensitiveScan.hasSensitiveData || scope === MemoryScope.PERMANENT;
    if (needsConsent && opts?.consentGiven !== true) {
      await this.security.logAuditEvent(userId, 'MEMORY_STORE', 'memory_records', 'BLOCKED', {
        reason: 'explicit_consent_required',
        scope,
        sensitiveCategories: sensitiveScan.categories,
      });
      throw new BadRequestException(
        'Explicit consent (consentGiven: true) is required to store sensitive or permanent information',
      );
    }

    // Duplicate detection (scoped strictly to userId)
    const existing = await this.findDuplicate(userId, content);
    if (existing) {
      this.logger.log(`Duplicate memory detected, updating: ${existing}`);
      await this.prisma.memoryRecord.update({
        where: { id: existing },
        data: {
          confidence: opts?.confidence ?? 1.0,
          updatedAt: new Date(),
        },
      });
      await this.safeRedisDel(this.cacheKey(userId, existing));
      return existing;
    }

    // Generate embedding for semantic search when an embedding provider key is configured
    const embeddingSpace = this.getActiveEmbeddingSpace();
    let embedding: number[] | undefined;
    try {
      if (this.hasEmbeddingProvider()) {
        embedding = await this.generateEmbedding(content);
      }
    } catch {
      this.logger.warn('Embedding generation failed, storing without vector');
    }

    // Calculate expiration based on retention policy
    let expiresAt = opts?.expiresAt;
    if (!expiresAt) {
      expiresAt = this.calcExpiry(scope);
    }

    const metadata = {
      scope,
      tags: opts?.tags ?? [],
      consentGiven: opts?.consentGiven ?? !needsConsent,
      sensitiveCategories: sensitiveScan.categories,
      embeddingModel: embedding ? embeddingSpace.embeddingModel : 'lexical-only',
      embeddingProvider: embedding ? embeddingSpace.embeddingProvider : 'local',
      embeddingDimension: embedding ? embedding.length : 0,
      embeddingVersion: embeddingSpace.embeddingVersion,
      isTestVector: false,
    };

    const record = await this.prisma.memoryRecord.create({
      data: {
        userId,
        content,
        type: String(type),
        source: opts?.source,
        confidence: opts?.confidence ?? 1.0,
        metadata: metadata as Prisma.InputJsonValue,
        expiresAt,
      },
    });

    // Store vector column safely via parameterized SQL (Prisma Unsupported("vector") field)
    if (embedding && embedding.length > 0) {
      try {
        const vectorLiteral = `[${embedding.map((n) => Number(n)).join(',')}]`;
        await this.prisma.$executeRaw`
          UPDATE memory_records
          SET embedding = ${vectorLiteral}::vector
          WHERE id = ${record.id}::uuid AND "userId" = ${userId}::uuid
        `;
      } catch {
        this.logger.warn(`Failed to write vector embedding for memory ${record.id}`);
      }
    }

    const entry: MemoryEntry = {
      id: record.id,
      userId,
      type: record.type as MemoryType,
      scope,
      content: record.content,
      source: record.source ?? undefined,
      confidence: record.confidence,
      tags: metadata.tags,
      metadata,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      expiresAt: record.expiresAt?.toISOString(),
      consentGiven: metadata.consentGiven,
    };

    const ttlSeconds = expiresAt
      ? Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
      : this.CACHE_TTL;
    if (ttlSeconds > 0) {
      await this.safeRedisSetEx(
        this.cacheKey(userId, record.id),
        Math.min(this.CACHE_TTL, ttlSeconds),
        JSON.stringify(entry),
      );
    }
    await this.security.logAuditEvent(userId, 'MEMORY_STORE', record.id, 'SUCCESS', {
      type,
      scope,
    });

    this.logger.log(`Memory stored: ${record.id} type=${type} user=${userId.slice(0, 8)}`);
    return record.id;
  }

  async getMemory(memoryId: string, userId: string): Promise<MemoryEntry | null> {
    if (!userId || !memoryId) return null;

    // User-scoped Redis cache lookup (strict isolation + expiry check)
    const cached = await this.safeRedisGet(this.cacheKey(userId, memoryId));
    if (cached) {
      try {
        const data = JSON.parse(cached) as MemoryEntry;
        if (data.userId === userId) {
          if (data.expiresAt && new Date(data.expiresAt) <= new Date()) {
            await this.safeRedisDel(this.cacheKey(userId, memoryId));
            return null;
          }
          return data;
        }
      } catch {
        await this.safeRedisDel(this.cacheKey(userId, memoryId));
      }
    }

    const record = await this.prisma.memoryRecord.findFirst({
      where: {
        id: memoryId,
        userId,
        deletedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    if (!record) return null;

    const meta = (record.metadata as Record<string, any>) ?? {};
    const entry: MemoryEntry = {
      id: record.id,
      userId: record.userId,
      type: record.type as MemoryType,
      scope: meta.scope ?? MemoryScope.LONG_TERM,
      content: record.content,
      source: record.source ?? undefined,
      confidence: record.confidence,
      tags: meta.tags ?? [],
      metadata: meta,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      expiresAt: record.expiresAt?.toISOString(),
      consentGiven: meta.consentGiven,
    };

    await this.safeRedisSetEx(this.cacheKey(userId, memoryId), this.CACHE_TTL, JSON.stringify(entry));
    return entry;
  }

  async updateMemory(
    memoryId: string,
    userId: string,
    data: {
      content?: string;
      type?: string;
      scope?: MemoryScope;
      confidence?: number;
      tags?: string[];
      consentGiven?: boolean;
    },
  ): Promise<void> {
    const existing = await this.prisma.memoryRecord.findFirst({
      where: { id: memoryId, userId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Memory not found');
    }

    const updateData: Prisma.MemoryRecordUpdateManyMutationInput = {
      updatedAt: new Date(),
    };

    let updatedContentForEmbedding: string | undefined;
    if (data.content !== undefined) {
      const sanitized = this.security.sanitizeInput(data.content, 8000);
      const injection = this.security.detectPromptInjection(sanitized);
      if (injection.isSuspicious) {
        throw new BadRequestException('Updated memory blocked: unsafe instruction pattern detected');
      }
      const sensitive = this.security.detectSensitiveData(sanitized);
      if (sensitive.hasCredentials) {
        throw new BadRequestException('Cannot store raw credentials in memory');
      }
      if (sensitive.hasSensitiveData && data.consentGiven !== true && !(existing.metadata as any)?.consentGiven) {
        throw new BadRequestException('Explicit consent required for sensitive content');
      }
      updateData.content = sanitized;
      updatedContentForEmbedding = sanitized;
    }

    if (data.type !== undefined) updateData.type = String(data.type);
    if (data.confidence !== undefined) updateData.confidence = data.confidence;

    if (data.scope !== undefined || data.tags !== undefined || data.consentGiven !== undefined) {
      const existingMeta = (existing.metadata as Record<string, any>) ?? {};
      const nextScope = data.scope ?? existingMeta.scope ?? MemoryScope.LONG_TERM;
      updateData.metadata = {
        ...existingMeta,
        scope: nextScope,
        tags: data.tags ?? existingMeta.tags ?? [],
        consentGiven: data.consentGiven ?? existingMeta.consentGiven ?? false,
      } as Prisma.InputJsonValue;

      if (data.scope !== undefined) {
        updateData.expiresAt = this.calcExpiry(nextScope) ?? null;
      }
    }

    await this.prisma.memoryRecord.updateMany({
      where: { id: memoryId, userId, deletedAt: null },
      data: updateData,
    });

    if (updatedContentForEmbedding !== undefined && this.hasEmbeddingProvider()) {
      try {
        const embedding = await this.generateEmbedding(updatedContentForEmbedding);
        if (embedding.length > 0) {
          const vectorLiteral = `[${embedding.map((n) => Number(n)).join(',')}]`;
          await this.prisma.$executeRaw`
            UPDATE memory_records
            SET embedding = ${vectorLiteral}::vector
            WHERE id = ${memoryId}::uuid AND "userId" = ${userId}::uuid
          `;
        }
      } catch {
        this.logger.warn(`Failed to regenerate vector embedding for updated memory ${memoryId}`);
      }
    }

    await this.safeRedisDel(this.cacheKey(userId, memoryId));
    await this.security.logAuditEvent(userId, 'MEMORY_UPDATE', memoryId, 'SUCCESS');
  }

  async deleteMemory(memoryId: string, userId: string): Promise<void> {
    const result = await this.prisma.memoryRecord.updateMany({
      where: { id: memoryId, userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('Memory not found');
    }
    await this.safeRedisDel(this.cacheKey(userId, memoryId));
    await this.security.logAuditEvent(userId, 'MEMORY_DELETE', memoryId, 'SUCCESS');
    this.logger.log(`Memory deleted: ${memoryId} user=${userId.slice(0, 8)}`);
  }

  async deleteAllUserMemories(userId: string): Promise<number> {
    const result = await this.prisma.memoryRecord.updateMany({
      where: { userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    // Clear ONLY this user's cached memories (never flush other users' keys)
    const keys = await this.scanUserKeys(userId);
    if (keys.length > 0) {
      await this.safeRedisDel(...keys);
    }

    await this.security.logAuditEvent(userId, 'MEMORY_DELETE_ALL', 'memory_records', 'SUCCESS', {
      deletedCount: result.count,
    });
    return result.count;
  }

  // ═══════════════════════════════════════════════════════════
  //  MEMORY SEARCH & RETRIEVAL
  // ═══════════════════════════════════════════════════════════

  async searchRelevantMemories(
    userId: string,
    query: string,
    limit = 5,
  ): Promise<MemorySearchResult[]> {
    const cleanQuery = this.security.sanitizeInput(query, 1000);

    const activeEmbeddingSpace = this.getActiveEmbeddingSpace();
    let queryEmbedding: number[] | null = null;
    if (this.hasEmbeddingProvider()) {
      try {
        queryEmbedding = await this.generateEmbedding(cleanQuery);
      } catch {
        queryEmbedding = null;
      }
    }

    if (queryEmbedding) {
      try {
        const vectorLiteral = `[${queryEmbedding.map((n) => Number(n)).join(',')}]`;
        const results = await this.prisma.$queryRaw<any[]>`
          SELECT
            id, content, type, confidence, metadata, "updatedAt",
            1 - (embedding <=> ${vectorLiteral}::vector) AS similarity
          FROM memory_records
          WHERE "userId" = ${userId}::uuid
            AND "deletedAt" IS NULL
            AND embedding IS NOT NULL
            AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
            AND (metadata->>'embeddingModel' IS NULL OR metadata->>'embeddingModel' = ${activeEmbeddingSpace.embeddingModel})
          ORDER BY embedding <=> ${vectorLiteral}::vector
          LIMIT ${limit}
        `;

        if (results.length > 0) {
          return results.map((r) => {
            const similarity = parseFloat(r.similarity ?? '0.5');
            const relevanceScore = this.computeRelevanceScore(
              similarity,
              r.confidence,
              r.content,
              cleanQuery,
              r.updated_at ?? r.updatedAt,
            );
            return {
              id: r.id,
              content: r.content,
              type: r.type,
              scope: r.metadata?.scope,
              confidence: r.confidence,
              similarity,
              relevanceScore,
            };
          });
        }
      } catch {
        // Fallback smoothly to keyword/text search when pgvector is unavailable
      }
    }

    return this.textSearchMemories(userId, cleanQuery, limit);
  }

  async searchCompatibleVectors(
    userId: string,
    queryVector: number[],
    embeddingModel: string,
    limit = 5,
  ): Promise<MemorySearchResult[]> {
    const normalized = this.normalizeVectorDimension(queryVector, this.VECTOR_DIM);
    const vectorLiteral = `[${normalized.map((n) => Number(n)).join(',')}]`;
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT
        id, content, type, confidence, metadata, "updatedAt",
        1 - (embedding <=> ${vectorLiteral}::vector) AS similarity
      FROM memory_records
      WHERE "userId" = ${userId}::uuid
        AND "deletedAt" IS NULL
        AND embedding IS NOT NULL
        AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
        AND (metadata->>'embeddingModel') = ${embeddingModel}
      ORDER BY embedding <=> ${vectorLiteral}::vector
      LIMIT ${limit}
    `;

    return rows.map((r) => ({
      id: r.id,
      content: r.content,
      type: r.type,
      scope: r.metadata?.scope,
      confidence: r.confidence,
      similarity: parseFloat(r.similarity ?? '0'),
    }));
  }

  async advancedSearch(query: MemorySearchQuery): Promise<MemorySearchResult[]> {
    const { userId, limit = 10, minConfidence = 0.5 } = query;
    const cleanQuery = this.security.sanitizeInput(query.query, 1000);

    // Safe parameterized Prisma query when filters include types/scopes
    const allowedTypes = Object.values(MemoryType);
    const validTypes = query.types?.filter((t) => allowedTypes.includes(t));

    if (this.hasEmbeddingProvider()) {
      try {
        const activeEmbeddingSpace = this.getActiveEmbeddingSpace();
        const queryEmbedding = await this.generateEmbedding(cleanQuery);
        const vectorLiteral = `[${queryEmbedding.map((n) => Number(n)).join(',')}]`;
        const typeClause =
          validTypes && validTypes.length > 0
            ? Prisma.sql`AND type IN (${Prisma.join(validTypes)})`
            : Prisma.empty;

        const results = await this.prisma.$queryRaw<any[]>`
          SELECT
            id, content, type, confidence, metadata, "updatedAt",
            1 - (embedding <=> ${vectorLiteral}::vector) AS similarity
          FROM memory_records
          WHERE "userId" = ${userId}::uuid
            AND "deletedAt" IS NULL
            AND embedding IS NOT NULL
            AND confidence >= ${minConfidence}
            AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
            AND (metadata->>'embeddingModel' IS NULL OR metadata->>'embeddingModel' = ${activeEmbeddingSpace.embeddingModel})
            ${typeClause}
          ORDER BY embedding <=> ${vectorLiteral}::vector
          LIMIT ${limit * 2}
        `;

        const filtered = results
          .filter((r) => !query.scopes?.length || query.scopes.includes(r.metadata?.scope ?? MemoryScope.LONG_TERM))
          .slice(0, limit);

        if (filtered.length > 0) {
          return filtered.map((r) => {
            const similarity = parseFloat(r.similarity ?? '0.5');
            return {
              id: r.id,
              content: r.content,
              type: r.type,
              scope: r.metadata?.scope,
              confidence: r.confidence,
              similarity,
              relevanceScore: this.computeRelevanceScore(
                similarity,
                r.confidence,
                r.content,
                cleanQuery,
                r.updated_at ?? r.updatedAt,
              ),
            };
          });
        }
      } catch {
        // Fallback to Prisma text search below
      }
    }

    return this.textSearchMemories(userId, cleanQuery, limit, {
      types: validTypes,
      scopes: query.scopes,
      minConfidence,
    });
  }

  private async textSearchMemories(
    userId: string,
    query: string,
    limit: number,
    filters?: { types?: MemoryType[]; scopes?: MemoryScope[]; minConfidence?: number },
  ): Promise<MemorySearchResult[]> {
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 6);

    const where: Prisma.MemoryRecordWhereInput = {
      userId,
      deletedAt: null,
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
    };

    if (filters?.types?.length) {
      where.type = { in: filters.types.map(String) };
    }
    if (filters?.minConfidence !== undefined) {
      where.confidence = { gte: filters.minConfidence };
    }
    if (terms.length > 0) {
      (where.AND as Prisma.MemoryRecordWhereInput[]).push({
        OR: terms.map((term) => ({
          content: { contains: term, mode: 'insensitive' as const },
        })),
      });
    }

    const records = await this.prisma.memoryRecord.findMany({
      where,
      orderBy: [{ confidence: 'desc' }, { updatedAt: 'desc' }],
      take: limit * 2,
    });

    const filtered = records
      .filter((r) => {
        if (!filters?.scopes?.length) return true;
        const scope = ((r.metadata as Record<string, any>)?.scope ?? MemoryScope.LONG_TERM) as MemoryScope;
        return filters.scopes.includes(scope);
      })
      .slice(0, limit);

    return filtered
      .map((r) => {
        const lowerContent = r.content.toLowerCase();
        const matchRatio =
          terms.length > 0
            ? terms.filter((t) => lowerContent.includes(t)).length / terms.length
            : 0.5;
        const similarity = Number((0.45 + matchRatio * 0.45).toFixed(3));
        return {
          id: r.id,
          content: r.content,
          type: r.type,
          scope: (r.metadata as Record<string, any>)?.scope,
          confidence: r.confidence,
          similarity,
          relevanceScore: this.computeRelevanceScore(
            similarity,
            r.confidence,
            r.content,
            query,
            r.updatedAt,
          ),
        };
      })
      .sort((a, b) => (b.relevanceScore ?? b.similarity) - (a.relevanceScore ?? a.similarity));
  }

  private computeRelevanceScore(
    similarity: number,
    confidence: number,
    content: string,
    query: string,
    updatedAt?: Date | string | null,
  ): number {
    const queryWords = query.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    const contentLower = content.toLowerCase();
    const lexicalBonus =
      queryWords.length > 0
        ? (queryWords.filter((w) => contentLower.includes(w)).length / queryWords.length) * 0.15
        : 0;
    let recencyBonus = 0.1;
    if (updatedAt) {
      const updatedMs = new Date(updatedAt).getTime();
      if (!Number.isNaN(updatedMs)) {
        const ageDays = Math.max(0, (Date.now() - updatedMs) / (1000 * 60 * 60 * 24));
        recencyBonus = Math.exp(-ageDays / 30) * 0.1;
      }
    }
    const raw = similarity * 0.62 + confidence * 0.13 + lexicalBonus + recencyBonus;
    return Number(Math.min(1, Math.max(0, raw)).toFixed(3));
  }

  // ═══════════════════════════════════════════════════════════
  //  MEMORY CONTEXT BUILDING
  // ═══════════════════════════════════════════════════════════

  async buildMemoryContext(userId: string, query: string): Promise<string> {
    if (!userId || !query?.trim()) return '';

    const memories = await this.searchRelevantMemories(userId, query, 5);
    if (memories.length === 0) return '';

    const formatted = memories
      .filter((m) => (m.relevanceScore ?? m.similarity) >= 0.55)
      .map((m) => {
        const safeContent = this.security.sanitizeMemoryForContext(m.content);
        return `- [${m.type}] ${safeContent} (confidence: ${(m.confidence * 100).toFixed(0)}%)`;
      })
      .join('\n');

    return formatted ? `\n\n<user_memory>\n${formatted}\n</user_memory>` : '';
  }

  // ═══════════════════════════════════════════════════════════
  //  MEMORY PROFILE & MANAGEMENT
  // ═══════════════════════════════════════════════════════════

  async getMemoryProfile(userId: string): Promise<MemoryProfile> {
    const records = await this.prisma.memoryRecord.findMany({
      where: {
        userId,
        deletedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { type: true, metadata: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    const byType: Record<string, number> = {};
    const byScope: Record<string, number> = {};

    for (const r of records) {
      byType[r.type] = (byType[r.type] ?? 0) + 1;
      const scope = (r.metadata as any)?.scope ?? 'LONG_TERM';
      byScope[scope] = (byScope[scope] ?? 0) + 1;
    }

    return {
      userId,
      totalMemories: records.length,
      byType,
      byScope,
      oldestMemory: records[0]?.createdAt.toISOString(),
      newestMemory: records[records.length - 1]?.createdAt.toISOString(),
    };
  }

  async listUserMemories(
    userId: string,
    opts?: { type?: string; scope?: string; page?: number; limit?: number },
  ): Promise<{ memories: MemoryEntry[]; total: number }> {
    const page = Math.max(1, opts?.page ?? 1);
    const limit = Math.min(100, Math.max(1, opts?.limit ?? 20));
    const skip = (page - 1) * limit;

    const where: Prisma.MemoryRecordWhereInput = {
      userId,
      deletedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    };
    if (opts?.type) where.type = opts.type;

    const [records, total] = await Promise.all([
      this.prisma.memoryRecord.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.memoryRecord.count({ where }),
    ]);

    const memories = records
      .map((r) => {
        const meta = (r.metadata as Record<string, any>) ?? {};
        return {
          id: r.id,
          userId: r.userId,
          type: r.type as MemoryType,
          scope: meta.scope ?? MemoryScope.LONG_TERM,
          content: r.content,
          source: r.source ?? undefined,
          confidence: r.confidence,
          tags: meta.tags ?? [],
          metadata: meta,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          expiresAt: r.expiresAt?.toISOString(),
          consentGiven: meta.consentGiven,
        } as MemoryEntry;
      })
      .filter((m) => !opts?.scope || m.scope === opts.scope);

    return { memories, total };
  }

  // ═══════════════════════════════════════════════════════════
  //  CONVERSATION MEMORY EXTRACTION
  // ═══════════════════════════════════════════════════════════

  async extractAndStoreFromConversation(
    userId: string,
    messages: { role: string; content: string }[],
    consentGiven = true,
  ): Promise<string[]> {
    const stored: string[] = [];
    const userMessages = messages.filter((m) => m.role === 'user').slice(-5);

    for (const msg of userMessages) {
      const content = msg.content;
      if (!content?.trim()) continue;

      try {
        if (/\b(I am|I'm|my name is|I work|I live|I prefer|I like|I need)\b/i.test(content)) {
          const id = await this.storeMemory(userId, content, MemoryType.PREFERENCE, {
            scope: MemoryScope.LONG_TERM,
            source: 'conversation_extraction',
            consentGiven,
          });
          stored.push(id);
        }

        if (/\b(use|prefer|framework|language|stack|tool|IDE)\b/i.test(content) && content.length < 500) {
          const id = await this.storeMemory(userId, content, MemoryType.SKILL, {
            scope: MemoryScope.LONG_TERM,
            source: 'conversation_extraction',
            consentGiven,
          });
          stored.push(id);
        }
      } catch {
        // Skip messages that trigger consent or injection policies during passive extraction
      }
    }

    return [...new Set(stored)];
  }

  // ═══════════════════════════════════════════════════════════
  //  MEMORY SUMMARIZATION
  // ═══════════════════════════════════════════════════════════

  async summarizeMemories(userId: string): Promise<string> {
    const memories = await this.prisma.memoryRecord.findMany({
      where: {
        userId,
        deletedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { confidence: 'desc' },
      take: 25,
    });

    if (memories.length === 0) return 'No memories stored for this user.';

    const grouped: Record<string, string[]> = {};
    for (const m of memories) {
      if (!grouped[m.type]) grouped[m.type] = [];
      grouped[m.type].push(m.content);
    }

    const sections = Object.entries(grouped)
      .map(
        ([type, items]) =>
          `**${type}** (${items.length}):\n${items.map((i) => `  - ${i.slice(0, 120)}`).join('\n')}`,
      )
      .join('\n\n');

    return `Memory Summary (${memories.length} items):\n\n${sections}`;
  }

  // ═══════════════════════════════════════════════════════════
  //  RETENTION & CLEANUP
  // ═══════════════════════════════════════════════════════════

  async cleanExpiredMemories(): Promise<number> {
    const expired = await this.prisma.memoryRecord.findMany({
      where: {
        expiresAt: { lte: new Date() },
        deletedAt: null,
      },
      select: { id: true, userId: true },
    });

    const result = await this.prisma.memoryRecord.updateMany({
      where: {
        expiresAt: { lte: new Date() },
        deletedAt: null,
      },
      data: { deletedAt: new Date() },
    });

    if (expired.length > 0) {
      await Promise.all(
        expired.map((m) => this.redis.del(this.cacheKey(m.userId, m.id)).catch(() => 0)),
      );
    }

    if (result.count > 0) {
      this.logger.log(`Cleaned ${result.count} expired memories`);
    }
    return result.count;
  }

  // ═══════════════════════════════════════════════════════════
  //  HELPERS
  // ═══════════════════════════════════════════════════════════

  private async findDuplicate(userId: string, content: string): Promise<string | null> {
    const normalised = content.toLowerCase().trim().slice(0, 200);
    const prefix = normalised.slice(0, Math.min(50, normalised.length));
    if (!prefix) return null;

    const existing = await this.prisma.memoryRecord.findFirst({
      where: {
        userId,
        deletedAt: null,
        content: { startsWith: prefix, mode: 'insensitive' },
      },
      select: { id: true },
    });
    return existing?.id ?? null;
  }

  private calcExpiry(scope: MemoryScope): Date | undefined {
    const now = new Date();
    switch (scope) {
      case MemoryScope.SHORT_TERM:
        return new Date(now.getTime() + 4 * 60 * 60 * 1000); // 4 hours
      case MemoryScope.WORKING:
        return new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24 hours
      default:
        return undefined; // LONG_TERM and PERMANENT do not expire automatically
    }
  }

  private async safeRedisGet(key: string): Promise<string | null> {
    try {
      return await this.redis.get(key);
    } catch {
      return null;
    }
  }

  private async safeRedisSetEx(key: string, ttlSeconds: number, value: string): Promise<void> {
    try {
      await this.redis.setex(key, ttlSeconds, value);
    } catch {
      // Redis caching is best-effort; DB remains authoritative
    }
  }

  private async safeRedisDel(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    try {
      await this.redis.del(...keys);
    } catch {
      // Ignore cache invalidation failure when Redis is offline
    }
  }

  private async scanUserKeys(userId: string): Promise<string[]> {
    const pattern = `memory:${userId}:*`;
    try {
      if (typeof (this.redis as any).scan === 'function') {
        const matched: string[] = [];
        let cursor = '0';
        do {
          const [nextCursor, keys] = await (this.redis as any).scan(cursor, 'MATCH', pattern, 'COUNT', 100);
          cursor = nextCursor;
          matched.push(...keys);
        } while (cursor !== '0');
        return matched;
      }
      return await this.redis.keys(pattern);
    } catch {
      return [];
    }
  }

  normalizeVectorDimension(values: number[], targetDim = this.VECTOR_DIM): number[] {
    const clean = values.map((v) => (Number.isFinite(v) ? v : 0));
    if (clean.length === targetDim) return clean;
    if (clean.length < targetDim) {
      return [...clean, ...new Array<number>(targetDim - clean.length).fill(0)];
    }
    const sliced = clean.slice(0, targetDim);
    const norm = Math.sqrt(sliced.reduce((sum, v) => sum + v * v, 0));
    return norm > 0 ? sliced.map((v) => v / norm) : sliced;
  }

  private async generateEmbedding(text: string): Promise<number[]> {
    if (this.openai) {
      try {
        const res = await this.openai.embeddings.create({
          model: 'text-embedding-3-small',
          input: text,
        });
        const vec = res.data[0]?.embedding;
        if (Array.isArray(vec) && vec.length > 0) {
          return this.normalizeVectorDimension(vec);
        }
      } catch (err) {
        if (!this.google) throw err;
        this.logger.warn('OpenAI embedding failed; falling back to Google embedding');
      }
    }

    if (this.google) {
      const model = this.google.getGenerativeModel({ model: 'text-embedding-004' });
      const result = await model.embedContent(text);
      return this.normalizeVectorDimension(result.embedding.values);
    }

    throw new Error('No embedding provider key (OPENAI_API_KEY or GOOGLE_AI_API_KEY) configured');
  }
}
