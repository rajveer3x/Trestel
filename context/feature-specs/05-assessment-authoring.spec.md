# 05 Assessment library and question editor

Create, edit and resume an assessment with examples, hidden cases and a four-dimension rubric.

**Build order** — [04 Sign-in, sessions and authorization](04-authentication.spec.md)

**Milestone and requirements** — M1 R1 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Data model](../../docs/engineering/database.md), [Screen layouts](../../docs/engineering/ui.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/assessments`, `POST /v1/assessments`, `GET /v1/assessments/{assessmentId}`, `PUT /v1/assessments/{assessmentId}`, `GET /v1/assessments/{assessmentId}/versions`.

1. Implement owner-scoped library routes /assessments, /assessments/new and /assessments/:id. Provide search over loaded entries, pagination, draft status, last-saved time, empty state and a New assessment action. Expose published version IDs and numbers through an owner-only version listing. Check the response against VersionPage and enforce ownership before pagination.

2. Build the editor with prompt, constraints, duration, starter, private reference source, public and hidden case editors, rubric anchors and a candidate preview. Normalize JSON strings only at the boundary. Distinguish incomplete drafts from malformed values and preserve unsaved edits on validation errors.

3. Save against editVersion. Present a conflict view with reload and copy-local-text options. Render preview through the same safe public projection as the candidate view. Keep custom publication gated on the real validation flow in spec 15.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Save and reload all fields, test pagination and race two tabs. One edit wins and the stale write returns 409 without overwriting it.

- [ ] Verify isolation between owners, escaped HTML and byte bounds. Preview contains only public examples, constraints, starter and hidden count.

## Try it yourself

1. Open Assessments → New assessment. Enter a task and add one public and one hidden case. Save, reload and open Candidate preview.

2. Change the title in two tabs. Save one and then the other. Verify the conflict message preserves the second draft and hides the private case in preview.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain the difference between editVersion and a published version. Show how a single public projection protects hidden fixtures. Point to the relevant code and explain one trade-off.

Next in sequence is [06 Interview dashboard and room creation](06-interview-workspace.spec.md).
