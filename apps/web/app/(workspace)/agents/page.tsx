'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Brain,
  Globe,
  Code2,
  Calculator,
  GraduationCap,
  Briefcase,
  Palette,
  BarChart3,
  Film,
  Shield,
  Search,
  AlertTriangle,
  CheckCircle2,
  Activity,
  Zap,
  ListFilter,
  X,
  Plus,
  Eye,
  RefreshCw,
  Loader2,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  AgentCard,
  Agent,
  AgentStatus,
  AgentColor,
} from '@/components/agents/agent-card';
import {
  TaskTimeline,
  TaskTimelineItem,
} from '@/components/agents/task-timeline';
import {
  ApprovalModal,
  ActionApprovalDetails,
} from '@/components/agents/approval-modal';
import {
  fetchAgentTypes,
  fetchAgentStats,
  fetchAgentTasks,
  createAgentTask,
  approveTask,
  cancelTask,
  fetchActivityFeed,
  type AgentDescriptorDTO,
  type AgentStatsDTO,
  type AgentTaskDTO,
  type OrchestrationEventDTO,
} from '@/lib/api/agents-client';
import { useAuthStore } from '@/lib/stores/auth-store';
import { subscribeAgentEvents } from '@/lib/ws/socket-client';

// ── Icon mapping for agent types ────────────────────────────
const AGENT_ICON_MAP: Record<string, LucideIcon> = {
  RESEARCH: Globe,
  CODING: Code2,
  CINEMA: Film,
  CREATIVE: Palette,
  DATA_ANALYSIS: BarChart3,
  SECURITY: Shield,
  VERIFICATION: CheckCircle2,
  // Legacy
  MATH: Calculator,
  EDUCATION: GraduationCap,
  BUSINESS: Briefcase,
  DATA: BarChart3,
  ASSISTANT: Brain,
};

const AGENT_COLOR_MAP: Record<string, AgentColor> = {
  RESEARCH: 'blue',
  CODING: 'green',
  CINEMA: 'amber',
  CREATIVE: 'pink',
  DATA_ANALYSIS: 'teal',
  SECURITY: 'red',
  VERIFICATION: 'indigo',
  MATH: 'orange',
  EDUCATION: 'purple',
  BUSINESS: 'indigo',
  DATA: 'teal',
  ASSISTANT: 'blue',
};

// ── Fallback mock agents (shown when API is unavailable) ────
const fallbackAgents: Agent[] = [
  {
    id: 'research',
    name: 'Research Agent',
    description: 'Deep web research and citation synthesis across scholarly and real-time sources.',
    icon: Globe,
    color: 'blue' as AgentColor,
    capabilities: ['web search', 'fact verification', 'report generation'],
    status: 'idle' as AgentStatus,
    taskCount: 0,
    lastActive: 'Never',
  },
  {
    id: 'coding',
    name: 'Coding Agent',
    description: 'Autonomous code generation, review, debugging, and architectural refactoring.',
    icon: Code2,
    color: 'green' as AgentColor,
    capabilities: ['code gen', 'code review', 'testing', 'refactoring'],
    status: 'idle' as AgentStatus,
    taskCount: 0,
    lastActive: 'Never',
  },
  {
    id: 'cinema',
    name: 'Cinema Agent',
    description: 'Story development, screenplay creation, storyboard planning, and production workflows.',
    icon: Film,
    color: 'amber' as AgentColor,
    capabilities: ['scriptwriting', 'storyboarding', 'production planning'],
    status: 'idle' as AgentStatus,
    taskCount: 0,
    lastActive: 'Never',
  },
  {
    id: 'creative',
    name: 'Creative Studio Agent',
    description: 'Creative concepts, visual design, animation planning, and production coordination.',
    icon: Palette,
    color: 'pink' as AgentColor,
    capabilities: ['concepts', 'visual design', 'animation', 'coordination'],
    status: 'idle' as AgentStatus,
    taskCount: 0,
    lastActive: 'Never',
  },
  {
    id: 'data-analysis',
    name: 'Data Analysis Agent',
    description: 'Data interpretation, statistical summaries, visualization, and report generation.',
    icon: BarChart3,
    color: 'teal' as AgentColor,
    capabilities: ['data processing', 'statistics', 'charting'],
    status: 'idle' as AgentStatus,
    taskCount: 0,
    lastActive: 'Never',
  },
  {
    id: 'security',
    name: 'Security Agent',
    description: 'Vulnerability scanning, code auditing, threat modeling, and compliance checks.',
    icon: Shield,
    color: 'red' as AgentColor,
    capabilities: ['code audit', 'threat modeling', 'compliance'],
    status: 'idle' as AgentStatus,
    taskCount: 0,
    lastActive: 'Never',
  },
  {
    id: 'verification',
    name: 'Verification Agent',
    description: 'Quality review, fact checking, completeness validation, and output scoring.',
    icon: CheckCircle2,
    color: 'indigo' as AgentColor,
    capabilities: ['output review', 'fact checking', 'quality scoring'],
    status: 'idle' as AgentStatus,
    taskCount: 0,
    lastActive: 'Never',
  },
];

