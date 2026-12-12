# 25 Fair scheduling, scaling and failure drills

Demonstrate how interactive runs and collaborative edits behave while a batch backlog drains and workers fail.

**Build order** — [24 Live operations and tracing](24-observability.spec.md)

**Milestone and requirements** — M7 R7 R8 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Protocols and diagrams](../../docs/engineering/system.md), [Deployment and benchmarks](../../docs/engineering/deployment.md), [Threat model](../../docs/engineering/security.md).

1. Provide a local synthetic-only workload CLI locked to disposable data. Implement separate live and batch admission, per-room concurrency caps, weighted 4-to-1 shared capacity, and one reserved live slot when multiple workers exist. Keep a FIFO baseline for measurement. Never let browser input set priority.

2. Build the benchmark in the deployment reference with two-client measurements, a real runner and controlled worker loss. Include a lightweight smoke profile and a full profile, resource checks, clean abort and repeatable teardown. Measure one, two, four and eight consumers when capacity permits.

3. Save machine-readable raw samples and a readable report including run IDs, hardware, versions, fixture mix, offered load, accepted requests, failures, losses, queue drain, p50/p95/p99, retries, stale results and orphans. Mark unsupported configurations and investigate misses with traces.

## Acceptance checks

- [ ] With both classes continuously waiting, prove shared slots start a batch item after at most four interactive starts. Test single-worker progress, multiple consumers and per-room fairness. Verify an expired lease never duplicates a result.

- [ ] Separately verify a held backlog of 1,000 distinct jobs and an unpaused burst while editing. Reconcile every job to an outcome, rejection or explicit outstanding state. Report actual performance against targets.

## Try it yourself

1. Run `pnpm bench:smoke` and open /ops as operator. Watch the batch backlog rise, keep editing a live room and inspect the worker-loss marker.

2. Run `pnpm bench:full` in the isolated load environment and open the report. Compare peer visibility, oldest batch wait and throughput across worker counts. Identify the limiting resource.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain queue depth versus active execution, the fairness trade-off of reserving capacity and why scaling several processes on one host cannot prove multi-host speedup. Point to the relevant code and explain one trade-off.

Next in sequence is [26 Reproducible deployment, backups and rollback](26-deployment.spec.md).
