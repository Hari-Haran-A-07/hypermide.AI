// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Multi-Model AI Intelligence Service
// ───────────────────────────────────────────────────────────
import {
  BadRequestException,
  forwardRef,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ChatMessageDto, ChatRequestDto } from './dto/chat-request.dto';
import { MessageRole, ModelProvider } from '@prisma/client';
import { ContextService } from '../context/context.service';
import { KnowledgeChatAttribution, KnowledgeService } from '../knowledge/knowledge.service';
import { SecurityService } from '../../shared/security/security.service';
import { RateLimiterService } from '../../shared/rate-limiter/rate-limiter.service';
import { ContentSafetyService } from '../safety/content-safety.service';
import { ChatIdentityContext, IdentityService } from '../personalization/identity.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';

export type AiTaskCategory =
  | 'coding'
  | 'debugging'
  | 'math'
  | 'data_analysis'
  | 'reasoning'
  | 'research'
  | 'document_analysis'
  | 'creative_writing'
  | 'cinema'
  | 'image_understanding'
  | 'summarization'
  | 'verification'
  | 'fast';

export interface StreamChunk {
  type: 'token' | 'done' | 'error' | 'usage' | 'fallback' | 'routing';
  content?: string;
  model?: string;
  provider?: string;
  conversationId?: string;
  messageId?: string;
  latencyMs?: number;
  intent?: string;
  routingReason?: string;
  fallbackDisabled?: boolean;
  fallbackUsed?: boolean;
  assistantName?: string;
  language?: string;
  direction?: 'ltr' | 'rtl';
  knowledgeSources?: KnowledgeChatAttribution[];
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number;
  };
  fallbackFrom?: string;
  error?: string;
}

export interface ProviderHealthStatus {
  provider: ModelProvider;
  configured: boolean;
  healthy: boolean;
  circuitOpen: boolean;
  consecutiveFailures: number;
  successCount: number;
  failureCount: number;
  avgLatencyMs: number;
  lastLatencyMs?: number;
  lastError?: string;
  circuitOpenUntil?: number;
  endpointType?: 'cloud' | 'openai-compat' | 'ollama';
}

export interface TaskClassification {
  task: AiTaskCategory;
  confidence: number;
  reason: string;
}

export interface RoutingConstraints {
  preferredProvider?: ModelProvider;
  disableFallback?: boolean;
  requireVision?: boolean;
  requireTools?: boolean;
  requirePrivacyIsolation?: boolean;
  requireStructuredOutput?: boolean;
  hasDocumentContext?: boolean;
}

export interface ModelCapabilities {
  model: string;
  provider: ModelProvider;
  configured: boolean;
  supportsStreaming: boolean;
  supportsStructuredOutput: boolean;
  supportsSystemPrompt: boolean;
  supportsVision: boolean;
  supportsToolCalling?: boolean;
  supportsDocumentInput?: boolean;
  supportsEmbeddings?: boolean;
  isLocalPrivacySafe?: boolean;
  contextWindow: number;
  costPer1MInput: number;
  costPer1MOutput: number;
  tier: 'economy' | 'balanced' | 'quality';
}

export interface CompletionRequestOptions {
  model?: string;
  messages: { role: string; content: string }[];
  maxTokens?: number;
  temperature?: number;
  responseFormat?: 'text' | 'json';
  enableFallback?: boolean;
  preferredProvider?: ModelProvider;
  maxRetries?: number;
}

export interface CompletionResponse {
  content: string;
  model: string;
  provider: ModelProvider;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  latencyMs: number;
  fallbackUsed: boolean;
  attemptedModels: string[];
  structuredOutput?: Record<string, unknown>;
}

const MODEL_CATALOG: Omit<ModelCapabilities, 'configured'>[] = [
  {
    model: 'gpt-4o',
    provider: ModelProvider.OPENAI,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 128000,
    costPer1MInput: 2.5,
    costPer1MOutput: 10,
    tier: 'quality',
  },
  {
    model: 'gpt-4o-mini',
    provider: ModelProvider.OPENAI,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 128000,
    costPer1MInput: 0.15,
    costPer1MOutput: 0.6,
    tier: 'economy',
  },
  {
    model: 'claude-sonnet-4-20250514',
    provider: ModelProvider.ANTHROPIC,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 200000,
    costPer1MInput: 3.0,
    costPer1MOutput: 15.0,
    tier: 'quality',
  },
  {
    model: 'claude-3-5-sonnet-20241022',
    provider: ModelProvider.ANTHROPIC,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 200000,
    costPer1MInput: 3.0,
    costPer1MOutput: 15.0,
    tier: 'quality',
  },
  {
    model: 'claude-3-5-haiku-20241022',
    provider: ModelProvider.ANTHROPIC,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: false,
    contextWindow: 200000,
    costPer1MInput: 0.8,
    costPer1MOutput: 4.0,
    tier: 'economy',
  },
  {
    model: 'claude-opus-4-20250514',
    provider: ModelProvider.ANTHROPIC,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 200000,
    costPer1MInput: 15.0,
    costPer1MOutput: 75.0,
    tier: 'quality',
  },
  {
    model: 'gemini-2.5-pro',
    provider: ModelProvider.GOOGLE,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 1048576,
    costPer1MInput: 1.25,
    costPer1MOutput: 5.0,
    tier: 'balanced',
  },
  {
    model: 'gemini-2.5-flash',
    provider: ModelProvider.GOOGLE,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 1048576,
    costPer1MInput: 0.15,
    costPer1MOutput: 0.6,
    tier: 'economy',
  },
  {
    model: 'gemini-2.0-flash',
    provider: ModelProvider.GOOGLE,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: true,
    contextWindow: 1048576,
    costPer1MInput: 0.1,
    costPer1MOutput: 0.4,
    tier: 'economy',
  },
  {
    model: 'deepseek-chat',
    provider: ModelProvider.DEEPSEEK,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: false,
    contextWindow: 128000,
    costPer1MInput: 0.14,
    costPer1MOutput: 0.28,
    tier: 'economy',
  },
  {
    model: 'deepseek-reasoner',
    provider: ModelProvider.DEEPSEEK,
    supportsStreaming: true,
    supportsStructuredOutput: false,
    supportsSystemPrompt: false,
    supportsVision: false,
    contextWindow: 64000,
    costPer1MInput: 0.55,
    costPer1MOutput: 2.19,
    tier: 'balanced',
  },
  {
    model: 'openai/gpt-oss-120b',
    provider: ModelProvider.CUSTOM,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsSystemPrompt: true,
    supportsVision: false,
    contextWindow: 128000,
    costPer1MInput: 0.88,
    costPer1MOutput: 0.88,
    tier: 'balanced',
  },
];

