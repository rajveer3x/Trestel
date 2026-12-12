# 24 Live operations and tracing

An operator can distinguish collaboration latency, queue delay, execution cost and AI availability without reading interview content.

**Build order** — [23 Access audit, retention and deletion](23-privacy-and-security.spec.md)

**Milestone and requirements** — M7 R7 R8 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Screen layouts](../../docs/engineering/ui.md), [Protocols and diagrams](../../docs/engineering/system.md), [Threat model](../../docs/engineering/security.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `GET /v1/ops/metrics`.

1. Propagate trace context from HTTP through dispatch, attempt and result. Instrument queue depth and age per class, worker heartbeat, completions, retries, timeout causes, cleanup, API latency, AI availability and peer visibility. Use bounded labels and a private authenticated collector. Separate synthetic browser measurements from server delivery times.

2. Implement the aggregate metrics API and protected /ops. Use aligned time windows for rate, depth, active workers and peer p95. Keep the ordinary metrics feed available to the operator and restrict load generation to isolated test data. Add local Prometheus and Grafana configuration or equivalent local collection and document window definitions. Add markers for controlled drills. Expose no load controls over public HTTP.

3. Report time window, sample count and freshness. Render missing values as No samples and mark stale feeds. Add threshold alerts for absent workers, runaway queue age, cleanup failures and a broken room service. Link the operator to a recovery instruction for each.

For every visible change, inspect the actual screen at desktop and narrow widths. Test keyboard navigation and an error state. Include the exact route in your handoff.

## Acceptance checks

- [ ] Compare dashboard totals with a known synthetic run and inspect one trace across service boundaries. Stop a worker, disconnect the collector and verify degraded then recovered states.

- [ ] Test authorization, escaped output and empty history. Scan labels, traces and chart responses for a unique source, alias, private note and token canary.

## Try it yourself

1. Sign in as the operator, open /ops and run the synthetic workload command added here. Compare queue depth with completion rate as work drains.

2. Pause the metrics collector. Verify stale data is labeled and a guest cannot open /ops. Restore it and watch samples resume.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain how a queue can grow while editing stays fast. Distinguish a percentile, a rate and a point-in-time count. Point to the relevant code and explain one trade-off.

Next in sequence is [25 Fair scheduling, scaling and failure drills](25-scheduling-benchmarks.spec.md).
