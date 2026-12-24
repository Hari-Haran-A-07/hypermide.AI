# HYPERMIND — Universal AI Ecosystem

<div align="center">

![HYPERMIND Banner](https://img.shields.io/badge/HYPERMIND-Universal%20AI%20Ecosystem-7C65F6?style=for-the-badge)

[![Next.js](https://img.shields.io/badge/Next.js-14.2-black?style=flat-square&logo=next.js)](https://nextjs.org)
[![NestJS](https://img.shields.io/badge/NestJS-10.4-E0234E?style=flat-square&logo=nestjs)](https://nestjs.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript)](https://typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20+%20pgvector-4169E1?style=flat-square&logo=postgresql)](https://postgresql.org)
[![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

**Unified Multi-Model AI Chat, Persistent Memory, Deep Research & Autonomous Agent Workspace**

</div>

---

## Current Capabilities (Day 1 – Day 11)

| Module | Implemented Scope | Status |
|---|---|---|
| **Authentication & Session Security** | JWT access/refresh rotation, Argon2id hashing, backend `/api/v1/auth/*` integration, client auto-refresh & route protection, ThrottlerGuard rate limiting (`60000ms` windows), Socket.IO `/ws` JWT checks | Verified Live (PostgreSQL 16 + Redis 7 + NestJS + Chrome E2E) |
| **Global Multilingual Engine (`/i18n`, `/chat`)** | 17 target languages (`en`, `ta`, `hi`, `es`, `fr`, `de`, `pt`, `ar`, `zh`, `ja`, `ko`, `bn`, `te`, `ml`, `kn`, `mr`, `ur`), Unicode/marker script detection, mixed-language tolerance, Arabic/Urdu `RTL` layout, localized greetings & refusals, conversation language overrides | Verified Live (PostgreSQL 16 + API Jest + Chrome E2E) |
| **AI Identity & Voice System (`/preferences`, `/voice`)** | Voice-selected default identities (`MASCULINE` -> `Mr. Hyper`, `FEMININE` -> `Mrs. Hyper`, never user-gender inferred), atomic DB-enforced 2-change nickname allowance, restore default, browser Web Speech/synthesis & text fallback, privacy controls | Verified Live (PostgreSQL 16 concurrency CAS + Chrome E2E; server STT/TTS keys unset -> `UNAVAILABLE`) |
| **Global Content Safety & Regional Age Assurance (`/safety`, `/age-assurance`)** | Permanent zero-tolerance block on explicit sexual/nude content across all tiers, regions, channels & ages; 10-region policy thresholds; rejects payment-card-only & self-declaration proofs; honest `NOT_VERIFIED` status without external provider | Verified Live (10/10 Security Cases + PostgreSQL 16 + Chrome E2E) |
| **Subscriptions & Inclusive 6-Month Pro Promo (`/subscriptions`, `/promotions`)** | Server-enforced `FREE`, `PREMIUM`, `PRO`, `BYOK`, `TEAM`, `ENTERPRISE` entitlements, inclusive single-redemption `HYPERMIND_PRO_6M` trial (`6` calendar months `PRO` -> auto-revert `FREE`, no auto-charge) | Verified Live (PostgreSQL 16 + Chrome E2E; Stripe billing keys unset -> `503`) |
| **Capability-Aware Model Router & Chat (`/chat`, `/chat/[id]`)** | Live Server-Sent Events (`/api/v1/chat/stream`), `/api/v1/chat/completions`, 12-category classifier, `disableFallback` / `preferredProvider` / privacy / vision constraints, Ollama endpoint config + `/probe`, Knowledge Grounding & Document attachment toggles, `Sources:` attribution chips | Verified transport, routing constraints, Postgres persistence & Chrome E2E; upstream LLM keys unset |
| **Document & File Intelligence (`/api/v1/files/*`)** | Magic-byte validation, executable PE/ELF blocking, native `DOCX`/`XLSX`/PDF/`CSV`/`JSON`/code extraction, honest `ocr_required` PDF flag, image dimensions, SHA-256 deduplication, confined local/R2 storage, `FileEmbedding` chunk search & cited Q&A (`/ask`) | Verified Live (PostgreSQL 16 `pgvector` + File Upload/Download/Delete + Chrome E2E) |
| **Unified Knowledge Engine (`/knowledge`)** | Hybrid retrieval across Memory, Uploaded Documents, Research Reports & Chat History (`/api/v1/knowledge/search`, `/sources`), strict `(embeddingModel, embeddingDimension)` space isolation, prompt-injection stripping, `/chat` grounding | Verified Live (PostgreSQL 16 `pgvector` + Chrome E2E) |
| **Conversations, Messages, Users & Observability** | Full user-scoped CRUD, `X-Request-ID` correlation middleware, `/api/v1/usage/summary` & `/api/v1/usage/observability` (`actual` vs `estimated` vs `unknown` usage) & redacted audit events | Verified Live (PostgreSQL 16 + Supertest + Chrome E2E) |
| **Agent Orchestrator (`/agents`)** | 7 registered agents, topological DAG scheduler, per-user concurrency caps (`12`), delegation bounds (`10`), provenance tracking, grounded `VerificationAgent`, Socket.IO `/ws` updates | Verified Live (PostgreSQL 16 + Live `/ws` Redis + Chrome E2E) |
| **Deep Research Engine (`/research`)** | SSRF-validated external URLs, Wikipedia/arXiv live retrieval with `publishedAt`, cross-source corroboration, contradiction checks, 10-section normalized Markdown/JSON exports | Verified Live with public **Wikipedia & arXiv HTTPS** + Postgres/Redis; commercial search keys unset |
| **Persistent User Memory** | User-isolated short/working/long-term/permanent memory, OpenAI/Google embedding space metadata, live Redis cache + `pgvector` `<=>` SQL search | Verified Live (`pgvector 1.0.0` `<=>` cosine search + Redis + Chrome E2E) |
| **Multimodal Registry (`/settings`)** | `/api/v1/capabilities/modalities` & `/inspect-image` truthful availability reporting; UI Matrix + Observability Snapshot in Workspace Settings | Verified Live (PostgreSQL + Supertest + Chrome E2E) |
| **Creative Studio Interfaces (`/studio`)** | UI scaffolds & planning views for animation/film/storyboard/VFX/video workflows | UI Foundation Only (honestly marked `UNAVAILABLE` for rendering) |

---

## Repository Structure

```text
hypermide.AI/
├── apps/
│   ├── web/                  # Next.js 14 App Router frontend (@hypermind/web)
│   └── api/                  # NestJS 10 modular API (@hypermind/api)
├── packages/
│   ├── shared-types/         # Shared TypeScript contracts (@hypermind/shared-types)
│   └── ai-providers/         # Multi-provider routing & adapters (@hypermind/ai-providers)
├── prisma/
│   ├── schema.prisma         # PostgreSQL 16 + pgvector schema (17 models, incl. Day 11 prefs/age/promos)
│   ├── migrations/           # Prisma SQL migrations (0001_init, 0002_day11_global_identity_safety_billing)
│   └── init-extensions.sql   # Initializes vector, pg_trgm, and uuid-ossp
├── docs/                     # Day 1–Day 11 engineering & architecture docs
├── docker-compose.yml        # Loopback-bound PostgreSQL (pgvector) + Redis 7 services
├── pnpm-workspace.yaml       # Workspace definition (apps/*, packages/*)
└── turbo.json                # Monorepo build/test pipeline
```

---

## Prerequisites & Setup

### Prerequisites
- Node.js `>= 20.0.0`
- pnpm `9.x` (`packageManager: pnpm@9.14.2`)
- Docker Desktop (recommended for PostgreSQL + `pgvector` and Redis)

### Installation

```bash
git clone https://github.com/Hari-Haran-A-07/hypermide.AI.git
cd hypermide.AI
pnpm install
cp .env.example .env
```

### Database & Redis Setup (Docker)

```bash
docker compose up -d
pnpm prisma:generate
pnpm prisma migrate dev --schema=prisma/schema.prisma
```

> **Note:** Prisma commands must target `prisma/schema.prisma` (root `package.json` scripts and CI workflows already pass `--schema=prisma/schema.prisma`, and `apps/api/package.json` configures `prisma.schema = ../../prisma/schema.prisma`).

### Environment Variables

Configure `.env` at the repository root (or `apps/api/.env` / `apps/web/.env.local`):

- **Database & Cache:** `DATABASE_URL`, `REDIS_URL`
- **Authentication:** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`
- **AI Providers (configure at least one for live chat/research completions):** `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_AI_API_KEY`, `DEEPSEEK_API_KEY`, or OpenAI-compatible `OPENAI_COMPAT_BASE_URL`
- **Frontend & CORS:** `PORT=4000`, `FRONTEND_URL=http://localhost:3000`, `NEXT_PUBLIC_API_URL=http://localhost:4000`, `NEXT_PUBLIC_WS_URL=ws://localhost:4000`
- **Throttling:** `THROTTLE_TTL=60` (seconds in env, converted to `60000ms` by `AppModule`), `THROTTLE_LIMIT=100`

---

## Development, Build & Test Commands

### Run Locally (Windows PowerShell or bash)

```bash
# Development servers
pnpm --filter @hypermind/api start:dev
pnpm --filter @hypermind/web dev

# Prisma client generation
pnpm prisma:generate

# TypeScript checks & ESLint across workspace
pnpm -r typecheck
pnpm --filter @hypermind/api lint
pnpm --filter @hypermind/web lint

# Production builds
pnpm --filter @hypermind/api build
pnpm --filter @hypermind/web build

# Automated tests (offline suites use stateful/mocked Prisma & Redis doubles)
pnpm --filter @hypermind/api test
pnpm --filter @hypermind/api test:e2e
pnpm --filter @hypermind/web test
pnpm --filter @hypermind/ai-providers test
```

> **Windows Note:** `apps/api/nest-cli.json` sets `deleteOutDir: false` to avoid `EPERM` directory lock issues on OneDrive-synced Windows workspaces during `nest build`. On OneDrive paths, remove stale `apps/web/.next` before running `next build` if Next.js encounters `EINVAL: readlink`. Also run `pnpm -r typecheck` directly when `turbo` sandbox access to user `%APPDATA%` is restricted.

---

## API Documentation & Real-Time Events

- **Swagger / OpenAPI:** Available at `http://localhost:4000/api/docs` when `@hypermind/api` is running.
- **API Prefix:** `http://localhost:4000/api/v1`
- **WebSocket Gateway:** Socket.IO namespace `/ws` authenticated with JWT via `handshake.auth.token` or Bearer header. Events: `agent:update`, `agent:step`, `agent:approval_required`, `agent:subscribe` (verified against task ownership).
- Detailed endpoint references and engineering reports:
  - [docs/day6_api_reference.md](./docs/day6_api_reference.md)
  - [docs/day7_implementation_report.md](./docs/day7_implementation_report.md)
  - [docs/day8_implementation_report.md](./docs/day8_implementation_report.md)
  - [docs/day9_architecture.md](./docs/day9_architecture.md)
  - [docs/day9_implementation_report.md](./docs/day9_implementation_report.md)
  - [docs/day9_testing_report.md](./docs/day9_testing_report.md)
  - [docs/day9_release_notes.md](./docs/day9_release_notes.md)
  - [docs/day10_architecture.md](./docs/day10_architecture.md)
  - [docs/day10_implementation_report.md](./docs/day10_implementation_report.md)
  - [docs/day10_testing_report.md](./docs/day10_testing_report.md)
  - [docs/day10_release_notes.md](./docs/day10_release_notes.md)
  - [docs/day11_architecture.md](./docs/day11_architecture.md)
  - [docs/day11_api_reference.md](./docs/day11_api_reference.md)
  - [docs/day11_implementation_report.md](./docs/day11_implementation_report.md)
  - [docs/day11_testing_report.md](./docs/day11_testing_report.md)
  - [docs/day11_security_report.md](./docs/day11_security_report.md)
  - [docs/day11_release_notes.md](./docs/day11_release_notes.md)

---

## Roadmap Status

- [x] Day 1: Architecture & Engineering Blueprint (`/docs`)
- [x] Day 2: Next.js 14 Frontend Shell & Theme System
- [x] Day 3: NestJS Backend Core, Prisma Schema & Auth Module
- [x] Day 4: Multi-Model AI Provider Adapters & Router
- [x] Day 5: Central Agent Orchestrator & 7 Specialized Sub-Agents
- [x] Day 6: Persistent User Memory, Context Engineering & Deep Research Engine
- [x] Day 7: Monorepo Stabilization, Live Auth/SSE Chat/WebSocket Integration, Accessibility, Performance & E2E Tests
- [x] Day 8: Intelligent Auto-Routing, Circuit Breakers, Topological DAG Collaboration, Redis-Resilient Memory, Research Credibility Tiers & UX Telemetry
- [x] Day 9: Real-World Infrastructure & Hardening *(Docker PostgreSQL 16 + `pgvector 1.0.0`, Docker Redis 7.4.11, Prisma `0001_init` migration, live Wikipedia & arXiv research, NestJS TCP/SSE/Socket.IO & real-Postgres Chrome E2E verified)*
- [x] Day 10: Live AI Intelligence, Unified Knowledge Engine, Document Intelligence, Multimodal Capability Registry & Observability *(All offline & live Docker PostgreSQL/Redis/Wikipedia/arXiv/Chrome E2E suites verified; external LLM keys, paid search keys, and local Ollama daemon remain unset on host)*
- [x] Day 11: Global Multilingual Engine (17 languages + RTL), Personalized AI Identity (`Mr. Hyper`/`Mrs. Hyper`, 2-change nickname cap), Honest Voice Architecture, Global Zero-Tolerance Safety, Regional Age Assurance & Subscriptions + 6-Month Pro Promo *(All offline, 10 mandatory security cases, live PostgreSQL/Redis, and headless Chrome E2E suites verified; external STT/TTS, age verifier, LLM, and Stripe keys remain unset on host)*

---

## Known Limitations

- **Live Upstream AI Providers Unverified (Missing Keys):** Provider adapters, health probes, and Ollama routing (`OLLAMA_BASE_URL`) are implemented and tested, **however** no commercial provider API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_AI_API_KEY`, `DEEPSEEK_API_KEY`, `OPENAI_COMPAT_*`) or active local Ollama daemon exist on this machine.
- **Commercial Search Keys Optional:** Open research endpoints (`Wikipedia`, `arXiv`) work live without keys; paid search engines (`TAVILY_API_KEY`, `SERPER_API_KEY`, `BRAVE_SEARCH_API_KEY`) require keys in `.env`.
- **Voice STT/TTS, Age Assurance & Paid Billing Gateways Unconfigured:** `ELEVENLABS_API_KEY` / `AZURE_SPEECH_KEY`, `AGE_ASSURANCE_PROVIDER` / `AGE_ASSURANCE_API_KEY`, and `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` are unset cleanly on host — capabilities report `UNAVAILABLE` / `NOT_VERIFIED` rather than simulating external verification or charges.
- **OCR & Video Rendering Engines:** Scanned/image-only PDFs return `extractionStatus: "ocr_required"`, and creative/cinema video generation remains marked `UNAVAILABLE` on `/api/v1/capabilities/modalities` until external engines are wired.
- OAuth sign-in buttons (Google/GitHub) require server-side OAuth credentials and strategy routes before interactive OAuth flows operate.

## License

MIT License — see [LICENSE](LICENSE).
