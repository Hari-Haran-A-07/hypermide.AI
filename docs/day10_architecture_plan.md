# HYPERMIND AI — Day 10 Architecture Plan

**Date:** 2026-12-23  
**Guiding Rule:** Extend existing NestJS modules, Prisma 13-model schema, `@hypermind/ai-providers`, `@hypermind/shared-types`, and Next.js workspace rather than replacing completed Day 1–9 components.

---

## 1. End-to-End Intelligence Pipeline Architecture

```text
USER REQUEST (Chat / Research / Knowledge Q&A / Agent Goal)
  │
  ├─► 1. Intent & Security Screen (AiService.classifyTask + SecurityService)
  ├─► 2. Unified Knowledge & Memory Retrieval (KnowledgeService + MemoryService + FilesService)
  ├─► 3. Context Engineering & Token Budgeting (ContextService)
  ├─► 4. Capability-Aware Model Routing (AiService.selectBestModel / disableFallback guard)
  ├─► 5. Multi-Agent & Research Orchestration (AgentOrchestrator + ResearchService)
  ├─► 6. Verification & Claim Grounding (VerificationAgent)
  └─► 7. Response Streaming / Attribution / Usage Telemetry / Safe Memory Storage
```

---

## 2. Module Responsibilities

1. **AI Providers & Model Router (`apps/api/src/modules/ai/`, `packages/ai-providers/`):**
   - Add `OLLAMA_BASE_URL` / `OLLAMA_MODEL` local inference support and provider `healthCheck()` / live `/v1/models` probe.
   - Extend `ModelCapabilities` & `classifyTask()` across all Day 10 task categories (`coding`, `debugging`, `math`, `data_analysis`, `research`, `document_analysis`, `creative_writing`, `cinema`, `image_understanding`, `summarization`, `verification`, `fast`).
   - Add `preferredProvider`, `disableFallback`, `requireVision`, `requireTools`, `fileIds`, and `enableKnowledge` on `ChatRequestDto` so user-selected models with fallback disabled fail cleanly rather than silently switching providers.
2. **Knowledge Intelligence Engine (`apps/api/src/modules/knowledge/`):**
   - Injects `PrismaService`, `MemoryService`, `FilesService`, `ResearchService`, `SecurityService`, `Redis`.
   - Performs hybrid search (SQL `<=>` vector distance within matching `(embeddingModel, embeddingDimension)` spaces + PostgreSQL `ILIKE` / `pg_trgm` lexical score) across Memory Records, Indexed Document Chunks (`FileEmbedding`), Verified Research Reports, and Conversation History, strictly filtered by `userId`.
   - Stores embedding metadata (`embeddingProvider`, `embeddingModel`, `embeddingDimension`, `embeddingVersion`, `isTestVector`) so different semantic models never mix blindly.
3. **Document & File Intelligence (`apps/api/src/modules/files/`):**
   - Implements `FilesController` (`/api/v1/files/*`) + `DocumentExtractorService` + dual-mode `FileStorageService` (Cloudflare R2 when credentials set; confined `.hypermind-storage/<userId>/` disk storage locally).
   - Security: extension allowlist, size limit (`15 MB`), magic-byte signature verification, safe sanitized filenames, SHA-256 checksum, path containment, untrusted content injection checks.
   - Native zero-bloat extractors: UTF-8 `TXT`/`MD`/`JSON`/`CSV`/`TSV`, real `ZIP + zlib` XML extraction for `DOCX`/`XLSX`, safe PDF stream/text extraction with honest `ocr_required` flag for scanned PDFs, and real image header (`PNG`/`JPEG`/`GIF`/`WebP`) dimension metadata extraction.
4. **Research & Agents (`apps/api/src/modules/research/`, `apps/api/src/modules/agents/`):**
   - SSRF URL validation on external URLs, publication timestamps (`publishedAt`), all 10 normalized report sections.
   - Per-user concurrent agent task caps, delegation loop prevention, and Verification Agent strict grounding (no automatic approval when upstream subtasks fail or leave unsupported claims).
5. **Multimodal Capabilities & Observability (`apps/api/src/modules/multimodal/`, `usage/`):**
   - `GET /api/v1/capabilities/modalities` reporting real live `AVAILABLE` / `CONFIGURED` / `VERIFIED` / `UNAVAILABLE` / `BLOCKED` status for text, embeddings, vision, documents, audio, and video.
   - Request correlation ID middleware (`X-Request-ID`), `UsageController` observability telemetry (`actualUsage` vs `estimatedCost` vs `unknownUsage`), latency & fallback counters.
6. **Unified Frontend Workspace (`apps/web/`):**
   - New `/knowledge` route for unified Knowledge Search & Document Intelligence (upload, preview extraction/index status, Q&A with chunk citations, download, delete).
   - Enhanced `/chat` & `/chat/[id]` with routing telemetry badges, document attachment/knowledge grounding, and optional fallback disable control.
   - Enhanced `/settings` with Multimodal Capability Registry & Observability telemetry panels.
