// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Base Agent (abstract)
// ───────────────────────────────────────────────────────────
import { Logger } from '@nestjs/common';
import {
  AgentType,
  AgentDescriptor,
  AgentCapability,
  AgentTaskInput,
  AgentTaskOutput,
  ExecutionStep,
  TaskStatus,
} from '../types';

export abstract class BaseAgent {
  protected readonly logger: Logger;
  protected aiService?: {
    hasAnyConfiguredProvider: () => boolean;
    generateCompletion: (userId: string, opts: any) => Promise<any>;
    selectBestModel: (task: any, budget?: any, requireStructuredOutput?: boolean) => string;
  };

  constructor() {
    this.logger = new Logger(this.constructor.name);
  }

  /** Attach AI service at runtime when running inside NestJS DI */
  attachAiService(aiService: NonNullable<BaseAgent['aiService']>): void {
    this.aiService = aiService;
  }

  // ── Identity ──────────────────────────────────────────────
  abstract readonly agentType: AgentType;
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly capabilities: AgentCapability[];
  abstract readonly supportedModels: string[];
  abstract readonly defaultModel: string;
  abstract readonly riskTier: number;
  abstract readonly permissions: string[];

  /** System prompt used when calling an AI model */
  abstract readonly systemPrompt: string;

  /** Return full descriptor for registration */
  getDescriptor(): AgentDescriptor {
    return {
      type: this.agentType,
      name: this.name,
      description: this.description,
      capabilities: this.capabilities,
      supportedModels: this.supportedModels,
      defaultModel: this.defaultModel,
      riskTier: this.riskTier,
      permissions: this.permissions,
    };
  }

  // ── Execution ─────────────────────────────────────────────

  /**
   * Execute a task. The base implementation wraps `processTask`
   * with timing, error handling, and step tracking.
   */
  async execute(input: AgentTaskInput): Promise<AgentTaskOutput> {
    const startedAt = new Date().toISOString();
    const steps: ExecutionStep[] = [];

    this.logger.log(`[${this.name}] Starting task ${input.taskId}: ${input.goal}`);

    try {
      // THINK step — log receipt
      steps.push({
        index: 0,
        type: 'THINK',
        thinkingText: `Analyzing task: "${input.goal}"`,
        durationMs: 0,
        timestamp: new Date().toISOString(),
      });

      const result = await this.processTask(input, steps);

      // RESPOND step
      steps.push({
        index: steps.length,
        type: 'RESPOND',
        thinkingText: result.summary,
        durationMs: 0,
        timestamp: new Date().toISOString(),
      });

      return {
        taskId: input.taskId,
        agentType: this.agentType,
        status: TaskStatus.COMPLETED,
        result: result.data,
        summary: result.summary,
        steps,
        startedAt,
        completedAt: new Date().toISOString(),
      };
    } catch (err: any) {
      this.logger.error(`[${this.name}] Task ${input.taskId} failed: ${err.message}`);
      return {
        taskId: input.taskId,
        agentType: this.agentType,
        status: TaskStatus.FAILED,
        summary: `Execution failed: ${err.message}`,
        steps,
        errorMessage: err.message,
        startedAt,
        completedAt: new Date().toISOString(),
      };
    }
  }

  /**
   * Sub-classes implement the actual work here.
   * They may push additional steps into the `steps` array.
   */
  protected abstract processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }>;

  // ── Helpers ───────────────────────────────────────────────

  protected addStep(
    steps: ExecutionStep[],
    type: ExecutionStep['type'],
    opts: Partial<ExecutionStep>,
  ): void {
    steps.push({
      index: steps.length,
      type,
      durationMs: 0,
      timestamp: new Date().toISOString(),
      ...opts,
    });
  }

  /** Build messages array for an AI call */
  protected buildMessages(
    goal: string,
    context?: string,
  ): { role: string; content: string }[] {
    const messages: { role: string; content: string }[] = [
      { role: 'system', content: this.systemPrompt },
    ];
    if (context) {
      messages.push({ role: 'user', content: `Context: ${context}` });
    }
    messages.push({ role: 'user', content: goal });
    return messages;
  }
}
