import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

export interface UserNotificationItem {
  id: string;
  type: 'agent' | 'approval' | 'warning';
  title: string;
  description: string;
  timestamp: string;
  taskId: string;
  status: string;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly subscriptionsService?: SubscriptionsService,
  ) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        emailVerified: true,
        byokEnabled: true,
        systemPrompt: true,
        createdAt: true,
        lastLoginAt: true,
        subscription: {
          select: {
            tier: true,
            monthlyTokenBudget: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    let resolvedTier = user.subscription?.tier ?? 'FREE';
    let resolvedBudget = user.subscription
      ? Number(user.subscription.monthlyTokenBudget)
      : 100000;

    if (this.subscriptionsService) {
      try {
        const effective = await this.subscriptionsService.getEffectiveSubscription(userId);
        resolvedTier = effective.tier;
        resolvedBudget = effective.monthlyTokenBudget;
      } catch {
        // Fallback safely if mocked Prisma lacks full subscription model
      }
    }

    return {
      ...user,
      subscription: {
        tier: resolvedTier,
        monthlyTokenBudget: resolvedBudget,
      },
    };
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const updateData: { name?: string; avatarUrl?: string; systemPrompt?: string } = {};
    if (data.name !== undefined) updateData.name = data.name.trim();
    if (data.avatarUrl !== undefined) updateData.avatarUrl = data.avatarUrl.trim();
    if (data.systemPrompt !== undefined) updateData.systemPrompt = data.systemPrompt;

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        byokEnabled: true,
        systemPrompt: true,
        createdAt: true,
        lastLoginAt: true,
        subscription: {
          select: {
            tier: true,
            monthlyTokenBudget: true,
          },
        },
      },
    });

    return {
      ...user,
      subscription: user.subscription
        ? {
            tier: user.subscription.tier,
            monthlyTokenBudget: Number(user.subscription.monthlyTokenBudget),
          }
        : { tier: 'FREE', monthlyTokenBudget: 100000 },
    };
  }

  async getNotifications(userId: string, limit = 15): Promise<UserNotificationItem[]> {
    const safeLimit = Math.min(Math.max(1, limit), 50);
    const tasks = await this.prisma.agentTask.findMany({
      where: {
        userId,
        status: { in: ['AWAITING_APPROVAL', 'COMPLETED', 'FAILED'] },
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        agentType: true,
        status: true,
        goal: true,
        errorMessage: true,
        completedAt: true,
        createdAt: true,
      },
    });

    return tasks.map((task) => {
      const type: UserNotificationItem['type'] =
        task.status === 'AWAITING_APPROVAL'
          ? 'approval'
          : task.status === 'FAILED'
            ? 'warning'
            : 'agent';

      const title =
        task.status === 'AWAITING_APPROVAL'
          ? 'Action Approval Required'
          : task.status === 'FAILED'
            ? 'Agent Execution Failed'
            : `${task.agentType} Task Completed`;

      const description =
        task.status === 'FAILED' && task.errorMessage
          ? task.errorMessage
          : task.goal.slice(0, 120);

      return {
        id: task.id,
        type,
        title,
        description,
        timestamp: (task.completedAt ?? task.createdAt).toISOString(),
        taskId: task.id,
        status: task.status,
      };
    });
  }
}
