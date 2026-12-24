'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Share2,
  Download,
  ArrowLeft,
  Plus,
  Loader2,
  AlertTriangle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ChatAttachment, ChatMessage, Conversation } from '@/lib/mock-data';
import { getModelByApiId, getModelById, getDefaultModel } from '@/lib/models';
import {
  getConversation,
  mapConversationToUI,
  updateConversation,
} from '@/lib/api/conversations-client';
import { streamChatCompletion } from '@/lib/api/chat-client';
import { listFiles, type UploadedFileItem } from '@/lib/api/knowledge-client';
import { MessageList } from '@/components/chat/message-list';
import { ChatInput, ChatAttachmentItem } from '@/components/chat/chat-input';
import { ModelBadge } from '@/components/chat/model-badge';
import { useUIStore } from '@/lib/stores/ui-store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useConversationsStore } from '@/lib/stores/conversations-store';

interface ChatDetailPageProps {
  params?: {
    id?: string;
  };
}

interface PendingPromptPayload {
  conversationId: string;
  prompt: string;
  modelId?: string;
  attachments?: ChatAttachment[];
}

export default function ChatDetailPage({ params }: ChatDetailPageProps) {
  const routeParams = useParams();
  const id = (routeParams?.id as string) || params?.id || '';

  const selectedModelId = useUIStore((state) => state.selectedModelId);
  const setActiveConversationId = useUIStore((state) => state.setActiveConversationId);
  const setSelectedModelId = useUIStore((state) => state.setSelectedModelId);
  const { preferences, refreshDay11State } = useAuthStore();
  const { refreshConversations, upsertConversation } = useConversationsStore();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [enableKnowledge, setEnableKnowledge] = useState(true);
  const [disableFallback, setDisableFallback] = useState(false);
  const [availableFiles, setAvailableFiles] = useState<UploadedFileItem[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [convLangOverride, setConvLangOverride] = useState<string>(
    preferences?.preferredLanguage || 'en',
  );
  const [isSpeaking, setIsSpeaking] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const enableKnowledgeRef = useRef(enableKnowledge);
  const disableFallbackRef = useRef(disableFallback);
  const selectedFileIdRef = useRef(selectedFileId);
  const convLangOverrideRef = useRef(convLangOverride);
  const hasExplicitConvLangRef = useRef(false);
  const pendingConsumedForIdRef = useRef<string | null>(null);
  const lastFailedRequestRef = useRef<{
    convId: string;
    userContent: string;
    priorMessages: ChatMessage[];
    modelIdToUse: string;
    attachments?: ChatAttachment[];
  } | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    enableKnowledgeRef.current = enableKnowledge;
  }, [enableKnowledge]);

  useEffect(() => {
    disableFallbackRef.current = disableFallback;
  }, [disableFallback]);

  useEffect(() => {
    selectedFileIdRef.current = selectedFileId;
  }, [selectedFileId]);

  useEffect(() => {
    convLangOverrideRef.current = convLangOverride;
  }, [convLangOverride]);

  useEffect(() => {
    if (!hasExplicitConvLangRef.current && preferences?.preferredLanguage) {
      setConvLangOverride(preferences.preferredLanguage);
    }
  }, [preferences?.preferredLanguage]);

  useEffect(() => {
    const controller = new AbortController();
    listFiles(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setAvailableFiles(list);
      })
      .catch(() => undefined);
    if (!preferences) {
      refreshDay11State().catch(() => undefined);
    }
    return () => {
      controller.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [preferences, refreshDay11State]);

  const activeAssistantName = preferences?.effectiveAssistantName || 'Mr. Hyper';
  const activeDirection: 'ltr' | 'rtl' =
    convLangOverride === 'ar' || convLangOverride === 'ur'
      ? 'rtl'
      : preferences?.direction || 'ltr';

  const currentModel =
    getModelById(conversation?.modelId || selectedModelId) || getDefaultModel();

  const runStreamForPrompt = useCallback(
    async (
      convId: string,
      userContent: string,
      priorMessages: ChatMessage[],
      modelIdToUse: string,
      attachments?: ChatAttachment[],
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const resolvedModel = getModelById(modelIdToUse) || getDefaultModel();
      setStreamError(null);
      setIsStreaming(true);

      const userMessage: ChatMessage = {
        id: `usr-${Date.now()}`,
        role: 'user',
        content: userContent,
        createdAt: new Date().toISOString(),
        attachments,
        status: 'sent',
      };

      const assistantPlaceholderId = `ast-${Date.now() + 1}`;
      const assistantMessage: ChatMessage = {
        id: assistantPlaceholderId,
        role: 'assistant',
        modelId: resolvedModel.id,
        createdAt: new Date().toISOString(),
        content: '',
        status: 'streaming',
      };

      const historyPayload = [...priorMessages, userMessage].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages([...priorMessages, userMessage, assistantMessage]);

      await streamChatCompletion(
        {
          conversationId: convId,
          model: resolvedModel.apiModelId,
          messages: historyPayload,
          persistMessages: true,
          enableKnowledge: enableKnowledgeRef.current,
          disableFallback: disableFallbackRef.current,
          fileIds: selectedFileIdRef.current ? [selectedFileIdRef.current] : undefined,
          languageOverride: convLangOverrideRef.current || undefined,
        },
        {
          signal: controller.signal,
          onRouting: (routeEvt) => {
            const matchedRoute = getModelByApiId(routeEvt.model);
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantPlaceholderId
                  ? {
                      ...msg,
                      modelId: matchedRoute?.id ?? routeEvt.model,
                      routedIntent: routeEvt.intent,
                      routingReason: routeEvt.routingReason,
                      fallbackDisabled: routeEvt.fallbackDisabled,
                      knowledgeSources: routeEvt.knowledgeSources ?? msg.knowledgeSources,
                    }
                  : msg,
              ),
            );
          },
          onFallback: (fallbackModelApiId, providerName, fallbackFrom) => {
            const matchedFallback = getModelByApiId(fallbackModelApiId);
            const displayModel = matchedFallback?.name ?? fallbackModelApiId;
            toast.info(`Switched to fallback: ${displayModel}`, {
              description: `${fallbackFrom ?? resolvedModel.apiModelId} unavailable; routing via ${providerName}.`,
            });
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantPlaceholderId
                  ? { ...msg, modelId: matchedFallback?.id ?? fallbackModelApiId }
                  : msg,
              ),
            );
          },
          onToken: (delta) => {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantPlaceholderId
                  ? { ...msg, content: msg.content + delta }
                  : msg,
              ),
            );
          },
          onDone: (evt) => {
            lastFailedRequestRef.current = null;
            const matchedModel = evt.model ? getModelByApiId(evt.model) : undefined;
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantPlaceholderId
                  ? {
                      ...msg,
                      id: evt.messageId ?? msg.id,
                      modelId: matchedModel?.id ?? msg.modelId,
                      routedIntent: evt.intent ?? msg.routedIntent,
                      routingReason: evt.routingReason ?? msg.routingReason,
                      fallbackDisabled: evt.fallbackDisabled ?? msg.fallbackDisabled,
                      knowledgeSources: evt.knowledgeSources ?? msg.knowledgeSources,
                      latencyMs: evt.latencyMs ?? msg.latencyMs,
                      usage: evt.usage ?? msg.usage,
                      status: 'sent',
                    }
                  : msg,
              ),
            );
            setIsStreaming(false);
            refreshConversations().catch(() => undefined);
          },
          onError: (errMsg) => {
            lastFailedRequestRef.current = {
              convId,
              userContent,
              priorMessages,
              modelIdToUse,
              attachments,
            };
            setStreamError(errMsg);
            setMessages((prev) =>
              prev.filter(
                (msg) => !(msg.id === assistantPlaceholderId && !msg.content.trim()),
              ),
            );
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantPlaceholderId
                  ? { ...msg, status: 'sent' }
                  : msg,
              ),
            );
            setIsStreaming(false);
            toast.error('AI generation failed', { description: errMsg });
          },
        },
      );

      if (controller.signal.aborted) {
        setIsStreaming(false);
      }
    },
    [refreshConversations],
  );

  // Load real conversation history from backend and trigger any pending initial prompt
  useEffect(() => {
    if (!id) {
      setLoading(false);
      setLoadError('Missing conversation ID.');
      return;
    }

    const fetchController = new AbortController();
    setLoading(true);
    setLoadError(null);
    setStreamError(null);
    setActiveConversationId(id);

    getConversation(id, fetchController.signal)
      .then((backendConv) => {
        if (fetchController.signal.aborted) return;
        const mapped = mapConversationToUI(backendConv);
        setConversation(mapped);
        setMessages(mapped.messages);
        upsertConversation(mapped);

        if (mapped.modelId) {
          setSelectedModelId(mapped.modelId);
        }
        const metaLang = backendConv.metadata?.languageOverride;
        if (typeof metaLang === 'string' && metaLang.trim()) {
          hasExplicitConvLangRef.current = true;
          setConvLangOverride(metaLang.trim());
        }

        // Handle pending prompt set on /chat before redirect
        if (
          typeof window !== 'undefined' &&
          pendingConsumedForIdRef.current !== id
        ) {
          const rawPending = sessionStorage.getItem('hypermind-pending-prompt');
          if (rawPending) {
            try {
              const parsed = JSON.parse(rawPending) as PendingPromptPayload;
              if (parsed.conversationId === id && parsed.prompt) {
                sessionStorage.removeItem('hypermind-pending-prompt');
                pendingConsumedForIdRef.current = id;
                runStreamForPrompt(
                  id,
                  parsed.prompt,
                  mapped.messages,
                  parsed.modelId || mapped.modelId || selectedModelId,
                  parsed.attachments,
                );
              }
            } catch {
              sessionStorage.removeItem('hypermind-pending-prompt');
            }
          }
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load conversation',
        );
      })
      .finally(() => {
        if (!fetchController.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      fetchController.abort();
      abortRef.current?.abort();
    };
  }, [
    id,
    setActiveConversationId,
    setSelectedModelId,
    upsertConversation,
    runStreamForPrompt,
    selectedModelId,
  ]);

  const handleSendMessage = useCallback(
    (content: string, attachments?: ChatAttachmentItem[]) => {
      if (!id || isStreaming) return;
      if (!content.trim() && (!attachments || attachments.length === 0)) return;

      const mappedAttachments: ChatAttachment[] | undefined = attachments?.map(
        (att) => ({
          id: att.id,
          name: att.name,
          size: att.size,
          type: att.type,
        }),
      );

      runStreamForPrompt(
        id,
        content.trim(),
        messagesRef.current,
        selectedModelId || currentModel.id,
        mappedAttachments,
      );
    },
    [id, isStreaming, runStreamForPrompt, selectedModelId, currentModel.id],
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((msg) =>
        msg.status === 'streaming' ? { ...msg, status: 'sent' as const } : msg,
      ),
    );
    toast.info('Generation stopped');
  }, []);

  const handleRegenerate = useCallback(
    (messageId: string) => {
      if (!id || isStreaming) return;
      const msgIndex = messages.findIndex((m) => m.id === messageId);
      if (msgIndex < 0) return;

      let userContent = '';
      let historyBeforeUser: ChatMessage[] = [];
      for (let i = msgIndex - 1; i >= 0; i--) {
        if (messages[i].role === 'user') {
          userContent = messages[i].content;
          historyBeforeUser = messages.slice(0, i);
          break;
        }
      }

      if (!userContent) {
        toast.error('Could not find the original user prompt to regenerate');
        return;
      }

      runStreamForPrompt(
        id,
        userContent,
        historyBeforeUser,
        selectedModelId || currentModel.id,
      );
    },
    [id, isStreaming, messages, runStreamForPrompt, selectedModelId, currentModel.id],
  );

  const handleEdit = (messageId: string, newContent: string) => {
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === messageId ? { ...msg, content: newContent } : msg,
      ),
    );
    toast.success('Prompt updated locally for next submission');
  };

  const handleShare = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      toast.success('Conversation link copied to clipboard');
    }
  };

  const handleExport = () => {
    const titleSlug = (conversation?.title || 'conversation')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(messages, null, 2),
    )}`;
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', jsonString);
    downloadAnchor.setAttribute('download', `${titleSlug}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    toast.success('Chat transcript exported');
  };

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden bg-background text-foreground">
      {/* Top Header Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-border/70 flex items-center justify-between shrink-0 bg-card/60 backdrop-blur-md z-10">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/chat"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label="Back to new chat"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="font-semibold text-xs sm:text-sm text-foreground truncate max-w-[180px] sm:max-w-sm">
              {conversation?.title ?? (loading ? 'Loading conversation...' : 'Conversation')}
            </h1>
            <span className="hidden md:inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary shrink-0">
              {activeAssistantName}
            </span>
            <ModelBadge
              modelId={conversation?.modelId || currentModel.id}
              size="xs"
              showProvider={false}
              interactive={true}
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <label htmlFor="chat-detail-lang-select" className="sr-only">
            Conversation language override
          </label>
          <select
            id="chat-detail-lang-select"
            value={convLangOverride}
            onChange={async (e) => {
              const lang = e.target.value;
              setConvLangOverride(lang);
              if (id) {
                await updateConversation(id, { languageOverride: lang }).catch(() => undefined);
              }
            }}
            className="hidden sm:block h-7 rounded-lg border border-border/60 bg-card px-2 text-[11px] text-foreground focus:outline-none"
          >
            <option value="en">EN</option>
            <option value="ta">TA</option>
            <option value="hi">HI</option>
            <option value="es">ES</option>
            <option value="fr">FR</option>
            <option value="de">DE</option>
            <option value="pt">PT</option>
            <option value="ar">AR (RTL)</option>
            <option value="ur">UR (RTL)</option>
            <option value="zh">ZH</option>
            <option value="ja">JA</option>
            <option value="ko">KO</option>
            <option value="bn">BN</option>
            <option value="te">TE</option>
            <option value="ml">ML</option>
            <option value="kn">KN</option>
            <option value="mr">MR</option>
          </select>

          <button
            type="button"
            onClick={() => {
              if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
                toast.info('Browser voice playback unavailable; text mode active');
                return;
              }
              if (isSpeaking) {
                window.speechSynthesis.cancel();
                setIsSpeaking(false);
                return;
              }
              const lastAssistant = [...messages]
                .reverse()
                .find((m) => m.role === 'assistant' && m.content.trim());
              if (!lastAssistant) {
                toast.info('No assistant reply yet to read aloud');
                return;
              }
              const utt = new SpeechSynthesisUtterance(lastAssistant.content.slice(0, 1000));
              utt.rate = preferences?.speechSpeed || 1;
              utt.pitch = preferences?.voiceGender === 'FEMININE' ? 1.15 : 0.88;
              utt.onend = () => setIsSpeaking(false);
              utt.onerror = () => setIsSpeaking(false);
              setIsSpeaking(true);
              window.speechSynthesis.cancel();
              window.speechSynthesis.speak(utt);
            }}
            aria-label={isSpeaking ? 'Stop speaking response' : 'Read latest response aloud'}
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            {isSpeaking ? <VolumeX className="w-4 h-4 text-primary" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <Link
            href="/chat"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-secondary hover:bg-secondary/80 text-foreground border border-border/60 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </Link>

          <button
            type="button"
            onClick={handleShare}
            aria-label="Share conversation"
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleExport}
            aria-label="Export conversation"
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Message Feed */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span className="text-xs font-mono">Loading persisted conversation...</span>
          </div>
        ) : loadError ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <AlertTriangle className="h-8 w-8 text-amber-400" />
            <p className="text-sm font-semibold text-foreground">{loadError}</p>
            <Link
              href="/chat"
              className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              Start a New Conversation
            </Link>
          </div>
        ) : (
          <>
            {streamError && (
              <div
                role="alert"
                className="mx-4 mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="truncate">{streamError}</span>
                </div>
                {lastFailedRequestRef.current && (
                  <button
                    type="button"
                    onClick={() => {
                      const retry = lastFailedRequestRef.current;
                      if (!retry || isStreaming) return;
                      runStreamForPrompt(
                        retry.convId,
                        retry.userContent,
                        retry.priorMessages,
                        retry.modelIdToUse,
                        retry.attachments,
                      );
                    }}
                    className="shrink-0 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition-colors"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
            <MessageList
              messages={messages}
              isGenerating={isStreaming}
              onRegenerate={handleRegenerate}
              onEdit={handleEdit}
              assistantName={activeAssistantName}
              dir={activeDirection}
            />
          </>
        )}
      </div>

      {/* Message Composer Footer */}
      {!loadError && (
        <footer className="p-3 sm:p-4 bg-background border-t border-border/40 shrink-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 max-w-4xl mx-auto px-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                aria-pressed={enableKnowledge}
                onClick={() => setEnableKnowledge((prev) => !prev)}
                className={`rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                  enableKnowledge
                    ? 'border-primary/40 bg-primary/15 text-primary'
                    : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                Knowledge: {enableKnowledge ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                aria-pressed={disableFallback}
                onClick={() => setDisableFallback((prev) => !prev)}
                className={`rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                  disableFallback
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                Strict Model: {disableFallback ? 'No Fallback' : 'Fallback Allowed'}
              </button>

              <div className="flex items-center gap-1.5">
                <label htmlFor="chat-attach-doc-select" className="sr-only">
                  Attach knowledge document
                </label>
                <select
                  id="chat-attach-doc-select"
                  value={selectedFileId}
                  onChange={(e) => setSelectedFileId(e.target.value)}
                  className="h-7 rounded-lg border border-border/70 bg-card px-2 text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary max-w-[200px]"
                >
                  <option value="">No specific doc attached</option>
                  {availableFiles.map((f) => (
                    <option key={f.id} value={f.id}>
                      Doc: {f.filename}
                    </option>
                  ))}
                </select>
                <Link
                  href="/knowledge"
                  className="text-[11px] text-primary hover:underline font-medium"
                >
                  Knowledge Hub
                </Link>
              </div>
            </div>
          </div>
          <ChatInput
            onSendMessage={handleSendMessage}
            isLoading={isStreaming}
            onStop={handleStop}
            assistantName={activeAssistantName}
            language={convLangOverride}
            direction={activeDirection}
          />
          <div className="flex items-center justify-between max-w-4xl mx-auto px-2 pt-1 text-[10px] text-muted-foreground">
            <span>Active context: {currentModel.contextWindow} tokens</span>
            <span className="font-mono">Context Engineering + Knowledge Grounding + SSE</span>
          </div>
        </footer>
      )}
    </div>
  );
}
