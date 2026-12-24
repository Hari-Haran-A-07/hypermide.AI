import { SubscriptionTier } from '@prisma/client';

export type EntitlementKey =
  | 'standard_model_access'
  | 'advanced_model_access'
  | 'highest_eligible_model_access'
  | 'basic_research'
  | 'expanded_research'
  | 'deep_research'
  | 'basic_memory'
  | 'expanded_memory'
  | 'advanced_agent_limits'
  | 'expanded_knowledge_access'
  | 'advanced_usage_limits'
  | 'priority_routing';

export type ResearchDepthCap = 'quick' | 'standard' | 'deep';

export interface SubscriptionPlanDefinition {
  tier: SubscriptionTier;
  displayName: string;
  tagline: string;
  monthlyPriceUsd: number | null;
  monthlyTokenBudget: number;
  requestsPerMinute: number;
  dailyMessageLimit: number;
  maxResearchDepth: ResearchDepthCap;
  maxConcurrentAgentTasks: number;
  maxFileUploads: number;
  maxMemories: number;
  entitlements: EntitlementKey[];
  explicitSexualContentPermitted: false;
  highlights: string[];
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionTier, SubscriptionPlanDefinition> = {
  FREE: {
    tier: 'FREE',
    displayName: 'Free',
    tagline: 'Core multilingual assistant, personalized identity & standard research',
    monthlyPriceUsd: 0,
    monthlyTokenBudget: 100_000,
    requestsPerMinute: 15,
    dailyMessageLimit: 50,
    maxResearchDepth: 'standard',
    maxConcurrentAgentTasks: 2,
    maxFileUploads: 10,
    maxMemories: 100,
    entitlements: [
      'standard_model_access',
      'basic_research',
      'basic_memory',
    ],
    explicitSexualContentPermitted: false,
    highlights: [
      'Mr. Hyper / Mrs. Hyper personalized identity & 2 custom nickname changes',
      'All 17 global languages + RTL support',
      '100K monthly tokens & quick research depth',
      'Up to 10 indexed workspace files & 100 long-term memories',
    ],
  },
  PREMIUM: {
    tier: 'PREMIUM',
    displayName: 'Premium',
    tagline: 'Expanded research depth, advanced model routing & larger knowledge capacity',
    monthlyPriceUsd: 19,
    monthlyTokenBudget: 500_000,
    requestsPerMinute: 30,
    dailyMessageLimit: 500,
    maxResearchDepth: 'standard',
    maxConcurrentAgentTasks: 5,
    maxFileUploads: 50,
    maxMemories: 500,
    entitlements: [
      'standard_model_access',
      'advanced_model_access',
      'basic_research',
      'expanded_research',
      'basic_memory',
      'expanded_memory',
      'expanded_knowledge_access',
    ],
    explicitSexualContentPermitted: false,
    highlights: [
      '500K monthly tokens & 500 daily messages',
      'Standard multi-source research verification',
      'Advanced multi-model routing & 50 workspace files',
      'Up to 500 semantic memories with priority retrieval',
    ],
  },
  PRO: {
    tier: 'PRO',
    displayName: 'Pro',
    tagline: 'Full multi-agent orchestration, deep research & highest eligible model capacity',
    monthlyPriceUsd: 39,
    monthlyTokenBudget: 1_000_000,
    requestsPerMinute: 60,
    dailyMessageLimit: 2000,
    maxResearchDepth: 'deep',
    maxConcurrentAgentTasks: 10,
    maxFileUploads: 250,
    maxMemories: 2000,
    entitlements: [
      'standard_model_access',
      'advanced_model_access',
      'highest_eligible_model_access',
      'basic_research',
      'expanded_research',
      'deep_research',
      'basic_memory',
      'expanded_memory',
      'advanced_agent_limits',
      'expanded_knowledge_access',
      'advanced_usage_limits',
      'priority_routing',
    ],
    explicitSexualContentPermitted: false,
    highlights: [
      '1M monthly tokens & highest eligible model access',
      'Deep research synthesis with multi-source verification',
      'Up to 10 concurrent orchestrated agent tasks & 250 indexed files',
      'Eligible for inclusive 6-month promotional Pro trial without auto-charge',
    ],
  },
  BYOK: {
    tier: 'BYOK',
    displayName: 'Bring Your Own Key',
    tagline: 'Route requests with your own configured provider keys',
    monthlyPriceUsd: 0,
    monthlyTokenBudget: 5_000_000,
    requestsPerMinute: 60,
    dailyMessageLimit: 2000,
    maxResearchDepth: 'deep',
    maxConcurrentAgentTasks: 10,
    maxFileUploads: 250,
    maxMemories: 2000,
    entitlements: [
      'standard_model_access',
      'advanced_model_access',
      'highest_eligible_model_access',
      'basic_research',
      'expanded_research',
      'deep_research',
      'basic_memory',
      'expanded_memory',
      'advanced_agent_limits',
      'expanded_knowledge_access',
      'advanced_usage_limits',
    ],
    explicitSexualContentPermitted: false,
    highlights: [
      'Use encrypted user API keys directly',
      'Full orchestration and deep research tools',
    ],
  },
  TEAM: {
    tier: 'TEAM',
    displayName: 'Team',
    tagline: 'Shared enterprise capacity and collaboration limits',
    monthlyPriceUsd: 99,
    monthlyTokenBudget: 5_000_000,
    requestsPerMinute: 120,
    dailyMessageLimit: 5000,
    maxResearchDepth: 'deep',
    maxConcurrentAgentTasks: 20,
    maxFileUploads: 1000,
    maxMemories: 10000,
    entitlements: [
      'standard_model_access',
      'advanced_model_access',
      'highest_eligible_model_access',
      'basic_research',
      'expanded_research',
      'deep_research',
      'basic_memory',
      'expanded_memory',
      'advanced_agent_limits',
      'expanded_knowledge_access',
      'advanced_usage_limits',
      'priority_routing',
    ],
    explicitSexualContentPermitted: false,
    highlights: [
      '5M monthly tokens & 20 concurrent agent workflows',
      'Extended organizational file & knowledge quotas',
    ],
  },
  ENTERPRISE: {
    tier: 'ENTERPRISE',
    displayName: 'Enterprise',
    tagline: 'Dedicated organizational security governance and throughput',
    monthlyPriceUsd: null,
    monthlyTokenBudget: 25_000_000,
    requestsPerMinute: 300,
    dailyMessageLimit: 25000,
    maxResearchDepth: 'deep',
    maxConcurrentAgentTasks: 50,
    maxFileUploads: 5000,
    maxMemories: 50000,
    entitlements: [
      'standard_model_access',
      'advanced_model_access',
      'highest_eligible_model_access',
      'basic_research',
      'expanded_research',
      'deep_research',
      'basic_memory',
      'expanded_memory',
      'advanced_agent_limits',
      'expanded_knowledge_access',
      'advanced_usage_limits',
      'priority_routing',
    ],
    explicitSexualContentPermitted: false,
    highlights: [
      '25M+ monthly tokens & 50 concurrent agent tasks',
      'Strict tenant isolation & zero-tolerance safety compliance',
    ],
  },
};

export function getPlanDefinition(tier: SubscriptionTier): SubscriptionPlanDefinition {
  return SUBSCRIPTION_PLANS[tier] ?? SUBSCRIPTION_PLANS.FREE;
}
