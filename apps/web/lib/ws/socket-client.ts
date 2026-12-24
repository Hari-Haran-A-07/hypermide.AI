// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Authenticated Socket.IO Real-Time Client
// ───────────────────────────────────────────────────────────

import { io, Socket } from 'socket.io-client';
import { getAccessToken } from '@/lib/api/api-client';

const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:4000';

export interface AgentUpdateEvent {
  taskId: string;
  status?: string;
  progress?: number;
  message?: string;
  error?: string;
  [key: string]: unknown;
}

export interface AgentStepEvent {
  taskId: string;
  step?: string;
  agentType?: string;
  status?: string;
  message?: string;
  [key: string]: unknown;
}

export interface AgentApprovalEvent {
  taskId?: string;
  researchId?: string;
  agentType?: string;
  goal?: string;
  riskTier?: number;
  [key: string]: unknown;
}

let socketInstance: Socket | null = null;

function resolveHttpBase(): string {
  // Convert ws:// or wss:// cleanly to http(s):// for Socket.IO engine negotiation
  return WS_BASE.replace(/^ws:/i, 'http:').replace(/^wss:/i, 'https:');
}

export function getWorkspaceSocket(): Socket | null {
  if (typeof window === 'undefined') return null;

  const token = getAccessToken();
  if (!token) return null;

  if (socketInstance) {
    socketInstance.auth = { token };
    if (!socketInstance.connected) {
      socketInstance.connect();
    }
    return socketInstance;
  }

  socketInstance = io(`${resolveHttpBase()}/ws`, {
    auth: { token },
    transports: ['websocket', 'polling'],
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 15000,
  });

  socketInstance.io.on('reconnect_attempt', () => {
    const freshToken = getAccessToken();
    if (socketInstance && freshToken) {
      socketInstance.auth = { token: freshToken };
    }
  });

  return socketInstance;
}

export function disconnectWorkspaceSocket(): void {
  if (socketInstance) {
    socketInstance.removeAllListeners();
    socketInstance.disconnect();
    socketInstance = null;
  }
}

export function subscribeTaskUpdates(taskId: string): void {
  const socket = getWorkspaceSocket();
  if (socket?.connected && taskId) {
    socket.emit('agent:subscribe', { taskId });
  }
}

export interface AgentRealtimeHandlers {
  onUpdate?: (event: AgentUpdateEvent) => void;
  onStep?: (event: AgentStepEvent) => void;
  onApprovalRequired?: (event: AgentApprovalEvent) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export function subscribeAgentEvents(handlers: AgentRealtimeHandlers): () => void {
  const socket = getWorkspaceSocket();
  if (!socket) {
    handlers.onConnectionChange?.(false);
    return () => {};
  }

  const handleConnect = () => handlers.onConnectionChange?.(true);
  const handleDisconnect = () => handlers.onConnectionChange?.(false);
  const handleUpdate = (payload: AgentUpdateEvent) => handlers.onUpdate?.(payload);
  const handleStep = (payload: AgentStepEvent) => handlers.onStep?.(payload);
  const handleApproval = (payload: AgentApprovalEvent) =>
    handlers.onApprovalRequired?.(payload);

  socket.on('connect', handleConnect);
  socket.on('disconnect', handleDisconnect);
  socket.on('agent:update', handleUpdate);
  socket.on('agent:step', handleStep);
  socket.on('agent:approval_required', handleApproval);

  handlers.onConnectionChange?.(socket.connected);

  return () => {
    socket.off('connect', handleConnect);
    socket.off('disconnect', handleDisconnect);
    socket.off('agent:update', handleUpdate);
    socket.off('agent:step', handleStep);
    socket.off('agent:approval_required', handleApproval);
  };
}
