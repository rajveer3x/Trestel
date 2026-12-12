# 09 Live Monaco editor and peer presence

Two people edit one JavaScript buffer with visible peer cursors and local undo.

**Build order** — [08 Start, timing and end of interview](08-room-lifecycle.spec.md)

**Milestone and requirements** — M2 R3 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Protocols and diagrams](../../docs/engineering/system.md), [Screen layouts](../../docs/engineering/ui.md), [Threat model](../../docs/engineering/security.md).

1. Run apps/collaboration as a separate process behind the same origin. Authenticate the trestel.v1 WebSocket, bind actor and room from membership and recheck access on writes. Load the last snapshot and subsequent edits. Mount Monaco with y-monaco against the seeded Y.Text.

2. Implement initial state, sync, edit, ack, presence and event messages. Restore persisted text on full page refresh. Spec 10 adds in-tab offline recovery. Validate a bounded candidate update on a copy before committing. Persist each accepted edit by room, actor and request UUID before broadcasting. On repeated delivery acknowledge the existing sequence. Keep awareness ephemeral and bind undo to local origins.

3. Give the editor the largest pane, show cursor names with distinct colors, label pending and acknowledged changes, support keyboard escape and dispose resources on navigation. Forward committed room events from other processes and disable input when the room ends.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Test two independent clients editing the same position, local undo, repeated frames and a gateway restart. Both converge to the same text and log one event per accepted edit.

- [ ] Reject forged actors, unsupported roots, over-limit documents, unauthorized origins and post-End writes. Check the guest receives no owner event payload.

## Try it yourself

1. Join a live room in two browser profiles. Type in the same function from each, then undo in one. Verify the other person’s changes remain.

2. Refresh a profile and end the interview from the owner side. Both editors should retain the shared text and become read-only.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain how Yjs merges concurrent text while the server sequence records replay order. Trace a keystroke through acknowledgment. Point to the relevant code and explain one trade-off.

Next in sequence is [10 Reconnection and immutable revisions](10-reconnect-checkpoints.spec.md).
