# GitPac Vapi Voice Setup

This portal includes a Vapi-powered browser calling flow for GitPac support.

## Frontend

- Floating call entry point: `src/components/voice/CallSupportButton.tsx`
- Main modal: `src/components/voice/VoiceCallModal.tsx`
- Session hook: `src/hooks/useVoiceAssistant.ts`
- Vapi client wrapper: `src/lib/vapi.ts`

## Backend

- Voice bootstrap: `POST /api/voice/bootstrap`
- Business routes:
  - `POST /api/voice/verify-client`
  - `POST /api/voice/get-ticket-status`
  - `POST /api/voice/create-ticket`
  - `POST /api/voice/create-lead`
  - `POST /api/voice/request-callback`
  - `POST /api/voice/knowledge-search`
  - `POST /api/voice/log-call-event`
  - `POST /api/voice/finalize-call`
- Vapi webhook intake: `POST /api/vapi/server-url`

## Required Environment

Server:

- `BACKEND_PUBLIC_URL`
- `VAPI_PUBLIC_KEY`
- `VAPI_SERVER_SECRET`
- `VAPI_MODEL`
- `VAPI_VOICE_PROVIDER`
- `VAPI_VOICE_ID`
- `VOICE_NOTIFICATIONS_TO`

Optional:

- `VAPI_PRIVATE_KEY`
- `VAPI_ASSISTANT_ID`

## Important Notes

- `BACKEND_PUBLIC_URL` must be publicly reachable by Vapi for server events and tool calls.
- `VAPI_PUBLIC_KEY` is safe to expose to the browser; private keys must stay server-side.
- If `BACKEND_PUBLIC_URL` or Vapi config is missing, the UI will fail gracefully instead of starting a broken call.
- Voice-created tickets, leads, and callbacks are tagged with `source = voice_ai` or `source = voice` as appropriate in persistence.
- Internal notifications use the existing Microsoft Graph email flow if `VOICE_NOTIFICATIONS_TO` and Microsoft mail credentials are configured.
