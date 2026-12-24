import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AgeAssuranceService } from './age-assurance.service';
import { ContentSafetyService } from './content-safety.service';
import {
  CheckAgeAccessDto,
  ModerateContentDto,
  RequestAgeVerificationDto,
} from './dto/safety.dto';

interface AuthRequest {
  user: { sub: string };
}

@ApiTags('Global Safety & Age Assurance')
@Controller()
export class SafetyController {
  constructor(
    private readonly contentSafetyService: ContentSafetyService,
    private readonly ageAssuranceService: AgeAssuranceService,
  ) {}

  @Get('safety/policy')
  @ApiOperation({ summary: 'Return permanent global zero-tolerance sexual content safety policy' })
  getSafetyPolicy() {
    return this.contentSafetyService.getPolicySummary();
  }

  @Post('safety/moderate')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Moderate input text across languages and channels against global safety policy' })
  moderateContent(@Req() req: AuthRequest, @Body() dto: ModerateContentDto) {
    return this.contentSafetyService.moderateInput(dto.text, {
      channel: dto.channel,
      language: dto.language,
      countryCode: dto.countryCode,
      userId: req.user.sub,
    });
  }

  @Get('age-assurance/regions')
  @ApiOperation({ summary: 'List privacy-preserving regional age assurance policy thresholds' })
  listRegions() {
    return {
      regions: this.ageAssuranceService.listRegionalPolicies(),
    };
  }

  @Get('age-assurance/status')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiQuery({ name: 'countryCode', required: false, type: String })
  @ApiOperation({ summary: 'Get authenticated user privacy-preserving age assurance status' })
  getAgeStatus(
    @Req() req: AuthRequest,
    @Query('countryCode') countryCode?: string,
  ) {
    return this.ageAssuranceService.getStatus(req.user.sub, countryCode);
  }

  @Post('age-assurance/request-verification')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary:
      'Initiate privacy-preserving age assurance (rejects payment-card-only and self-declaration methods)',
  })
  requestVerification(
    @Req() req: AuthRequest,
    @Body() dto: RequestAgeVerificationDto,
  ) {
    return this.ageAssuranceService.requestVerification(req.user.sub, dto);
  }

  @Post('age-assurance/check-access')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary:
      'Check regulated non-sexual content access eligibility (never unlocks explicit sexual content)',
  })
  checkAccess(@Req() req: AuthRequest, @Body() dto: CheckAgeAccessDto) {
    return this.ageAssuranceService.checkAccess(
      req.user.sub,
      dto.category,
      dto.countryCode,
    );
  }

  @Delete('age-assurance/record')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Delete stored age assurance metadata for authenticated user' })
  deleteAgeRecord(@Req() req: AuthRequest) {
    return this.ageAssuranceService.deleteVerificationRecord(req.user.sub);
  }
}
