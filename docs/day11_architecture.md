# HYPERMIND AI — Day 11 Architecture Design

**Milestone:** Day 11 — Global AI Identity, Multilingual Engine, Voice Architecture, Global Safety, Age Assurance & Subscriptions

---

## 1. System Architecture & Request Pipeline

```text
User Request (Web / REST / SSE Chat / Research / Knowledge / File Q&A / Agent / Voice)
  │
  ├─► 1. Auth & Server Entitlement Guard (JwtAuthGuard + SubscriptionsService)
  ├─► 2. Multilingual Detection & Preference Resolution (MultilingualService + PersonalizationService)
  ├─► 3. Global Content Safety Screen (ContentSafetyService — ALL languages, ALL tiers, ALL channels)
  │      └─► Blocks explicit sexual / nude / CSAM / exploitation with polite localized refusal
  ├─► 4. Regional Age Assurance Check (AgeAssuranceService — ONLY for legally restricted non-sexual features)
  ├─► 5. Core Execution (AiService / ResearchService / KnowledgeService / FilesService / AgentOrchestrator)
  │      └─► Injects presentation AI identity ("Mr. Hyper", "Mrs. Hyper", or nickname) & response language
  ├─► 6. Output Moderation Check (ContentSafetyService.moderateOutput)
  └─► 7. Response Delivery + Safe Fallback Voice Metadata + Audit Log
```

---

## 2. Database Migration Design (`0002_day11_global_identity_safety_billing`)

Additive, reversible schema changes in `prisma/schema.prisma`:
- Enum updates: add `PREMIUM` to `SubscriptionTier`; introduce `AiVoiceGender`, `AgeAssuranceState`, and `SubscriptionStatus`.
- Extend `subscriptions` table (`status`, `billingProvider`, `externalSubscriptionId`, `trialCampaignId`, `trialStartedAt`, `trialExpiresAt`, `cancelledAt`, `autoRenew`, `postTrialTier`, `metadata`).
- New `user_preferences` table (`preferredLanguage`, `responseLanguage`, `voiceGender`, `assistantNickname`, `nicknameChangesUsed`, `nicknameChangesLimit`, `nicknameHistory`, `interactionMode`, `speechSpeed`, `voiceId`, `countryCode`, `timezone`, `highContrast`, `reducedMotion`, `notificationsEnabled`, `audioRetentionAllowed`).
- New `age_assurance_records` table (`countryCode`, `minimumAgeRequired`, `state`, `method`, `providerName`, `assuranceTokenHash`, `consentRecordedAt`, `verifiedAt`, `expiresAt`, `retentionExpiresAt`, `failureReason`).
- New `promo_campaigns` & `promo_redemptions` tables enforcing 1 redemption per `(userId, campaignId)` + campaign dates/country/email checks.
