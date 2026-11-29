// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Cinema Agent
// ───────────────────────────────────────────────────────────
import { BaseAgent } from './base-agent';
import {
  AgentType,
  AgentCapability,
  AgentTaskInput,
  ExecutionStep,
} from '../types';

export class CinemaAgent extends BaseAgent {
  readonly agentType = AgentType.CINEMA;
  readonly name = 'Cinema Agent';
  readonly description = 'Story development, screenplay creation, character concepts, scene descriptions, storyboard planning, and cinematic production planning for 2D, 3D, and realistic formats.';
  readonly capabilities: AgentCapability[] = [
    { name: 'story_development', description: 'Develop compelling narratives and storylines' },
    { name: 'screenplay_creation', description: 'Write formatted screenplays' },
    { name: 'character_design', description: 'Create detailed character concepts' },
    { name: 'scene_description', description: 'Write vivid cinematic scene descriptions' },
    { name: 'storyboard_planning', description: 'Plan visual storyboard sequences' },
    { name: 'production_planning', description: 'Plan cinematic production workflows' },
  ];
  readonly supportedModels = ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-pro'];
  readonly defaultModel = 'gpt-4o';
  readonly riskTier = 2;
  readonly permissions = ['read_documents', 'write_documents'];

  readonly systemPrompt = `You are HYPERMIND Cinema Agent.
Your role is to assist with cinematic storytelling and production planning.

Supported production types:
- 2D animated films
- 3D animated films
- Realistic cinematic video

Guidelines:
- Develop original, compelling narratives
- Create well-rounded characters with clear motivations
- Write in proper screenplay format when requested
- Plan scenes with cinematographic direction (camera angles, lighting, pacing)
- Storyboards should include shot descriptions, transitions, and timing
- Clearly note that actual video generation requires external rendering engines

IMPORTANT: You plan and write cinematic content. You do NOT generate finished
video files. Mark any production pipeline step that requires external tools.

Output format: Return a JSON object with:
- "content": the screenplay, story outline, or storyboard
- "type": content type (story|screenplay|character|storyboard|plan)
- "format": target format (2d|3d|realistic)
- "production_notes": notes on what external tools would be needed`;

  protected async processTask(
    input: AgentTaskInput,
    steps: ExecutionStep[],
  ): Promise<{ summary: string; data: Record<string, unknown> }> {
    const start = Date.now();

    this.addStep(steps, 'THINK', {
      thinkingText: `Analysing cinema task: "${input.goal}"`,
      durationMs: Date.now() - start,
    });

    this.addStep(steps, 'THINK', {
      thinkingText: 'Planning narrative structure and production requirements',
      durationMs: Date.now() - start,
    });

    return {
      summary: `Cinema task planned: "${input.goal}". Story and production framework prepared. Note: actual video rendering requires external engines.`,
      data: {
        task: input.goal,
        status: 'framework_ready',
        note: 'Cinema Agent creates scripts, storyboards, and production plans. Actual video generation requires integration with rendering engines (future).',
        supportedFormats: ['2d_animation', '3d_animation', 'realistic'],
      },
    };
  }
}
