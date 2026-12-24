# HYPERMIND AI — Day 11 Global Multilingual Engine

**Module:** `apps/api/src/modules/i18n/` (`@Global() I18nModule`)  
**Services:** `MultilingualService`, `I18nController`, `language-registry.ts`

---

## 1. Architecture & Request Resolution Flow

Every conversational turn and safety check passes through `MultilingualService`:

1. **Detection (`detectLanguage(text)`):**
   - Inspects Unicode character blocks (Tamil `\u0B80-\u0BFF`, Devanagari `\u0900-\u097F`, Arabic/Urdu `\u0600-\u06FF`, Bengali `\u0980-\u09FF`, Telugu `\u0C00-\u0C7F`, Malayalam `\u0D00-\u0D7F`, Kannada `\u0C80-\u0CFF`, Han CJK `\u4E00-\u9FFF`, Hiragana/Katakana `\u3040-\u30FF`, Hangul `\uAC00-\uD7AF`), Marathi (`MARATHI_MARKERS`) vs Hindi disambiguation, Urdu (`URDU_MARKERS`) vs Arabic disambiguation, and Latin lexical/diacritic markers (`es`, `fr`, `de`, `pt`, defaulting Latin fallback to `en`).
   - Returns `{ primaryLanguage, detectedLanguages, confidence, direction: 'ltr' | 'rtl', isMixedLanguage, script }`.
2. **Resolution Precedence (`resolveEffectiveLanguage(...)`):**
   1. Per-conversation override (`Conversation.metadata.languageOverride` or `ChatRequestDto.languageOverride`) when not `'auto'`
   2. User response language preference (`UserPreference.responseLanguage`) when not `'auto'`
   3. Automatically detected prompt language (`inputText` script/markers)
   4. Account default (`UserPreference.preferredLanguage`, default `'en'`)
3. **Direction & UI Persistence:**
   - `RTL_LANGUAGE_CODES` marks Arabic (`ar`) and Urdu (`ur`) as `'rtl'`.
   - Frontend `/chat`, `/chat/[id]`, `ChatInput`, `MessageItem`, and `Settings -> Language & Region` bind `dir={activeDirection}` and preserve Unicode formatting safely in PostgreSQL UTF-8.
4. **System Prompt Policy (`buildLanguageSystemInstruction`):**
   - Directs configured LLMs to respond naturally in the resolved language, handle mixed-language input (`isMixedLanguage: true`) cleanly without unexpected switching, and preserve proper nouns, code tokens, and source citations verbatim.

---

## 2. Localized Platform Messaging

`MultilingualService` provides localized platform strings independent of LLM provider availability:
- `getLocalizedGreeting(languageCode, assistantName)` across all **17** languages (combining with `Mr. Hyper`, `Mrs. Hyper`, or custom nickname).
- `getLocalizedRefusal(languageCode)` across all **17** languages for polite global content-safety refusals.
- `getLocalizedError(key, languageCode)` covering `quota_exceeded`, `rate_limited`, `safety_blocked`, and `age_restricted` across core locales with clean English fallback.

---

## 3. Endpoints

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /api/v1/i18n/languages` | Public | Lists all 17 supported languages, scripts, directions (`ltr`/`rtl`), BCP-47 speech codes, and verification tiers |
| `POST /api/v1/i18n/detect` | JWT (`JwtAuthGuard`) | Detects primary language, mixed languages, script, and RTL/LTR direction for a text input |
