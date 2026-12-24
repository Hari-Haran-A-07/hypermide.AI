# HYPERMIND AI — Day 10 Implementation Plan

**Execution Sequence & Dependency Order:**

1. **Milestone A — AI Providers, Ollama Support & Capability-Aware Router (Phases 1–2):**
   - Update `.env.example`, `@hypermind/shared-types`, `packages/ai-providers`, `AiService`, `AiController`, and `ChatRequestDto`.
   - Enforce `disableFallback` & `preferredProvider`, finer intent categories, `healthCheck()`, Ollama configuration support, and rich `routing` telemetry.
2. **Milestone B — Document & File Intelligence + Storage + Extraction (Phase 6):**
   - Build `DocumentExtractorService` & safe storage layer inside `apps/api/src/modules/files/`.
   - Build `FilesService` + `FilesController` (`/upload`, list, detail, download, search, `ask`, `reindex`, delete) backed by `File` & `FileEmbedding` tables with cross-user ownership checks and magic-byte validation.
3. **Milestone C — Unified Knowledge Engine & Embedding Space Safety (Phase 3):**
   - Build `KnowledgeModule` (`KnowledgeService`, `KnowledgeController`) with hybrid semantic + keyword search across Memories, Documents, Research, and Conversations.
   - Tag `MemoryRecord.metadata` & `FileEmbedding.metadata` with embedding model/provider/version/test flags and enforce same-space vector queries.
   - Integrate `KnowledgeService` context retrieval cleanly into `ContextService` / `AiService`.
4. **Milestone D — Research 10-Section Pipeline, Agent Safety & Multimodal Registry (Phases 4, 5, 7):**
   - Add SSRF URL validation, publication timestamps, and full 10-section report export in `ResearchService` / `ExternalSearchService`.
   - Add concurrent task caps, delegation bounds, and grounded `VerificationAgent` checks in `AgentOrchestrator`.
   - Add `MultimodalModule` (`GET /api/v1/capabilities/modalities`).
5. **Milestone E — Observability, Correlation IDs, Security Hardening & CI (Phases 9, 10, 12):**
   - Propagate `X-Request-ID` headers across API responses & structured logs; expand `UsageService` & `UsageController` metrics.
   - Update `.github/workflows/ci.yml` cleanly while preserving existing jobs.
6. **Milestone F — Unified Frontend Workspace & Browser/Live Postgres E2E (Phases 8, 11, 13):**
   - Add `/knowledge` page + `apps/web/lib/api/knowledge-client.ts`, enhance `/chat`, `/settings`, and sidebar navigation.
   - Add unit + live PostgreSQL `pgvector` + live Wikipedia/arXiv + document upload/Q&A + headless Chrome E2E tests.
   - Run full regression checks and write all Day 10 engineering reports (`docs/day10_*.md`), stopping before any `git commit` or `git push`.
