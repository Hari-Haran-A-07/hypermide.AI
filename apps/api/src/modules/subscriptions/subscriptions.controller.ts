import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateCheckoutDto, RedeemPromoDto } from './dto/subscriptions.dto';
import { PromotionService } from './promotion.service';
import { SubscriptionsService } from './subscriptions.service';

interface AuthRequest {
  user: { sub: string };
}

@ApiTags('Subscriptions & Promotional Access')
@Controller()
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly promotionService: PromotionService,
  ) {}

  @Get('subscriptions/plans')
  @ApiOperation({ summary: 'List Free, Premium, Pro, BYOK, Team, and Enterprise subscription plans and entitlements' })
  getPlans() {
    return this.subscriptionsService.getCatalog();
  }

  @Get('subscriptions/me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get authenticated user effective subscription, auto-downgrade status, and entitlements' })
  getMySubscription(@Req() req: AuthRequest) {
    return this.subscriptionsService.getEffectiveSubscription(req.user.sub);
  }

  @Post('subscriptions/cancel')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Cancel auto-renewal or active trial cleanly without charging' })
  cancelSubscription(@Req() req: AuthRequest) {
    return this.subscriptionsService.cancelSubscription(req.user.sub);
  }

  @Post('subscriptions/checkout')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Initiate paid checkout session (reports unavailable cleanly when gateway keys are unset)' })
  createCheckout(@Req() req: AuthRequest, @Body() dto: CreateCheckoutDto) {
    return this.subscriptionsService.createCheckoutSession(req.user.sub, dto);
  }

  @Post('subscriptions/webhooks/billing')
  @HttpCode(200)
  @ApiOperation({ summary: 'Billing provider webhook endpoint with signature & secret enforcement' })
  handleWebhook(@Headers('stripe-signature') signature?: string) {
    return this.subscriptionsService.handleBillingWebhook(signature);
  }

  @Get('promotions/campaigns')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List active inclusive promotional Pro campaigns and user redemption status' })
  async getCampaigns(@Req() req: AuthRequest) {
    const campaigns = await this.promotionService.listCampaigns(req.user.sub);
    return { campaigns };
  }

  @Post('promotions/redeem')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Redeem an eligible promotional code (e.g. HYPERMIND_PRO_6M) once per account' })
  redeemPromo(@Req() req: AuthRequest, @Body() dto: RedeemPromoDto) {
    return this.promotionService.redeemPromo(req.user.sub, dto);
  }
}
