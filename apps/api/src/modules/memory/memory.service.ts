import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { ConfigService } from '@nestjs/config';

export interface MemorySearchResult {
  id: string;
  content: string;
  type: string;
  confidence: number;
  similarity: number;
}

@Injectable()
export class MemoryService {
  private readonly logger = new Logger(MemoryService.name);
  private google: GoogleGenerativeAI;

  constructor(
    private prisma: PrismaService,
    @InjectRedis() private redis: Redis,
    private config: ConfigService,
  ) {
    this.google = new GoogleGenerativeAI(this.config.get('GOOGLE_AI_API_KEY') ?? '');
  }

  async storeMemory(userId: string, content: string, type = 'FACT'): Promise<string> {
    const embedding = await this.generateEmbedding(content);

    const record = await this.prisma.memoryRecord.create({
      data: {
        userId,
        content,
        type,
        embedding: embedding as any,
      },
    });

    // Cache for 1 hour
    await this.redis.setex(`memory:${record.id}`, 3600, JSON.stringify({ content, type }));
    return record.id;
  }

  async searchRelevantMemories(
    userId: string,
    query: string,
    limit = 5,
  ): Promise<MemorySearchResult[]> {
    const queryEmbedding = await this.generateEmbedding(query);

    // pgvector cosine similarity search
    const results = await this.prisma.$queryRaw<any[]>`
      SELECT
        id,
        content,
        type,
        confidence,
        1 - (embedding <=> ${JSON.stringify(queryEmbedding)}::vector) AS similarity
      FROM memory_records
      WHERE user_id = ${userId}::uuid
        AND deleted_at IS NULL
        AND expires_at IS NULL OR expires_at > NOW()
      ORDER BY embedding <=> ${JSON.stringify(queryEmbedding)}::vector
      LIMIT ${limit}
    `;

    return results.map((r) => ({
      id: r.id,
      content: r.content,
      type: r.type,
      confidence: r.confidence,
      similarity: parseFloat(r.similarity),
    }));
  }

  async buildMemoryContext(userId: string, query: string): Promise<string> {
    const memories = await this.searchRelevantMemories(userId, query, 5);
    if (memories.length === 0) return '';

    const formatted = memories
      .filter((m) => m.similarity > 0.75)
      .map((m) => `- [${m.type}] ${m.content}`)
      .join('\n');

    return formatted ? `\n\n<user_memory>\n${formatted}\n</user_memory>` : '';
  }

  async extractAndStoreFromConversation(userId: string, messages: { role: string; content: string }[]): Promise<void> {
    // Extract facts from conversation using lightweight heuristics
    const userMessages = messages.filter((m) => m.role === 'user').slice(-3);
    for (const msg of userMessages) {
      if (msg.content.includes('I am') || msg.content.includes('I work') || msg.content.includes('I prefer')) {
        await this.storeMemory(userId, msg.content, 'PREFERENCE');
      }
    }
  }

  private async generateEmbedding(text: string): Promise<number[]> {
    const model = this.google.getGenerativeModel({ model: 'text-embedding-004' });
    const result = await model.embedContent(text);
    return result.embedding.values;
  }
}
