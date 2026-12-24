# HYPERMIND AI — Day 11 Voice Architecture

**Service:** `VoiceService` (`apps/api/src/modules/personalization/voice.service.ts`)

---

## 1. Provider-Independent Interfaces

`voice.service.ts` defines clean TypeScript domain interfaces so STT/TTS providers can be attached without rewriting orchestration or chat code:

- `SpeechRecognitionProvider` (`id`, `name`, `isConfigured()`, `transcribe(...)`)
- `TextToSpeechProvider` (`id`, `name`, `isConfigured()`, `synthesize(...)`)
- `VoiceCatalogService` (`listVoices(language?, gender?)`)
- `AudioSessionService` (`createSession`, `stopSession`, `deleteUserAudioData`)

---

## 2. Voice Catalog & Gender Personas

The catalog registers distinct **`Mr. Hyper`** (`MASCULINE`) and **`Mrs. Hyper`** (`FEMININE`) voice profiles across core global BCP-47 locales (`en-US`, `ta-IN`, `hi-IN`, `es-ES`, `ar-SA`). Users select either voice gender freely without demographic inference.

---

## 3. Honest Capability Reporting & Browser Fallback

- When `OPENAI_API_KEY`, `ELEVENLABS_API_KEY`, and `AZURE_SPEECH_KEY` are unset:
  - `GET /api/v1/voice/capabilities` reports `sttStatus: "UNAVAILABLE"`, `ttsStatus: "UNAVAILABLE"`, `browserWebSpeechFallbackAvailable: true`, `textFallbackAlwaysAvailable: true`.
  - `POST /api/v1/voice/transcribe` and `POST /api/v1/voice/synthesize` return `HTTP 503 Service Unavailable` with explicit `fallbackMode` guidance — **never** fake transcripts or fake audio bytes.
- In `apps/web/components/chat/chat-input.tsx`:
  - Removed the legacy simulated `setTimeout(...)` voice dictation mock completely.
  - Uses genuine browser `SpeechRecognition` / `webkitSpeechRecognition` with explicit microphone permission error handling, or notifies the user cleanly to continue using text fallback.
  - Chat responses expose browser `SpeechSynthesis` playback and immediate Stop controls cleanly synced to selected voice persona and `speechSpeed`.
