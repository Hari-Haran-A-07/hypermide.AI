# HYPERMIND AI — Day 10 RAG & Live Vector Retrieval Benchmarks

**Date:** 2026-12-24  
**Environment:** Docker PostgreSQL 16 (`pgvector/pgvector:pg16`, `vector 1.0.0`) on `127.0.0.1:5432` + Docker Redis `7.4.11` on `127.0.0.1:6379`

---

## 1. Live Measured Benchmarks (Zero Database Mocks)

| Operation | Measured Latency | Test Suite | Notes |
|---|---|---|---|
| Document upload, magic-byte validation, Markdown extraction, chunking & `file_embeddings` write | **40.03 ms** | `day10-live-postgres.live-test.ts` | Live PostgreSQL 16 insert + local SHA-256 disk write |
| Full Document + Memory + Knowledge + Cross-User Isolation E2E test | **1,216 ms** (`18.31 s` total suite incl. Nest boot) | `day10-live-postgres.live-test.ts` | Includes `.exe` rejection, `ocr_required` PDF check, `<=>` vector similarity, Q&A & delete cleanup |
| Store 3 Memory Records + write 1536-dim vectors to `pgvector` | **105.66 ms** | `day9-live-postgres.live-test.ts` | `DAY9_LIVE_PGVECTOR_BENCHMARK` |
| `pgvector` `<=>` cosine similarity ranking over PostgreSQL | **13.79 ms** | `day9-live-postgres.live-test.ts` | Deterministic unit vectors (`cosine = 0.99+` for rank 1) |
| Live Redis Memory Cache + Invalidations | **38 ms** | `day9-live-redis.live-test.ts` | Live Docker Redis `7.4.11` |

---

## 2. Limitations Clearly Distinguished
- Live external dense embedding calls (`OpenAI text-embedding-3-small`, `Google text-embedding-004`) remain **BLOCKED** by missing API keys on host; dense `pgvector` distance queries were verified using `deterministic-test-1536` test vectors (`isTestVector: true`) isolated strictly from non-matching embedding spaces.
