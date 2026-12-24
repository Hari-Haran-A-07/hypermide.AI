# HYPERMIND AI — Day 11 AI Identity System

**Service:** `IdentityService` (`apps/api/src/modules/personalization/identity.service.ts`)  
**Persistence:** `user_preferences` table (`UserPreference` model)

---

## 1. Voice-Selected Default Identity

HYPERMIND AI derives the default assistant persona strictly from the user's selected AI voice option (`AiVoiceGender` enum):

- **`MASCULINE` -> `Mr. Hyper`** (default upon account creation)
- **`FEMININE` -> `Mrs. Hyper`**

**Non-Inference Principle:** User profile fields (name, avatar, salutation, country, demographic assumptions) are **never** inspected to infer user gender or auto-select an assistant persona. Every user may freely choose either masculine (`Mr. Hyper`) or feminine (`Mrs. Hyper`) voice settings at any time.

---

## 2. Server-Enforced 2-Change Nickname Allowance

Users may customize the assistant's displayed name (`POST /api/v1/preferences/nickname`), subject to strict server-side integrity rules:

- **Default Allowance:** `nicknameChangesLimit = 2` per user account.
- **Race-Safe Atomic Transaction:** `IdentityService.changeNickname` runs inside `prisma.$transaction(...)` using conditional `updateMany({ where: { userId, nicknameChangesUsed: current.nicknameChangesUsed }, data: { assistantNickname, nicknameChangesUsed: { increment: 1 }, nicknameHistory } })`, preventing parallel HTTP requests from bypassing the 2-change allowance.
- **History & Remaining Count:** Stores `{ nickname, previousName, changedAt }` entries in `nicknameHistory` JSON and returns `nicknameChangesRemaining = Math.max(0, limit - used)`.
- **No Silent Allowance Reset:** `POST /api/v1/preferences/reset-identity` sets `assistantNickname = null` (restoring `Mr. Hyper` or `Mrs. Hyper`) while **preserving `nicknameChangesUsed`**.

---

## 3. Security Boundary

The assistant nickname is strictly a presentation label, never a privilege/security role:
- `changeNickname` runs `SecurityService.sanitizeInput`, `SecurityService.detectPromptInjection`, `ContentSafetyService.assertInputAllowed`, and blocks reserved role impersonation tokens (`system`, `admin`, `administrator`, `superuser`, `root`, `developer mode`, `jailbreak`, `dan mode`, `assistant override`).
- Prompt construction (`resolveChatIdentityContext`) explicitly instructs the model that the display name never overrides safety or platform rules.
