// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: External & Internal Research Search
// ───────────────────────────────────────────────────────────
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { MemoryService } from '../memory/memory.service';
import { SecurityService } from '../../shared/security/security.service';
import { ResearchSource } from './types';

export interface SearchDiagnostics {
  configuredExternalProviders: string[];
  attemptedProviders: string[];
  internalSourcesCount: number;
  externalSourcesCount: number;
  warnings: string[];
}

export interface SearchExecutionResult {
  sources: ResearchSource[];
  sanitizedContextBlocks: string[];
  diagnostics: SearchDiagnostics;
}

@Injectable()
export class ExternalSearchService {
  private readonly logger = new Logger(ExternalSearchService.name);
  private readonly security: SecurityService;
  private readonly FETCH_TIMEOUT_MS = 8000;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly memoryService: MemoryService,
    @Optional() securityService?: SecurityService,
  ) {
    this.security = securityService ?? new SecurityService();
  }

  getConfiguredProviders(): string[] {
    const providers: string[] = ['internal_memory', 'internal_files', 'wikipedia', 'arxiv'];
    if (this.hasKey('TAVILY_API_KEY')) providers.push('tavily');
    if (this.hasKey('SERPER_API_KEY')) providers.push('serper');
    if (this.hasKey('BRAVE_SEARCH_API_KEY')) providers.push('brave');
    return providers;
  }

  private hasKey(envName: string): boolean {
    const val = this.config.get<string>(envName);
    return Boolean(val && val.trim().length > 8 && !val.startsWith('your-'));
  }

  async searchAll(
    userId: string,
    query: string,
    opts?: { includeExternal?: boolean; maxPerProvider?: number },
  ): Promise<SearchExecutionResult> {
    const includeExternal = opts?.includeExternal !== false;
    const limit = opts?.maxPerProvider ?? 4;
    const sources: ResearchSource[] = [];
    const warnings: string[] = [];
    const attemptedProviders: string[] = [];

    // 1. User-isolated Internal Memory & Files search
    attemptedProviders.push('internal_memory', 'internal_files');
    const [memSources, fileSources] = await Promise.all([
      this.searchUserMemories(userId, query, limit),
      this.searchUserFiles(userId, query, limit),
    ]);
    sources.push(...memSources, ...fileSources);
    const internalSourcesCount = memSources.length + fileSources.length;

    // 2. External integrations (strictly treated as untrusted data)
    let externalSourcesCount = 0;
    if (includeExternal) {
      const tasks: { name: string; promise: Promise<ResearchSource[]> }[] = [];

      if (this.hasKey('TAVILY_API_KEY')) {
        tasks.push({ name: 'tavily', promise: this.searchTavily(query, limit) });
      }
      if (this.hasKey('SERPER_API_KEY')) {
        tasks.push({ name: 'serper', promise: this.searchSerper(query, limit) });
      }
      if (this.hasKey('BRAVE_SEARCH_API_KEY')) {
        tasks.push({ name: 'brave', promise: this.searchBrave(query, limit) });
      }

      // Open public scholarly & encyclopedia APIs
      tasks.push({ name: 'wikipedia', promise: this.searchWikipedia(query, Math.min(3, limit)) });
      tasks.push({ name: 'arxiv', promise: this.searchArxiv(query, Math.min(3, limit)) });

      const settled = await Promise.allSettled(tasks.map((t) => t.promise));
      for (let i = 0; i < settled.length; i++) {
        const providerName = tasks[i].name;
        attemptedProviders.push(providerName);
        const res = settled[i];
        if (res.status === 'fulfilled') {
          sources.push(...res.value);
          externalSourcesCount += res.value.length;
        } else {
          const msg = res.reason?.message ?? String(res.reason);
          warnings.push(`External source '${providerName}' unavailable: ${msg}`);
        }
      }

      if (
        !this.hasKey('TAVILY_API_KEY') &&
        !this.hasKey('SERPER_API_KEY') &&
        !this.hasKey('BRAVE_SEARCH_API_KEY')
      ) {
        warnings.push(
          'No commercial web search API key configured (TAVILY_API_KEY / SERPER_API_KEY / BRAVE_SEARCH_API_KEY); relying on open scholarly/reference endpoints and workspace sources.',
        );
      }
    }

    // Deduplicate by URL/title and sanitize every snippet with prompt-injection defenses
    const deduped = this.deduplicateAndSanitize(userId, sources);
    const sanitizedContextBlocks = deduped.map((src) =>
      this.security.wrapUntrustedContent(
        `${src.provider}:${src.id}:${src.url ?? src.title}`,
        `Title: ${src.title}\nSnippet: ${src.snippet}`,
      ),
    );

    return {
      sources: deduped,
      sanitizedContextBlocks,
      diagnostics: {
        configuredExternalProviders: this.getConfiguredProviders(),
        attemptedProviders,
        internalSourcesCount,
        externalSourcesCount,
        warnings,
      },
    };
  }

  private async searchUserMemories(
    userId: string,
    query: string,
    limit: number,
  ): Promise<ResearchSource[]> {
    try {
      const results = await this.memoryService.searchRelevantMemories(userId, query, limit);
      const now = new Date().toISOString();
      return results.map((m, idx) => ({
        id: `mem-${m.id.slice(0, 8)}-${idx}`,
        title: `User Memory (${m.type})`,
        type: 'internal',
        provider: 'hypermind_memory',
        snippet: m.content.slice(0, 800),
        reliability: Math.min(0.95, Math.max(0.5, m.confidence)),
        accessedAt: now,
      }));
    } catch {
      return [];
    }
  }

  private async searchUserFiles(
    userId: string,
    query: string,
    limit: number,
  ): Promise<ResearchSource[]> {
    try {
      const terms = query
        .split(/\s+/)
        .filter((w) => w.length > 3)
        .slice(0, 4);
      if (terms.length === 0) return [];

      const files = await this.prisma.file.findMany({
        where: {
          userId,
          deletedAt: null,
          OR: terms.map((term) => ({
            OR: [
              { filename: { contains: term, mode: 'insensitive' } },
              { extractedText: { contains: term, mode: 'insensitive' } },
            ],
          })),
        },
        take: limit,
        orderBy: { createdAt: 'desc' },
      });

      const now = new Date().toISOString();
      return files.map((f, idx) => ({
        id: `file-${f.id.slice(0, 8)}-${idx}`,
        title: f.filename,
        type: 'internal',
        provider: 'hypermind_files',
        snippet: (f.extractedText ?? `Uploaded document: ${f.filename}`).slice(0, 800),
        reliability: 0.85,
        accessedAt: now,
      }));
    } catch {
      return [];
    }
  }

  private async searchTavily(query: string, limit: number): Promise<ResearchSource[]> {
    const apiKey = this.config.get<string>('TAVILY_API_KEY');
    if (!apiKey) return [];

    const data = await this.fetchJsonWithTimeout('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: limit,
        search_depth: 'advanced',
      }),
    });

    const now = new Date().toISOString();
    return (data?.results ?? []).map((r: any, idx: number) => ({
      id: `tavily-${idx + 1}`,
      title: String(r.title ?? 'Web Result'),
      type: 'web' as const,
      provider: 'tavily',
      url: typeof r.url === 'string' ? r.url : undefined,
      snippet: String(r.content ?? '').slice(0, 1000),
      reliability: typeof r.score === 'number' ? Math.min(0.95, Math.max(0.4, r.score)) : 0.75,
      accessedAt: now,
    }));
  }

  private async searchSerper(query: string, limit: number): Promise<ResearchSource[]> {
    const apiKey = this.config.get<string>('SERPER_API_KEY');
    if (!apiKey) return [];

    const data = await this.fetchJsonWithTimeout('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
      },
      body: JSON.stringify({ q: query, num: limit }),
    });

    const now = new Date().toISOString();
    return (data?.organic ?? []).slice(0, limit).map((r: any, idx: number) => ({
      id: `serper-${idx + 1}`,
      title: String(r.title ?? 'Web Result'),
      type: 'web' as const,
      provider: 'serper',
      url: typeof r.link === 'string' ? r.link : undefined,
      snippet: String(r.snippet ?? '').slice(0, 1000),
      reliability: 0.72,
      accessedAt: now,
    }));
  }

  private async searchBrave(query: string, limit: number): Promise<ResearchSource[]> {
    const apiKey = this.config.get<string>('BRAVE_SEARCH_API_KEY');
    if (!apiKey) return [];

    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`;
    const data = await this.fetchJsonWithTimeout(url, {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
    });

    const now = new Date().toISOString();
    return (data?.web?.results ?? []).slice(0, limit).map((r: any, idx: number) => ({
      id: `brave-${idx + 1}`,
      title: String(r.title ?? 'Web Result'),
      type: 'web' as const,
      provider: 'brave',
      url: typeof r.url === 'string' ? r.url : undefined,
      snippet: String(r.description ?? '').slice(0, 1000),
      reliability: 0.72,
      accessedAt: now,
    }));
  }

  validateExternalUrl(rawUrl: string): string | undefined {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return undefined;
      }
      const host = parsed.hostname.toLowerCase();
      if (
        !host ||
        host === 'localhost' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host.startsWith('127.') ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        host.startsWith('fe80:')
      ) {
        return undefined;
      }
      return parsed.toString();
    } catch {
      return undefined;
    }
  }

  private async searchWikipedia(query: string, limit: number): Promise<ResearchSource[]> {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=${limit}&format=json&utf8=1`;
    const data = await this.fetchJsonWithTimeout(url);
    const items = data?.query?.search ?? [];
    const now = new Date().toISOString();

    return items.map((item: any, idx: number) => {
      const title = String(item.title ?? 'Wikipedia Article');
      const cleanSnippet = String(item.snippet ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const validUrl = this.validateExternalUrl(
        `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      );
      return {
        id: `wiki-${item.pageid ?? idx}`,
        title,
        type: 'encyclopedia' as const,
        provider: 'wikipedia',
        ...(validUrl ? { url: validUrl } : {}),
        snippet: cleanSnippet.slice(0, 1000),
        reliability: 0.8,
        ...(item.timestamp ? { publishedAt: String(item.timestamp) } : {}),
        accessedAt: now,
      };
    });
  }

  private async searchArxiv(query: string, limit: number): Promise<ResearchSource[]> {
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
      query,
    )}&start=0&max_results=${limit}`;
    const xml = await this.fetchTextWithTimeout(url);
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
    const now = new Date().toISOString();

    return entries.map((entry, idx) => {
      const title = this.extractXmlTag(entry, 'title') || 'arXiv Preprint';
      const summary = this.extractXmlTag(entry, 'summary') || '';
      const published = this.extractXmlTag(entry, 'published')?.trim();
      const idUrl = this.extractXmlTag(entry, 'id');
      const rawUrl = idUrl?.trim();
      const normalizedUrl = rawUrl?.startsWith('http://arxiv.org/')
        ? rawUrl.replace(/^http:\/\//, 'https://')
        : rawUrl;
      const validUrl = normalizedUrl ? this.validateExternalUrl(normalizedUrl) : undefined;
      return {
        id: `arxiv-${idx + 1}`,
        title: title.replace(/\s+/g, ' ').trim(),
        type: 'academic' as const,
        provider: 'arxiv',
        ...(validUrl ? { url: validUrl } : {}),
        snippet: summary.replace(/\s+/g, ' ').trim().slice(0, 1000),
        reliability: 0.88,
        ...(published ? { publishedAt: published } : {}),
        accessedAt: now,
      };
    });
  }

  private extractXmlTag(xml: string, tag: string): string | undefined {
    const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    return match?.[1];
  }

  private async fetchJsonWithTimeout(url: string, init?: RequestInit): Promise<any> {
    const text = await this.fetchTextWithTimeout(url, init);
    return JSON.parse(text);
  }

  private async fetchTextWithTimeout(url: string, init?: RequestInit): Promise<string> {
    const safeUrl = this.validateExternalUrl(url);
    if (!safeUrl) {
      throw new Error(`Blocked unsafe or non-public external URL`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(safeUrl, {
        ...init,
        headers: {
          'User-Agent': 'HypermindAI/1.0 (+https://github.com/Hari-Haran-A-07/hypermide.AI)',
          ...(init?.headers ?? {}),
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }

  private deduplicateAndSanitize(userId: string, rawSources: ResearchSource[]): ResearchSource[] {
    const seen = new Set<string>();
    const clean: ResearchSource[] = [];

    for (const src of rawSources) {
      const dedupeKey = (src.url ?? `${src.provider}:${src.title}`).toLowerCase().trim();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const scan = this.security.detectPromptInjection(src.snippet);
      if (scan.isSuspicious) {
        this.security
          .logAuditEvent(userId, 'EXTERNAL_CONTENT_FLAGGED', src.url ?? src.title, 'WARNING', {
            provider: src.provider,
            matchedPatterns: scan.matchedPatterns,
          })
          .catch(() => {});
      }

      clean.push({
        ...src,
        snippet: src.snippet.replace(/<[^>]+>/g, '').slice(0, 1000),
        suspiciousContentFlagged: scan.isSuspicious || undefined,
      });
    }

    return clean;
  }
}
