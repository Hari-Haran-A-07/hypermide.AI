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

    // Step 2: Simulate search (real implementation calls AiService)
    this.addStep(steps, 'TOOL_CALL', {
      toolName: 'web_search',
      toolInput: { query: input.goal },
      toolOutput: { status: 'ready_for_ai', note: 'Requires AI provider integration for live search' },
      durationMs: Date.now() - start,
    });

    // Step 3: Synthesis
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
