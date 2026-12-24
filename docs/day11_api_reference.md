# HYPERMIND AI — Day 11 API Reference

**Base Prefix:** `/api/v1` (JWT Bearer Auth required unless explicitly marked Public)

---

## 1. Global Multilingual Engine (`/i18n`)

| Method | Path | Auth | Summary & Validation |
|---|---|---|---|
| `GET` | `/api/v1/i18n/languages` | Public | Returns `{ total: 17, languages }` with ISO code, script, direction (`ltr`/`rtl`), BCP-47 speech code |
| `POST` | `/api/v1/i18n/detect` | Bearer JWT | Body `{ text: string (1..4000) }` -> returns `primaryLanguage`, `detectedLanguages`, `confidence`, `direction`, `isMixedLanguage`, `script` |

---

## 2. Personalization, AI Identity & Voice (`/preferences`, `/voice`)

| Method | Path | Auth | Summary & Validation |
|---|---|---|---|
| `GET` | `/api/v1/preferences` | Bearer JWT | Loads/creates `UserPreference` + resolved `Mr. Hyper`/`Mrs. Hyper` or custom nickname + `nicknameChangesRemaining` |
| `PATCH` | `/api/v1/preferences` | Bearer JWT | Updates language, `responseLanguage`, `voiceGender`, `speechSpeed`, `voiceId`, `countryCode`, `timezone`, accessibility & audio opt-in (strictly rejects `tier`/`subscription`) |
| `POST` | `/api/v1/preferences/nickname` | Bearer JWT | Body `{ nickname: string (2..32) }` -> atomically consumes 1 of 2 nickname changes; rejects injection, reserved role names & unsafe content |
| `POST` | `/api/v1/preferences/reset-identity` | Bearer JWT | Clears `assistantNickname` back to `Mr. Hyper`/`Mrs. Hyper` without resetting used change count |
| `GET` | `/api/v1/voice/capabilities` | Bearer JWT | Reports real STT/TTS key status (`CONFIGURED` vs `UNAVAILABLE`) + browser Web Speech/text fallback status |
| `GET` | `/api/v1/voice/catalog` | Bearer JWT | Query optional `?language=&gender=` -> lists Masculine (`Mr. Hyper`) & Feminine (`Mrs. Hyper`) voice profiles |
| `POST` | `/api/v1/voice/transcribe` | Bearer JWT | Returns `503 STT_PROVIDER_UNAVAILABLE` when external STT key is unset |
| `POST` | `/api/v1/voice/synthesize` | Bearer JWT | Screens input via `ContentSafetyService`, returns `503 TTS_PROVIDER_UNAVAILABLE` when external TTS key is unset |
| `POST` | `/api/v1/voice/sessions` | Bearer JWT | Registers user-owned audio interaction session (`microphonePermissionGranted` tracked) |
| `POST` | `/api/v1/voice/sessions/:id/stop` | Bearer JWT | Interrupts user-owned audio session (`404` for non-owners) |
| `DELETE` | `/api/v1/voice/data` | Bearer JWT | Deletes authenticated user's session audio metadata |

---

## 3. Global Content Safety & Age Assurance (`/safety`, `/age-assurance`)

| Method | Path | Auth | Summary & Validation |
|---|---|---|---|
| `GET` | `/api/v1/safety/policy` | Public | Returns immutable global zero-tolerance sexual/nude content safety summary |
| `POST` | `/api/v1/safety/moderate` | Bearer JWT | Screens `text` across `channel` (`chat`/`research`/`knowledge`/`file_qa`/`agent`/`voice`/`image`), returning localized refusal when blocked |
| `GET` | `/api/v1/age-assurance/regions` | Public | Lists regional age thresholds (`GLOBAL`, `IN`, `US`, `GB`, `DE`, `FR`, `JP`, `BR`, `AU`, `CA`) |
| `GET` | `/api/v1/age-assurance/status` | Bearer JWT | Returns `state`, `providerConfigured`, `regionalPolicy`, `explicitSexualContentAlwaysBlocked: true` |
| `POST` | `/api/v1/age-assurance/request-verification` | Bearer JWT | Initiates privacy-preserving verification (`400` on missing consent, `payment_card`, or `self_declaration`); stays `NOT_VERIFIED` when verifier unset |
| `POST` | `/api/v1/age-assurance/check-access` | Bearer JWT | Checks access for category (`explicit_sexual_content` / `explicit_nudity` ALWAYS return `PERMANENTLY_PROHIBITED`) |
| `DELETE` | `/api/v1/age-assurance/record` | Bearer JWT | Deletes user's stored age assurance metadata |

---

## 4. Subscriptions & Promotional Access (`/subscriptions`, `/promotions`)

| Method | Path | Auth | Summary & Validation |
|---|---|---|---|
| `GET` | `/api/v1/subscriptions/plans` | Public | Lists `FREE`, `PREMIUM`, `PRO`, `BYOK`, `TEAM`, `ENTERPRISE` catalogs + `billingConfigured` flag |
| `GET` | `/api/v1/subscriptions/me` | Bearer JWT | Returns effective subscription, auto-transitioning expired trials/promos cleanly to `FREE` |
| `POST` | `/api/v1/subscriptions/cancel` | Bearer JWT | Disables auto-renewal and marks trial/promo cancelled cleanly |
| `POST` | `/api/v1/subscriptions/checkout` | Bearer JWT | Rejects with `503 BILLING_PROVIDER_UNCONFIGURED` unless `STRIPE_SECRET_KEY` is configured |
| `POST` | `/api/v1/subscriptions/webhooks/billing` | Public/Webhook | Enforces webhook secret & signature headers; rejects unconfigured deployments |
| `GET` | `/api/v1/promotions/campaigns` | Bearer JWT | Lists inclusive active promo campaigns (`HYPERMIND_PRO_6M`) + user's redemption status |
| `POST` | `/api/v1/promotions/redeem` | Bearer JWT | Redeems `HYPERMIND_PRO_6M` once per account for 6 calendar months (`autoRenew: false`, `postTrialTier: FREE`) |
