import { Controller, Get, Headers, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsageService } from './usage.service';

@ApiTags('Usage')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('usage')
export class UsageController {
  constructor(private readonly usageService: UsageService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get authenticated user token and cost usage summary' })
  @ApiQuery({ name: 'days', required: false, type: Number })
  getSummary(
    @Req() req: { user: { sub: string } },
    @Query('days') days?: string,
  ) {
    const parsedDays = days ? Number(days) : 30;
    return this.usageService.getUsageSummary(
      req.user.sub,
      Number.isFinite(parsedDays) ? parsedDays : 30,
    );
  }

  @Get('observability')
  @ApiOperation({ summary: 'Get correlated usage breakdown, agent tasks, document stats, and redacted audit events' })
  getObservability(
    @Req() req: { user: { sub: string } },
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.usageService.getObservabilitySnapshot(req.user.sub, requestId);
  }
}
