// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Advanced Memory Types
// ───────────────────────────────────────────────────────────

export enum MemoryType {
  FACT = 'FACT',
  PREFERENCE = 'PREFERENCE',
  SKILL = 'SKILL',
  CONTEXT = 'CONTEXT',
  CONVERSATION = 'CONVERSATION',
  RESEARCH = 'RESEARCH',
}

export enum MemoryScope {
  SHORT_TERM = 'SHORT_TERM',   // expires in hours
  WORKING = 'WORKING',         // current session
  LONG_TERM = 'LONG_TERM',     // persistent
  PERMANENT = 'PERMANENT',     // user-pinned
}

export interface MemoryEntry {
  id: string;
  userId: string;
  type: MemoryType;
  scope: MemoryScope;
  content: string;
  source?: string;
  confidence: number;
  relevanceScore?: number;
  tags: string[];
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  consentGiven?: boolean;
}

export interface MemoryProfile {
  userId: string;
  totalMemories: number;
  byType: Record<string, number>;
  byScope: Record<string, number>;
  oldestMemory?: string;
  newestMemory?: string;
}

export interface MemorySearchQuery {
  query: string;
  userId: string;
  types?: MemoryType[];
  scopes?: MemoryScope[];
  minConfidence?: number;
  limit?: number;
}

export interface ContextWindow {
  systemPrompt: string;
  memoryContext: string;
  conversationHistory: { role: string; content: string }[];
  totalTokens: number;
  maxTokens: number;
  compressionApplied: boolean;
}

export interface ResearchPlan {
  id: string;
  query: string;
  domain: string;
  subtasks: ResearchSubtask[];
  status: 'planning' | 'executing' | 'verifying' | 'completed' | 'failed';
  createdAt: string;
}

export interface ResearchSubtask {
  id: string;
  description: string;
  agentType: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  priority: number;
  dependencies: string[];
  result?: ResearchFinding;
}

export interface ResearchFinding {
  content: string;
  sources: ResearchSource[];
  confidence: number;
  verified: boolean;
  category: 'fact' | 'claim' | 'analysis' | 'opinion';
}

export interface ResearchSource {
  title: string;
  type: 'web' | 'academic' | 'dataset' | 'expert' | 'internal';
  url?: string;
  reliability: number;
  accessedAt: string;
}

export interface ResearchReport {
  id: string;
  title: string;
  query: string;
  executive_summary: string;
  findings: ResearchFinding[];
  sources: ResearchSource[];
  methodology: string;
  limitations: string[];
  confidence: number;
  verified: boolean;
  createdAt: string;
  plan: ResearchPlan;
}
