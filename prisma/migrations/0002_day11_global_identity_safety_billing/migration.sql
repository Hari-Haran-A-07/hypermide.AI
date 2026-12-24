-- HYPERMIND AI Day 11 Additive Reversible Schema Migration
-- Adds PREMIUM tier, subscription trial lifecycle metadata, user_preferences,
-- age_assurance_records, promo_campaigns, and promo_redemptions.

ALTER TYPE "SubscriptionTier" ADD VALUE IF NOT EXISTS 'PREMIUM';

CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'TRIALING', 'EXPIRED', 'CANCELLED', 'PAST_DUE');
CREATE TYPE "AiVoiceGender" AS ENUM ('MASCULINE', 'FEMININE');
CREATE TYPE "AgeAssuranceState" AS ENUM ('NOT_REQUIRED', 'NOT_VERIFIED', 'PENDING', 'VERIFIED', 'FAILED', 'EXPIRED', 'RESTRICTED');

ALTER TABLE "subscriptions"
  ADD COLUMN IF NOT EXISTS "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "billingProvider" TEXT NOT NULL DEFAULT 'internal',
  ADD COLUMN IF NOT EXISTS "externalSubscriptionId" TEXT,
  ADD COLUMN IF NOT EXISTS "trialCampaignId" TEXT,
  ADD COLUMN IF NOT EXISTS "trialStartedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "trialExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "autoRenew" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "postTrialTier" "SubscriptionTier" NOT NULL DEFAULT 'FREE',
  ADD COLUMN IF NOT EXISTS "metadata" JSONB;

CREATE TABLE IF NOT EXISTS "user_preferences" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "preferredLanguage" TEXT NOT NULL DEFAULT 'en',
  "responseLanguage" TEXT NOT NULL DEFAULT 'auto',
  "voiceGender" "AiVoiceGender" NOT NULL DEFAULT 'MASCULINE',
  "assistantNickname" TEXT,
  "nicknameChangesUsed" INTEGER NOT NULL DEFAULT 0,
  "nicknameChangesLimit" INTEGER NOT NULL DEFAULT 2,
  "nicknameHistory" JSONB,
  "interactionMode" TEXT NOT NULL DEFAULT 'text',
  "speechSpeed" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  "voiceId" TEXT,
  "countryCode" TEXT,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "highContrast" BOOLEAN NOT NULL DEFAULT false,
  "reducedMotion" BOOLEAN NOT NULL DEFAULT false,
  "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
  "audioRetentionAllowed" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_preferences_userId_key" ON "user_preferences"("userId");

CREATE TABLE IF NOT EXISTS "age_assurance_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "countryCode" TEXT NOT NULL DEFAULT 'GLOBAL',
  "minimumAgeRequired" INTEGER NOT NULL DEFAULT 18,
  "state" "AgeAssuranceState" NOT NULL DEFAULT 'NOT_REQUIRED',
  "method" TEXT,
  "providerName" TEXT,
  "assuranceTokenHash" TEXT,
  "consentRecordedAt" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "retentionExpiresAt" TIMESTAMP(3),
  "failureReason" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "age_assurance_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "age_assurance_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "age_assurance_records_userId_key" ON "age_assurance_records"("userId");

CREATE TABLE IF NOT EXISTS "promo_campaigns" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "grantTier" "SubscriptionTier" NOT NULL DEFAULT 'PRO',
  "durationMonths" INTEGER NOT NULL DEFAULT 6,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt" TIMESTAMP(3),
  "eligibleCountries" JSONB,
  "maxAccountAgeDays" INTEGER,
  "requiresEmailVerified" BOOLEAN NOT NULL DEFAULT false,
  "inclusiveAllUsers" BOOLEAN NOT NULL DEFAULT true,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "monthlyTokenQuota" BIGINT NOT NULL DEFAULT 1000000,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promo_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "promo_campaigns_code_key" ON "promo_campaigns"("code");

CREATE TABLE IF NOT EXISTS "promo_redemptions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revertedAt" TIMESTAMP(3),
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promo_redemptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promo_redemptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "promo_redemptions_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "promo_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "promo_redemptions_userId_campaignId_key" ON "promo_redemptions"("userId", "campaignId");
CREATE INDEX IF NOT EXISTS "promo_redemptions_userId_idx" ON "promo_redemptions"("userId");
