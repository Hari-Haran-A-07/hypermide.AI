# HYPERMIND AI — Day 10 Multimodal Capability Registry

**Scope:** Phase 7 — Truthful Runtime Status Matrix (`/api/v1/capabilities/modalities`)

---

## 1. Endpoints (`apps/api/src/modules/multimodal/multimodal.controller.ts`)
- `GET /api/v1/capabilities/modalities`: Dynamically inspects configured AI providers, embedding keys, `DocumentExtractorService`, and `ExternalSearchService` to return live modality availability (`VERIFIED`, `AVAILABLE`, `CONFIGURED`, `UNAVAILABLE`, or `BLOCKED`).
- `POST /api/v1/capabilities/inspect-image`: Safely validates image magic bytes and reports pixel dimensions cleanly.

---

## 2. Honest Modality Statuses on Current Host
| Modality | Runtime Status | Reason / Details |
|---|---|---|
| `document_intelligence` | `AVAILABLE` | PDF text-stream, DOCX, XLSX, CSV, JSON, MD, TXT, code parsing |
| `web_research` | `AVAILABLE` | Wikipedia & arXiv public HTTPS providers active |
| `embeddings_pgvector` | `AVAILABLE` | PostgreSQL `pgvector` schema & hybrid retrieval active (live dense API key unset) |
| `image_understanding` | `AVAILABLE` | Pixel dimension + format validation active; vision captioning awaiting LLM key |
| `text_chat` | `UNAVAILABLE` (without key) | Multi-model SSE & routing ready; external API keys / Ollama daemon unset |
| `scanned_pdf_ocr` | `UNAVAILABLE` | Flags `ocr_required`; no local OCR binary installed |
| `audio_tts_stt` | `UNAVAILABLE` | No STT/TTS speech pipeline connected |
| `video_cinema_rendering` | `UNAVAILABLE` | Agent planning interfaces prepared; no video generation engine connected |
