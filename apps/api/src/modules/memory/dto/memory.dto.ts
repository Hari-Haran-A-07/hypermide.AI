// ───────────────────────────────────────────────────────────
// HYPERMIND AI — Day 6: Memory Request DTOs
// ───────────────────────────────────────────────────────────
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsNumber,
  IsArray,
  MaxLength,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MemoryType, MemoryScope } from '../types';

export class CreateMemoryDto {
  @ApiProperty({
    example: 'User prefers TypeScript and NestJS for backend services',
    description: 'Memory content to store',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  content!: string;

  @ApiPropertyOptional({
    enum: MemoryType,
    default: MemoryType.FACT,
  })
  @IsOptional()
  @IsEnum(MemoryType)
  type?: MemoryType;

  @ApiPropertyOptional({
    enum: MemoryScope,
    default: MemoryScope.LONG_TERM,
  })
  @IsOptional()
  @IsEnum(MemoryScope)
  scope?: MemoryScope;

  @ApiPropertyOptional({ example: 'user_explicit' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  source?: string;

  @ApiPropertyOptional({ example: 0.95, minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidence?: number;

  @ApiPropertyOptional({ type: [String], example: ['typescript', 'backend'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    example: true,
    description: 'Explicit user consent for sensitive or permanent memory storage',
  })
  @IsOptional()
  @IsBoolean()
  consentGiven?: boolean;
}

export class UpdateMemoryDto {
  @ApiPropertyOptional({ example: 'Updated preference note' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  content?: string;

  @ApiPropertyOptional({ enum: MemoryType })
  @IsOptional()
  @IsEnum(MemoryType)
  type?: MemoryType;

  @ApiPropertyOptional({ enum: MemoryScope })
  @IsOptional()
  @IsEnum(MemoryScope)
  scope?: MemoryScope;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidence?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  consentGiven?: boolean;
}
