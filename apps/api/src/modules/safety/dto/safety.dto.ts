import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const MODERATION_CHANNELS = [
  'chat',
  'research',
  'knowledge',
  'file_qa',
  'agent',
  'voice',
  'image',
] as const;

export type ModerationChannel = (typeof MODERATION_CHANNELS)[number];

export const AGE_VERIFICATION_METHODS = [
  'third_party_id_provider',
  'digital_identity_wallet',
  'age_estimation_provider',
  'government_id_portal',
  'payment_card',
  'self_declaration',
] as const;

export type AgeVerificationMethod = (typeof AGE_VERIFICATION_METHODS)[number];

export const AGE_GATED_CATEGORIES = [
  'explicit_sexual_content',
  'explicit_nudity',
  'alcohol_regulated',
  'gambling_regulated',
  'regulated_non_sexual_research',
  'standard',
] as const;

export type AgeGatedCategory = (typeof AGE_GATED_CATEGORIES)[number];

export class ModerateContentDto {
  @ApiProperty({ description: 'Text content to check against global safety policies' })
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  text!: string;

  @ApiProperty({ enum: MODERATION_CHANNELS, default: 'chat' })
  @IsIn(MODERATION_CHANNELS)
  channel: ModerationChannel = 'chat';

  @ApiPropertyOptional({ description: 'Optional ISO language code (auto-detected if omitted)' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  language?: string;

  @ApiPropertyOptional({ description: 'Optional ISO-3166 country code' })
  @IsOptional()
  @IsString()
  @MaxLength(4)
  countryCode?: string;
}

export class RequestAgeVerificationDto {
  @ApiProperty({
    enum: AGE_VERIFICATION_METHODS,
    description: 'Privacy-preserving third-party verification method (payment_card and self_declaration are rejected)',
  })
  @IsIn(AGE_VERIFICATION_METHODS)
  method!: AgeVerificationMethod;

  @ApiProperty({ description: 'Explicit user consent for third-party age-token exchange' })
  @IsBoolean()
  consentAccepted!: boolean;

  @ApiPropertyOptional({ description: 'ISO-3166 alpha-2 country code (e.g. US, GB, DE, IN)' })
  @IsOptional()
  @IsString()
  @MaxLength(4)
  countryCode?: string;

  @ApiPropertyOptional({ description: 'Optional regional verification provider hint' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  providerHint?: string;
}

export class CheckAgeAccessDto {
  @ApiProperty({ enum: AGE_GATED_CATEGORIES })
  @IsIn(AGE_GATED_CATEGORIES)
  category!: AgeGatedCategory;

  @ApiPropertyOptional({ description: 'Optional ISO-3166 country code' })
  @IsOptional()
  @IsString()
  @MaxLength(4)
  countryCode?: string;
}
