import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { KnowledgeSearchDto } from './dto/knowledge.dto';
import { KnowledgeService } from './knowledge.service';

@ApiTags('Knowledge Engine')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Post('search')
  @ApiOperation({
    summary: 'Unified hybrid retrieval across user memory, uploaded documents, research reports, and chat history',
  })
  search(@Body() dto: KnowledgeSearchDto, @Req() req: { user: { sub: string } }) {
    return this.knowledgeService.search(req.user.sub, dto);
  }

  @Get('sources')
  @ApiOperation({ summary: 'List authorized user knowledge sources and active embedding space metadata' })
  getSources(@Req() req: { user: { sub: string } }) {
    return this.knowledgeService.getSourcesSummary(req.user.sub);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Return indexed knowledge source statistics for the authenticated user' })
  getStats(@Req() req: { user: { sub: string } }) {
    return this.knowledgeService.getSourcesSummary(req.user.sub);
  }
}
