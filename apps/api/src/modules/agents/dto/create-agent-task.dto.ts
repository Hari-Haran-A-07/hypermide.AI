import { IsString, IsNotEmpty, IsOptional, MaxLength, IsIn } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateAgentTaskDto {
  @ApiProperty({
    example: 'RESEARCH',
    description: 'Type of agent to execute the task',
    enum: [
      'RESEARCH', 'CODING', 'CINEMA', 'CREATIVE', 'DATA_ANALYSIS',
      'SECURITY', 'VERIFICATION',
      // Legacy compat
      'MATH', 'EDUCATION', 'BUSINESS', 'DATA', 'ASSISTANT',
    ],
  })
  @IsString()
  @IsNotEmpty()
  agentType!: string;

  @ApiProperty({
    example: 'Analyze the latest trends in AI safety research',
    description: 'Goal or objective for the agent to accomplish',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  goal!: string;

  @ApiPropertyOptional({
    example: 'Focus on papers published in 2024-2025',
    description: 'Additional context for the task',
  })
  @IsString()
  @IsOptional()
  @MaxLength(10000)
  context?: string | undefined;

  @ApiPropertyOptional({
    example: 'HIGH',
    description: 'Task priority',
    enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
  })
  @IsString()
  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  priority?: string | undefined;
}
