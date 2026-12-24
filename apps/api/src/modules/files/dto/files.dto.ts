import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class SearchFilesDto {
  @ApiProperty({ description: 'Search query across user uploaded document chunks' })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  query!: string;

  @ApiPropertyOptional({ description: 'Optional list of file UUIDs to restrict search' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  fileIds?: string[];

  @ApiPropertyOptional({ default: 8, minimum: 1, maximum: 30 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;
}

export class AskDocumentDto {
  @ApiProperty({ description: 'Question to answer strictly grounded in this document' })
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  question!: string;

  @ApiPropertyOptional({ description: 'Optional model ID or auto' })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({ enum: ['economy', 'balanced', 'quality'] })
  @IsOptional()
  @IsIn(['economy', 'balanced', 'quality'])
  budget?: 'economy' | 'balanced' | 'quality';

  @ApiPropertyOptional({ default: 6, minimum: 1, maximum: 15 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(15)
  limit?: number;
}
