# HYPERMIND AI — Day 10 Deep Research Upgrade

**Scope:** Phase 4 — SSRF Protection, Publication Timestamps & 10-Section Structured Reports

---

## 1. Key Enhancements (`apps/api/src/modules/research/`)
- **SSRF Protection (`ExternalSearchService.validateExternalUrl`):** Blocks non-HTTP(S) schemes (`file://`, `ftp://`), `localhost`, `.local`, `.internal`, `127.*`, `10.*`, `172.16-31.*`, `192.168.*`, `169.254.*`, `0.0.0.0`, `::1`, and IPv6 ULA ranges before issuing external HTTP fetches or accepting URL citations.
- **Publication Metadata (`publishedAt`):** Extracts publication timestamps from Wikipedia `item.timestamp` and arXiv `<published>` elements into `ResearchSource.publishedAt` and report references.
- **10-Section Normalized Reports (`ResearchReport` & Markdown Export):**
  - Preserves backward-compatible Day 8 headings (`## Analytical Interpretations & Assumptions`, `## Unresolved Claims & Open Questions`) while adding full Day 10 structure (`## Research Question`, `## Executive Summary`, `## Methodology`, `## Verified Facts`, `## Sources`, `## Conflicting Findings`, `## Limitations`, `## References`).
  - JSON payloads expose `research_question`, `executive_summary`, `methodology`, `verifiedFacts`, `sources`, `contradictions`, `conflicting_findings`, `assumptions`, `analysis`, `limitations`, `unresolvedFindings`, `unresolved_questions`, and `references`.

---

## 2. Live Verification
- Verified live Wikipedia + arXiv HTTPS search (`liveSearchMs=1075.76ms`, `6` sources returned) in `day9-live-postgres.live-test.ts` and live Research UI workflow in Chrome headless (`day10-browser-e2e.mjs`).
- Commercial search providers (`Tavily`, `Serper`, `Brave`) remain unverified without keys.
