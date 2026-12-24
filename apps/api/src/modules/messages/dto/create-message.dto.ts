import { IsEnum, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ModelProvider } from '@prisma/client';

export class CreateMessageDto {
  @ApiProperty({
    example: 'USER',
    enum: ['USER', 'ASSISTANT', 'SYSTEM', 'TOOL', 'user', 'assistant', 'system', 'tool'],
  })
  @IsString()
  @IsIn(['USER', 'ASSISTANT', 'SYSTEM', 'TOOL', 'user', 'assistant', 'system', 'tool'])
  role: string;

  @ApiProperty({ example: 'Explain attention heads in transformers.' })
  @IsString()
  @MinLength(1)
  @MaxLength(100000)
  content: string;

  @ApiPropertyOptional({ example: 'gpt-4o' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string;

  @ApiPropertyOptional({ enum: ModelProvider })
  @IsOptional()
  @IsEnum(ModelProvider)
  provider?: ModelProvider;
}
