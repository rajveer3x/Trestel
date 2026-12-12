# 10 Reconnection and immutable revisions

Recover unsynced edits after a drop and freeze the exact source a participant intends to run.

**Build order** — [09 Live Monaco editor and peer presence](09-collaborative-editor.spec.md)

**Milestone and requirements** — M2 R3 R4 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Protocols and diagrams](../../docs/engineering/system.md), [Data model](../../docs/engineering/database.md), [HTTP guide](../../docs/engineering/api.md), [Screen layouts](../../docs/engineering/ui.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/rooms/{roomId}/events`, `GET /v1/rooms/{roomId}/snapshot`, `GET /v1/rooms/{roomId}/revisions/{revisionId}`.

1. Implement resume by state vector and ordered cursor, bounded snapshot chunks, heartbeats, backoff, presence eviction and slow-client handling from the protocol. Hold unsent edits in the open tab. Warn before leaving and offer a local copy when resync is denied.

2. Checkpoint after local acknowledgments on the same connection. Canonicalize LF, compare SHA-256 of UTF-8 source on both sides and atomically store the checkpoint event, source and version. If a peer raced the click, return stale_checkpoint and ask for a fresh action. Add a Save revision affordance and a read-only revision view.

3. Persist a snapshot every 100 edits plus start and end. Serve shared revision reads, filtered events with throughSeq advancing across gaps and owner-only snapshot seek. Reject future or foreign references. Use a single ordered writer for checkpoints and shared edits.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Disconnect one client, edit both, restore, replay duplicate updates and compare hashes after resync and restart. End while a peer is offline and verify copy recovery.

- [ ] Race a checkpoint with a peer edit. Either the captured hash is exact or the attempt is rejected. Seek across 101 updates, test cursor boundaries and reconstruct the saved text.

## Try it yourself

1. Take one tab offline in browser network tools, type a comment in both profiles and observe the unsynced message. Restore connectivity and compare buffers.

2. Save a revision, change one line and view the saved revision. Confirm it shows the earlier code. Try saving while offline and inspect the disabled state.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain why a live mutable editor cannot identify what ran. Show how sequence, Yjs state vector and source hash each answer a different question. Point to the relevant code and explain one trade-off.

Next in sequence is [11 Durable submission requests and status](11-submissions.spec.md).
