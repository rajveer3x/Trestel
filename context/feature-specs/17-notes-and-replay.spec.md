# 17 Private notes, timeline and revision comparison

An owner can record assistance during the interview and later inspect the code and results at that exact moment.

**Build order** — [16 Run, submit and inspect results in the room](16-run-and-history.spec.md)

**Milestone and requirements** — M5 R5 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Screen layouts](../../docs/engineering/ui.md), [Protocols and diagrams](../../docs/engineering/system.md), [Data model](../../docs/engineering/database.md), [HTTP guide](../../docs/engineering/api.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/rooms/{roomId}/notes`, `POST /v1/rooms/{roomId}/notes`, `GET /v1/rooms/{roomId}/snapshot`, `GET /v1/rooms/{roomId}/events`, `GET /v1/rooms/{roomId}/revisions/{revisionId}`.

1. Add an owner-only notes drawer with timestamp, selected event, text, save status and resilient unsaved draft. Anchor each note to a valid room event and append an owner-only note event. Keep private requests, caches and socket data separate from the shared document.

2. Build /rooms/:roomId/review with a scrubber, keyboard steps, play/pause, event filters and links to notes, hints, submissions and results. Restore the latest snapshot through the selected sequence, apply later changes in order, verify hashes and mark gaps. Cancel outdated reads when scrubbing rapidly.

3. Show actor labels and side-by-side or inline Monaco diff for any two revisions. Avoid future results at earlier points. Permit deep links to authorized events and a return to the prior review position. Keep replay read-only and bound memory use for a long session.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Reconstruct 101+ edits across disconnect, private gaps, a hint and a late result. Match every saved digest. Corrupt a test snapshot and verify visible recovery or a labeled gap.

- [ ] Try a guest request for notes and review, inspect its event feed and test a foreign-room deep link. Verify note recovery after network failure and keyboard seeking.

## Try it yourself

1. Save a private hint after a failed run, repair the program, run again and End. Open Review, click the hint, then compare the two revisions.

2. Seek before the second result and confirm it is absent. Try the review link as the guest and confirm the note is inaccessible.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain the storage versus seek-time trade-off of snapshots and why a filtered sequence can legitimately contain gaps. Point to the relevant code and explain one trade-off.

Next in sequence is [18 Structured rubric and final evaluation](18-manual-review.spec.md).
