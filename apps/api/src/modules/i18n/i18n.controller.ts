import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MultilingualService } from './multilingual.service';

export class DetectLanguageDto {
  @ApiProperty({ description: 'Text sample to classify language and script direction' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  text!: string;
}

@ApiTags('Global Multilingual Engine')
@Controller('i18n')
export class I18nController {
  constructor(private readonly multilingualService: MultilingualService) {}

  @Get('languages')
  @ApiOperation({ summary: 'List supported platform languages, script directions (LTR/RTL), and honest verification tiers' })
  listLanguages() {
    return {
      total: this.multilingualService.listSupportedLanguages().length,
      languages: this.multilingualService.listSupportedLanguages(),
    };
  }

  @Post('detect')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Detect primary/mixed language script and text direction' })
  detectLanguage(@Body() dto: DetectLanguageDto) {
    return this.multilingualService.detectLanguage(dto.text);
  }
}
