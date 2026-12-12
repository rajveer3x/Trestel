# 22 Evidence-linked draft notes and AI evaluation

Review AI-drafted observations beside the exact evidence and measure whether those claims hold up.

**Build order** — [21 Adaptive follow-ups and code explanations](21-live-copilot.spec.md)

**Milestone and requirements** — M6 R5 R6 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Copilot prompts and evaluation](../../docs/engineering/ai.md), [Output schema](../../docs/engineering/copilot.schema.json), [Screen layouts](../../docs/engineering/ui.md), [Data model](../../docs/engineering/database.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `POST /v1/rooms/{roomId}/suggestions`, `POST /v1/drafts/{draftId}/actions`, `PUT /v1/rooms/{roomId}/review`.

1. Add Draft notes to ended-room review. Build a consented chronological packet of revisions, public outcomes and authorized notes with explicit hint attribution. Include the published rubric and a cutoff sequence. Summarize long sessions with bounded sampling that preserves failures and relevant fixes.

2. Render four dimensions with observation, inference or insufficient-evidence labels. Link each citation to replay. Preserve original text, human replacement and dismissal. Transfer accepted text into an editable rationale only after reviewer action. Keep ratings, finalization and version checks manual.

3. Build the evaluation harness and labeled cases in the AI reference. Add disjoint development and held-out cases. Produce a local report with support, missed evidence, abstention, forbidden outputs, latency and usage. Pin prompt and model versions. Record live evidence separately from deterministic contract tests.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Exercise a valid but irrelevant citation, a fabricated event, a hinted solution, missing evidence and a corrected run. Block foreign or future citations and test review conflict recovery.

- [ ] Run at least 30 synthetic sessions, review claims against ground truth and report counts and uncertainty. Keep the measured quality visible even if below target. Confirm model failure leaves manual review complete.

## Try it yourself

1. End an interview with a failed and repaired run. Generate draft notes, open two evidence links, edit one observation and dismiss another. Check that ratings remain yours to set.

2. Run `pnpm eval:copilot` on the recorded synthetic set and locate a missed or unsupported example, or inspect the denominator if none were found.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain citation validity versus actual support, the risk of abstaining on every case and how a human edit is preserved. Point to the relevant code and explain one trade-off.

Next in sequence is [23 Access audit, retention and deletion](23-privacy-and-security.spec.md).
