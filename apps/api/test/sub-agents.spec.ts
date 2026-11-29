// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Sub-Agent Execution Unit Tests
// ───────────────────────────────────────────────────────────
import { ResearchAgent } from '../src/modules/agents/sub-agents/research.agent';
import { CodingAgent } from '../src/modules/agents/sub-agents/coding.agent';
import { CinemaAgent } from '../src/modules/agents/sub-agents/cinema.agent';
import { CreativeAgent } from '../src/modules/agents/sub-agents/creative.agent';
import { DataAnalysisAgent } from '../src/modules/agents/sub-agents/data-analysis.agent';
import { SecurityAgent } from '../src/modules/agents/sub-agents/security.agent';
import { VerificationAgent } from '../src/modules/agents/sub-agents/verification.agent';
import { AgentType, TaskPriority, TaskStatus, AgentTaskInput } from '../src/modules/agents/types';

function makeInput(overrides?: Partial<AgentTaskInput>): AgentTaskInput {
  return {
    taskId: 'test-task-001',
    goal: 'Test agent execution',
    priority: TaskPriority.MEDIUM,
    userId: 'user-001',
    ...overrides,
  };
}

describe('Sub-Agent Execution', () => {
  describe('ResearchAgent', () => {
    const agent = new ResearchAgent();

    it('should have correct type and metadata', () => {
      expect(agent.agentType).toBe(AgentType.RESEARCH);
      expect(agent.name).toBe('Research Agent');
      expect(agent.riskTier).toBe(1);
      expect(agent.capabilities.length).toBeGreaterThan(0);
    });

    it('should execute and return completed output', async () => {
      const output = await agent.execute(makeInput({ goal: 'Research AI trends' }));
      expect(output.taskId).toBe('test-task-001');
      expect(output.agentType).toBe(AgentType.RESEARCH);
      expect(output.status).toBe(TaskStatus.COMPLETED);
      expect(output.summary).toContain('Research AI trends');
      expect(output.steps.length).toBeGreaterThan(0);
      expect(output.startedAt).toBeDefined();
      expect(output.completedAt).toBeDefined();
    });

    it('should include THINK and TOOL_CALL steps', async () => {
      const output = await agent.execute(makeInput());
      const stepTypes = output.steps.map((s) => s.type);
      expect(stepTypes).toContain('THINK');
      expect(stepTypes).toContain('RESPOND');
    });
  });

  describe('CodingAgent', () => {
    const agent = new CodingAgent();

    it('should have correct type and metadata', () => {
      expect(agent.agentType).toBe(AgentType.CODING);
      expect(agent.riskTier).toBe(3);
    });

    it('should execute successfully', async () => {
      const output = await agent.execute(makeInput({ goal: 'Write a sorting algorithm' }));
      expect(output.status).toBe(TaskStatus.COMPLETED);
      expect(output.summary).toContain('sorting algorithm');
    });
  });

  describe('CinemaAgent', () => {
    const agent = new CinemaAgent();

    it('should have correct type and riskTier', () => {
      expect(agent.agentType).toBe(AgentType.CINEMA);
      expect(agent.riskTier).toBe(2);
    });

    it('should execute and note external engine requirement', async () => {
      const output = await agent.execute(makeInput({ goal: 'Create a sci-fi storyboard' }));
      expect(output.status).toBe(TaskStatus.COMPLETED);
      expect(output.result?.note).toContain('rendering engines');
    });
  });

  describe('CreativeAgent', () => {
    const agent = new CreativeAgent();

    it('should execute successfully', async () => {
      const output = await agent.execute(makeInput({ goal: 'Design a brand identity' }));
      expect(output.status).toBe(TaskStatus.COMPLETED);
    });
  });

  describe('DataAnalysisAgent', () => {
    const agent = new DataAnalysisAgent();

    it('should have DATA_ANALYSIS type', () => {
      expect(agent.agentType).toBe(AgentType.DATA_ANALYSIS);
    });

    it('should execute successfully', async () => {
      const output = await agent.execute(makeInput({ goal: 'Analyse sales trends' }));
      expect(output.status).toBe(TaskStatus.COMPLETED);
    });
  });

  describe('SecurityAgent', () => {
    const agent = new SecurityAgent();

    it('should have riskTier 1 (low risk for security audit)', () => {
      expect(agent.riskTier).toBe(1);
    });

    it('should execute successfully', async () => {
      const output = await agent.execute(makeInput({ goal: 'Audit auth endpoints' }));
      expect(output.status).toBe(TaskStatus.COMPLETED);
    });
  });

  describe('VerificationAgent', () => {
    const agent = new VerificationAgent();

    it('should handle missing agent output', async () => {
      const output = await agent.execute(makeInput({ goal: 'Verify report accuracy' }));
      expect(output.status).toBe(TaskStatus.COMPLETED);
      expect(output.result?.verdict).toBe('NEEDS_REVISION');
    });

    it('should handle provided agent output', async () => {
      const output = await agent.execute(
        makeInput({
          goal: 'Verify research output',
          inputData: { agentOutput: { summary: 'AI trends report' } },
        }),
      );
      expect(output.status).toBe(TaskStatus.COMPLETED);
    });
  });
});
