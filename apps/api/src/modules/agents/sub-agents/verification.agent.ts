// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Verification Agent
// ───────────────────────────────────────────────────────────
import { BaseAgent } from './base-agent';
import {
  AgentType,
  AgentCapability,
  AgentTaskInput,
  ExecutionStep,
} from '../types';

export class VerificationAgent extends BaseAgent {
  readonly agentType = AgentType.VERIFICATION;
  readonly name = 'Verification Agent';
  readonly description = 'Reviews outputs from other agents, checks factual consistency, detects incomplete responses, identifies unsupported claims, and validates task completion.';
  readonly capabilities: AgentCapability[] = [
    { name: 'output_review', description: 'Review and critique agent outputs' },
    { name: 'fact_checking', description: 'Verify factual accuracy of claims' },
    { name: 'completeness_check', description: 'Ensure all requirements are addressed' },
    { name: 'quality_assessment', description: 'Score output quality against criteria' },
    { name: 'correction_routing', description: 'Route outputs back for correction when needed' },
  ];
  readonly supportedModels = ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-pro'];
  readonly defaultModel = 'gemini-2.5-pro';
  readonly riskTier = 1;
  readonly permissions = ['read_all_outputs'];

  readonly systemPrompt = `You are HYPERMIND Verification Agent.
Your role is to quality-check outputs produced by other agents.

Guidelines:
- Check factual accuracy of all claims against provided sources ONLY
- Verify that the output fully addresses the original goal
- Identify any unsupported or unverifiable claims
- Check for internal consistency and contradictions
- Score completeness and quality
- If quality is below threshold, specify exactly what needs correction
- Never approve claims that lack corroborating evidence

Output format: Return a JSON object with:
- "verdict": "APPROVED" | "NEEDS_REVISION" | "REJECTED"
- "scores": { completeness, accuracy, consistency, quality, safety } (0-1 each)
- "issues": array of specific issues found
- "suggestions": improvement suggestions
- "overallScore": weighted average (0-1)`;

  protected async processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }> {
    const start = Date.now();

    this.addStep(steps, 'THINK', {
      thinkingText: `Reviewing agent output for task: "${input.goal}"`,
      durationMs: Date.now() - start,
    });

    const outputToVerify = input.inputData?.agentOutput;
    if (!outputToVerify) {
      return {
        summary: `Verification requested but no agent output provided to verify. Task: "${input.goal}"`,
        data: {
          verdict: 'NEEDS_REVISION',
          reason: 'No agent output was provided for verification',
          task: input.goal,
        },
      };
    }

    if (this.aiService && this.aiService.hasAnyConfiguredProvider()) {
      try {
        const model = this.aiService.selectBestModel('verification', 'balanced', true);
        const serialized = JSON.stringify(outputToVerify).slice(0, 6000);
        const completion = await this.aiService.generateCompletion(input.userId, {
          model,
          messages: this.buildMessages(
            `Verify these agent outputs against evidence:\n${serialized}`,
            input.context,
          ),
          responseFormat: 'json',
          temperature: 0.1,
          maxTokens: 1500,
        });

        const parsed = completion.structuredOutput ?? {};
        const verdict =
          parsed.verdict === 'APPROVED' || parsed.verdict === 'REJECTED'
            ? parsed.verdict
            : 'NEEDS_REVISION';

        this.addStep(steps, 'OBSERVE', {
          thinkingText: `Verification verdict via ${completion.model}: ${verdict}`,
          durationMs: Date.now() - start,
        });

        return {
          summary: `Verification complete (${verdict}) for "${input.goal}" via ${completion.model}`,
          data: {
            task: input.goal,
            status: 'verified_with_ai',
            verdict,
            scores: parsed.scores ?? null,
            issues: Array.isArray(parsed.issues) ? parsed.issues : [],
            suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
            overallScore: typeof parsed.overallScore === 'number' ? parsed.overallScore : 0.7,
            model: completion.model,
          },
        };
      } catch (err: any) {
        this.logger.warn(`AI verification fallback to structural verification: ${err.message}`);
      }
    }

    this.addStep(steps, 'THINK', {
      thinkingText: 'Checking completeness, accuracy, and consistency',
      durationMs: Date.now() - start,
    });

    return {
      summary: `Verification completed for task: "${input.goal}". Framework ready for AI-powered quality assessment.`,
      data: {
        task: input.goal,
        status: 'framework_ready',
        verdict: 'PENDING_AI',
        note: 'Full AI-powered verification requires model provider to be configured.',
      },
    };
  }
}
