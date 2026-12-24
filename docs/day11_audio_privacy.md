# HYPERMIND AI — Day 11 Audio Privacy & Microphone Governance

1. **No Secret Microphone Activation:** Audio capture starts only on explicit user button click (`Dictate with voice` button in `ChatInput`). Unmount cleanup (`useEffect` cleanup) stops active browser recognition and cancels `window.speechSynthesis`.
2. **Explicit Audio Retention Control:** `UserPreference.audioRetentionAllowed` defaults to `false`. Audio processing notes are presented clearly in `Settings -> Identity & Voice`.
3. **Owner-Scoped Audio Sessions:** `AudioSession` records associate a UUID `id` strictly with `req.user.sub`. Cross-user calls to `POST /api/v1/voice/sessions/:id/stop` return `404 Not Found`.
4. **Right to Delete:** `DELETE /api/v1/voice/data` clears all active/stored session entries owned by the authenticated user.
5. **Voice Moderation:** `VoiceService.synthesizeSpeech` screens text through `ContentSafetyService.assertInputAllowed(..., { channel: 'voice' })` prior to synthesis dispatch.
