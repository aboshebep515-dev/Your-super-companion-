# Removed agent-team experiment

An earlier development experiment chained ChatGPT and Claude as collaborating agents. That design did not match the intended purpose of Rafiq and has been removed from the active branch, including its endpoint and implementation.

The active product behavior is documented in [independent-provider-relay.md](./independent-provider-relay.md):
- Rafiq sends the user's request independently to each selected AI service.
- Each service returns its own separate report to Rafiq.
- Rafiq presents the reports to the user.
- The user decides whether to approve, stop, or request a change.
- No AI service delegates tasks to another service, and no external action is executed without the user's explicit approval.
