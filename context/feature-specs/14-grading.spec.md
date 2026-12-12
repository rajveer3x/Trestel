# 14 Public and hidden grading

Turn a saved revision into a reproducible verdict through the real isolated runner.

**Build order** — [13 Linux sandbox and supervisor](13-isolated-runner.spec.md)

**Milestone and requirements** — M4 R4 R7 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Protocols and diagrams](../../docs/engineering/system.md), [Threat model](../../docs/engineering/security.md), [Data model](../../docs/engineering/database.md), [HTTP guide](../../docs/engineering/api.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/submissions/{submissionId}`.

1. Wire the real grader to leased submissions and load the pinned version, limits and source. Run public cases first and hidden cases only for submit. Use one fresh sandbox per case and compare expected output in the trusted grader. Define the initial exercise contract as one JSON input and exactly one JSON integer output.

2. Enforce per-case and whole-attempt deadlines. Distinguish malformed output, wrong answer, runtime, memory, output and time limits from transport failures. Cancel on lost lease. Persist only bounded public diagnostics and aggregate hidden counts. Follow the public early-stop policy in the system reference.

3. Emit a linked result event and notify both clients via filtered events. Reuse the same projection for polling, history, replay and AI input. Prevent raw private outputs or per-case timing from entering logs, metrics or the client.

## Acceptance checks

- [ ] Exercise correct, wrong, malformed, timeout and infrastructure fixtures end to end. Verify public-only mode never reads hidden fixtures. Compare recorded source and image digest to the saved version.

- [ ] Use a program echoing private inputs or errors and inspect every outward surface for the canary. Confirm only a coarse hidden_failed verdict and counts remain. Repeat delivery and check one outcome.

## Try it yourself

1. Run the new `pnpm test:grading` on the isolated environment. Compare the public-only and full-suite totals for First occurrence.

2. Open the redaction result and the timeout case. Verify an output canary stays private and a runner outage is labeled as a service failure.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain why hidden inputs must reach the program one at a time, where expected answers stay, and which side channels still exist. Point to the relevant code and explain one trade-off.

Next in sequence is [15 Validate and publish custom assessments](15-assessment-publication.spec.md).
