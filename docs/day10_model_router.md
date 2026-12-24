# HYPERMIND AI — Day 10 Capability-Aware Model Router

**Scope:** Phase 2 — Fine-Grained Intent Classification, Constraints & Fallback Governance

---

## 1. Expanded Task Categories (`AiTaskCategory`)
`AiService.classifyTask()` classifies 12 task categories while preserving backward compatibility for existing code/research routing:
1. `coding`
2. `debugging`
3. `math`
4. `data_analysis`
5. `verification`
6. `research`
7. `document_analysis`
8. `creative_writing`
9. `cinema`
10. `image_understanding`
11. `summarization`
12. `fast`

*(Also `reasoning` for long analytical architectural prompts.)*

---

## 2. Constraints & Fallback Transparency (`ChatRequestDto`, `AiService`, `ModelRouter`)
- **`disableFallback`:** Enforced across `resolveTargetModel()`, `buildCandidateChain()`, `completeChat()`, `streamChat()`, and `@hypermind/ai-providers` `ModelRouter`. When `disableFallback: true`, `buildCandidateChain` returns `[primaryModel]` only and throws a clear `ServiceUnavailableException` (`Requested model <model> is not configured and fallback is disabled`) instead of silently switching providers.
- **`preferredProvider`:** Prioritizes models from the chosen provider when selecting & ordering candidates.
- **`requireVision` / `requireTools` / `requirePrivacyIsolation`:** Filters catalog candidates against `ModelCapabilities` (`supportsVision`, `supportsToolCalling`, `isLocalPrivacySafe`). Only verified local Ollama models carry `isLocalPrivacySafe: true`.
- **Routing Transparency:** Both `POST /chat/complete` (`routingInfo`) and `POST /chat/stream` (`routing` and `done` SSE events) expose `model`, `provider`, `intent`, `routingReason`, `fallbackDisabled`, and `fallbackUsed` without exposing chain-of-thought.
- **Routing Preview API:** `GET /api/v1/chat/routing/classify?prompt=...&budget=...&preferredProvider=...&disableFallback=...&requireVision=...&requireTools=...&requirePrivacyIsolation=...`.
