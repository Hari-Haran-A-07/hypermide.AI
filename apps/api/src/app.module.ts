import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { ConversationsModule } from './modules/conversations/conversations.module';
import { MessagesModule } from './modules/messages/messages.module';
import { AiModule } from './modules/ai/ai.module';
import { AgentsModule } from './modules/agents/agents.module';
import { FilesModule } from './modules/files/files.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { MemoryModule } from './modules/memory/memory.module';
import { MultimodalModule } from './modules/multimodal/multimodal.module';
import { ContextModule } from './modules/context/context.module';
import { ResearchModule } from './modules/research/research.module';
import { UsageModule } from './modules/usage/usage.module';
import { WebsocketModule } from './modules/websocket/websocket.module';
import { I18nModule } from './modules/i18n/i18n.module';
import { SafetyModule } from './modules/safety/safety.module';
import { PersonalizationModule } from './modules/personalization/personalization.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { PrismaModule } from './shared/prisma/prisma.module';
import { RedisModule } from './shared/redis/redis.module';
import { RateLimiterModule } from './shared/rate-limiter/rate-limiter.module';
import { SecurityModule } from './shared/security/security.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: Number(config.get('THROTTLE_TTL', 60)) * 1000,
            limit: Number(config.get('THROTTLE_LIMIT', 100)),
          },
        ],
      }),
    }),
    PrismaModule,
    RedisModule,
    RateLimiterModule,
    SecurityModule,
    AuthModule,
    UsersModule,
    ConversationsModule,
    MessagesModule,
    AiModule,
    AgentsModule,
    FilesModule,
    KnowledgeModule,
    MemoryModule,
    ContextModule,
    ResearchModule,
    MultimodalModule,
    UsageModule,
    WebsocketModule,
    I18nModule,
    SafetyModule,
    PersonalizationModule,
    SubscriptionsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
