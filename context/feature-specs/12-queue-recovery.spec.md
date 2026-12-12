# 12 Outbox delivery, worker leases and recovery

A crash or duplicate delivery can cause another attempt while each submission keeps one authoritative outcome.

**Build order** — [11 Durable submission requests and status](11-submissions.spec.md)

**Milestone and requirements** — M3 R4 R7 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Protocols and diagrams](../../docs/engineering/system.md), [Data model](../../docs/engineering/database.md), [Threat model](../../docs/engineering/security.md).

1. Implement the outbox relay, BullMQ consumers and reconciliation loop. Use the dispatch UUID for repeat publication and a new dispatch UUID for an intentional retry. Get capacity before claiming jobs. Keep Redis traffic to references. Make dispatch idempotent across relay crashes and recover queue loss.

2. Use the protocol’s 15-second lease, 5-second renewal, attempt fencing, global three-attempt cap, backoff and restricted failure handling. Guard queued bookkeeping against races with an early claim. Apply the prescribed lock order. Terminal state and result event commit together.

3. Define a Runner interface and dependency-injected controlled adapter for tests only. The application must report execution unavailable until a verified runner is configured. Support graceful drain and metrics for missing, retried and stale work.

## Acceptance checks

- [ ] Simulate loss after enqueue, expired attempts, stale results, out-of-order bookkeeping and duplicate terminal jobs. Assert a unique outcome, terminal event and no state regression.

- [ ] Stop Redis, restore it and reconcile. Exhaust retries for an infrastructure error. A candidate verdict including timeout finishes after one attempt.

## Try it yourself

1. Start database and Redis. Run the new `pnpm test:recovery`. Follow a submission’s two attempt IDs and observe the expired attempt’s rejected write.

2. Run its queue-outage scenario and inspect pending, recovered and completed counts. Check that the test adapter is unavailable from ordinary application startup.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain the outbox gap, why delivery can repeat and why uniqueness alone cannot keep an expired worker from winning. Point to the relevant code and explain one trade-off.

Next in sequence is [13 Linux sandbox and supervisor](13-isolated-runner.spec.md).
