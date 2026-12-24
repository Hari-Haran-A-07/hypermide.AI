'use client';

import React, { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Network,
  TrendingUp,
  Code2,
  Brain,
  Atom,
  ShieldCheck,
  ArrowUpRight,
  Zap,
  Globe,
  Crown,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { SUGGESTED_PROMPTS, SuggestedPrompt } from '@/lib/mock-data';
import { ModelSelector } from '@/components/chat/model-selector';
import { ChatInput, ChatAttachmentItem } from '@/components/chat/chat-input';
import { useUIStore } from '@/lib/stores/ui-store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useConversationsStore } from '@/lib/stores/conversations-store';
import {
  fetchSupportedLanguages,
  updateUserPreferences,
  type SupportedLanguageDTO,
} from '@/lib/api/day11-client';
import { getModelById, getDefaultModel } from '@/lib/models';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Network,
  TrendingUp,
  Code2,
  Brain,
  Atom,
  ShieldCheck,
};

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: 'easeOut' },
  },
};

export default function NewChatPage() {
  const router = useRouter();
  const selectedModelId = useUIStore((state) => state.selectedModelId);
  const setActiveConversationId = useUIStore((state) => state.setActiveConversationId);
  const { preferences, subscription, refreshDay11State, setPreferences } = useAuthStore();
  const createNewConversation = useConversationsStore(
    (state) => state.createNewConversation,
  );
  const currentModel = getModelById(selectedModelId) || getDefaultModel();
  const [isSending, setIsSending] = useState(false);
  const [languages, setLanguages] = useState<SupportedLanguageDTO[]>([]);
  const [languageOverride, setLanguageOverride] = useState<string>(
    preferences?.preferredLanguage || 'en',
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchSupportedLanguages(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setLanguages(res.languages);
      })
      .catch(() => undefined);
    if (!preferences) {
      refreshDay11State().catch(() => undefined);
    }
    return () => controller.abort();
  }, [preferences, refreshDay11State]);

  useEffect(() => {
    if (preferences?.preferredLanguage) {
      setLanguageOverride(preferences.preferredLanguage);
    }
  }, [preferences?.preferredLanguage]);

  const activeAssistantName = preferences?.effectiveAssistantName || 'Mr. Hyper';
  const activeDirection: 'ltr' | 'rtl' =
    languageOverride === 'ar' || languageOverride === 'ur'
      ? 'rtl'
      : preferences?.direction || 'ltr';

  const handleLanguageChange = async (code: string) => {
    setLanguageOverride(code);
    try {
      const updated = await updateUserPreferences({ preferredLanguage: code });
      setPreferences(updated);
      toast.success(`Assistant language updated (${code.toUpperCase()})`);
    } catch {
      // Allow conversation override even if preferences request fails cleanly
    }
  };

  const launchConversationWithPrompt = useCallback(
    async (promptText: string, attachments?: ChatAttachmentItem[]) => {
      if (!promptText.trim() || isSending) return;
      setIsSending(true);
      try {
        const created = await createNewConversation({
          title: promptText.trim().replace(/\s+/g, ' ').slice(0, 60),
          model: currentModel.apiModelId,
          languageOverride,
        });

        setActiveConversationId(created.id);

        if (typeof window !== 'undefined') {
          sessionStorage.setItem(
            'hypermind-pending-prompt',
            JSON.stringify({
              conversationId: created.id,
              prompt: promptText.trim(),
              modelId: currentModel.id,
              attachments: attachments?.map((a) => ({
                id: a.id,
                name: a.name,
                size: a.size,
                type: a.type,
              })),
            }),
          );
        }

        router.push(`/chat/${created.id}`);
      } catch (err: unknown) {
        toast.error('Failed to start conversation', {
          description:
            err instanceof Error ? err.message : 'Unable to create backend conversation',
        });
        setIsSending(false);
      }
    },
    [
      isSending,
      createNewConversation,
      currentModel.apiModelId,
      currentModel.id,
      languageOverride,
      setActiveConversationId,
      router,
    ],
  );

  const handlePromptClick = useCallback(
    (item: SuggestedPrompt) => {
      launchConversationWithPrompt(item.prompt);
    },
    [launchConversationWithPrompt],
  );

  const handleSendMessage = useCallback(
    (content: string, attachments?: ChatAttachmentItem[]) => {
      launchConversationWithPrompt(content, attachments);
    },
    [launchConversationWithPrompt],
  );

  return (
    <div
      dir={activeDirection}
      className="flex flex-col h-full min-h-[calc(100vh-4rem)] justify-between px-4 sm:px-8 py-6 max-w-5xl mx-auto w-full"
    >
      {/* Top Model Quick Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">
            Active Engine
          </span>
          <ModelSelector />
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-card px-2 py-1 text-xs">
            <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
            <label htmlFor="new-chat-language-select" className="sr-only">
              Preferred AI Language
            </label>
            <select
              id="new-chat-language-select"
              value={languageOverride}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="bg-transparent text-xs text-foreground focus:outline-none"
            >
              {(languages.length > 0
                ? languages
                : [
                    { code: 'en', name: 'English', nativeName: 'English' },
                    { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
                    { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
                    { code: 'es', name: 'Spanish', nativeName: 'Español' },
                    { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
                  ]
              ).map((lang) => (
                <option key={lang.code} value={lang.code} className="bg-card text-foreground">
                  {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
          <Link
            href="/settings"
            className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 py-0.5 text-[11px] hover:border-primary/50 text-foreground"
          >
            <Crown className="w-3 h-3 text-primary" />
            <span>{subscription?.tier || 'FREE'}</span>
            <span>·</span>
            <span>{activeAssistantName}</span>
          </Link>
          <span className="hidden md:inline-flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-primary" />
            <span>Multi-Agent Ready</span>
          </span>
        </div>
      </div>

      {/* Center Welcome Hero */}
      <div className="flex-1 flex flex-col items-center justify-center text-center my-auto py-8">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.4 }}
          className="relative mb-6"
        >
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-gradient-to-tr from-primary/30 via-accent/20 to-primary/10 border border-primary/40 flex items-center justify-center shadow-glow">
            <Sparkles className="w-8 h-8 sm:w-10 sm:h-10 text-primary animate-pulse" />
          </div>
          <div className="absolute -inset-1 rounded-3xl bg-primary/20 blur-xl -z-10" />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="space-y-3 max-w-2xl"
        >
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            {activeAssistantName} <span className="text-primary">AI</span>
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            {preferences?.localizedGreeting ||
              `Hello! I'm ${activeAssistantName}. How can I help you today?`}
            <br />
            Multilingual intelligence · Voice personalization · Global safety compliance.
          </p>
        </motion.div>

        {/* Suggested Prompt Cards Grid (2x3) */}
        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="show"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 w-full mt-10 text-left"
        >
          {SUGGESTED_PROMPTS.map((item) => {
            const IconComponent = ICON_MAP[item.icon] || Sparkles;

            return (
              <motion.button
                type="button"
                key={item.id}
                variants={itemVariants}
                whileHover={{ y: -3, transition: { duration: 0.15 } }}
                onClick={() => handlePromptClick(item)}
                disabled={isSending}
                className={cn(
                  'group relative p-4 rounded-2xl text-left cursor-pointer disabled:opacity-60',
                  'border border-border/70 bg-card/70 hover:bg-card hover:border-primary/50',
                  'transition-all duration-200 shadow-sm hover:shadow-glow focus:outline-none focus:ring-2 focus:ring-primary/40',
                )}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="w-8 h-8 rounded-xl bg-secondary flex items-center justify-center text-primary group-hover:scale-105 transition-transform">
                    <IconComponent className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground bg-muted/80 px-2 py-0.5 rounded-full border border-border/40">
                    {item.category}
                  </span>
                </div>

                <h2 className="font-semibold text-xs sm:text-sm text-foreground group-hover:text-primary transition-colors flex items-center justify-between">
                  {item.title}
                  <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all text-primary" />
                </h2>

                <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
                  {item.description}
                </p>
              </motion.button>
            );
          })}
        </motion.div>
      </div>

      {/* Composer Input at Bottom */}
      <div className="pt-4 pb-2 w-full">
        <ChatInput
          onSendMessage={handleSendMessage}
          isLoading={isSending}
          assistantName={activeAssistantName}
          language={languageOverride}
          direction={activeDirection}
        />
        <p className="text-center text-[11px] text-muted-foreground/70 mt-2.5">
          {activeAssistantName} (HYPERMIND AI) communicates across 17 languages under strict global safety policies.
        </p>
      </div>
    </div>
  );
}
