# 20 Job description to reviewed assessment

Draft an assessment from a job description and put every generated change under interviewer control.

**Build order** — [19 Free-tier AI integration and evidence validation](19-copilot-service.spec.md)

**Milestone and requirements** — M6 R1 R6 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Copilot prompts and evaluation](../../docs/engineering/ai.md), [Output schema](../../docs/engineering/copilot.schema.json), [Screen layouts](../../docs/engineering/ui.md), [HTTP guide](../../docs/engineering/api.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/assessments/{assessmentId}/blueprint`, `POST /v1/assessments/{assessmentId}/question`.

1. Add an optional Prepare with AI route within assessment authoring. Collect a redacted role description, level and minutes. Create or reuse a saved owner draft before requesting the blueprint. Show skill names, objectives and editable time allocations, enforcing the selected total.

2. After the owner reviews the plan, request a question for that assessment using the approved version. Validate constraints, examples, test ideas and unique rubric anchors. Show a comparison with the current draft. Apply only selected changes after confirmation and protect edits made while generation was running.

3. Let the owner add a private reference and hidden fixtures, then use the same validation and publication path as manual authoring. Save acceptance, edit or dismissal. Recover pending generation on reload. Preserve manual authoring and previous text on provider failure.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Reject foreign or unreviewed blueprint IDs, invalid minutes and malformed examples. Test stale responses, double applies, prompt injection and hidden data exclusion.

- [ ] Generate from a synthetic role using the free adapter, adjust one suggestion, validate on the isolated runner and publish. Verify generation alone creates no publication.

## Try it yourself

1. Start a new assessment, paste a short fictional backend role and choose 30 minutes. Review the proposed allocation, edit it and request a question.

2. Dismiss a suggestion and confirm your draft survives. Apply another, try publishing with missing fixtures and inspect the validation guidance.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Trace the approved plan into the draft. Explain why generated examples and a reviewer’s reference implementation serve different purposes. Point to the relevant code and explain one trade-off.

Next in sequence is [21 Adaptive follow-ups and code explanations](21-live-copilot.spec.md).
