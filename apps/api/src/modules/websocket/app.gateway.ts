import {
  WebSocketGateway, WebSocketServer, SubscribeMessage,
  OnGatewayConnection, OnGatewayDisconnect, MessageBody, ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_URL ?? 'http://localhost:3000', credentials: true },
  namespace: '/ws',
})
export class AppGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(AppGateway.name);
  private userSocketMap = new Map<string, Set<string>>();

  constructor(private jwt: JwtService, private config: ConfigService) {}

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth.token ?? client.handshake.headers.authorization?.split(' ')[1];
      if (!token) { client.disconnect(); return; }

      const payload = this.jwt.verify(token, { secret: this.config.get('JWT_ACCESS_SECRET') });
      const userId = payload.sub;
      client.data.userId = userId;

      if (!this.userSocketMap.has(userId)) this.userSocketMap.set(userId, new Set());
      this.userSocketMap.get(userId)!.add(client.id);
      client.join(`user:${userId}`);

      this.logger.log(`Client connected: ${client.id} user=${userId}`);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.userId;
    if (userId) {
      const sockets = this.userSocketMap.get(userId);
      sockets?.delete(client.id);
      if (sockets?.size === 0) this.userSocketMap.delete(userId);
    }
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('agent:subscribe')
  handleAgentSubscribe(@MessageBody() data: { taskId: string }, @ConnectedSocket() client: Socket) {
    client.join(`task:${data.taskId}`);
    return { event: 'agent:subscribed', data: { taskId: data.taskId } };
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: Socket) {
    return { event: 'pong', data: { timestamp: Date.now() } };
  }

  // Emit agent progress to connected user
  emitAgentUpdate(userId: string, taskId: string, update: Record<string, unknown>) {
    this.server.to(`user:${userId}`).emit('agent:update', { taskId, ...update });
  }

  emitAgentStep(userId: string, taskId: string, step: Record<string, unknown>) {
    this.server.to(`user:${userId}`).to(`task:${taskId}`).emit('agent:step', { taskId, ...step });
  }

  emitApprovalRequired(userId: string, approval: Record<string, unknown>) {
    this.server.to(`user:${userId}`).emit('agent:approval_required', approval);
  }

  getConnectedUserCount(): number {
    return this.userSocketMap.size;
  }
}
