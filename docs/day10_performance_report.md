# HYPERMIND AI — Day 10 Performance & Resource Report

**Date:** 2026-12-24  
**Environment:** Windows 11 · Node.js `v24.21.0` · Docker PostgreSQL 16 (`pgvector`) · Docker Redis `7.4.11`

---

## 1. Measured Latencies & Throughput

| Metric | Measured Result | Source |
|---|---|---|
| API NestJS boot + 11 HTTP samples (`day8-integration.e2e-spec.ts`) | `bootMs=238.5`, `p50Ms=11.48ms`, `p95Ms=271.89ms` | `test:e2e` |
| 20 Concurrent Authenticated HTTP Calls + Security Headers | `p50Ms=36.47ms`, `p95Ms=36.85ms`, `maxMs=36.85ms` | `day9-live-redis.live-test.ts` |
| Live SSE Round-Trip Over TCP Loopback | `sseRoundTripMs=68.3ms` | `day9-live-redis.live-test.ts` |
| Live Document Upload + Magic Validation + Chunking + Postgres Indexing | `uploadAndIndexMs=40.03ms` | `day10-live-postgres.live-test.ts` |
| Live `pgvector` `<=>` Cosine Search | `vectorSearchMs=13.79ms` (`store3Ms=105.66ms`) | `day9-live-postgres.live-test.ts` |
| Live External Research (`Wikipedia` + `arXiv` HTTPS) | `liveSearchMs=1075.76ms` (`6` real sources) | `day9-live-postgres.live-test.ts` |

---

## 2. Frontend Next.js 14 Production Bundle Footprint
From verified `pnpm --filter @hypermind/web build`:
- Shared First Load JS: **87.3 kB**
- `/knowledge`: **11.6 kB** route (`124 kB` First Load JS)
- `/chat`: **6.52 kB** route (`201 kB` First Load JS)
- `/chat/[id]`: **60.6 kB** dynamic route (`250 kB` First Load JS)
- `/research`: **12.2 kB** (`173 kB`), `/agents`: **13.8 kB** (`174 kB`), `/settings`: **9.14 kB** (`182 kB`)
- All 18 app routes built cleanly with zero ESLint/TS issues.
