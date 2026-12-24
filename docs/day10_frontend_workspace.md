# HYPERMIND AI — Day 10 Frontend Workspace Evolution

**Scope:** Phase 8 — Knowledge Hub (`/knowledge`), Grounded Chat, Capability Matrix & Observability UI

---

## 1. New & Enhanced Routes/Components (`apps/web/`)
- **`apps/web/lib/api/knowledge-client.ts`:** Typed multipart `FormData` upload (omitting `Content-Type` so multipart boundaries work cleanly), `listFiles`, `getFileDetail`, `askDocument`, `reindexFile`, `deleteFile`, `searchUnifiedKnowledge`, `getKnowledgeSources`, `fetchModalities`, and `fetchObservability`.
- **`/knowledge` (`apps/web/app/(workspace)/knowledge/page.tsx`):**
  - Source inventory strip (`Documents`, `Memories`, `Research Reports`, `Conversations`, `Vector Space`).
  - Hybrid Unified Knowledge Search with source filter toggles, hybrid score badges, injection safety badges, and deep-links to Chats / File Inspector.
  - Uploaded Documents library with chunk inspector, re-index, delete, and grounded Document Q&A showing `synthesisMode` and `Chunk #N` citations.
  - Accessible semantic `<label>`, `htmlFor`, `aria-label`, and `<button>` controls; zero mobile overflow verified at `390x844`.
- **`/chat/[id]` (`apps/web/app/(workspace)/chat/[id]/page.tsx`) & `MessageItem`:**
  - Composer toggles (`Knowledge: ON/OFF`, `Strict Model: Fallback Allowed/No Fallback`), attached Document `<select>` populated from `/api/v1/files`, and inline `Sources:` attribution chips below assistant replies.
- **`/settings` (`apps/web/app/(workspace)/settings/page.tsx`):**
  - **Models & Routing tab:** Live Multimodal & Platform Capability Matrix (`/api/v1/capabilities/modalities`).
  - **Account & Usage tab:** Observability & Telemetry Snapshot (`/api/v1/usage/observability`) with request correlation ID, provider usage classification, and indexed knowledge counts.
- **Navigation (`sidebar.tsx`, `command-menu.tsx`):** Added `Knowledge Hub` link and `⌘U` shortcut target (`/knowledge`).
