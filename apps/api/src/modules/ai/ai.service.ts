import { Injectable, Logger } from '@nestjs/common';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ChatRequestDto } from './dto/chat-request.dto';
import { ModelProvider } from '@prisma/client';

export interface StreamChunk {
  type: 'token' | 'done' | 'error' | 'usage';
  content?: string;
  model?: string;
  provider?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number;
  };
  error?: string;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  private openai: OpenAI;
  private anthropic: Anthropic;
  private google: GoogleGenerativeAI;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {
    this.openai = new OpenAI({ apiKey: this.config.get('OPENAI_API_KEY') });
    this.anthropic = new Anthropic({ apiKey: this.config.get('ANTHROPIC_API_KEY') });
    this.google = new GoogleGenerativeAI(this.config.get('GOOGLE_AI_API_KEY') ?? '');
  }

  async streamChat(dto: ChatRequestDto, res: Response, userId: string): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    const provider = this.detectProvider(dto.model);
    this.logger.log(`Streaming: model=${dto.model} provider=${provider} user=${userId}`);

    try {
      switch (provider) {
        case ModelProvider.OPENAI:
          await this.streamOpenAI(dto, res, userId);
          break;
        case ModelProvider.ANTHROPIC:
          await this.streamAnthropic(dto, res, userId);
          break;
        case ModelProvider.GOOGLE:
          await this.streamGoogle(dto, res, userId);
          break;
        default:
          await this.streamOpenAI(dto, res, userId); // fallback
      }
    } catch (err: any) {
      this.sendSSE(res, { type: 'error', error: err.message });
      res.end();
    }
  }

  private async streamOpenAI(dto: ChatRequestDto, res: Response, userId: string): Promise<void> {
    const stream = await this.openai.chat.completions.create({
      model: dto.model,
      messages: dto.messages as any,
      stream: true,
      max_tokens: dto.maxTokens ?? 4096,
      temperature: dto.temperature ?? 0.7,
    });

    let promptTokens = 0, completionTokens = 0;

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
    await this.recordUsage(userId, dto.model, ModelProvider.OPENAI, promptTokens, completionTokens, costUsd);

    this.sendSSE(res, {
      type: 'done',
      model: dto.model,
      provider: 'openai',
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, costUsd },
    });
    res.end();
  }

  private async streamAnthropic(dto: ChatRequestDto, res: Response, userId: string): Promise<void> {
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
    await this.recordUsage(userId, dto.model, ModelProvider.ANTHROPIC, promptTokens, completionTokens, costUsd);

    this.sendSSE(res, {
      type: 'done',
      model: dto.model,
      provider: 'anthropic',
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, costUsd },
    });
    res.end();
  }

  private async streamGoogle(dto: ChatRequestDto, res: Response, userId: string): Promise<void> {
    const genModel = this.google.getGenerativeModel({ model: dto.model });
    const contents = dto.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content as string }],
      }));

    const result = await genModel.generateContentStream({ contents });
    let totalTokens = 0;

    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) this.sendSSE(res, { type: 'token', content: text });
    }

    const finalResult = await result.response;
    totalTokens = finalResult.usageMetadata?.totalTokenCount ?? 0;
    const promptTokens = finalResult.usageMetadata?.promptTokenCount ?? 0;
    const completionTokens = totalTokens - promptTokens;
    const costUsd = this.calculateCost(dto.model, promptTokens, completionTokens);
    await this.recordUsage(userId, dto.model, ModelProvider.GOOGLE, promptTokens, completionTokens, costUsd);

    this.sendSSE(res, {
      type: 'done',
      model: dto.model,
      provider: 'google',
      usage: { promptTokens, completionTokens, totalTokens, costUsd },
    });
    res.end();
  }

  private sendSSE(res: Response, data: StreamChunk): void {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  }

  private detectProvider(model: string): ModelProvider {
    if (model.startsWith('gpt-') || model.startsWith('o1') || model.startsWith('o3')) return ModelProvider.OPENAI;
    if (model.startsWith('claude-')) return ModelProvider.ANTHROPIC;
    if (model.startsWith('gemini-')) return ModelProvider.GOOGLE;
    if (model.startsWith('deepseek-')) return ModelProvider.DEEPSEEK;
    return ModelProvider.OPENAI;
  }

  private calculateCost(model: string, promptTokens: number, completionTokens: number): number {
    const pricing: Record<string, { input: number; output: number }> = {
      'gpt-4o': { input: 2.5, output: 10 },
      'gpt-4o-mini': { input: 0.15, output: 0.6 },
      'o1': { input: 15, output: 60 },
      'claude-3-5-sonnet-20241022': { input: 3, output: 15 },
      'claude-3-5-haiku-20241022': { input: 0.8, output: 4 },
      'claude-opus-4': { input: 15, output: 75 },
      'gemini-2.0-flash': { input: 0.1, output: 0.4 },
      'gemini-2.5-pro': { input: 1.25, output: 5 },
      'deepseek-chat': { input: 0.14, output: 0.28 },
    };
    const p = pricing[model] ?? { input: 1, output: 3 };
    return (promptTokens * p.input + completionTokens * p.output) / 1_000_000;
  }

  private async recordUsage(
    userId: string,
    model: string,
    provider: ModelProvider,
    promptTokens: number,
    completionTokens: number,
    costUsd: number,
  ): Promise<void> {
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
  }
}
