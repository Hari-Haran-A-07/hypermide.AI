import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { R2StorageService } from '../../shared/storage/r2-storage.service';
import { DocumentExtractorService } from './document-extractor.service';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';

@Module({
  imports: [AuthModule, forwardRef(() => AiModule)],
  controllers: [FilesController],
  providers: [FilesService, DocumentExtractorService, R2StorageService],
  exports: [FilesService, DocumentExtractorService],
})
export class FilesModule {}
