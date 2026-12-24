# HYPERMIND AI — Day 8 Architecture Specification

**Milestone:** Day 8 — Advanced Intelligence, Autonomous Multi-Agent Collaboration & Resilience  
**Baseline:** Day 7 stabilized monorepo (HEAD `0b727c7` + local Day 7 integration changes)  

---

## 1. Architectural Evolution Overview

Day 8 builds directly on the verified Day 1–Day 7 NestJS + Next.js + Prisma + Redis modular architecture without altering database schema or creating parallel services:

```text
User Request (Chat / Agents / Research)
   │
   ▼
SecurityService & RateLimiterModule (Global DI)
   ├─ Critical prompt-injection scan (riskScore >= 70 -> HTTP 400 + AuditLog)
   ├─ Per-tier Redis rate limit + monthly token quota check (fail-open if Redis offline)
   │
   ▼
AiService + ContextService
   ├─ ContextService: Topic detection + follow-up analysis + adaptive domain guidance + user memory injection
   ├─ AiService ('auto' mode): Intent classification (coding/reasoning/research/summarization/fast)
   ├─ Provider Health Registry: 3-failure circuit breaker (60s cooldown) + rolling avgLatencyMs
   └─ Timeout-bounded execution (AbortController: 35s completion / 60s stream) + JSON repair + token telemetry
   │
   ▼
AgentOrchestrator & ResearchService
   ├─ Topological DAG scheduler (buildExecutionWaves): multi-wave parallel execution + cycle guard
   ├─ Inter-agent sharedContext + upstream dependencyOutputs forwarding
   ├─ Explicit AWAITING_APPROVAL persistence & valid transition enforcement
   └─ Research Credibility Tiers (high/medium/low), corroboration count & epistemic classification
```

---

## 2. Backend Module Design

### A. Global Rate Limiting & AI Safeguards (`apps/api/src/shared/rate-limiter/rate-limiter.module.ts`, `ai.service.ts`, `ai.controller.ts`)
- Exported `RateLimiterService` from a new `@Global()` `RateLimiterModule` registered in `AppModule`.
- `AiService` injects `SecurityService` and `RateLimiterService` via `@Optional()` constructor parameters to maintain backwards compatibility with standalone unit tests while enforcing safeguards inside `AppModule`:
  - `enforceRequestSafeguards(userId, dto)` rejects critical injection patterns (`riskScore >= 70`) before provider calls or persistence, checks Redis-backed tier rate limits (failing open cleanly when Redis is unavailable), and checks monthly token consumption against `subscription.monthlyTokenBudget`.
  - Upstream calls carry `AbortSignal` timeouts (`35_000ms` completion / `60_000ms` SSE streaming composed with client abort).
  - `streamOpenAICompatible` requests `stream_options: { include_usage: true }`, and all providers fall back to character-based token estimation if upstream usage metadata is omitted.

### B. Multi-Model Circuit Breakers & Auto Routing (`ai.service.ts`, `chat-request.dto.ts`)
- **Health Tracking:** Every `ModelProvider` maintains `{ consecutiveFailures, successCount, failureCount, totalLatencyMs, lastLatencyMs, lastError, circuitOpenUntil }`. Three consecutive failures open the circuit for `60_000ms`, shifting `selectBestModel()` and `buildCandidateChain()` toward healthy providers until cooldown expires or a probe succeeds.
- **Auto Router (`model: 'auto'`):** `classifyTask()` inspects user intent (`coding`, `summarization`, `research`, `reasoning`, `fast`), selects an optimal configured + healthy model matching `budget` (`economy | balanced | quality`) and structured-output constraints, emits `{ type: 'routing', model, provider, intent, routingReason }` on SSE streams, and exposes `GET /api/v1/chat/routing/classify?prompt=...&budget=...`.
- **Context Continuity (`context.service.ts`):** `buildAdaptiveSystemGuidance(topic, followUp)` appends concise domain-grounded and conversational-continuity constraints based on detected topic and follow-up references.

### C. Topological DAG Agent Collaboration (`agent-orchestrator.service.ts`, `agents.controller.ts`)
- `buildExecutionWaves(taskBreakdown)` performs Kahn-style topological sorting across dependency indices, rejecting self-dependencies, invalid indices, or cycles with `BadRequestException`.
- `executeTask()` executes each wave concurrently via `Promise.allSettled`, merges upstream results into `sharedContext` (`{ dependencyOutputs, userContext, objective }`), and forwards them to downstream subtasks (`AgentTaskInput.inputData`).
- `createTask()` persists `status: AgentStatus.AWAITING_APPROVAL` explicitly when `riskTier >= 3` and rejects high-risk injected goals; `approveTask()` forbids approving `CANCELLED`, `COMPLETED`, or `RUNNING` tasks; `GET /api/v1/agents/stats` adds `awaitingApproval`.

### D. Resilient Memory & Credibility-Weighted Research (`memory.service.ts`, `research.service.ts`, `research/types.ts`)
- `MemoryService` wraps Redis operations in `safeRedisGet`, `safeRedisSetEx`, `safeRedisDel`, and error-tolerant `scanUserKeys` so cache outages degrade cleanly to PostgreSQL.
- `updateMemory()` regenerates `vector` embeddings when `content` changes (when Google embeddings are configured).
- `computeRelevanceScore()` incorporates a 30-day exponential recency factor (`recencyBonus` up to `0.10`) across both vector raw SQL (`updated_at`) and Prisma fallback search (`r.updatedAt`).
- `ResearchService` computes `credibilityTier` (`high | medium | low`), records `supportingSourceCount`, corroborates multi-source findings, and populates distinct `verifiedFacts`, `assumptions`, and `unresolvedFindings` arrays on `ResearchReport` and Markdown exports.

---

## 3. Frontend Architecture Evolution (`apps/web`)
- **`lib/models.ts` & `model-selector.tsx`:** Added `hypermind` provider and `auto` (`HyperMind Auto Router`) option while keeping `DEFAULT_MODEL_ID = 'claude-sonnet-4'`; renders live `Healthy / ms` vs `Circuit Open` pills from `backendProviders`.
- **`lib/api/chat-client.ts`, `message-item.tsx`, `chat/[id]/page.tsx`:** Added `'routing'` SSE handling, `classifyChatIntent()`, per-message telemetry strips (`auto -> intent`, latency, tokens, cost), and a Retry button when generation errors occur.
- **`research/page.tsx` & `research-client.ts`:** Added credibility tier badges on sources/findings, counts breakdown (Verified vs Assumptions vs Unresolved), `GET /memory/summary` summary card, and inline Memory Vault editing (`PUT /memory/:id`).
- **`agents/page.tsx` & `settings/page.tsx`:** Added sub-agent output entries and direct `Approve` / `Cancel` controls inside the Agent Timeline modal plus live provider health diagnostics in Settings.
