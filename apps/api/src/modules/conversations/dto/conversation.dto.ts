import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ModelProvider } from '@prisma/client';

export class CreateConversationDto {
  @ApiPropertyOptional({ example: 'Transformer Architecture Analysis', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ example: 'gpt-4o' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string;

  @ApiPropertyOptional({ enum: ModelProvider, example: ModelProvider.OPENAI })
  @IsOptional()
  @IsEnum(ModelProvider)
  provider?: ModelProvider;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  systemPrompt?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Optional ISO language code override for this conversation' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  languageOverride?: string | null;
}

export class UpdateConversationDto {
  @ApiPropertyOptional({ example: 'Renamed Conversation', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isArchived?: boolean;

  @ApiPropertyOptional({ example: 'claude-sonnet-4-20250514' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string;

  @ApiPropertyOptional({ enum: ModelProvider })
  @IsOptional()
  @IsEnum(ModelProvider)
  provider?: ModelProvider;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  systemPrompt?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Optional ISO language code override for this conversation' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  languageOverride?: string | null;
}
