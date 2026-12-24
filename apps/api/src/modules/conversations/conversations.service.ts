import { Injectable, NotFoundException } from '@nestjs/common';
import { ModelProvider, Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { CreateConversationDto, UpdateConversationDto } from './dto/conversation.dto';

@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listByUser(
    userId: string,
    page = 1,
    limit = 20,
    options?: { search?: string; archived?: boolean },
  ) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const skip = (safePage - 1) * safeLimit;

    const where: Prisma.ConversationWhereInput = {
      userId,
      deletedAt: null,
      ...(options?.archived !== undefined ? { isArchived: options.archived } : {}),
      ...(options?.search?.trim()
        ? {
            title: {
              contains: options.search.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
    };

    const [conversations, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: safeLimit,
        include: {
          messages: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              role: true,
              content: true,
              createdAt: true,
            },
          },
          _count: {
            select: { messages: true },
          },
        },
      }),
      this.prisma.conversation.count({ where }),
    ]);

    return { conversations, total, page: safePage, limit: safeLimit };
  }

  async create(userId: string, titleOrDto?: string | CreateConversationDto) {
    const payload: CreateConversationDto =
      typeof titleOrDto === 'string' ? { title: titleOrDto } : (titleOrDto ?? {});

    const model = payload.model ?? 'gpt-4o';
    const provider = payload.provider ?? this.inferProvider(model);

    return this.prisma.conversation.create({
      data: {
        userId,
        title: payload.title?.trim() || 'New Conversation',
        model,
        provider,
        systemPrompt: payload.systemPrompt,
        ...(payload.languageOverride
          ? {
              metadata: {
                languageOverride: payload.languageOverride.trim().toLowerCase(),
              } as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
  }

  async findById(id: string, userId: string) {
    return this.prisma.conversation.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        messages: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async findOwnedOrThrow(id: string, userId: string) {
    const conversation = await this.findById(id, userId);
    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }
    return conversation;
  }

  async update(id: string, userId: string, dto: UpdateConversationDto) {
    const existing = await this.findOwnedOrThrow(id, userId);
    const existingMeta =
      existing.metadata && typeof existing.metadata === 'object' && !Array.isArray(existing.metadata)
        ? (existing.metadata as Record<string, unknown>)
        : {};

    const nextMeta =
      dto.languageOverride !== undefined
        ? {
            ...existingMeta,
            languageOverride: dto.languageOverride
              ? dto.languageOverride.trim().toLowerCase()
              : null,
          }
        : undefined;

    return this.prisma.conversation.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.isPinned !== undefined ? { isPinned: dto.isPinned } : {}),
        ...(dto.isArchived !== undefined ? { isArchived: dto.isArchived } : {}),
        ...(dto.model !== undefined ? { model: dto.model } : {}),
        ...(dto.provider !== undefined ? { provider: dto.provider } : {}),
        ...(dto.systemPrompt !== undefined ? { systemPrompt: dto.systemPrompt } : {}),
        ...(nextMeta !== undefined ? { metadata: nextMeta as Prisma.InputJsonValue } : {}),
      },
    });
  }

  async softDelete(id: string, userId: string): Promise<void> {
    await this.findOwnedOrThrow(id, userId);
    await this.prisma.conversation.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  private inferProvider(model: string): ModelProvider {
    if (model.startsWith('claude-')) return ModelProvider.ANTHROPIC;
    if (model.startsWith('gemini-')) return ModelProvider.GOOGLE;
    if (model.startsWith('deepseek-')) return ModelProvider.DEEPSEEK;
    if (model.includes('gpt-oss') || model.startsWith('meta-llama/')) return ModelProvider.CUSTOM;
    return ModelProvider.OPENAI;
  }
}
