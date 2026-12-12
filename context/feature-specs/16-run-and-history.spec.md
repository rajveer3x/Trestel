# 16 Run, submit and inspect results in the room

Both participants can trace each run to the exact source while continuing to edit.

**Build order** — [15 Validate and publish custom assessments](15-assessment-publication.spec.md)

**Milestone and requirements** — M4 R3 R4 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Screen layouts](../../docs/engineering/ui.md), [Protocols and diagrams](../../docs/engineering/system.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/rooms/{roomId}/submissions`, `GET /v1/rooms/{roomId}/submissions`, `GET /v1/submissions/{submissionId}`, `GET /v1/rooms/{roomId}/revisions/{revisionId}`.

1. Connect Run examples and candidate-only Submit solution to the checkpoint handshake. Mint one key per intentional action, preserve it across uncertain retries and offer retry with that same key. Disable only the affected actions while checkpointing, disconnected or closed. Keep the editor responsive during queueing.

2. Render an ordered results pane with pending state, queue wait, public diffs, resource verdicts, escaped bounded diagnostics and aggregate hidden counts. Mark earlier revisions clearly. Handle late or duplicated pushes by ID. Recover missed events through bounded polling and restore history on reload.

3. Build paginated history with a read-only source drawer and accessible return-to-editor action. Preserve the selected result when another finishes. Announce completion without stealing focus. Distinguish a candidate error from capacity or runner failure.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Run two revisions, finish them in reverse order, drop a push, reload and inspect source hashes. Delay the first response to verify a double click produces one job.

- [ ] Verify the candidate can submit and an owner cannot. Test a real timeout, continued typing, an escaped output string, 429 handling and narrow layouts.

## Try it yourself

1. Start First occurrence in two profiles. Run a program that prints -1, edit the buffer immediately and reopen the result. Compare its saved code to the current editor.

2. Submit the working solution, refresh and check public examples and hidden totals in History. Confirm the owner only has Run examples.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Trace one click across the socket, API, queue, grader and result view. Explain how the UI prevents a late result from being attributed to new code. Point to the relevant code and explain one trade-off.

Next in sequence is [17 Private notes, timeline and revision comparison](17-notes-and-replay.spec.md).
