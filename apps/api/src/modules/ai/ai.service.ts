// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Multi-Model AI Intelligence Service
// ───────────────────────────────────────────────────────────
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ChatRequestDto } from './dto/chat-request.dto';
import { ModelProvider } from '@prisma/client';

export interface StreamChunk {
  type: 'token' | 'done' | 'error' | 'usage' | 'fallback';
  content?: string;
  model?: string;
  provider?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number;
  };
  fallbackFrom?: string;
  error?: string;
}

export interface ModelCapabilities {
  model: string;
  provider: ModelProvider;
  configured: boolean;
  supportsStreaming: boolean;
  supportsStructuredOutput: boolean;
  supportsSystemPrompt: boolean;
  supportsVision: boolean;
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

  private openai: OpenAI | null = null;
  private anthropic: Anthropic | null = null;
  private google: GoogleGenerativeAI | null = null;
  private deepseek: OpenAI | null = null;
  private gptOss: OpenAI | null = null;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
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
      this.gptOss = new OpenAI({
        apiKey: compatKey || 'local-deployment',
        baseURL: compatBaseUrl,
      });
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
    const found = MODEL_CATALOG.find((m) => m.model === model);
    if (found) {
      return {
        ...found,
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
      contextWindow: 64000,
      costPer1MInput: 1.0,
      costPer1MOutput: 3.0,
      tier: 'balanced',
    };
  }

  getAvailableModels(): ModelCapabilities[] {
    return MODEL_CATALOG.map((m) => ({
      ...m,
      configured: this.isProviderConfigured(m.provider),
    }));
  }

  getConfiguredProviders(): { provider: ModelProvider; configured: boolean }[] {
    return [
      ModelProvider.OPENAI,
      ModelProvider.ANTHROPIC,
      ModelProvider.GOOGLE,
      ModelProvider.DEEPSEEK,
      ModelProvider.CUSTOM,
    ].map((provider) => ({
      provider,
      configured: this.isProviderConfigured(provider),
    }));
  }

  selectBestModel(
    task: 'research' | 'verification' | 'coding' | 'reasoning' | 'summarization' | 'fast',
    budget: 'economy' | 'balanced' | 'quality' = 'balanced',
    requireStructuredOutput = false,
  ): string {
    const preferencesByTask: Record<string, string[]> = {
      research: [
        'gemini-2.5-pro',
        'claude-sonnet-4-20250514',
        'gpt-4o',
        'deepseek-chat',
        'openai/gpt-oss-120b',
      ],
      verification: [
        'claude-3-5-sonnet-20241022',
        'gpt-4o',
        'gemini-2.5-pro',
        'deepseek-chat',
      ],
      coding: [
        'claude-sonnet-4-20250514',
        'claude-3-5-sonnet-20241022',
        'gpt-4o',
        'deepseek-chat',
        'openai/gpt-oss-120b',
      ],
      reasoning: [
        'claude-opus-4-20250514',
        'deepseek-reasoner',
        'gemini-2.5-pro',
        'gpt-4o',
      ],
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

    const candidates = preferencesByTask[task] ?? preferencesByTask.research;
    const configured = candidates
      .map((m) => this.detectCapabilities(m))
      .filter((c) => c.configured && (!requireStructuredOutput || c.supportsStructuredOutput));

    if (configured.length > 0) {
      if (budget === 'economy') {
        const sortedByPrice = [...configured].sort(
          (a, b) => a.costPer1MInput + a.costPer1MOutput - (b.costPer1MInput + b.costPer1MOutput),
        );
        return sortedByPrice[0].model;
      }
      if (budget === 'balanced') {
        const balanced = configured.find((c) => c.tier === 'balanced');
        if (balanced) return balanced.model;
      }
      return configured[0].model;
    }

    // Any configured model fallback if task-preferred providers aren't set
    const anyConfigured = this.getAvailableModels().find(
      (m) => m.configured && (!requireStructuredOutput || m.supportsStructuredOutput),
    );
    return anyConfigured?.model ?? candidates[0];
  }

  // ═══════════════════════════════════════════════════════════
  //  NON-STREAMING UNIFIED COMPLETION (WITH FALLBACK & RETRIES)
  // ═══════════════════════════════════════════════════════════

  async generateCompletion(
    userId: string,
    opts: CompletionRequestOptions,
  ): Promise<CompletionResponse> {
    const primaryModel = opts.model ?? this.selectBestModel('research');
    const candidateModels = this.buildCandidateChain(primaryModel, opts.enableFallback !== false);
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
        try {
          const raw = await this.executeSingleCompletion(model, provider, opts);
          const latencyMs = Date.now() - start;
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
          lastError = err instanceof Error ? err : new Error(String(err));
          const isRateLimited = this.isRateLimitError(lastError);
          this.logger.warn(
            `Completion failed model=${model} attempt=${attempt + 1} rateLimited=${isRateLimited}: ${lastError.message}`,
          );
          if (isRateLimited && attempt < maxRetries) {
            await this.sleepWithBackoff(attempt + 1, 1000);
          }
        }
      }
    }

