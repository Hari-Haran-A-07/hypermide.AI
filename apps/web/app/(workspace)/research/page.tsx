'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Microscope,
  Play,
  Square,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  FileDown,
  History,
  ShieldCheck,
  Database,
  Globe,
  Cpu,
  Clock,
  RefreshCw,
  Loader2,
  Trash2,
  Plus,
  Search,
  Sparkles,
  FileJson,
  FileText,
  Scale,
  AlertCircle,
  Lock,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  subscribeAgentEvents,
  subscribeTaskUpdates,
} from '@/lib/ws/socket-client';
import {
  startResearch,
  fetchResearchHistory,
  fetchResearchDetail,
  approveResearch,
  cancelResearch,
  exportResearchReport,
  fetchResearchCapabilities,
  fetchMemoryProfile,
  fetchMemorySummary,
  fetchMemories,
  createMemory,
  updateMemory,
  deleteMemory,
  searchMemories,
  type ResearchSessionDTO,
  type ResearchCapabilitiesDTO,
  type ResearchDepth,
  type ResearchDomain,
  type MemoryEntryDTO,
  type MemoryProfileDTO,
} from '@/lib/api/research-client';

const DOMAIN_OPTIONS: { value: ResearchDomain | ''; label: string }[] = [
  { value: '', label: 'Auto-Classify Domain' },
  { value: 'AI_ML', label: 'AI & Machine Learning' },
  { value: 'TECHNOLOGY', label: 'Software & Technology' },
  { value: 'SECURITY', label: 'Cybersecurity & Safety' },
  { value: 'SCIENCE', label: 'Science & Academic' },
  { value: 'FINANCE', label: 'Finance & Economics' },
  { value: 'BUSINESS', label: 'Business & Strategy' },
  { value: 'HEALTHCARE', label: 'Healthcare & Life Sciences' },
  { value: 'POLICY', label: 'Policy & Regulation' },
  { value: 'GENERAL', label: 'General Research' },
];

const STATUS_BADGE_MAP: Record<string, string> = {
  planning: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  awaiting_approval: 'bg-amber-500/15 text-amber-400 border-amber-500/40',
  executing: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  collecting: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
  verifying: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  synthesizing: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
  completed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  failed: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  cancelled: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
};

const ACTIVE_STATUSES = new Set([
  'planning',
  'executing',
  'collecting',
  'verifying',
  'synthesizing',
]);

