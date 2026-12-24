import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ChatMessageDto {
  @ApiProperty({ example: 'user', enum: ['system', 'user', 'assistant'] })
  @IsString()
  role: string;

  @ApiProperty({ example: 'Hello, how are you?' })
  @IsString()
  content: string;
}

export class ChatRequestDto {
  @ApiProperty({ type: [ChatMessageDto], description: 'Array of chat messages' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChatMessageDto)
  messages: ChatMessageDto[];

  @ApiProperty({
    example: 'gpt-4o',
    description: "AI model identifier or 'auto' for intent-aware routing",
  })
  @IsString()
  model: string;

  @ApiPropertyOptional({ example: 0.7, description: 'Sampling temperature (0-2)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @ApiPropertyOptional({ example: 4096, description: 'Maximum tokens in response' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(200000)
  maxTokens?: number;

  @ApiPropertyOptional({
    description: 'Optional existing conversation UUID to load context and persist turns',
  })
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @ApiPropertyOptional({ description: 'Optional system prompt override for this completion' })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  systemPrompt?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Persist user and assistant messages when conversationId is provided',
  })
  @IsOptional()
  @IsBoolean()
  persistMessages?: boolean;

  @ApiPropertyOptional({
    example: 'balanced',
    enum: ['economy', 'balanced', 'quality'],
    description: 'Cost/quality budget when model routing is automatic',
  })
  @IsOptional()
  @IsIn(['economy', 'balanced', 'quality'])
  budget?: 'economy' | 'balanced' | 'quality';

  @ApiPropertyOptional({
    example: 'text',
    enum: ['text', 'json'],
    description: 'Desired response format for non-streaming completions',
  })
  @IsOptional()
  @IsIn(['text', 'json'])
  responseFormat?: 'text' | 'json';

  @ApiPropertyOptional({
    example: 'ANTHROPIC',
    enum: ['OPENAI', 'ANTHROPIC', 'GOOGLE', 'DEEPSEEK', 'CUSTOM'],
    description: 'Optional preferred provider constraint',
  })
  @IsOptional()
  @IsIn(['OPENAI', 'ANTHROPIC', 'GOOGLE', 'DEEPSEEK', 'CUSTOM'])
  preferredProvider?: 'OPENAI' | 'ANTHROPIC' | 'GOOGLE' | 'DEEPSEEK' | 'CUSTOM';

  @ApiPropertyOptional({
    default: false,
    description: 'Disable automatic failover to alternate providers when true',
  })
  @IsOptional()
  @IsBoolean()
  disableFallback?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Require vision/image input capability when auto-routing',
  })
  @IsOptional()
  @IsBoolean()
  requireVision?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Require tool-calling / structured capability when auto-routing',
  })
  @IsOptional()
  @IsBoolean()
  requireTools?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Prefer local or self-hosted endpoints for strict privacy isolation',
  })
  @IsOptional()
  @IsBoolean()
  requirePrivacyIsolation?: boolean;

  @ApiPropertyOptional({
    default: true,
    description: 'Enable authorized Knowledge Engine retrieval grounding',
  })
  @IsOptional()
  @IsBoolean()
  enableKnowledge?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: 'Optional user-owned uploaded File UUIDs to ground this turn',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  fileIds?: string[];

  @ApiPropertyOptional({
    description: 'Optional conversation or request ISO language override (e.g. ta, hi, es, ar)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  languageOverride?: string;
}
