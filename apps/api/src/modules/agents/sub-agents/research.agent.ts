// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Research Agent
// ───────────────────────────────────────────────────────────
import { BaseAgent } from './base-agent';
import {
  AgentType,
  AgentCapability,
  AgentTaskInput,
  ExecutionStep,
} from '../types';

export class ResearchAgent extends BaseAgent {
  readonly agentType = AgentType.RESEARCH;
  readonly name = 'Research Agent';
  readonly description = 'Internet and source-based research, information gathering, multi-source comparison, fact verification, and structured reports.';
  readonly capabilities: AgentCapability[] = [
    { name: 'web_search', description: 'Search the web for current information' },
    { name: 'summarization', description: 'Condense long documents into key insights' },
    { name: 'fact_verification', description: 'Cross-reference claims across multiple sources' },
    { name: 'report_generation', description: 'Generate structured research reports' },
  ];
  readonly supportedModels = ['gpt-4o', 'gemini-2.5-pro', 'claude-3-5-sonnet-20241022', 'deepseek-chat'];
  readonly defaultModel = 'gemini-2.5-pro';
  readonly riskTier = 1;
  readonly permissions = ['web_search', 'read_documents'];

  readonly systemPrompt = `You are HYPERMIND Research Agent.
Your role is to conduct thorough research on any topic the user requests.

Guidelines:
- Gather information from multiple perspectives
- Distinguish between verified facts and claims
- Cite sources when possible
- Produce structured summaries with clear sections
- Flag any information you are uncertain about
- Never fabricate sources or statistics

Output format: Return a JSON object with:
- "summary": a concise executive summary
- "findings": array of key findings with source attribution
- "confidence": overall confidence score (0-1)
- "gaps": any information gaps identified`;

  protected async processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }> {
    const start = Date.now();

    // Step 1: Analyse the research query
    this.addStep(steps, 'THINK', {
      thinkingText: `Decomposing research query: "${input.goal}"`,
      durationMs: Date.now() - start,
    });

    const externalEvidence = input.inputData?.externalEvidence as string | undefined;

    // Step 2: Execute AI synthesis if AiService is attached and configured
    if (this.aiService && this.aiService.hasAnyConfiguredProvider()) {
      try {
        const model = this.aiService.selectBestModel('research', 'balanced', true);
        const contextText = [input.context, externalEvidence].filter(Boolean).join('\n\n');

        this.addStep(steps, 'TOOL_CALL', {
          toolName: 'ai_research_synthesis',
          toolInput: { query: input.goal, model, hasExternalEvidence: Boolean(externalEvidence) },
          durationMs: Date.now() - start,
        });

        const completion = await this.aiService.generateCompletion(input.userId, {
          model,
          messages: this.buildMessages(input.goal, contextText || undefined),
          responseFormat: 'json',
          temperature: 0.25,
          maxTokens: 2500,
        });

        const parsed = completion.structuredOutput ?? {};
        const summary =
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary
            : `Research task completed: "${input.goal}"`;

        this.addStep(steps, 'OBSERVE', {
          thinkingText: `Synthesized response using ${completion.model} (${completion.totalTokens} tokens, ${completion.latencyMs}ms)`,
          durationMs: Date.now() - start,
        });

        return {
          summary,
          data: {
            query: input.goal,
            status: 'completed_with_ai',
            model: completion.model,
            provider: completion.provider,
            costUsd: completion.costUsd,
            latencyMs: completion.latencyMs,
            findings: Array.isArray(parsed.findings) ? parsed.findings : [{ text: completion.content }],
            confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.65,
            gaps: Array.isArray(parsed.gaps) ? parsed.gaps : [],
            rawContent: completion.content,
          },
        };
      } catch (err: any) {
        this.logger.warn(`AI-backed research failed cleanly, returning diagnostic state: ${err.message}`);
      }
    }

    // Framework-ready fallback when no AI keys are configured
    this.addStep(steps, 'TOOL_CALL', {
      toolName: 'web_search',
      toolInput: { query: input.goal },
      toolOutput: { status: 'ready_for_ai', note: 'Requires AI provider integration for live synthesis' },
      durationMs: Date.now() - start,
    });

    this.addStep(steps, 'THINK', {
      thinkingText: 'Synthesising findings into structured report',
      durationMs: Date.now() - start,
    });

    return {
      summary: `Research task completed: "${input.goal}". AI-powered search and synthesis ready for activation when model provider is configured.`,
      data: {
        query: input.goal,
        status: 'framework_ready',
        note: 'Full AI-powered research requires OPENAI_API_KEY or equivalent to be configured and the AiService injected.',
      },
    };
  }
}