// ── Helper: convert API descriptor to UI Agent ──────────────
function descriptorToAgent(d: AgentDescriptorDTO, tasks: AgentTaskDTO[]): Agent {
  const agentTasks = tasks.filter((t) => t.agentType === d.type);
  const activeTasks = agentTasks.filter((t) => t.status === 'RUNNING');
  const latestTask = agentTasks[0]; // sorted desc by createdAt

  let status: AgentStatus = 'idle';
  if (activeTasks.length > 0) status = 'active';
  else if (agentTasks.some((t) => t.status === 'IDLE' || t.status === 'AWAITING_APPROVAL')) status = 'waiting';

  return {
    id: d.type.toLowerCase().replace(/_/g, '-'),
    name: d.name,
    description: d.description,
    icon: AGENT_ICON_MAP[d.type] ?? Brain,
    color: AGENT_COLOR_MAP[d.type] ?? ('blue' as AgentColor),
    capabilities: d.capabilities.map((c) => c.name.replace(/_/g, ' ')),
    status,
    taskCount: agentTasks.length,
    lastActive: latestTask
      ? new Date(latestTask.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Never',
    recentTasks: agentTasks.slice(0, 3).map((t) => ({
      id: t.id,
      name: t.goal.length > 50 ? t.goal.slice(0, 50) + '…' : t.goal,
      status: t.status === 'COMPLETED' ? 'complete' : t.status === 'RUNNING' ? 'executing' : 'queued',
      timestamp: new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    })),
  };
}

// ── Helper: convert task to timeline items ──────────────────
function taskToTimeline(task: AgentTaskDTO): TaskTimelineItem[] {
  const items: TaskTimelineItem[] = [
    {
      id: `${task.id}-created`,
      step: 'Task Created',
      description: task.goal,
      status: 'complete',
      duration: '0s',
      timestamp: new Date(task.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ];

  if (task.startedAt) {
    items.push({
      id: `${task.id}-started`,
      step: 'Execution Started',
      description: `Agent ${task.agentType} began processing`,
      status: task.status === 'RUNNING' ? 'executing' : 'complete',
      duration: task.completedAt
        ? `${((new Date(task.completedAt).getTime() - new Date(task.startedAt).getTime()) / 1000).toFixed(1)}s`
        : 'In progress',
      timestamp: new Date(task.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }

  const outputs = Array.isArray((task.result as { outputs?: unknown })?.outputs)
    ? ((task.result as { outputs: { agentType?: string; status?: string; summary?: string }[] }).outputs)
    : [];
  outputs.forEach((subOut, idx) => {
    items.push({
      id: `${task.id}-sub-${idx}`,
      step: `${subOut.agentType ?? 'SUB_AGENT'} Output`,
      description: subOut.summary ?? 'Sub-agent stage executed',
      status: subOut.status === 'COMPLETED' ? 'complete' : subOut.status === 'FAILED' ? 'failed' : 'executing',
      duration: '—',
    });
  });

  if (task.completedAt) {
    items.push({
      id: `${task.id}-done`,
      step:
        task.status === 'COMPLETED'
          ? 'Task Completed'
          : task.status === 'CANCELLED'
            ? 'Task Cancelled'
            : 'Task Failed',
      description: task.errorMessage ?? 'Completed successfully',
      status: task.status === 'COMPLETED' ? 'complete' : 'failed',
      duration: '0s',
      timestamp: new Date(task.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }

  return items;
}

export default function AgentsDashboardPage() {
  const [agents, setAgents] = useState<Agent[]>(fallbackAgents);
  const [stats, setStats] = useState<AgentStatsDTO | null>(null);
  const [tasks, setTasks] = useState<AgentTaskDTO[]>([]);
  const [activity, setActivity] = useState<OrchestrationEventDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiAvailable, setApiAvailable] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AgentStatus>('all');
  const [isApprovalOpen, setIsApprovalOpen] = useState(false);
  const [selectedAgentForTimeline, setSelectedAgentForTimeline] = useState<Agent | null>(null);

  // Approval modal details
  const [approvalDetails, setApprovalDetails] = useState<ActionApprovalDetails>({
    agentName: 'Security Agent',
    actionType: 'High-Risk Task Approval',
    target: 'Agent orchestration pipeline',
    parameters: {},
    estimatedCost: '$0.00',
    riskLevel: 'high',
    summary: 'A task requiring human approval is pending.',
  });

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [wsConnected, setWsConnected] = useState(false);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  // ── Fetch data from API ────────────────────────────────────
  const refreshData = useCallback(async () => {
    if (!isAuthenticated || inFlightRef.current) return;

    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const [descriptors, statsData, taskData, activityData] = await Promise.allSettled([
        fetchAgentTypes(controller.signal),
        fetchAgentStats(controller.signal),
        fetchAgentTasks({ limit: 100 }, controller.signal),
        fetchActivityFeed(50, controller.signal),
      ]);

      if (controller.signal.aborted) return;

      if (descriptors.status === 'fulfilled' && taskData.status === 'fulfilled') {
        const taskList = taskData.value.tasks;
        setTasks(taskList);
        setAgents(descriptors.value.map((d) => descriptorToAgent(d, taskList)));
        setApiAvailable(true);
      }

      if (statsData.status === 'fulfilled') {
        setStats(statsData.value);
      }

      if (activityData.status === 'fulfilled') {
        setActivity(activityData.value);
      }
    } catch {
      if (!controller.signal.aborted) {
        setApiAvailable(false);
      }
    } finally {
      if (abortRef.current === controller) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  }, [isAuthenticated]);

  const hasActiveTasks = useMemo(
    () => tasks.some((t) => t.status === 'RUNNING' || t.status === 'AWAITING_APPROVAL' || t.status === 'IDLE'),
    [tasks],
  );

  // Initial fetch, visibility sync, and live Socket.IO event subscription
  useEffect(() => {
    if (!isAuthenticated) {
      setWsConnected(false);
      setLoading(false);
      return;
    }

    refreshData();

    const unsubscribe = subscribeAgentEvents({
      onConnectionChange: setWsConnected,
      onUpdate: () => {
        refreshData();
      },
      onStep: () => {
        refreshData();
      },
      onApprovalRequired: () => {
        refreshData();
      },
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribe();
      abortRef.current?.abort();
    };
  }, [isAuthenticated, refreshData]);

  // Adaptive visibility-aware fallback polling (isolated from WS lifecycle)
  useEffect(() => {
    if (!isAuthenticated) return;

    const pollMs = wsConnected ? 30000 : hasActiveTasks ? 5000 : 30000;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refreshData();
      }
    }, pollMs);

    return () => {
      clearInterval(interval);
    };
  }, [isAuthenticated, refreshData, wsConnected, hasActiveTasks]);

  useEffect(() => {
    if (!selectedAgentForTimeline) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedAgentForTimeline(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [selectedAgentForTimeline]);

  // ── Computed stats ─────────────────────────────────────────
  const totalAgents = stats?.registeredAgents ?? agents.length;
  const activeAgents = stats?.active ?? agents.filter((a) => a.status === 'active').length;
  const tasksCompleted = stats?.completed ?? agents.reduce((acc, a) => acc + a.taskCount, 0);
  const pendingApproval = tasks.filter((t) => t.status === 'AWAITING_APPROVAL' || t.status === 'IDLE').length
    || agents.filter((a) => a.status === 'waiting').length;

  // ── Filtered agents ────────────────────────────────────────
  const filteredAgents = useMemo(() => {
    return agents.filter((agent) => {
      const matchesSearch =
        agent.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        agent.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        agent.capabilities.some((cap) =>
          cap.toLowerCase().includes(searchQuery.toLowerCase())
        );
      const matchesStatus =
        statusFilter === 'all' ? true : agent.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [agents, searchQuery, statusFilter]);

  // ── Handlers ───────────────────────────────────────────────
  const handleLaunchAgent = async (agent: Agent) => {
    if (apiAvailable) {
      try {
        const agentType = agent.id.toUpperCase().replace(/-/g, '_');
        const result = await createAgentTask({
          agentType,
          goal: `New task for ${agent.name}`,
        });
        toast.success(`Task created: ${result.taskId.slice(0, 8)}…`, {
          description: `${agent.name} has been assigned a new task.`,
        });
        await refreshData();
      } catch (err: any) {
        toast.error('Failed to create task', { description: err.message });
      }
    } else {
      // Fallback: local state update
      setAgents((prev) =>
        prev.map((a) =>
          a.id === agent.id
            ? { ...a, status: 'active' as AgentStatus, taskCount: a.taskCount + 1, lastActive: 'Just now' }
            : a
        )
      );
      toast.success(`Launched ${agent.name}`, {
        description: 'Agent initiated. Connect API for real execution.',
      });
    }
  };

  const handleConfigureAgent = (agent: Agent) => {
    toast.info(`Configure ${agent.name}`, {
      description: 'Agent configuration panel coming soon.',
    });
  };

  const handleOpenTimeline = (agent: Agent) => {
    setSelectedAgentForTimeline(agent);
  };

  const handleApproveAction = async (details?: ActionApprovalDetails) => {
    setIsApprovalOpen(false);
    // Find first pending approval task
    const pendingTask = tasks.find((t) => t.status === 'AWAITING_APPROVAL' || t.status === 'IDLE');
    if (pendingTask && apiAvailable) {
      try {
        await approveTask(pendingTask.id);
        toast.success('Task approved', { description: `Task ${pendingTask.id.slice(0, 8)}… approved and queued.` });
        await refreshData();
      } catch (err: any) {
        toast.error('Approval failed', { description: err.message });
      }
    } else {
      toast.success('Action approved', {
        description: `Executed '${details?.actionType || 'Action'}' on target resource.`,
      });
    }
  };

  const handleRejectAction = async (details?: ActionApprovalDetails) => {
    setIsApprovalOpen(false);
    const pendingTask = tasks.find((t) => t.status === 'AWAITING_APPROVAL' || t.status === 'IDLE');
    if (pendingTask && apiAvailable) {
      try {
        await cancelTask(pendingTask.id);
        toast.info('Task cancelled', { description: `Task ${pendingTask.id.slice(0, 8)}… cancelled.` });
        await refreshData();
      } catch (err: any) {
        toast.error('Cancellation failed', { description: err.message });
      }
    } else {
      toast.error('Action rejected', {
        description: `Operator terminated task '${details?.actionType || 'Action'}'.`,
      });
    }
  };

  // ── Timeline data for selected agent ───────────────────────
  const selectedAgentTimeline: TaskTimelineItem[] = useMemo(() => {
    if (!selectedAgentForTimeline) return [];
    const agentType = selectedAgentForTimeline.id.toUpperCase().replace(/-/g, '_');
    const agentTasks = tasks.filter((t) => t.agentType === agentType);
    if (agentTasks.length === 0) {
      return [
        {
          id: 'empty',
          step: 'No Tasks Yet',
          description: `${selectedAgentForTimeline.name} hasn't executed any tasks. Launch one to get started.`,
          status: 'queued' as const,
          duration: '—',
        },
      ];
    }
    return agentTasks.flatMap(taskToTimeline);
  }, [selectedAgentForTimeline, tasks]);

  return (
    <div className="min-h-screen bg-background text-foreground pb-16">
      {/* Top Banner */}
      <div className="border-b border-border bg-card/40 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 text-primary shadow-inner">
                <Brain className="h-7 w-7" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                  AI Agent Dashboard
                </h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Orchestrate, monitor, and deploy autonomous specialized intelligence agents.
                  {!apiAvailable && !loading && (
                    <span className="ml-2 text-amber-400 text-xs">(Offline — showing registered agents)</span>
                  )}
                </p>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={refreshData}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-all"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
                <span>Refresh</span>
              </button>
              {pendingApproval > 0 && (
                <button
                  type="button"
                  onClick={() => setIsApprovalOpen(true)}
                  className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                >
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  <span>Review Approvals ({pendingApproval})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  toast.info('New Agent Builder', {
                    description: 'Custom agent blueprint generator will be available in next release.',
                  })
                }
                className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <Plus className="h-4 w-4" />
                <span>Deploy Agent</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* Stats Row */}
        <section aria-label="Dashboard statistics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5 flex items-center justify-between shadow-sm">
            <div className="space-y-1">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Agents</span>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">{totalAgents}</p>
              <p className="text-[11px] text-muted-foreground">{totalAgents} specialized models</p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-secondary/50 text-foreground">
              <Brain className="h-5 w-5" />
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/30 bg-card p-4 sm:p-5 flex items-center justify-between shadow-sm">
            <div className="space-y-1">
              <span className="text-xs font-medium text-emerald-400 uppercase tracking-wider">Active Now</span>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-emerald-400 font-mono">{activeAgents}</p>
              <p className="text-[11px] text-muted-foreground">Running concurrent jobs</p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Activity className={cn('h-5 w-5', activeAgents > 0 && 'animate-pulse')} />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 sm:p-5 flex items-center justify-between shadow-sm">
            <div className="space-y-1">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Tasks Completed</span>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground font-mono">{tasksCompleted}</p>
              <p className="text-[11px] text-muted-foreground">All-time executions</p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-secondary/50 text-foreground">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            </div>
          </div>

          <button
            type="button"
            disabled={pendingApproval === 0}
            aria-label={
              pendingApproval > 0
                ? `Review ${pendingApproval} tasks pending human approval`
                : 'No tasks pending approval'
            }
            onClick={() => pendingApproval > 0 && setIsApprovalOpen(true)}
            className={cn(
              'w-full text-left rounded-xl border p-4 sm:p-5 flex items-center justify-between shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
              pendingApproval > 0
                ? 'cursor-pointer border-amber-500/40 bg-amber-500/5 hover:border-amber-500/60'
                : 'border-border bg-card cursor-default'
            )}
          >
            <div className="space-y-1">
              <span className="text-xs font-medium text-amber-400 uppercase tracking-wider">Pending Approval</span>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight text-amber-400 font-mono">{pendingApproval}</p>
              <p className="text-[11px] text-amber-300/80">Requires human intervention</p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-400">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
          </button>
        </section>

        {/* Filter and Search Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card/60 border border-border/80 p-3 rounded-xl">
          <div className="relative flex-1">
            <label htmlFor="agents-search-input" className="sr-only">
              Search agents by name, capability, or domain
            </label>
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <input
              id="agents-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by agent name, capability, or domain..."
              className="w-full rounded-lg border border-border/80 bg-background/80 py-2 pl-9 pr-4 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear agent search"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <span className="text-xs text-muted-foreground flex items-center gap-1 pl-1 pr-1.5 font-medium">
              <ListFilter className="h-3.5 w-3.5" />
              <span>Status:</span>
            </span>
            {(['all', 'active', 'idle', 'waiting'] as const).map((status) => {
              const isActive = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    'rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition-colors',
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  {status}
                </button>
              );
            })}
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Loader2 className="h-8 w-8 text-primary animate-spin mb-3" />
            <p className="text-sm text-muted-foreground">Loading agent data...</p>
          </div>
        )}

        {/* Agents Grid */}
        {!loading && (
          <section aria-label="Specialized AI agents list">
            {filteredAgents.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center rounded-xl border border-dashed border-border bg-card/30">
                <Search className="h-10 w-10 text-muted-foreground/40 mb-3" />
                <h3 className="text-base font-semibold text-foreground">No agents match your criteria</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                  Try searching for another keyword or clear the status filter.
                </p>
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setStatusFilter('all'); }}
                  className="mt-4 text-xs font-semibold text-primary underline underline-offset-4"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredAgents.map((agent) => (
                  <AgentCard
                    key={agent.id}
                    agent={agent}
                    onLaunch={handleLaunchAgent}
                    onConfigure={handleConfigureAgent}
                    onViewTasks={handleOpenTimeline}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* Activity Feed */}
        {activity.length > 0 && (
          <section aria-label="Orchestration activity feed">
            <h2 className="text-lg font-bold text-foreground mb-4 flex items-center gap-2">
              <Activity className="h-5 w-5 text-primary" />
              Orchestration Activity
            </h2>
            <div className="rounded-xl border border-border bg-card p-4 max-h-64 overflow-y-auto space-y-2">
              {activity.map((event) => (
                <div
                  key={event.id}
                  className="flex items-start gap-3 text-xs py-1.5 border-b border-border/50 last:border-0"
                >
                  <span className="text-muted-foreground font-mono whitespace-nowrap">
                    {new Date(event.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <span className={cn(
                    'px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase',
                    event.type.includes('COMPLETED') ? 'bg-emerald-500/20 text-emerald-400' :
                    event.type.includes('FAILED') ? 'bg-red-500/20 text-red-400' :
                    event.type.includes('STARTED') ? 'bg-blue-500/20 text-blue-400' :
                    'bg-secondary text-muted-foreground'
                  )}>
                    {event.type.replace(/_/g, ' ')}
                  </span>
                  {event.agentType && (
                    <span className="text-muted-foreground">[{event.agentType}]</span>
                  )}
                  <span className="text-foreground flex-1">{event.message}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Task Timeline Modal */}
      <AnimatePresence>
        {selectedAgentForTimeline && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agent-timeline-modal-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedAgentForTimeline(null)}
              className="fixed inset-0 bg-background/80 backdrop-blur-sm"
              aria-hidden="true"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative w-full max-w-xl max-h-[85vh] flex flex-col rounded-2xl border border-border bg-card p-6 shadow-2xl text-card-foreground z-10 overflow-hidden"
            >
              <div className="flex items-center justify-between pb-4 border-b border-border/70 mb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary border border-border">
                    {React.createElement(selectedAgentForTimeline.icon, {
                      className: 'h-5 w-5 text-primary',
                    })}
                  </div>
                  <div>
                    <h3 id="agent-timeline-modal-title" className="font-bold text-base text-foreground">
                      {selectedAgentForTimeline.name} Timeline
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {apiAvailable ? 'Live execution data from backend' : 'Execution steps & checkpoint verification'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close timeline modal"
                  onClick={() => setSelectedAgentForTimeline(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-1 space-y-4">
                {(() => {
                  const agentKey = selectedAgentForTimeline.id.toUpperCase().replace(/-/g, '_');
                  const activeAgentTasks = tasks.filter(
                    (t) =>
                      t.agentType === agentKey &&
                      (t.status === 'RUNNING' || t.status === 'AWAITING_APPROVAL' || t.status === 'IDLE'),
                  );
                  if (!apiAvailable || activeAgentTasks.length === 0) return null;
                  return (
                    <div className="rounded-xl border border-border/70 bg-secondary/30 p-3 space-y-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Active & Pending Tasks ({activeAgentTasks.length})
                      </span>
                      {activeAgentTasks.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 text-xs bg-card/60 rounded-lg px-2.5 py-2 border border-border/50"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-[10px] text-primary uppercase mr-2">
                              {t.status}
                            </span>
                            <span className="text-foreground truncate">{t.goal}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {t.status === 'AWAITING_APPROVAL' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await approveTask(t.id);
                                    toast.success('Task approved and queued');
                                    await refreshData();
                                  } catch (err: any) {
                                    toast.error('Approval failed', { description: err.message });
                                  }
                                }}
                                className="rounded-md bg-emerald-500/20 text-emerald-400 px-2 py-1 text-[10px] font-semibold hover:bg-emerald-500/30"
                              >
                                Approve
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await cancelTask(t.id);
                                  toast.info('Task cancelled');
                                  await refreshData();
                                } catch (err: any) {
                                  toast.error('Cancellation failed', { description: err.message });
                                }
                              }}
                              className="rounded-md bg-rose-500/20 text-rose-400 px-2 py-1 text-[10px] font-semibold hover:bg-rose-500/30"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
                <TaskTimeline tasks={selectedAgentTimeline} />
              </div>

              <div className="mt-4 pt-3 border-t border-border/70 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedAgentForTimeline(null)}
                  className="rounded-lg bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
                >
                  Close Timeline
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Human Approval Modal */}
      <ApprovalModal
        isOpen={isApprovalOpen}
        onClose={() => setIsApprovalOpen(false)}
        onApprove={handleApproveAction}
        onReject={handleRejectAction}
        details={approvalDetails}
      />
    </div>
  );
}
