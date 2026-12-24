# HYPERMIND AI — Day 11 Database Migration Report

**Schema:** `prisma/schema.prisma` (`484` lines)  
**Migration:** `prisma/migrations/0002_day11_global_identity_safety_billing/migration.sql`  
**Target Database:** Live PostgreSQL 16 (`pgvector/pgvector:pg16` at `127.0.0.1:5432`, `hypermind`)

---

## 1. Schema Changes Applied

1. **Enums Extended / Added:**
   - Extended `SubscriptionTier` with `PREMIUM`
   - Added `SubscriptionStatus` (`ACTIVE`, `TRIALING`, `PAST_DUE`, `CANCELLED`, `EXPIRED`)
   - Added `AiVoiceGender` (`MASCULINE`, `FEMININE`)
   - Added `AgeAssuranceState` (`NOT_REQUIRED`, `NOT_VERIFIED`, `PENDING`, `VERIFIED`, `FAILED`, `EXPIRED`, `RESTRICTED`)
2. **`users` Table Extension:**
   - Added `emailVerified BOOLEAN NOT NULL DEFAULT false`
3. **`subscriptions` Table Extension:**
   - Added `status`, `billingProvider`, `externalSubscriptionId`, `stripeCustomerId`, `stripePriceId`, `trialCampaignId`, `trialStartedAt`, `trialExpiresAt`, `cancelledAt`, `cancelAtPeriodEnd`, `autoRenew`, `postTrialTier`, `metadata`
4. **New `user_preferences` Table:**
   - Stores language/response language, `voiceGender`, `assistantNickname`, atomic `nicknameChangesUsed` / `nicknameChangesLimit` (`DEFAULT 2`), `nicknameHistory`, `speechSpeed`, `voiceId`, `countryCode`, `timezone`, accessibility flags (`highContrast`, `reducedMotion`), and `audioRetentionAllowed` (`DEFAULT false`).
5. **New `age_assurance_records` Table:**
   - Stores anonymized verification state, jurisdiction (`countryCode`, `minimumAgeRequired`), method, provider name, hashed token, consent timestamp, expiry/retention dates — zero raw ID images or DOBs.
6. **New `promo_campaigns` & `promo_redemptions` Tables:**
   - Enforces `@@unique([userId, campaignId])` single redemption constraint at PostgreSQL index level alongside campaign eligibility fields (`inclusiveAllUsers`, `durationMonths`, `grantTier`, `monthlyTokenQuota`, `isActive`).

---

## 2. Migration Strategy & Data Preservation

- **Zero Destructive Drops:** All statements use `ALTER TYPE ... ADD VALUE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, and `CREATE TABLE IF NOT EXISTS`. Existing Day 1–10 rows remain 100% preserved.
- **`PrismaService.cleanDatabase()`:** Updated child-to-parent order (`promoRedemption`, `promoCampaign`, `ageAssuranceRecord`, `userPreference` before `subscription` & `user`) and verified against `day9-resilience.spec.ts` and live PostgreSQL suites.
- **Validation Status:** `npx prisma validate --schema=prisma/schema.prisma` valid; `npx prisma migrate status --schema=prisma/schema.prisma` confirms `2 migrations found in prisma/migrations — Database schema is up to date!`.
