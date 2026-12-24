'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Palette,
  Cpu,
  User,
  Globe,
  Mic,
  ShieldAlert,
  Crown,
  ExternalLink,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { Day11SettingsPanels } from '@/components/settings/day11-settings-panels';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/lib/stores/ui-store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useConversationsStore } from '@/lib/stores/conversations-store';
import { MODELS } from '@/lib/models';
import {
  fetchUsageSummary,
  type UsageSummaryDTO,
} from '@/lib/api/conversations-client';
import {
  fetchModalities,
  fetchObservability,
  type ModalityCapability,
  type ObservabilitySnapshot,
} from '@/lib/api/knowledge-client';
import { ThemeSelector } from '@/components/shared/theme-selector';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type SettingsTab =
  | 'appearance'
  | 'language'
  | 'identity_voice'
  | 'safety_age'
  | 'plans_promo'
  | 'models'
  | 'account';

function getInitials(name?: string, email?: string): string {
  const source = name?.trim() || email?.trim() || 'HM';
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function SettingsHubPage() {
  const [activeTab, setActiveTab] = React.useState<SettingsTab>('appearance');
  const { selectedModelId, setSelectedModelId } = useUIStore();
  const { user, updateProfile } = useAuthStore();
  const { backendModels, backendProviders } = useConversationsStore();

  const [usage, setUsage] = React.useState<UsageSummaryDTO | null>(null);
  const [observability, setObservability] = React.useState<ObservabilitySnapshot | null>(null);
  const [modalities, setModalities] = React.useState<ModalityCapability[]>([]);
  const [loadingModalities, setLoadingModalities] = React.useState(false);
  const [loadingUsage, setLoadingUsage] = React.useState(false);

  const [profileName, setProfileName] = React.useState(user?.name ?? '');
  const [profileSystemPrompt, setProfileSystemPrompt] = React.useState(
    user?.systemPrompt ?? '',
  );
  const [savingProfile, setSavingProfile] = React.useState(false);

  React.useEffect(() => {
    if (user) {
      setProfileName(user.name ?? '');
      setProfileSystemPrompt(user.systemPrompt ?? '');
    }
  }, [user]);

  React.useEffect(() => {
    if (activeTab !== 'models') return;
    const controller = new AbortController();
    setLoadingModalities(true);
    fetchModalities(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setModalities(res.capabilities ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoadingModalities(false);
      });
    return () => controller.abort();
  }, [activeTab]);

  React.useEffect(() => {
    if (activeTab !== 'account') return;
    const controller = new AbortController();
    setLoadingUsage(true);
    Promise.all([
      fetchUsageSummary(30, controller.signal),
      fetchObservability(controller.signal).catch(() => null),
    ])
      .then(([res, obs]) => {
        if (!controller.signal.aborted) {
          setUsage(res);
          setObservability(obs);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoadingUsage(false);
      });
    return () => controller.abort();
  }, [activeTab]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) {
      toast.error('Name cannot be empty');
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile({
        name: profileName.trim(),
        systemPrompt: profileSystemPrompt,
      });
      toast.success('Profile updated');
    } catch (err: unknown) {
      toast.error('Failed to update profile', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const navItems: {
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    desc: string;
  }[] = [
    {
      id: 'appearance',
      label: 'Appearance',
      icon: Palette,
      desc: 'Themes, typography, and contrast',
    },
    {
      id: 'language',
      label: 'Language & Region',
      icon: Globe,
      desc: '17 global languages, RTL, and timezone',
    },
    {
      id: 'identity_voice',
      label: 'Identity & Voice',
      icon: Mic,
      desc: 'Mr./Mrs. Hyper, nickname & speech controls',
    },
    {
      id: 'safety_age',
      label: 'Safety & Age Policy',
      icon: ShieldAlert,
      desc: 'Zero-tolerance rules & age assurance',
    },
    {
      id: 'plans_promo',
      label: 'Plans & 6-Mo Promo',
      icon: Crown,
      desc: 'Free, Premium, Pro & promo redemption',
    },
    {
      id: 'models',
      label: 'Models & Routing',
      icon: Cpu,
      desc: 'Default engine and server provider status',
    },
    {
      id: 'account',
      label: 'Account & Usage',
      icon: User,
      desc: 'Profile, plan, and token telemetry',
    },
  ];

  const userName = user?.name || 'HYPERMIND User';
  const userEmail = user?.email || '';
  const userPlan = user?.subscription?.tier ? `${user.subscription.tier} Plan` : 'FREE Plan';
  const monthlyBudget = user?.subscription?.monthlyTokenBudget ?? 100000;
  const tokensRemaining = Math.max(0, monthlyBudget - (usage?.totalTokens ?? 0));

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 animate-fade-in">
      <div className="border-b border-border/70 pb-5 space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Workspace Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage your interface theme, default AI engines, live server provider status, and profile usage.
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-8 items-start">
        <nav
          aria-label="Settings navigation"
          className="flex md:flex-col gap-1.5 w-full md:w-64 shrink-0 overflow-x-auto pb-2 md:pb-0"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left text-xs sm:text-sm font-medium transition-all duration-150 shrink-0 md:shrink select-none',
                  isActive
                    ? 'bg-accent/40 text-foreground border-l-2 border-primary font-semibold shadow-xs'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground border-l-2 border-transparent',
                )}
              >
                <div
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-lg transition-colors',
                    isActive ? 'bg-primary/20 text-primary' : 'text-muted-foreground',
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="truncate">{item.label}</span>
                  <span className="hidden md:inline text-[10px] text-muted-foreground/70 truncate">
                    {item.desc}
                  </span>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 w-full min-w-0 bg-card/40 rounded-2xl border border-border/80 p-5 sm:p-7 space-y-8">
          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-foreground">
                    Theme & Color Palette
                  </h2>
                  <Link
                    href="/settings/appearance"
                    className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1"
                  >
                    Dedicated View <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Choose your preferred colorway. All 7 themes use custom CSS properties with smooth transitions.
                </p>
              </div>
              <ThemeSelector variant="cards" />
            </div>
          )}

          {(activeTab === 'language' ||
            activeTab === 'identity_voice' ||
            activeTab === 'safety_age' ||
            activeTab === 'plans_promo') && (
            <Day11SettingsPanels section={activeTab} />
          )}

          {activeTab === 'models' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-foreground">
                  Default AI Intelligence Engine
                </h2>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Select which model initializes when you start a new conversation. Server key status and circuit-breaker health reflect live backend configuration.
                </p>
              </div>

              {backendProviders.length > 0 && (
                <div className="rounded-xl border border-border/70 bg-card/50 p-3.5 space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Live Provider Health
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {backendProviders.map((prov) => (
                      <div
                        key={prov.provider}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-mono',
                          prov.circuitOpen
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                            : prov.configured
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : 'border-border/60 bg-muted/40 text-muted-foreground',
                        )}
                      >
                        <span className="font-semibold">{prov.provider}</span>
                        <span>·</span>
                        <span>
                          {prov.circuitOpen
                            ? 'Circuit Open'
                            : prov.configured
                              ? prov.avgLatencyMs
                                ? `Healthy (${prov.avgLatencyMs}ms avg)`
                                : 'Ready'
                              : 'Unset'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {MODELS.map((model) => {
                  const isSelected = selectedModelId === model.id;
                  const backendMatch =
                    model.id === 'auto'
                      ? undefined
                      : backendModels.find((b) => b.model === model.apiModelId);
                  const isConfigured = model.id === 'auto' ? true : backendMatch?.configured;

                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => setSelectedModelId(model.id)}
                      className={cn(
                        'flex flex-col justify-between p-4 rounded-xl border text-left transition-all duration-150',
                        'bg-card/70 hover:bg-card hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary',
                        isSelected
                          ? 'border-primary shadow-glow ring-1 ring-primary/40'
                          : 'border-border/70',
                      )}
                    >
                      <div className="flex items-center justify-between w-full mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0 shadow-xs"
                            style={{ backgroundColor: model.iconColor }}
                          />
                          <span className="font-semibold text-xs sm:text-sm text-foreground truncate">
                            {model.name}
                          </span>
                        </div>
                        {isSelected && (
                          <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center text-primary-foreground shrink-0">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </div>
                        )}
                      </div>

                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed mb-3">
                        {model.description}
                      </p>

                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-muted-foreground pt-2 border-t border-border/50 w-full">
                        <div className="flex items-center gap-2">
                          <span className="bg-muted px-1.5 py-0.5 rounded">
                            {model.contextWindow} context
                          </span>
                          <span className="uppercase tracking-wider">
                            {model.providerName}
                          </span>
                        </div>
                        {(model.id === 'auto' || backendMatch !== undefined) && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded',
                              isConfigured
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400',
                            )}
                          >
                            {model.id === 'auto' ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                Smart Routing
                              </>
                            ) : isConfigured ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                Ready
                              </>
                            ) : (
                              <>
                                <AlertCircle className="h-3 w-3" />
                                Key Unset
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Multimodal & System Capability Matrix */}
              <div className="rounded-xl border border-border/70 bg-card/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Multimodal & Platform Capability Matrix
                  </span>
                  {loadingModalities && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                  )}
                </div>
                {modalities.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {modalities.map((cap) => (
                      <div
                        key={cap.modality}
                        className="rounded-lg border border-border/60 bg-background/60 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">{cap.title}</span>
                          <span
                            className={cn(
                              'text-[10px] font-mono px-1.5 py-0.5 rounded uppercase',
                              cap.status === 'AVAILABLE' || cap.status === 'VERIFIED' || cap.status === 'CONFIGURED'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400',
                            )}
                          >
                            {cap.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-relaxed">{cap.details}</p>
                        {cap.limitationReason && (
                          <p className="text-[10px] font-mono text-amber-300/90">
                            Note: {cap.limitationReason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-foreground">
                  User Profile & Usage Telemetry
                </h2>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Your authenticated account profile, subscription tier, and 30-day backend usage.
                </p>
              </div>

              <div className="p-5 rounded-2xl border border-border bg-card/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <Avatar className="h-14 w-14 border-2 border-primary/40 shadow-glow">
                    {user?.avatarUrl ? (
                      <AvatarImage src={user.avatarUrl} alt={userName} />
                    ) : null}
                    <AvatarFallback className="bg-primary/20 text-primary font-bold text-base">
                      {getInitials(user?.name, user?.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="space-y-0.5">
                    <h3 className="font-bold text-base text-foreground">{userName}</h3>
                    <p className="text-xs text-muted-foreground font-mono">{userEmail}</p>
                    <span className="inline-block mt-1 text-[11px] font-medium text-primary bg-primary/15 border border-primary/25 rounded-md px-2 py-0.5">
                      {userPlan}
                    </span>
                  </div>
                </div>

                <div className="text-left sm:text-right sm:border-l sm:border-border sm:pl-6 space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                    30-Day Token Usage
                  </span>
                  {loadingUsage ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                    </div>
                  ) : (
                    <>
                      <p className="text-xl font-bold font-mono text-foreground">
                        {(usage?.totalTokens ?? 0).toLocaleString()} /{' '}
                        {monthlyBudget.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-muted-foreground font-mono">
                        Remaining: {tokensRemaining.toLocaleString()} • Cost: $
                        {(usage?.totalCost ?? 0).toFixed(4)}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {observability && (
                <div className="rounded-2xl border border-border bg-card/60 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">
                      Observability & Telemetry Snapshot
                    </h3>
                    {observability.requestId && (
                      <span className="text-[10px] font-mono text-muted-foreground">
                        corr: {observability.requestId.slice(0, 12)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-lg border border-border/60 bg-background/50 p-3">
                      <span className="text-[10px] font-mono text-muted-foreground block">
                        Provider Usage Records
                      </span>
                      <span className="font-bold text-foreground">
                        {observability.usage.classification.actualProviderUsageCount} actual
                      </span>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/50 p-3">
                      <span className="text-[10px] font-mono text-muted-foreground block">
                        Estimated/Catalog Cost
                      </span>
                      <span className="font-bold text-foreground">
                        ${observability.usage.totalCostUsd.toFixed(4)}
                      </span>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/50 p-3">
                      <span className="text-[10px] font-mono text-muted-foreground block">
                        Indexed Knowledge
                      </span>
                      <span className="font-bold text-foreground">
                        {observability.documents.totalFiles} docs · {observability.documents.totalChunks} chunks
                      </span>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/50 p-3">
                      <span className="text-[10px] font-mono text-muted-foreground block">
                        Audit Log Events
                      </span>
                      <span className="font-bold text-foreground">
                        {observability.recentAuditEvents.length} recent
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4 rounded-2xl border border-border bg-card/60 p-5">
                <h3 className="text-sm font-bold text-foreground">
                  Profile & Global Instructions
                </h3>
                <div className="space-y-1.5">
                  <label htmlFor="profile-name" className="text-xs font-medium text-foreground block">
                    Display Name
                  </label>
                  <Input
                    id="profile-name"
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="h-9 bg-background/70 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="profile-system-prompt" className="text-xs font-medium text-foreground block">
                    Default System Instructions (injected via Context Engineering)
                  </label>
                  <textarea
                    id="profile-system-prompt"
                    rows={3}
                    value={profileSystemPrompt}
                    onChange={(e) => setProfileSystemPrompt(e.target.value)}
                    placeholder="Optional default preferences or assistant tone..."
                    className="w-full rounded-xl border border-border bg-background/70 p-2.5 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <Button type="submit" disabled={savingProfile} className="h-9 text-xs font-semibold">
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </Button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
