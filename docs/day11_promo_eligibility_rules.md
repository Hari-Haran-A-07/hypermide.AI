# HYPERMIND AI — Day 11 Promotional 6-Month Pro Eligibility & Anti-Abuse Rules

**Service:** `PromotionService` (`apps/api/src/modules/subscriptions/promotion.service.ts`)  
**Default Campaign Code:** `HYPERMIND_PRO_6M`

---

## 1. Inclusive Non-Discriminatory Design

- `inclusiveAllUsers: true`: Open equally to **all eligible users** regardless of gender, sex, or demographic attribute.
- Grants `PRO` tier (`1,000,000` monthly token quota, `deep` research depth, `10` concurrent agent tasks) for **6 exact UTC calendar months** (`addUtcCalendarMonths(activatedAt, 6)` with month-end day clamping, e.g., Aug 31 -> Feb 28).
- Sets `autoRenew: false` and `postTrialTier: FREE` explicitly.

---

## 2. Anti-Abuse & Integrity Controls

1. **Single Redemption Enforced at Database Layer:** Unique composite index `@@unique([userId, campaignId])` on `promo_redemptions` guarantees an account cannot redeem the same campaign twice even under concurrent requests (`P2002` mapped to `400 Bad Request`).
2. **Per-User Attempt Rate Limit:** Redis/memory counter restricts excessive redemption probes (`max 6 attempts / 600s -> HTTP 429 Too Many Requests`).
3. **Configurable Campaign Gates:** Checks `isActive`, active date window (`startsAt <= now && (!endsAt || endsAt > now)`), optional `eligibleCountries`, optional `requiresEmailVerified`, and optional `maxAccountAgeDays`.
4. **Security Audit Trail:** Every activation writes a sanitized `promotion.redeemed` audit event via `SecurityService`.
