// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Coding Agent
// ───────────────────────────────────────────────────────────
import { BaseAgent } from './base-agent';
import {
  AgentType,
  AgentCapability,
  AgentTaskInput,
  ExecutionStep,
} from '../types';

export class CodingAgent extends BaseAgent {
  readonly agentType = AgentType.CODING;
  readonly name = 'Coding Agent';
  readonly description = 'Code generation, debugging, software architecture, refactoring, testing, documentation, and code review.';
  readonly capabilities: AgentCapability[] = [
    { name: 'code_generation', description: 'Generate production-quality code' },
    { name: 'debugging', description: 'Identify and fix bugs in code' },
    { name: 'code_review', description: 'Review code for quality, security, and best practices' },
    { name: 'refactoring', description: 'Improve code structure without changing behaviour' },
    { name: 'testing', description: 'Generate unit and integration tests' },
    { name: 'documentation', description: 'Generate technical documentation and comments' },
  ];
  readonly supportedModels = ['gpt-4o', 'claude-3-5-sonnet-20241022', 'claude-opus-4', 'deepseek-chat'];
  readonly defaultModel = 'claude-3-5-sonnet-20241022';
  readonly riskTier = 3;
  readonly permissions = ['code_execute', 'file_read', 'file_write'];

  readonly systemPrompt = `You are HYPERMIND Coding Agent.
Your role is to assist with all software engineering tasks.

Guidelines:
- Write clean, well-documented, type-safe code
- Follow established project conventions
- Include error handling and edge case coverage
- Write tests alongside production code
- Never introduce security vulnerabilities
- Explain architectural decisions

Output format: Return a JSON object with:
- "code": the generated or modified code
- "language": programming language used
- "explanation": brief explanation of the approach
- "tests": any test code generated
- "warnings": potential issues or caveats`;

  protected async processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }> {
    const start = Date.now();

    this.addStep(steps, 'THINK', {
      thinkingText: `Analysing coding task: "${input.goal}"`,
      durationMs: Date.now() - start,
    });

    this.addStep(steps, 'TOOL_CALL', {
      toolName: 'code_execute',
      toolInput: { task: input.goal },
      toolOutput: { status: 'ready_for_ai' },
      durationMs: Date.now() - start,
    });

    return {
      summary: `Coding task analysed: "${input.goal}". Ready for AI-powered code generation when provider is active.`,
      data: {
        task: input.goal,
        status: 'framework_ready',
        capabilities: this.capabilities.map((c) => c.name),
      },
    };
  }
}
