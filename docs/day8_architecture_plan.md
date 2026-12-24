# HYPERMIND AI — Day 8 Architecture & Gap Closure Plan

**Goal:** Evolve HYPERMIND AI from Day 7 baseline toward higher intelligence, resilient multi-model orchestration, dependency-aware multi-agent collaboration, resilient memory/research quality, and measurable frontend UX improvements — without duplicating modules, weakening security, or altering database schema unnecessarily.

---

## 1. Prioritized Engineering Workstreams

### Workstream A — AI Intelligence & Multi-Model Resilience (Steps 03 & 04)
- **Files:** `apps/api/src/modules/ai/ai.service.ts`, `ai.controller.ts`, `ai.module.ts`, `dto/chat-request.dto.ts`, `apps/api/src/modules/context/context.service.ts`.
- **Upgrades:**
  1. **Provider Health & Circuit Breaker Monitor:** Track per-provider `{ healthy, circuitOpen, consecutiveFailures, avgLatencyMs, lastErrorAt, successCount, failureCount }` in `AiService`; automatically short-circuit unhealthy providers during fallback (`cooldown: 60s`), recover cleanly on next probe, and surface health telemetry on `GET /api/v1/chat/providers`.
  2. **Timeouts & Streaming Accounting:** Enforce configurable upstream timeouts (`AbortSignal.timeout(45_000)` composed with client disconnect `AbortController`), pass `stream_options: { include_usage: true }` on OpenAI/DeepSeek streams, and compute accurate character-based token fallback estimates when providers omit streaming usage.
  3. **Task Classification & Smart Auto Routing (`model: 'auto'`):** Classify incoming prompt intent (`coding`, `reasoning`, `research`, `summarization`, `creative`, `fast`), select the highest-priority configured + healthy model matching capabilities/budget, emit `{ type: 'routing', model, provider, intent, reason }` over SSE (plus `routing` metadata in `/chat/completions`), and track latency + cost.
  4. **Rate-Limit, Monthly Token Budget & Prompt-Injection Guards:** Optionally inject `RateLimiterService` and `SecurityService` (`@Optional()` so existing constructor unit tests stay intact): enforce per-tier RPM/message limits when Redis is reachable (fail-open if Redis is down), enforce subscription `monthlyTokenBudget` checks when Prisma records are available, and scan user prompts for high-risk prompt-injection attempts before upstream execution.
  5. **Structured Output Quality Validation & JSON Repair:** Validate JSON responses on `responseFormat: 'json'` (`completeWithSchemaValidation` / repair retry when model returns malformed JSON).

### Workstream B — Multi-Agent DAG Collaboration (Step 05)
- **Files:** `apps/api/src/modules/agents/agent-orchestrator.service.ts`, `types/index.ts`, `agents.controller.ts`.
- **Upgrades:**
  1. **Topological Multi-Wave DAG Execution & Cycle Guard:** Replace binary parallel/sequential split with topological dependency scheduling (`buildExecutionWaves(taskBreakdown)`), rejecting cyclic dependency graphs cleanly with explicit error handling.
  2. **Shared Task Context & Inter-Agent Data Passing:** Maintain a task-scoped `sharedContext` (`Record<string, unknown>`) collecting sanitized outputs from completed dependency subtasks and injecting `{ dependencyOutputs, sharedContext }` into downstream `AgentTaskInput.inputData`.
  3. **State Integrity on Approval Workflows:** Persist `AgentStatus.AWAITING_APPROVAL` explicitly in `createTask()` when `requiresApproval === true`; validate status transitions in `approveTask()` (`IDLE` or `AWAITING_APPROVAL` only, throwing `BadRequestException` if cancelled/completed).

### Workstream C — Memory & Research Intelligence (Steps 06 & 07)
- **Files:** `apps/api/src/modules/memory/memory.service.ts`, `apps/api/src/modules/research/research.service.ts`, `external-search.service.ts`, `apps/api/src/modules/research/types.ts`.
- **Upgrades:**
  1. **Redis-Resilient Memory Caching & Re-Embedding:** Protect Redis `get`/`setex`/`del`/`keys` operations in `MemoryService` with safe try/catch wrappers so Redis downtime never breaks Postgres CRUD; regenerate vector embeddings on `updateMemory()` whenever `content` changes.
  2. **Recency-Aware Relevance Scoring:** Incorporate time-decay recency weighting alongside vector similarity, confidence, and lexical overlap inside `computeRelevanceScore()` / `textSearchMemories()`.
  3. **Research Credibility Weighting & Epistemic Clarity:** Compute explicit source credibility tiers (`high`/`medium`/`low` derived from peer-reviewed/encyclopedia/internal/domain signals), count independent corroborating sources per finding, separate verified facts, working assumptions, and unresolved findings/contradictions in structured reports and Markdown/JSON exports.

### Workstream D — Frontend UX & Control Center Enhancements (Step 08)
- **Files:** `apps/web/lib/models.ts`, `lib/api/chat-client.ts`, `components/chat/model-selector.tsx`, `components/chat/message-item.tsx`, `components/workspace/command-menu.tsx`, `app/(workspace)/chat/[id]/page.tsx`, `app/(workspace)/agents/page.tsx`, `app/(workspace)/research/page.tsx`, `app/(workspace)/settings/page.tsx`.
- **Upgrades:**
  1. **Auto-Router Selection + Streaming Telemetry:** Add `'auto'` Smart Intelligence Router to `models.ts` / `ModelSelector`, show routing decision + token/latency/cost stats cleanly on completed assistant turns, and add a **Retry** action when streaming errors occur.
  2. **Memory Vault Edit & Summary (`research/page.tsx`):** Wire existing `updateMemory` API (`PUT /memory/:id`) into an inline edit UI and fetch `GET /memory/summary` cleanly alongside create/search/delete.
  3. **Agents Control Center Sub-Task & Cancel Controls:** Enable task cancellation (`cancelTask`) directly in Timeline modal and show live provider health status in Settings / Model Selector.

### Workstream E — Performance Benchmarking, Security, Testing & Release Review (Steps 09–13)
- Benchmark suite execution latencies, HTTP E2E timings, Next.js bundle sizes (`next build`), and document measurable deltas vs Day 7.
- Add unit tests (`day8-intelligence.spec.ts`), expand HTTP E2E assertions (`day8-integration.e2e-spec.ts`), and expand frontend Vitest suite (`day8-frontend.test.ts`).
- Produce `docs/day8_architecture.md`, `docs/day8_implementation_report.md`, `docs/day8_testing_report.md`, `docs/day8_release_notes.md`, update `README.md`, and halt for user approval prior to any Git commit/push.
