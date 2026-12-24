'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Database,
  FileText,
  Search,
  Upload,
  Trash2,
  RefreshCw,
  Loader2,
  Sparkles,
  ShieldAlert,
  BookOpen,
  MessageSquare,
  Brain,
  CheckCircle2,
  AlertCircle,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn, formatRelativeTime } from '@/lib/utils';
import {
  askDocument,
  deleteFile,
  getFileDetail,
  getKnowledgeSources,
  listFiles,
  reindexFile,
  searchUnifiedKnowledge,
  uploadDocument,
  type DocumentAskResponse,
  type DocumentDetailItem,
  type KnowledgeSearchResult,
  type KnowledgeSourcesSummary,
  type KnowledgeSourceType,
  type UploadedFileItem,
} from '@/lib/api/knowledge-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const SOURCE_OPTIONS: { id: KnowledgeSourceType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'document', label: 'Documents', icon: FileText },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'research', label: 'Research', icon: BookOpen },
  { id: 'conversation', label: 'Conversations', icon: MessageSquare },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function KnowledgeHubPage() {
  const [files, setFiles] = React.useState<UploadedFileItem[]>([]);
  const [summary, setSummary] = React.useState<KnowledgeSourcesSummary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [uploading, setUploading] = React.useState(false);

  const [selectedFileId, setSelectedFileId] = React.useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = React.useState<DocumentDetailItem | null>(null);
  const [loadingDetail, setLoadingDetail] = React.useState(false);

  const [askQuestion, setAskQuestion] = React.useState('');
  const [asking, setAsking] = React.useState(false);
  const [askResult, setAskResult] = React.useState<DocumentAskResponse | null>(null);

  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedSources, setSelectedSources] = React.useState<KnowledgeSourceType[]>([
    'document',
    'memory',
    'research',
    'conversation',
  ]);
  const [searching, setSearching] = React.useState(false);
  const [searchResults, setSearchResults] = React.useState<KnowledgeSearchResult[]>([]);
  const [hasSearched, setHasSearched] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const refreshAll = React.useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const [fileList, sourceStats] = await Promise.all([
        listFiles(signal),
        getKnowledgeSources(signal),
      ]);
      if (!signal?.aborted) {
        setFiles(fileList);
        setSummary(sourceStats);
        setSelectedFileId((prev) => prev ?? (fileList[0]?.id ?? null));
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast.error('Failed to load Knowledge Hub data', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    refreshAll(controller.signal);
    return () => controller.abort();
  }, [refreshAll]);

  React.useEffect(() => {
    if (!selectedFileId) {
      setSelectedDetail(null);
      return;
    }
    const controller = new AbortController();
    setLoadingDetail(true);
    setAskResult(null);
    getFileDetail(selectedFileId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setSelectedDetail(detail);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSelectedDetail(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });
    return () => controller.abort();
  }, [selectedFileId]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file || uploading) return;
    setUploading(true);
    try {
      const res = await uploadDocument(file);
      toast.success(
        res.deduplicated
          ? `"${res.file.filename}" already indexed (deduplicated via SHA-256)`
          : `Indexed "${res.file.filename}" (${res.file.chunkCount ?? 0} chunks)`,
      );
      setSelectedFileId(res.file.id);
      await refreshAll();
    } catch (err: unknown) {
      toast.error('Document upload failed', {
        description: err instanceof Error ? err.message : 'Unable to upload file',
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (id: string, filename: string) => {
    try {
      await deleteFile(id);
      toast.success(`Deleted "${filename}"`);
      if (selectedFileId === id) {
        setSelectedFileId(null);
        setSelectedDetail(null);
        setAskResult(null);
      }
      await refreshAll();
    } catch (err: unknown) {
      toast.error('Failed to delete file', {
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleReindex = async (id: string) => {
    try {
      const res = await reindexFile(id);
      toast.success(`Re-indexed ${res.chunkCount} chunks`);
      const detail = await getFileDetail(id);
      setSelectedDetail(detail);
      await refreshAll();
    } catch (err: unknown) {
      toast.error('Re-index failed', {
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleAskDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFileId || !askQuestion.trim() || asking) return;
    setAsking(true);
    try {
      const answer = await askDocument(selectedFileId, askQuestion.trim());
      setAskResult(answer);
    } catch (err: unknown) {
      toast.error('Document Q&A failed', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setAsking(false);
    }
  };

  const toggleSource = (source: KnowledgeSourceType) => {
    setSelectedSources((prev) =>
      prev.includes(source)
        ? prev.length > 1
          ? prev.filter((s) => s !== source)
          : prev
        : [...prev, source],
    );
  };

  const handleKnowledgeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || searching) return;
    setSearching(true);
    setHasSearched(true);
    try {
      const res = await searchUnifiedKnowledge({
        query: searchQuery.trim(),
        sources: selectedSources,
        limit: 12,
        minScore: 0.05,
      });
      setSearchResults(res.results);
    } catch (err: unknown) {
      toast.error('Unified knowledge search failed', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSearching(false);
    }
  };

  const embeddingLabel = summary?.activeEmbeddingSpace
    ? `${summary.activeEmbeddingSpace.embeddingModel} (${summary.activeEmbeddingSpace.embeddingDimension}d)`
    : 'lexical-only';

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 animate-fade-in">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/70 pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-primary">
            <Database className="w-4 h-4" />
            <span>HYPERMIND KNOWLEDGE & DOCUMENT ENGINE</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Unified Knowledge Hub
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Upload, extract, chunk, inspect, and search across documents, persistent memories, research reports, and chat history.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refreshAll()}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="h-9 text-xs gap-1.5"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {uploading ? 'Indexing...' : 'Upload Document'}
          </Button>
          <input
            ref={fileInputRef}
            id="knowledge-file-upload"
            type="file"
            aria-label="Upload document to Knowledge Hub"
            accept=".pdf,.docx,.xlsx,.csv,.tsv,.json,.md,.txt,.ts,.tsx,.js,.py,.png,.jpg,.jpeg,.gif,.webp"
            className="hidden"
            onChange={(e) => handleFileUpload(e.target.files?.[0])}
          />
        </div>
      </header>

      {/* Stats Overview */}
      <section aria-label="Knowledge source inventory" className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-1">
          <span className="text-[11px] font-mono uppercase text-muted-foreground">Documents</span>
          <p className="text-2xl font-bold text-foreground">
            {summary?.sources.document.count ?? files.length}
          </p>
          <span className="text-[11px] text-muted-foreground">
            {summary?.sources.document.chunkCount ?? 0} chunks indexed
          </span>
        </div>

        <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-1">
          <span className="text-[11px] font-mono uppercase text-muted-foreground">Memories</span>
          <p className="text-2xl font-bold text-foreground">
            {summary?.sources.memory.count ?? 0}
          </p>
          <span className="text-[11px] text-muted-foreground">User-isolated records</span>
        </div>

        <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-1">
          <span className="text-[11px] font-mono uppercase text-muted-foreground">Research Reports</span>
          <p className="text-2xl font-bold text-foreground">
            {summary?.sources.research.count ?? 0}
          </p>
          <span className="text-[11px] text-muted-foreground">Completed reports</span>
        </div>

        <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-1">
          <span className="text-[11px] font-mono uppercase text-muted-foreground">Conversations</span>
          <p className="text-2xl font-bold text-foreground">
            {summary?.sources.conversation.count ?? 0}
          </p>
          <span className="text-[11px] text-muted-foreground">Searchable threads</span>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-border bg-card/60 p-4 space-y-1">
          <span className="text-[11px] font-mono uppercase text-muted-foreground">Vector Space</span>
          <p className="text-xs sm:text-sm font-mono font-semibold text-primary truncate" title={embeddingLabel}>
            {embeddingLabel}
          </p>
          <span className="text-[11px] text-muted-foreground">Strict space isolation</span>
        </div>
      </section>

      {/* Hybrid Unified Knowledge Search */}
      <section className="rounded-2xl border border-border bg-card/60 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <Search className="w-4 h-4 text-primary" />
              Hybrid Unified Knowledge Search
            </h2>
            <p className="text-xs text-muted-foreground">
              Combines semantic similarity (pgvector when key configured), keyword overlap, and recency across authorized sources.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter knowledge sources">
            {SOURCE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = selectedSources.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleSource(opt.id)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'border-primary/50 bg-primary/15 text-primary'
                      : 'border-border/70 bg-background/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleKnowledgeSearch} className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <label htmlFor="unified-knowledge-query" className="sr-only">
              Search unified knowledge
            </label>
            <Input
              id="unified-knowledge-query"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search uploaded specs, persistent facts, verified research reports, or past chats..."
              className="h-10 bg-background/70 text-sm"
            />
          </div>
          <Button type="submit" disabled={searching || !searchQuery.trim()} className="h-10 px-5 text-xs font-semibold gap-1.5">
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search Knowledge
          </Button>
        </form>

        {hasSearched && (
          <div className="space-y-2.5 pt-2">
            {searchResults.length === 0 && !searching ? (
              <p className="text-xs text-muted-foreground py-3">
                No matching items found across selected sources.
              </p>
            ) : (
              searchResults.map((item) => (
                <div
                  key={`${item.sourceType}-${item.id}`}
                  className="rounded-xl border border-border/70 bg-background/60 p-3.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-primary/15 text-primary border border-primary/25">
                        {item.sourceType}
                      </span>
                      <span className="text-xs font-semibold text-foreground truncate">
                        {item.title}
                      </span>
                      {item.chunkIndex !== undefined && (
                        <span className="text-[10px] font-mono text-muted-foreground">
                          #Chunk {item.chunkIndex}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                      <span>score {(item.score * 100).toFixed(0)}%</span>
                      {item.injectionFlagged && (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <ShieldAlert className="w-3 h-3" /> Untrusted Guard
                        </span>
                      )}
                      {item.sourceType === 'document' && (
                        <button
                          type="button"
                          onClick={() => setSelectedFileId(item.sourceId)}
                          className="text-primary hover:underline font-sans font-medium"
                        >
                          Inspect File
                        </button>
                      )}
                      {item.sourceType === 'conversation' && (
                        <Link href={`/chat/${item.sourceId}`} className="text-primary hover:underline font-sans font-medium">
                          Open Chat
                        </Link>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                    {item.snippet}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Two-Column Document Library & Document Q&A */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Files List */}
        <section className="lg:col-span-5 rounded-2xl border border-border bg-card/60 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-foreground">Uploaded Documents ({files.length})</h2>
            <span className="text-[11px] font-mono text-muted-foreground">Max 15 MB</span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground gap-2 text-xs">
              <Loader2 className="w-4 h-4 animate-spin text-primary" /> Loading documents...
            </div>
          ) : files.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center space-y-2">
              <FileText className="w-7 h-7 text-muted-foreground mx-auto" />
              <p className="text-xs font-medium text-foreground">No documents uploaded yet</p>
              <p className="text-[11px] text-muted-foreground">
                Upload TXT, MD, CSV, JSON, DOCX, XLSX, PDF, or code files for indexing & grounded Q&A.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {files.map((file) => {
                const isSelected = selectedFileId === file.id;
                const extStatus = String(file.metadata?.extractionStatus ?? 'extracted');
                return (
                  <div
                    key={file.id}
                    className={cn(
                      'rounded-xl border p-3 transition-colors',
                      isSelected
                        ? 'border-primary bg-primary/10'
                        : 'border-border/70 bg-background/50 hover:border-primary/40',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedFileId(file.id)}
                        className="flex-1 text-left min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                      >
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-primary shrink-0" />
                          <span className="text-xs font-semibold text-foreground truncate">
                            {file.filename}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] font-mono text-muted-foreground">
                          <span>{file.fileType}</span>
                          <span>·</span>
                          <span>{formatBytes(file.sizeBytes)}</span>
                          <span>·</span>
                          <span>{file.chunkCount ?? 0} chunks</span>
                          <span>·</span>
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded',
                              extStatus === 'extracted'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400',
                            )}
                          >
                            {extStatus}
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Re-index ${file.filename}`}
                          title="Re-index chunks"
                          onClick={() => handleReindex(file.id)}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${file.filename}`}
                          title="Delete document"
                          onClick={() => handleDelete(file.id, file.filename)}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Document Inspector & Grounded Q&A */}
        <section className="lg:col-span-7 rounded-2xl border border-border bg-card/60 p-5 space-y-5">
          {!selectedFileId ? (
            <div className="py-16 text-center space-y-2 text-muted-foreground">
              <Sparkles className="w-7 h-7 mx-auto text-primary/70" />
              <p className="text-sm font-medium text-foreground">Select a document to inspect & ask questions</p>
              <p className="text-xs">Grounded answers include explicit chunk citations and synthesis mode status.</p>
            </div>
          ) : loadingDetail ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" /> Loading document details...
            </div>
          ) : selectedDetail ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-foreground truncate">
                    {selectedDetail.filename}
                  </h2>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    Uploaded {formatRelativeTime(selectedDetail.createdAt)} · SHA-256: {selectedDetail.checksum?.slice(0, 12)}... ·{' '}
                    {String(selectedDetail.metadata?.embeddingModel ?? 'lexical-only')}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-secondary text-foreground shrink-0">
                  {selectedDetail.metadata?.extractionStatus === 'extracted' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  {String(selectedDetail.metadata?.extractionStatus ?? 'extracted')}
                </span>
              </div>

              {Boolean(selectedDetail.metadata?.extractionNote) && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  {String(selectedDetail.metadata.extractionNote)}
                </div>
              )}

              {/* Grounded Q&A Form */}
              <form onSubmit={handleAskDocument} className="space-y-2.5">
                <label htmlFor="ask-document-input" className="text-xs font-semibold text-foreground block">
                  Ask Grounded Question About This Document
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    id="ask-document-input"
                    value={askQuestion}
                    onChange={(e) => setAskQuestion(e.target.value)}
                    placeholder="e.g., What latency constraints or security controls are specified?"
                    className="h-9 bg-background/70 text-xs flex-1"
                  />
                  <Button type="submit" size="sm" disabled={asking || !askQuestion.trim()} className="h-9 px-4 text-xs gap-1.5">
                    {asking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Ask Document
                  </Button>
                </div>
              </form>

              {askResult && (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="font-semibold text-primary">
                      Mode: {askResult.synthesisMode}
                    </span>
                    {askResult.modelUsed && (
                      <span className="text-muted-foreground">
                        Model: {askResult.modelUsed}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                    {askResult.answer}
                  </p>
                  {askResult.citations.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-border/50">
                      <span className="text-[10px] font-mono uppercase text-muted-foreground">
                        Citations ({askResult.citations.length})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {askResult.citations.map((c) => (
                          <span
                            key={c.chunkId}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-mono text-muted-foreground"
                            title={c.excerpt}
                          >
                            Chunk #{c.chunkIndex} ({(c.score * 100).toFixed(0)}%)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Indexed Chunks Preview */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Indexed Chunks ({selectedDetail.chunks.length})
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {selectedDetail.chunks.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No searchable text chunks extracted.</p>
                  ) : (
                    selectedDetail.chunks.map((chunk) => (
                      <div
                        key={chunk.id}
                        className="rounded-lg border border-border/60 bg-background/50 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                          <span>Chunk #{chunk.chunkIndex}</span>
                          <span>{String(chunk.metadata?.embeddingModel ?? 'lexical-only')}</span>
                        </div>
                        <p className="text-xs text-foreground/90 whitespace-pre-wrap line-clamp-4">
                          {chunk.chunkText}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
