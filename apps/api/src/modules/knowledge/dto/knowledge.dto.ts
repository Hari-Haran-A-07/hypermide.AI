import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export type KnowledgeSourceType = 'memory' | 'document' | 'research' | 'conversation';

export class KnowledgeSearchDto {
  @ApiProperty({ description: 'Search query across memory, documents, research reports, and chat history' })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  query!: string;

  @ApiPropertyOptional({
    isArray: true,
    enum: ['memory', 'document', 'research', 'conversation'],
  })
  @IsOptional()
  @IsArray()
  @IsIn(['memory', 'document', 'research', 'conversation'], { each: true })
  sources?: KnowledgeSourceType[];

  @ApiPropertyOptional({ description: 'Optional file UUIDs to narrow document retrieval' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  fileIds?: string[];

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 30 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;

  @ApiPropertyOptional({ default: 0.05, minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  minScore?: number;

  @ApiPropertyOptional({ description: 'Optional ISO date filter for recent knowledge items' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;
}
