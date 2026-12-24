# HYPERMIND AI — Day 8 Release Notes

**Release:** Day 8 — Intelligent Routing, Multi-Agent DAG Collaboration & Enterprise Hardening  
**Target Branch:** `main`  
**Status:** Release-ready locally (awaiting user approval before Git commit/push; live Docker PostgreSQL/Redis runtime checks noted as unexecuted locally without Docker Desktop running).

---

## Highlights

1. **Smart Intelligence Router (`model: 'auto'`) & Circuit Breakers**
   - Added automatic intent classification (`coding`, `reasoning`, `research`, `summarization`, `fast`) routing requests across healthy configured providers on `/api/v1/chat/stream` and `/api/v1/chat/completions`, plus `GET /api/v1/chat/routing/classify`.
   - Added 3-failure per-provider circuit breakers (`60s` cooldown), `avgLatencyMs` metrics on `GET /api/v1/chat/providers`, `35s`/`60s` upstream request timeouts, JSON repair extraction, and `RateLimiterModule` + `SecurityService` pre-execution safeguards.

2. **Dependency-Aware Multi-Agent DAG Orchestrator**
   - Added topological multi-wave DAG execution (`buildExecutionWaves`) with cycle detection, concurrent wave dispatch via `Promise.allSettled`, and sanitized `sharedContext` + upstream `dependencyOutputs` forwarding across dependent agents.
   - Risk-tier >= 3 tasks explicitly enter `AWAITING_APPROVAL` until approved, invalid state approvals (e.g., approving cancelled/completed tasks) are blocked cleanly, and `GET /api/v1/agents/stats` surfaces `awaitingApproval`.

3. **Resilient Memory & Credibility-Weighted Research**
   - Hardened `MemoryService` against Redis outages, added automatic vector re-embedding when memory content is edited, and added exponential 30-day recency scoring.
   - Upgraded `ResearchService` reports and Markdown/JSON exports with source/finding `credibilityTier` (`high` / `medium` / `low`), `supportingSourceCount`, and explicit buckets separating verified facts, analytical assumptions, and unresolved findings.

4. **Frontend UX & Observability Upgrades (`/chat`, `/agents`, `/research`, `/settings`)**
   - Added `HyperMind Auto Router` in `ModelSelector`, live provider health / circuit-breaker pills across Model Selector & Settings, per-message SSE routing & token/latency/cost telemetry strips, and a **Retry** button on chat errors.
   - Added inline Memory Vault edit controls + User Memory Summary card on `/research`, and active/pending task `Cancel`/`Approve` controls + sub-agent output steps on `/agents`.

---

## Verification Snapshot
- **TypeScript (`pnpm -r typecheck`):** 0 errors across all 4 packages.
- **ESLint (`@hypermind/api` + `@hypermind/web`):** 0 errors, 0 warnings.
- **Automated Tests (Offline/Mocked Integration Doubles):** `150` passed (`89` Backend Jest unit, `13` Supertest E2E, `11` Web Vitest, `37` AI Providers Vitest), `0` failed.
- **Production Builds:** `nest build` & `next build` (`17/17` routes, `87.3 kB` shared JS) succeeded cleanly.
