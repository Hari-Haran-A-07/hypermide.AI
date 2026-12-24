import { Global, Module } from '@nestjs/common';
import { IdentityService } from './identity.service';
import { PersonalizationController } from './personalization.controller';
import { VoiceService } from './voice.service';

@Global()
@Module({
  controllers: [PersonalizationController],
  providers: [IdentityService, VoiceService],
  exports: [IdentityService, VoiceService],
})
export class PersonalizationModule {}
