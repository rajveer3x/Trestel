# 27 Complete interview and release acceptance

Verify the complete product from a fresh installation through a finalized review, using the delivered user interfaces.

**Build order** — [26 Reproducible deployment, backups and rollback](26-deployment.spec.md)

**Milestone and requirements** — M8 R1 R2 R3 R4 R5 R6 R7 R8 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Deployment and benchmarks](../../docs/engineering/deployment.md), [Screen layouts](../../docs/engineering/ui.md), [Copilot prompts and evaluation](../../docs/engineering/ai.md), [Threat model](../../docs/engineering/security.md), [Protocols and diagrams](../../docs/engineering/system.md), [HTTP guide](../../docs/engineering/api.md).

1. Create a repeatable end-to-end suite, a human walkthrough and a release evidence index. Start on clean volumes with the real runner. Provision an owner and operator. Generate and edit an assessment from a fictional role, add fixtures and reference code, validate, publish, create a room and invite a candidate.

2. Use separate browser contexts. Check simultaneous typing, reconnect, a real timeout, a repair, a full submit, a hint, a grounded follow-up and a result arriving after End. Walk replay and diffs, verify citations, edit a draft note and finalize a human rubric. Reload in a fresh session and verify isolation from a second owner and the guest.

3. Repeat the manual path with AI declined and exercise a provider outage. Incorporate recovery, load, security, responsive UI, restore and cleanup reports. Publish local setup and troubleshooting instructions. Tie every R1–R8 outcome to evidence, observed limits and a reproducible command.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Run `pnpm test:release` from the documented fresh-install path. Require real PostgreSQL, Redis, WebSockets, sandbox and a consented synthetic Groq Free call for the integrated AI path. List unavailable dependencies as outstanding and preserve successful independent checks.

- [ ] Re-run with fresh IDs and stale tabs. Check one outcome per completed submission, zero leaked private markers, repeatable replay, exactly one final review and working access after restart. Resolve functional failures before sign-off. List benchmark misses as measured gaps.

## Try it yourself

1. Follow the shipped walkthrough without database edits. As interviewer, choose a published task and invite a second browser. As candidate, run, repair and submit. End, replay and finalize.

2. Reopen the review after restart, verify its links and try the same URL as the candidate. Open the release evidence index and match each product requirement to a recorded check.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Give a single end-to-end explanation from invite to final rubric, including trust boundaries, the failure you recovered from, measured performance and remaining limits. Point to the relevant code and explain one trade-off.

Close the release only with recorded evidence for every required path.
