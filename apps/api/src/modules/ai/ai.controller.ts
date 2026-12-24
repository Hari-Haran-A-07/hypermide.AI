import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ModelProvider } from '@prisma/client';
import { Request, Response } from 'express';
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
    @Req() req: Request & { user: { sub: string } },
    @Res() res: Response,
  ): Promise<void> {
    const userId: string = req.user.sub;
    await this.aiService.streamChat(dto, res, userId, req);
  }

  @Post('completions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Execute a non-streaming chat completion with context and persistence' })
  async completeChat(
    @Body() dto: ChatRequestDto,
    @Req() req: { user: { sub: string } },
  ) {
    return this.aiService.completeChat(dto, req.user.sub);
  }

  @Get('models')
  @ApiOperation({ summary: 'List supported AI models with capability matrix and configured status' })
  getModels() {
    return this.aiService.getAvailableModels();
  }

  @Get('providers')
  @ApiOperation({ summary: 'List AI providers, configuration state, and live circuit-breaker health metrics' })
  getProviders() {
    return this.aiService.getConfiguredProviders();
  }

  @Get('providers/:provider/probe')
  @ApiOperation({ summary: 'Probe live provider authentication & model discovery when configured' })
  probeProvider(@Param('provider') providerRaw: string) {
    const normalized = providerRaw.toUpperCase();
    const provider = (
      [
        ModelProvider.OPENAI,
        ModelProvider.ANTHROPIC,
        ModelProvider.GOOGLE,
        ModelProvider.DEEPSEEK,
        ModelProvider.CUSTOM,
      ] as const
    ).find((p) => p === normalized);
    if (!provider) {
      throw new BadRequestException(`Unsupported provider: ${providerRaw}`);
    }
    return this.aiService.probeProviderHealth(provider);
  }

  @Get('routing/classify')
  @ApiOperation({ summary: 'Inspect intent classification and healthy model recommendation for a prompt' })
  @ApiQuery({ name: 'prompt', required: false })
  @ApiQuery({ name: 'budget', required: false, enum: ['economy', 'balanced', 'quality'] })
  @ApiQuery({ name: 'preferredProvider', required: false })
  @ApiQuery({ name: 'disableFallback', required: false, type: Boolean })
  @ApiQuery({ name: 'requireVision', required: false, type: Boolean })
  @ApiQuery({ name: 'requireTools', required: false, type: Boolean })
  @ApiQuery({ name: 'requirePrivacyIsolation', required: false, type: Boolean })
  previewRouting(
    @Query('prompt') prompt?: string,
    @Query('budget') budget?: 'economy' | 'balanced' | 'quality',
    @Query('preferredProvider') preferredProvider?: string,
    @Query('disableFallback') disableFallback?: string,
    @Query('requireVision') requireVision?: string,
    @Query('requireTools') requireTools?: string,
    @Query('requirePrivacyIsolation') requirePrivacyIsolation?: string,
  ) {
    const validBudget: 'economy' | 'balanced' | 'quality' =
      budget === 'economy' || budget === 'quality' ? budget : 'balanced';
    const providerConstraint = preferredProvider
      ? (preferredProvider.toUpperCase() as ModelProvider)
      : undefined;
    const constraints = {
      preferredProvider: providerConstraint,
      disableFallback: disableFallback === 'true',
      requireVision: requireVision === 'true',
      requireTools: requireTools === 'true',
      requirePrivacyIsolation: requirePrivacyIsolation === 'true',
    };

    if (prompt && prompt.trim().length > 0) {
      const classification = this.aiService.classifyTask(
        [{ role: 'user', content: prompt.trim() }],
        { requireVision: constraints.requireVision },
      );
      const recommendedModel = this.aiService.selectBestModel(
        classification.task,
        validBudget,
        false,
        constraints,
      );
      return {
        mode: 'auto',
        task: classification.task,
        confidence: classification.confidence,
        reason: classification.reason,
        recommendedModel,
        provider: this.aiService.detectProvider(recommendedModel),
        fallbackDisabled: constraints.disableFallback,
        providers: this.aiService.getConfiguredProviders(),
      };
    }

    return {
      mode: 'auto',
      providers: this.aiService.getConfiguredProviders(),
      recommendedByTask: {
        coding: this.aiService.selectBestModel('coding', validBudget, false, constraints),
        debugging: this.aiService.selectBestModel('debugging', validBudget, false, constraints),
        math: this.aiService.selectBestModel('math', validBudget, false, constraints),
        data_analysis: this.aiService.selectBestModel('data_analysis', validBudget, false, constraints),
        research: this.aiService.selectBestModel('research', validBudget, false, constraints),
        document_analysis: this.aiService.selectBestModel('document_analysis', validBudget, false, constraints),
        creative_writing: this.aiService.selectBestModel('creative_writing', validBudget, false, constraints),
        cinema: this.aiService.selectBestModel('cinema', validBudget, false, constraints),
        image_understanding: this.aiService.selectBestModel('image_understanding', validBudget, false, constraints),
        summarization: this.aiService.selectBestModel('summarization', 'economy', false, constraints),
        verification: this.aiService.selectBestModel('verification', validBudget, false, constraints),
        fast: this.aiService.selectBestModel('fast', 'economy', false, constraints),
      },
    };
  }
}
