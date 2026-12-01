// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Deep Research DTOs
// ───────────────────────────────────────────────────────────
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsIn,
  IsBoolean,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class StartResearchDto {
  @ApiProperty({
    example: 'Compare multi-agent LLM orchestration architectures and verification safeguards in 2025-2026',
    description: 'The research question or investigation objective',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  query!: string;

  @ApiPropertyOptional({
    example: 'standard',
    enum: ['quick', 'standard', 'deep'],
    default: 'standard',
  })
  @IsOptional()
  @IsIn(['quick', 'standard', 'deep'])
  depth?: 'quick' | 'standard' | 'deep';

  @ApiPropertyOptional({
    example: 'AI_ML',
    enum: [
      'TECHNOLOGY',
      'AI_ML',
      'SCIENCE',
      'SECURITY',
      'BUSINESS',
      'FINANCE',
      'HEALTHCARE',
      'POLICY',
      'GENERAL',
    ],
  })
  @IsOptional()
  @IsIn([
    'TECHNOLOGY',
    'AI_ML',
    'SCIENCE',
    'SECURITY',
    'BUSINESS',
    'FINANCE',
    'HEALTHCARE',
    'POLICY',
    'GENERAL',
  ])
  domain?: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description: 'Whether to query external search integrations (subject to configuration/network)',
  })
  @IsOptional()
  @IsBoolean()
  includeExternalSearch?: boolean;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Pause for explicit human approval before running external search actions',
  })
  @IsOptional()
  @IsBoolean()
  requireExternalApproval?: boolean;

  @ApiPropertyOptional({
    example: 'balanced',
    enum: ['economy', 'balanced', 'quality'],
    default: 'balanced',
  })
  @IsOptional()
  @IsIn(['economy', 'balanced', 'quality'])
  modelBudget?: 'economy' | 'balanced' | 'quality';

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Save synthesized research takeaways to user persistent memory (requires consent)',
  })
  @IsOptional()
  @IsBoolean()
  saveToMemory?: boolean;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Explicit user consent when saving persistent research memory',
  })
  @IsOptional()
  @IsBoolean()
  consentGiven?: boolean;

  @ApiPropertyOptional({
    example: 'Focus on production reliability and prompt-injection defense',
    description: 'Optional prior context or constraints',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  context?: string;
}

export class ExportResearchQueryDto {
  @ApiPropertyOptional({ enum: ['markdown', 'json'], default: 'markdown' })
  @IsOptional()
  @IsIn(['markdown', 'json'])
  format?: 'markdown' | 'json';
}
