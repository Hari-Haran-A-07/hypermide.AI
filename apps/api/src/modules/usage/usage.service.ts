import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SecurityService } from '../../shared/security/security.service';

@Injectable()
export class UsageService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly security?: SecurityService,
  ) {}

  async getUsageSummary(userId: string, days = 30) {
    const safeDays = Math.min(Math.max(1, days), 365);
    const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

    const records = await this.prisma.usageRecord.findMany({
      where: {
        userId,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const totalCost = records.reduce((sum, r) => sum + Number(r.costUsd), 0);
    const totalTokens = records.reduce((sum, r) => sum + r.totalTokens, 0);

    const byProvider: Record<string, { tokens: number; costUsd: number; requests: number }> = {};
    const byModel: Record<string, { tokens: number; costUsd: number; requests: number }> = {};
    let actualProviderUsageCount = 0;
    let estimatedCostCount = 0;
    let unknownUsageCount = 0;

    for (const r of records) {
      const key = String(r.provider);
      if (!byProvider[key]) {
        byProvider[key] = { tokens: 0, costUsd: 0, requests: 0 };
      }
      byProvider[key].tokens += r.totalTokens;
      byProvider[key].costUsd += Number(r.costUsd);
      byProvider[key].requests += 1;

      if (!byModel[r.model]) {
        byModel[r.model] = { tokens: 0, costUsd: 0, requests: 0 };
      }
      byModel[r.model].tokens += r.totalTokens;
      byModel[r.model].costUsd += Number(r.costUsd);
      byModel[r.model].requests += 1;

      if (r.promptTokens > 0 || r.completionTokens > 0) {
        actualProviderUsageCount += 1;
      } else if (r.totalTokens > 0) {
        estimatedCostCount += 1;
      } else {
        unknownUsageCount += 1;
      }
    }

    return {
      periodDays: safeDays,
      totalCost: Number(totalCost.toFixed(6)),
      totalTokens,
      byProvider,
      byModel,
      costClassification: {
        actualProviderUsageCount,
        estimatedCostCount,
        unknownUsageCount,
        pricingNote: 'costUsd is calculated from configured model catalog rates per 1M input/output tokens',
      },
      records: records.map((r) => ({
        ...r,
        costUsd: Number(r.costUsd),
      })),
    };
  }

  async getObservabilitySnapshot(userId: string, requestId?: string) {
    const [usage, taskGroups, filesCount, chunksCount, recentAuditLogs] = await Promise.all([
      this.getUsageSummary(userId, 30),
      this.prisma.agentTask.groupBy({
        by: ['status'],
        where: { userId, parentTaskId: null },
        _count: { _all: true },
      }),
      this.prisma.file.count({ where: { userId, deletedAt: null } }),
      this.prisma.fileEmbedding.count({ where: { file: { userId, deletedAt: null } } }),
      this.security ? this.security.getAuditLogs(userId, 15) : Promise.resolve([]),
    ]);

    const agentTaskCounts: Record<string, number> = {};
    for (const grp of taskGroups) {
      agentTaskCounts[String(grp.status)] = grp._count._all;
    }

    return {
      requestId: requestId ?? null,
      generatedAt: new Date().toISOString(),
      usage: {
        periodDays: usage.periodDays,
        totalTokens: usage.totalTokens,
        totalCostUsd: usage.totalCost,
        classification: usage.costClassification,
        byProvider: usage.byProvider,
      },
      agentTasks: agentTaskCounts,
      documents: {
        totalFiles: filesCount,
        totalChunks: chunksCount,
      },
      recentAuditEvents: recentAuditLogs,
    };
  }
}
