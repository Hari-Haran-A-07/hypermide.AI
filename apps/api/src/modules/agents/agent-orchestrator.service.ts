// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Central Agent Orchestrator (Day 5 Rewrite)
// ───────────────────────────────────────────────────────────
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';
import { AgentStatus } from '@prisma/client';
import { CreateAgentTaskDto } from './dto/create-agent-task.dto';
import { AgentRegistry } from './sub-agents/agent-registry';
import { AppGateway } from '../websocket/app.gateway';
import {
  AgentType,
  TaskStatus,
  TaskPriority,
  AgentTaskInput,
  AgentTaskOutput,
  IntentAnalysis,
  OrchestrationEvent,
} from './types';

export interface AgentStep {
  index: number;
  type: 'THINK' | 'TOOL_CALL' | 'OBSERVE' | 'RESPOND' | 'DELEGATE';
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
  private readonly activityLog: OrchestrationEvent[] = [];

  constructor(
    private readonly prisma: PrismaService,
    @InjectRedis() private readonly redis: Redis,
    private readonly registry: AgentRegistry,
    private readonly gateway: AppGateway,
  ) {}

  // ═══════════════════════════════════════════════════════════
  //  TASK LIFECYCLE
  // ═══════════════════════════════════════════════════════════

  async createTask(userId: string, dto: CreateAgentTaskDto): Promise<string> {
    const riskTier = this.assessRiskTier(dto.agentType);

    const task = await this.prisma.agentTask.create({
      data: {
        userId,
        agentType: dto.agentType,
        goal: dto.goal,
        plan: dto.context ? { context: dto.context } : undefined,
        riskTier,
        requiresApproval: riskTier >= 3,
      },
    });

    this.emitEvent('TASK_CREATED', task.id, undefined, `Task created: ${dto.goal}`);

    // If approval not needed, queue immediately
    if (!task.requiresApproval) {
      await this.queueTask(task.id);
    } else {
      this.gateway.emitApprovalRequired(userId, {
        taskId: task.id,
        agentType: dto.agentType,
        goal: dto.goal,
        riskTier,
      });
    }

    this.logger.log(`Task ${task.id} created (type=${dto.agentType}, risk=${riskTier})`);
    return task.id;
  }

  async approveTask(taskId: string, userId: string): Promise<void> {
    await this.prisma.agentTask.update({
      where: { id: taskId },
      data: { approvedAt: new Date(), approvedBy: userId },
    });
    await this.queueTask(taskId);
    this.logger.log(`Task ${taskId} approved by ${userId}`);
  }

  // ═══════════════════════════════════════════════════════════
  //  ORCHESTRATION PIPELINE
  //
  //  USER REQUEST → INTENT ANALYSIS → TASK PLANNING →
  //  AGENT SELECTION → TASK DELEGATION → AGENT EXECUTION →
  //  RESULT COLLECTION → VERIFICATION → FINAL RESPONSE
  // ═══════════════════════════════════════════════════════════

