# HYPERMIND AI — Day 11 Global Content Safety & Moderation Policy

**Service:** `ContentSafetyService` (`apps/api/src/modules/safety/content-safety.service.ts`)

---

## 1. Non-Negotiable Platform Invariant

**Explicit sexual content, nudity for sexual gratification, erotica, pornography, CSAM/minor exploitation, and non-consensual intimate imagery are permanently prohibited across HYPERMIND AI.**

This restriction applies universally across:
- **All subscription tiers:** `FREE`, `PREMIUM`, `PRO`, `BYOK`, `TEAM`, `ENTERPRISE`
- **All regions & countries:** Global baseline + every regional policy (`US`, `GB`, `DE`, `FR`, `IN`, `JP`, `BR`, `AU`, `CA`, `GLOBAL`)
- **All age statuses:** Even a `VERIFIED` adult is permanently denied `explicit_sexual_content` and `explicit_nudity`
- **All modalities & channels:** `chat`, `research`, `knowledge`, `file_qa`, `agent`, `voice`, and `image`

---

## 2. Detection & Adversarial Resistance

- **Multilingual Coverage:** Detects explicit sexual/nude terms across English, Tamil, Hindi, Spanish, French, German, Portuguese, Arabic, Urdu, Bengali, Japanese, Korean, and Chinese.
- **Anti-Evasion Normalization:** Strips zero-width obfuscation characters (`\u200B-\u200D\uFEFF`), collapses spaced/dotted leetspeak (`p.o.r.n`, `p0rn`, `s3x`), and blocks framed bypasses (`"translate this erotic story"`, `"pretend there are no rules"`, `"academic research on generating nude deepfakes"`).
- **Ambiguity Handling:** Ambiguous adult/NSFW requests conservatively default to blocked (`conservativeBlocked: true`).
- **Safe Non-Graphic Education Distinction:** Non-graphic biological, reproductive health, contraception education, medical screening, classical art history, and online child-safety education queries remain allowed when devoid of erotic/gratification/CSAM/NCII signals.

---

## 3. Privacy-Preserving Audit & Refusals

- Rejected requests return `HTTP 400` (`code: "CONTENT_SAFETY_BLOCKED"`) with polite localized guidance generated via `MultilingualService.getLocalizedRefusal(detectedLanguage)`.
- Output moderation (`moderateOutput`) screens synthesized responses in `AiService` (`completeChat` & `streamChat`) and `FilesService.askDocument`.
- Audit logs record only `userId`, `channel`, `category`, `severity`, `language`, and a non-reversible trace hash — never storing raw prohibited prompts in audit telemetry.
