import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SecurityService } from '../../shared/security/security.service';
import { MemoryService } from '../memory/memory.service';
import { FilesService } from '../files/files.service';
import { KnowledgeSearchDto, KnowledgeSourceType } from './dto/knowledge.dto';
import { ContentSafetyService } from '../safety/content-safety.service';

export interface KnowledgeResultItem {
  id: string;
  sourceType: KnowledgeSourceType;
  sourceId: string;
  title: string;
  snippet: string;
  score: number;
  lexicalScore: number;
  semanticScore: number;
  recencyScore: number;
  chunkIndex?: number;
  sectionTitle?: string;
  pageNumber?: number;
  embeddingModel?: string;
  isTestVector?: boolean;
  injectionFlagged: boolean;
  createdAt?: string;
}

export interface KnowledgeChatAttribution {
  sourceType: KnowledgeSourceType;
  sourceId: string;
  title: string;
  excerpt: string;
  score: number;
  chunkIndex?: number;
}

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly security: SecurityService,
    @Optional() private readonly memoryService?: MemoryService,
    @Optional() private readonly filesService?: FilesService,
    @Optional() private readonly contentSafetyService?: ContentSafetyService,
  ) {}

  async search(userId: string, dto: KnowledgeSearchDto): Promise<{
    query: string;
    total: number;
    embeddingSpace: ReturnType<FilesService['getActiveEmbeddingSpace']> | null;
    results: KnowledgeResultItem[];
  }> {
    const cleanQuery = this.security.sanitizeInput(dto.query, 1000);
    if (cleanQuery && this.contentSafetyService) {
      this.contentSafetyService.assertInputAllowed(cleanQuery, {
        channel: 'knowledge',
        userId,
      });
    }
    if (!cleanQuery) {
      return {
        query: '',
        total: 0,
        embeddingSpace: this.filesService?.getActiveEmbeddingSpace() ?? null,
        results: [],
      };
    }

    const activeSources: KnowledgeSourceType[] =
      dto.sources && dto.sources.length > 0
        ? dto.sources
        : ['memory', 'document', 'research', 'conversation'];
    const limit = Math.min(Math.max(1, dto.limit ?? 10), 30);
    const minScore = dto.minScore ?? 0.05;
    const dateFromMs = dto.dateFrom ? new Date(dto.dateFrom).getTime() : undefined;
    const queryTerms = this.extractTerms(cleanQuery);

    const [memoryHits, docHits, researchHits, conversationHits] = await Promise.all([
      activeSources.includes('memory') ? this.searchMemories(userId, cleanQuery, queryTerms, limit) : [],
      activeSources.includes('document')
        ? this.searchDocuments(userId, cleanQuery, queryTerms, dto.fileIds, limit)
        : [],
      activeSources.includes('research')
        ? this.searchResearch(userId, cleanQuery, queryTerms, limit)
        : [],
      activeSources.includes('conversation')
        ? this.searchConversations(userId, cleanQuery, queryTerms, limit)
        : [],
    ]);

    const combined = [...docHits, ...memoryHits, ...researchHits, ...conversationHits];
    const deduped = new Map<string, KnowledgeResultItem>();

    for (const item of combined) {
      if (dateFromMs && item.createdAt && new Date(item.createdAt).getTime() < dateFromMs) {
        continue;
      }
      if (item.score < minScore) continue;

      const key = `${item.sourceType}:${item.sourceId}:${item.snippet.slice(0, 100).toLowerCase()}`;
      const existing = deduped.get(key);
      if (!existing || item.score > existing.score) {
        deduped.set(key, item);
      }
    }

    const results = Array.from(deduped.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    await this.security.logAuditEvent(userId, 'KNOWLEDGE_SEARCH', 'unified_knowledge', 'SUCCESS', {
      sources: activeSources,
      resultCount: results.length,
    });

    return {
      query: cleanQuery,
      total: results.length,
      embeddingSpace: this.filesService?.getActiveEmbeddingSpace() ?? null,
      results,
    };
  }

  async getSourcesSummary(userId: string) {
    const [memoryCount, documentCount, chunkCount, researchCount, conversationCount] = await Promise.all([
      this.prisma.memoryRecord.count({
        where: {
          userId,
          deletedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      }),
      this.prisma.file.count({ where: { userId, deletedAt: null } }),
      this.prisma.fileEmbedding.count({
        where: { file: { userId, deletedAt: null } },
      }),
      this.prisma.agentTask.count({
        where: {
          userId,
          parentTaskId: null,
          agentType: 'RESEARCH',
          status: 'COMPLETED',
        },
      }),
      this.prisma.conversation.count({
        where: { userId, deletedAt: null },
      }),
    ]);

    return {
      sources: {
        memory: { count: memoryCount, enabled: Boolean(this.memoryService) },
        document: { count: documentCount, chunkCount, enabled: Boolean(this.filesService) },
        research: { count: researchCount, enabled: true },
        conversation: { count: conversationCount, enabled: true },
      },
      activeEmbeddingSpace: this.filesService?.getActiveEmbeddingSpace() ?? {
        embeddingModel: 'lexical-only',
        embeddingProvider: 'local',
        embeddingDimension: 0,
        embeddingVersion: 'v1',
        isTestVector: false,
      },
    };
  }

  async assembleContextForChat(
    userId: string,
    query: string,
    opts?: { fileIds?: string[]; enableKnowledge?: boolean; tokenBudget?: number },
  ): Promise<{ contextBlock: string; attributions: KnowledgeChatAttribution[] }> {
    const trimmed = query.trim();
    const hasAttachedFiles = Boolean(opts?.fileIds?.length);
    if (!trimmed || (!opts?.enableKnowledge && !hasAttachedFiles)) {
      return { contextBlock: '', attributions: [] };
    }

    const tokenBudget = Math.max(300, Math.min(opts?.tokenBudget ?? 1600, 4000));
    const results: KnowledgeResultItem[] = [];

    if (hasAttachedFiles && this.filesService) {
      const fileHits = await this.filesService.searchChunks(userId, trimmed, {
        fileIds: opts?.fileIds,
        limit: 5,
      });
      for (const h of fileHits) {
        const injection = this.security.detectPromptInjection(h.chunkText);
        results.push({
          id: h.chunkId,
          sourceType: 'document',
          sourceId: h.fileId,
          title: h.filename,
          snippet: injection.isSuspicious
            ? '[Sanitized excerpt with potentially unsafe instruction pattern removed]'
            : h.chunkText,
          score: Math.min(1, Number((h.score + 0.15).toFixed(4))),
          lexicalScore: h.score,
          semanticScore: h.similarity,
          recencyScore: 0.8,
          chunkIndex: h.chunkIndex,
          sectionTitle: h.sectionTitle,
          pageNumber: h.pageNumber,
          embeddingModel: h.embeddingModel,
          isTestVector: h.isTestVector,
          injectionFlagged: injection.isSuspicious,
        });
      }
    }

    if (opts?.enableKnowledge !== false) {
      const unified = await this.search(userId, {
        query: trimmed,
        sources: hasAttachedFiles ? ['memory', 'research'] : ['document', 'memory', 'research'],
        limit: 5,
        minScore: 0.2,
      });
      results.push(...unified.results);
    }

    const unique = new Map<string, KnowledgeResultItem>();
    for (const r of results) {
      if (r.injectionFlagged) continue;
      const key = `${r.sourceType}:${r.sourceId}:${r.chunkIndex ?? r.id}`;
      if (!unique.has(key)) unique.set(key, r);
    }

    const ordered = Array.from(unique.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    if (ordered.length === 0) {
      return { contextBlock: '', attributions: [] };
    }

    const lines: string[] = [];
    const attributions: KnowledgeChatAttribution[] = [];
    let usedTokens = 0;

    for (const item of ordered) {
      const chunkTag = item.chunkIndex !== undefined ? ` #Chunk ${item.chunkIndex}` : '';
      const entryText = `[Source: ${item.sourceType.toUpperCase()} "${item.title}"${chunkTag} | score=${item.score.toFixed(2)}]\n${item.snippet.slice(0, 700)}`;
      const tokens = Math.ceil(entryText.length / 4);
      if (usedTokens + tokens > tokenBudget && attributions.length > 0) break;

      usedTokens += tokens;
      lines.push(entryText);
      attributions.push({
        sourceType: item.sourceType,
        sourceId: item.sourceId,
        title: item.title,
        excerpt: item.snippet.slice(0, 220),
        score: item.score,
        ...(item.chunkIndex !== undefined ? { chunkIndex: item.chunkIndex } : {}),
      });
    }

    const contextBlock =
      lines.length > 0
        ? this.security.wrapUntrustedContent('Hypermind Unified Knowledge Context', lines.join('\n\n'))
        : '';

    return { contextBlock, attributions };
  }

  private async searchMemories(
    userId: string,
    query: string,
    queryTerms: string[],
    limit: number,
  ): Promise<KnowledgeResultItem[]> {
    if (!this.memoryService) return [];
    try {
      const hits = await this.memoryService.searchRelevantMemories(userId, query, limit);
      return hits.map((m) => {
        const lexicalScore = this.computeLexicalOverlap(m.content, query, queryTerms);
        const semanticScore = Math.max(0, Math.min(1, m.similarity ?? lexicalScore));
        const recencyScore = 0.75;
        const score = Number((semanticScore * 0.55 + lexicalScore * 0.25 + recencyScore * 0.2).toFixed(4));
        const injection = this.security.detectPromptInjection(m.content);
        return {
          id: m.id,
          sourceType: 'memory' as const,
          sourceId: m.id,
          title: `Memory (${m.type})`,
          snippet: m.content.slice(0, 600),
          score,
          lexicalScore,
          semanticScore,
          recencyScore,
          injectionFlagged: injection.isSuspicious,
        };
      });
    } catch {
      return [];
    }
  }

  private async searchDocuments(
    userId: string,
    query: string,
    queryTerms: string[],
    fileIds: string[] | undefined,
    limit: number,
  ): Promise<KnowledgeResultItem[]> {
    if (!this.filesService) return [];
    try {
      const hits = await this.filesService.searchChunks(userId, query, { fileIds, limit });
      return hits.map((h) => {
        const lexicalScore = this.computeLexicalOverlap(h.chunkText, query, queryTerms);
        const semanticScore = Math.max(0, Math.min(1, h.similarity));
        const recencyScore = 0.8;
        const score = Number((semanticScore * 0.55 + lexicalScore * 0.25 + recencyScore * 0.2).toFixed(4));
        const injection = this.security.detectPromptInjection(h.chunkText);
        return {
          id: h.chunkId,
          sourceType: 'document' as const,
          sourceId: h.fileId,
          title: h.filename,
          snippet: h.chunkText.slice(0, 700),
          score,
          lexicalScore,
          semanticScore,
          recencyScore,
          chunkIndex: h.chunkIndex,
          sectionTitle: h.sectionTitle,
          pageNumber: h.pageNumber,
          embeddingModel: h.embeddingModel,
          isTestVector: h.isTestVector,
          injectionFlagged: injection.isSuspicious,
        };
      });
    } catch {
      return [];
    }
  }

  private async searchResearch(
    userId: string,
    query: string,
    queryTerms: string[],
    limit: number,
  ): Promise<KnowledgeResultItem[]> {
    try {
      const tasks = await this.prisma.agentTask.findMany({
        where: {
          userId,
          parentTaskId: null,
          agentType: 'RESEARCH',
          status: 'COMPLETED',
        },
        orderBy: { updatedAt: 'desc' },
        take: 40,
      });

      const results: KnowledgeResultItem[] = [];
      for (const task of tasks) {
        const resObj = (task.result as Record<string, any>) ?? {};
        const report = (resObj.report as Record<string, any>) ?? {};
        const summary =
          typeof report.executiveSummary === 'string'
            ? report.executiveSummary
            : typeof resObj.summary === 'string'
              ? resObj.summary
              : '';
        const text = `${task.goal}\n${summary}`.trim();
        const lexicalScore = this.computeLexicalOverlap(text, query, queryTerms);
        if (lexicalScore <= 0) continue;

        const recencyScore = this.computeRecencyScore(task.updatedAt);
        const score = Number((lexicalScore * 0.8 + recencyScore * 0.2).toFixed(4));
        const injection = this.security.detectPromptInjection(text);

        results.push({
          id: task.id,
          sourceType: 'research',
          sourceId: task.id,
          title: task.goal.slice(0, 100),
          snippet: (summary || task.goal).slice(0, 650),
          score,
          lexicalScore,
          semanticScore: lexicalScore,
          recencyScore,
          injectionFlagged: injection.isSuspicious,
          createdAt: task.updatedAt.toISOString(),
        });
      }

      return results.sort((a, b) => b.score - a.score).slice(0, limit);
    } catch {
      return [];
    }
  }

  private async searchConversations(
    userId: string,
    query: string,
    queryTerms: string[],
    limit: number,
  ): Promise<KnowledgeResultItem[]> {
    try {
      const messages = await this.prisma.message.findMany({
        where: {
          conversation: {
            userId,
            deletedAt: null,
          },
          role: { in: ['USER', 'ASSISTANT'] },
        },
        include: {
          conversation: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 120,
      });

      const hits: KnowledgeResultItem[] = [];
      for (const msg of messages) {
        const lexicalScore = this.computeLexicalOverlap(msg.content, query, queryTerms);
        if (lexicalScore <= 0) continue;

        const recencyScore = this.computeRecencyScore(msg.createdAt);
        const score = Number((lexicalScore * 0.8 + recencyScore * 0.2).toFixed(4));
        const injection = this.security.detectPromptInjection(msg.content);

        hits.push({
          id: msg.id,
          sourceType: 'conversation',
          sourceId: msg.conversationId,
          title: msg.conversation.title || 'Conversation',
          snippet: msg.content.slice(0, 500),
          score,
          lexicalScore,
          semanticScore: lexicalScore,
          recencyScore,
          injectionFlagged: injection.isSuspicious,
          createdAt: msg.createdAt.toISOString(),
        });
      }

      return hits.sort((a, b) => b.score - a.score).slice(0, limit);
    } catch {
      return [];
    }
  }

  private extractTerms(query: string): string[] {
    return Array.from(
      new Set(
        query
          .toLowerCase()
          .split(/\W+/)
          .filter((t) => t.length >= 2),
      ),
    );
  }

  private computeLexicalOverlap(text: string, fullQuery: string, terms: string[]): number {
    if (!text) return 0;
    const lower = text.toLowerCase();
    if (lower.includes(fullQuery.toLowerCase().trim()) && fullQuery.trim().length > 3) {
      return 1;
    }
    if (terms.length === 0) return 0;
    const matched = terms.filter((t) => lower.includes(t)).length;
    return Number((matched / terms.length).toFixed(4));
  }

  private computeRecencyScore(date: Date): number {
    const ageDays = Math.max(0, (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
    return Number((1 / (1 + ageDays / 14)).toFixed(4));
  }
}
