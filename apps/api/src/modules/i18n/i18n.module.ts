import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { I18nController } from './i18n.controller';
import { MultilingualService } from './multilingual.service';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [I18nController],
  providers: [MultilingualService],
  exports: [MultilingualService],
})
export class I18nModule {}
