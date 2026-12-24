import { Global, Module } from '@nestjs/common';
import { PromotionService } from './promotion.service';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Global()
@Module({
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, PromotionService],
  exports: [SubscriptionsService, PromotionService],
})
export class SubscriptionsModule {}
