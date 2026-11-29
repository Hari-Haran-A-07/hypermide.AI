// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Agent Types Unit Tests
// ───────────────────────────────────────────────────────────
import {
  AgentType,
  TaskStatus,
  TaskPriority,
} from '../src/modules/agents/types';

describe('Agent Types', () => {
  describe('AgentType enum', () => {
    it('should contain all 7 agent types', () => {
      expect(Object.keys(AgentType).length).toBe(7);
      expect(AgentType.RESEARCH).toBe('RESEARCH');
      expect(AgentType.CODING).toBe('CODING');
      expect(AgentType.CINEMA).toBe('CINEMA');
      expect(AgentType.CREATIVE).toBe('CREATIVE');
      expect(AgentType.DATA_ANALYSIS).toBe('DATA_ANALYSIS');
      expect(AgentType.SECURITY).toBe('SECURITY');
      expect(AgentType.VERIFICATION).toBe('VERIFICATION');
    });
  });

  describe('TaskStatus enum', () => {
    it('should contain all 8 statuses', () => {
      expect(Object.keys(TaskStatus).length).toBe(8);
      expect(TaskStatus.PENDING).toBe('PENDING');
      expect(TaskStatus.PLANNED).toBe('PLANNED');
      expect(TaskStatus.ASSIGNED).toBe('ASSIGNED');
      expect(TaskStatus.RUNNING).toBe('RUNNING');
      expect(TaskStatus.WAITING).toBe('WAITING');
      expect(TaskStatus.COMPLETED).toBe('COMPLETED');
      expect(TaskStatus.FAILED).toBe('FAILED');
      expect(TaskStatus.CANCELLED).toBe('CANCELLED');
    });
  });

  describe('TaskPriority enum', () => {
    it('should contain 4 priority levels', () => {
      expect(Object.keys(TaskPriority).length).toBe(4);
      expect(TaskPriority.LOW).toBe('LOW');
      expect(TaskPriority.MEDIUM).toBe('MEDIUM');
      expect(TaskPriority.HIGH).toBe('HIGH');
      expect(TaskPriority.CRITICAL).toBe('CRITICAL');
    });
  });
});
