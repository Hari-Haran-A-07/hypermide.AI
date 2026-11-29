import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService) {}

  async getUsageSummary(userId: string) {
    const records = await this.prisma.usageRecord.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const totalCost = records.reduce((sum, r) => sum + Number(r.costUsd), 0);
    const totalTokens = records.reduce((sum, r) => sum + r.totalTokens, 0);

    return { totalCost, totalTokens, records };
  }
}
