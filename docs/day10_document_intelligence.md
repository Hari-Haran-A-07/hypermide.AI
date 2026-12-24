# HYPERMIND AI — Day 10 Document & File Intelligence

**Scope:** Phase 6 — `FilesModule`, Magic-Byte Security, Native Extractors, Chunking & Document Q&A

---

## 1. Implemented Endpoints (`apps/api/src/modules/files/files.controller.ts`)
All routes are protected by `JwtAuthGuard` and scoped strictly by authenticated `req.user.sub`:
- `POST /api/v1/files/upload` (multipart `file`, max `15 MB`, `200` files/user quota, SHA-256 deduplication)
- `GET /api/v1/files` (optional `?fileType=...` filter, BigInt `sizeBytes` safely serialized to JSON `number`)
- `POST /api/v1/files/search` (`{ query, fileIds?, limit? }` hybrid chunk search)
- `GET /api/v1/files/:id` (metadata + extracted preview + indexed chunks)
- `GET /api/v1/files/:id/download` (secure stream/attachment download with `X-Content-Type-Options: nosniff`)
- `POST /api/v1/files/:id/ask` (grounded document Q&A returning chunk citations & `synthesisMode`)
- `POST /api/v1/files/:id/reindex` (re-extracts & re-indexes chunks)
- `DELETE /api/v1/files/:id` (removes local file or R2 object, deletes `file_embeddings`, soft-deletes DB row)

---

## 2. Extractors & Security (`DocumentExtractorService` & `FilesService`)
- **Magic-Byte Validation:** Rejects empty files, blocked extensions (`.exe`, `.dll`, `.bat`, `.ps1`, `.msi`, etc.), native PE (`MZ`) / ELF / Mach-O executables disguised as text, non-`%PDF-` headers, malformed OOXML archives, and archive zip-bombs / path-traversal entries (`..`, `/`).
- **Native Zero-Bloat Parsing:** Supports UTF-8 text/Markdown/JSON/code, CSV/TSV row formatting, native ZIP+`zlib` XML parsing for `DOCX` and `XLSX`, PDF text-stream decompression (`/FlateDecode`) with honest `ocr_required` flag for encrypted or scanned/image-only PDFs, and PNG/JPEG/GIF dimension extraction (`metadata_only`).
- **Confined Storage:** Uses local canonicalized `.hypermind-storage/users/<userId>/` path confinement when Cloudflare R2 env vars (`R2_ACCOUNT_ID`) are absent.
