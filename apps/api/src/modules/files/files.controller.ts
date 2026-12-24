import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FileType } from '@prisma/client';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FilesService } from './files.service';
import { AskDocumentDto, SearchFilesDto } from './dto/files.dto';

interface MulterUploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

interface AuthRequest {
  user: { sub: string };
}

@ApiTags('Files & Documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post('upload')
  @ApiOperation({ summary: 'Upload, validate magic bytes, extract text, chunk, and index a document' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
      required: ['file'],
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  uploadFile(
    @UploadedFile() file: MulterUploadedFile | undefined,
    @Req() req: AuthRequest,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('Uploaded file field "file" is required');
    }
    return this.filesService.uploadAndProcess(req.user.sub, file);
  }

  @Get()
  @ApiOperation({ summary: 'List user uploaded files with processing & embedding metadata' })
  listFiles(@Req() req: AuthRequest, @Query('fileType') fileType?: string) {
    const validType = fileType
      ? (Object.values(FileType) as string[]).includes(fileType.toUpperCase())
        ? (fileType.toUpperCase() as FileType)
        : undefined
      : undefined;
    return this.filesService.listByUser(req.user.sub, validType);
  }

  @Post('search')
  @ApiOperation({ summary: 'Hybrid semantic and keyword search across user uploaded document chunks' })
  searchDocuments(@Body() dto: SearchFilesDto, @Req() req: AuthRequest) {
    return this.filesService.searchChunks(req.user.sub, dto.query, {
      fileIds: dto.fileIds,
      limit: dto.limit,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Inspect file metadata, extraction status, and indexed chunks' })
  getFile(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    return this.filesService.getByUserAndId(req.user.sub, id);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'Download original uploaded file securely' })
  async downloadFile(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthRequest,
    @Res() res: Response,
  ) {
    const payload = await this.filesService.getDownloadPayload(req.user.sub, id);
    res.setHeader('Content-Type', payload.mimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(payload.filename)}"`,
    );
    res.send(payload.buffer);
  }

  @Post(':id/ask')
  @ApiOperation({ summary: 'Ask a grounded question against an uploaded document with chunk citations' })
  askDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AskDocumentDto,
    @Req() req: AuthRequest,
  ) {
    return this.filesService.askDocument(req.user.sub, id, dto.question, {
      model: dto.model,
      budget: dto.budget,
      limit: dto.limit,
    });
  }

  @Post(':id/reindex')
  @ApiOperation({ summary: 'Re-extract and re-index document chunks' })
  reindexFile(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    return this.filesService.reindexFile(req.user.sub, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete user file and remove indexed chunks' })
  deleteFile(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    return this.filesService.deleteFile(req.user.sub, id);
  }
}
