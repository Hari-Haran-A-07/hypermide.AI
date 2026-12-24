import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const VOICE_GENDERS = ['MASCULINE', 'FEMININE'] as const;
export type VoiceGenderInput = (typeof VOICE_GENDERS)[number];

export const INTERACTION_MODES = ['text', 'voice', 'hybrid'] as const;
export type InteractionModeInput = (typeof INTERACTION_MODES)[number];

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ description: 'Preferred UI/chat ISO language code (e.g. en, ta, hi, es, ar)' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  preferredLanguage?: string;

  @ApiPropertyOptional({ description: 'Preferred response language ("auto" or ISO language code)' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  responseLanguage?: string;

  @ApiPropertyOptional({ enum: VOICE_GENDERS, description: 'AI voice gender determining default identity (Mr. Hyper / Mrs. Hyper)' })
  @IsOptional()
  @IsIn(VOICE_GENDERS)
  voiceGender?: VoiceGenderInput;

  @ApiPropertyOptional({ enum: INTERACTION_MODES })
  @IsOptional()
  @IsIn(INTERACTION_MODES)
  interactionMode?: InteractionModeInput;

  @ApiPropertyOptional({ minimum: 0.5, maximum: 2.0 })
  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(2.0)
  speechSpeed?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  voiceId?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'ISO-3166 alpha-2 country code (e.g. IN, US, GB)' })
  @IsOptional()
  @IsString()
  @MaxLength(4)
  countryCode?: string | null;

  @ApiPropertyOptional({ description: 'IANA timezone identifier (e.g. Asia/Kolkata, UTC)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  highContrast?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  reducedMotion?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notificationsEnabled?: boolean;

  @ApiPropertyOptional({ description: 'Explicit opt-in for temporary audio session transcripts' })
  @IsOptional()
  @IsBoolean()
  audioRetentionAllowed?: boolean;
}

export class ChangeNicknameDto {
  @ApiProperty({ description: 'Custom assistant display nickname (subject to 2-change allowance)' })
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  nickname!: string;
}

export class SynthesizeSpeechDto {
  @ApiProperty({ description: 'Text to synthesize via configured TTS provider' })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(12)
  language?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  voiceId?: string;

  @ApiPropertyOptional({ enum: VOICE_GENDERS })
  @IsOptional()
  @IsIn(VOICE_GENDERS)
  voiceGender?: VoiceGenderInput;

  @ApiPropertyOptional({ minimum: 0.5, maximum: 2.0 })
  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(2.0)
  speed?: number;
}

export class TranscribeAudioDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(12)
  language?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  mimeType?: string;

  @ApiPropertyOptional({ description: 'Base64 audio sample when invoking external STT adapter' })
  @IsOptional()
  @IsString()
  @MaxLength(2_000_000)
  audioBase64?: string;
}

export class CreateAudioSessionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(12)
  language?: string;

  @ApiPropertyOptional({ enum: VOICE_GENDERS })
  @IsOptional()
  @IsIn(VOICE_GENDERS)
  voiceGender?: VoiceGenderInput;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  microphonePermissionGranted?: boolean;
}
