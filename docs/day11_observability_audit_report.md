# HYPERMIND AI — Day 11 Observability & Audit Logging Report

Security and governance events emit privacy-preserving audit entries through `SecurityService.logAuditEvent` (persisted to Redis lists + structured NestJS logs, never logging API keys or raw blocked sexual prompts):

| Event Action | Resource | Trigger | Data Recorded |
|---|---|---|---|
| `safety.input_blocked` | `channel:<chat\|research\|knowledge\|file_qa\|agent\|voice>` | Sexual/nude/CSAM/NCII/bypass detection | `category`, `severity`, `conservativeBlocked`, `language`, `traceHash` (SHA-256 prefix) |
| `safety.output_blocked` | `channel:<chat\|file_qa>` | Post-generation moderation screen | `category`, `severity`, `language`, `traceHash` |
| `preferences.updated` | `user_preferences` | `PATCH /api/v1/preferences` | `preferredLanguage`, `voiceGender` |
| `identity.nickname_changed` | `user_preferences` | `POST /api/v1/preferences/nickname` | `used`, `limit` |
| `identity.nickname_reset` | `user_preferences` | `POST /api/v1/preferences/reset-identity` | `changesUsedPreserved`, `changesLimit` |
| `age_assurance.requested` | `age_assurance_record` | `POST /api/v1/age-assurance/request-verification` | `countryCode`, `method`, `providerConfigured` |
| `promotion.redeemed` | `campaign:<code>` | `POST /api/v1/promotions/redeem` | `grantTier`, `durationMonths`, `expiresAt` |
| `subscription.cancelled` | `subscription` | `POST /api/v1/subscriptions/cancel` | `previousTier` |
