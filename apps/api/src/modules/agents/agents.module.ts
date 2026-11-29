import { Module } from '@nestjs/common';
import { AgentOrchestrator } from './agent-orchestrator.service';
import { AgentRegistry } from './sub-agents/agent-registry';
import { AgentsController } from './agents.controller';
import { AuthModule } from '../auth/auth.module';
import { WebsocketModule } from '../websocket/websocket.module';

@Module({
  imports: [AuthModule, WebsocketModule],
  controllers: [AgentsController],
  providers: [AgentRegistry, AgentOrchestrator],
  exports: [AgentOrchestrator, AgentRegistry],
})
export class AgentsModule {}
