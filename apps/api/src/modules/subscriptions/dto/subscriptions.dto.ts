import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SubscriptionTier } from '@prisma/client';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const CHECKOUT_TIERS: SubscriptionTier[] = ['PREMIUM', 'PRO', 'TEAM'];

export class CreateCheckoutDto {
  @ApiProperty({ enum: CHECKOUT_TIERS, description: 'Target paid subscription tier' })
  @IsIn(CHECKOUT_TIERS)
  tier!: SubscriptionTier;

  @ApiPropertyOptional({ description: 'Optional return URL after hosted billing checkout' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  returnUrl?: string;
}

export class RedeemPromoDto {
  @ApiProperty({ description: 'Promotional campaign code (e.g. HYPERMIND_PRO_6M)' })
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  code!: string;

  @ApiPropertyOptional({ description: 'Optional ISO-3166 country code for regional campaign eligibility' })
  @IsOptional()
  @IsString()
  @MaxLength(4)
  countryCode?: string;
}

export class BillingWebhookDto {
  @ApiProperty({ description: 'Webhook event identifier' })
  @IsString()
  @MinLength(3)
  @MaxLength(128)
  eventType!: string;

  @ApiPropertyOptional()
  @IsOptional()
  payload?: Record<string, unknown>;
}
