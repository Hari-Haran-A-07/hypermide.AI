import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AiVoiceGender } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ChangeNicknameDto,
  CreateAudioSessionDto,
  SynthesizeSpeechDto,
  TranscribeAudioDto,
  UpdatePreferencesDto,
} from './dto/personalization.dto';
import { IdentityService } from './identity.service';
import { VoiceService } from './voice.service';

interface AuthRequest {
  user: { sub: string };
}

@ApiTags('Personalization, Identity & Voice')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class PersonalizationController {
  constructor(
    private readonly identityService: IdentityService,
    private readonly voiceService: VoiceService,
  ) {}

  @Get('preferences')
  @ApiOperation({ summary: 'Get authenticated user language, identity, voice, accessibility, and privacy preferences' })
  getPreferences(@Req() req: AuthRequest) {
    return this.identityService.getOrCreatePreferences(req.user.sub);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update authenticated user language, voice gender (Mr./Mrs. Hyper), region, or accessibility settings' })
  updatePreferences(@Req() req: AuthRequest, @Body() dto: UpdatePreferencesDto) {
    return this.identityService.updatePreferences(req.user.sub, dto);
  }

  @Post('preferences/nickname')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set custom assistant nickname (server-enforced limit of 2 changes per account)' })
  changeNickname(@Req() req: AuthRequest, @Body() dto: ChangeNicknameDto) {
    return this.identityService.changeNickname(req.user.sub, dto);
  }

  @Post('preferences/reset-identity')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore default Mr. Hyper / Mrs. Hyper name (preserves used nickname-change count)' })
  resetIdentity(@Req() req: AuthRequest) {
    return this.identityService.resetNickname(req.user.sub);
  }

  @Get('voice/capabilities')
  @ApiOperation({ summary: 'Report real STT/TTS provider readiness and browser speech fallback status' })
  getVoiceCapabilities() {
    return this.voiceService.getCapabilities();
  }

  @Get('voice/catalog')
  @ApiQuery({ name: 'language', required: false, type: String })
  @ApiQuery({ name: 'gender', required: false, enum: ['MASCULINE', 'FEMININE'] })
  @ApiOperation({ summary: 'List masculine (Mr. Hyper) and feminine (Mrs. Hyper) voice catalog entries' })
  getVoiceCatalog(
    @Query('language') language?: string,
    @Query('gender') gender?: AiVoiceGender,
  ) {
    return {
      voices: this.voiceService.listVoices(language, gender),
    };
  }

  @Post('voice/transcribe')
  @HttpCode(200)
  @ApiOperation({ summary: 'Transcribe audio via external STT when configured, otherwise reports honest unavailability' })
  transcribe(@Req() req: AuthRequest, @Body() dto: TranscribeAudioDto) {
    return this.voiceService.transcribeAudio(req.user.sub, dto);
  }

  @Post('voice/synthesize')
  @HttpCode(200)
  @ApiOperation({ summary: 'Synthesize speech via external TTS when configured, after content safety check' })
  synthesize(@Req() req: AuthRequest, @Body() dto: SynthesizeSpeechDto) {
    return this.voiceService.synthesizeSpeech(req.user.sub, dto);
  }

  @Post('voice/sessions')
  @ApiOperation({ summary: 'Create user-owned voice interaction session with explicit microphone permission status' })
  createAudioSession(@Req() req: AuthRequest, @Body() dto: CreateAudioSessionDto) {
    return this.voiceService.createSession(req.user.sub, dto);
  }

  @Post('voice/sessions/:id/stop')
  @HttpCode(200)
  @ApiOperation({ summary: 'Interrupt and stop an active user-owned voice session' })
  stopAudioSession(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.voiceService.stopSession(req.user.sub, id);
  }

  @Delete('voice/data')
  @ApiOperation({ summary: 'Delete all in-memory user audio session records' })
  deleteAudioData(@Req() req: AuthRequest) {
    return this.voiceService.deleteUserAudioData(req.user.sub);
  }
}