const FALLBACK_CHAINS: Record<string, string[]> = {
  'gpt-4o': ['claude-3-5-sonnet-20241022', 'gemini-2.5-pro', 'deepseek-chat'],
  'gpt-4o-mini': ['gemini-2.5-flash', 'claude-3-5-haiku-20241022', 'deepseek-chat'],
  'claude-sonnet-4-20250514': ['gpt-4o', 'gemini-2.5-pro', 'deepseek-chat'],
  'claude-3-5-sonnet-20241022': ['gpt-4o', 'gemini-2.5-pro', 'deepseek-chat'],
  'claude-opus-4-20250514': ['claude-sonnet-4-20250514', 'gpt-4o', 'gemini-2.5-pro'],
  'claude-3-5-haiku-20241022': ['gpt-4o-mini', 'gemini-2.5-flash', 'deepseek-chat'],
  'gemini-2.5-pro': ['claude-3-5-sonnet-20241022', 'gpt-4o', 'deepseek-chat'],
  'gemini-2.5-flash': ['gpt-4o-mini', 'claude-3-5-haiku-20241022', 'deepseek-chat'],
  'gemini-2.0-flash': ['gpt-4o-mini', 'gemini-2.5-flash', 'deepseek-chat'],
  'deepseek-chat': ['gpt-4o-mini', 'gemini-2.5-flash', 'claude-3-5-haiku-20241022'],
  'deepseek-reasoner': ['claude-3-5-sonnet-20241022', 'gpt-4o', 'gemini-2.5-pro'],
  'openai/gpt-oss-120b': ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-pro'],
};

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly DEFAULT_COMPLETION_TIMEOUT_MS = 35_000;
  private readonly DEFAULT_STREAM_TIMEOUT_MS = 60_000;
  private readonly CIRCUIT_BREAKER_THRESHOLD = 3;
  private readonly CIRCUIT_BREAKER_COOLDOWN_MS = 60_000;

  private openai: OpenAI | null = null;
  private anthropic: Anthropic | null = null;
  private google: GoogleGenerativeAI | null = null;
  private deepseek: OpenAI | null = null;
  private gptOss: OpenAI | null = null;
  private ollamaBaseUrl?: string;
  private ollamaModel?: string;
  private customBaseUrl?: string;

  private readonly providerHealth = new Map<
    ModelProvider,
    {
      consecutiveFailures: number;
      successCount: number;
      failureCount: number;
      totalLatencyMs: number;
      lastLatencyMs?: number;
      lastError?: string;
      circuitOpenUntil: number;
    }
  >();

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    @Optional()
    @Inject(forwardRef(() => ContextService))
    private readonly contextService?: ContextService,
    @Optional()
    private readonly securityService?: SecurityService,
    @Optional()
    private readonly rateLimiter?: RateLimiterService,
    @Optional()
    @Inject(forwardRef(() => KnowledgeService))
    private readonly knowledgeService?: KnowledgeService,
    @Optional()
    private readonly contentSafetyService?: ContentSafetyService,
    @Optional()
    private readonly identityService?: IdentityService,
    @Optional()
    private readonly subscriptionsService?: SubscriptionsService,
  ) {
    for (const provider of [
      ModelProvider.OPENAI,
      ModelProvider.ANTHROPIC,
      ModelProvider.GOOGLE,
      ModelProvider.DEEPSEEK,
      ModelProvider.CUSTOM,
    ]) {
      this.providerHealth.set(provider, {
        consecutiveFailures: 0,
        successCount: 0,
        failureCount: 0,
        totalLatencyMs: 0,
        circuitOpenUntil: 0,
      });
    }
    const openaiKey = this.cleanKey(this.config.get<string>('OPENAI_API_KEY'));
    if (openaiKey) {
      this.openai = new OpenAI({ apiKey: openaiKey });
    }

    const anthropicKey = this.cleanKey(this.config.get<string>('ANTHROPIC_API_KEY'));
    if (anthropicKey) {
      this.anthropic = new Anthropic({ apiKey: anthropicKey });
    }

    const googleKey = this.cleanKey(this.config.get<string>('GOOGLE_AI_API_KEY'));
    if (googleKey) {
      this.google = new GoogleGenerativeAI(googleKey);
    }

    const deepseekKey = this.cleanKey(this.config.get<string>('DEEPSEEK_API_KEY'));
    if (deepseekKey) {
      this.deepseek = new OpenAI({
        apiKey: deepseekKey,
        baseURL: this.config.get<string>('DEEPSEEK_BASE_URL') || 'https://api.deepseek.com',
      });
    }

    const compatKey = this.cleanKey(
      this.config.get<string>('TOGETHER_API_KEY') ||
        this.config.get<string>('FIREWORKS_API_KEY') ||
        this.config.get<string>('OPENAI_COMPAT_API_KEY'),
    );
    const compatBaseUrl =
      this.config.get<string>('OPENAI_COMPAT_BASE_URL') ||
      (this.cleanKey(this.config.get<string>('TOGETHER_API_KEY'))
        ? 'https://api.together.xyz/v1'
        : this.cleanKey(this.config.get<string>('FIREWORKS_API_KEY'))
          ? 'https://api.fireworks.ai/inference/v1'
          : undefined);

    if (compatBaseUrl) {
      this.customBaseUrl = compatBaseUrl;
      this.gptOss = new OpenAI({
        apiKey: compatKey || 'local-deployment',
        baseURL: compatBaseUrl,
      });
    }

    const rawOllamaUrl = this.config.get<string>('OLLAMA_BASE_URL')?.trim();
    if (rawOllamaUrl && rawOllamaUrl.startsWith('http')) {
      const normalizedOllama = rawOllamaUrl.replace(/\/+$/, '');
      const openAiCompatOllama = normalizedOllama.endsWith('/v1')
        ? normalizedOllama
        : `${normalizedOllama}/v1`;
      this.ollamaBaseUrl = normalizedOllama.replace(/\/v1$/, '');
      this.ollamaModel = this.config.get<string>('OLLAMA_MODEL')?.trim() || 'llama3.2';
      if (!this.gptOss) {
        this.customBaseUrl = openAiCompatOllama;
        this.gptOss = new OpenAI({
          apiKey: 'ollama',
          baseURL: openAiCompatOllama,
        });
      }
    }
  }

  private cleanKey(val?: string): string | undefined {
    if (!val) return undefined;
    const trimmed = val.trim();
    if (
      !trimmed ||
      trimmed === 'sk-...' ||
      trimmed === 'sk-ant-...' ||
      trimmed === 'AIza...' ||
      trimmed.startsWith('change-me') ||
      trimmed.startsWith('your-')
    ) {
      return undefined;
    }
    return trimmed;
  }

  // ═══════════════════════════════════════════════════════════
  //  PROVIDER CAPABILITY DETECTION & MODEL SELECTION
  // ═══════════════════════════════════════════════════════════

  isProviderConfigured(provider: ModelProvider): boolean {
    switch (provider) {
      case ModelProvider.OPENAI:
        return this.openai !== null;
      case ModelProvider.ANTHROPIC:
        return this.anthropic !== null;
      case ModelProvider.GOOGLE:
        return this.google !== null;
      case ModelProvider.DEEPSEEK:
        return this.deepseek !== null;
      case ModelProvider.CUSTOM:
        return this.gptOss !== null;
      default:
        return false;
    }
  }

  hasAnyConfiguredProvider(): boolean {
    return (
      this.openai !== null ||
      this.anthropic !== null ||
      this.google !== null ||
      this.deepseek !== null ||
      this.gptOss !== null
    );
  }

  detectCapabilities(model: string): ModelCapabilities {
    if (this.ollamaModel && model === this.ollamaModel) {
      return {
        model,
        provider: ModelProvider.CUSTOM,
        configured: this.isProviderConfigured(ModelProvider.CUSTOM),
        supportsStreaming: true,
        supportsStructuredOutput: true,
        supportsSystemPrompt: true,
        supportsVision: /llava|vision|llama3\.2-vision|qwen2\.5-vl/i.test(model),
        supportsToolCalling: true,
        supportsDocumentInput: true,
        supportsEmbeddings: /embed|nomic|bge|mxbai/i.test(model),
        isLocalPrivacySafe: true,
        contextWindow: 128000,
        costPer1MInput: 0,
        costPer1MOutput: 0,
        tier: 'economy',
      };
    }

    const found = MODEL_CATALOG.find((m) => m.model === model);
    if (found) {
      return {
        ...found,
        supportsToolCalling: found.provider !== ModelProvider.DEEPSEEK || found.model === 'deepseek-chat',
        supportsDocumentInput: found.contextWindow >= 128000,
        supportsEmbeddings: found.provider === ModelProvider.OPENAI || found.provider === ModelProvider.GOOGLE,
        isLocalPrivacySafe: false,
        configured: this.isProviderConfigured(found.provider),
      };
    }

    const provider = this.detectProvider(model);
    return {
      model,
      provider,
      configured: this.isProviderConfigured(provider),
      supportsStreaming: true,
      supportsStructuredOutput: provider === ModelProvider.OPENAI || provider === ModelProvider.GOOGLE,
      supportsSystemPrompt: model !== 'deepseek-reasoner',
      supportsVision: false,
      supportsToolCalling: provider === ModelProvider.OPENAI || provider === ModelProvider.ANTHROPIC,
      supportsDocumentInput: false,
      supportsEmbeddings: provider === ModelProvider.OPENAI || provider === ModelProvider.GOOGLE,
      isLocalPrivacySafe: provider === ModelProvider.CUSTOM && Boolean(this.ollamaBaseUrl),
      contextWindow: 64000,
      costPer1MInput: 1.0,
      costPer1MOutput: 3.0,
      tier: 'balanced',
    };
  }

  getAvailableModels(): ModelCapabilities[] {
    const models = MODEL_CATALOG.map((m) => this.detectCapabilities(m.model));
    if (this.ollamaModel && !models.some((m) => m.model === this.ollamaModel)) {
      models.push(this.detectCapabilities(this.ollamaModel));
    }
    return models;
  }

  getConfiguredProviders(): ProviderHealthStatus[] {
    return [
      ModelProvider.OPENAI,
      ModelProvider.ANTHROPIC,
      ModelProvider.GOOGLE,
      ModelProvider.DEEPSEEK,
      ModelProvider.CUSTOM,
    ].map((provider) => {
      const configured = this.isProviderConfigured(provider);
      const state = this.providerHealth.get(provider);
      const now = Date.now();
      const circuitOpen = Boolean(state && state.circuitOpenUntil > now);
      const avgLatencyMs =
        state && state.successCount > 0
          ? Math.round(state.totalLatencyMs / state.successCount)
          : 0;
      const endpointType: ProviderHealthStatus['endpointType'] =
        provider === ModelProvider.CUSTOM
          ? this.ollamaBaseUrl
            ? 'ollama'
            : 'openai-compat'
          : 'cloud';
      return {
        provider,
        configured,
        healthy: configured && !circuitOpen,
        circuitOpen,
        consecutiveFailures: state?.consecutiveFailures ?? 0,
        successCount: state?.successCount ?? 0,
        failureCount: state?.failureCount ?? 0,
        avgLatencyMs,
        lastLatencyMs: state?.lastLatencyMs,
        lastError: state?.lastError,
        endpointType,
        ...(circuitOpen ? { circuitOpenUntil: state?.circuitOpenUntil } : {}),
      };
    });
  }

  async probeProviderHealth(provider: ModelProvider): Promise<{
    provider: ModelProvider;
    configured: boolean;
    liveVerified: boolean;
    status: 'VERIFIED' | 'UNCONFIGURED' | 'ERROR';
    latencyMs?: number;
    availableModels?: string[];
    error?: string;
  }> {
    if (!this.isProviderConfigured(provider)) {
      return {
        provider,
        configured: false,
        liveVerified: false,
        status: 'UNCONFIGURED',
        error: `No live credentials or local endpoint configured for ${provider}`,
      };
    }

    const start = Date.now();
    try {
      const models = await this.listLiveProviderModels(provider);
      const latencyMs = Date.now() - start;
      this.recordProviderSuccess(provider, latencyMs);
      return {
        provider,
        configured: true,
        liveVerified: true,
        status: 'VERIFIED',
        latencyMs,
        availableModels: models,
      };
    } catch (err) {
      const safeErr = this.normalizeProviderError(provider, err);
      this.recordProviderFailure(provider, safeErr.message);
      return {
        provider,
        configured: true,
        liveVerified: false,
        status: 'ERROR',
        latencyMs: Date.now() - start,
        error: safeErr.message,
      };
    }
  }

  async listLiveProviderModels(provider: ModelProvider): Promise<string[]> {
    const timeoutHandle = this.createTimeoutSignal(10_000);
    try {
      switch (provider) {
        case ModelProvider.OPENAI: {
          if (!this.openai) throw new Error('OPENAI_API_KEY not configured');
          const res = await this.openai.models.list({ signal: timeoutHandle.signal });
          return res.data.map((m) => m.id).slice(0, 25);
        }
        case ModelProvider.DEEPSEEK: {
          if (!this.deepseek) throw new Error('DEEPSEEK_API_KEY not configured');
          const res = await this.deepseek.models.list({ signal: timeoutHandle.signal });
          return res.data.map((m) => m.id).slice(0, 25);
        }
        case ModelProvider.CUSTOM: {
          if (this.ollamaBaseUrl) {
            const r = await fetch(`${this.ollamaBaseUrl}/api/tags`, {
              signal: timeoutHandle.signal,
            });
            if (!r.ok) throw new Error(`Ollama /api/tags HTTP ${r.status}`);
            const body = (await r.json()) as { models?: Array<{ name?: string }> };
            return (body.models ?? []).map((m) => String(m.name ?? '')).filter(Boolean);
          }
          if (!this.gptOss) throw new Error('OPENAI_COMPAT_BASE_URL not configured');
          const res = await this.gptOss.models.list({ signal: timeoutHandle.signal });
          return res.data.map((m) => m.id).slice(0, 25);
        }
        case ModelProvider.ANTHROPIC: {
          const key = this.cleanKey(this.config.get<string>('ANTHROPIC_API_KEY'));
          if (!key) throw new Error('ANTHROPIC_API_KEY not configured');
          const r = await fetch('https://api.anthropic.com/v1/models', {
            headers: {
              'x-api-key': key,
              'anthropic-version': '2023-06-01',
            },
            signal: timeoutHandle.signal,
          });
          if (!r.ok) throw new Error(`Anthropic models HTTP ${r.status}`);
          const body = (await r.json()) as { data?: Array<{ id?: string }> };
          return (body.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean).slice(0, 25);
        }
        case ModelProvider.GOOGLE: {
          const key = this.cleanKey(this.config.get<string>('GOOGLE_AI_API_KEY'));
          if (!key) throw new Error('GOOGLE_AI_API_KEY not configured');
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
            { signal: timeoutHandle.signal },
          );
          if (!r.ok) throw new Error(`Gemini models HTTP ${r.status}`);
          const body = (await r.json()) as { models?: Array<{ name?: string }> };
          return (body.models ?? []).map((m) => String(m.name ?? '').replace(/^models\//, '')).slice(0, 25);
        }
        default:
          return [];
      }
    } finally {
      timeoutHandle.cleanup();
    }
  }

  isProviderHealthy(provider: ModelProvider): boolean {
    const state = this.providerHealth.get(provider);
    if (!state) return true;
    return Date.now() >= state.circuitOpenUntil;
  }

  recordProviderSuccess(provider: ModelProvider, latencyMs: number): void {
    const state = this.providerHealth.get(provider);
    if (!state) return;
    state.consecutiveFailures = 0;
    state.successCount += 1;
    state.totalLatencyMs += Math.max(0, latencyMs);
    state.lastLatencyMs = latencyMs;
    state.circuitOpenUntil = 0;
    state.lastError = undefined;
  }

  recordProviderFailure(provider: ModelProvider, errorMessage: string): void {
    const state = this.providerHealth.get(provider);
    if (!state) return;
    state.consecutiveFailures += 1;
    state.failureCount += 1;
    state.lastError = errorMessage.slice(0, 240);
    if (state.consecutiveFailures >= this.CIRCUIT_BREAKER_THRESHOLD) {
      state.circuitOpenUntil = Date.now() + this.CIRCUIT_BREAKER_COOLDOWN_MS;
      this.logger.warn(
        `Circuit breaker opened for ${provider} after ${state.consecutiveFailures} failures`,
      );
    }
  }

  classifyTask(
    messages: { role: string; content: string }[],
    constraints?: { hasDocumentContext?: boolean; requireVision?: boolean },
  ): TaskClassification {
    const latestUser =
      [...messages].reverse().find((m) => m.role.toLowerCase() === 'user')?.content ?? '';
    const normalized = latestUser.toLowerCase().trim();

    if (constraints?.requireVision || /\b(image|screenshot|diagram|photo|ocr|look at this picture|visual inspection)\b/.test(normalized)) {
      return {
        task: 'image_understanding',
        confidence: 0.9,
        reason: 'Detected vision or image-understanding requirement',
      };
    }

    if (
      constraints?.hasDocumentContext ||
      /\b(uploaded document|uploaded file|this pdf|this docx|attached file|knowledge base|search documents)\b/.test(
        normalized,
      )
    ) {
      return {
        task: 'document_analysis',
        confidence: 0.89,
        reason: 'Detected document or knowledge-base analysis request',
      };
    }

    if (!normalized) {
      return { task: 'fast', confidence: 0.6, reason: 'Empty or minimal prompt' };
    }

    if (
      /```|\b(function|class|typescript|javascript|python|sql|refactor|compile|api|regex|dockerfile|kubernetes)\b/.test(
        normalized,
      )
    ) {
      return {
        task: 'coding',
        confidence: 0.9,
        reason: 'Detected software engineering, code syntax, or implementation intent',
      };
    }

    if (
      /\b(debug|stack trace|traceback|exception|typeerror|referenceerror|segfault|crash|failing test|troubleshoot|root cause|bug)\b/.test(
        normalized,
      )
    ) {
      return {
        task: 'debugging',
        confidence: 0.89,
        reason: 'Detected runtime error diagnosis or debugging intent',
      };
    }

    if (/\b(screenplay|storyboard|cinematic|character arc|scene script|film production|shot list|2d animation|3d animation)\b/.test(normalized)) {
      return {
        task: 'cinema',
        confidence: 0.87,
        reason: 'Detected cinematic or storyboard production planning intent',
      };
    }

    if (/\b(write a story|poem|creative copy|tagline|brand narrative|fiction|dialogue|brainstorm concepts)\b/.test(normalized)) {
      return {
        task: 'creative_writing',
        confidence: 0.85,
        reason: 'Detected creative writing or ideation intent',
      };
    }

    if (/\b(verify|verification|fact check|fact-check|cross-check|contradiction|validate accuracy)\b/.test(normalized)) {
      return {
        task: 'verification',
        confidence: 0.88,
        reason: 'Detected claim verification or factual validation request',
      };
    }

    if (/\b(summarize|summary|tldr|tl;dr|condense|bullet points|key takeaways|recap)\b/.test(normalized)) {
      return {
        task: 'summarization',
        confidence: 0.88,
        reason: 'Detected condensation or summarization request',
      };
    }

    if (/\b(dataset|csv|correlation|regression|variance|median|percentile|kpi|chart data|statistical)\b/.test(normalized)) {
      return {
        task: 'data_analysis',
        confidence: 0.87,
        reason: 'Detected quantitative or dataset analysis intent',
      };
    }

    if (/\b(equation|integral|derivative|matrix|probability|calculus|theorem|algebra|solve for)\b/.test(normalized)) {
      return {
        task: 'math',
        confidence: 0.88,
        reason: 'Detected mathematical derivation or symbolic calculation intent',
      };
    }

    if (
      /\b(research|citations?|evidence|sources?|benchmark|compare|comparison|literature|paper|study|audit|trade-offs?)\b/.test(
        normalized,
      )
    ) {
      return {
        task: 'research',
        confidence: 0.86,
        reason: 'Detected multi-source research or comparative analysis intent',
      };
    }

    if (
      normalized.length > 220 ||
      /\b(prove|derive|analyze|architect|design system|step by step|strategy|tradeoff|math|logic|evaluate)\b/.test(
        normalized,
      )
    ) {
      return {
        task: 'reasoning',
        confidence: 0.84,
        reason: 'Detected multi-step analytical or architectural reasoning intent',
      };
    }

    if (normalized.length < 90) {
      return {
        task: 'fast',
        confidence: 0.8,
        reason: 'Short conversational query suited for low-latency model',
      };
    }

    return {
      task: 'research',
      confidence: 0.72,
      reason: 'General informative prompt routed to balanced capable model',
    };
  }

  resolveTargetModel(
    requestedModel: string,
    messages: { role: string; content: string }[],
    budget: 'economy' | 'balanced' | 'quality' = 'balanced',
    requireStructuredOutput = false,
    constraints?: RoutingConstraints,
  ): {
    model: string;
    provider: ModelProvider;
    isAuto: boolean;
    fallbackDisabled: boolean;
    routingReason: string;
    classification?: TaskClassification;
  } {
    const fallbackDisabled = Boolean(constraints?.disableFallback);
    if (requestedModel !== 'auto' && requestedModel !== 'hypermind-auto') {
      const provider = this.detectProvider(requestedModel);
      return {
        model: requestedModel,
        provider,
        isAuto: false,
        fallbackDisabled,
        routingReason: fallbackDisabled
          ? `User explicitly selected ${requestedModel} with fallback disabled`
          : `User explicitly selected ${requestedModel}`,
      };
    }
    const classification = this.classifyTask(messages, {
      hasDocumentContext: constraints?.hasDocumentContext,
      requireVision: constraints?.requireVision,
    });
    const model = this.selectBestModel(
      classification.task,
      budget,
      requireStructuredOutput,
      constraints,
    );
    return {
      model,
      provider: this.detectProvider(model),
      isAuto: true,
      fallbackDisabled,
      routingReason: constraints?.requirePrivacyIsolation
        ? `${classification.reason} (privacy-isolated local/custom preference)`
        : constraints?.preferredProvider
          ? `${classification.reason} (preferred provider: ${constraints.preferredProvider})`
          : classification.reason,
      classification,
    };
  }

  selectBestModel(
    task: AiTaskCategory,
    budget: 'economy' | 'balanced' | 'quality' = 'balanced',
    requireStructuredOutput = false,
    constraints?: RoutingConstraints,
  ): string {
    const preferencesByTask: Record<string, string[]> = {
      research: [
        'gemini-2.5-pro',
        'claude-sonnet-4-20250514',
        'gpt-4o',
        'deepseek-chat',
        'openai/gpt-oss-120b',
      ],
      document_analysis: [
        'gemini-2.5-pro',
        'claude-sonnet-4-20250514',
        'gpt-4o',
        'deepseek-chat',
      ],
      image_understanding: ['gpt-4o', 'claude-sonnet-4-20250514', 'gemini-2.5-pro', 'gemini-2.5-flash'],
      verification: ['claude-3-5-sonnet-20241022', 'gpt-4o', 'gemini-2.5-pro', 'deepseek-chat'],
      coding: [
        'claude-sonnet-4-20250514',
        'claude-3-5-sonnet-20241022',
        'gpt-4o',
        'deepseek-chat',
        'openai/gpt-oss-120b',
      ],
      debugging: ['claude-sonnet-4-20250514', 'gpt-4o', 'deepseek-reasoner', 'gemini-2.5-pro'],
      math: ['deepseek-reasoner', 'claude-opus-4-20250514', 'gpt-4o', 'gemini-2.5-pro'],
      data_analysis: ['gemini-2.5-pro', 'gpt-4o', 'claude-sonnet-4-20250514', 'deepseek-chat'],
      creative_writing: ['claude-sonnet-4-20250514', 'gpt-4o', 'gemini-2.5-pro'],
      cinema: ['claude-sonnet-4-20250514', 'gpt-4o', 'gemini-2.5-pro'],
      reasoning: ['claude-opus-4-20250514', 'deepseek-reasoner', 'gemini-2.5-pro', 'gpt-4o'],
      summarization: [
        'gemini-2.5-flash',
        'gpt-4o-mini',
        'claude-3-5-haiku-20241022',
        'deepseek-chat',
      ],
      fast: [
        'gemini-2.0-flash',
        'gemini-2.5-flash',
        'gpt-4o-mini',
        'claude-3-5-haiku-20241022',
        'deepseek-chat',
      ],
    };

    const baseCandidates = [...(preferencesByTask[task] ?? preferencesByTask.research)];
    if (this.ollamaModel && !baseCandidates.includes(this.ollamaModel)) {
      if (constraints?.requirePrivacyIsolation || this.ollamaBaseUrl) {
        baseCandidates.unshift(this.ollamaModel);
      } else {
        baseCandidates.push(this.ollamaModel);
      }
    }

    const matchesRequirements = (caps: ModelCapabilities): boolean => {
      if (!caps.configured) return false;
      if (requireStructuredOutput && !caps.supportsStructuredOutput) return false;
      if (constraints?.requireVision && !caps.supportsVision) return false;
      if (constraints?.requireTools && caps.supportsToolCalling === false) return false;
      if (constraints?.preferredProvider && caps.provider !== constraints.preferredProvider) {
        return false;
      }
      if (constraints?.requirePrivacyIsolation && !caps.isLocalPrivacySafe) {
        return false;
      }
      return true;
    };

    let configured = baseCandidates.map((m) => this.detectCapabilities(m)).filter(matchesRequirements);

    // If strict constraints found nothing in task defaults, search full catalog
    if (configured.length === 0) {
      configured = this.getAvailableModels().filter(matchesRequirements);
    }

    // Relax only preferred/privacy hints if disableFallback is NOT enabled
    if (configured.length === 0 && !constraints?.disableFallback) {
      configured = baseCandidates
        .map((m) => this.detectCapabilities(m))
        .filter(
          (c) =>
            c.configured &&
            (!requireStructuredOutput || c.supportsStructuredOutput) &&
            (!constraints?.requireVision || c.supportsVision),
        );
    }

    const healthyConfigured = configured.filter((c) => this.isProviderHealthy(c.provider));
    const pool = healthyConfigured.length > 0 ? healthyConfigured : configured;

    if (pool.length > 0) {
      if (budget === 'economy') {
        const sortedByPrice = [...pool].sort(
          (a, b) => a.costPer1MInput + a.costPer1MOutput - (b.costPer1MInput + b.costPer1MOutput),
        );
        return sortedByPrice[0].model;
      }
      if (budget === 'balanced') {
        const balanced = pool.find((c) => c.tier === 'balanced');
        if (balanced) return balanced.model;
      }
      return pool[0].model;
    }

    // Fallback default catalog candidate if no provider keys are active
    if (constraints?.preferredProvider) {
      const preferredDefault = this.getAvailableModels().find(
        (m) => m.provider === constraints.preferredProvider,
      );
      if (preferredDefault) return preferredDefault.model;
    }
    const available = this.getAvailableModels().filter(
      (m) => m.configured && (!requireStructuredOutput || m.supportsStructuredOutput),
    );
    const anyHealthy = available.find((m) => this.isProviderHealthy(m.provider));
    return anyHealthy?.model ?? available[0]?.model ?? baseCandidates[0];
  }

  // ═══════════════════════════════════════════════════════════
  //  NON-STREAMING UNIFIED COMPLETION (WITH FALLBACK & RETRIES)
  // ═══════════════════════════════════════════════════════════

  async generateCompletion(
    userId: string,
    opts: CompletionRequestOptions,
  ): Promise<CompletionResponse> {
    const primaryModel =
      !opts.model || opts.model === 'auto'
        ? this.resolveTargetModel('auto', opts.messages, 'balanced', opts.responseFormat === 'json', {
            preferredProvider: opts.preferredProvider,
            disableFallback: opts.enableFallback === false,
          }).model
        : opts.model;
    const enableFallback = opts.enableFallback !== false;
    const candidateModels = this.buildCandidateChain(primaryModel, enableFallback, opts.preferredProvider);
    const maxRetries = opts.maxRetries ?? 1;
    const attemptedModels: string[] = [];
    let lastError: Error | null = null;

    for (const model of candidateModels) {
      const provider = this.detectProvider(model);
      if (!this.isProviderConfigured(provider)) {
        continue;
      }

      attemptedModels.push(model);

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (attempt > 0) {
          await this.sleepWithBackoff(attempt);
        }

        const start = Date.now();
        const timeoutHandle = this.createTimeoutSignal(this.DEFAULT_COMPLETION_TIMEOUT_MS);
        try {
          const raw = await this.executeSingleCompletion(model, provider, opts, timeoutHandle.signal);
          const latencyMs = Date.now() - start;
          this.recordProviderSuccess(provider, latencyMs);

          const totalTokens = raw.promptTokens + raw.completionTokens;
          const costUsd = this.calculateCost(model, raw.promptTokens, raw.completionTokens);

          await this.safeRecordUsage(
            userId,
            model,
            provider,
            raw.promptTokens,
            raw.completionTokens,
            costUsd,
          );

          let structuredOutput: Record<string, unknown> | undefined;
          if (opts.responseFormat === 'json') {
            structuredOutput = this.tryParseJsonObject(raw.content);
          }

          return {
            content: raw.content,
            model,
            provider,
            promptTokens: raw.promptTokens,
            completionTokens: raw.completionTokens,
            totalTokens,
            costUsd,
            latencyMs,
            fallbackUsed: model !== primaryModel,
            attemptedModels,
            structuredOutput,
          };
        } catch (err: any) {
          lastError = this.normalizeProviderError(provider, err);
          const isRateLimited = this.isRateLimitError(lastError);
          this.recordProviderFailure(provider, lastError.message);
          this.logger.warn(
            `Completion failed model=${model} attempt=${attempt + 1} rateLimited=${isRateLimited}: ${lastError.message}`,
          );
          if (isRateLimited && attempt < maxRetries) {
            await this.sleepWithBackoff(attempt + 1, 1000);
          }
        } finally {
          timeoutHandle.cleanup();
        }
      }
    }

    throw new ServiceUnavailableException(
      attemptedModels.length === 0
        ? enableFallback
          ? 'No AI provider keys configured for the requested model or fallback chain'
          : `Requested model ${primaryModel} is not configured and fallback is disabled`
        : `All attempted models failed [${attemptedModels.join(', ')}]: ${lastError?.message ?? 'Unknown error'}`,
    );
  }

  private async executeSingleCompletion(
    model: string,
    provider: ModelProvider,
    opts: CompletionRequestOptions,
    signal?: AbortSignal,
  ): Promise<{ content: string; promptTokens: number; completionTokens: number }> {
    const temperature = opts.temperature ?? 0.3;
    const maxTokens = opts.maxTokens ?? 4096;

    if (provider === ModelProvider.OPENAI || provider === ModelProvider.DEEPSEEK || provider === ModelProvider.CUSTOM) {
      const client =
        provider === ModelProvider.DEEPSEEK
          ? this.deepseek
          : provider === ModelProvider.CUSTOM
            ? this.gptOss
            : this.openai;
      if (!client) throw new Error(`${provider} client not configured`);

      const msgs =
        model === 'deepseek-reasoner'
          ? opts.messages.filter((m) => m.role !== 'system')
          : opts.messages;

      const completion = await client.chat.completions.create(
        {
          model,
          messages: msgs as any,
          max_tokens: maxTokens,
          temperature: model === 'deepseek-reasoner' ? undefined : temperature,
          ...(opts.responseFormat === 'json' && model !== 'deepseek-reasoner'
            ? { response_format: { type: 'json_object' } }
            : {}),
        },
        signal ? { signal } : undefined,
      );

      return {
        content: completion.choices[0]?.message?.content ?? '',
        promptTokens: completion.usage?.prompt_tokens ?? 0,
        completionTokens: completion.usage?.completion_tokens ?? 0,
      };
    }

    if (provider === ModelProvider.ANTHROPIC) {
      if (!this.anthropic) throw new Error('Anthropic client not configured');
      const formatted = this.formatAnthropicPayload(opts.messages);

      const response = await this.anthropic.messages.create(
        {
          model,
          max_tokens: maxTokens,
          temperature,
          system: formatted.system,
          messages: formatted.messages as any,
        },
        signal ? { signal } : undefined,
      );

      const textBlock = response.content.find((b) => b.type === 'text') as
        | { type: 'text'; text: string }
        | undefined;

      return {
        content: textBlock?.text ?? '',
        promptTokens: response.usage?.input_tokens ?? 0,
        completionTokens: response.usage?.output_tokens ?? 0,
      };
    }

    if (provider === ModelProvider.GOOGLE) {
      if (!this.google) throw new Error('Google AI client not configured');
      const system = opts.messages.find((m) => m.role === 'system')?.content;
      const genModel = this.google.getGenerativeModel({
        model,
        ...(system ? { systemInstruction: system } : {}),
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
          ...(opts.responseFormat === 'json' ? { responseMimeType: 'application/json' } : {}),
        },
      });

      const nonSystem = opts.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));
      const contents =
        nonSystem.length > 0
          ? nonSystem
          : [{ role: 'user', parts: [{ text: 'Respond clearly.' }] }];

      const result = await this.withAbortableTimeout(
        genModel.generateContent({ contents }),
        signal,
        'Google AI completion timed out or aborted',
      );
      const text = result.response.text();
      const promptTokens = result.response.usageMetadata?.promptTokenCount ?? 0;
      const totalTokens = result.response.usageMetadata?.totalTokenCount ?? promptTokens;

      return {
        content: text,
        promptTokens,
        completionTokens: Math.max(0, totalTokens - promptTokens),
      };
    }

    throw new Error(`Unsupported provider: ${provider}`);
  }

  // ═══════════════════════════════════════════════════════════
  //  CONVERSATION PERSISTENCE & CONTEXT ENGINEERING
  // ═══════════════════════════════════════════════════════════

  private async prepareConversationAndContext(
    dto: ChatRequestDto,
    userId: string,
  ): Promise<{
    conversationSystemPrompt?: string;
    messages: ChatMessageDto[];
    knowledgeSources: KnowledgeChatAttribution[];
    identity?: ChatIdentityContext;
  }> {
    let conversationSystemPrompt = dto.systemPrompt;
    let convLanguageOverride: string | null | undefined = dto.languageOverride;
    let knowledgeSources: KnowledgeChatAttribution[] = [];
    let knowledgeBlock = '';

    if (dto.conversationId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: dto.conversationId, userId, deletedAt: null },
        select: { id: true, title: true, systemPrompt: true, metadata: true },
      });

      if (!conversation) {
        throw new NotFoundException('Conversation not found');
      }

      if (!conversationSystemPrompt && conversation.systemPrompt) {
        conversationSystemPrompt = conversation.systemPrompt;
      }

      if (
        !convLanguageOverride &&
        conversation.metadata &&
        typeof conversation.metadata === 'object' &&
        !Array.isArray(conversation.metadata)
      ) {
        const metaLang = (conversation.metadata as Record<string, unknown>).languageOverride;
        if (typeof metaLang === 'string' && metaLang.trim()) {
          convLanguageOverride = metaLang.trim();
        }
      }

      if (dto.persistMessages !== false) {
        const lastMessage = dto.messages[dto.messages.length - 1];
        if (lastMessage && lastMessage.role.toLowerCase() === 'user' && lastMessage.content.trim()) {
          await this.prisma.message.create({
            data: {
              conversationId: conversation.id,
              role: MessageRole.USER,
              content: lastMessage.content,
            },
          });

          const isDefaultTitle =
            !conversation.title ||
            conversation.title.toLowerCase() === 'new conversation';

          const derivedTitle = isDefaultTitle
            ? lastMessage.content.trim().replace(/\s+/g, ' ').slice(0, 60)
            : undefined;

          await this.prisma.conversation.updateMany({
            where: { id: conversation.id },
            data: {
              updatedAt: new Date(),
              ...(derivedTitle ? { title: derivedTitle } : {}),
            },
          });
        }
      }
    }

    let userSystemPrompt = '';
    if (userId && userId !== 'system' && this.prisma.user?.findUnique) {
      try {
        const userRecord = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { systemPrompt: true },
        });
        userSystemPrompt = userRecord?.systemPrompt ?? '';
      } catch {
        // Optional lookup when unit test mocks omit user model
      }
    }

    const latestUserContent =
      [...dto.messages].reverse().find((m) => m.role === 'user')?.content ?? '';

    if (
      this.knowledgeService &&
      userId &&
      userId !== 'system' &&
      (dto.enableKnowledge !== false || Boolean(dto.fileIds?.length)) &&
      latestUserContent.trim().length > 0
    ) {
      try {
        const assembled = await this.knowledgeService.assembleContextForChat(
          userId,
          latestUserContent,
          {
            fileIds: dto.fileIds,
            enableKnowledge: dto.enableKnowledge !== false,
            tokenBudget: 1600,
          },
        );
        knowledgeBlock = assembled.contextBlock;
        knowledgeSources = assembled.attributions;
      } catch (err: unknown) {
        this.logger.warn(
          `Knowledge context lookup skipped: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    let identity: ChatIdentityContext | undefined;
    if (this.identityService && userId && userId !== 'system') {
      try {
        identity = await this.identityService.resolveChatIdentityContext(
          userId,
          latestUserContent,
          convLanguageOverride,
        );
      } catch {
        // Optional when mocked Prisma omits userPreference relation
      }
    }

    const baseSystem = [
      identity?.systemInstructionFragment ?? '',
      dto.messages.find((m) => m.role === 'system')?.content ?? '',
      conversationSystemPrompt ?? '',
      userSystemPrompt,
      knowledgeBlock,
    ]
      .filter((part) => part.trim().length > 0)
      .join('\n\n');

    if (!this.contextService) {
      return {
        conversationSystemPrompt: baseSystem || undefined,
        messages: dto.messages,
        knowledgeSources,
        identity,
      };
    }

    try {
      const built = await this.contextService.buildContext(
        userId,
        dto.messages,
        baseSystem,
        dto.model,
      );

      const combinedSystem = [built.systemPrompt, built.memoryContext]
        .filter((s) => s.trim().length > 0)
        .join('\n\n');

      const engineeredMessages: ChatMessageDto[] = built.conversationHistory
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'model' ? 'assistant' : m.role,
          content: m.content,
        }));

      if (combinedSystem && dto.model !== 'deepseek-reasoner' && !dto.model.startsWith('o1')) {
        engineeredMessages.unshift({ role: 'system', content: combinedSystem });
      } else if (combinedSystem && engineeredMessages.length > 0) {
        engineeredMessages[0] = {
          ...engineeredMessages[0],
          content: `${combinedSystem}\n\n${engineeredMessages[0].content}`,
        };
      }

      return {
        conversationSystemPrompt: combinedSystem || undefined,
        messages: engineeredMessages.length > 0 ? engineeredMessages : dto.messages,
        knowledgeSources,
        identity,
      };
    } catch (err: unknown) {
      this.logger.warn(
        `ContextService fallback to raw messages: ${err instanceof Error ? err.message : String(err)}`,
      );
      return {
        conversationSystemPrompt: baseSystem || undefined,
        messages: dto.messages,
        knowledgeSources,
        identity,
      };
    }
  }

  private async persistAssistantMessage(
    dto: ChatRequestDto,
    content: string,
    meta: {
      model: string;
      provider: ModelProvider;
      promptTokens: number;
      completionTokens: number;
      latencyMs: number;
      finishReason: string;
    },
  ): Promise<string | undefined> {
    if (!dto.conversationId || dto.persistMessages === false || !content.trim()) {
      return undefined;
    }

    try {
      const saved = await this.prisma.message.create({
        data: {
          conversationId: dto.conversationId,
          role: MessageRole.ASSISTANT,
          content,
          model: meta.model,
          provider: meta.provider,
          promptTokens: meta.promptTokens,
          completionTokens: meta.completionTokens,
          totalTokens: meta.promptTokens + meta.completionTokens,
          latencyMs: meta.latencyMs,
          finishReason: meta.finishReason,
        },
        select: { id: true },
      });

      await this.prisma.conversation.updateMany({
        where: { id: dto.conversationId },
        data: {
          updatedAt: new Date(),
          model: meta.model,
          provider: meta.provider,
        },
      });

      return saved.id;
    } catch {
      this.logger.warn(`Failed to persist assistant message for conversation=${dto.conversationId}`);
      return undefined;
    }
  }

  private async enforceRequestSafeguards(userId: string, dto: ChatRequestDto): Promise<void> {
    const latestUserContent =
      [...dto.messages].reverse().find((m) => m.role.toLowerCase() === 'user')?.content ?? '';

    if (this.contentSafetyService && latestUserContent) {
      this.contentSafetyService.assertInputAllowed(latestUserContent, {
        channel: 'chat',
        language: dto.languageOverride,
        userId: userId || 'anonymous',
      });
    }
    if (this.contentSafetyService && dto.systemPrompt) {
      this.contentSafetyService.assertInputAllowed(dto.systemPrompt, {
        channel: 'chat',
        language: dto.languageOverride,
        userId: userId || 'anonymous',
      });
    }

    if (this.securityService && latestUserContent) {
      const scan = this.securityService.detectPromptInjection(latestUserContent);
      const sysScan = dto.systemPrompt
        ? this.securityService.detectPromptInjection(dto.systemPrompt)
        : { isSuspicious: false, riskScore: 0, matchedPatterns: [] };

      const maxScore = Math.max(scan.riskScore, sysScan.riskScore);
      if (maxScore >= 70) {
        await this.securityService
          .logAuditEvent(userId || 'anonymous', 'CHAT_PROMPT_BLOCKED', 'ai_chat', 'BLOCKED', {
            riskScore: maxScore,
            patterns: [...scan.matchedPatterns, ...sysScan.matchedPatterns],
          })
          .catch(() => undefined);
        throw new BadRequestException(
          'Request rejected by safety policy: critical instruction-override or secret-exfiltration pattern detected',
        );
      }
    }

    if (!userId || userId === 'system') return;

    let tier: 'FREE' | 'PREMIUM' | 'PRO' | 'BYOK' | 'TEAM' | 'ENTERPRISE' = 'FREE';
    let monthlyTokenBudget = 100_000;

    if (this.subscriptionsService) {
      try {
        const effective = await this.subscriptionsService.getEffectiveSubscription(userId);
        tier = effective.tier;
        monthlyTokenBudget = effective.monthlyTokenBudget;
      } catch {
        // Fallback cleanly when mocked Prisma lacks subscription relation
      }
    } else if (this.prisma.user?.findUnique) {
      try {
        const userRecord = await this.prisma.user.findUnique({
          where: { id: userId },
          select: {
            subscription: {
              select: { tier: true, monthlyTokenBudget: true },
            },
          },
        });
        if (userRecord?.subscription?.tier) {
          tier = userRecord.subscription.tier as typeof tier;
        }
        if (userRecord?.subscription?.monthlyTokenBudget !== undefined) {
          monthlyTokenBudget = Number(userRecord.subscription.monthlyTokenBudget);
        }
      } catch {
        // Optional when mocked Prisma omits subscription relation
      }
    }

    if (this.rateLimiter) {
      try {
        const rl = await this.rateLimiter.checkRateLimit(userId, tier);
        if (!rl.allowed) {
          throw new HttpException(
            `Rate limit exceeded for tier ${tier}. Try again in ${Math.max(1, Math.ceil(rl.resetInMs / 1000))}s.`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      } catch (err) {
        if (err instanceof HttpException) throw err;
        // Fail open when Redis is unreachable locally
      }
    }

    if (this.prisma.usageRecord && typeof (this.prisma.usageRecord as { aggregate?: unknown }).aggregate === 'function') {
      try {
        const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
        const agg = await (
          this.prisma.usageRecord as unknown as {
            aggregate: (args: unknown) => Promise<{ _sum?: { totalTokens?: number | null } }>;
          }
        ).aggregate({
          where: { userId, createdAt: { gte: monthStart } },
          _sum: { totalTokens: true },
        });
        const usedTokens = agg?._sum?.totalTokens ?? 0;
        if (monthlyTokenBudget > 0 && usedTokens >= monthlyTokenBudget) {
          throw new HttpException(
            `Monthly token quota (${monthlyTokenBudget.toLocaleString()}) reached for tier ${tier}`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      } catch (err) {
        if (err instanceof HttpException) throw err;
      }
    }
  }

  async completeChat(dto: ChatRequestDto, userId: string) {
    await this.enforceRequestSafeguards(userId, dto);
    const start = Date.now();
    const constraints: RoutingConstraints = {
      preferredProvider: dto.preferredProvider,
      disableFallback: dto.disableFallback,
      requireVision: dto.requireVision,
      requireTools: dto.requireTools,
      requirePrivacyIsolation: dto.requirePrivacyIsolation,
      hasDocumentContext: Boolean(dto.fileIds?.length),
    };
    const resolved = this.resolveTargetModel(
      dto.model,
      dto.messages,
      dto.budget ?? 'balanced',
      dto.responseFormat === 'json',
      constraints,
    );
    const effectiveDto: ChatRequestDto = { ...dto, model: resolved.model };
    const prepared = await this.prepareConversationAndContext(effectiveDto, userId);

    const completion = await this.generateCompletion(userId, {
      model: resolved.model,
      messages: prepared.messages,
      maxTokens: effectiveDto.maxTokens,
      temperature: effectiveDto.temperature,
      responseFormat: effectiveDto.responseFormat,
      enableFallback: !dto.disableFallback,
      preferredProvider: dto.preferredProvider,
    });

    if (this.contentSafetyService) {
      const outCheck = this.contentSafetyService.moderateOutput(completion.content, {
        channel: 'chat',
        language: prepared.identity?.language,
        userId,
      });
      if (!outCheck.allowed && outCheck.refusalMessage) {
        completion.content = outCheck.refusalMessage;
      }
    }

    const messageId = await this.persistAssistantMessage(effectiveDto, completion.content, {
      model: completion.model,
      provider: completion.provider,
      promptTokens: completion.promptTokens,
      completionTokens: completion.completionTokens,
      latencyMs: Date.now() - start,
      finishReason: 'stop',
    });

    return {
      ...completion,
      ...(prepared.identity
        ? {
            identity: {
              assistantName: prepared.identity.assistantName,
              voiceGender: prepared.identity.voiceGender,
              language: prepared.identity.language,
              direction: prepared.identity.direction,
            },
          }
        : {}),
      routingInfo: {
        selectedModel: completion.model,
        selectedProvider: completion.provider.toLowerCase(),
        routingReason: resolved.routingReason,
        fallbackUsed: completion.fallbackUsed,
        fallbackDisabled: resolved.fallbackDisabled,
        isAuto: resolved.isAuto,
        ...(resolved.classification
          ? { intent: resolved.classification.task, confidence: resolved.classification.confidence }
          : {}),
      },
      knowledgeSources: prepared.knowledgeSources,
      ...(resolved.isAuto && resolved.classification ? { routing: resolved.classification } : {}),
      conversationId: dto.conversationId,
      messageId,
    };
  }

  // ═══════════════════════════════════════════════════════════
  //  STREAMING CHAT WITH PROVIDER FALLBACK
  // ═══════════════════════════════════════════════════════════

  async streamChat(
    dto: ChatRequestDto,
    res: Response,
    userId: string,
    req?: Request,
  ): Promise<void> {
    await this.enforceRequestSafeguards(userId, dto);
    const constraints: RoutingConstraints = {
      preferredProvider: dto.preferredProvider,
      disableFallback: dto.disableFallback,
      requireVision: dto.requireVision,
      requireTools: dto.requireTools,
      requirePrivacyIsolation: dto.requirePrivacyIsolation,
      hasDocumentContext: Boolean(dto.fileIds?.length),
    };
    const resolved = this.resolveTargetModel(
      dto.model,
      dto.messages,
      dto.budget ?? 'balanced',
      dto.responseFormat === 'json',
      constraints,
    );
    const effectiveRequestDto: ChatRequestDto = { ...dto, model: resolved.model };
    const prepared = await this.prepareConversationAndContext(effectiveRequestDto, userId);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    if (
      (resolved.isAuto && resolved.classification) ||
      resolved.fallbackDisabled ||
      dto.preferredProvider ||
      prepared.knowledgeSources.length > 0 ||
      Boolean(prepared.identity)
    ) {
      this.sendSSE(res, {
        type: 'routing',
        model: resolved.model,
        provider: this.detectProvider(resolved.model).toLowerCase(),
        intent: resolved.classification?.task,
        routingReason: resolved.routingReason,
        fallbackDisabled: resolved.fallbackDisabled,
        ...(prepared.identity
          ? {
              assistantName: prepared.identity.assistantName,
              language: prepared.identity.language,
              direction: prepared.identity.direction,
            }
          : {}),
        ...(prepared.knowledgeSources.length > 0
          ? { knowledgeSources: prepared.knowledgeSources }
          : {}),
      });
    }

    const abortController = new AbortController();
    const handleClientClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    req?.on('aborted', handleClientClose);
    res.on('close', handleClientClose);

    const chain = this.buildCandidateChain(resolved.model, !dto.disableFallback, dto.preferredProvider);
    let lastError: Error | null = null;

    try {
      for (const candidateModel of chain) {
        if (abortController.signal.aborted) {
          break;
        }

        const provider = this.detectProvider(candidateModel);
        if (!this.isProviderConfigured(provider)) continue;

        if (candidateModel !== resolved.model) {
          this.sendSSE(res, {
            type: 'fallback',
            model: candidateModel,
            provider: provider.toLowerCase(),
            fallbackFrom: resolved.model,
          });
        }

        this.logger.log(`Streaming: model=${candidateModel} provider=${provider} user=${userId}`);
        const startedAt = Date.now();
        const timeoutHandle = this.createTimeoutSignal(
          this.DEFAULT_STREAM_TIMEOUT_MS,
          abortController.signal,
        );

        try {
          const effectiveDto: ChatRequestDto = {
            ...effectiveRequestDto,
            model: candidateModel,
            messages: prepared.messages,
          };

          let result: {
            content: string;
            promptTokens: number;
            completionTokens: number;
            costUsd: number;
            aborted: boolean;
          };

          switch (provider) {
            case ModelProvider.OPENAI:
              result = await this.streamOpenAICompatible(
                this.openai!,
                effectiveDto,
                res,
                userId,
                ModelProvider.OPENAI,
                timeoutHandle.signal,
              );
              break;
            case ModelProvider.DEEPSEEK:
              result = await this.streamOpenAICompatible(
                this.deepseek!,
                effectiveDto,
                res,
                userId,
                ModelProvider.DEEPSEEK,
                timeoutHandle.signal,
              );
              break;
            case ModelProvider.CUSTOM:
              result = await this.streamOpenAICompatible(
                this.gptOss!,
                effectiveDto,
                res,
                userId,
                ModelProvider.CUSTOM,
                timeoutHandle.signal,
              );
              break;
            case ModelProvider.ANTHROPIC:
              result = await this.streamAnthropic(
                effectiveDto,
                res,
                userId,
                timeoutHandle.signal,
              );
              break;
            case ModelProvider.GOOGLE:
              result = await this.streamGoogle(
                effectiveDto,
                res,
                userId,
                timeoutHandle.signal,
              );
              break;
            default:
              continue;
          }

          const latencyMs = Date.now() - startedAt;
          if (!result.aborted) {
            this.recordProviderSuccess(provider, latencyMs);
          }

          let finalStreamContent = result.content;
          if (this.contentSafetyService && finalStreamContent) {
            const outCheck = this.contentSafetyService.moderateOutput(finalStreamContent, {
              channel: 'chat',
              language: prepared.identity?.language,
              userId,
            });
            if (!outCheck.allowed && outCheck.refusalMessage) {
              finalStreamContent = outCheck.refusalMessage;
              if (!res.writableEnded) {
                this.sendSSE(res, {
                  type: 'error',
                  error: outCheck.refusalMessage,
                });
              }
            }
          }

          const messageId = await this.persistAssistantMessage(effectiveRequestDto, finalStreamContent, {
            model: candidateModel,
            provider,
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
            latencyMs,
            finishReason: result.aborted ? 'cancelled' : 'stop',
          });

          if (!result.aborted && !res.writableEnded) {
            this.sendSSE(res, {
              type: 'done',
              model: candidateModel,
              provider: provider.toLowerCase(),
              conversationId: dto.conversationId,
              messageId,
              latencyMs,
              fallbackUsed: candidateModel !== resolved.model,
              fallbackDisabled: resolved.fallbackDisabled,
              routingReason: resolved.routingReason,
              ...(prepared.identity
                ? {
                    assistantName: prepared.identity.assistantName,
                    language: prepared.identity.language,
                    direction: prepared.identity.direction,
                  }
                : {}),
              ...(prepared.knowledgeSources.length > 0
                ? { knowledgeSources: prepared.knowledgeSources }
                : {}),
              ...(resolved.isAuto && resolved.classification
                ? {
                    intent: resolved.classification.task,
                  }
                : {}),
              usage: {
                promptTokens: result.promptTokens,
                completionTokens: result.completionTokens,
                totalTokens: result.promptTokens + result.completionTokens,
                costUsd: result.costUsd,
              },
            });
            res.end();
          } else if (!res.writableEnded) {
            res.end();
          }
          return;
        } catch (err: any) {
          if (abortController.signal.aborted) {
            if (!res.writableEnded) res.end();
            return;
          }
          lastError = this.normalizeProviderError(provider, err);
          this.recordProviderFailure(provider, lastError.message);
          this.logger.warn(`Streaming failed on ${candidateModel}, trying fallback: ${lastError.message}`);
        } finally {
          timeoutHandle.cleanup();
        }
      }

      if (!abortController.signal.aborted && !res.writableEnded) {
        this.sendSSE(res, {
          type: 'error',
          error:
            lastError?.message ??
            (resolved.fallbackDisabled
              ? `Requested model ${resolved.model} is not configured and fallback is disabled`
              : 'No configured AI provider available for streaming'),
        });
        res.end();
      }
    } finally {
      req?.off('aborted', handleClientClose);
      res.off('close', handleClientClose);
    }
  }

  private async streamOpenAICompatible(
    client: OpenAI,
    dto: ChatRequestDto,
    res: Response,
    userId: string,
    provider: ModelProvider,
    signal?: AbortSignal,
  ): Promise<{
    content: string;
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
    aborted: boolean;
  }> {
    const messages =
      dto.model === 'deepseek-reasoner'
        ? dto.messages.filter((m) => m.role !== 'system')
        : dto.messages;

    const stream = await client.chat.completions.create(
      {
        model: dto.model,
        messages: messages as any,
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: dto.maxTokens ?? 4096,
        temperature: dto.model === 'deepseek-reasoner' ? undefined : (dto.temperature ?? 0.7),
      },
      { signal },
    );

    let fullContent = '';
    let promptTokens = 0;
    let completionTokens = 0;

    for await (const chunk of stream) {
      if (signal?.aborted || res.writableEnded) break;
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        fullContent += delta;
        this.sendSSE(res, { type: 'token', content: delta });
      }
      if (chunk.usage) {
        promptTokens = chunk.usage.prompt_tokens;
        completionTokens = chunk.usage.completion_tokens;
      }
    }

    if (promptTokens === 0) {
      const promptChars = messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0);
      promptTokens = Math.max(1, Math.ceil(promptChars / 4));
    }
    if (completionTokens === 0 && fullContent.length > 0) {
      completionTokens = Math.max(1, Math.ceil(fullContent.length / 4));
    }

    const costUsd = this.calculateCost(dto.model, promptTokens, completionTokens);
    await this.safeRecordUsage(userId, dto.model, provider, promptTokens, completionTokens, costUsd);

    return {
      content: fullContent,
      promptTokens,
      completionTokens,
      costUsd,
      aborted: Boolean(signal?.aborted),
    };
  }

  private async streamAnthropic(
    dto: ChatRequestDto,
    res: Response,
    userId: string,
    signal?: AbortSignal,
  ): Promise<{
    content: string;
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
    aborted: boolean;
  }> {
    if (!this.anthropic) throw new Error('Anthropic client not configured');
    const formatted = this.formatAnthropicPayload(dto.messages);
    const stream = this.anthropic.messages.stream(
      {
        model: dto.model,
        max_tokens: dto.maxTokens ?? 4096,
        messages: formatted.messages as any,
        system: formatted.system,
      },
      { signal },
    );

    let fullContent = '';
    for await (const event of stream) {
      if (signal?.aborted || res.writableEnded) break;
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        fullContent += event.delta.text;
        this.sendSSE(res, { type: 'token', content: event.delta.text });
      }
    }

    if (signal?.aborted) {
      return { content: fullContent, promptTokens: 0, completionTokens: 0, costUsd: 0, aborted: true };
    }

    const finalMsg = await stream.finalMessage();
    let promptTokens = finalMsg.usage?.input_tokens ?? 0;
    let completionTokens = finalMsg.usage?.output_tokens ?? 0;
    if (promptTokens === 0) {
      const promptChars = dto.messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0);
      promptTokens = Math.max(1, Math.ceil(promptChars / 4));
    }
    if (completionTokens === 0 && fullContent.length > 0) {
      completionTokens = Math.max(1, Math.ceil(fullContent.length / 4));
    }
    const costUsd = this.calculateCost(dto.model, promptTokens, completionTokens);
    await this.safeRecordUsage(userId, dto.model, ModelProvider.ANTHROPIC, promptTokens, completionTokens, costUsd);

    return {
      content: fullContent,
      promptTokens,
      completionTokens,
      costUsd,
      aborted: false,
    };
  }

  private async streamGoogle(
    dto: ChatRequestDto,
    res: Response,
    userId: string,
    signal?: AbortSignal,
  ): Promise<{
    content: string;
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
    aborted: boolean;
  }> {
    if (!this.google) throw new Error('Google AI client not configured');
    const systemInstruction = dto.messages.find((m) => m.role === 'system')?.content;
    const genModel = this.google.getGenerativeModel({
      model: dto.model,
      ...(systemInstruction ? { systemInstruction } : {}),
    });
    const contents = dto.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
        parts: [{ text: m.content as string }],
      }));

    const result = await genModel.generateContentStream({ contents });

    let fullContent = '';
    for await (const chunk of result.stream) {
      if (signal?.aborted || res.writableEnded) break;
      const text = chunk.text();
      if (text) {
        fullContent += text;
        this.sendSSE(res, { type: 'token', content: text });
      }
    }

    if (signal?.aborted) {
      return { content: fullContent, promptTokens: 0, completionTokens: 0, costUsd: 0, aborted: true };
    }

    const finalResult = await result.response;
    const totalTokens = finalResult.usageMetadata?.totalTokenCount ?? 0;
    let promptTokens = finalResult.usageMetadata?.promptTokenCount ?? 0;
    let completionTokens = Math.max(0, totalTokens - promptTokens);
    if (promptTokens === 0) {
      const promptChars = dto.messages.reduce((sum, m) => sum + (m.content?.length ?? 0), 0);
      promptTokens = Math.max(1, Math.ceil(promptChars / 4));
    }
    if (completionTokens === 0 && fullContent.length > 0) {
      completionTokens = Math.max(1, Math.ceil(fullContent.length / 4));
    }
    const costUsd = this.calculateCost(dto.model, promptTokens, completionTokens);
    await this.safeRecordUsage(userId, dto.model, ModelProvider.GOOGLE, promptTokens, completionTokens, costUsd);

    return {
      content: fullContent,
      promptTokens,
      completionTokens,
      costUsd,
      aborted: false,
    };
  }

  // ═══════════════════════════════════════════════════════════
  //  HELPERS
  // ═══════════════════════════════════════════════════════════

  private sendSSE(res: Response, data: StreamChunk): void {
    if (res.writableEnded) return;
    res.write(`data: ${JSON.stringify(data)}\n\n`);
    const flushable = res as Response & { flush?: () => void };
    if (typeof flushable.flush === 'function') {
      flushable.flush();
    }
  }

  detectProvider(model: string): ModelProvider {
    if (
      model === this.ollamaModel ||
      model.includes('gpt-oss') ||
      model.startsWith('ollama/') ||
      model.startsWith('llama') ||
      model.startsWith('qwen') ||
      model.startsWith('mistral') ||
      model.startsWith('phi') ||
      model.startsWith('meta-llama/') ||
      model.startsWith('mistralai/')
    ) {
      return ModelProvider.CUSTOM;
    }
    if (model.startsWith('gpt-') || model.startsWith('o1') || model.startsWith('o3')) return ModelProvider.OPENAI;
    if (model.startsWith('claude-')) return ModelProvider.ANTHROPIC;
    if (model.startsWith('gemini-')) return ModelProvider.GOOGLE;
    if (model.startsWith('deepseek-')) return ModelProvider.DEEPSEEK;
    return ModelProvider.OPENAI;
  }

  buildCandidateChain(
    primaryModel: string,
    enableFallback = true,
    preferredProvider?: ModelProvider,
  ): string[] {
    const chain = [primaryModel];
    if (!enableFallback) return chain;
    const fallbacks = FALLBACK_CHAINS[primaryModel] ?? ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-pro', 'deepseek-chat'];
    for (const fb of fallbacks) {
      if (!chain.includes(fb)) chain.push(fb);
    }
    const scoped = preferredProvider
      ? [
          ...chain.filter((m) => this.detectProvider(m) === preferredProvider),
          ...chain.filter((m) => this.detectProvider(m) !== preferredProvider),
        ]
      : chain;
    const healthy = scoped.filter((m) => this.isProviderHealthy(this.detectProvider(m)));
    const degraded = scoped.filter((m) => !this.isProviderHealthy(this.detectProvider(m)));
    return [...healthy, ...degraded];
  }

  private createTimeoutSignal(
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): { signal: AbortSignal; cleanup: () => void } {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error(`Upstream provider request timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    const onExternalAbort = () => controller.abort(externalSignal?.reason);
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        controller.abort(externalSignal.reason);
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    return {
      signal: controller.signal,
      cleanup: () => {
        clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onExternalAbort);
      },
    };
  }

  private async withAbortableTimeout<T>(
    promise: Promise<T>,
    signal?: AbortSignal,
    timeoutMessage = 'Upstream provider request timed out',
  ): Promise<T> {
    if (!signal) return promise;
    if (signal.aborted) {
      throw signal.reason instanceof Error ? signal.reason : new Error(timeoutMessage);
    }
    return Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        signal.addEventListener(
          'abort',
          () => reject(signal.reason instanceof Error ? signal.reason : new Error(timeoutMessage)),
          { once: true },
        );
      }),
    ]);
  }

  calculateCost(model: string, promptTokens: number, completionTokens: number): number {
    const entry = MODEL_CATALOG.find((m) => m.model === model);
    const inputRate = entry?.costPer1MInput ?? 1;
    const outputRate = entry?.costPer1MOutput ?? 3;
    return Number(((promptTokens * inputRate + completionTokens * outputRate) / 1_000_000).toFixed(8));
  }

  private formatAnthropicPayload(
    messages: { role: string; content: string }[],
  ): { system?: string; messages: { role: 'user' | 'assistant'; content: string }[] } {
    const systems = messages
      .filter((m) => m.role === 'system' && m.content?.trim())
      .map((m) => m.content.trim());
    const alternating: { role: 'user' | 'assistant'; content: string }[] = [];

    for (const msg of messages) {
      if (msg.role === 'system') continue;
      const role: 'user' | 'assistant' = msg.role === 'assistant' || msg.role === 'model' ? 'assistant' : 'user';
      const content = msg.content ?? '';
      const last = alternating[alternating.length - 1];
      if (last && last.role === role) {
        last.content = `${last.content}\n\n${content}`.trim();
      } else {
        alternating.push({ role, content });
      }
    }

    if (alternating.length === 0) {
      alternating.push({ role: 'user', content: 'Respond cleanly.' });
    } else if (alternating[0].role !== 'user') {
      alternating.unshift({ role: 'user', content: 'Continue based on context.' });
    }

    return {
      system: systems.length > 0 ? systems.join('\n\n') : undefined,
      messages: alternating,
    };
  }

  private normalizeProviderError(provider: ModelProvider, err: unknown): Error {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const sanitized = rawMsg
      .replace(/sk-(?:ant-)?[A-Za-z0-9_-]{12,}/g, '[REDACTED_KEY]')
      .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
    return new Error(`[${provider}] ${sanitized}`);
  }

  private isRateLimitError(err: Error): boolean {
    const msg = err.message.toLowerCase();
    return msg.includes('429') || msg.includes('rate limit') || msg.includes('quota') || msg.includes('too many requests');
  }

  private async sleepWithBackoff(attempt: number, baseMs = 300): Promise<void> {
    const delay = Math.min(3000, baseMs * Math.pow(2, attempt)) + Math.floor(Math.random() * 150);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  private tryParseJsonObject(raw: string): Record<string, unknown> | undefined {
    const candidates: string[] = [];
    const trimmed = raw.trim();
    if (trimmed) candidates.push(trimmed);

    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fencedMatch?.[1]) {
      candidates.push(fencedMatch[1].trim());
    }

    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
    }

    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Try next repair candidate
      }
    }
    return undefined;
  }

  private async safeRecordUsage(
    userId: string,
    model: string,
    provider: ModelProvider,
    promptTokens: number,
    completionTokens: number,
    costUsd: number,
  ): Promise<void> {
    if (!userId || userId === 'system') return;
    try {
      await this.prisma.usageRecord.create({
        data: {
          userId,
          provider,
          model,
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          costUsd,
        },
      });
    } catch {
      this.logger.warn(`Failed to record usage telemetry for user=${userId}`);
    }
  }
}
