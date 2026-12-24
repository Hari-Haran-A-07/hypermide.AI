# HYPERMIND AI — Day 7 Architecture

**Phase:** Enterprise Integration, System Stabilization, Real-Time Wiring & Accessibility  
**Baseline Commit:** `0b727c7`

---

## 1. End-to-End Request & Event Topology

```text
Next.js 14 Frontend (@hypermind/web)
  │
  ├── Auth & Session (useAuthStore + api-client.ts)
  │     ├── POST /api/v1/auth/login | register | refresh | logout
  │     └── Deduplicated 401 -> POST /auth/refresh retry loop
  │
  ├── Live Workspace Data (useConversationsStore)
  │     ├── GET|POST|PATCH|DELETE /api/v1/conversations
  │     ├── GET|POST /api/v1/conversations/:id/messages
  │     ├── GET|PATCH /api/v1/users/me + GET /users/me/notifications
  │     ├── GET /api/v1/usage/summary
  │     └── GET /api/v1/chat/models | /api/v1/chat/providers
  │
  ├── Live SSE Chat Pipeline (chat-client.ts -> AiController -> AiService)
  │     └── POST /api/v1/chat/stream (Accepts conversationId + messages)
  │           ├── 1. Verify Conversation ownership & persist User Message
  │           ├── 2. ContextService.buildContext() (Memory + Compression + Format)
  │           ├── 3. Provider Fallback Chain streaming + AbortController close hook
  │           └── 4. Persist Assistant Message + UsageRecord + emit SSE done event
  │
  └── Real-Time Socket.IO (socket-client.ts -> AppGateway namespace /ws)
        ├── JWT handshake authentication -> joins user:${userId}
        ├── agent:subscribe verified via PrismaService agentTask ownership
        └── Pushes agent:update, agent:step, agent:approval_required
```

---

## 2. Monorepo & Build Stabilization

- **Workspace Config:** Added `pnpm-workspace.yaml` declaring `apps/*` and `packages/*`.
- **Consistent Scripts:** Added `typecheck`, `lint`, `build`, and `prisma:*` scripts across `@hypermind/api`, `@hypermind/web`, `@hypermind/ai-providers`, `@hypermind/shared-types`, root `package.json`, `.github/workflows/ci.yml`, and `.github/workflows/deploy-api-railway.yml`.
- **Prisma Resolution:** Set `--schema=prisma/schema.prisma` at root/CI and `"prisma": { "schema": "../../prisma/schema.prisma" }` in `apps/api/package.json` because `schema.prisma` lives at repository root without an `apps/api/prisma` folder.
- **Database Readiness Config:** Added `docker-compose.yml` (`pgvector/pgvector:pg16` and `redis:7-alpine`) plus `prisma/init-extensions.sql` to initialize `vector`, `pg_trgm`, and `uuid-ossp`.

---

## 3. Backend Security, Context & API Additions

1. **Auth & Throttling:**
   - Enabled `APP_GUARD` with `ThrottlerGuard` in `AppModule`.
   - Fixed `@Throttle` TTL on `AuthController.register` and `AuthController.login` from `60` (ms) to `60000` (60 seconds in `@nestjs/throttler@6.8.0`).
   - Normalized `dto.email.trim().toLowerCase()` prior to lookup in `AuthService.register()` and `login()`.
   - Updated `ConfigModule.forRoot({ envFilePath: ['.env', '../../.env'] })` so running from `apps/api` or root resolves `.env`.
2. **REST Controllers Added (All `JwtAuthGuard`-protected & user-isolated):**
   - `UsersController` (`GET/PATCH /users/me`, `GET /users/me/notifications`) + safe `BigInt` -> `number` conversion on `Subscription.monthlyTokenBudget`.
   - `ConversationsController` (`GET/POST /conversations`, `GET/PATCH/DELETE /conversations/:id`).
   - `MessagesController` (`GET/POST /conversations/:conversationId/messages`).
   - `UsageController` (`GET /usage/summary`).
   - Fixed `AgentsController.getTask()` to throw `NotFoundException` (HTTP `404`) rather than returning HTTP `200` with `{ statusCode: 404 }`.
3. **Chat Context & Persistence (`AiModule` <-> `ContextModule`):**
   - Connected `AiModule` and `ContextModule` via `forwardRef` while keeping `ContextService` `@Optional()` in `AiService` for test compatibility.
   - `AiService.streamChat()` and `AiService.completeChat()` now invoke `ContextService.buildContext()`, persist incoming `USER` and outgoing `ASSISTANT` `Message` rows when `conversationId` is supplied, flush SSE chunks cleanly when `res.flush` is present, and bind an `AbortController` to HTTP request/response `close` events.
4. **WebSocket Room Isolation (`AppGateway`):**
   - Verified task ownership via `PrismaService` (`where: { id: taskId, userId }`) inside `handleAgentSubscribe` before joining `task:${taskId}`, and targeted broadcasts cleanly to `user:${userId}`.

---

## 4. Frontend Real API, Performance & Accessibility Architecture

- **Unified HTTP & Token Management (`apps/web/lib/api/api-client.ts`):** Handles bearer headers, persistent (`localStorage`) or session (`sessionStorage`) tokens, deduplicated 401 token refresh (`refreshAccessToken`), and automatic unauthorized cleanup.
- **Route Protection & Session Restoration (`apps/web/app/(workspace)/layout.tsx`, `useAuthStore`):** Restores `/users/me` profile on load and redirects unauthenticated visitors to `/login?redirect=...`.
- **Live Chat (`chat/page.tsx`, `chat/[id]/page.tsx`, `chat-client.ts`):** Creates real conversations via `/conversations`, carries pending prompts keyed by conversation UUID, streams live SSE chunks with `AbortController` stop support, handles fallback notifications, and removes simulated `setTimeout` word streaming and mock conversations.
- **Event-Driven Agents Dashboard Performance:** Replaces unconditional 10s `setInterval` polling (previously 4 API requests every 10s even unauthenticated or hidden) with Socket.IO push updates, auth-gating, `AbortController` request cancellation, in-flight deduplication, and `document.visibilityState`-aware fallback intervals (30s idle/connected, 5s active fallback when WS disconnected, 0 when hidden or unauthenticated).
- **Accessibility Fixes:** Added semantic `<button>` elements replacing clickable `<div>` cards, explicit `<label htmlFor>` / `aria-label` associations for search fields, `Depth` / `Model Budget` / `Domain` selects, memory form inputs, icon-only clear/close buttons, and `aria-labelledby` modal dialog headings with `Escape` key handling.
