// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Context Engineering Service
// ───────────────────────────────────────────────────────────
import { forwardRef, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { MemoryService } from '../memory/memory.service';
import { ContextWindow } from '../memory/types';
import { SecurityService } from '../../shared/security/security.service';
import { AiService } from '../ai/ai.service';

export interface ContextMessage {
  role: string;
  content: string;
}

interface TokenBudget {
  total: number;
  system: number;
  memory: number;
  history: number;
  reserved: number;
}

export interface FollowUpAnalysis {
  isFollowUp: boolean;
  referencesPreviousTopic: boolean;
  detectedTopic: string;
  resolvedQuery: string;
}

export interface ContextBuildResult extends ContextWindow {
  topic: string;
  followUp: FollowUpAnalysis;
  retrievedRelevantTurns: number;
}

const MODEL_LIMITS: Record<string, number> = {
  'gpt-4o': 128000,
  'gpt-4o-mini': 128000,
  'o1': 200000,
  'o3-mini': 200000,
  'claude-sonnet-4-20250514': 200000,
  'claude-opus-4-20250514': 200000,
  'claude-3-5-sonnet-20241022': 200000,
  'claude-3-5-haiku-20241022': 200000,
  'claude-opus-4': 200000,
  'gemini-2.5-pro': 1048576,
  'gemini-2.5-flash': 1048576,
  'gemini-2.0-flash': 1048576,
  'deepseek-chat': 128000,
  'deepseek-reasoner': 64000,
  'openai/gpt-oss-120b': 128000,
  default: 16000,
};

@Injectable()
export class ContextService {
  private readonly logger = new Logger(ContextService.name);
  private readonly security: SecurityService;

  constructor(
    private readonly memoryService: MemoryService,
    @Optional() securityService?: SecurityService,
    @Optional() @Inject(forwardRef(() => AiService)) private readonly aiService?: AiService,
  ) {
    this.security = securityService ?? new SecurityService();
  }

  // ═══════════════════════════════════════════════════════════
  //  MAIN CONTEXT BUILDER
  // ═══════════════════════════════════════════════════════════

  async buildContext(
    userId: string,
    messages: ContextMessage[],
    systemPrompt: string,
    model: string,
    userQuery?: string,
  ): Promise<ContextBuildResult> {
    const maxTokens = this.getModelLimit(model);
    const budget = this.allocateBudget(maxTokens);

    // 1. Topic detection & follow-up resolution
    const rawQuery = userQuery ?? messages[messages.length - 1]?.content ?? '';
    const topic = this.detectTopic(messages, rawQuery);
    const followUp = this.analyzeFollowUp(messages, rawQuery, topic);
    const adaptiveGuidance = this.buildAdaptiveSystemGuidance(topic, followUp);

    // 2. Retrieve relevant user-isolated memories using enriched query
    const memoryContext = userId
      ? await this.memoryService.buildMemoryContext(userId, followUp.resolvedQuery)
      : '';

    // 3. Retrieve relevant older history turns before compression
    const relevantHistory = this.retrieveRelevantHistory(messages, followUp.resolvedQuery, 4);

    // 4. Prioritize + compress conversation history while keeping chronological order
    const prioritized = this.prioritizeMessages(messages, topic, budget.history);
    const { compressed, compressionApplied } = await this.compressHistoryWithStrategy(
      prioritized,
      budget.history,
      relevantHistory,
      userId,
    );

    // 5. Format specifically for the target model provider
    const formatted = this.formatForModel(compressed, model);

    // Trim systemPrompt + adaptive guidance if exceeding budget
    const enrichedSystem = [systemPrompt, adaptiveGuidance]
      .filter((s) => s.trim().length > 0)
      .join('\n\n');
    const cappedSystem = this.truncateToTokenLimit(enrichedSystem, budget.system);
    const cappedMemory = this.truncateToTokenLimit(memoryContext, budget.memory);

    const totalTokens =
      this.estimateTokens(cappedSystem) +
      this.estimateTokens(cappedMemory) +
      formatted.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);

    return {
      systemPrompt: cappedSystem,
      memoryContext: cappedMemory,
      conversationHistory: formatted,
      totalTokens,
      maxTokens,
      compressionApplied,
      topic,
      followUp,
      retrievedRelevantTurns: relevantHistory.length,
    };
  }

  // ═══════════════════════════════════════════════════════════
  //  TOKEN BUDGET ALLOCATION
  // ═══════════════════════════════════════════════════════════

  allocateBudget(maxTokens: number): TokenBudget {
    return {
      total: maxTokens,
      system: Math.min(2000, Math.floor(maxTokens * 0.05)),
      memory: Math.min(4000, Math.floor(maxTokens * 0.1)),
      history: Math.floor(maxTokens * 0.6),
      reserved: Math.floor(maxTokens * 0.25),
    };
  }

  // ═══════════════════════════════════════════════════════════
  //  FOLLOW-UP UNDERSTANDING & TOPIC DETECTION
  // ═══════════════════════════════════════════════════════════

  detectTopic(messages: ContextMessage[], latestQuery?: string): string {
    const recent = messages.filter((m) => m.role === 'user').slice(-3);
    const combined = [
      ...recent.map((m) => m.content),
      latestQuery ?? '',
    ]
      .join(' ')
      .toLowerCase();

    if (!combined.trim()) return 'general';

    const topics: [string, RegExp][] = [
      ['coding', /\b(code|program|function|api|bug|debug|test|deploy|git|npm|pnpm|typescript|nestjs)\b/],
      ['research', /\b(research|study|paper|source|evidence|literature|citation|report|finding|compare)\b/],
      ['security', /\b(security|vulnerability|auth|password|encrypt|threat|audit|xss|injection|jwt)\b/],
      ['data', /\b(data|chart|graph|statistics|dataset|csv|visualization|trend|metric|regression)\b/],
      ['cinema', /\b(movie|cinema|screenplay|storyboard|shot|camera|scene|director|film)\b/],
      ['creative', /\b(story|animation|design|art|creative|script|character|illustration)\b/],
    ];

    for (const [topic, pattern] of topics) {
      if (pattern.test(combined)) return topic;
    }

    return 'general';
  }

  analyzeFollowUp(
    messages: ContextMessage[],
    currentQuery?: string,
    detectedTopic?: string,
  ): FollowUpAnalysis {
    const query = (currentQuery ?? messages[messages.length - 1]?.content ?? '').trim();
    const topic = detectedTopic ?? this.detectTopic(messages, query);

    const followUpIndicators =
      /^(what about|how about|and\s+|why\s+|can you expand|tell me more|compare (it|that|them)|explain (it|that)|go deeper|elaborate|clarify|what did you mean|continue|next step)/i;
    const pronounReferences = /\b(it|its|that|this|those|these|them|the above|same topic|earlier)\b/i;

    const priorUserMessages = messages.filter((m) => m.role === 'user' && m.content.trim() !== query);
    const previousUserQuery = priorUserMessages[priorUserMessages.length - 1]?.content ?? '';

    const hasReferentialLanguage =
      followUpIndicators.test(query) || (query.length < 140 && pronounReferences.test(query));
    const isFollowUp = priorUserMessages.length > 0 && hasReferentialLanguage;

    const resolvedQuery =
      isFollowUp && previousUserQuery
        ? `${previousUserQuery.slice(0, 200)} — follow-up: ${query}`
        : query;

    return {
      isFollowUp,
      referencesPreviousTopic: isFollowUp && Boolean(previousUserQuery),
      detectedTopic: topic,
      resolvedQuery,
    };
  }

  /**
   * Constructs lightweight, grounded domain & continuity guidance derived from
   * detected topic and follow-up analysis without inflating general prompts.
   */
  buildAdaptiveSystemGuidance(topic: string, followUp: FollowUpAnalysis): string {
    const hints: string[] = [];

    const domainGuidance: Record<string, string> = {
      coding:
        'Provide exact, runnable code with explicit error handling, edge-case checks, and accurate symbol names.',
      research:
        'Distinguish verified facts from assumptions or open questions, cite provided sources faithfully, and never invent URLs.',
      security:
        'Apply defense-in-depth and least-privilege principles; never expose secrets or weaken access controls.',
      data:
        'State sample assumptions, units, and reproducible analytical methods clearly.',
      cinema:
        'Maintain scene, shot, and character continuity cleanly without claiming finished video rendering unless external pipelines exist.',
      creative:
        'Organize narrative concepts and production stages cohesively while respecting user constraints.',
    };

    if (topic !== 'general' && domainGuidance[topic]) {
      hints.push(`[Domain Guidance (${topic})]: ${domainGuidance[topic]}`);
    }

    if (followUp.isFollowUp && followUp.referencesPreviousTopic) {
      hints.push(
        '[Conversation Continuity]: This prompt references the prior exchange; maintain consistent terminology and constraints from earlier turns.',
      );
    }

    return hints.join('\n');
  }

  // ═══════════════════════════════════════════════════════════
  //  RELEVANT HISTORY RETRIEVAL
  // ═══════════════════════════════════════════════════════════

  retrieveRelevantHistory(
    messages: ContextMessage[],
    query: string,
    limit = 4,
  ): ContextMessage[] {
    if (!query?.trim() || messages.length <= 4) return [];

    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 3);
    if (terms.length === 0) return [];

    // Search older portion excluding last 6 messages
    const olderPool = messages.slice(0, Math.max(0, messages.length - 6));
    const scored = olderPool
      .filter((m) => m.role !== 'system')
      .map((m, idx) => {
        const lower = m.content.toLowerCase();
        const hits = terms.filter((t) => lower.includes(t)).length;
        return { message: m, idx, score: hits / terms.length };
      })
      .filter((item) => item.score > 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      // Preserve original chronological position!
      .sort((a, b) => a.idx - b.idx);

    return scored.map((s) => s.message);
  }

  // ═══════════════════════════════════════════════════════════
  //  CONVERSATION COMPRESSION & SUMMARIZATION
  // ═══════════════════════════════════════════════════════════

  compressHistory(
    messages: ContextMessage[],
    tokenBudget: number,
  ): { compressed: ContextMessage[]; compressionApplied: boolean } {
    const totalTokens = messages.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);

    if (totalTokens <= tokenBudget) {
      return { compressed: messages, compressionApplied: false };
    }

    this.logger.log(`Compressing history: ${totalTokens} tokens -> ${tokenBudget} budget`);

    const systemMsgs = messages.filter((m) => m.role === 'system');
    const nonSystem = messages.filter((m) => m.role !== 'system');

    // Keep recent conversational tail while keeping chronological order
    let keepLast = Math.min(10, nonSystem.length);
    let recent = nonSystem.slice(-keepLast);

    while (
      keepLast > 2 &&
      recent.reduce((sum, m) => sum + this.estimateTokens(m.content), 0) > tokenBudget * 0.8
    ) {
      keepLast--;
      recent = nonSystem.slice(-keepLast);
    }

    const older = nonSystem.slice(0, Math.max(0, nonSystem.length - keepLast));
    if (older.length > 0) {
      const summary = this.summarizeMessages(older);
      const summaryBudget = Math.max(200, Math.floor(tokenBudget * 0.25));
      const boundedSummary = this.truncateToTokenLimit(summary, summaryBudget);
      return {
        compressed: [
          ...systemMsgs,
          { role: 'system', content: `[Earlier conversation summary]: ${boundedSummary}` },
          ...recent,
        ],
        compressionApplied: true,
      };
    }

    const perMsgBudget = Math.max(200, Math.floor((tokenBudget * 0.9) / Math.max(1, recent.length)));
    const truncated = recent.map((m) => ({
      ...m,
      content: this.truncateToTokenLimit(m.content, perMsgBudget),
    }));

    return { compressed: [...systemMsgs, ...truncated], compressionApplied: true };
  }

  private async compressHistoryWithStrategy(
    messages: ContextMessage[],
    tokenBudget: number,
    relevantOlderTurns: ContextMessage[],
    userId: string,
  ): Promise<{ compressed: ContextMessage[]; compressionApplied: boolean }> {
    const { compressed, compressionApplied } = this.compressHistory(messages, tokenBudget);
    if (!compressionApplied) {
      return { compressed, compressionApplied };
    }

    // Upgrade older summary using configured AI provider if available
    const olderCount = messages.filter((m) => m.role !== 'system').length - compressed.filter((m) => m.role !== 'system').length;
    if (this.aiService && olderCount > 2 && this.aiService.hasAnyConfiguredProvider()) {
      try {
        const olderSlice = messages.filter((m) => m.role !== 'system').slice(0, olderCount);
        const prompt = olderSlice
          .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 400)}`)
          .join('\n');

        const aiResult = await this.aiService.generateCompletion(userId, {
          model: this.aiService.selectBestModel('summarization', 'economy'),
          messages: [
            {
              role: 'system',
              content:
                'Summarize this conversation history concisely in bullet points, preserving decisions, code entities, and facts.',
            },
            { role: 'user', content: prompt.slice(0, 6000) },
          ],
          maxTokens: 300,
          temperature: 0.2,
        });

        const summaryIdx = compressed.findIndex(
          (m) => m.role === 'system' && m.content.startsWith('[Earlier conversation summary]:'),
        );
        if (summaryIdx >= 0 && aiResult.content) {
          compressed[summaryIdx] = {
            role: 'system',
            content: `[Earlier conversation summary]: ${aiResult.content}`,
          };
        }
      } catch {
        // Keep heuristic summary cleanly if AI summarization fails
      }
    }

    // Inject relevant older turns right after summary (still in chronological sequence before recent turns)
    if (relevantOlderTurns.length > 0) {
      const existingContents = new Set(compressed.map((m) => m.content));
      const uniqueRelevant = relevantOlderTurns.filter((r) => !existingContents.has(r.content));
      if (uniqueRelevant.length > 0) {
        const recentStart = compressed.findIndex((m) => m.role !== 'system');
        const insertAt = recentStart >= 0 ? recentStart : compressed.length;
        const next = [
          ...compressed.slice(0, insertAt),
          ...uniqueRelevant,
          ...compressed.slice(insertAt),
        ];
        return { compressed: next, compressionApplied: true };
      }
    }

    return { compressed, compressionApplied };
  }

  summarizeMessages(messages: ContextMessage[]): string {
    if (messages.length === 0) return '';

    const userTopics = messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content.replace(/\s+/g, ' ').trim().slice(0, 100))
      .slice(0, 8)
      .join('; ');

    const assistantPoints = messages
      .filter((m) => m.role === 'assistant')
      .map((m) => {
        const first = (m.content.split('\n').find((l) => l.trim().length > 0) ?? '').trim();
        return first.slice(0, 80);
      })
      .slice(0, 8)
      .join('; ');

    return `User discussed: ${userTopics || 'general queries'}. Key points covered: ${assistantPoints || 'initial responses'}`;
  }

  // ═══════════════════════════════════════════════════════════
  //  CONTEXT PRIORITIZATION (Preserves Chronological Order!)
  // ═══════════════════════════════════════════════════════════

  private prioritizeMessages(
    messages: ContextMessage[],
    topic: string,
    tokenBudget: number,
  ): ContextMessage[] {
    const totalTokens = messages.reduce((sum, m) => sum + this.estimateTokens(m.content), 0);
    if (totalTokens <= tokenBudget) {
      // No pruning needed; keep exact chronological sequence
      return messages;
    }

    const system = messages.filter((m) => m.role === 'system');
    const nonSystem = messages.filter((m) => m.role !== 'system');
    const n = nonSystem.length;
    if (n <= 10) return messages;

    // Score each message while retaining its chronological index
    const scored = nonSystem.map((m, index) => ({
      message: m,
      index,
      score:
        this.scoreRelevance(m.content, topic) +
        (index / Math.max(1, n - 1)) * 0.4 + // recency weight
        (index >= n - 6 ? 1.0 : 0), // always favor last 6 turns
    }));

    // Select highest-scoring subset within soft token ceiling, then restore chronological order
    const sortedByScore = [...scored].sort((a, b) => b.score - a.score);
    const chosenIndices = new Set<number>();
    let usedTokens = 0;

    for (const item of sortedByScore) {
      const t = this.estimateTokens(item.message.content);
      if (usedTokens + t <= tokenBudget || chosenIndices.size < 4) {
        chosenIndices.add(item.index);
        usedTokens += t;
      }
    }

    const chronological = scored
      .filter((s) => chosenIndices.has(s.index))
      .sort((a, b) => a.index - b.index)
      .map((s) => s.message);

    return [...system, ...chronological];
  }

  private scoreRelevance(content: string, topic: string): number {
    let score = 0.5;
    const lower = content.toLowerCase();

    if (topic !== 'general' && lower.includes(topic)) score += 0.3;
    if (content.includes('?')) score += 0.1;
    if (content.includes('```') && topic === 'coding') score += 0.2;
    if (/\b(source|evidence|study|conclusion|finding)\b/i.test(lower) && topic === 'research') score += 0.2;

    return score;
  }

  // ═══════════════════════════════════════════════════════════
  //  MODEL-SPECIFIC FORMATTING
  // ═══════════════════════════════════════════════════════════

  formatForModel(messages: ContextMessage[], model: string): ContextMessage[] {
    if (model.startsWith('claude-')) {
      // Anthropic: system messages passed separately, no consecutive same-role messages, must start with 'user'
      const nonSystem = this.deduplicateRoles(messages.filter((m) => m.role !== 'system'));
      if (nonSystem.length > 0 && nonSystem[0].role !== 'user') {
        return [{ role: 'user', content: 'Continue based on context.' }, ...nonSystem];
      }
      return nonSystem;
    }

    if (model.startsWith('gemini-')) {
      // Google Gemini: fold any extra system instructions into user context cleanly
      return messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : m.role === 'system' ? 'system' : 'user',
        content: m.content,
      }));
    }

    if (model === 'deepseek-reasoner' || model.startsWith('o1')) {
      // DeepSeek-R1 & o1-preview style: fold system guidance into initial user turn
      const systems = messages.filter((m) => m.role === 'system').map((m) => m.content);
      const others = messages.filter((m) => m.role !== 'system').map((m) => ({ ...m }));
      if (systems.length > 0 && others.length > 0 && others[0].role === 'user') {
        others[0].content = `${systems.join('\n\n')}\n\n${others[0].content}`;
      }
      return others;
    }

    return messages;
  }

  private deduplicateRoles(messages: ContextMessage[]): ContextMessage[] {
    const result: ContextMessage[] = [];
    for (const msg of messages) {
      const normalizedRole = msg.role === 'assistant' ? 'assistant' : 'user';
      const last = result[result.length - 1];
      if (last && last.role === normalizedRole) {
        last.content += '\n\n' + msg.content;
      } else {
        result.push({ role: normalizedRole, content: msg.content });
      }
    }
    return result;
  }

  // ═══════════════════════════════════════════════════════════
  //  TOKEN UTILITIES
  // ═══════════════════════════════════════════════════════════

  estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.ceil(text.length / 4);
  }

  getModelLimit(model: string): number {
    return MODEL_LIMITS[model] ?? MODEL_LIMITS.default;
  }

  private truncateToTokenLimit(text: string, maxTokens: number): string {
    if (!text) return '';
    const maxChars = Math.max(40, maxTokens * 4);
    if (text.length <= maxChars) return text;
    return text.slice(0, maxChars - 16) + '\n...[truncated]';
  }
}
