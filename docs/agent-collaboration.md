# Legacy agent-collaboration experiment (not active)

This file documents an earlier experiment in agent-to-agent collaboration. It is **not part of the active Rafiq workflow**.

The active product behavior is documented in [independent-provider-relay.md](./independent-provider-relay.md):
- Rafiq sends the user's request independently to each selected AI service.
- Each service returns its own separate report to Rafiq.
- Rafiq presents the reports to the user.
- The user decides whether to approve, stop, or request a change.
- No AI service delegates tasks to another service, and no external action is executed without the user's explicit approval.

The old implementation source is retained in the branch as historical work, but its API route is no longer exposed by `worker.js` and the app does not call it.
