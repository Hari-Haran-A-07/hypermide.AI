'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { useUIStore } from '@/lib/stores/ui-store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useConversationsStore } from '@/lib/stores/conversations-store';
import {
  getWorkspaceSocket,
  subscribeAgentEvents,
} from '@/lib/ws/socket-client';
import { Sidebar } from '@/components/workspace/sidebar';
import { WorkspaceHeader } from '@/components/workspace/workspace-header';
import { MobileNav } from '@/components/workspace/mobile-nav';
import { CommandMenu } from '@/components/workspace/command-menu';
import { TooltipProvider } from '@/components/ui/tooltip';

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sidebarOpen = useUIStore((state) => state.sidebarOpen);
  const { initialized, isAuthenticated, initialize } = useAuthStore();
  const { loadWorkspaceData, refreshNotifications, reset } =
    useConversationsStore();

  React.useEffect(() => {
    initialize();
  }, [initialize]);

  React.useEffect(() => {
    if (!initialized) return;
    if (!isAuthenticated) {
      reset();
      const target = pathname ? `?redirect=${encodeURIComponent(pathname)}` : '';
      router.replace(`/login${target}`);
      return;
    }

    loadWorkspaceData();
    getWorkspaceSocket();
    const unsubscribe = subscribeAgentEvents({
      onUpdate: () => {
        refreshNotifications().catch(() => undefined);
      },
      onApprovalRequired: () => {
        refreshNotifications().catch(() => undefined);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [
    initialized,
    isAuthenticated,
    pathname,
    router,
    loadWorkspaceData,
    refreshNotifications,
    reset,
  ]);

  if (!initialized || !isAuthenticated) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="text-xs font-mono text-muted-foreground">
            {!initialized
              ? 'Restoring authenticated session...'
              : 'Redirecting to sign in...'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="relative flex h-screen w-full overflow-hidden bg-background">
        {/* Desktop Collapsible Animated Sidebar */}
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.aside
              key="workspace-desktop-sidebar"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 280, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{
                duration: 0.25,
                ease: [0.32, 0.72, 0, 1],
              }}
              className="hidden md:flex flex-col h-full shrink-0 overflow-hidden z-20"
            >
              <Sidebar className="w-[280px] h-full" />
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Mobile Navigation Drawer (<768px Sheet) */}
        <MobileNav />

        {/* Main Content Pane */}
        <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
          <WorkspaceHeader />
          <main className="flex-1 overflow-y-auto min-w-0 relative">
            {children}
          </main>
        </div>

        {/* Global ⌘K Command Palette */}
        <CommandMenu />
      </div>
    </TooltipProvider>
  );
}
