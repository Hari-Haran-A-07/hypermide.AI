# HYPERMIND AI — Day 11 Subscription Architecture

**Module:** `apps/api/src/modules/subscriptions/` (`@Global() SubscriptionsModule`)  
**Services:** `SubscriptionsService`, `PromotionService`, `plans.catalog.ts`

---

## 1. Tier Lifecycle & State Machine

Supported `SubscriptionTier` values: `FREE` | `PREMIUM` | `PRO` | `BYOK` | `TEAM` | `ENTERPRISE`  
Supported `SubscriptionStatus` values: `ACTIVE` | `TRIALING` | `PAST_DUE` | `CANCELLED` | `EXPIRED`

1. **Default Provisioning:** `AuthService.register` creates `{ tier: 'FREE', status: 'ACTIVE', monthlyTokenBudget: 100000 }` alongside `UserPreference`.
2. **Real-Time Entitlement Checks (`SubscriptionsService`):**
   - `getEffectiveSubscription(userId)` evaluates `trialExpiresAt <= now` before returning entitlements.
   - Expired trials/promos automatically transition atomically inside `prisma.$transaction`:
     - `subscription.tier -> postTrialTier` (`FREE`)
     - `subscription.status -> EXPIRED`
     - `subscription.autoRenew -> false`
     - `subscription.monthlyTokenBudget -> FREE` (`100000`)
     - `promoRedemption.status -> EXPIRED`, `revertedAt -> now`
   - **Zero Unconsented Billing:** Trial expiration never initiates hidden recurring billing.
3. **Billing Gateway Contract:**
   - `createCheckoutSession` and `handleBillingWebhook` inspect `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.
   - When unset cleanly, both reject with `HTTP 503` (`BILLING_PROVIDER_UNCONFIGURED` / `BILLING_WEBHOOK_UNCONFIGURED`), never simulating fake charges or upgrading tiers client-side.
4. **Integrated Quota Gates:**
   - `RateLimiterService.LIMITS` enforces per-minute and daily limits (`FREE`: `15` RPM / `50` daily, `PREMIUM`: `30` RPM / `500` daily, `PRO`: `60` RPM / `2000` daily).
   - `AiService.enforceRequestSafeguards` resolves effective live tier & token budgets.
   - `ResearchService.startResearch` checks `assertEntitlement(userId, 'deep_research')` on `depth: 'deep'`.
   - `AgentOrchestrator.createTask` enforces tier `maxConcurrentAgentTasks` (`FREE: 2`, `PREMIUM: 5`, `PRO: 10`).
