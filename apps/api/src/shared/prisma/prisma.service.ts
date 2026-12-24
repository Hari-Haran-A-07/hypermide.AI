import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

const SOFT_DELETE_MODELS = new Set([
  'User',
  'Conversation',
  'Message',
  'File',
  'MemoryRecord',
  'Project',
]);

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private bypassSoftDelete = false;

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'stdout', level: 'error' },
        { emit: 'stdout', level: 'warn' },
      ],
    });
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log('PostgreSQL connected via Prisma');

    // Soft-delete middleware (scoped strictly to models that define deletedAt)
    this.$use(async (params, next) => {
      if (!this.bypassSoftDelete && SOFT_DELETE_MODELS.has(params.model ?? '')) {
        params.args = params.args ?? {};
        if (params.action === 'delete') {
          params.action = 'update';
          params.args.data = { deletedAt: new Date() };
        }
        if (params.action === 'deleteMany') {
          params.action = 'updateMany';
          params.args.data = { deletedAt: new Date() };
        }
      }
      return next(params);
    });

    // Filter soft-deleted records cleanly
    this.$use(async (params, next) => {
      if (!this.bypassSoftDelete && SOFT_DELETE_MODELS.has(params.model ?? '')) {
        params.args = params.args ?? {};
        if (params.action === 'findUnique' || params.action === 'findFirst') {
          params.action = 'findFirst';
          params.args.where = { ...(params.args.where ?? {}), deletedAt: null };
        }
        if (params.action === 'findMany') {
          params.args.where = { ...(params.args.where ?? {}), deletedAt: null };
        }
      }
      return next(params);
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async cleanDatabase() {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('cleanDatabase is only allowed in test environment');
    }
    const orderedModels = [
      'executionLog',
      'usageRecord',
      'message',
      'agentTask',
      'fileEmbedding',
      'file',
      'memoryRecord',
      'apiKey',
      'promoRedemption',
      'promoCampaign',
      'ageAssuranceRecord',
      'userPreference',
      'subscription',
      'conversation',
      'conversationFolder',
      'project',
      'user',
    ];
    this.bypassSoftDelete = true;
    try {
      for (const modelKey of orderedModels) {
        const candidate: unknown = Reflect.get(this, modelKey);
        if (
          typeof candidate === 'object' &&
          candidate !== null &&
          'deleteMany' in candidate &&
          typeof (candidate as { deleteMany?: unknown }).deleteMany === 'function'
        ) {
          await (candidate as { deleteMany: () => Promise<unknown> }).deleteMany();
        }
      }
    } finally {
      this.bypassSoftDelete = false;
    }
  }
}
