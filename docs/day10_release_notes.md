# HYPERMIND AI — Day 10 Release Notes

**Release Date:** 2026-12-24  
**Status:** Ready for Local Staging / Repository Review (Uncommitted Working Tree Awaiting Approval)

---

## What's New in Day 10
- **Unified Knowledge Hub (`/knowledge`):** Upload `.txt`, `.md`, `.csv`, `.json`, `.docx`, `.xlsx`, `.pdf`, `.png`/`.jpg`/`.gif`/`.webp`, and source code; extract & chunk natively; run hybrid searches across Documents, Persistent Memory, Verified Research Reports, and Chat History; ask grounded Document Q&A with `[Chunk #N]` citations.
- **Intelligence-Grounded Chat:** Toggle Knowledge Grounding (`Knowledge: ON/OFF`), enforce zero silent failover (`Strict Model: No Fallback`), attach indexed documents inline in `/chat/[id]`, and inspect `Sources:` attribution chips beneath replies.
- **Capability-Aware Router & Ollama Support:** 12 task categories, `preferredProvider`, `requireVision`, `requireTools`, `requirePrivacyIsolation`, `OLLAMA_BASE_URL` integration, and `/chat/providers/:provider/probe`.
- **Multimodal Capability Matrix & Observability:** View truthful modality support on `/settings` (`/capabilities/modalities`), correlated `X-Request-ID` tracing, usage classification (`actual` vs `estimated`), and redacted audit trails (`/usage/observability`).
- **Hardened Research & Agents:** SSRF URL validation, source `publishedAt` timestamps, 10-section Markdown/JSON research exports, per-user active agent concurrency caps, and grounded `VerificationAgent` checks.
