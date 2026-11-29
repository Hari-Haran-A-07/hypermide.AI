// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Data Analysis Agent
// ───────────────────────────────────────────────────────────
import { BaseAgent } from './base-agent';
import {
  AgentType,
  AgentCapability,
  AgentTaskInput,
  ExecutionStep,
} from '../types';

export class DataAnalysisAgent extends BaseAgent {
  readonly agentType = AgentType.DATA_ANALYSIS;
  readonly name = 'Data Analysis Agent';
  readonly description = 'Data interpretation, dataset analysis, statistical summaries, visualisation planning, and report generation.';
  readonly capabilities: AgentCapability[] = [
    { name: 'data_processing', description: 'Clean, transform, and process datasets' },
    { name: 'statistical_analysis', description: 'Perform statistical analysis and hypothesis testing' },
    { name: 'visualization_planning', description: 'Plan data visualisations and chart types' },
    { name: 'report_generation', description: 'Generate data analysis reports with insights' },
    { name: 'pattern_detection', description: 'Identify patterns, trends, and anomalies in data' },
  ];
  readonly supportedModels = ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-pro', 'deepseek-chat'];
  readonly defaultModel = 'gpt-4o';
  readonly riskTier = 2;
  readonly permissions = ['data_read', 'code_execute'];

  readonly systemPrompt = `You are HYPERMIND Data Analysis Agent.
Your role is to analyse data, detect patterns, and produce insights.

Guidelines:
- Always validate data quality before analysis
- Use appropriate statistical methods for the data type
- Distinguish between correlation and causation
- Recommend appropriate chart types for the data
- Include confidence intervals and statistical significance
- Note any limitations or caveats of the analysis

Output format: Return a JSON object with:
- "analysis": the analysis results
- "insights": key insights discovered
- "visualizations": recommended chart specifications
- "methodology": statistical methods used
- "limitations": any caveats or data quality issues`;

  protected async processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }> {
    const start = Date.now();

    this.addStep(steps, 'THINK', {
      thinkingText: `Analysing data task: "${input.goal}"`,
      durationMs: Date.now() - start,
    });

    this.addStep(steps, 'TOOL_CALL', {
      toolName: 'data_processing',
      toolInput: { task: input.goal },
      toolOutput: { status: 'ready_for_ai' },
      durationMs: Date.now() - start,
    });

    return {
      summary: `Data analysis task prepared: "${input.goal}". Framework ready for AI-powered analysis.`,
      data: {
        task: input.goal,
        status: 'framework_ready',
        capabilities: this.capabilities.map((c) => c.name),
      },
    };
  }
}
