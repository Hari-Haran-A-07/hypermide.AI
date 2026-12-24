import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import { Prisma, PromoCampaign } from '@prisma/client';
import Redis from 'ioredis';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { SecurityService } from '../../shared/security/security.service';
import { RedeemPromoDto } from './dto/subscriptions.dto';
import { EffectiveSubscriptionView, SubscriptionsService } from './subscriptions.service';

export const DEFAULT_PROMO_CODE = 'HYPERMIND_PRO_6M';

export interface PromoCampaignView {
  code: string;
  name: string;
  description: string | null;
  grantTier: string;
  durationMonths: number;
  inclusiveAllUsers: boolean;
  requiresEmailVerified: boolean;
  isActive: boolean;
  alreadyRedeemed: boolean;
  redemptionStatus: string | null;
  redemptionExpiresAt: string | null;
  noAutoChargePolicy: string;
}

@Injectable()
export class PromotionService {
  private readonly logger = new Logger(PromotionService.name);
  private readonly localAttemptCounters = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly subscriptionsService: SubscriptionsService,
    @Optional() @InjectRedis() private readonly redis?: Redis,
    @Optional() private readonly securityService?: SecurityService,
  ) {}

  async ensureDefaultCampaign(): Promise<PromoCampaign> {
    return this.prisma.promoCampaign.upsert({
      where: { code: DEFAULT_PROMO_CODE },
      create: {
        code: DEFAULT_PROMO_CODE,
        name: 'HYPERMIND Global 6-Month Pro Access',
        description:
          'Inclusive 6-month promotional Pro trial open once per eligible account. Reverts automatically to Free with no auto-charge unless the user explicitly upgrades.',
        grantTier: 'PRO',
        durationMonths: 6,
        inclusiveAllUsers: true,
        requiresEmailVerified: false,
        isActive: true,
        monthlyTokenQuota: BigInt(1_000_000),
      },
      update: {
        // Preserve manual admin overrides on existing row without weakening defaults
      },
    });
  }

  async listCampaigns(userId: string): Promise<PromoCampaignView[]> {
    await this.ensureDefaultCampaign();

    const campaigns = await this.prisma.promoCampaign.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    const userRedemptions = await this.prisma.promoRedemption.findMany({
      where: { userId },
    });

    const redemptionByCampaign = new Map(userRedemptions.map((r) => [r.campaignId, r]));

    return campaigns.map((campaign) => {
      const redemption = redemptionByCampaign.get(campaign.id);
      return {
        code: campaign.code,
        name: campaign.name,
        description: campaign.description,
        grantTier: campaign.grantTier,
        durationMonths: campaign.durationMonths,
        inclusiveAllUsers: campaign.inclusiveAllUsers,
        requiresEmailVerified: campaign.requiresEmailVerified,
        isActive: campaign.isActive,
        alreadyRedeemed: Boolean(redemption),
        redemptionStatus: redemption?.status ?? null,
        redemptionExpiresAt: redemption?.expiresAt.toISOString() ?? null,
        noAutoChargePolicy:
          'Automatic downgrade to FREE when promotional access ends; never auto-charges without explicit billing consent.',
      };
    });
  }

  async redeemPromo(
    userId: string,
    dto: RedeemPromoDto,
  ): Promise<{
    redeemed: true;
    campaignCode: string;
    durationMonths: number;
    activatedAt: string;
    expiresAt: string;
    autoRenew: false;
    postTrialTier: 'FREE';
    subscription: EffectiveSubscriptionView;
  }> {
    await this.enforceAttemptRateLimit(userId);
    await this.ensureDefaultCampaign();

    const normalizedCode = dto.code.trim().toUpperCase();
    const campaign = await this.prisma.promoCampaign.findUnique({
      where: { code: normalizedCode },
    });

    if (!campaign || !campaign.isActive) {
      throw new BadRequestException('Invalid or inactive promotional code.');
    }

    const now = new Date();
    if (campaign.startsAt > now || (campaign.endsAt && campaign.endsAt <= now)) {
      throw new BadRequestException('Promotional campaign is outside its active redemption window.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, emailVerified: true, createdAt: true },
    });

    if (!user) {
      throw new BadRequestException('User account not found.');
    }

    if (campaign.requiresEmailVerified && !user.emailVerified) {
      throw new BadRequestException(
        'Email verification is required before redeeming this promotional campaign.',
      );
    }

    if (campaign.maxAccountAgeDays !== null) {
      const accountAgeDays =
        (now.getTime() - user.createdAt.getTime()) / (1000 * 60 * 60 * 24);
      if (accountAgeDays > campaign.maxAccountAgeDays) {
        throw new BadRequestException('Account is outside the campaign eligibility window.');
      }
    }

    if (Array.isArray(campaign.eligibleCountries) && campaign.eligibleCountries.length > 0) {
      const allowedCountries = campaign.eligibleCountries
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim().toUpperCase());

      let userCountry = dto.countryCode?.trim().toUpperCase();
      if (!userCountry) {
        const pref = await this.prisma.userPreference.findUnique({
          where: { userId },
          select: { countryCode: true },
        });
        userCountry = pref?.countryCode?.trim().toUpperCase() || undefined;
      }

      if (!userCountry || !allowedCountries.includes(userCountry)) {
        throw new BadRequestException(
          'This promotional campaign is not available in the selected country.',
        );
      }
    }

    const existingRedemption = await this.prisma.promoRedemption.findUnique({
      where: {
        userId_campaignId: {
          userId,
          campaignId: campaign.id,
        },
      },
    });

    if (existingRedemption) {
      throw new BadRequestException(
        'This promotional campaign has already been redeemed by your account.',
      );
    }

    const activatedAt = new Date();
    const expiresAt = addUtcCalendarMonths(activatedAt, campaign.durationMonths);

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.promoRedemption.create({
          data: {
            userId,
            campaignId: campaign.id,
            status: 'ACTIVE',
            activatedAt,
            expiresAt,
            metadata: {
              inclusiveAllUsers: campaign.inclusiveAllUsers,
              countryCode: dto.countryCode?.trim().toUpperCase() ?? null,
            } as Prisma.InputJsonValue,
          },
        });

        await tx.subscription.upsert({
          where: { userId },
          create: {
            userId,
            tier: campaign.grantTier,
            status: 'TRIALING',
            billingProvider: 'promo',
            trialCampaignId: campaign.id,
            trialStartedAt: activatedAt,
            trialExpiresAt: expiresAt,
            currentPeriodEnd: expiresAt,
            autoRenew: false,
            postTrialTier: 'FREE',
            monthlyTokenBudget: campaign.monthlyTokenQuota,
          },
          update: {
            tier: campaign.grantTier,
            status: 'TRIALING',
            billingProvider: 'promo',
            trialCampaignId: campaign.id,
            trialStartedAt: activatedAt,
            trialExpiresAt: expiresAt,
            currentPeriodEnd: expiresAt,
            cancelAtPeriodEnd: false,
            cancelledAt: null,
            autoRenew: false,
            postTrialTier: 'FREE',
            monthlyTokenBudget: campaign.monthlyTokenQuota,
          },
        });
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new BadRequestException(
          'This promotional campaign has already been redeemed by your account.',
        );
      }
      throw err;
    }

    if (this.securityService) {
      void this.securityService.logAuditEvent(
        userId,
        'promotion.redeemed',
        `campaign:${campaign.code}`,
        'SUCCESS',
        {
          grantTier: campaign.grantTier,
          durationMonths: campaign.durationMonths,
          expiresAt: expiresAt.toISOString(),
        },
      );
    }

    this.logger.log(
      `Promo ${campaign.code} activated for user=${userId.slice(0, 8)} until ${expiresAt.toISOString()}`,
    );

    const subscription = await this.subscriptionsService.getEffectiveSubscription(userId);
    return {
      redeemed: true,
      campaignCode: campaign.code,
      durationMonths: campaign.durationMonths,
      activatedAt: activatedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      autoRenew: false,
      postTrialTier: 'FREE',
      subscription,
    };
  }

  private async enforceAttemptRateLimit(userId: string): Promise<void> {
    const maxAttempts = 6;
    const windowSeconds = 600;

    if (this.redis) {
      try {
        const key = `promo_attempts:${userId}`;
        const count = await this.redis.incr(key);
        if (count === 1) {
          await this.redis.expire(key, windowSeconds);
        }
        if (count > maxAttempts) {
          throw new HttpException(
            'Too many promotional redemption attempts. Please wait a few minutes.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        return;
      } catch (err) {
        if (err instanceof HttpException) {
          throw err;
        }
        // Fallback to local memory counter if Redis unavailable
      }
    }

    const now = Date.now();
    const current = this.localAttemptCounters.get(userId);
    if (!current || current.resetAt <= now) {
      this.localAttemptCounters.set(userId, {
        count: 1,
        resetAt: now + windowSeconds * 1000,
      });
      return;
    }

    current.count += 1;
    if (current.count > maxAttempts) {
      throw new HttpException(
        'Too many promotional redemption attempts. Please wait a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}

export function addUtcCalendarMonths(startDate: Date, months: number): Date {
  const year = startDate.getUTCFullYear();
  const month = startDate.getUTCMonth();
  const day = startDate.getUTCDate();
  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, normalizedMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      normalizedMonth,
      clampedDay,
      startDate.getUTCHours(),
      startDate.getUTCMinutes(),
      startDate.getUTCSeconds(),
      startDate.getUTCMilliseconds(),
    ),
  );
}