    throw new ServiceUnavailableException(
      attemptedModels.length === 0
        ? 'No AI provider keys configured for the requested model or fallback chain'
        : `All attempted models failed [${attemptedModels.join(', ')}]: ${lastError?.message ?? 'Unknown error'}`,
    );
  }

  private async executeSingleCompletion(
    model: string,
    provider: ModelProvider,
    opts: CompletionRequestOptions,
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

      const completion = await client.chat.completions.create({
        model,
        messages: msgs as any,
        max_tokens: maxTokens,
        temperature: model === 'deepseek-reasoner' ? undefined : temperature,
        ...(opts.responseFormat === 'json' && model !== 'deepseek-reasoner'
          ? { response_format: { type: 'json_object' } }
          : {}),
      });

      return {
        content: completion.choices[0]?.message?.content ?? '',
        promptTokens: completion.usage?.prompt_tokens ?? 0,
        completionTokens: completion.usage?.completion_tokens ?? 0,
      };
    }

    if (provider === ModelProvider.ANTHROPIC) {
      if (!this.anthropic) throw new Error('Anthropic client not configured');
      const system = opts.messages.find((m) => m.role === 'system')?.content;
      const messages = opts.messages.filter((m) => m.role !== 'system');

      const response = await this.anthropic.messages.create({
        model,
        max_tokens: maxTokens,
        temperature,
        system,
        messages: (messages.length > 0 ? messages : [{ role: 'user', content: 'Respond cleanly.' }]) as any,
      });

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

      const contents = opts.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));

      const result = await genModel.generateContent({ contents });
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
  //  STREAMING CHAT WITH PROVIDER FALLBACK
  // ═══════════════════════════════════════════════════════════

  async streamChat(dto: ChatRequestDto, res: Response, userId: string): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    const chain = this.buildCandidateChain(dto.model, true);
    let lastError: Error | null = null;

    for (const candidateModel of chain) {
      const provider = this.detectProvider(candidateModel);
      if (!this.isProviderConfigured(provider)) continue;

      if (candidateModel !== dto.model) {
        this.sendSSE(res, {
          type: 'fallback',
          model: candidateModel,
          provider: provider.toLowerCase(),
          fallbackFrom: dto.model,
        });
      }

      this.logger.log(`Streaming: model=${candidateModel} provider=${provider} user=${userId}`);

      try {
        const effectiveDto = { ...dto, model: candidateModel };
        switch (provider) {
          case ModelProvider.OPENAI:
            await this.streamOpenAICompatible(this.openai!, effectiveDto, res, userId, ModelProvider.OPENAI);
            return;
          case ModelProvider.DEEPSEEK:
            await this.streamOpenAICompatible(this.deepseek!, effectiveDto, res, userId, ModelProvider.DEEPSEEK);
            return;
          case ModelProvider.CUSTOM:
            await this.streamOpenAICompatible(this.gptOss!, effectiveDto, res, userId, ModelProvider.CUSTOM);
            return;
          case ModelProvider.ANTHROPIC:
            await this.streamAnthropic(effectiveDto, res, userId);
            return;
          case ModelProvider.GOOGLE:
            await this.streamGoogle(effectiveDto, res, userId);
            return;
        }
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
        this.logger.warn(`Streaming failed on ${candidateModel}, trying fallback: ${lastError.message}`);
      }
    }

    this.sendSSE(res, {
      type: 'error',
      error: lastError?.message ?? 'No configured AI provider available for streaming',
    });
    res.end();
  }

  private async streamOpenAICompatible(
    client: OpenAI,
    dto: ChatRequestDto,
    res: Response,
    userId: string,
    provider: ModelProvider,
  ): Promise<void> {
    const messages =
      dto.model === 'deepseek-reasoner'
        ? dto.messages.filter((m) => m.role !== 'system')
        : dto.messages;

    const stream = await client.chat.completions.create({
      model: dto.model,
      messages: messages as any,
      stream: true,
      max_tokens: dto.maxTokens ?? 4096,
      temperature: dto.model === 'deepseek-reasoner' ? undefined : (dto.temperature ?? 0.7),
    });

    let promptTokens = 0;
    let completionTokens = 0;

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        this.sendSSE(res, { type: 'token', content: delta });
        completionTokens++;
      }
      if (chunk.usage) {
        promptTokens = chunk.usage.prompt_tokens;
        completionTokens = chunk.usage.completion_tokens;
      }
    }

    const costUsd = this.calculateCost(dto.model, promptTokens, completionTokens);
    await this.safeRecordUsage(userId, dto.model, provider, promptTokens, completionTokens, costUsd);

    this.sendSSE(res, {
      type: 'done',
      model: dto.model,
      provider: provider.toLowerCase(),
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, costUsd },
    });
    res.end();
  }

  private async streamAnthropic(dto: ChatRequestDto, res: Response, userId: string): Promise<void> {
    if (!this.anthropic) throw new Error('Anthropic client not configured');
    const stream = this.anthropic.messages.stream({
      model: dto.model,
      max_tokens: dto.maxTokens ?? 4096,
      messages: dto.messages.filter((m) => m.role !== 'system') as any,
      system: dto.messages.find((m) => m.role === 'system')?.content as string | undefined,
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        this.sendSSE(res, { type: 'token', content: event.delta.text });
      }
    }

    const finalMsg = await stream.finalMessage();
    const { input_tokens: promptTokens, output_tokens: completionTokens } = finalMsg.usage;
    const costUsd = this.calculateCost(dto.model, promptTokens, completionTokens);
    await this.safeRecordUsage(userId, dto.model, ModelProvider.ANTHROPIC, promptTokens, completionTokens, costUsd);

    this.sendSSE(res, {
      type: 'done',
      model: dto.model,
      provider: 'anthropic',
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, costUsd },
    });
    res.end();
  }

  private async streamGoogle(dto: ChatRequestDto, res: Response, userId: string): Promise<void> {
    if (!this.google) throw new Error('Google AI client not configured');
    const genModel = this.google.getGenerativeModel({ model: dto.model });
    const contents = dto.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content as string }],
      }));

    const result = await genModel.generateContentStream({ contents });

    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) this.sendSSE(res, { type: 'token', content: text });
    }

    const finalResult = await result.response;
    const totalTokens = finalResult.usageMetadata?.totalTokenCount ?? 0;
    const promptTokens = finalResult.usageMetadata?.promptTokenCount ?? 0;
    const completionTokens = Math.max(0, totalTokens - promptTokens);
    const costUsd = this.calculateCost(dto.model, promptTokens, completionTokens);
    await this.safeRecordUsage(userId, dto.model, ModelProvider.GOOGLE, promptTokens, completionTokens, costUsd);

    this.sendSSE(res, {
      type: 'done',
      model: dto.model,
      provider: 'google',
      usage: { promptTokens, completionTokens, totalTokens, costUsd },
    });
    res.end();
  }

  // ═══════════════════════════════════════════════════════════
  //  HELPERS
  // ═══════════════════════════════════════════════════════════

  private sendSSE(res: Response, data: StreamChunk): void {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  }

  detectProvider(model: string): ModelProvider {
    if (model.includes('gpt-oss') || model.startsWith('meta-llama/') || model.startsWith('mistralai/')) {
      return ModelProvider.CUSTOM;
    }
    if (model.startsWith('gpt-') || model.startsWith('o1') || model.startsWith('o3')) return ModelProvider.OPENAI;
    if (model.startsWith('claude-')) return ModelProvider.ANTHROPIC;
    if (model.startsWith('gemini-')) return ModelProvider.GOOGLE;
    if (model.startsWith('deepseek-')) return ModelProvider.DEEPSEEK;
    return ModelProvider.OPENAI;
  }

  buildCandidateChain(primaryModel: string, enableFallback = true): string[] {
    const chain = [primaryModel];
    if (!enableFallback) return chain;
    const fallbacks = FALLBACK_CHAINS[primaryModel] ?? ['gpt-4o', 'claude-3-5-sonnet-20241022', 'gemini-2.5-pro', 'deepseek-chat'];
    for (const fb of fallbacks) {
      if (!chain.includes(fb)) chain.push(fb);
    }
    return chain;
  }

  calculateCost(model: string, promptTokens: number, completionTokens: number): number {
    const entry = MODEL_CATALOG.find((m) => m.model === model);
    const inputRate = entry?.costPer1MInput ?? 1;
    const outputRate = entry?.costPer1MOutput ?? 3;
    return Number(((promptTokens * inputRate + completionTokens * outputRate) / 1_000_000).toFixed(8));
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
    try {
      const stripped = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(stripped);
      return typeof parsed === 'object' && parsed !== null ? parsed : undefined;
    } catch {
      return undefined;
    }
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
