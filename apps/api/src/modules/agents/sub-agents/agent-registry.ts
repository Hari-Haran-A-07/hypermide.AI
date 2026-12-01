// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Agent Registry
// ───────────────────────────────────────────────────────────
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { BaseAgent } from './base-agent';
import { AgentType, AgentDescriptor } from '../types';
import { AiService } from '../../ai/ai.service';

import { ResearchAgent } from './research.agent';
import { CodingAgent } from './coding.agent';
import { CinemaAgent } from './cinema.agent';
import { CreativeAgent } from './creative.agent';
import { DataAnalysisAgent } from './data-analysis.agent';
import { SecurityAgent } from './security.agent';
import { VerificationAgent } from './verification.agent';

@Injectable()
export class AgentRegistry implements OnModuleInit {
  private readonly logger = new Logger(AgentRegistry.name);
  private readonly agents = new Map<AgentType, BaseAgent>();

  constructor(@Optional() private readonly aiService?: AiService) {}

  onModuleInit() {
    this.registerDefaults();
  }

  private registerDefaults(): void {
    const defaultAgents: BaseAgent[] = [
      new ResearchAgent(),
      new CodingAgent(),
      new CinemaAgent(),
      new CreativeAgent(),
      new DataAnalysisAgent(),
      new SecurityAgent(),
      new VerificationAgent(),
    ];

    for (const agent of defaultAgents) {
      if (this.aiService) {
        agent.attachAiService(this.aiService);
      }
      this.register(agent);
    }

    this.logger.log(`Registered ${this.agents.size} agents: ${[...this.agents.keys()].join(', ')}`);
  }

  register(agent: BaseAgent): void {
    if (this.aiService) {
      agent.attachAiService(this.aiService);
    }
    this.agents.set(agent.agentType, agent);
    this.logger.log(`Agent registered: ${agent.name} (${agent.agentType})`);
  }

  get(type: AgentType): BaseAgent | undefined {
    return this.agents.get(type);
  }

  getOrThrow(type: AgentType): BaseAgent {
    const agent = this.agents.get(type);
    if (!agent) {
      throw new Error(`Agent type "${type}" is not registered`);
    }
    return agent;
  }

  has(type: AgentType): boolean {
    return this.agents.has(type);
  }

  getAll(): BaseAgent[] {
    return [...this.agents.values()];
  }

  getAllDescriptors(): AgentDescriptor[] {
    return this.getAll().map((a) => a.getDescriptor());
  }

  findByCapability(capability: string): BaseAgent | undefined {
    for (const agent of this.agents.values()) {
      if (agent.getDescriptor().capabilities.some((c) => c.name === capability)) {
        return agent;
      }
    }
    return undefined;
  }

  getMany(types: AgentType[]): BaseAgent[] {
    return types
      .map((t) => this.agents.get(t))
      .filter((a): a is BaseAgent => a !== undefined);
  }
}
