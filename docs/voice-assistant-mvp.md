# Voice Assistant MVP Notes

This repo includes a browser-based voice assistant MVP built on top of the existing CSP assistant.

## Frontend

- Entry points live in `src/components/assistant/PortalAssistant.tsx`
- Voice modal UI lives in `src/components/assistant/VoiceAssistantPanel.tsx`
- Browser session lifecycle lives in `src/hooks/useVoiceAssistant.ts`
- The hook uses:
  - `getUserMedia` for microphone access
  - `RTCPeerConnection` for OpenAI Realtime audio
  - transcript persistence back to the server

## Backend

- Session route: `POST /api/assistant/voice/session`
- Transcript route: `POST /api/assistant/voice/sessions/:sessionId/transcript`
- Action route: `POST /api/assistant/voice/sessions/:sessionId/action`
- Completion route: `POST /api/assistant/voice/sessions/:sessionId/complete`
- Analytics route: `GET /api/assistant/voice/analytics`

## Persistence

The MVP stores:

- voice session records in `assistant_voice_sessions`
- transcript rows in `assistant_voice_transcript`
- lead records in `assistant_leads`
- callback requests in `assistant_callback_requests`

Voice-created tickets still use the existing `requests` table and are tagged with `source = voice_ai`.

## Behavioral Guardrails

- Complaint tickets are not created until minimum context is available.
- Guidance-first behavior is preferred for solvable issues.
- Human callback is the safe fallback when uncertain.
- Action confirmations are short and explicit.

## Operational Notes

- Browser voice requires microphone permission and a supported browser.
- Local development should run on `localhost`; production should use HTTPS.
- OpenAI Realtime secrets stay server-side. The browser receives only the short-lived session secret.
