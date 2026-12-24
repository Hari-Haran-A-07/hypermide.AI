import { forwardRef, Module } from '@nestjs/common';
import { ContextService } from './context.service';
import { MemoryModule } from '../memory/memory.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [MemoryModule, forwardRef(() => AiModule)],
  providers: [ContextService],
  exports: [ContextService],
})
export class ContextModule {}
