# HYPERMIND AI — Day 10 Observability & Usage Telemetry Report

**Scope:** Phase 9 — Request Correlation IDs (`X-Request-ID`) & Usage Classification

---

## 1. Request Correlation Middleware (`apps/api/src/main.ts`)
- Propagates incoming `X-Request-ID` header (bounded `<= 128` chars) or generates a UUIDv4 correlation ID on every API request, echoing `X-Request-ID` on responses and exposing it through CORS `exposedHeaders: ['X-Request-ID']`.
- Verified live in HTTP integration (`day10-live-postgres.live-test.ts`) where custom `'X-Request-ID': 'corr-d10-live'` and `'obs-d10-live'` were echoed back cleanly and returned inside the observability JSON payload.

---

## 2. Usage Classification & Observability Snapshot (`UsageService` / `UsageController`)
- `GET /api/v1/usage/summary`: Returns `byProvider`, `byModel`, and explicit `costClassification`:
  - `actualProviderUsageCount` (records where provider token usage > 0)
  - `estimatedCostCount` (aggregate token estimates without split prompt/completion usage)
  - `unknownUsageCount` (records lacking usage telemetry)
- `GET /api/v1/usage/observability`: Returns correlated `{ requestId, generatedAt, usage, agentTasks, documents: { totalFiles, totalChunks }, recentAuditEvents }` with credentials redacted cleanly by `SecurityService`.
