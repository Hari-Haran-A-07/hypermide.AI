import {
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Subscription, SubscriptionStatus, SubscriptionTier } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SecurityService } from '../../shared/security/security.service';
import { CreateCheckoutDto } from './dto/subscriptions.dto';
import {
  EntitlementKey,
  ResearchDepthCap,
  SUBSCRIPTION_PLANS,
  SubscriptionPlanDefinition,
  getPlanDefinition,
} from './plans.catalog';

export interface EffectiveSubscriptionView {
  userId: string;
  tier: SubscriptionTier;
  status: SubscriptionStatus;
  billingProvider: string;
  billingConfigured: boolean;
  isTrialOrPromo: boolean;
  trialCampaignId: string | null;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  trialDaysRemaining: number | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  autoRenew: boolean;
  postTrialTier: SubscriptionTier;
  monthlyTokenBudget: number;
  plan: SubscriptionPlanDefinition;
  explicitSexualContentPermitted: false;
}

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly securityService?: SecurityService,
  ) {}

  isBillingConfigured(): boolean {
    const stripeKey = (this.config.get<string>('STRIPE_SECRET_KEY') ?? '').trim();
    return Boolean(stripeKey && !stripeKey.startsWith('replace-with-'));
  }

  getCatalog(): {
    billingConfigured: boolean;
    billingProvider: string | null;
    plans: SubscriptionPlanDefinition[];
  } {
    const billingConfigured = this.isBillingConfigured();
    return {
      billingConfigured,
      billingProvider: billingConfigured ? 'stripe' : null,
      plans: Object.values(SUBSCRIPTION_PLANS),
    };
  }

  async getEffectiveSubscription(userId: string): Promise<EffectiveSubscriptionView> {
    let record = await this.prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        tier: 'FREE',
        status: 'ACTIVE',
        monthlyTokenBudget: BigInt(SUBSCRIPTION_PLANS.FREE.monthlyTokenBudget),
      },
      update: {},
    });

    const now = new Date();
    // Auto-expire finished trials/promos cleanly back to postTrialTier (FREE) with zero auto-charge
    if (
      record.trialExpiresAt &&
      record.trialExpiresAt <= now &&
      (record.status === 'TRIALING' || record.trialCampaignId !== null)
    ) {
      const revertPlan = getPlanDefinition(record.postTrialTier);
      record = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.subscription.update({
          where: { userId },
          data: {
            tier: record.postTrialTier,
            status: 'EXPIRED',
            autoRenew: false,
            monthlyTokenBudget: BigInt(revertPlan.monthlyTokenBudget),
          },
        });

        await tx.promoRedemption.updateMany({
          where: { userId, status: 'ACTIVE' },
          data: { status: 'EXPIRED', revertedAt: now },
        });

        return updated;
      });

      this.logger.log(
        `Expired trial/promo subscription for user=${userId.slice(0, 8)} reverted cleanly to ${record.tier}`,
      );
    }

    return this.toView(record);
  }

  async hasEntitlement(userId: string, entitlement: EntitlementKey): Promise<boolean> {
    const effective = await this.getEffectiveSubscription(userId);
    return effective.plan.entitlements.includes(entitlement);
  }

  async assertEntitlement(
    userId: string,
    entitlement: EntitlementKey,
    actionDescription?: string,
  ): Promise<EffectiveSubscriptionView> {
    const effective = await this.getEffectiveSubscription(userId);
    if (!effective.plan.entitlements.includes(entitlement)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'SUBSCRIPTION_ENTITLEMENT_REQUIRED',
        currentTier: effective.tier,
        requiredEntitlement: entitlement,
        message: actionDescription
          ? `${actionDescription} requires an upgraded plan tier supporting "${entitlement}".`
          : `Current tier (${effective.tier}) does not include "${entitlement}".`,
      });
    }
    return effective;
  }

  async getResearchMaxDepth(userId: string): Promise<ResearchDepthCap> {
    const effective = await this.getEffectiveSubscription(userId);
    return effective.plan.maxResearchDepth;
  }

  async getMaxConcurrentAgentTasks(userId: string): Promise<number> {
    const effective = await this.getEffectiveSubscription(userId);
    return effective.plan.maxConcurrentAgentTasks;
  }

  async cancelSubscription(userId: string): Promise<EffectiveSubscriptionView> {
    const current = await this.getEffectiveSubscription(userId);
    const now = new Date();

    const updated = await this.prisma.subscription.update({
      where: { userId },
      data: {
        cancelAtPeriodEnd: true,
        autoRenew: false,
        cancelledAt: now,
        status: current.isTrialOrPromo ? 'CANCELLED' : current.status,
      },
    });

    if (this.securityService) {
      void this.securityService.logAuditEvent(
        userId,
        'subscription.cancelled',
        'subscription',
        'SUCCESS',
        { previousTier: current.tier },
      );
    }

    return this.toView(updated);
  }

  async createCheckoutSession(
    userId: string,
    dto: CreateCheckoutDto,
  ): Promise<never> {
    if (!this.isBillingConfigured()) {
      throw new ServiceUnavailableException({
        code: 'BILLING_PROVIDER_UNCONFIGURED',
        requestedTier: dto.tier,
        userId,
        message:
          'No external payment gateway (STRIPE_SECRET_KEY) is configured. Checkout is safely disabled so no unverified charges occur.',
      });
    }

    throw new ServiceUnavailableException({
      code: 'BILLING_CHECKOUT_NOT_IMPLEMENTED_LIVE',
      requestedTier: dto.tier,
      message:
        'Live Stripe Checkout session creation requires configured Stripe Price IDs and verified webhook fulfillment.',
    });
  }

  async handleBillingWebhook(signature?: string): Promise<{ accepted: boolean; reason: string }> {
    const webhookSecret = (this.config.get<string>('STRIPE_WEBHOOK_SECRET') ?? '').trim();
    if (!webhookSecret || webhookSecret.startsWith('replace-with-')) {
      throw new ServiceUnavailableException({
        code: 'BILLING_WEBHOOK_UNCONFIGURED',
        message:
          'STRIPE_WEBHOOK_SECRET is not configured; inbound billing webhook notifications are rejected cleanly.',
      });
    }

    if (!signature) {
      throw new ForbiddenException('Missing webhook signature header.');
    }

    return {
      accepted: false,
      reason: 'Signature verification stub requires verified Stripe SDK payload binding.',
    };
  }

  private toView(record: Subscription): EffectiveSubscriptionView {
    const plan = getPlanDefinition(record.tier);
    const nowMs = Date.now();
    const expiresMs = record.trialExpiresAt ? record.trialExpiresAt.getTime() : null;
    const trialDaysRemaining =
      expiresMs && expiresMs > nowMs
        ? Math.max(1, Math.ceil((expiresMs - nowMs) / (1000 * 60 * 60 * 24)))
        : expiresMs
          ? 0
          : null;

    return {
      userId: record.userId,
      tier: record.tier,
      status: record.status,
      billingProvider: record.billingProvider,
      billingConfigured: this.isBillingConfigured(),
      isTrialOrPromo: record.status === 'TRIALING' || Boolean(record.trialCampaignId),
      trialCampaignId: record.trialCampaignId ?? null,
      trialStartedAt: record.trialStartedAt?.toISOString() ?? null,
      trialExpiresAt: record.trialExpiresAt?.toISOString() ?? null,
      trialDaysRemaining,
      currentPeriodEnd: record.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: record.cancelAtPeriodEnd,
      autoRenew: record.autoRenew,
      postTrialTier: record.postTrialTier,
      monthlyTokenBudget: Number(record.monthlyTokenBudget),
      plan,
      explicitSexualContentPermitted: false,
    };
  }
}
