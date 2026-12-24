# HYPERMIND AI — Day 7 Phase 0 Baseline Report

**Inspection Date:** 2026-12-21  
**Target Repository:** `https://github.com/Hari-Haran-A-07/hypermide.AI.git`  
**Target Branch:** `main`  
**Baseline HEAD:** `0b727c7` (`0b727c7eb5286a316372e2f9d15504c1adf15fa1`)

---

## 1. Git Working Tree & Lockfile Baseline

At the start of Day 7 (prior to any Day 7 edits), the working tree contained pre-existing changes and multiple lockfiles:

- **Tracked modification:** `package.json` (`M package.json`), adding `"prisma": "5.22.0"` to `devDependencies` and `"@prisma/client": "5.22.0"` to `dependencies` relative to commit `e252f35d`.
- **Untracked lockfiles (5):**
  - `pnpm-lock.yaml` (5,707 B)
  - `apps/api/pnpm-lock.yaml` (221,456 B)
  - `apps/web/pnpm-lock.yaml` (214,351 B)
  - `packages/ai-providers/pnpm-lock.yaml` (51,715 B)
  - `packages/shared-types/pnpm-lock.yaml` (440 B)
- **Tracked legacy lockfile:** `package-lock.json` (407,973 B, last modified in commit `dd51e2bd`).

### Root Cause of Lockfile Fragmentation
Root `package.json` declares `"packageManager": "pnpm@9.14.2"`, and `turbo.json` / `.github/workflows/ci.yml` expect a pnpm monorepo (`pnpm install --frozen-lockfile`). However, `pnpm-workspace.yaml` is missing from the repository root, causing recursive `pnpm` installs to treat each package independently and emit separate lockfiles.

---

## 2. Workspace Scripts & Prisma Configuration Gaps

- **Turbo vs. Package Scripts Mismatch:**
  - `turbo.json` defines pipeline tasks: `build`, `dev`, `test`, `lint`, `typecheck`, `clean`.
  - Subpackages (`apps/web`, `packages/ai-providers`, `packages/shared-types`) define `"type-check"` instead of `"typecheck"`.
  - `apps/api` lacks a `"typecheck"` script.
  - `packages/ai-providers` and `packages/shared-types` lack `"build"` and `"lint"` scripts.
- **Prisma Schema Path Mismatch:**
  - Actual schema lives at `prisma/schema.prisma` (17 PostgreSQL + pgvector models: `User`, `Subscription`, `ApiKey`, `ConversationFolder`, `Conversation`, `Message`, `File`, `FileEmbedding`, `MemoryRecord`, `AgentTask`, `ExecutionLog`, `UsageRecord`, `Project`, etc.).
  - No `prisma/migrations/` directory exists in the repository.
  - Root `package.json`, `.github/workflows/ci.yml`, and `.github/workflows/deploy-api-railway.yml` execute `cd apps/api && pnpm prisma migrate dev/deploy` without `--schema=../../prisma/schema.prisma`.

---

## 3. Baseline Test & TypeScript Check Results

### Automated Tests (Offline / Mocked)
- **Backend Jest (`apps/api`, `npx jest --no-cache`):** 8 test suites passed, 70 tests passed, 0 failed (using mocked Prisma, Redis, and external search services via module mocks including `@nestjs/terminus` mock in `jest.config.js`).
- **AI Providers Vitest (`packages/ai-providers`, `npx vitest run`):** 6 files passed, 37 tests passed, 0 failed.
- **Frontend & E2E Tests:** No automated frontend test suite or backend E2E runner configured at baseline.

### TypeScript (`npx tsc --noEmit`)
- **Backend (`apps/api`):** **3 errors**
  1. `apps/api/src/main.ts(15,11)` — `import * as compression from 'compression'` incompatible call signature (`compression@1.8.2` / `@types/compression@1.8.1`).
  2. `apps/api/src/shared/prisma/prisma.service.ts(60,16)` & `(60,34)` — unsafe `symbol` key indexing in `Reflect.ownKeys(this)` inside `cleanDatabase()`.
- **Frontend (`apps/web`):** **1 error**
  1. `apps/web/app/(workspace)/agents/page.tsx(184,5)` — `AGENT_ICON_MAP` typed as `Record<string, React.ComponentType<any>>` instead of `Record<string, LucideIcon>`.
- **AI Providers (`packages/ai-providers`):** 0 errors.
- **Shared Types (`packages/shared-types`):** 0 errors.

