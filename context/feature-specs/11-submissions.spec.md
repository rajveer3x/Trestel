# 11 Durable submission requests and status

Accept an authorized revision exactly once per request key and expose a durable receipt while workers are offline.

**Build order** — [10 Reconnection and immutable revisions](10-reconnect-checkpoints.spec.md)

**Milestone and requirements** — M3 R4 R7 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Data model](../../docs/engineering/database.md), [Threat model](../../docs/engineering/security.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/rooms/{roomId}/submissions`, `GET /v1/rooms/{roomId}/submissions`, `GET /v1/submissions/{submissionId}`.

1. Implement the submission service, public history page contract and result projection. Require a room-owned checkpoint, actor, mode and UUID key. Both roles may run examples. Only the candidate may submit. Parse a closed schema and enforce quotas, byte limits and bounded outstanding work.

2. Look up matching retries after checking access and before checking room closure. Hash normalized mode plus revision ID. Reuse the receipt on match and reject key conflict on mismatch. For new work lock the live room and commit submission, accepted event and outbox together. Return 202 after commit.

3. Add a small typed client and API integration harness. Store opaque IDs in dispatch payloads. Exclude runtime controls, hidden diagnostics, answer keys and owner data from responses. Leave the result pending until a worker actually completes it.

## Acceptance checks

- [ ] Concurrent same-key requests create one submission, event and outbox row. Roll back a forced write failure. Match a lost response after End and reject a changed body.

- [ ] Test foreign revisions, role restrictions, key omission, pagination, capacity limits and a stopped relay. Read the accepted status by its returned URL.

## Try it yourself

1. Run the new `pnpm test:submissions` against isolated services. Inspect the two receipt IDs and the single durable dispatch count printed by the duplicate-request scenario.

2. Run the key-conflict and closed-room cases. Expect 409 for a changed request and an unchanged ID for a matching retry.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Trace the request from its key to the outbox. Explain why accepting a submission and grading it are separate events. Point to the relevant code and explain one trade-off.

Next in sequence is [12 Outbox delivery, worker leases and recovery](12-queue-recovery.spec.md).
