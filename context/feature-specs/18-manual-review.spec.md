# 18 Structured rubric and final evaluation

The interviewer can complete the whole evaluation manually and preserve a versioned, evidence-linked final review.

**Build order** — [17 Private notes, timeline and revision comparison](17-notes-and-replay.spec.md)

**Milestone and requirements** — M5 R5 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Screen layouts](../../docs/engineering/ui.md), [Data model](../../docs/engineering/database.md), [HTTP guide](../../docs/engineering/api.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/rooms/{roomId}/review`, `PUT /v1/rooms/{roomId}/review`.

1. Render the published anchors for correctness, termination, complexity and testing. Provide unobserved, emerging, demonstrated and strong choices, rationale, evidence picker and links back to the timeline. Let the reviewer record hints and distinguish incomplete evidence from a poor result.

2. Save append-only draft versions with expectedVersion and relational evidence links. Reconcile stale writes with a visible comparison preserving local text. Verify cited events belong to the room, resolve and support the selected moment. Require evidence for observed ratings and a reason for unobserved ones.

3. Finalize only after End, with four unique dimensions and resolved runs or a written gap. Present an explicit confirmation, lock further edits and expose final state on the owner dashboard. Leave ratings to the human. Omit aggregate score and hiring verdict.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Complete review with AI disabled. Test stale tabs, unknown evidence, duplicate dimensions, missing rationales, unfinished runs, double finalization and all guest attempts.

- [ ] Reload a finalized review in a new owner session. Check immutable history, working replay links and accurate status. Verify an outstanding result cannot silently rewrite the review.

## Try it yourself

1. Open an ended room, attach a result to Correctness, mark a missing explanation unobserved and save a draft. Reload and revisit its evidence.

2. Attempt to finalize with a missing dimension. Complete the form, confirm finalization and check that a second tab cannot overwrite the final review.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain optimistic concurrency, the unique final-review constraint and why missing evidence has its own rating. Point to the relevant code and explain one trade-off.

Next in sequence is [19 Free-tier AI integration and evidence validation](19-copilot-service.spec.md).
