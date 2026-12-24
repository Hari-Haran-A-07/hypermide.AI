import {
  BadRequestException,
  Controller,
  Get,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MultimodalService } from './multimodal.service';

interface MulterImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@ApiTags('Capabilities & Multimodal')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('capabilities')
export class MultimodalController {
  constructor(private readonly multimodalService: MultimodalService) {}

  @Get('modalities')
  @ApiOperation({ summary: 'Return truthful runtime status of every AI, document, vision, audio, and video modality' })
  getModalities() {
    return this.multimodalService.getModalitiesMatrix();
  }

  @Post('inspect-image')
  @ApiOperation({ summary: 'Inspect image magic bytes, MIME type, and pixel dimensions safely' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  inspectImage(@UploadedFile() file: MulterImageFile | undefined) {
    if (!file || !file.buffer) {
      throw new BadRequestException('Image file payload "file" is required');
    }
    return this.multimodalService.inspectUploadedImage(
      file.buffer,
      file.originalname,
      file.mimetype,
    );
  }
}