---

## 4. Infrastructure & Dependency Readiness

- **Installed CLI Tools:** `node`, `pnpm 9.14.2`, `docker` (`DockerDesktop`). Native `psql`, `redis-server`, and `redis-cli` were not found.
- **Local Services Status:**
  - Docker engine daemon is not running (`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`).
  - `127.0.0.1:5432` (PostgreSQL) and `127.0.0.1:6379` (Redis) both refuse connections (`ECONNREFUSED`).
- **Container & Env Config:**
  - No `docker-compose.yml` exists in the repository.
  - Only `.env.example` exists at the repository root (no `.env`).
- **Key Dependency Versions:**
  - `@nestjs/throttler`: `6.8.0` (expects `ttl` in milliseconds).
  - `socket.io`: `4.8.4` installed in `apps/api`; `socket.io-client` is **missing** in `apps/web`.

---

## 5. Backend API, Security & Real-Time Gaps

1. **Throttling Unit Bug (`apps/api/src/modules/auth/auth.controller.ts`):**
   - `@Throttle` specifies `ttl: 60` on `register` and `login`, which evaluates to 60 ms rather than 60,000 ms (60 s) under `@nestjs/throttler@6.8.0`.
2. **Email Normalization Bug (`apps/api/src/modules/auth/auth.service.ts`):**
   - `register()` checks duplicate email via `findUnique({ where: { email: dto.email } })` without `.toLowerCase()`, while storing lowercase email on user creation.
3. **Incorrect 404 Status (`apps/api/src/modules/agents/agents.controller.ts`):**
   - `GET /api/v1/agents/tasks/:id` returns `{ statusCode: 404, message: 'Task not found' }` with HTTP status `200` instead of throwing `NotFoundException`.
4. **Missing REST Controllers:**
   - `ConversationsModule`, `MessagesModule`, `UsageModule`, `UsersModule`, and `FilesModule` contain service classes only and expose no HTTP endpoints.
5. **Chat Context & Persistence Gap (`apps/api/src/modules/ai/ai.service.ts`):**
   - `streamChat()` accepts `ChatRequestDto` (`messages`, `model`, `temperature?`, `maxTokens?`) without `conversationId`, `ContextService.buildContext()`, or persistence of `Message` / `UsageRecord` / `Conversation` updates.
6. **WebSocket Room Isolation Gap (`apps/api/src/modules/websocket/app.gateway.ts`):**
   - Namespace `/ws` authenticates `handshake.auth.token` / Bearer header into `user:${userId}`, but `handleAgentSubscribe` allows subscribing to `task:${data.taskId}` without verifying task ownership against `userId`.

---

## 6. Frontend Integration, Performance & Accessibility Gaps

1. **Simulated Authentication:**
   - `apps/web/app/(auth)/login/page.tsx` and `register/page.tsx` simulate sign-in/registration via `setTimeout` instead of calling `/api/v1/auth/*` and persisting JWT/refresh tokens.
2. **Mocked Chatbot & Workspace Data:**
   - `apps/web/app/(workspace)/chat/page.tsx` and `chat/[id]/page.tsx` rely on `MOCK_CONVERSATIONS`, `SUGGESTED_PROMPTS`, and word-by-word `setTimeout` mock streaming.
   - `apps/web/components/chat/message-list.tsx` uses a hardcoded `new Date('2026-11-18T20:30:00Z')`.
   - `sidebar.tsx`, `workspace-header.tsx`, `command-menu.tsx`, and `settings/page.tsx` use `mockConversations`, `mockUser`, `mockNotifications`, and static `MODELS`. Logout navigates to `/login` without invoking `/api/v1/auth/logout`.
3. **Performance & Polling Issues:**
   - `apps/web/app/(workspace)/agents/page.tsx` executes an unconditional `setInterval(refreshData, 10000)` triggering 4 API calls every 10 s regardless of auth state or tab visibility, with no Socket.IO live integration.
4. **Accessibility Defects:**
   - `apps/web/app/(workspace)/agents/page.tsx`: clickable `<div onClick={...}>` (line 508), unlabeled search field, unlabeled icon-only buttons, dialog accessibility verification needed.
   - `apps/web/app/(workspace)/research/page.tsx`: Depth, Model Budget, and Domain `<select>` controls and memory content/search inputs lack accessible `<label>` / `aria-label` associations.

---

*Next Phase: Phase 1 — Build and Configuration Stabilization.*
