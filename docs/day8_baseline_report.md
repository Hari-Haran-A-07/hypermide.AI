# HYPERMIND AI — Day 8 Repository Audit & Baseline Report

**Inspection Date:** 2026-12-21  
**Target Repository:** `https://github.com/Hari-Haran-A-07/hypermide.AI.git`  
**Target Branch:** `main`  
**HEAD Commit:** `0b727c7` (`docs: add Day 6 architecture, API reference, implementation report, and testing report`)

---

## 1. Git Working Tree & Branch State

- **Active Branch:** `main` tracking `origin/main` at `0b727c7`.
- **Linked Worktrees:** `swarm-backend-infra-da1b7867` (`4d82f50`), `swarm-orchestrator-engine-bd9bfeb4` (`4d82f50`).
- **Uncommitted Changes Preserved from Day 7:**
  - `47` modified tracked files across `.github/workflows/`, `README.md`, `apps/api/`, `apps/web/`, root `package.json`, `packages/ai-providers/package.json`, and `packages/shared-types/package.json`.
  - Untracked Day 7 additions: `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `docker-compose.yml`, `prisma/init-extensions.sql`, REST controllers/DTOs (`users`, `conversations`, `messages`, `usage`), `.eslintrc.json` configs, frontend auth/chat/conversations/ws clients and stores, Day 7 test files (`jest-e2e.json`, `day7-auth-ws.spec.ts`, `day7-integration.e2e-spec.ts`, `vitest.config.ts`, `day7-frontend.test.ts`), Day 7 docs (`docs/day7_*.md`), and 4 preserved subpackage `pnpm-lock.yaml` files alongside legacy tracked `package-lock.json`.

---

## 2. Day 1 – Day 7 Capability Audit

### Completed (Verified by Code Inspection & Offline Suites)
- Monorepo build/typecheck/lint pipeline (`pnpm -r typecheck`, `eslint`, `next lint`, `nest build`, `next build`).
- Backend authentication (`AuthController` + `AuthService` with Argon2id hashing, JWT rotation, `ThrottlerGuard` `60000ms` TTL) & frontend auth (`api-client.ts`, `useAuthStore`, route guard).
- Real REST controllers for `Users`, `Conversations`, `Messages`, `Usage`, `Agents` (fixed HTTP 404 on missing task), `Memory`, and `Research`.
- Live SSE chat pipeline (`AiController` + `AiService` + `ContextService` persistence & abort handling) wired to `chat/page.tsx` and `chat/[id]/page.tsx`.
- Socket.IO `/ws` gateway with JWT authentication, task ownership check on `agent:subscribe`, and adaptive visibility-aware frontend polling/updates.
- Accessibility remediation across `/agents`, `/research`, `Sidebar`, and `ModelSelector`.

### Partially Completed / Pending Lockfile Consolidation
- Root `pnpm-workspace.yaml` and root `pnpm-lock.yaml` exist, while legacy `package-lock.json` and 4 subpackage `pnpm-lock.yaml` files remain preserved pending release decision.
- Notification read/dismissal state is tracked client-side in Zustand backed by real `AgentTask` states (`GET /api/v1/users/me/notifications`).

### Blocked by External Dependencies
- Live PostgreSQL + `pgvector` (`127.0.0.1:5432`) and Redis (`127.0.0.1:6379`) remain unreachable locally (`TCP connect failed: False`; Docker Desktop engine inactive).
- Live LLM streaming/research synthesis and OAuth require external API keys/secrets in `.env`.
- Browser Playwright E2E runner remains deferred until live DB/Redis runtime instances are up.

---

## 3. Code-Level Defects, Technical Debt & Integration Limitations Found

1. **AI Model Execution & Timeout Gaps (`apps/api/src/modules/ai/ai.service.ts`):**
   - Provider SDK calls in `executeSingleCompletion`, `streamOpenAICompatible`, `streamAnthropic`, and `streamGoogle` omit upstream request timeouts (`AbortSignal.timeout`), allowing stalled provider requests to hang until HTTP timeouts.
   - `streamOpenAICompatible` omits `stream_options: { include_usage: true }` and uses naive `completionTokens++` chunk counting when `chunk.usage` is absent (leaving `promptTokens` as `0`).
   - No provider health registry / circuit breaker exists to skip degraded providers temporarily or report health status in `GET /api/v1/chat/providers`.
   - `RateLimiterService` (`apps/api/src/shared/rate-limiter/rate-limiter.service.ts`) and `Subscription.monthlyTokenBudget` are not enforced before executing AI chat/completions.
   - `streamChat` does not support `'auto'` intent-based routing or prompt-injection pre-checks.
   - Structured JSON completions parse output once via `tryParseJsonObject` without validation/repair fallback diagnostics.

2. **Agent Orchestrator Collaboration & DAG Limitations (`apps/api/src/modules/agents/agent-orchestrator.service.ts`):**
   - `partitionTasks()` only separates 0-dependency tasks (`parallel`) from `dependencies.length > 0` (`sequential`) rather than executing a validated topological multi-wave DAG with cycle detection.
   - Sequential dependent subtasks do **not** receive upstream dependency outputs in `AgentTaskInput.inputData`, limiting genuine cross-agent collaboration.
   - `createTask()` creates approval-required tasks (`requiresApproval: true`) with default `AgentStatus.IDLE` rather than explicitly persisting `AgentStatus.AWAITING_APPROVAL`.
   - `approveTask()` does not guard against approving already-cancelled or already-completed tasks.

3. **Memory & Context Gaps (`apps/api/src/modules/memory/memory.service.ts`):**
   - Direct `this.redis.get/setex/del` calls inside `storeMemory`, `getMemory`, `updateMemory`, `deleteMemory`, and `deleteAllUserMemories` are not guarded against transient Redis failures (only `cleanExpiredMemories` wraps `.del` with `.catch`), risking crashes after PostgreSQL writes succeed.
   - `updateMemory()` updates `content` in PostgreSQL without regenerating `pgvector` embeddings, leaving stale vectors when content changes.
   - `computeRelevanceScore()` ignores memory freshness/recency decay.

4. **Research Engine Gaps (`apps/api/src/modules/research/research.service.ts`, `external-search.service.ts`):**
   - Findings classify `fact`, `claim`, `analysis`, `uncertain` without explicitly separating verified facts, assumptions, and unresolved findings in report exports or surfacing weighted domain/provider credibility tiers clearly.

5. **Frontend UX & Feature Wiring Gaps (`apps/web`):**
   - `research-client.ts` defines `updateMemory()`, yet the Memory Vault tab in `research/page.tsx` only exposes Create & Delete (no inline edit UI and no Memory Summary card calling `GET /api/v1/memory/summary`).
   - Chat UI (`chat/[id]/page.tsx`) does not display real response latency/token usage/cost telemetry from SSE `done` events, lacks `'auto'` model routing selection, and offers no one-click Retry button on stream failure.
   - `agents/page.tsx` timeline modal does not allow cancelling active tasks directly or inspecting structured sub-task agent outputs.
