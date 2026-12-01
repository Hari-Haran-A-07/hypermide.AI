import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { AiService } from './ai.service';
import { ChatRequestDto } from './dto/chat-request.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('AI Chat')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('chat')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('stream')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stream a chat completion via SSE with automatic provider fallback' })
  async streamChat(
    @Body() dto: ChatRequestDto,
    @Req() req: any,
    @Res() res: Response,
  ): Promise<void> {
    const userId: string = req.user.sub;
    await this.aiService.streamChat(dto, res, userId);
  }

  @Get('models')
  @ApiOperation({ summary: 'List supported AI models with capability matrix and configured status' })
  getModels() {
    return this.aiService.getAvailableModels();
  }

  @Get('providers')
  @ApiOperation({ summary: 'List AI providers and their server-side configuration status' })
  getProviders() {
    return this.aiService.getConfiguredProviders();
  }
}
