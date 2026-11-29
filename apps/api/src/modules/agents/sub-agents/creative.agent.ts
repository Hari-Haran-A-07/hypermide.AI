// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Creative Studio Agent
// ───────────────────────────────────────────────────────────
import { BaseAgent } from './base-agent';
import {
  AgentType,
  AgentCapability,
  AgentTaskInput,
  ExecutionStep,
} from '../types';

export class CreativeAgent extends BaseAgent {
  readonly agentType = AgentType.CREATIVE;
  readonly name = 'Creative Studio Agent';
  readonly description = 'Creative concepts, visual design, animation planning, video-editing workflows, graphic design, and production coordination.';
  readonly capabilities: AgentCapability[] = [
    { name: 'creative_concepts', description: 'Generate creative concepts and mood boards' },
    { name: 'visual_design', description: 'Assist with visual design direction and feedback' },
    { name: 'animation_planning', description: 'Plan animation sequences and timelines' },
    { name: 'video_editing', description: 'Plan video editing workflows and sequences' },
    { name: 'graphic_design', description: 'Assist with graphic design projects' },
    { name: 'production_coordination', description: 'Coordinate creative production pipelines' },
  ];
  readonly supportedModels = ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-pro'];
  readonly defaultModel = 'gpt-4o';
  readonly riskTier = 2;
  readonly permissions = ['read_documents', 'write_documents'];

  readonly systemPrompt = `You are HYPERMIND Creative Studio Agent.
Your role is to assist with creative design and production coordination.

Guidelines:
- Generate original creative concepts with detailed descriptions
- Provide colour palettes, typography suggestions, and layout guidance
- Plan animation timelines with keyframe descriptions
- Design video editing workflows with transition and pacing notes
- Coordinate multi-stage creative pipelines
- Reference industry-standard tools and formats

Output format: Return a JSON object with:
- "concept": creative concept description
- "deliverables": list of planned deliverables
- "tools_needed": external tools required
- "timeline": estimated production timeline`;

  protected async processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }> {
    const start = Date.now();

    this.addStep(steps, 'THINK', {
      thinkingText: `Analysing creative task: "${input.goal}"`,
      durationMs: Date.now() - start,
    });

    this.addStep(steps, 'THINK', {
      thinkingText: 'Developing creative concept and production plan',
      durationMs: Date.now() - start,
    });

    return {
      summary: `Creative task planned: "${input.goal}". Concept framework ready for AI-powered elaboration.`,
      data: {
        task: input.goal,
        status: 'framework_ready',
        capabilities: this.capabilities.map((c) => c.name),
      },
    };
  }
}
