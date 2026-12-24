# HYPERMIND AI — Day 11 Latency & Performance Report

**Date:** 2026-12-24  
**Environment:** Windows local Docker (`PostgreSQL 16 + pgvector 1.0.0`, `Redis 7.4.11`), NestJS 10, Next.js 14.2.35 production build.

---

## Measured Build & Runtime Timings (Directly Observed)

| Measurement | Observed Result | Source Command |
|---|---|---|
| Next.js Production Build (`apps/web`) | `87.3 kB` Shared First Load JS across `18/18` routes (`/chat`: `227 kB`, `/chat/[id]`: `268 kB`, `/settings`: `189 kB`) | `pnpm --filter @hypermind/web build` |
| Monorepo API Jest Unit Suite (`13` suites, `132` tests) | `16.018s` total runtime | `pnpm --filter @hypermind/api test` |
| Day 8 Supertest E2E Telemetry | `bootMs=251.1`, `samples=11`, `p50Ms=16.36`, `p95Ms=324.81` (`11.344s` suite) | `pnpm --filter @hypermind/api test:e2e` |
| Day 11 Live PostgreSQL Suite (`4` tests) | `5.89s` (full suite) / `119ms` atomic concurrent nickname race test / `135ms` 6-mo promo + expiry check | `jest --config ./test/jest-day11-postgres.json` |
| Day 10 Live PostgreSQL Document Pipeline (`1` test) | `uploadAndIndexMs=36.95` (`6.269s` suite) | `jest --config ./test/jest-day10-postgres.json` |
| Day 9 Live pgvector Cosine & Research (`3` tests) | `store3Ms=54.37`, `vectorSearchMs=5.61`, `liveSearchMs=965.01` (`8.189s` suite) | `jest --config ./test/jest-day9-postgres.json` |
| Day 9 Live Redis + SSE + Concurrent HTTP (`n=20`) | `sseRoundTripMs=70.4`, `p50Ms=35.43`, `p95Ms=35.76`, `maxMs=35.76` | `jest --config ./test/jest-day9-live.json` |

---

## Architecture Performance Guardrails
- `IdentityService.resolveChatIdentityContext` runs a single indexed `UserPreference` lookup by `@unique userId` (`< 1ms` in local Postgres).
- `ContentSafetyService.moderateInput` executes pure in-memory regex + UTF-8 normalization in `< 1ms` prior to provider dispatch, preventing wasted LLM tokens and quota charges on blocked requests.
- `Day11SettingsPanels` lazy-loads tab data per active settings panel with `AbortController` cleanup and cancels active `window.speechSynthesis` / `SpeechRecognition` instances cleanly on unmount.
