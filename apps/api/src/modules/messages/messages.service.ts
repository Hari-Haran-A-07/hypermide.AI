import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MessageRole, ModelProvider } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    conversationId: string,
    data: {
      role: string;
      content: string;
      model?: string;
      provider?: ModelProvider;
      promptTokens?: number;
      completionTokens?: number;
      totalTokens?: number;
      latencyMs?: number;
    },
    userId?: string,
  ) {
    if (userId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: conversationId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!conversation) {
        throw new NotFoundException('Conversation not found');
      }
    }

    const normalizedRole = this.normalizeRole(data.role);

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        role: normalizedRole,
        content: data.content,
        model: data.model,
        provider: data.provider,
        promptTokens: data.promptTokens ?? 0,
        completionTokens: data.completionTokens ?? 0,
        totalTokens: data.totalTokens ?? 0,
        latencyMs: data.latencyMs,
      },
    });

    await this.prisma.conversation.updateMany({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    return message;
  }

  async listByConversation(conversationId: string, userId?: string) {
    if (userId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: conversationId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!conversation) {
        throw new NotFoundException('Conversation not found');
      }
    }

    return this.prisma.message.findMany({
      where: { conversationId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
  }

  private normalizeRole(role: string): MessageRole {
    switch (role.toUpperCase()) {
      case 'USER':
        return MessageRole.USER;
      case 'ASSISTANT':
        return MessageRole.ASSISTANT;
      case 'SYSTEM':
        return MessageRole.SYSTEM;
      case 'TOOL':
        return MessageRole.TOOL;
      default:
        throw new BadRequestException(`Unsupported message role: ${role}`);
    }
  }
}
