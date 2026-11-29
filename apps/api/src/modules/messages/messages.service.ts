import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(conversationId: string, data: { role: string; content: string; model?: string }) {
    return this.prisma.message.create({
      data: {
        conversationId,
        role: data.role as any,
        content: data.content,
        model: data.model,
      },
    });
  }

  async listByConversation(conversationId: string) {
    return this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
