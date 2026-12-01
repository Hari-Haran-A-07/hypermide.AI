import { Module } from '@nestjs/common';
import { ResearchController } from './research.controller';
import { ResearchService } from './research.service';
import { ExternalSearchService } from './external-search.service';
import { AuthModule } from '../auth/auth.module';
import { AgentsModule } from '../agents/agents.module';
import { MemoryModule } from '../memory/memory.module';
import { ContextModule } from '../context/context.module';
import { AiModule } from '../ai/ai.module';
import { WebsocketModule } from '../websocket/websocket.module';

@Module({
  imports: [
    AuthModule,
    AgentsModule,
    MemoryModule,
    ContextModule,
    AiModule,
    WebsocketModule,
  ],
  controllers: [ResearchController],
  providers: [ResearchService, ExternalSearchService],
  exports: [ResearchService, ExternalSearchService],
})
export class ResearchModule {}
