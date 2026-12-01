// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Deep Research REST Controller
// ───────────────────────────────────────────────────────────
import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SecurityService } from '../../shared/security/security.service';
import { ResearchService } from './research.service';
import { StartResearchDto, ExportResearchQueryDto } from './dto/research.dto';

@ApiTags('Deep Research')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('research')
export class ResearchController {
  constructor(
    private readonly researchService: ResearchService,
    private readonly securityService: SecurityService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Start a new deep research investigation' })
  async startResearch(@Body() dto: StartResearchDto, @Req() req: any) {
    return this.researchService.startResearch(req.user.sub, dto);
  }

  @Get()
  @ApiOperation({ summary: "List authenticated user's research history" })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false })
  async listResearch(
    @Req() req: any,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('status') status?: string,
  ) {
    return this.researchService.getResearchHistory(req.user.sub, {
      page: Number(page),
      limit: Number(limit),
      status,
    });
  }

  @Get('capabilities')
  @ApiOperation({ summary: 'Inspect configured search providers, models, and research agents' })
  getCapabilities() {
    return this.researchService.getCapabilities();
  }

  @Get('audit/logs')
  @ApiOperation({ summary: 'Retrieve security & research audit trail for authenticated user' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getAuditLogs(@Req() req: any, @Query('limit') limit = 50) {
    return this.securityService.getAuditLogs(req.user.sub, Number(limit));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get research session details, progress, and final report' })
  async getResearch(@Param('id') id: string, @Req() req: any) {
    return this.researchService.getResearchDetail(id, req.user.sub);
  }

  @Get(':id/plan')
  @ApiOperation({ summary: 'Get structured research plan & subtask breakdown' })
  async getPlan(@Param('id') id: string, @Req() req: any) {
    const session = await this.researchService.getResearchDetail(id, req.user.sub);
    return session.plan;
  }

  @Get(':id/sources')
  @ApiOperation({ summary: 'Get collected sources and contradictions for a research task' })
  async getSources(@Param('id') id: string, @Req() req: any) {
    const session = await this.researchService.getResearchDetail(id, req.user.sub);
    return {
      sources: session.report?.sources ?? [],
      contradictions: session.report?.contradictions ?? [],
      verification: session.report?.verification ?? null,
    };
  }

  @Get(':id/logs')
  @ApiOperation({ summary: 'Get execution step trace logs for a research task' })
  async getLogs(@Param('id') id: string, @Req() req: any) {
    return this.researchService.getResearchLogs(id, req.user.sub);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve consequential external research actions and resume execution' })
  async approveResearch(@Param('id') id: string, @Req() req: any) {
    return this.researchService.approveResearch(id, req.user.sub);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an active research task' })
  async cancelResearch(@Param('id') id: string, @Req() req: any) {
    await this.researchService.cancelResearch(id, req.user.sub);
    return { message: 'Research task cancelled' };
  }

  @Get(':id/export')
  @ApiOperation({ summary: 'Export completed research report as Markdown or JSON' })
  async exportReport(
    @Param('id') id: string,
    @Query() query: ExportResearchQueryDto,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const exported = await this.researchService.exportReport(
      id,
      req.user.sub,
      query.format ?? 'markdown',
    );
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.content);
  }
}
