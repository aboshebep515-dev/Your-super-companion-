# Agent collaboration endpoint

The isolated `agents/phase1-foundation` branch exposes an authenticated backend endpoint:

`POST /agents/collaborate`

Headers:
- `Authorization: Bearer <APP_ACCESS_TOKEN>`
- `Content-Type: application/json`

Body:
```json
{
  "messages": [
    { "role": "user", "content": "Describe the task" }
  ]
}
```

When both server-side provider secrets exist, the orchestrator runs:
1. ChatGPT / OpenAI drafts an answer.
2. Claude / Anthropic independently reviews the draft.
3. ChatGPT synthesizes a final answer from the task, draft, and review.

Required server-side secrets:
- `APP_ACCESS_TOKEN`
- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`

Optional model settings:
- `OPENAI_MODEL` (defaults to `gpt-4o-mini`)
- `ANTHROPIC_MODEL` (defaults to `claude-3-5-haiku-latest`)

The endpoint never accepts provider keys from the client. It reuses the worker's bearer-token authentication, origin policy, body-size limit, message-count limit, and secret-pattern rejection.

## SANA integration status

SANA is not called by this endpoint yet. Its project is separate, and no authenticated SANA API contract (endpoint, request schema, response schema, and service authentication) has been verified. Do not configure a guessed URL. Once that contract is supplied, SANA can be added as another orchestrated participant without changing the UI.

This endpoint is backend-only for now. The current app chat screen still uses `POST /chat`; UI wiring is intentionally deferred.


## Request validation

The final item in `messages` must be the user's task. Earlier context is limited to the most recent eight validated user/assistant messages. Each message is bounded by the worker's 4,000-character limit, and the request body is capped at 64 KiB. Malformed tasks or context are rejected before provider calls. Provider diagnostics are not returned to the client.
