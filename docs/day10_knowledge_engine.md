# HYPERMIND AI — Day 10 Unified Knowledge Engine

**Scope:** Phase 3 — `KnowledgeModule`, Hybrid Retrieval, Embedding-Space Isolation & Chat Context Grounding

---

## 1. Architecture (`apps/api/src/modules/knowledge/`)
- `KnowledgeController` (`POST /api/v1/knowledge/search`, `GET /api/v1/knowledge/sources`, `GET /api/v1/knowledge/stats`, JWT-guarded)
- `KnowledgeService` combining 4 user-isolated knowledge sources in parallel:
  1. **Documents** (`FilesService.searchChunks` across `files` + `file_embeddings`)
  2. **Persistent Memory** (`MemoryService.searchRelevantMemories` across `memory_records`)
  3. **Research Reports** (`agent_tasks` where `agentType = 'RESEARCH'`, `parentTaskId IS NULL`, `status = 'COMPLETED'`)
  4. **Conversations** (`messages` joined cleanly through user-owned non-deleted `conversations`)

---

## 2. Hybrid Scoring, Deduplication & Safety
- Combines vector similarity (`pgvector <=>` when compatible dense vectors are indexed), lexical term overlap, and exponential recency decay.
- Normalizes & deduplicates snippets (`sourceType:sourceId:prefix`), applies `minScore` and `dateFrom` filters, and runs `SecurityService.detectPromptInjection` across every retrieved snippet.
- During chat generation (`AiService.prepareConversationAndContext`), `KnowledgeService.assembleContextForChat(userId, query, { fileIds, enableKnowledge, tokenBudget: 1600 })` excludes flagged injection snippets, wraps context via `SecurityService.wrapUntrustedContent(...)`, and attaches `knowledgeSources` attributions to both `POST /chat/complete` responses and SSE `routing`/`done` events.

---

## 3. Strict Embedding-Space Isolation
Both `MemoryService` (`searchRelevantMemories`, `advancedSearch`, `searchCompatibleVectors`) and `FilesService` (`searchChunks`) tag rows with `{ embeddingModel, embeddingProvider, embeddingDimension, embeddingVersion, isTestVector }` in JSONB `metadata` and enforce `(metadata->>'embeddingModel') = <activeModel>` before running `<=>` cosine comparisons. Incompatible embedding spaces never silently mix.
