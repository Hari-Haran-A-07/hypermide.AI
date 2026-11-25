import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';
import { AgentStatus } from '@prisma/client';
import { CreateAgentTaskDto } from './dto/create-agent-task.dto';
import { AiService } from '../ai/ai.service';

export interface AgentStep {
  index: number;
  type: 'THINK' | 'TOOL_CALL' | 'OBSERVE' | 'RESPOND';
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: unknown;
  thinkingText?: string;
  durationMs?: number;
}

export interface AgentTool {
  name: string;
  description: string;
  execute: (input: Record<string, unknown>) => Promise<unknown>;
}

@Injectable()
export class AgentOrchestrator {
  private readonly logger = new Logger(AgentOrchestrator.name);

  private tools: Map<string, AgentTool> = new Map([
    ['web_search', {
      name: 'web_search',
      description: 'Search the web for current information',
      execute: async (input) => ({ results: `Search results for: ${input.query}`, timestamp: new Date().toISOString() }),
    }],
    ['code_execute', {
      name: 'code_execute',
      description: 'Execute Python code in a sandboxed environment',
      execute: async (input) => ({ output: `Execution output for code block`, success: true }),
    }],
    ['file_read', {
      name: 'file_read',
      description: 'Read contents of an uploaded file',
      execute: async (input) => ({ content: `File content for: ${input.fileId}` }),
    }],
  ]);

  constructor(
    private prisma: PrismaService,
    @InjectRedis() private redis: Redis,
  ) {}

  async createTask(userId: string, dto: CreateAgentTaskDto): Promise<string> {
    const task = await this.prisma.agentTask.create({
      data: {
        userId,
        agentType: dto.agentType,
        goal: dto.goal,
        riskTier: this.assessRiskTier(dto.agentType),
        requiresApproval: this.assessRiskTier(dto.agentType) >= 3,
      },
    });

    // Queue the task
    await this.redis.lpush('agent:task:queue', JSON.stringify({ taskId: task.id }));
    this.logger.log(`Agent task created: ${task.id} type=${dto.agentType}`);

    return task.id;
  }

  async executeTask(taskId: string): Promise<void> {
    const task = await this.prisma.agentTask.findUnique({ where: { id: taskId } });
    if (!task) return;

    if (task.requiresApproval && !task.approvedAt) {
      this.logger.log(`Task ${taskId} awaiting human approval (tier ${task.riskTier})`);
      return;
    }

    await this.prisma.agentTask.update({
      where: { id: taskId },
      data: { status: AgentStatus.RUNNING, startedAt: new Date() },
    });

    try {
      const steps = await this.runReActLoop(task.goal, taskId);

      await this.prisma.agentTask.update({
        where: { id: taskId },
        data: {
          status: AgentStatus.COMPLETED,
          completedAt: new Date(),
          result: { steps, summary: `Completed ${steps.length} steps` },
        },
      });
    } catch (err: any) {
      await this.prisma.agentTask.update({
        where: { id: taskId },
        data: { status: AgentStatus.FAILED, errorMessage: err.message },
      });
    }
  }

  private async runReActLoop(goal: string, taskId: string): Promise<AgentStep[]> {
    const steps: AgentStep[] = [];
    const maxIterations = 10;

    for (let i = 0; i < maxIterations; i++) {
      const thinkStart = Date.now();

      // THINK step
      const thinking = `Analyzing goal: "${goal}" — Step ${i + 1}`;
      steps.push({
        index: i * 2,
        type: 'THINK',
        thinkingText: thinking,
        durationMs: Date.now() - thinkStart,
      });

      await this.prisma.executionLog.create({
        data: {
          taskId,
          stepIndex: i * 2,
          stepType: 'THINK',
          thinkingText: thinking,
          durationMs: Date.now() - thinkStart,
        },
      });

      // For now, complete after first iteration (real impl uses LLM to decide)
      steps.push({
        index: i * 2 + 1,
        type: 'RESPOND',
        thinkingText: `Goal completed successfully: ${goal}`,
        durationMs: 100,
      });

      await this.prisma.executionLog.create({
        data: {
          taskId,
          stepIndex: i * 2 + 1,
          stepType: 'RESPOND',
          thinkingText: `Completed: ${goal}`,
          durationMs: 100,
        },
      });

      break; // MVP: single iteration
    }

    return steps;
  }

  async approveTask(taskId: string, userId: string): Promise<void> {
    await this.prisma.agentTask.update({
      where: { id: taskId },
      data: { approvedAt: new Date(), approvedBy: userId },
    });
    await this.redis.lpush('agent:task:queue', JSON.stringify({ taskId }));
  }

  private assessRiskTier(agentType: string): number {
    const tiers: Record<string, number> = {
      RESEARCH: 1, MATH: 1, EDUCATION: 1, SECURITY: 1,
      CREATIVE: 2, BUSINESS: 2, DATA: 2, ASSISTANT: 2,
      CODING: 3,
    };
    return tiers[agentType] ?? 2;
  }
}
