// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Context Engineering Unit Tests
// ───────────────────────────────────────────────────────────
import { ContextService, ContextMessage } from '../src/modules/context/context.service';

describe('ContextService (Module 2)', () => {
  let contextService: ContextService;
  let mockMemoryService: { buildMemoryContext: jest.Mock };

  beforeEach(() => {
    mockMemoryService = {
      buildMemoryContext: jest.fn(async (_userId: string, query: string) =>
        query.toLowerCase().includes('typescript')
          ? '\n\n<user_memory>\n- [PREFERENCE] User prefers TypeScript\n</user_memory>'
          : '',
      ),
    };
    contextService = new ContextService(mockMemoryService as any);
  });

  it('estimates tokens and resolves model context limits accurately', () => {
    expect(contextService.estimateTokens('12345678')).toBe(2);
    expect(contextService.estimateTokens('')).toBe(0);
    expect(contextService.getModelLimit('gemini-2.5-pro')).toBe(1048576);
    expect(contextService.getModelLimit('claude-sonnet-4-20250514')).toBe(200000);
    expect(contextService.getModelLimit('unknown-model')).toBe(16000);
  });

  it('compresses long histories when exceeding token budget while summarizing earlier turns', () => {
    const longMessages: ContextMessage[] = [];
    for (let i = 0; i < 20; i++) {
      longMessages.push({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `Turn ${i}: ` + 'detailed discussion content '.repeat(30),
      });
    }

    const result = contextService.compressHistory(longMessages, 600);
    expect(result.compressionApplied).toBe(true);
    expect(result.compressed.some((m) => m.content.includes('[Earlier conversation summary]'))).toBe(true);
    expect(result.compressed.length).toBeLessThan(longMessages.length);
  });

  it('preserves chronological message order when building context', async () => {
    const history: ContextMessage[] = [
      { role: 'user', content: 'First message about architecture' },
      { role: 'assistant', content: 'First response explaining layers' },
      { role: 'user', content: 'Second question about security?' },
      { role: 'assistant', content: 'Second answer about guards' },
    ];

    const built = await contextService.buildContext(
      'user-1',
      history,
      'You are helpful.',
      'gpt-4o',
      'What about performance benchmarks?',
    );

    expect(built.conversationHistory.map((m) => m.content)).toEqual(
      history.map((m) => m.content),
    );
    expect(built.compressionApplied).toBe(false);
  });

  it('detects topics and resolves follow-up questions cleanly', () => {
    expect(
      contextService.detectTopic([{ role: 'user', content: 'Debug this TypeScript NestJS API bug' }]),
    ).toBe('coding');
    expect(
      contextService.detectTopic([{ role: 'user', content: 'Compare clinical trial research evidence' }]),
    ).toBe('research');

    const followUp = contextService.analyzeFollowUp(
      [
        { role: 'user', content: 'Compare pgvector and Qdrant indexing speed' },
        { role: 'assistant', content: 'Here are the tradeoffs...' },
      ],
      'What about memory overhead?',
    );

    expect(followUp.isFollowUp).toBe(true);
    expect(followUp.referencesPreviousTopic).toBe(true);
    expect(followUp.resolvedQuery).toContain('Compare pgvector and Qdrant');
  });

  it('retrieves relevant older turns from long conversations', () => {
    const msgs: ContextMessage[] = [
      { role: 'user', content: 'Configure PostgreSQL pgvector HNSW index parameters' },
      { role: 'assistant', content: 'Set m=16 and ef_construction=64 for HNSW' },
      ...Array.from({ length: 8 }, (_, idx) => ({
        role: idx % 2 === 0 ? 'user' : 'assistant',
        content: `Unrelated chatter turn ${idx}`,
      })),
    ];

    const retrieved = contextService.retrieveRelevantHistory(msgs, 'PostgreSQL HNSW index tuning');
    expect(retrieved.length).toBeGreaterThanOrEqual(1);
    expect(retrieved[0].content).toContain('pgvector');
  });

  it('formats messages properly for Anthropic Claude, Gemini, and DeepSeek Reasoner', () => {
    const msgs: ContextMessage[] = [
      { role: 'system', content: 'Sys prompt' },
      { role: 'user', content: 'Part 1' },
      { role: 'user', content: 'Part 2' },
      { role: 'assistant', content: 'Reply 1' },
    ];

    const claudeFormatted = contextService.formatForModel(msgs, 'claude-sonnet-4-20250514');
    expect(claudeFormatted.some((m) => m.role === 'system')).toBe(false);
    expect(claudeFormatted).toHaveLength(2);
    expect(claudeFormatted[0].content).toContain('Part 1\n\nPart 2');

    const geminiFormatted = contextService.formatForModel(msgs, 'gemini-2.5-pro');
    expect(geminiFormatted.find((m) => m.role === 'model')).toBeDefined();

    const reasonerFormatted = contextService.formatForModel(msgs, 'deepseek-reasoner');
    expect(reasonerFormatted.some((m) => m.role === 'system')).toBe(false);
    expect(reasonerFormatted[0].content).toContain('Sys prompt');
  });

  it('injects user-scoped memory context when relevant', async () => {
    const built = await contextService.buildContext(
      'user-1',
      [{ role: 'user', content: 'How should I configure TypeScript?' }],
      'Base system prompt',
      'gpt-4o',
    );
    expect(built.memoryContext).toContain('<user_memory>');
    expect(built.memoryContext).toContain('User prefers TypeScript');
  });
});
