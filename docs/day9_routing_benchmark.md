# HYPERMIND AI — Day 9 Multi-Model Routing & Resilience Benchmark

**Milestone:** Day 9 — Real-World AI Execution & Production Readiness  
**Date:** 2026-12-22  
**Note on Fairness:** Intent routing, circuit breaker transitions, quota enforcement, and HTTP dispatch overhead are measured on live application code; external LLM token-generation latency could not be measured due to unset API keys and offline egress.

---

## 1. Intelligent Routing & Intent Verification

Verified in `apps/api/test/day8-intelligence.spec.ts`, `apps/api/test/day9-resilience.spec.ts`, `apps/api/test/day9-live-redis.live-test.ts`, and `packages/ai-providers/test/*`:

- **Intent Classification (`AiService.classifyTask` & `@hypermind/ai-providers` IntentClassifier):**
  - Coding prompts route to coding-capable models (`claude-sonnet-4-20250514` when Anthropic configured) with `classification.task = 'coding'`.
  - Summarization prompts classify as `'summarization'`.
  - Research/comparison prompts classify as `'research'`.
  - Short conversational greetings classify as `'fast'`.
- **Circuit Breaker & Provider Fallback:**
  - Opening the circuit after 3 consecutive provider failures automatically shifts `model="auto"` and fallback routing to the next healthy configured provider (`day8-intelligence.spec.ts` & `day9-live-redis.live-test.ts`).
  - Subsequent successful completion closes/recovers the circuit cleanly.
- **Rate Limiting & Quota Enforcement (Live Redis):**
  - Verified against Docker Redis `7.4.11` (`127.0.0.1:6379`) via `RateLimiterService`: creates `rl:rpm:*` and `rl:daily:*` keys with positive TTLs and enforces the `FREE` tier 10 RPM limit cleanly.

---

## 2. Measured Local Runtime Benchmarks

| Metric | Harness & Workload | Measured Result |
|---|---|---|
| **NestJS App Boot Time** | Supertest full `AppModule` bootstrap (`day8-integration.e2e-spec.ts`) | `261.1 ms` |
| **API E2E Latency (11 samples)** | `day8-integration.e2e-spec.ts` across auth/chat/agents/research/memory/usage | `p50Ms = 10.63 ms`, `p95Ms = 193.48 ms` |
| **Live TCP SSE Auto-Router Stream** | `day9-live-redis.live-test.ts` over real HTTP + live Redis rate limiter | `sseRoundTripMs = 56.9 ms` |
| **Concurrent Authenticated HTTP Burst** | `day9-live-redis.live-test.ts` (`n = 20` parallel requests to live TCP NestJS) | `p50Ms = 29.89 ms`, `p95Ms = 30.33 ms`, `maxMs = 30.33 ms` |

---

## 3. External Model Benchmarks Status

- **OpenAI / Anthropic / Google Gemini / DeepSeek live TTFT & TPS:** **NOT VERIFIED** — blocked by unset API credentials and offline outbound HTTPS.
