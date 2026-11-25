import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

export interface PresignedUploadUrl {
  uploadUrl: string;
  fileKey: string;
  publicUrl: string;
  expiresIn: number;
}

@Injectable()
export class R2StorageService {
  private readonly logger = new Logger(R2StorageService.name);
  private s3: S3Client;
  private bucket: string;
  private publicBaseUrl: string;

  constructor(private config: ConfigService) {
    const accountId = this.config.get<string>('R2_ACCOUNT_ID');
    this.bucket = this.config.get<string>('R2_BUCKET_NAME') ?? 'hypermind-files';
    this.publicBaseUrl = this.config.get<string>('R2_PUBLIC_URL') ?? '';

    this.s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: this.config.get<string>('R2_ACCESS_KEY_ID') ?? '',
        secretAccessKey: this.config.get<string>('R2_SECRET_ACCESS_KEY') ?? '',
      },
    });
  }

  async generatePresignedUploadUrl(
    userId: string,
    filename: string,
    mimeType: string,
    maxSizeBytes = 50 * 1024 * 1024, // 50MB
  ): Promise<PresignedUploadUrl> {
    const ext = filename.split('.').pop() ?? 'bin';
    const fileKey = `users/${userId}/${randomUUID()}.${ext}`;

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
      ContentType: mimeType,
      ContentLength: maxSizeBytes,
      Metadata: { userId, originalName: filename },
    });

    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 3600 });
    const publicUrl = `${this.publicBaseUrl}/${fileKey}`;

    this.logger.log(`Generated presigned URL for user=${userId} key=${fileKey}`);

    return { uploadUrl, fileKey, publicUrl, expiresIn: 3600 };
  }

  async generatePresignedDownloadUrl(fileKey: string, expiresIn = 3600): Promise<string> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: fileKey });
    return getSignedUrl(this.s3, command, { expiresIn });
  }

  async deleteFile(fileKey: string): Promise<void> {
    const command = new DeleteObjectCommand({ Bucket: this.bucket, Key: fileKey });
    await this.s3.send(command);
    this.logger.log(`Deleted file: ${fileKey}`);
  }

  async getFileStream(fileKey: string): Promise<NodeJS.ReadableStream> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: fileKey });
    const response = await this.s3.send(command);
    return response.Body as NodeJS.ReadableStream;
  }
}
