// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Agent Orchestration Shared Types
// ───────────────────────────────────────────────────────────

/** All recognised agent type identifiers */
export enum AgentType {
  RESEARCH = 'RESEARCH',
  CODING = 'CODING',
  CINEMA = 'CINEMA',
  CREATIVE = 'CREATIVE',
  DATA_ANALYSIS = 'DATA_ANALYSIS',
  SECURITY = 'SECURITY',
  VERIFICATION = 'VERIFICATION',
}

/** Lifecycle of a single orchestrated task */
export enum TaskStatus {
  PENDING = 'PENDING',
  PLANNED = 'PLANNED',
  ASSIGNED = 'ASSIGNED',
  RUNNING = 'RUNNING',
  WAITING = 'WAITING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

/** Priority levels for task scheduling */
export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

/** A single step in an agent's execution trace */
export interface ExecutionStep {
  index: number;
  type: 'THINK' | 'TOOL_CALL' | 'OBSERVE' | 'RESPOND' | 'DELEGATE';
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: unknown;
  thinkingText?: string;
  durationMs: number;
  timestamp: string;
}

/** Capability metadata exposed by every agent */
export interface AgentCapability {
  name: string;
  description: string;
}

/** Descriptor returned by every registered agent */
export interface AgentDescriptor {
  type: AgentType;
  name: string;
  description: string;
  capabilities: AgentCapability[];
  supportedModels: string[];
  defaultModel: string;
  riskTier: number; // 1-4
  permissions: string[];
}

/** Input payload sent to an agent for execution */
export interface AgentTaskInput {
  taskId: string;
  goal: string;
  context?: string;
  inputData?: Record<string, unknown>;
  parentTaskId?: string;
  priority: TaskPriority;
  dependencies?: string[]; // task IDs this depends on
  userId: string;
}

/** Output returned after agent execution */
export interface AgentTaskOutput {
  taskId: string;
  agentType: AgentType;
  status: TaskStatus;
  result?: Record<string, unknown>;
  summary: string;
  steps: ExecutionStep[];
  errorMessage?: string;
  startedAt: string;
  completedAt?: string;
}

/** Message format for the orchestration activity feed */
export interface OrchestrationEvent {
  id: string;
  type:
    | 'TASK_CREATED'
    | 'TASK_PLANNED'
    | 'AGENT_ASSIGNED'
    | 'EXECUTION_STARTED'
    | 'STEP_COMPLETED'
    | 'VERIFICATION_STARTED'
    | 'TASK_COMPLETED'
    | 'TASK_FAILED'
    | 'RETRY_SCHEDULED';
  taskId: string;
  agentType?: AgentType;
  message: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

/** Model provider configuration */
export interface ModelProviderConfig {
  provider: 'openai' | 'anthropic' | 'google' | 'deepseek';
  model: string;
  maxTokens: number;
  temperature: number;
  costPerInputToken: number;
  costPerOutputToken: number;
  capabilities: string[];
}

/** Intent analysis result from the orchestrator */
export interface IntentAnalysis {
  objective: string;
  requiredAgents: AgentType[];
  taskBreakdown: {
    description: string;
    agentType: AgentType;
    priority: TaskPriority;
    dependencies: string[]; // indices in this array
  }[];
  estimatedComplexity: 'simple' | 'moderate' | 'complex';
  requiresVerification: boolean;
}
