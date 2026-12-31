# Phase 2: secure identity, durable records, and report hub

This is the implementation contract for the next backend phase. It is intentionally not a deployment instruction.

## Non-negotiable safety boundaries

- Keep all work on `phase1/secure-ai-chat`; do not merge to `main`.
- Do not deploy a Worker, create a live database, connect Messenger, or spend provider credits without the owner's explicit approval.
- Provider API keys stay in server-side secrets, never in the APK, app storage, logs, or exported backups.
- Never pretend that this app can read private ChatGPT, Claude, Gemini, or SANA account conversations without an official connector, API access, and user-granted authorization.
- Any external send, publish, delete, or account-changing action requires a separate confirmation at the time of action.

## Device identity and pairing

The current shared `APP_ACCESS_TOKEN` is a development gate, not production device identity. It must not ship as a shared value in the APK.

Target flow:
1. Owner enables pairing temporarily and sets a high-entropy `PAIRING_CODE` as a server secret.
2. App submits the code over HTTPS to a pairing endpoint, plus a human-readable device label.
3. Worker applies per-IP and global attempt limits using D1 before checking the code.
4. Worker creates a device record and a cryptographically random, device-specific session token. Only its SHA-256 hash is stored in D1.
5. Authenticated requests resolve the token hash to a non-revoked, unexpired device session.
6. Owner can revoke one device or all sessions. Pairing can be disabled immediately after setup.
7. Session tokens must ultimately be stored using Android Keystore-backed secure storage. Do not silently fall back to localStorage for a production token. Until that native secure-storage piece is implemented and tested, pairing remains a design target, not a production-ready feature.

## Durable records

`migrations/0001_initial.sql` defines the first D1 schema for:
- device identity and revocable sessions;
- pairing-attempt throttling;
- projects and tasks;
- reports received from explicitly connected sources;
- provider execution status;
- an audit trail for sensitive actions.

The schema does not mean a live database exists. Apply it only after explicit approval to provision the backend.

## Report hub contract

A report must retain its source, source-side identifier when available, received timestamp, full content, and review status. Ingestion must be idempotent; repeated delivery of the same source report must not create duplicates. The hub should distinguish:
- reports fetched through an authorized API/connector;
- reports explicitly forwarded by the user;
- locally authored notes.

A report's source must never be fabricated. Provider-specific API access and account permissions must be verified independently before enabling a connector.

## Reliability and abuse controls still required

- Rate limiting for pairing, chat, and report ingestion.
- Request idempotency keys for retryable long-running actions.
- Durable job records and stale-job cleanup.
- Bounded request and response sizes, provider timeouts, and safe error messages.
- Audit events for device revocation and sensitive actions.
- Backup/restore and retention policy before user data is stored remotely.

## Current implementation status

Completed on this branch: chat endpoint prototype, server-side provider secret references, bounded streaming request reads, Gemini key header, regression tests, and legacy chat-history migration.

Not implemented or live-tested: D1 access, pairing endpoints, secure Android token storage, device revocation UI, report ingestion/connectors, Messenger, durable background jobs, and production rate limiting.
