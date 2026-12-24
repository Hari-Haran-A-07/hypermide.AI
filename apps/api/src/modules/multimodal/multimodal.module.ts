import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { FilesModule } from '../files/files.module';
import { ResearchModule } from '../research/research.module';
import { MultimodalController } from './multimodal.controller';
import { MultimodalService } from './multimodal.service';

@Module({
  imports: [AuthModule, AiModule, FilesModule, ResearchModule],
  controllers: [MultimodalController],
  providers: [MultimodalService],
  exports: [MultimodalService],
})
export class MultimodalModule {}
