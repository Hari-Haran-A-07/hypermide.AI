import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../shared/prisma/prisma.service';

@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_URL ?? 'http://localhost:3000', credentials: true },
  namespace: '/ws',
})
export class AppGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(AppGateway.name);
  private userSocketMap = new Map<string, Set<string>>();

  constructor(
    private jwt: JwtService,
    private config: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth.token ?? client.handshake.headers.authorization?.split(' ')[1];
      if (!token) {
        client.disconnect();
        return;
      }

      const payload = this.jwt.verify(token, {
        secret: this.config.get('JWT_ACCESS_SECRET'),
      });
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
  async handleAgentSubscribe(
    @MessageBody() data: { taskId?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const userId: string | undefined = client.data?.userId;
    const taskId = data?.taskId;
    if (!userId || !taskId || typeof taskId !== 'string') {
      return { event: 'agent:error', data: { message: 'Invalid subscription request' } };
    }

    if (this.prisma) {
      const task = await this.prisma.agentTask.findFirst({
        where: { id: taskId, userId },
        select: { id: true },
      });
      if (!task) {
        return { event: 'agent:error', data: { message: 'Task not found or access denied' } };
      }
    }

    client.join(`task:${taskId}`);
    return { event: 'agent:subscribed', data: { taskId } };
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() _client: Socket) {
    return { event: 'pong', data: { timestamp: Date.now() } };
  }

  // Emit agent progress to connected user (user-scoped only)
  emitAgentUpdate(userId: string, taskId: string, update: Record<string, unknown>) {
    this.server.to(`user:${userId}`).emit('agent:update', { taskId, ...update });
  }

  emitAgentStep(userId: string, taskId: string, step: Record<string, unknown>) {
    this.server.to(`user:${userId}`).emit('agent:step', { taskId, ...step });
  }

  emitApprovalRequired(userId: string, approval: Record<string, unknown>) {
    this.server.to(`user:${userId}`).emit('agent:approval_required', approval);
  }

  getConnectedUserCount(): number {
    return this.userSocketMap.size;
  }
}
