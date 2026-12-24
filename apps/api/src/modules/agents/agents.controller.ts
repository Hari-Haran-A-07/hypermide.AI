import {
  Controller, Post, Get, Param, Body, Query, Req, UseGuards,
  HttpCode, HttpStatus, NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AgentOrchestrator } from './agent-orchestrator.service';
import { AgentRegistry } from './sub-agents/agent-registry';
import { CreateAgentTaskDto } from './dto/create-agent-task.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../../shared/prisma/prisma.service';

@ApiTags('Agents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents')
export class AgentsController {
  constructor(
    private readonly orchestrator: AgentOrchestrator,
    private readonly registry: AgentRegistry,
    private readonly prisma: PrismaService,
  ) {}

  // ── Agent Types ─────────────────────────────────────────
  @Get()
  @ApiOperation({ summary: 'List registered agents with capabilities' })
  getAgentTypes() {
    return this.registry.getAllDescriptors();
  }

  // ── Dashboard Stats ─────────────────────────────────────
  @Get('stats')
  @ApiOperation({ summary: 'Dashboard statistics for agent tasks' })
  async getStats(@Req() req: any) {
    const userId: string = req.user.sub;

    const [total, active, completed, failed, idle, cancelled, awaitingApproval] = await Promise.all([
      this.prisma.agentTask.count({ where: { userId } }),
      this.prisma.agentTask.count({ where: { userId, status: 'RUNNING' } }),
      this.prisma.agentTask.count({ where: { userId, status: 'COMPLETED' } }),
      this.prisma.agentTask.count({ where: { userId, status: 'FAILED' } }),
      this.prisma.agentTask.count({ where: { userId, status: 'IDLE' } }),
      this.prisma.agentTask.count({ where: { userId, status: 'CANCELLED' } }),
      this.prisma.agentTask.count({ where: { userId, status: 'AWAITING_APPROVAL' } }),
    ]);

    return {
      total,
      active,
      completed,
      failed,
      idle,
      cancelled,
      awaitingApproval,
      registeredAgents: this.registry.getAll().length,
    };
  }

  // ── Orchestration Activity ──────────────────────────────
  @Get('activity')
  @ApiOperation({ summary: 'Get orchestration activity feed' })
  getActivity(@Req() req: any, @Query('limit') limit = 50) {
    return this.orchestrator.getActivityLog(Number(limit), req.user.sub);
  }

  // ── Tasks ───────────────────────────────────────────────
  @Post('tasks')
  @ApiOperation({ summary: 'Create a new agent task' })
  async createTask(@Body() dto: CreateAgentTaskDto, @Req() req: any) {
    const userId: string = req.user.sub;
    const taskId = await this.orchestrator.createTask(userId, dto);
    return { taskId, message: 'Agent task created and queued' };
  }

  @Get('tasks')
  @ApiOperation({ summary: "List user's agent tasks" })
  @ApiQuery({ name: 'status', required: false, description: 'Filter by task status' })
  @ApiQuery({ name: 'agentType', required: false, description: 'Filter by agent type' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async listTasks(
    @Req() req: any,
    @Query('status') status?: string,
    @Query('agentType') agentType?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    const userId: string = req.user.sub;
    const skip = (Number(page) - 1) * Number(limit);

    const where: any = { userId };
    if (status) where.status = status;
    if (agentType) where.agentType = agentType;

    const [tasks, total] = await Promise.all([
      this.prisma.agentTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: Number(limit),
        include: { subTasks: { select: { id: true, agentType: true, status: true } } },
      }),
      this.prisma.agentTask.count({ where }),
    ]);

    return { tasks, total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) };
  }

  @Get('tasks/:id')
  @ApiOperation({ summary: 'Get task details with execution logs' })
  async getTask(@Param('id') id: string, @Req() req: any) {
    const userId: string = req.user.sub;
    const task = await this.prisma.agentTask.findFirst({
      where: { id, userId },
      include: {
        executionLogs: { orderBy: { stepIndex: 'asc' } },
        subTasks: {
          include: { executionLogs: { orderBy: { stepIndex: 'asc' } } },
        },
      },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  @Post('tasks/:id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a high-risk agent task' })
  async approveTask(@Param('id') id: string, @Req() req: any) {
    const userId: string = req.user.sub;
    await this.orchestrator.approveTask(id, userId);
    return { message: 'Task approved and queued for execution' };
  }

  @Post('tasks/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an agent task' })
  async cancelTask(@Param('id') id: string, @Req() req: any) {
    const userId: string = req.user.sub;
    await this.orchestrator.cancelTask(id, userId);
    return { message: 'Task cancelled' };
  }
}
