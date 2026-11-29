// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Agent Registry Unit Tests
// ───────────────────────────────────────────────────────────
import { AgentRegistry } from '../src/modules/agents/sub-agents/agent-registry';
import { AgentType } from '../src/modules/agents/types';

describe('AgentRegistry', () => {
  let registry: AgentRegistry;

  beforeEach(() => {
    registry = new AgentRegistry();
    registry.onModuleInit(); // Trigger default registration
  });

  describe('Default Registration', () => {
    it('should register all 7 default agents', () => {
      expect(registry.getAll().length).toBe(7);
    });

    it('should register RESEARCH agent', () => {
      expect(registry.has(AgentType.RESEARCH)).toBe(true);
      const agent = registry.get(AgentType.RESEARCH);
      expect(agent).toBeDefined();
      expect(agent!.name).toBe('Research Agent');
    });

    it('should register CODING agent', () => {
      expect(registry.has(AgentType.CODING)).toBe(true);
      const agent = registry.get(AgentType.CODING);
      expect(agent!.name).toBe('Coding Agent');
    });

    it('should register CINEMA agent', () => {
      expect(registry.has(AgentType.CINEMA)).toBe(true);
      const agent = registry.get(AgentType.CINEMA);
      expect(agent!.name).toBe('Cinema Agent');
    });

    it('should register CREATIVE agent', () => {
      expect(registry.has(AgentType.CREATIVE)).toBe(true);
      const agent = registry.get(AgentType.CREATIVE);
      expect(agent!.name).toBe('Creative Studio Agent');
    });

    it('should register DATA_ANALYSIS agent', () => {
      expect(registry.has(AgentType.DATA_ANALYSIS)).toBe(true);
      const agent = registry.get(AgentType.DATA_ANALYSIS);
      expect(agent!.name).toBe('Data Analysis Agent');
    });

    it('should register SECURITY agent', () => {
      expect(registry.has(AgentType.SECURITY)).toBe(true);
      const agent = registry.get(AgentType.SECURITY);
      expect(agent!.name).toBe('Security Agent');
    });

    it('should register VERIFICATION agent', () => {
      expect(registry.has(AgentType.VERIFICATION)).toBe(true);
      const agent = registry.get(AgentType.VERIFICATION);
      expect(agent!.name).toBe('Verification Agent');
    });
  });

  describe('getDescriptor', () => {
    it('should return proper descriptors for all agents', () => {
      const descriptors = registry.getAllDescriptors();
      expect(descriptors.length).toBe(7);

      for (const d of descriptors) {
        expect(d.type).toBeDefined();
        expect(d.name).toBeDefined();
        expect(d.description.length).toBeGreaterThan(10);
        expect(d.capabilities.length).toBeGreaterThan(0);
        expect(d.supportedModels.length).toBeGreaterThan(0);
        expect(d.defaultModel).toBeDefined();
        expect(d.riskTier).toBeGreaterThanOrEqual(1);
        expect(d.riskTier).toBeLessThanOrEqual(4);
        expect(d.permissions).toBeDefined();
      }
    });
  });

  describe('getOrThrow', () => {
    it('should return agent for valid type', () => {
      const agent = registry.getOrThrow(AgentType.RESEARCH);
      expect(agent.name).toBe('Research Agent');
    });

    it('should throw for invalid type', () => {
      expect(() => registry.getOrThrow('NONEXISTENT' as AgentType)).toThrow(
        'Agent type "NONEXISTENT" is not registered',
      );
    });
  });

  describe('findByCapability', () => {
    it('should find agent by capability', () => {
      const agent = registry.findByCapability('web_search');
      expect(agent).toBeDefined();
      expect(agent!.agentType).toBe(AgentType.RESEARCH);
    });

    it('should find coding agent by code_generation', () => {
      const agent = registry.findByCapability('code_generation');
      expect(agent).toBeDefined();
      expect(agent!.agentType).toBe(AgentType.CODING);
    });

    it('should return undefined for unknown capability', () => {
      const agent = registry.findByCapability('teleportation');
      expect(agent).toBeUndefined();
    });
  });

  describe('getMany', () => {
    it('should return multiple agents by type', () => {
      const agents = registry.getMany([AgentType.RESEARCH, AgentType.SECURITY]);
      expect(agents.length).toBe(2);
    });

    it('should skip unknown types gracefully', () => {
      const agents = registry.getMany([AgentType.RESEARCH, 'UNKNOWN' as AgentType]);
      expect(agents.length).toBe(1);
    });
  });
});
