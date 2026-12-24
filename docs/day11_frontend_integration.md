# HYPERMIND AI — Day 11 Frontend Integration Architecture

**Files Added / Updated (`apps/web/`):**
- `lib/api/day11-client.ts`: Typed REST client for `/i18n`, `/preferences`, `/voice`, `/safety`, `/age-assurance`, `/subscriptions`, and `/promotions`.
- `lib/stores/auth-store.ts`: Syncs `preferences` (`Mr. Hyper` / `Mrs. Hyper` / nickname, `preferredLanguage`, `direction`) and live `subscription` across authenticated sessions, clearing on logout / 401.
- `lib/api/conversations-client.ts` & `lib/stores/conversations-store.ts`: Support `languageOverride` per conversation creation/update & metadata hydration.
- `components/chat/chat-input.tsx`: Removed legacy simulated dictation timer; integrates real Web Speech `SpeechRecognition` / `webkitSpeechRecognition` with microphone permission/unavailability handling, text fallback banner, dynamic assistant name placeholder, and RTL (`dir`) input alignment.
- `components/chat/message-item.tsx` & `message-list.tsx`: Display resolved assistant identity label and `dir="ltr" | "rtl"` text layout per turn.
- `app/(workspace)/chat/page.tsx` & `app/(workspace)/chat/[id]/page.tsx`: Display localized greeting (`Hello! I'm Mr. Hyper...` / `Mrs. Hyper` / custom nickname), active plan badge, 17-language quick switcher (`ar`/`ur` instant RTL!), browser `SpeechSynthesis` playback with Start/Stop controls, and per-conversation language override persistence.
- `components/settings/day11-settings-panels.tsx` & `app/(workspace)/settings/page.tsx`: Added 4 accessible enterprise panels (`Language & Region`, `Identity & Voice`, `Safety & Age Policy`, `Plans & 6-Mo Promo`) with semantic buttons, labeled inputs, live nickname allowance counters (`2 -> 1 -> 0`), honest `UNAVAILABLE` server speech & external age verifier statuses, and `HYPERMIND_PRO_6M` activation.
