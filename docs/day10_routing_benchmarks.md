# HYPERMIND AI — Day 10 Routing Benchmarks & Behavior Verification

**Date:** 2026-12-24  
**Scope:** Deterministic Intent Classification, Constraint Enforcement & Browser E2E Telemetry

---

## 1. Verified Routing Measurements

| Test Case / Prompt | Constraints / Budget | Routed Intent / Model | Source |
|---|---|---|---|
| `"Refactor this TypeScript controller and fix bug"` | `balanced` | `coding` | `apps/api/test/day10-intelligence.spec.ts` |
| `"Debug this failing stack trace and NullPointerException"` | `balanced` | `debugging` | `apps/api/test/day10-intelligence.spec.ts` |
| `"Prove this integral eigenvalue theorem step by step"` | `balanced` | `math` | `apps/api/test/day10-intelligence.spec.ts` |
| `"Verify and fact check these claims for accuracy"` | `balanced` | `verification` | `apps/api/test/day10-intelligence.spec.ts` |
| `"Summarize key points in tl;dr bullet points"` | `balanced` | `summarization` | `apps/api/test/day10-intelligence.spec.ts` |
| `"Inspect this document context"` + `hasDocumentContext: true` | `balanced` | `document_analysis` | `apps/api/test/day10-intelligence.spec.ts` |
| `"Describe this diagram"` + `requireVision: true` | `balanced` | `image_understanding` | `apps/api/test/day10-intelligence.spec.ts` |
| Privacy isolation with `OLLAMA_BASE_URL` | `requirePrivacyIsolation: true` | `llama3.2` (`isLocalPrivacySafe: true`) | `apps/api/test/day10-intelligence.spec.ts` |
| Unconfigured `gpt-4o` + `enableFallback: false` | `disableFallback: true` | Rejects cleanly (`ServiceUnavailableException`) — zero silent failover | `apps/api/test/day10-intelligence.spec.ts` |

---

## 2. Live Runtime Routing & E2E Telemetry
- **API Supertest Benchmark (`day8-integration.e2e-spec.ts`):** `bootMs=238.5`, `samples=11`, `p50Ms=11.48ms`, `p95Ms=271.89ms`.
- **Headless Chrome Browser E2E (`day10-browser-e2e.mjs`):** `model="auto"` streamed with real SSE `routing` event (`auto → coding`), usage tokens (`46 tok`), and `0` errors. *(Token generation mocked at adapter stream layer because no external LLM key exists on host.)*
