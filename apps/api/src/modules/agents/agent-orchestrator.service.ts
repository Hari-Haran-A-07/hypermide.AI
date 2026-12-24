// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Central Agent Orchestrator (Day 5 + Day 6)
// ───────────────────────────────────────────────────────────
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';
import { AgentStatus } from '@prisma/client';
import { CreateAgentTaskDto } from './dto/create-agent-task.dto';
import { AgentRegistry } from './sub-agents/agent-registry';
import { AppGateway } from '../websocket/app.gateway';
import { SecurityService } from '../../shared/security/security.service';
import { ContentSafetyService } from '../safety/content-safety.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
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
  private readonly MAX_ACTIVE_TASKS_PER_USER = 12;
  private readonly MAX_SUBTASKS_PER_PARENT = 10;

  constructor(
    private readonly prisma: PrismaService,
    @InjectRedis() private readonly redis: Redis,
    private readonly registry: AgentRegistry,
    private readonly gateway: AppGateway,
    @Optional() private readonly securityService?: SecurityService,
    @Optional() private readonly contentSafetyService?: ContentSafetyService,
    @Optional() private readonly subscriptionsService?: SubscriptionsService,
  ) {}

  // ═══════════════════════════════════════════════════════════
  //  TASK LIFECYCLE
  // ═══════════════════════════════════════════════════════════

  async createTask(userId: string, dto: CreateAgentTaskDto): Promise<string> {
    if (this.contentSafetyService && dto.goal) {
      this.contentSafetyService.assertInputAllowed(dto.goal, {
        channel: 'agent',
        userId,
      });
    }
    if (this.securityService && dto.goal) {
      const scan = this.securityService.detectPromptInjection(dto.goal);
      if (scan.riskScore >= 70) {
        await this.securityService
          .logAuditEvent(userId, 'AGENT_TASK_BLOCKED', 'agent_task', 'BLOCKED', {
            riskScore: scan.riskScore,
            patterns: scan.matchedPatterns,
          })
          .catch(() => undefined);
        throw new BadRequestException(
          'Task goal rejected by safety policy: unsafe instruction-override pattern detected',
        );
      }
    }

    if (typeof this.prisma.agentTask?.count === 'function') {
      const maxConcurrent = this.subscriptionsService
        ? await this.subscriptionsService
            .getMaxConcurrentAgentTasks(userId)
            .catch(() => this.MAX_ACTIVE_TASKS_PER_USER)
        : this.MAX_ACTIVE_TASKS_PER_USER;

      const activeCount = await this.prisma.agentTask.count({
        where: {
          userId,
          parentTaskId: null,
          status: { in: ['IDLE', 'RUNNING', 'AWAITING_APPROVAL'] as any },
        },
      });
      if (activeCount >= maxConcurrent) {
        throw new BadRequestException(
          `Concurrent active agent task limit reached (${maxConcurrent})`,
        );
      }
    }

    const riskTier = this.assessRiskTier(dto.agentType);
    const requiresApproval = riskTier >= 3;

    const task = await this.prisma.agentTask.create({
      data: {
        userId,
        agentType: dto.agentType,
        goal: dto.goal,
        plan: dto.context ? { context: dto.context } : undefined,
        riskTier,
        requiresApproval,
        status: requiresApproval ? AgentStatus.AWAITING_APPROVAL : AgentStatus.IDLE,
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
    if (task.status === AgentStatus.CANCELLED) {
      throw new BadRequestException('Cannot approve a cancelled task');
    }
    if (task.status === AgentStatus.COMPLETED) {
      throw new BadRequestException('Task is already completed');
    }
    if (task.status === AgentStatus.RUNNING) {
      throw new BadRequestException('Task is already running');
    }

    await this.prisma.agentTask.update({
      where: { id: taskId },
      data: {
        approvedAt: new Date(),
        approvedBy: userId,
        status: AgentStatus.IDLE,
      },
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

      // ── 2. AGENT SELECTION & WAVE DAG DELEGATION ──────────
      const outputs: AgentTaskOutput[] = [];
      const outputsByIndex = new Map<number, AgentTaskOutput>();
      const rawPlanContext =
        task.plan && typeof task.plan === 'object' && 'context' in (task.plan as Record<string, unknown>)
          ? String((task.plan as Record<string, unknown>).context ?? '')
          : '';
      const sharedContext: Record<string, unknown> = {
        objective: intent.objective,
        ...(rawPlanContext
          ? {
              userContext: this.securityService
                ? this.securityService.sanitizeInput(rawPlanContext)
                : rawPlanContext,
            }
          : {}),
      };

      if (intent.taskBreakdown.length > this.MAX_SUBTASKS_PER_PARENT) {
        throw new BadRequestException(
          `Task breakdown exceeds maximum delegated subtask cap (${this.MAX_SUBTASKS_PER_PARENT})`,
        );
      }

      const waves = this.buildExecutionWaves(intent.taskBreakdown);

      for (const wave of waves) {
        if (await this.isCancelled(taskId)) {
          this.logger.log(`Task ${taskId} aborted cleanly prior to wave ${wave.waveIndex}`);
          return;
        }

        const waveResults = await Promise.allSettled(
          wave.items.map((item) => {
            const dependencyOutputs: Record<string, unknown> = {};
            for (const depKey of item.task.dependencies) {
              const depOut = outputsByIndex.get(Number(depKey));
              if (depOut) {
                dependencyOutputs[depOut.agentType] = {
                  status: depOut.status,
                  summary: depOut.summary,
                  result: depOut.result,
                };
              }
            }
            const scopedInputData: Record<string, unknown> = {
              ...sharedContext,
              dependencyOutputs,
              provenance: {
                delegatedBy: 'AgentOrchestrator',
                parentTaskId: taskId,
                waveIndex: wave.waveIndex,
              },
            };
            return this.delegateToAgent(taskId, task.userId, item.task, intent, scopedInputData);
          }),
        );

        for (let i = 0; i < waveResults.length; i++) {
          const item = wave.items[i];
          const result = waveResults[i];
          let out: AgentTaskOutput;
          if (result.status === 'fulfilled') {
            out = result.value;
          } else {
            this.logger.error(`DAG wave ${wave.waveIndex} sub-task failed (${item.task.agentType}): ${result.reason}`);
            out = {
              taskId: `${taskId}-${item.task.agentType}-failed`,
              agentType: item.task.agentType,
              status: TaskStatus.FAILED,
              summary: `Sub-task failed: ${result.reason?.message ?? String(result.reason)}`,
              steps: [],
              errorMessage: result.reason?.message ?? String(result.reason),
              startedAt: new Date().toISOString(),
              completedAt: new Date().toISOString(),
            };
          }
          outputs.push(out);
          outputsByIndex.set(item.index, out);
          sharedContext[out.agentType] = {
            status: out.status,
            summary: out.summary,
          };
        }
      }

      if (await this.isCancelled(taskId)) return;

      // ── 3. VERIFICATION ──────────────────────────────────
      const failedSubtasks = outputs.filter((o) => o.status === TaskStatus.FAILED).length;
      let verified = false;
      let verificationVerdict = intent.requiresVerification ? 'UNVERIFIED' : 'NOT_REQUIRED';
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
          inputData: {
            agentOutput: {
              failedSubtasks,
              outputs: outputs.map((o) => ({
                agentType: o.agentType,
                status: o.status,
                summary: o.summary,
                result: o.result,
              })),
            },
          },
          priority: TaskPriority.HIGH,
          userId: task.userId,
        };

        const verResult = await this.executeWithRetryAndTimeout(
          () => verAgent.execute(verInput),
          this.DEFAULT_TIMEOUT_MS,
          1,
          `${taskId}-verify`,
        );
        const verData = (verResult.result as Record<string, unknown> | undefined) ?? {};
        verificationVerdict = String(verData.verdict ?? 'PENDING_AI');
        verified =
          failedSubtasks === 0 &&
          verResult.status === TaskStatus.COMPLETED &&
          (verificationVerdict === 'APPROVED' || verData.verified === true);

        await this.logStep(
          taskId,
          outputs.length + 1,
          'OBSERVE',
          `Verification (${verificationVerdict}): ${verResult.summary}`,
        );
      } else {
        verified = failedSubtasks === 0;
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
              verificationVerdict,
              failedSubtasks,
              provenance: {
                delegatedBy: 'AgentOrchestrator',
                parentTaskId: taskId,
                sourceTaskIds: outputs.map((o) => o.taskId),
              },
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
    sharedInputData?: Record<string, unknown>,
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

    const subTaskId = randomUUID();
    const input: AgentTaskInput = {
      taskId: subTaskId,
      goal: sub.description,
      context: intent.objective,
      inputData: sharedInputData,
      dependencies: sub.dependencies,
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

  /**
   * Topological DAG scheduler that partitions subtasks into ordered execution waves
   * and throws BadRequestException on invalid or circular dependencies.
   */
  buildExecutionWaves(
    taskBreakdown: IntentAnalysis['taskBreakdown'],
  ): { waveIndex: number; items: { index: number; task: IntentAnalysis['taskBreakdown'][0] }[] }[] {
    const n = taskBreakdown.length;
    if (n === 0) return [];

    const inDegree = new Array<number>(n).fill(0);
    const dependents: number[][] = Array.from({ length: n }, () => []);

    for (let i = 0; i < n; i++) {
      const seenDeps = new Set<number>();
      for (const depStr of taskBreakdown[i].dependencies ?? []) {
        const depIdx = Number(depStr);
        if (!Number.isInteger(depIdx) || depIdx < 0 || depIdx >= n) {
          throw new BadRequestException(
            `Invalid dependency index "${depStr}" on task ${i} (${taskBreakdown[i].agentType})`,
          );
        }
        if (depIdx === i) {
          throw new BadRequestException(
            `Self-dependency detected on task ${i} (${taskBreakdown[i].agentType})`,
          );
        }
        if (!seenDeps.has(depIdx)) {
          seenDeps.add(depIdx);
          inDegree[i] += 1;
          dependents[depIdx].push(i);
        }
      }
    }

    let ready: number[] = [];
    for (let i = 0; i < n; i++) {
      if (inDegree[i] === 0) ready.push(i);
    }

    const waves: {
      waveIndex: number;
      items: { index: number; task: IntentAnalysis['taskBreakdown'][0] }[];
    }[] = [];
    let processed = 0;

    while (ready.length > 0) {
      const currentWave = ready;
      ready = [];
      waves.push({
        waveIndex: waves.length,
        items: currentWave.map((idx) => ({ index: idx, task: taskBreakdown[idx] })),
      });
      processed += currentWave.length;

      for (const doneIdx of currentWave) {
        for (const depIdx of dependents[doneIdx]) {
          inDegree[depIdx] -= 1;
          if (inDegree[depIdx] === 0) {
            ready.push(depIdx);
          }
        }
      }
    }

    if (processed !== n) {
      throw new BadRequestException('Circular task dependency detected in orchestration DAG');
    }

    return waves;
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
    try {
      await this.redis.lpush('agent:task:queue', JSON.stringify({ taskId }));
    } catch {
      this.logger.warn(`Redis unavailable while queuing task ${taskId}; executing inline`);
    }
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
