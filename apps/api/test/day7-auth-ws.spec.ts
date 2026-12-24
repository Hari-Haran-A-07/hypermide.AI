// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 7 Unit Tests: Auth, Services, Controllers & WebSocket
// ───────────────────────────────────────────────────────────
import { ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { THROTTLER_TTL } from '@nestjs/throttler/dist/throttler.constants';
import * as argon2 from 'argon2';
import { MessageRole, ModelProvider } from '@prisma/client';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { AgentsController } from '../src/modules/agents/agents.controller';
import { UsersService } from '../src/modules/users/users.service';
import { ConversationsService } from '../src/modules/conversations/conversations.service';
import { MessagesService } from '../src/modules/messages/messages.service';
import { UsageService } from '../src/modules/usage/usage.service';
import { AppGateway } from '../src/modules/websocket/app.gateway';

describe('Day 7 Backend Modules & Fixes (Unit Tests)', () => {
  describe('AuthController & AuthService', () => {
    it('configures Throttler TTL in milliseconds (60000ms) on register and login', () => {
      const regTtl = Reflect.getMetadata(`${THROTTLER_TTL}default`, AuthController.prototype.register);
      const loginTtl = Reflect.getMetadata(`${THROTTLER_TTL}default`, AuthController.prototype.login);
      expect(regTtl).toBe(60000);
      expect(loginTtl).toBe(60000);
    });

    it('normalizes email to lowercase before duplicate check on register', async () => {
      const findUnique = jest.fn().mockResolvedValue({ id: 'u-1', email: 'user@example.com' });
      const prisma = { user: { findUnique } } as any;
      const jwt = { signAsync: jest.fn() } as any;
      const config = { get: jest.fn(() => 'secret-min-32-chars-for-jwt-testing') } as any;

      const service = new AuthService(prisma, jwt, config);
      await expect(
        service.register({ email: '  User@Example.com ', name: 'User', password: 'Password123!' }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(findUnique).toHaveBeenCalledWith({ where: { email: 'user@example.com' } });
    });

    it('rotates tokens on valid refresh and clears hash on logout', async () => {
      const refreshHash = await argon2.hash('valid-refresh-token');
      const update = jest.fn().mockResolvedValue({});
      const prisma = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'user-1',
            email: 'ada@hypermind.ai',
            refreshTokenHash: refreshHash,
          }),
          update,
        },
      } as any;
      const jwt = {
        signAsync: jest
          .fn()
          .mockResolvedValueOnce('new-access-jwt')
          .mockResolvedValueOnce('new-refresh-jwt'),
      } as any;
      const config = { get: jest.fn(() => 'secret-min-32-chars-for-jwt-testing') } as any;

      const service = new AuthService(prisma, jwt, config);
      const tokens = await service.refresh('user-1', 'valid-refresh-token');
      expect(tokens.accessToken).toBe('new-access-jwt');
      expect(tokens.refreshToken).toBe('new-refresh-jwt');

      await expect(service.refresh('user-1', 'wrong-token')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      await service.logout('user-1');
      expect(update).toHaveBeenLastCalledWith({
        where: { id: 'user-1' },
        data: { refreshTokenHash: null },
      });
    });
  });

  describe('UsersService, ConversationsService, MessagesService & UsageService', () => {
    it('serializes BigInt monthlyTokenBudget safely in UsersService.getProfile', async () => {
      const prisma = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'u-1',
            email: 'ada@hypermind.ai',
            name: 'Ada',
            avatarUrl: null,
            byokEnabled: false,
            systemPrompt: null,
            createdAt: new Date(),
            lastLoginAt: null,
            subscription: {
              tier: 'PRO',
              monthlyTokenBudget: BigInt(1000000),
            },
          }),
        },
      } as any;

      const service = new UsersService(prisma);
      const profile = await service.getProfile('u-1');
      expect(typeof profile.subscription.monthlyTokenBudget).toBe('number');
      expect(profile.subscription.monthlyTokenBudget).toBe(1000000);
      expect(() => JSON.stringify(profile)).not.toThrow();
    });

    it('enforces user ownership in ConversationsService and MessagesService', async () => {
      const prisma = {
        conversation: {
          findFirst: jest.fn().mockResolvedValue(null),
        },
        message: {
          create: jest.fn(),
          findMany: jest.fn(),
        },
      } as any;

      const convService = new ConversationsService(prisma);
      await expect(
        convService.findOwnedOrThrow('conv-other', 'user-a'),
      ).rejects.toBeInstanceOf(NotFoundException);

      const msgService = new MessagesService(prisma);
      await expect(
        msgService.listByConversation('conv-other', 'user-a'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        msgService.create('conv-other', { role: 'USER', content: 'hi' }, 'user-a'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('normalizes valid message roles without unsafe casts', async () => {
      const createMsg = jest.fn().mockResolvedValue({
        id: 'm-1',
        role: MessageRole.ASSISTANT,
        content: 'hello',
      });
      const prisma = {
        conversation: {
          findFirst: jest.fn().mockResolvedValue({ id: 'c-1' }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        message: { create: createMsg },
      } as any;

      const msgService = new MessagesService(prisma);
      await msgService.create('c-1', { role: 'assistant', content: 'hello' }, 'u-1');
      expect(createMsg).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ role: MessageRole.ASSISTANT }),
        }),
      );
    });

    it('aggregates provider totals in UsageService.getUsageSummary', async () => {
      const prisma = {
        usageRecord: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'r-1',
              provider: ModelProvider.OPENAI,
              model: 'gpt-4o',
              totalTokens: 500,
              costUsd: '0.005',
            },
            {
              id: 'r-2',
              provider: ModelProvider.ANTHROPIC,
              model: 'claude-sonnet-4-20250514',
              totalTokens: 1000,
              costUsd: '0.015',
            },
          ]),
        },
      } as any;

      const usage = new UsageService(prisma);
      const summary = await usage.getUsageSummary('u-1', 30);
      expect(summary.totalTokens).toBe(1500);
      expect(summary.totalCost).toBeCloseTo(0.02, 6);
      expect(summary.byProvider.OPENAI.tokens).toBe(500);
      expect(summary.byProvider.ANTHROPIC.requests).toBe(1);
    });
  });

  describe('AgentsController HTTP 404 & AppGateway Room Isolation', () => {
    it('throws NotFoundException on missing task in AgentsController.getTask', async () => {
      const prisma = {
        agentTask: {
          findFirst: jest.fn().mockResolvedValue(null),
        },
      } as any;
      const controller = new AgentsController({} as any, {} as any, prisma);

      await expect(
        controller.getTask('missing-id', { user: { sub: 'user-1' } }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('disconnects unauthenticated sockets and blocks cross-user task subscription', async () => {
      const jwt = {
        verify: jest.fn((token: string) => {
          if (token === 'good-token') return { sub: 'user-a' };
          throw new Error('invalid token');
        }),
      } as any;
      const config = { get: jest.fn(() => 'secret') } as any;
      const prisma = {
        agentTask: {
          findFirst: jest.fn(async ({ where }: any) =>
            where.id === 'task-owned' && where.userId === 'user-a'
              ? { id: 'task-owned' }
              : null,
          ),
        },
      } as any;

      const gateway = new AppGateway(jwt, config, prisma);

      // 1. Missing token disconnects immediately
      const unauthSocket = {
        id: 'sock-1',
        handshake: { auth: {}, headers: {} },
        data: {},
        join: jest.fn(),
        disconnect: jest.fn(),
      } as any;
      await gateway.handleConnection(unauthSocket);
      expect(unauthSocket.disconnect).toHaveBeenCalled();

      // 2. Valid token joins user room
      const authSocket = {
        id: 'sock-2',
        handshake: { auth: { token: 'good-token' }, headers: {} },
        data: {},
        join: jest.fn(),
        disconnect: jest.fn(),
      } as any;
      await gateway.handleConnection(authSocket);
      expect(authSocket.join).toHaveBeenCalledWith('user:user-a');
      expect(gateway.getConnectedUserCount()).toBe(1);

      // 3. Cross-user task subscription rejected
      const deniedRes = await gateway.handleAgentSubscribe(
        { taskId: 'task-other-user' },
        authSocket,
      );
      expect(deniedRes.event).toBe('agent:error');
      expect(authSocket.join).not.toHaveBeenCalledWith('task:task-other-user');

      // 4. Owned task subscription succeeds
      const allowedRes = await gateway.handleAgentSubscribe(
        { taskId: 'task-owned' },
        authSocket,
      );
      expect(allowedRes.event).toBe('agent:subscribed');
      expect(authSocket.join).toHaveBeenCalledWith('task:task-owned');
    });
  });
});
