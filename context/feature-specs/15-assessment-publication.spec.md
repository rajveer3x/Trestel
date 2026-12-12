# 15 Validate and publish custom assessments

An interviewer can validate an authored solution against all fixtures, publish a stable version and use it for an interview.

**Build order** — [14 Public and hidden grading](14-grading.spec.md)

**Milestone and requirements** — M4 R1 R4 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [HTTP guide](../../docs/engineering/api.md), [Data model](../../docs/engineering/database.md), [Protocols and diagrams](../../docs/engineering/system.md), [Screen layouts](../../docs/engineering/ui.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/assessments/{assessmentId}/validate`, `GET /v1/assessments/{assessmentId}/validations/{validationId}`, `POST /v1/assessments/{assessmentId}/publish`.

1. Add the validation dispatch, grader path and polling UI. Pin editVersion, runtime digest and approved limits. Run the author’s private reference source through the same isolated runner. Recheck the edit version before reading and writing. Obsolete work cannot validate changed content.

2. Require complete question text, constraints, one integer-output JSON task, a nonempty reference, four unique anchors, duration and 2–12 cases with both visibilities. Show malformed JSON and failing fixture position privately. Distinguish unavailable infrastructure from an invalid assessment.

3. Publish under lock using a passed validation for the current owner, edit and image. Freeze version and cases together. Handle repeated publish clicks idempotently for the same validation, refresh version selection and let the owner start a new room. Preserve existing room versions after later edits.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Test missing anchors, bad references, injected markup, timeouts, unsupported output and stale validation. Race two publishers and verify a single publication for the validation.

- [ ] Publish v1, edit, validate and publish v2. Open both room projections and compare starter, version and cases. Inspect guest payloads for the reference source.

## Try it yourself

1. Copy the seed task into a draft with an intentionally wrong expected value. Choose Validate. Fix the indicated case, validate again and publish.

2. Create an interview from that version, change the draft and reopen the room. Confirm its assignment is unchanged and republishing requires fresh validation.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain why a successful reference run is tied to both the exact draft and runtime. Discuss what testing a reference cannot prove about an ambiguous question. Point to the relevant code and explain one trade-off.

Next in sequence is [16 Run, submit and inspect results in the room](16-run-and-history.spec.md).
