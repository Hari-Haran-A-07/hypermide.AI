# HYPERMIND AI — Day 11 Privacy-Preserving Regional Age Assurance

**Service:** `AgeAssuranceService` (`apps/api/src/modules/safety/age-assurance.service.ts`)  
**Persistence:** `age_assurance_records` table (`AgeAssuranceRecord` model)

---

## 1. Strict Separation Between Age Assurance & Content Safety

- **Age assurance NEVER unlocks explicit sexual or nude content.** `AgeAssuranceService.checkAccess(userId, 'explicit_sexual_content' | 'explicit_nudity')` unconditionally returns `allowed: false, state: "PERMANENTLY_PROHIBITED"` even when a user record holds `state === "VERIFIED"`.
- Age assurance governs strictly non-sexual legally regulated categories where regional law restricts minors (e.g., `alcohol_regulated`, `gambling_regulated`, `regulated_non_sexual_research`).

---

## 2. Verification Lifecycle & Privacy Minimization

Allowed `AgeAssuranceState` transitions:
`NOT_REQUIRED` | `NOT_VERIFIED` | `PENDING` | `VERIFIED` | `FAILED` | `EXPIRED` | `RESTRICTED`

Data-minimization guarantees:
- **Zero raw government IDs, selfies, or full dates of birth are persisted** in PostgreSQL (`AgeAssuranceRecord` stores only `countryCode`, `minimumAgeRequired`, `state`, `method`, `providerName`, `assuranceTokenHash`, `consentRecordedAt`, `verifiedAt`, `expiresAt`).
- **Invalid Proof Rejection:** `method === "payment_card"` and `method === "self_declaration"` fail with `HTTP 400 Bad Request`.
- **Consent Gate:** Missing `consentAccepted: true` fails with `HTTP 400 Bad Request`.
- **Expiration Handling:** Expired `VERIFIED` records (`expiresAt <= now`) automatically transition to `EXPIRED` upon inspection and deny regulated access.
- **Right to Delete:** `DELETE /api/v1/age-assurance/record` deletes stored assurance metadata for the authenticated user cleanly.
- **Honest External Verifier Status:** When `AGE_ASSURANCE_PROVIDER` / `AGE_ASSURANCE_API_KEY` are unset, `providerConfigured` reports `false` cleanly and users cannot self-promote to `VERIFIED`.
