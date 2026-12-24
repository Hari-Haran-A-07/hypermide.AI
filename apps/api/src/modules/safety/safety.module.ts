import { Global, Module } from '@nestjs/common';
import { AgeAssuranceService } from './age-assurance.service';
import { ContentSafetyService } from './content-safety.service';
import { SafetyController } from './safety.controller';

@Global()
@Module({
  controllers: [SafetyController],
  providers: [ContentSafetyService, AgeAssuranceService],
  exports: [ContentSafetyService, AgeAssuranceService],
})
export class SafetyModule {}
