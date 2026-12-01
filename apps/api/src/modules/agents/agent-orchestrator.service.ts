// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Central Agent Orchestrator (Day 5 + Day 6)
// ───────────────────────────────────────────────────────────
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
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
  private readonly activityLog: (OrchestrationEvent & { userId?: string })[] = [];
  private readonly cancelledTasks = new Set<string>();
  private readonly DEFAULT_TIMEOUT_MS = 45000;
  private readonly DEFAULT_RETRIES = 1;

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

    this.emitEvent('TASK_CREATED', task.id, undefined, `Task created: ${dto.goal}`, userId);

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
    const task = await this.prisma.agentTask.findFirst({ where: { id: taskId, userId } });
    if (!task) {
      throw new NotFoundException(`Task ${taskId} not found`);
    }
    await this.prisma.agentTask.update({
      where: { id: taskId },
      data: { approvedAt: new Date(), approvedBy: userId },
    });
    await this.queueTask(taskId);
    this.logger.log(`Task ${taskId} approved by ${userId}`);
  }

  async cancelTask(taskId: string, userId: string): Promise<void> {
    this.cancelledTasks.add(taskId);
    try {
      await this.redis.setex(`agent:task:cancelled:${taskId}`, 3600, '1');
    } catch {
      // Ignore Redis cache error cleanly
    }

    await this.prisma.agentTask.updateMany({
      where: { id: taskId, userId, status: { in: ['IDLE', 'RUNNING', 'AWAITING_APPROVAL'] as any } },
      data: { status: AgentStatus.CANCELLED, completedAt: new Date() },
    });

    this.gateway.emitAgentUpdate(userId, taskId, { status: 'CANCELLED' });
    this.emitEvent('TASK_FAILED', taskId, undefined, 'Task cancelled by user', userId);
    this.logger.log(`Task ${taskId} cancelled by user ${userId.slice(0, 8)}`);
  }

  async isCancelled(taskId: string): Promise<boolean> {
    if (this.cancelledTasks.has(taskId)) return true;
    try {
      const flag = await this.redis.get(`agent:task:cancelled:${taskId}`);
      if (flag === '1') {
        this.cancelledTasks.add(taskId);
        return true;
      }
    } catch {
      // Fallback to DB check below
    }
    const task = await this.prisma.agentTask.findUnique({
      where: { id: taskId },
      select: { status: true },
    });
    return task?.status === AgentStatus.CANCELLED;
  }

  // ═══════════════════════════════════════════════════════════
  //  ORCHESTRATION PIPELINE
  //
  //  USER REQUEST -> INTENT ANALYSIS -> TASK PLANNING ->
  //  AGENT SELECTION -> TASK DELEGATION -> AGENT EXECUTION ->
  //  RESULT COLLECTION -> VERIFICATION -> FINAL RESPONSE
  // ═══════════════════════════════════════════════════════════

  async executeTask(taskId: string): Promise<void> {
    const task = await this.prisma.agentTask.findUnique({ where: { id: taskId } });
    if (!task) {
      this.logger.warn(`Task ${taskId} not found`);
      return;
    }

    if (await this.isCancelled(taskId)) {
      this.logger.log(`Task ${taskId} was cancelled prior to execution`);
      return;
    }

    if (task.requiresApproval && !task.approvedAt) {
      this.logger.log(`Task ${taskId} awaiting approval (tier ${task.riskTier})`);
      return;
    }

    await this.prisma.agentTask.update({
      where: { id: taskId },
      data: { status: AgentStatus.RUNNING, startedAt: new Date() },
    });
    this.gateway.emitAgentUpdate(task.userId, taskId, { status: 'RUNNING' });
    this.emitEvent('EXECUTION_STARTED', taskId, undefined, 'Execution started', task.userId);

    try {
      // ── 1. INTENT ANALYSIS & CAPABILITY PLANNING ──────────
      const intent = this.analyseIntent(task.goal, task.agentType);
      this.emitEvent(
        'TASK_PLANNED',
        taskId,
        undefined,
        `Plan: ${intent.taskBreakdown.length} sub-tasks identified`,
        task.userId,
      );

      await this.logStep(
        taskId,
        0,
        'THINK',
        `Intent: ${intent.objective} -> ${intent.requiredAgents.join(', ')}`,
      );

      // ── 2. AGENT SELECTION & DELEGATION ───────────────────
      const outputs: AgentTaskOutput[] = [];
      const { sequential, parallel } = this.partitionTasks(intent);

      // Parallel execution for dependency-free subtasks
      if (parallel.length > 0 && !(await this.isCancelled(taskId))) {
        const parallelResults = await Promise.allSettled(
          parallel.map((sub) => this.delegateToAgent(taskId, task.userId, sub, intent)),
        );

        for (let i = 0; i < parallelResults.length; i++) {
          const result = parallelResults[i];
          if (result.status === 'fulfilled') {
            outputs.push(result.value);
          } else {
            const sub = parallel[i];
            this.logger.error(`Parallel sub-task failed (${sub.agentType}): ${result.reason}`);
            outputs.push({
              taskId: `${taskId}-${sub.agentType}-failed`,
              agentType: sub.agentType,
              status: TaskStatus.FAILED,
              summary: `Sub-task failed: ${result.reason?.message ?? String(result.reason)}`,
              steps: [],
              errorMessage: result.reason?.message ?? String(result.reason),
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
            });
          }
        }
      }

      // Sequential execution for dependent subtasks
      for (const sub of sequential) {
        if (await this.isCancelled(taskId)) {
          this.logger.log(`Task ${taskId} aborted cleanly due to cancellation`);
          return;
        }
        try {
          const output = await this.delegateToAgent(taskId, task.userId, sub, intent);
          outputs.push(output);
        } catch (err: any) {
          this.logger.error(`Sequential sub-task recovery (${sub.agentType}): ${err.message}`);
          outputs.push({
            taskId: `${taskId}-${sub.agentType}-failed`,
            agentType: sub.agentType,
            status: TaskStatus.FAILED,
            summary: `Recovered from sub-task failure: ${err.message}`,
            steps: [],
            errorMessage: err.message,
            startedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
          });
        }
      }

      if (await this.isCancelled(taskId)) return;

      // ── 3. VERIFICATION ──────────────────────────────────
      let verified = true;
      if (intent.requiresVerification && this.registry.has(AgentType.VERIFICATION)) {
        this.emitEvent(
          'VERIFICATION_STARTED',
          taskId,
          AgentType.VERIFICATION,
          'Verification started',
          task.userId,
        );
        const verAgent = this.registry.getOrThrow(AgentType.VERIFICATION);

        const verInput: AgentTaskInput = {
          taskId: `${taskId}-verify`,
          goal: `Verify outputs for: ${task.goal}`,
          inputData: { agentOutput: outputs.map((o) => o.result) },
          priority: TaskPriority.HIGH,
          userId: task.userId,
        };

        const verResult = await this.executeWithRetryAndTimeout(
          () => verAgent.execute(verInput),
          this.DEFAULT_TIMEOUT_MS,
          1,
          `${taskId}-verify`,
        );
        verified = verResult.status === TaskStatus.COMPLETED;

        await this.logStep(
          taskId,
          outputs.length + 1,
          'OBSERVE',
          `Verification: ${verResult.summary}`,
        );
      }

      // ── 4. FINAL RESPONSE ────────────────────────────────
      const summary = this.buildFinalSummary(task.goal, outputs, verified);

      await this.prisma.agentTask.update({
        where: { id: taskId },
        data: {
          status: AgentStatus.COMPLETED,
          completedAt: new Date(),
          result: JSON.parse(
            JSON.stringify({
              outputs: outputs.map((o) => ({
                agentType: o.agentType,
                status: o.status,
                summary: o.summary,
                result: o.result,
              })),
              summary,
              verified,
            }),
          ),
        },
      });

      this.gateway.emitAgentUpdate(task.userId, taskId, {
        status: 'COMPLETED',
        summary,
      });
      this.emitEvent('TASK_COMPLETED', taskId, undefined, summary, task.userId);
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
      this.emitEvent('TASK_FAILED', taskId, undefined, err.message, task.userId);
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  INTENT ANALYSIS & CAPABILITY MATCHING
  // ═══════════════════════════════════════════════════════════

  selectAgentForCapability(capability: string, fallback = AgentType.RESEARCH): AgentType {
    const matched = this.registry.findByCapability(capability);
    return matched ? matched.agentType : fallback;
  }

  private analyseIntent(goal: string, agentType: string): IntentAnalysis {
    const primary = this.resolveAgentType(agentType);
    const requiredAgents: AgentType[] = [primary];

    const wordCount = goal.split(/\s+/).length;
    const complexity: 'simple' | 'moderate' | 'complex' =
      wordCount > 50 ? 'complex' : wordCount > 20 ? 'moderate' : 'simple';

    const requiresVerification = complexity !== 'simple' || primary === AgentType.RESEARCH;

    if (complexity === 'complex') {
      if (primary !== AgentType.SECURITY) {
        const secType = this.selectAgentForCapability('vulnerability_scan', AgentType.SECURITY);
        if (!requiredAgents.includes(secType)) requiredAgents.push(secType);
      }
      if (/\b(data|statistic|metric|trend|chart)\b/i.test(goal) && !requiredAgents.includes(AgentType.DATA_ANALYSIS)) {
        const dataType = this.selectAgentForCapability('statistical_analysis', AgentType.DATA_ANALYSIS);
        if (!requiredAgents.includes(dataType)) requiredAgents.push(dataType);
      }
    }

    const taskBreakdown = requiredAgents.map((type) => ({
      description: type === primary ? goal : `${type} analysis supporting: ${goal}`,
      agentType: type,
      priority: type === primary ? TaskPriority.HIGH : TaskPriority.MEDIUM,
      dependencies: type === primary ? [] : ['0'],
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
  //  AGENT DELEGATION (WITH RETRY & TIMEOUT)
  // ═══════════════════════════════════════════════════════════

  private async delegateToAgent(
    parentTaskId: string,
    userId: string,
    sub: IntentAnalysis['taskBreakdown'][0],
    intent: IntentAnalysis,
  ): Promise<AgentTaskOutput> {
    const agent = this.registry.getOrThrow(sub.agentType);

    this.emitEvent(
      'AGENT_ASSIGNED',
      parentTaskId,
      sub.agentType,
      `Delegated to ${agent.getDescriptor().name}`,
      userId,
    );
    this.gateway.emitAgentStep(userId, parentTaskId, {
      agent: sub.agentType,
      step: 'DELEGATING',
      message: `Assigned to ${agent.getDescriptor().name}`,
    });

    const subTaskId = `${parentTaskId}-${sub.agentType}`;
    const input: AgentTaskInput = {
      taskId: subTaskId,
      goal: sub.description,
      context: intent.objective,
      priority: sub.priority,
      userId,
    };

    try {
      await this.prisma.agentTask.create({
        data: {
          id: subTaskId,
          userId,
          agentType: sub.agentType,
          goal: sub.description,
          parentTaskId,
          riskTier: agent.getDescriptor().riskTier,
          status: AgentStatus.RUNNING,
          startedAt: new Date(),
        },
      });
    } catch {
      // Subtask row optional if synthetic ID or DB conflict occurs
    }

    const output = await this.executeWithRetryAndTimeout(
      () => agent.execute(input),
      this.DEFAULT_TIMEOUT_MS,
      this.DEFAULT_RETRIES,
      parentTaskId,
      sub.agentType,
      userId,
    );

    const dbStatus = output.status === TaskStatus.COMPLETED ? AgentStatus.COMPLETED : AgentStatus.FAILED;

    try {
      await this.prisma.agentTask.updateMany({
        where: { id: subTaskId, userId },
        data: {
          status: dbStatus,
          completedAt: new Date(),
          result: output.result as any,
          errorMessage: output.errorMessage,
        },
      });
    } catch {
      // Non-critical update
    }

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
      userId,
    );

    return output;
  }

  async executeWithRetryAndTimeout<T>(
    operation: () => Promise<T>,
    timeoutMs: number,
    maxRetries: number,
    taskId: string,
    agentType?: AgentType,
    userId?: string,
  ): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        this.emitEvent(
          'RETRY_SCHEDULED',
          taskId,
          agentType,
          `Retry ${attempt}/${maxRetries} scheduled`,
          userId,
        );
        await new Promise((r) => setTimeout(r, Math.min(2000, 300 * attempt)));
      }

      try {
        return await new Promise<T>((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error(`Agent execution timed out after ${timeoutMs}ms`));
          }, timeoutMs);

          operation()
            .then((val) => {
              clearTimeout(timer);
              resolve(val);
            })
            .catch((err) => {
              clearTimeout(timer);
              reject(err);
            });
        });
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    throw lastError ?? new Error('Execution failed after retries');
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
      this.logger.warn(`Failed to log step ${stepIndex} for task ${taskId}`);
    }
  }

  private emitEvent(
    type: OrchestrationEvent['type'],
    taskId: string,
    agentType?: AgentType,
    message?: string,
    userId?: string,
  ): void {
    const event: OrchestrationEvent & { userId?: string } = {
      id: `${taskId}-${Date.now()}`,
      type,
      taskId,
      agentType,
      message: message ?? type,
      timestamp: new Date().toISOString(),
      userId,
    };
    this.activityLog.push(event);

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

  getActivityLog(limit = 50, userId?: string): OrchestrationEvent[] {
    const filtered = userId
      ? this.activityLog.filter((e) => !e.userId || e.userId === userId)
      : this.activityLog;
    return filtered.slice(-limit).map(({ userId: _u, ...rest }) => rest);
  }
}
