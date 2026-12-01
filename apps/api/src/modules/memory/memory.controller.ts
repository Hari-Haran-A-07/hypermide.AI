// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Memory Controller
// ───────────────────────────────────────────────────────────
import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MemoryService } from './memory.service';
import { CreateMemoryDto, UpdateMemoryDto } from './dto/memory.dto';
import { MemoryScope, MemoryType } from './types';

@ApiTags('Memory')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('memory')
export class MemoryController {
  constructor(private readonly memoryService: MemoryService) {}

  @Post()
  @ApiOperation({ summary: 'Store a new user memory' })
  async createMemory(@Body() body: CreateMemoryDto, @Req() req: any) {
    const userId: string = req.user.sub;
    const id = await this.memoryService.storeMemory(
      userId,
      body.content,
      body.type ?? MemoryType.FACT,
      {
        scope: body.scope ?? MemoryScope.LONG_TERM,
        source: body.source,
        confidence: body.confidence,
        tags: body.tags,
        consentGiven: body.consentGiven,
      },
    );
    return { id, message: 'Memory stored' };
  }

  @Get()
  @ApiOperation({ summary: 'List authenticated user memories' })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'scope', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async listMemories(
    @Req() req: any,
    @Query('type') type?: string,
    @Query('scope') scope?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.memoryService.listUserMemories(req.user.sub, {
      type,
      scope,
      page: Number(page),
      limit: Number(limit),
    });
  }

  @Get('profile')
  @ApiOperation({ summary: 'Get user memory profile' })
  async getProfile(@Req() req: any) {
    return this.memoryService.getMemoryProfile(req.user.sub);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search user memories semantically or by keyword' })
  @ApiQuery({ name: 'q', required: true })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async searchMemories(
    @Req() req: any,
    @Query('q') query: string,
    @Query('limit') limit = 10,
  ) {
    return this.memoryService.searchRelevantMemories(req.user.sub, query, Number(limit));
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get summarized memory overview' })
  async summarize(@Req() req: any) {
    const summary = await this.memoryService.summarizeMemories(req.user.sub);
    return { summary };
  }

  @Post('cleanup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run retention policy cleanup for expired memories' })
  async runCleanup() {
    const cleaned = await this.memoryService.cleanExpiredMemories();
    return { cleaned, message: `Cleaned ${cleaned} expired memories` };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific memory owned by authenticated user' })
  async getMemory(@Param('id') id: string, @Req() req: any) {
    const memory = await this.memoryService.getMemory(id, req.user.sub);
    if (!memory) {
      throw new NotFoundException('Memory not found');
    }
    return memory;
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a user-owned memory' })
  async updateMemory(
    @Param('id') id: string,
    @Body() body: UpdateMemoryDto,
    @Req() req: any,
  ) {
    await this.memoryService.updateMemory(id, req.user.sub, body);
    return { message: 'Memory updated' };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a specific memory owned by authenticated user' })
  async deleteMemory(@Param('id') id: string, @Req() req: any) {
    await this.memoryService.deleteMemory(id, req.user.sub);
    return { message: 'Memory deleted' };
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete all memories owned by authenticated user' })
  async deleteAll(@Req() req: any) {
    const count = await this.memoryService.deleteAllUserMemories(req.user.sub);
    return { count, message: `${count} memories deleted` };
  }
}
