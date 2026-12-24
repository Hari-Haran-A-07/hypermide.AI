# HYPERMIND AI — Day 11 Personalization Guide

**Controller:** `PersonalizationController` (`/api/v1/preferences`, `/api/v1/preferences/nickname`, `/api/v1/preferences/reset-identity`)

---

## 1. Preference Scope (`UserPreference`)

| Category | Fields | Enforcement / Validation |
|---|---|---|
| **Language** | `preferredLanguage`, `responseLanguage` | Validated against 17 supported ISO codes + `'auto'` |
| **Voice Identity** | `voiceGender` (`MASCULINE` \| `FEMININE`), `voiceId`, `speechSpeed` (`0.5`–`2.0`), `interactionMode` (`text` \| `voice` \| `hybrid`) | `UpdatePreferencesDto` whitelist-validated; default name updates reactively when no custom nickname is active |
| **Custom Nickname** | `assistantNickname`, `nicknameChangesUsed`, `nicknameChangesLimit`, `nicknameHistory` | Writable ONLY via `POST /preferences/nickname`; never patchable via `PATCH /preferences` |
| **Region & Time** | `countryCode`, `timezone` | ISO-3166 alpha-2 normalization; timezone string bounded cleanly |
| **Accessibility & Privacy** | `highContrast`, `reducedMotion`, `notificationsEnabled`, `audioRetentionAllowed` | Boolean flags; `audioRetentionAllowed` defaults `false` (explicit opt-in) |

---

## 2. Privilege Escalation Prevention

`UpdatePreferencesDto` excludes subscription, tier, quota, and `nicknameChangesUsed` counters completely. With global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, any payload attempting to send `tier`, `subscription`, or internal counters is rejected with `HTTP 400 Bad Request`.