export default function DeepResearchPage() {
  const [activeTab, setActiveTab] = useState<'workspace' | 'memory'>('workspace');

  // Research launch form state
  const [query, setQuery] = useState('');
  const [depth, setDepth] = useState<ResearchDepth>('standard');
  const [domain, setDomain] = useState<ResearchDomain | ''>('');
  const [modelBudget, setModelBudget] = useState<'economy' | 'balanced' | 'quality'>('balanced');
  const [includeExternal, setIncludeExternal] = useState(true);
  const [requireApproval, setRequireApproval] = useState(false);
  const [saveToMemory, setSaveToMemory] = useState(false);
  const [consentGiven, setConsentGiven] = useState(false);

  // Live backend state (never fabricated)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [capabilities, setCapabilities] = useState<ResearchCapabilitiesDTO | null>(null);
  const [history, setHistory] = useState<ResearchSessionDTO[]>([]);
  const [activeSession, setActiveSession] = useState<ResearchSessionDTO | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Memory management state
  const [memoryProfile, setMemoryProfile] = useState<MemoryProfileDTO | null>(null);
  const [memorySummary, setMemorySummary] = useState<string>('');
  const [memories, setMemories] = useState<MemoryEntryDTO[]>([]);
  const [memoryQuery, setMemoryQuery] = useState('');
  const [newMemoryContent, setNewMemoryContent] = useState('');
  const [newMemoryScope, setNewMemoryScope] = useState<MemoryEntryDTO['scope']>('LONG_TERM');
  const [newMemoryConsent, setNewMemoryConsent] = useState(true);
  const [loadingMemory, setLoadingMemory] = useState(false);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState('');
  const [savingMemoryEdit, setSavingMemoryEdit] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [capsRes, histRes] = await Promise.all([
        fetchResearchCapabilities(),
        fetchResearchHistory({ limit: 25 }),
      ]);
      setCapabilities(capsRes);
      setHistory(histRes.items);
      setApiError(null);
      setActiveSession((current) => {
        if (!current && histRes.items.length > 0) return histRes.items[0];
        if (current) {
          const updated = histRes.items.find((i) => i.id === current.id);
          return updated ?? current;
        }
        return current;
      });
    } catch (err: any) {
      setApiError(
        err.message ||
          'Backend API unreachable or unauthenticated. Sign in to run authenticated deep research.',
      );
    } finally {
      setLoadingInit(false);
    }
  }, []);

  const loadMemoryData = useCallback(async () => {
    setLoadingMemory(true);
    try {
      const [profile, list, sumRes] = await Promise.allSettled([
        fetchMemoryProfile(),
        fetchMemories({ limit: 30 }),
        fetchMemorySummary(),
      ]);
      if (profile.status === 'fulfilled') {
        setMemoryProfile(profile.value);
      }
      if (list.status === 'fulfilled') {
        setMemories(list.value.memories);
      } else {
        throw list.reason;
      }
      if (sumRes.status === 'fulfilled') {
        setMemorySummary(sumRes.value.summary ?? '');
      }
    } catch (err: any) {
      toast.error('Unable to load memory vault', { description: err.message });
    } finally {
      setLoadingMemory(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoadingInit(false);
      return;
    }
    loadWorkspaceData();
  }, [isAuthenticated, loadWorkspaceData]);

  useEffect(() => {
    if (isAuthenticated && activeTab === 'memory') {
      loadMemoryData();
    }
  }, [isAuthenticated, activeTab, loadMemoryData]);

  // Real-time WebSocket subscription + visibility-aware fallback polling
  useEffect(() => {
    if (!isAuthenticated || !activeSession || !ACTIVE_STATUSES.has(activeSession.status)) {
      return;
    }

    const sessionId = activeSession.id;
    subscribeTaskUpdates(sessionId);

    const refreshSession = async () => {
      try {
        const latest = await fetchResearchDetail(sessionId);
        setActiveSession(latest);
        if (!ACTIVE_STATUSES.has(latest.status)) {
          await loadWorkspaceData();
        }
      } catch {
        // Keep polling cleanly on transient errors
      }
    };

    const unsubscribe = subscribeAgentEvents({
      onUpdate: (evt) => {
        if (evt.taskId === sessionId) {
          refreshSession();
        }
      },
      onApprovalRequired: (evt) => {
        if (evt.researchId === sessionId || evt.taskId === sessionId) {
          refreshSession();
        }
      },
    });

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refreshSession();
      }
    }, 5000);

    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [isAuthenticated, activeSession, loadWorkspaceData]);

  const handleStartResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      toast.error('Please enter a research question');
      return;
    }
    if (saveToMemory && !consentGiven) {
      toast.error('Explicit consent is required to persist research findings into memory');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await startResearch({
        query: query.trim(),
        depth,
        domain: domain || undefined,
        includeExternalSearch: includeExternal,
        requireExternalApproval: requireApproval,
        modelBudget,
        saveToMemory,
        consentGiven,
      });
      setActiveSession(created);
      setQuery('');
      toast.success(
        created.status === 'awaiting_approval'
          ? 'Research queued — human approval required'
          : 'Deep research mission launched',
      );
      await loadWorkspaceData();
    } catch (err: any) {
      toast.error('Failed to launch research', { description: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApprove = async () => {
    if (!activeSession) return;
    try {
      const resumed = await approveResearch(activeSession.id);
      setActiveSession(resumed);
      toast.success('External research approved and completed');
      await loadWorkspaceData();
    } catch (err: any) {
      toast.error('Approval failed', { description: err.message });
    }
  };

  const handleCancel = async () => {
    if (!activeSession) return;
    try {
      await cancelResearch(activeSession.id);
      const updated = await fetchResearchDetail(activeSession.id);
      setActiveSession(updated);
      toast.info('Research execution cancelled');
      await loadWorkspaceData();
    } catch (err: any) {
      toast.error('Cancel failed', { description: err.message });
    }
  };

  const handleExport = async (format: 'markdown' | 'json') => {
    if (!activeSession) return;
    try {
      const { content, filename } = await exportResearchReport(activeSession.id, format);
      const blob = new Blob([content], {
        type: format === 'json' ? 'application/json' : 'text/markdown',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${filename}`);
    } catch (err: any) {
      toast.error('Export failed', { description: err.message });
    }
  };

  const handleCreateMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryContent.trim()) return;
    try {
      await createMemory({
        content: newMemoryContent.trim(),
        type: 'FACT',
        scope: newMemoryScope,
        consentGiven: newMemoryConsent,
      });
      setNewMemoryContent('');
      toast.success('Memory saved securely');
      await loadMemoryData();
    } catch (err: any) {
      toast.error('Could not store memory', { description: err.message });
    }
  };

  const refreshMemoryProfileAndSummary = useCallback(async () => {
    const [profileRes, summaryRes] = await Promise.allSettled([
      fetchMemoryProfile(),
      fetchMemorySummary(),
    ]);
    if (profileRes.status === 'fulfilled') setMemoryProfile(profileRes.value);
    if (summaryRes.status === 'fulfilled') setMemorySummary(summaryRes.value.summary ?? '');
  }, []);

  const handleDeleteMemory = async (id: string) => {
    try {
      await deleteMemory(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
      toast.success('Memory deleted');
      refreshMemoryProfileAndSummary().catch(() => undefined);
    } catch (err: any) {
      toast.error('Delete failed', { description: err.message });
    }
  };

  const handleStartEditMemory = (entry: MemoryEntryDTO) => {
    setEditingMemoryId(entry.id);
    setEditingMemoryText(entry.content);
  };

  const handleSaveMemoryEdit = async (id: string) => {
    const trimmed = editingMemoryText.trim();
    if (!trimmed) {
      toast.error('Memory content cannot be empty');
      return;
    }
    setSavingMemoryEdit(true);
    try {
      await updateMemory(id, { content: trimmed });
      setMemories((prev) =>
        prev.map((m) => (m.id === id ? { ...m, content: trimmed } : m)),
      );
      setEditingMemoryId(null);
      setEditingMemoryText('');
      toast.success('Memory updated');
      refreshMemoryProfileAndSummary().catch(() => undefined);
    } catch (err: any) {
      toast.error('Update failed', { description: err.message });
    } finally {
      setSavingMemoryEdit(false);
    }
  };

  const handleSearchMemory = async () => {
    if (!memoryQuery.trim()) {
      await loadMemoryData();
      return;
    }
    try {
      const results = await searchMemories(memoryQuery.trim(), 15);
      setMemories(
        results.map((r) => ({
          id: r.id,
          userId: memoryProfile?.userId ?? '',
          type: (r.type as MemoryEntryDTO['type']) || 'FACT',
          scope: 'LONG_TERM',
          content: r.content,
          confidence: r.confidence,
          tags: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })),
      );
    } catch (err: any) {
      toast.error('Search failed', { description: err.message });
    }
  };

  const report =
    activeSession?.report &&
    typeof activeSession.report === 'object' &&
    Boolean(activeSession.report.verification) &&
    Boolean(activeSession.report.metrics) &&
    Array.isArray(activeSession.report.findings) &&
    Array.isArray(activeSession.report.sources)
      ? activeSession.report
      : undefined;

  const configuredModelCount = useMemo(
    () => capabilities?.models.filter((m) => m.configured).length ?? 0,
    [capabilities],
  );

  return (
    <div className="min-h-screen bg-background text-foreground pb-16">
      {/* Sticky Header */}
      <div className="border-b border-border bg-card/50 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
                <Microscope className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">Deep Research Engine</h1>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Autonomous multi-agent planning, source verification, contradiction analysis, and
                  user-isolated memory.
                </p>
              </div>
            </div>

            {/* Mode Tabs & Refresh */}
            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-border bg-secondary/40 p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('workspace')}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors',
                    activeTab === 'workspace'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Microscope className="h-3.5 w-3.5" />
                  <span>Research Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('memory')}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors',
                    activeTab === 'memory'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>Memory Vault</span>
                </button>
              </div>

              <button
                type="button"
                onClick={loadWorkspaceData}
                className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loadingInit && 'animate-spin')} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Connection / Auth Alert */}
        {apiError && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Backend Connection / Authentication Required</p>
              <p className="text-amber-300/80">{apiError}</p>
            </div>
          </div>
        )}

        {/* Capability Telemetry Strip (Strictly Real Backend Data) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-border bg-card p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Search Integrations
              </span>
              <p className="text-xl font-bold font-mono mt-0.5">
                {capabilities ? capabilities.searchProviders.length : '—'}
              </p>
              <p className="text-[11px] text-muted-foreground truncate max-w-[170px]">
                {capabilities ? capabilities.searchProviders.join(', ') : 'Awaiting API'}
              </p>
            </div>
            <Globe className="h-5 w-5 text-sky-400" />
          </div>

          <div className="rounded-xl border border-border bg-card p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Configured Models
              </span>
              <p className="text-xl font-bold font-mono mt-0.5">
                {capabilities ? configuredModelCount : '—'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {capabilities
                  ? `${capabilities.aiProviders.filter((p) => p.configured).length} provider keys active`
                  : 'Server capability check'}
              </p>
            </div>
            <Cpu className="h-5 w-5 text-emerald-400" />
          </div>

          <div className="rounded-xl border border-border bg-card p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Research Sessions
              </span>
              <p className="text-xl font-bold font-mono mt-0.5">{history.length}</p>
              <p className="text-[11px] text-muted-foreground">User-isolated task records</p>
            </div>
            <History className="h-5 w-5 text-indigo-400" />
          </div>

          <div className="rounded-xl border border-border bg-card p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                Active Agents
              </span>
              <p className="text-xl font-bold font-mono mt-0.5">
                {activeSession?.activeAgents.length ?? 0}
              </p>
              <p className="text-[11px] text-muted-foreground truncate max-w-[170px]">
                {activeSession?.activeAgents.length
                  ? activeSession.activeAgents.join(', ')
                  : `${capabilities?.registeredAgents.length ?? 7} agents ready`}
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-purple-400" />
          </div>
        </div>

        {activeTab === 'workspace' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Launch Form + Research History */}
            <div className="lg:col-span-4 space-y-6">
              {/* New Research Task Form */}
              <form
                onSubmit={handleStartResearch}
                className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-bold">New Research Mission</h2>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor="research-query">
                    Research Question / Topic
                  </label>
                  <textarea
                    id="research-query"
                    rows={4}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g., Compare pgvector HNSW indexing vs dedicated vector databases for multi-tenant RAG systems..."
                    className="w-full rounded-xl border border-border bg-background/70 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="research-depth"
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Depth
                    </label>
                    <select
                      id="research-depth"
                      value={depth}
                      onChange={(e) => setDepth(e.target.value as ResearchDepth)}
                      className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                    >
                      <option value="quick">Quick (2 subtasks)</option>
                      <option value="standard">Standard (4 subtasks)</option>
                      <option value="deep">Deep (5 subtasks + Audit)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="research-budget"
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Model Budget
                    </label>
                    <select
                      id="research-budget"
                      value={modelBudget}
                      onChange={(e) => setModelBudget(e.target.value as any)}
                      className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                    >
                      <option value="economy">Economy</option>
                      <option value="balanced">Balanced</option>
                      <option value="quality">Max Quality</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="research-domain"
                    className="text-[11px] font-medium text-muted-foreground"
                  >
                    Domain
                  </label>
                  <select
                    id="research-domain"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value as ResearchDomain | '')}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                  >
                    {DOMAIN_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 pt-1 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeExternal}
                      onChange={(e) => setIncludeExternal(e.target.checked)}
                      className="rounded border-border"
                    />
                    <span>Query external research sources</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireApproval}
                      onChange={(e) => setRequireApproval(e.target.checked)}
                      className="rounded border-border"
                    />
                    <span>Require human approval before external calls</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveToMemory}
                      onChange={(e) => setSaveToMemory(e.target.checked)}
                      className="rounded border-border"
                    />
                    <span>Save report summary to personal memory</span>
                  </label>

                  {saveToMemory && (
                    <label className="flex items-center gap-2 pl-5 text-[11px] text-emerald-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentGiven}
                        onChange={(e) => setConsentGiven(e.target.checked)}
                        className="rounded border-border"
                      />
                      <span>I explicitly consent to persistent memory storage</span>
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-all"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  <span>{isSubmitting ? 'Planning Investigation...' : 'Launch Deep Research'}</span>
                </button>
              </form>

              {/* Research History List */}
              <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <History className="h-4 w-4 text-muted-foreground" />
                    <span>Research History</span>
                  </h2>
                  <span className="text-[11px] font-mono text-muted-foreground">{history.length}</span>
                </div>

                {history.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    No research sessions recorded yet. Launch your first mission above.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                    {history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveSession(item)}
                        className={cn(
                          'w-full text-left rounded-xl border p-3 transition-all space-y-1.5',
                          activeSession?.id === item.id
                            ? 'border-primary bg-primary/10'
                            : 'border-border/70 bg-background/50 hover:bg-secondary/40',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase',
                              STATUS_BADGE_MAP[item.status] ?? STATUS_BADGE_MAP.planning,
                            )}
                          >
                            {item.status.replace('_', ' ')}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {item.domain}
                          </span>
                        </div>
                        <p className="text-xs font-medium line-clamp-2 text-foreground">{item.query}</p>
                        <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(item.createdAt).toLocaleString()}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Live Execution, Plan, Sources, Findings & Report */}
            <div className="lg:col-span-8 space-y-6">
              {!activeSession ? (
                <div className="rounded-2xl border border-dashed border-border bg-card/30 p-12 text-center space-y-3">
                  <Microscope className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                  <h3 className="text-base font-semibold">Select or Start a Research Session</h3>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Every research mission plans multi-agent subtasks, executes parallel retrieval,
                    screens external content for prompt injection, verifies claims against real
                    sources, and generates a citation-grounded report.
                  </p>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeSession.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-6"
                  >
                    {/* Live Status & Controls Card */}
                    <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={cn(
                                'px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase',
                                STATUS_BADGE_MAP[activeSession.status] ?? STATUS_BADGE_MAP.planning,
                              )}
                            >
                              {activeSession.status.replace('_', ' ')}
                            </span>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-secondary text-muted-foreground">
                              {activeSession.domain}
                            </span>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-secondary text-muted-foreground uppercase">
                              {activeSession.depth}
                            </span>
                          </div>
                          <h2 className="text-base font-bold pt-1">{activeSession.query}</h2>
                          <p className="text-xs text-muted-foreground">{activeSession.currentStage}</p>
                        </div>

                        <div className="flex items-center gap-2">
                          {ACTIVE_STATUSES.has(activeSession.status) && (
                            <button
                              type="button"
                              onClick={handleCancel}
                              className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-500/20"
                            >
                              <Square className="h-3.5 w-3.5" />
                              <span>Cancel</span>
                            </button>
                          )}

                          {report && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleExport('markdown')}
                                className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 px-3 py-1.5 text-xs font-semibold hover:bg-secondary"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span>Export .MD</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExport('json')}
                                className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/60 px-3 py-1.5 text-xs font-semibold hover:bg-secondary"
                              >
                                <FileJson className="h-3.5 w-3.5" />
                                <span>JSON</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-[11px] text-muted-foreground font-mono">
                          <span>Pipeline Progress</span>
                          <span>{activeSession.progressPercent}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-secondary overflow-hidden">
                          <div
                            className="h-full bg-primary transition-all duration-500"
                            style={{ width: `${activeSession.progressPercent}%` }}
                          />
                        </div>
                      </div>

                      {/* Human Approval Required Gate */}
                      {activeSession.status === 'awaiting_approval' && (
                        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-0.5 text-xs">
                            <p className="font-bold text-amber-300 flex items-center gap-1.5">
                              <AlertTriangle className="h-4 w-4" />
                              Approval Required Before External Search Actions
                            </p>
                            <p className="text-amber-200/80">
                              Review the subtask plan below and approve to permit external provider
                              queries.
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={handleCancel}
                              className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={handleApprove}
                              className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-black hover:bg-amber-400"
                            >
                              Approve & Execute
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Research Plan Subtasks */}
                    <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <Cpu className="h-4 w-4 text-primary" />
                        <span>Research Plan ({activeSession.plan.subtasks.length} Subtasks)</span>
                      </h3>
                      <div className="space-y-2.5">
                        {activeSession.plan.subtasks.map((sub) => (
                          <div
                            key={sub.id}
                            className="rounded-xl border border-border/70 bg-background/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-primary/15 text-primary font-bold">
                                  {sub.agentType}
                                </span>
                                <span className="text-[10px] font-mono text-muted-foreground">
                                  P{sub.priority} •{' '}
                                  {sub.dependencies.length === 0
                                    ? 'Parallel'
                                    : `After ${sub.dependencies.join(', ')}`}
                                </span>
                                {sub.modelUsed && (
                                  <span className="text-[10px] font-mono text-emerald-400">
                                    {sub.modelUsed}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-medium">{sub.description}</p>
                              {sub.resultSummary && (
                                <p className="text-[11px] text-muted-foreground">{sub.resultSummary}</p>
                              )}
                            </div>

                            <span
                              className={cn(
                                'self-start sm:self-center px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase shrink-0',
                                sub.status === 'completed'
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : sub.status === 'running'
                                    ? 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
                                    : sub.status === 'failed'
                                      ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                      : 'bg-secondary text-muted-foreground border-border',
                              )}
                            >
                              {sub.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Final Structured Report */}
                    {report && (
                      <>
                        {/* Executive Summary & Metrics */}
                        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <FileDown className="h-4 w-4 text-emerald-400" />
                              <span>Final Research Report</span>
                            </h3>
                            <div className="flex items-center gap-2 text-[11px] font-mono">
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full border font-bold',
                                  report.verification.verdict === 'APPROVED'
                                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                    : report.verification.verdict === 'PARTIAL_EVIDENCE'
                                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                      : 'bg-rose-500/15 text-rose-400 border-rose-500/30',
                                )}
                              >
                                {report.verification.verdict}
                              </span>
                              <span className="text-muted-foreground">
                                Confidence: {(report.confidence * 100).toFixed(0)}%
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl bg-background/60 border border-border/60 p-4 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                            {report.executive_summary}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                            <div className="rounded-lg bg-secondary/40 p-2.5">
                              <span className="text-[10px] text-muted-foreground block">Duration</span>
                              <span>{(report.metrics.durationMs / 1000).toFixed(2)}s</span>
                            </div>
                            <div className="rounded-lg bg-secondary/40 p-2.5">
                              <span className="text-[10px] text-muted-foreground block">Sources</span>
                              <span>{report.metrics.sourcesCollected} verified refs</span>
                            </div>
                            <div className="rounded-lg bg-secondary/40 p-2.5">
                              <span className="text-[10px] text-muted-foreground block">Tokens</span>
                              <span>{report.metrics.totalTokens.toLocaleString()}</span>
                            </div>
                            <div className="rounded-lg bg-secondary/40 p-2.5">
                              <span className="text-[10px] text-muted-foreground block">Est. Cost</span>
                              <span>${report.metrics.totalCostUsd.toFixed(5)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Findings & Fact/Claim Distinction */}
                        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              <span>Findings & Evidence Classification ({report.findings.length})</span>
                            </h3>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                                Verified: {(report.verifiedFacts ?? report.findings.filter((f) => f.verified && f.category === 'fact')).length}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-400">
                                Assumptions/Analysis: {(report.assumptions ?? report.findings.filter((f) => !f.verified && f.category === 'analysis')).length}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400">
                                Unresolved: {(report.unresolvedFindings ?? report.findings.filter((f) => !f.verified && f.category !== 'analysis')).length}
                              </span>
                            </div>
                          </div>
                          <div className="space-y-2.5">
                            {report.findings.map((finding) => (
                              <div
                                key={finding.id}
                                className="rounded-xl border border-border/70 bg-background/50 p-3.5 space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={cn(
                                        'px-2 py-0.5 rounded text-[10px] font-bold uppercase',
                                        finding.verified
                                          ? 'bg-emerald-500/20 text-emerald-400'
                                          : finding.category === 'analysis'
                                            ? 'bg-sky-500/20 text-sky-400'
                                            : 'bg-amber-500/20 text-amber-400',
                                      )}
                                    >
                                      {finding.verified
                                        ? 'VERIFIED FACT'
                                        : finding.category === 'analysis'
                                          ? 'ANALYSIS'
                                          : 'UNVERIFIED CLAIM'}
                                    </span>
                                    {finding.credibilityTier && (
                                      <span
                                        className={cn(
                                          'px-1.5 py-0.5 rounded text-[10px] font-mono uppercase',
                                          finding.credibilityTier === 'high'
                                            ? 'bg-emerald-500/15 text-emerald-400'
                                            : finding.credibilityTier === 'medium'
                                              ? 'bg-sky-500/15 text-sky-400'
                                              : 'bg-amber-500/15 text-amber-400',
                                        )}
                                      >
                                        {finding.credibilityTier} tier
                                      </span>
                                    )}
                                    <span className="text-[10px] font-mono text-muted-foreground">
                                      Agent: {finding.agentType}
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-mono text-muted-foreground">
                                    Confidence: {(finding.confidence * 100).toFixed(0)}%
                                  </span>
                                </div>

                                <p className="text-xs leading-relaxed">{finding.statement}</p>

                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
                                  <span>{finding.notes}</span>
                                  {finding.supportingSourceIds.length > 0 && (
                                    <span className="font-mono text-primary">
                                      Citations ({finding.supportingSourceCount ?? finding.supportingSourceIds.length}): {finding.supportingSourceIds.join(', ')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Sources & Citation Viewer */}
                        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <Globe className="h-4 w-4 text-sky-400" />
                            <span>Source Collection & Citations ({report.sources.length})</span>
                          </h3>
                          {report.sources.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No external or internal source records retrieved for this query.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {report.sources.map((src) => (
                                <div
                                  key={src.id}
                                  className="rounded-xl border border-border/70 bg-background/50 p-3.5 space-y-2"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="space-y-0.5">
                                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                                        {src.id} • {src.type} ({src.provider})
                                      </span>
                                      <h4 className="text-xs font-bold pt-1">{src.title}</h4>
                                    </div>
                                    <div className="flex flex-col items-end gap-1 shrink-0">
                                      <span className="text-[10px] font-mono text-emerald-400">
                                        {(src.reliability * 100).toFixed(0)}% rel
                                      </span>
                                      {src.credibilityTier && (
                                        <span
                                          className={cn(
                                            'text-[9px] font-mono uppercase px-1.5 py-0.5 rounded',
                                            src.credibilityTier === 'high'
                                              ? 'bg-emerald-500/15 text-emerald-400'
                                              : src.credibilityTier === 'medium'
                                                ? 'bg-sky-500/15 text-sky-400'
                                                : 'bg-amber-500/15 text-amber-400',
                                          )}
                                        >
                                          {src.credibilityTier} tier
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <p className="text-[11px] text-muted-foreground line-clamp-3">
                                    {src.snippet}
                                  </p>

                                  {src.suspiciousContentFlagged && (
                                    <span className="inline-flex items-center gap-1 text-[10px] text-rose-400 font-semibold">
                                      <AlertCircle className="h-3 w-3" />
                                      Prompt-injection pattern quarantined
                                    </span>
                                  )}

                                  {src.url && (
                                    <a
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline truncate max-w-full"
                                    >
                                      <ExternalLink className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{src.url}</span>
                                    </a>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Contradictions, Limitations & Methodology */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="rounded-2xl border border-border bg-card p-5 space-y-2.5">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <Scale className="h-4 w-4 text-amber-400" />
                              <span>Contradictions ({report.contradictions.length})</span>
                            </h3>
                            {report.contradictions.length === 0 ? (
                              <p className="text-xs text-muted-foreground">
                                No conflicting claims detected across collected sources.
                              </p>
                            ) : (
                              <ul className="space-y-2 text-xs">
                                {report.contradictions.map((c, idx) => (
                                  <li
                                    key={idx}
                                    className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5"
                                  >
                                    <span className="font-bold uppercase text-[10px] text-amber-400">
                                      {c.severity} severity — {c.topic}
                                    </span>
                                    <p className="text-muted-foreground mt-0.5">{c.description}</p>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <div className="rounded-2xl border border-border bg-card p-5 space-y-2.5">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <AlertTriangle className="h-4 w-4 text-rose-400" />
                              <span>Limitations & Missing Evidence</span>
                            </h3>
                            <ul className="space-y-1.5 text-xs text-muted-foreground list-disc pl-4">
                              {report.limitations.length === 0 ? (
                                <li>No significant evidence gaps flagged.</li>
                              ) : (
                                report.limitations.map((lim, i) => <li key={i}>{lim}</li>)
                              )}
                            </ul>
                          </div>
                        </div>
                      </>
                    )}
                  </motion.div>
                </AnimatePresence>
              )}
            </div>
          </div>
        ) : (
          /* User-Isolated Memory Vault Management Tab */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-6">
              {/* Memory Profile */}
              <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Lock className="h-4 w-4 text-emerald-400" />
                  <span>User Memory Profile</span>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Memories are strictly isolated per authenticated user and checked for injection
                  patterns and sensitive credentials.
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-1">
                  <div className="rounded-lg bg-secondary/40 p-2.5">
                    <span className="text-[10px] text-muted-foreground block">Total Memories</span>
                    <span className="text-base font-bold">
                      {memoryProfile?.totalMemories ?? memories.length}
                    </span>
                  </div>
                  <div className="rounded-lg bg-secondary/40 p-2.5">
                    <span className="text-[10px] text-muted-foreground block">Types Active</span>
                    <span className="text-base font-bold">
                      {memoryProfile ? Object.keys(memoryProfile.byType).length : 0}
                    </span>
                  </div>
                </div>
                {memorySummary && (
                  <div className="rounded-xl border border-border/70 bg-background/50 p-3 space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Memory Summary
                    </span>
                    <p className="text-[11px] text-foreground/90 whitespace-pre-line leading-relaxed">
                      {memorySummary}
                    </p>
                  </div>
                )}
              </div>

              {/* Add Memory Form */}
              <form
                onSubmit={handleCreateMemory}
                className="rounded-2xl border border-border bg-card p-5 space-y-3"
              >
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Plus className="h-4 w-4 text-primary" />
                  <span>Store New Memory</span>
                </h3>
                <label htmlFor="memory-content-input" className="sr-only">
                  Memory content
                </label>
                <textarea
                  id="memory-content-input"
                  rows={3}
                  value={newMemoryContent}
                  onChange={(e) => setNewMemoryContent(e.target.value)}
                  placeholder="Enter a preference, project constraint, or domain fact..."
                  className="w-full rounded-xl border border-border bg-background/70 p-2.5 text-xs"
                />
                <label htmlFor="memory-scope-select" className="sr-only">
                  Memory retention scope
                </label>
                <select
                  id="memory-scope-select"
                  value={newMemoryScope}
                  onChange={(e) => setNewMemoryScope(e.target.value as any)}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="SHORT_TERM">Short Term (4h TTL)</option>
                  <option value="WORKING">Working Session (24h TTL)</option>
                  <option value="LONG_TERM">Long Term</option>
                  <option value="PERMANENT">Permanent (Requires Consent)</option>
                </select>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newMemoryConsent}
                    onChange={(e) => setNewMemoryConsent(e.target.checked)}
                  />
                  <span>Explicit user storage consent</span>
                </label>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  Save Memory
                </button>
              </form>
            </div>

            <div className="lg:col-span-8 space-y-4">
              {/* Search Memories */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <label htmlFor="memory-search-input" className="sr-only">
                    Search stored memories
                  </label>
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    id="memory-search-input"
                    type="text"
                    value={memoryQuery}
                    onChange={(e) => setMemoryQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchMemory()}
                    placeholder="Semantic or keyword search across your memories..."
                    className="w-full rounded-xl border border-border bg-card pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSearchMemory}
                  className="rounded-xl bg-secondary px-4 py-2 text-xs font-semibold hover:bg-secondary/80"
                >
                  Search
                </button>
              </div>

              {/* Memory Records List */}
              {loadingMemory ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : memories.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                  No stored memories found for your account.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {memories.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-border bg-card p-4 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-[10px] font-mono">
                          <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary font-bold">
                            {m.type}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                            {m.scope}
                          </span>
                          <span className="text-muted-foreground">
                            Confidence {(m.confidence * 100).toFixed(0)}%
                          </span>
                        </div>
                        {editingMemoryId === m.id ? (
                          <div className="space-y-2 pt-1">
                            <label htmlFor={`edit-memory-${m.id}`} className="sr-only">
                              Edit memory content
                            </label>
                            <textarea
                              id={`edit-memory-${m.id}`}
                              rows={3}
                              value={editingMemoryText}
                              onChange={(e) => setEditingMemoryText(e.target.value)}
                              className="w-full rounded-lg border border-primary/50 bg-background p-2 text-xs focus:outline-none"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={savingMemoryEdit}
                                onClick={() => handleSaveMemoryEdit(m.id)}
                                className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMemoryId(null);
                                  setEditingMemoryText('');
                                }}
                                className="inline-flex items-center gap-1 rounded-md bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                              >
                                <X className="h-3 w-3" />
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs leading-relaxed">{m.content}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditMemory(m)}
                          aria-label="Edit memory"
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(m.id)}
                          aria-label="Delete memory"
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-400 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
