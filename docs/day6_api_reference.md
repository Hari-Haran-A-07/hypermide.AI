# HYPERMIND AI — Day 6 API Reference

Base URL: `/api/v1`  
Authentication: All endpoints below require `Authorization: Bearer <accessToken>` (`JwtAuthGuard`). All data queries and actions are strictly scoped to `req.user.sub`.

---

## 1. Deep Research Endpoints (`/api/v1/research`)

### `POST /api/v1/research`
Starts a deep research investigation (planning -> subtask DAG -> search -> verification -> report).

**Request Body (`StartResearchDto`):**
```json
{
  "query": "Compare pgvector HNSW vs dedicated vector databases in multi-tenant RAG",
  "depth": "standard",
  "domain": "TECHNOLOGY",
  "includeExternalSearch": true,
  "requireExternalApproval": false,
  "modelBudget": "balanced",
  "saveToMemory": false,
  "consentGiven": false,
  "context": "Focus on hybrid SQL filtering and operational overhead"
}
```
- `depth`: `"quick" | "standard" | "deep"` (optional, default `"standard"`)
- `domain`: `"TECHNOLOGY" | "AI_ML" | "SCIENCE" | "SECURITY" | "BUSINESS" | "FINANCE" | "HEALTHCARE" | "POLICY" | "GENERAL"` (optional auto-classified)
- `requireExternalApproval`: pauses execution at `"awaiting_approval"` until `/approve` is called.

**Response (`201`):** Returns `ResearchSession` containing `id`, `status`, `progressPercent`, `plan`, and `createdAt`. Returns `400` if unsafe prompt-injection pattern is detected.

---

### `GET /api/v1/research`
Lists the authenticated user's research history (paginated).

**Query Params:** `page` (default `1`), `limit` (default `20`), `status` (optional `AgentStatus`).  
**Response (`200`):** `{ items: ResearchSession[], total, page, limit, totalPages }`.

---

### `GET /api/v1/research/capabilities`
Returns configured search integrations, provider configuration flags (no secrets), model capability matrix, and registered research agents.

---

### `GET /api/v1/research/audit/logs`
Returns security and research audit trail events belonging to the authenticated user (`limit`, default `50`).

---

### `GET /api/v1/research/:id`
Returns full `ResearchSession` including `plan`, live progress, and `report` (once completed). Returns `404` if not owned by the authenticated user.

---

### `GET /api/v1/research/:id/plan`
Returns only the `ResearchPlan` and subtask statuses.

---

### `GET /api/v1/research/:id/sources`
Returns `{ sources, contradictions, verification }` from the completed research report.

---

### `GET /api/v1/research/:id/logs`
Returns persisted `ExecutionLog[]` steps ordered by `stepIndex`.

---

### `POST /api/v1/research/:id/approve`
Approves an `awaiting_approval` research session, runs the pipeline, and returns the updated `ResearchSession`.

---

### `POST /api/v1/research/:id/cancel`
Cancels an active or pending research session (`IDLE`, `RUNNING`, `AWAITING_APPROVAL`) and sets cancellation flag in Redis + DB.

---

### `GET /api/v1/research/:id/export?format=markdown|json`
Downloads the completed research report with verified facts, claims/analysis separation, citations, contradictions, and limitations.

---

## 2. Persistent Memory Endpoints (`/api/v1/memory`)

### `POST /api/v1/memory`
Stores a user memory (`CreateMemoryDto`). Blocks raw credentials/API keys, blocks prompt-injection payloads, and enforces `consentGiven: true` for sensitive data or `PERMANENT` scope.

```json
{
  "content": "Prefer strict TypeScript and NestJS DTO validation",
  "type": "PREFERENCE",
  "scope": "LONG_TERM",
  "tags": ["typescript", "nestjs"],
  "consentGiven": true
}
```

### `GET /api/v1/memory`
Lists user memories (`type`, `scope`, `page`, `limit`). Excludes soft-deleted and expired records.

### `GET /api/v1/memory/profile`
Returns user memory statistics (`totalMemories`, counts `byType`, `byScope`, `oldestMemory`, `newestMemory`).

### `GET /api/v1/memory/search?q=<query>&limit=10`
Searches user memories using pgvector cosine similarity when embeddings are configured, falling back to scored keyword retrieval.

### `GET /api/v1/memory/summary`
Returns grouped markdown summary of the user's highest-confidence active memories.

### `POST /api/v1/memory/cleanup`
Soft-deletes expired memories (`expiresAt <= now`) and purges their Redis keys.

### `GET /api/v1/memory/:id` | `PUT /api/v1/memory/:id` | `DELETE /api/v1/memory/:id` | `DELETE /api/v1/memory`
User-scoped single retrieval, editing (`UpdateMemoryDto`), single soft-delete, and bulk delete of all memories owned by the authenticated user.

---

## 3. Multi-Model Capability Endpoints (`/api/v1/chat`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/api/v1/chat/stream` | JWT | Streams completion via SSE across OpenAI, Anthropic, Google, DeepSeek, or GPT-OSS with automatic fallback notifications |
| `GET` | `/api/v1/chat/models` | JWT | Lists supported models with context limits, pricing, capabilities, and `configured` boolean |
| `GET` | `/api/v1/chat/providers` | JWT | Lists server-side provider key readiness (never returns key values) |
