# 21 Adaptive follow-ups and code explanations

Request a private question or explanation about a particular attempt without interrupting the candidate.

**Build order** — [20 Job description to reviewed assessment](20-ai-assessment.spec.md)

**Milestone and requirements** — M6 R6 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Copilot prompts and evaluation](../../docs/engineering/ai.md), [Screen layouts](../../docs/engineering/ui.md), [Output schema](../../docs/engineering/copilot.schema.json), [Threat model](../../docs/engineering/security.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/rooms/{roomId}/suggestions`, `GET /v1/drafts/{draftId}`, `POST /v1/drafts/{draftId}/actions`.

1. Add Ask a follow-up and Explain this run to the owner drawer. Require AI permission and a selected revision. Capture throughSeq, authorized public events, the current source excerpt and any relevant prior attempt. Anchor suggestions to the chosen revision. Keep the guest feed free of these requests and outputs.

2. Offer a short probing question, or public failure facts and a qualified complexity inference with evidence. Detect when an edit supersedes the snapshot. Mark stale drafts and let the owner refresh deliberately. Separate Use, Edit and Dismiss. A chosen question can be recorded as a hint after the interviewer actually asks it.

3. Show pending, missing evidence, unavailable, quota and revoked states inline. Rate-limit per owner and room. Avoid per-keystroke requests. On permission withdrawal, cancel pending jobs where possible and suppress late outputs.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Exercise a timeout followed by a successful revision. Verify the suggested question uses the correct interval and the explanation cannot infer asymptotic complexity from runtime alone.

- [ ] Change the buffer and withdraw consent while the response is pending. Check guest traffic, private drawers, stale state and the absence of hidden test details in provider input.

## Try it yourself

1. In a consented room select a timed-out run, request a follow-up and open its evidence link. Edit the solution and observe the stale indicator.

2. Turn AI off from the guest profile. Verify requests stop, the owner sees a clear status and both people can keep editing.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain why suggestions bind to an event window and how request timing affects privacy, quality and free-tier capacity. Point to the relevant code and explain one trade-off.

Next in sequence is [22 Evidence-linked draft notes and AI evaluation](22-ai-review.spec.md).
