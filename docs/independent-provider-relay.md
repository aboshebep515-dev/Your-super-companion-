# Independent AI provider relay

The app's user-facing flow is an independent relay, not agent-to-agent delegation.

`POST /consult` requires the same `Authorization: Bearer <APP_ACCESS_TOKEN>` used by `/chat`.

Request:
```json
{
  "providers": ["openai", "gemini", "anthropic", "sana"],
  "messages": [
    { "role": "user", "content": "The user's request" }
  ]
}
```

Each selected provider receives the same conversation independently and in parallel. No provider receives another provider's response as part of the same request. The response contains one separate result per provider; a failure from one provider does not cancel the others. The app displays successful reports with their provider labels and reports failures separately.

Supported provider IDs:
- `openai`: `OPENAI_API_KEY`, optional `OPENAI_MODEL`.
- `gemini`: `GEMINI_API_KEY`, optional `GEMINI_MODEL`.
- `anthropic`: `ANTHROPIC_API_KEY`, optional `ANTHROPIC_MODEL`.
- `sana`: `SANA_API_URL` and `SANA_SESSION_TOKEN`.

## SANA connector contract

The SANA AI AGENT server source was inspected. Its non-streaming chat route is `POST /api/chat`; it accepts `message` and optional `history` entries shaped as `{ role, text }`, and returns `{ answer, sources }`. When SANA authentication is enabled, protected API routes require a valid session bearer token. The relay therefore expects:
- `SANA_API_URL`: the exact deployed SANA chat URL, including `/api/chat`.
- `SANA_SESSION_TOKEN`: a valid SANA session token stored only as a server-side secret.

Do not put SANA's owner login key, session token, or any provider key in the mobile app or repository. The SANA repository source is not itself a deployed service address. SANA relay remains unconfigured until the deployed URL and a valid session token are supplied as server secrets.

## Approval boundary

`/consult` only asks the selected services for reports. It does not execute external actions. Any future action connector must present a proposal to the user and wait for explicit approval before execution.

## Legacy endpoint

`/agents/collaborate` remains temporarily for backward compatibility and tests, but the app's chat UI does not call it. It is not the product's operating model and should not be wired back into the chat UI.
