// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Deep Research Engine Types
// ───────────────────────────────────────────────────────────

export type ResearchDomain =
  | 'TECHNOLOGY'
  | 'AI_ML'
  | 'SCIENCE'
  | 'SECURITY'
  | 'BUSINESS'
  | 'FINANCE'
  | 'HEALTHCARE'
  | 'POLICY'
  | 'GENERAL';

export type ResearchDepth = 'quick' | 'standard' | 'deep';

export type ResearchStageStatus =
  | 'planning'
  | 'awaiting_approval'
  | 'executing'
  | 'collecting'
  | 'verifying'
  | 'synthesizing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ResearchSubtask {
  id: string;
  description: string;
  agentType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  priority: number;
  dependencies: string[];
  modelUsed?: string;
  durationMs?: number;
  resultSummary?: string;
  findings?: ResearchFinding[];
  sources?: ResearchSource[];
  error?: string;
}

export interface ResearchPlan {
  id: string;
  query: string;
  resolvedQuery: string;
  domain: ResearchDomain;
  depth: ResearchDepth;
  subtasks: ResearchSubtask[];
  status: ResearchStageStatus;
  createdAt: string;
}

export interface ResearchSource {
  id: string;
  title: string;
  type: 'web' | 'academic' | 'dataset' | 'internal' | 'encyclopedia';
  provider: string;
  url?: string;
  snippet: string;
  reliability: number; // 0 - 1
  credibilityTier?: 'high' | 'medium' | 'low';
  publishedAt?: string;
  accessedAt: string;
  suspiciousContentFlagged?: boolean;
}

export interface ResearchFinding {
  id: string;
  statement: string;
  category: 'fact' | 'claim' | 'analysis' | 'uncertain';
  verified: boolean;
  confidence: number; // 0 - 1
  credibilityTier?: 'high' | 'medium' | 'low';
  supportingSourceIds: string[];
  supportingSourceCount?: number;
  agentType: string;
  notes?: string;
}

export interface ResearchContradiction {
  topic: string;
  description: string;
  sourceIds: string[];
  severity: 'low' | 'medium' | 'high';
}

export interface ResearchVerificationSummary {
  verdict: 'APPROVED' | 'NEEDS_REVISION' | 'PARTIAL_EVIDENCE' | 'UNVERIFIED';
  verifiedFactsCount: number;
  unverifiedClaimsCount: number;
  analysisCount: number;
  contradictionsDetected: number;
  missingEvidenceGaps: string[];
  overallScore: number;
}

export interface ResearchExecutionMetrics {
  durationMs: number;
  subtasksTotal: number;
  subtasksCompleted: number;
  subtasksFailed: number;
  sourcesCollected: number;
  modelsUsed: string[];
  totalTokens: number;
  totalCostUsd: number;
}

export interface ResearchReport {
  id: string;
  title: string;
  query: string;
  research_question?: string;
  domain: ResearchDomain;
  executive_summary: string;
  findings: ResearchFinding[];
  verifiedFacts?: ResearchFinding[];
  assumptions?: ResearchFinding[];
  analysis?: ResearchFinding[];
  unresolvedFindings?: ResearchFinding[];
  unresolved_questions?: ResearchFinding[];
  sources: ResearchSource[];
  contradictions: ResearchContradiction[];
  conflicting_findings?: ResearchContradiction[];
  verification: ResearchVerificationSummary;
  methodology: string;
  limitations: string[];
  references?: Array<{
    id: string;
    title: string;
    provider: string;
    url?: string;
    publishedAt?: string;
    credibilityTier?: 'high' | 'medium' | 'low';
  }>;
  confidence: number;
  verified: boolean;
  metrics: ResearchExecutionMetrics;
  plan: ResearchPlan;
  createdAt: string;
}

export interface ResearchSession {
  id: string;
  userId: string;
  query: string;
  domain: ResearchDomain;
  depth: ResearchDepth;
  status: ResearchStageStatus;
  requiresApproval: boolean;
  approvedAt?: string;
  progressPercent: number;
  currentStage: string;
  activeAgents: string[];
  plan: ResearchPlan;
  report?: ResearchReport;
  errorMessage?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}
