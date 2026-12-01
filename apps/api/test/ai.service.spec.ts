// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Multi-Model AI Service Unit Tests
// ───────────────────────────────────────────────────────────
import { ServiceUnavailableException } from '@nestjs/common';
import { ModelProvider } from '@prisma/client';
import { AiService } from '../src/modules/ai/ai.service';

describe('AiService (Module 5)', () => {
  const makeConfig = (values: Record<string, string | undefined>) => ({
    get: jest.fn((key: string) => values[key]),
  });

  const makePrisma = () => ({
    usageRecord: {
      create: jest.fn(async ({ data }: any) => ({ id: 'usage-1', ...data })),
    },
  });

  it('detects provider and ignores placeholder env keys securely', () => {
    const service = new AiService(
      makePrisma() as any,
      makeConfig({
        OPENAI_API_KEY: 'sk-...',
        ANTHROPIC_API_KEY: 'sk-ant-...',
        GOOGLE_AI_API_KEY: 'AIza...',
      }) as any,
    );

    expect(service.hasAnyConfiguredProvider()).toBe(false);
    expect(service.isProviderConfigured(ModelProvider.OPENAI)).toBe(false);
    expect(service.detectProvider('deepseek-chat')).toBe(ModelProvider.DEEPSEEK);
    expect(service.detectProvider('openai/gpt-oss-120b')).toBe(ModelProvider.CUSTOM);
  });

  it('exposes accurate capability matrix without exposing credentials', () => {
    const service = new AiService(
      makePrisma() as any,
      makeConfig({
        DEEPSEEK_API_KEY: 'ds-real-configured-key-123456',
      }) as any,
    );

    const providers = service.getConfiguredProviders();
    const ds = providers.find((p) => p.provider === ModelProvider.DEEPSEEK);
    const oa = providers.find((p) => p.provider === ModelProvider.OPENAI);
    expect(ds?.configured).toBe(true);
    expect(oa?.configured).toBe(false);

    const caps = service.detectCapabilities('deepseek-reasoner');
    expect(caps.supportsSystemPrompt).toBe(false);
    expect(caps.configured).toBe(true);
  });

  it('selects best configured model by task and budget', () => {
    const service = new AiService(
      makePrisma() as any,
      makeConfig({
        OPENAI_API_KEY: 'sk-test-openai-key-123456',
        GOOGLE_AI_API_KEY: 'AIzaSyTestGoogleKey123456789',
      }) as any,
    );

    const economyModel = service.selectBestModel('summarization', 'economy', true);
    expect(['gpt-4o-mini', 'gemini-2.5-flash', 'gemini-2.0-flash']).toContain(economyModel);
  });

  it('executes fallback chain when primary provider fails and tracks cost/latency', async () => {
    const prisma = makePrisma();
    const service = new AiService(
      prisma as any,
      makeConfig({
        OPENAI_API_KEY: 'sk-test-openai-key-123456',
        DEEPSEEK_API_KEY: 'ds-test-key-123456',
      }) as any,
    );

    const spy = jest
      .spyOn(service as any, 'executeSingleCompletion')
      .mockRejectedValueOnce(new Error('429 rate limit exceeded'))
      .mockResolvedValueOnce({
        content: '{"ok":true}',
        promptTokens: 100,
        completionTokens: 50,
      });

    const result = await service.generateCompletion('user-1', {
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'Return json' }],
      responseFormat: 'json',
      maxRetries: 0,
    });

    expect(spy).toHaveBeenCalledTimes(2);
    expect(result.fallbackUsed).toBe(true);
    expect(result.structuredOutput).toEqual({ ok: true });
    expect(result.totalTokens).toBe(150);
    expect(result.costUsd).toBeGreaterThan(0);
    expect(prisma.usageRecord.create).toHaveBeenCalledTimes(1);
  });

  it('throws ServiceUnavailableException cleanly when no providers are configured', async () => {
    const service = new AiService(makePrisma() as any, makeConfig({}) as any);
    await expect(
      service.generateCompletion('user-1', {
        model: 'gpt-4o',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});
