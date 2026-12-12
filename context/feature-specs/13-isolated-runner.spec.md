# 13 Linux sandbox and supervisor

Execute a single bounded JavaScript case inside a disposable sandbox on a separate Linux environment.

**Build order** — [12 Outbox delivery, worker leases and recovery](12-queue-recovery.spec.md)

**Milestone and requirements** — M4 R4 R7 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Threat model](../../docs/engineering/security.md), [Protocols and diagrams](../../docs/engineering/system.md), [Deployment and benchmarks](../../docs/engineering/deployment.md).

1. Provision a reproducible local Linux VM or isolated Linux host using existing hardware. Keep host shares, personal files, control sockets and app secrets out. Install and verify the pinned sandbox runtime and compatible Node image. Give only the trusted supervisor runtime control. Document architecture and resource checks.

   Use the exact image index digest from the [Feature 02 seed manifest](../../packages/db/seed/manifest.json) for the seeded assessment. Verify the index digest and the Linux platform manifest it selects in runner preflight before accepting execution.

2. Implement the private mutually authenticated case and cancellation protocol. Accept only a fixed policy, matching digest, bounded source, one input and deadline. Enforce the full security reference inside and outside the sandbox. Stream bounded output, classify exit causes and clean up the whole instance on every path.

3. Build runtime preflight and a watchdog independent of the grader. Add an orphan sweeper keyed by attempt and deadline. Return unavailable if any required isolation control fails. Provide inspector logs with IDs, effective limits and teardown state, free of submitted content.

## Acceptance checks

- [ ] On the actual Linux environment exercise successful output, a bounded infinite loop, memory, output, PID, network, filesystem and cleanup probes. Check a fresh neighboring run after each. Measure startup separately.

- [ ] Reject an untrusted client, unavailable runtime, wrong image and unsupported policy. Stop the supervisor mid-case and confirm independent cleanup. Record a blocker if the real host is missing.

## Try it yourself

1. Run the documented `pnpm runner:doctor` and inspect architecture, sandbox runtime, image digest and effective limits. Then run `pnpm runner:verify` on the isolated test environment.

2. Find the deadline verdict and the subsequent passing case. Inspect the final orphan count and disable the test runtime to verify refusal before restoring it.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Draw the trust boundary between grader, supervisor and candidate program. Explain why a CPU quota and a wall-clock deadline solve different problems. Point to the relevant code and explain one trade-off.

Next in sequence is [14 Public and hidden grading](14-grading.spec.md).