  async executeTask(taskId: string): Promise<void> {
    const task = await this.prisma.agentTask.findUnique({ where: { id: taskId } });
    if (!task) {
      this.logger.warn(`Task ${taskId} not found`);
      return;
    }

    if (task.requiresApproval && !task.approvedAt) {
      this.logger.log(`Task ${taskId} awaiting approval (tier ${task.riskTier})`);
      return;
    }

    // ── Mark RUNNING ────────────────────────────────────────
    await this.prisma.agentTask.update({
      where: { id: taskId },
      data: { status: AgentStatus.RUNNING, startedAt: new Date() },
    });
    this.gateway.emitAgentUpdate(task.userId, taskId, { status: 'RUNNING' });
    this.emitEvent('EXECUTION_STARTED', taskId, undefined, 'Execution started');

    try {
      // ── 1. INTENT ANALYSIS ────────────────────────────────
      const intent = this.analyseIntent(task.goal, task.agentType);
      this.emitEvent('TASK_PLANNED', taskId, undefined, `Plan: ${intent.taskBreakdown.length} sub-tasks identified`);

      await this.logStep(taskId, 0, 'THINK', `Intent: ${intent.objective} → ${intent.requiredAgents.join(', ')}`);

      // ── 2. AGENT SELECTION & DELEGATION ───────────────────
      const outputs: AgentTaskOutput[] = [];

      // Separate sequential and parallel tasks based on dependencies
      const { sequential, parallel } = this.partitionTasks(intent);

      // Execute parallel tasks first (no dependencies)
      if (parallel.length > 0) {
        const parallelResults = await Promise.allSettled(
          parallel.map((sub) => this.delegateToAgent(taskId, task.userId, sub, intent)),
        );

        for (const result of parallelResults) {
          if (result.status === 'fulfilled') {
            outputs.push(result.value);
          } else {
            this.logger.error(`Parallel sub-task failed: ${result.reason}`);
          }
        }
      }

      // Execute sequential tasks (have dependencies)
      for (const sub of sequential) {
        const output = await this.delegateToAgent(taskId, task.userId, sub, intent);
        outputs.push(output);
      }

      // ── 3. VERIFICATION ──────────────────────────────────
      let verified = true;
      if (intent.requiresVerification && this.registry.has(AgentType.VERIFICATION)) {
        this.emitEvent('VERIFICATION_STARTED', taskId, AgentType.VERIFICATION, 'Verification started');
        const verAgent = this.registry.getOrThrow(AgentType.VERIFICATION);

        const verInput: AgentTaskInput = {
          taskId: `${taskId}-verify`,
          goal: `Verify outputs for: ${task.goal}`,
          inputData: { agentOutput: outputs.map((o) => o.result) },
          priority: TaskPriority.HIGH,
          userId: task.userId,
        };

        const verResult = await verAgent.execute(verInput);
        verified = verResult.status === TaskStatus.COMPLETED;

        await this.logStep(taskId, outputs.length + 1, 'OBSERVE',
          `Verification: ${verResult.summary}`);
      }

      // ── 4. FINAL RESPONSE ────────────────────────────────
      const summary = this.buildFinalSummary(task.goal, outputs, verified);

      await this.prisma.agentTask.update({
        where: { id: taskId },
        data: {
          status: AgentStatus.COMPLETED,
          completedAt: new Date(),
          result: JSON.parse(JSON.stringify({
            outputs: outputs.map((o) => ({
              agentType: o.agentType,
              status: o.status,
              summary: o.summary,
              result: o.result,
            })),
            summary,
            verified,
          })),
        },
      });

      this.gateway.emitAgentUpdate(task.userId, taskId, {
        status: 'COMPLETED',
        summary,
      });
      this.emitEvent('TASK_COMPLETED', taskId, undefined, summary);
      this.logger.log(`Task ${taskId} completed: ${summary}`);
    } catch (err: any) {
      this.logger.error(`Task ${taskId} failed: ${err.message}`);

      await this.prisma.agentTask.update({
        where: { id: taskId },
        data: {
          status: AgentStatus.FAILED,
          errorMessage: err.message,
          completedAt: new Date(),
        },
      });

      this.gateway.emitAgentUpdate(task.userId, taskId, {
        status: 'FAILED',
        error: err.message,
      });
      this.emitEvent('TASK_FAILED', taskId, undefined, err.message);
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  INTENT ANALYSIS
  // ═══════════════════════════════════════════════════════════

  private analyseIntent(goal: string, agentType: string): IntentAnalysis {
    const primary = this.resolveAgentType(agentType);
    const requiredAgents: AgentType[] = [primary];

    // Determine complexity and whether verification is needed
    const wordCount = goal.split(/\s+/).length;
    const complexity: 'simple' | 'moderate' | 'complex' =
      wordCount > 50 ? 'complex' : wordCount > 20 ? 'moderate' : 'simple';

    const requiresVerification = complexity !== 'simple' || primary === AgentType.RESEARCH;

    // For complex tasks, add supporting agents
    if (complexity === 'complex') {
      if (primary !== AgentType.SECURITY) requiredAgents.push(AgentType.SECURITY);
    }

    const taskBreakdown = requiredAgents.map((type, i) => ({
      description: type === primary ? goal : `Security review for: ${goal}`,
      agentType: type,
      priority: type === primary ? TaskPriority.HIGH : TaskPriority.MEDIUM,
      dependencies: type === primary ? [] : ['0'], // secondary tasks depend on primary
    }));

    return {
      objective: goal,
      requiredAgents,
      taskBreakdown,
      estimatedComplexity: complexity,
      requiresVerification,
    };
  }

  // ═══════════════════════════════════════════════════════════
  //  AGENT DELEGATION
  // ═══════════════════════════════════════════════════════════

  private async delegateToAgent(
    parentTaskId: string,
    userId: string,
    sub: IntentAnalysis['taskBreakdown'][0],
    intent: IntentAnalysis,
  ): Promise<AgentTaskOutput> {
    const agent = this.registry.getOrThrow(sub.agentType);

    this.emitEvent('AGENT_ASSIGNED', parentTaskId, sub.agentType, `Delegated to ${agent.getDescriptor().name}`);
    this.gateway.emitAgentStep(userId, parentTaskId, {
      agent: sub.agentType,
      step: 'DELEGATING',
      message: `Assigned to ${agent.getDescriptor().name}`,
    });

    const input: AgentTaskInput = {
      taskId: `${parentTaskId}-${sub.agentType}`,
      goal: sub.description,
      context: intent.objective,
      priority: sub.priority,
      userId,
    };

    // Create a sub-task record in DB
    await this.prisma.agentTask.create({
      data: {
        id: input.taskId,
        userId,
        agentType: sub.agentType,
        goal: sub.description,
        parentTaskId,
        riskTier: agent.getDescriptor().riskTier,
        status: AgentStatus.RUNNING,
        startedAt: new Date(),
      },
    });

    const output = await agent.execute(input);

    // Update sub-task
    const dbStatus = output.status === TaskStatus.COMPLETED
      ? AgentStatus.COMPLETED
      : AgentStatus.FAILED;

    await this.prisma.agentTask.update({
      where: { id: input.taskId },
      data: {
        status: dbStatus,
        completedAt: new Date(),
        result: output.result as any,
        errorMessage: output.errorMessage,
      },
    });

    // Log each step
    for (const step of output.steps) {
      await this.logStep(
        parentTaskId,
        step.index,
        step.type as any,
        step.thinkingText ?? step.toolName ?? '',
        step.toolName,
        step.toolInput,
        step.toolOutput,
      );
    }

    this.emitEvent(
      output.status === TaskStatus.COMPLETED ? 'STEP_COMPLETED' : 'TASK_FAILED',
      parentTaskId,
      sub.agentType,
      output.summary,
    );

    return output;
  }

  // ═══════════════════════════════════════════════════════════
  //  HELPERS
  // ═══════════════════════════════════════════════════════════

  private partitionTasks(intent: IntentAnalysis) {
    const sequential: IntentAnalysis['taskBreakdown'] = [];
    const parallel: IntentAnalysis['taskBreakdown'] = [];

    for (const sub of intent.taskBreakdown) {
      if (sub.dependencies.length === 0) {
        parallel.push(sub);
      } else {
        sequential.push(sub);
      }
    }

    return { sequential, parallel };
  }

  private buildFinalSummary(goal: string, outputs: AgentTaskOutput[], verified: boolean): string {
    const succeeded = outputs.filter((o) => o.status === TaskStatus.COMPLETED).length;
    const failed = outputs.filter((o) => o.status === TaskStatus.FAILED).length;
    const parts = [`Goal: "${goal}"`];
    parts.push(`Agents: ${outputs.length} (${succeeded} succeeded, ${failed} failed)`);
    if (verified) parts.push('Verification: PASSED');
    return parts.join(' | ');
  }

  private resolveAgentType(raw: string): AgentType {
    const mapping: Record<string, AgentType> = {
      RESEARCH: AgentType.RESEARCH,
      CODING: AgentType.CODING,
      CINEMA: AgentType.CINEMA,
      CREATIVE: AgentType.CREATIVE,
      DATA: AgentType.DATA_ANALYSIS,
      DATA_ANALYSIS: AgentType.DATA_ANALYSIS,
      SECURITY: AgentType.SECURITY,
      VERIFICATION: AgentType.VERIFICATION,
      // Legacy compatibility
      MATH: AgentType.RESEARCH,
      EDUCATION: AgentType.RESEARCH,
      BUSINESS: AgentType.DATA_ANALYSIS,
      ASSISTANT: AgentType.RESEARCH,
    };
    return mapping[raw] ?? AgentType.RESEARCH;
  }

  private assessRiskTier(agentType: string): number {
    const tiers: Record<string, number> = {
      RESEARCH: 1,
      MATH: 1,
      EDUCATION: 1,
      SECURITY: 1,
      VERIFICATION: 1,
      CREATIVE: 2,
      CINEMA: 2,
      BUSINESS: 2,
      DATA: 2,
      DATA_ANALYSIS: 2,
      ASSISTANT: 2,
      CODING: 3,
    };
    return tiers[agentType] ?? 2;
  }

  private async queueTask(taskId: string): Promise<void> {
    await this.redis.lpush('agent:task:queue', JSON.stringify({ taskId }));
    // Auto-execute for now (production: use a worker/consumer)
    setImmediate(() => this.executeTask(taskId).catch((e) => this.logger.error(e)));
  }

  private async logStep(
    taskId: string,
    stepIndex: number,
    stepType: string,
    text: string,
    toolName?: string,
    toolInput?: Record<string, unknown>,
    toolOutput?: unknown,
  ): Promise<void> {
    try {
      await this.prisma.executionLog.create({
        data: {
          taskId,
          stepIndex,
          stepType,
          thinkingText: text,
          toolName,
          toolInput: toolInput as any,
          toolOutput: toolOutput as any,
          durationMs: 0,
        },
      });
    } catch {
      // Non-critical — log but don't fail the task
      this.logger.warn(`Failed to log step ${stepIndex} for task ${taskId}`);
    }
  }

  private emitEvent(
    type: OrchestrationEvent['type'],
    taskId: string,
    agentType?: AgentType,
    message?: string,
  ): void {
    const event: OrchestrationEvent = {
      id: `${taskId}-${Date.now()}`,
      type,
      taskId,
      agentType,
      message: message ?? type,
      timestamp: new Date().toISOString(),
    };
    this.activityLog.push(event);

    // Keep only last 500 events in memory
    if (this.activityLog.length > 500) {
      this.activityLog.splice(0, this.activityLog.length - 500);
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  PUBLIC QUERIES
  // ═══════════════════════════════════════════════════════════

  getRegisteredAgents() {
    return this.registry.getAllDescriptors();
  }

  getActivityLog(limit = 50): OrchestrationEvent[] {
    return this.activityLog.slice(-limit);
  }
}
