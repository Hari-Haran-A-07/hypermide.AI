import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';

@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}

  async listByUser(userId: string) {
    return this.prisma.file.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async recordUpload(
    userId: string,
    data: { filename: string; mimeType: string; fileType: any; sizeBytes: bigint; r2Key: string; r2Url?: string },
  ) {
    return this.prisma.file.create({
      data: { userId, ...data },
    });
  }
}
