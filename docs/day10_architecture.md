# HYPERMIND AI — Day 10 Final Architecture Documentation

**Milestone:** Day 10 — Connected HYPERMIND AI Intelligence Engine  
**Date:** 2026-12-24

---

## 1. Unified Platform Overview

HYPERMIND AI connects multi-provider LLM routing, persistent pgvector memory, native document intelligence, hybrid knowledge retrieval, autonomous multi-agent collaboration, deep scholarly research, multimodal capability discovery, and correlated request observability on a single TypeScript monorepo.

### Architecture Components
- **Frontend (`apps/web` — Next.js 14 App Router):** `/chat`, `/chat/[id]`, `/knowledge`, `/research`, `/agents`, `/studio`, `/settings`, `/login`, `/register`.
- **Backend API (`apps/api` — NestJS 10.4):**
  - `AiModule` & `ContextModule`: 12-category classifier, strict `disableFallback`/`preferredProvider`/privacy/vision/tool routing, Ollama & OpenAI-compatible support, Knowledge Context assembly, SSE streaming + attribution.
  - `FilesModule`: `/api/v1/files/*`, magic-byte validation, PE/ELF blocking, native `DOCX`/`XLSX`/PDF/`CSV`/`JSON`/code extraction, `ocr_required` honest flag, PNG/JPEG/GIF metadata, token-aware chunking, R2/local storage, SHA-256 deduplication, extractive/AI document Q&A.
  - `KnowledgeModule`: `/api/v1/knowledge/{search,sources,stats}` hybrid search across Memory, Documents, Research Reports, and Conversations with embedding-space compatibility checks and prompt-injection filtering.
  - `ResearchModule`: SSRF-safe external URL validator, Wikipedia/arXiv live retrieval with `publishedAt`, 10-section structured Markdown & JSON reports.
  - `AgentsModule`: 7 registered agents (`RESEARCH`, `CODING`, `CINEMA`, `CREATIVE`, `DATA_ANALYSIS`, `SECURITY`, `VERIFICATION`), per-user active task concurrency cap (`12`), bounded subtask cap (`10`), grounded `VerificationAgent`.
  - `MultimodalModule`: `/api/v1/capabilities/{modalities,inspect-image}` truthful modality availability registry.
  - `UsageModule`: `/api/v1/usage/{summary,observability}` separating actual vs estimated vs unknown usage alongside redacted audit trails and `X-Request-ID` correlation.
- **Data Layer (`prisma/schema.prisma`):** PostgreSQL 16 + `pgvector 1.0.0` (`files`, `file_embeddings`, `memory_records`, `conversations`, `messages`, `agent_tasks`, `execution_logs`, `usage_records`, `users`, `subscriptions`, `api_keys`, `projects`, `conversation_folders`) + Redis `7.4.11`.
