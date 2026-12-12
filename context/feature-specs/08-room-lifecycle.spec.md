# 08 Start, timing and end of interview

Both participants see one authoritative room state and countdown across refreshes.

**Build order** — [07 Private invitation and candidate lobby](07-invitations.spec.md)

**Milestone and requirements** — M2 R2 R3 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Protocols and diagrams](../../docs/engineering/system.md), [Screen layouts](../../docs/engineering/ui.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/rooms/{roomId}/start`, `POST /v1/rooms/{roomId}/end`, `GET /v1/rooms/{roomId}/problem`.

1. Add owner Start when the guest is present, a confirmed End action, visible room state and guest waiting screen. Implement transitions lobby → live → ended, same-state retries, a server-calculated deadline and a restart-safe expiry sweep. Close mutation windows against server time even before a delayed sweep runs.

2. Introduce the room event writer. Allocate sequence numbers under the room lock. Initialize the single shared text root from starter code once, store a start event and initial Yjs snapshot, then expose the role-safe problem. At close freeze the last accepted state and append End plus snapshot.

3. Display the problem, constraints, examples and limits in a resizable room shell. Derive time from server timestamps. Refresh state after tab suspension. Allow previously accepted work to finish and label the ended view read-only.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Check early access, missing guest, candidate Start/End, duplicate transitions, countdown across reload, deadline expiry under a fake clock and restarted cleanup.

- [ ] Race End against a mutation. Assert only changes committed before closure are visible. Verify a single Start and End event and a usable initial snapshot.

## Try it yourself

1. Join as both roles. Start from the owner window, refresh the guest page and compare remaining time and problem statements.

2. Cancel End once, then confirm it. Reload both windows and verify the room stays closed and the candidate has no owner controls.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Walk through the room lock and server deadline. Explain why a browser countdown cannot enforce a submission cutoff. Point to the relevant code and explain one trade-off.

Next in sequence is [09 Live Monaco editor and peer presence](09-collaborative-editor.spec.md).
