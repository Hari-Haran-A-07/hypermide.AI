# HYPERMIND AI — Day 9 Database & Prisma Production Readiness Report

**Verification Date:** 2026-12-23  
**Prisma Version:** `5.22.0` (`prisma/schema.prisma`, PostgreSQL 16 + `pgvector 1.0.0`, `pg_trgm 1.6`, `uuid-ossp 1.1`)

---

## 1. Live Migration & Schema Drift Verification

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Extension Mapping Fix | [schema.prisma](file:///c:/Users/User/OneDrive/Attachments/Desktop/hyper%20mind%20AI/prisma/schema.prisma#L12), [migration.sql](file:///c:/Users/User/OneDrive/Attachments/Desktop/hyper%20mind%20AI/prisma/migrations/0001_init/migration.sql#L8) | **FIXED & VERIFIED** | Mapped `uuid_ossp` -> `uuid_ossp(map: "uuid-ossp")` so `CREATE EXTENSION IF NOT EXISTS "uuid-ossp"` succeeds against real PostgreSQL |
| Live Migration Deploy | `pnpm exec prisma migrate deploy --schema=prisma/schema.prisma` | **PASS** | Applied `0001_init/migration.sql` cleanly (`13` tables, `3` extensions) |
| Migration & Drift Status | `prisma migrate status` & `prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code` | **PASS (0 Drift)** | `Database schema is up to date! No difference detected.` |
| Client Generation | `pnpm prisma:generate` | **PASS** | Generated `@prisma/client` `v5.22.0` |
| Live SQL, Transactions, Restart & `pgvector` Suite | `npx jest --config ./test/jest-day9-postgres.json --no-cache` | **PASS (3/3)** | Executed against live Postgres & Redis (`store3Ms=40.44`, `vectorSearchMs=4.37`) |

---

## 2. Live PostgreSQL Production Bugs Caught & Resolved

1. **Extension Name `uuid_ossp` vs `"uuid-ossp"` (`prisma/schema.prisma`, `0001_init/migration.sql`):**
   - Running `prisma migrate deploy` against real `pgvector/pgvector:pg16` revealed `ERROR: extension "uuid_ossp" is not available`. Added `map: "uuid-ossp"` and regenerated migration extension clause.
2. **Prisma Middleware Null-Args & Soft-Delete Cleanup (`apps/api/src/shared/prisma/prisma.service.ts`):**
   - Added `SOFT_DELETE_MODELS` allowlist (`User`, `Conversation`, `Message`, `File`, `MemoryRecord`, `Project`) so non-soft-delete models (`AgentTask`, `ApiKey`, etc.) execute hard deletes without `Unknown argument 'deletedAt'`.
   - Fixed `TypeError: Cannot set properties of undefined (setting 'data')` when `deleteMany()` / `findMany()` is invoked without arguments by initializing `params.args = params.args ?? {}`.
   - Added `bypassSoftDelete` guard inside `cleanDatabase()` (`NODE_ENV === 'test'`) so ordered child-to-parent cleanup actually deletes test rows from PostgreSQL instead of soft-deleting them.
3. **Raw SQL Column Casing Mismatch (`apps/api/src/modules/memory/memory.service.ts`):**
   - Fixed 4 parameterized `$executeRaw` / `$queryRaw` statements on `memory_records` that used unquoted `snake_case` columns (`user_id`, `deleted_at`, `expires_at`, `updated_at`) instead of Prisma's actual quoted camelCase PostgreSQL columns (`"userId"`, `"deletedAt"`, `"expiresAt"`, `"updatedAt"`).
   - Paired with `normalizeVectorDimension(values, 1536)` for `vector(1536)` compatibility.
4. **Non-UUID Subtask ID Crashing `@db.Uuid` (`apps/api/src/modules/agents/agent-orchestrator.service.ts`):**
   - Real PostgreSQL rejected `agentTask.create()` for subtasks using `${parentTaskId}-${sub.agentType}` (`Error creating UUID, invalid character ... found 'R' at 38`). Replaced with `randomUUID()`.
