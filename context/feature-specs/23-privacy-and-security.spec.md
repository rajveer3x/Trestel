# 23 Access audit, retention and deletion

Close access immediately on deletion and verify private content stays within its intended boundary.

**Build order** — [22 Evidence-linked draft notes and AI evaluation](22-ai-review.spec.md)

**Milestone and requirements** — M7 R2 R5 R6 R7 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Threat model](../../docs/engineering/security.md), [Data model](../../docs/engineering/database.md), [Protocols and diagrams](../../docs/engineering/system.md).

Use the [OpenAPI contract](../../docs/engineering/openapi.json) for `DELETE /v1/rooms/{roomId}`.

1. Add owner-only room deletion with a scoped confirmation. Tombstone the room, revoke guest access, invalidate caches and sockets, stop pending work and fence late events or provider responses. Preserve the owner’s unrelated interviews and reusable assessment versions.

2. Implement a restart-safe purge job for expired rooms and synthetic fixtures. Traverse dependencies in the documented order, clean queues and artifacts, remove orphan guest identities, persist minimal deletion receipts and reapply them on backup restore. Document retention, AI processing and residual backup lifetime.

3. Run the threat-model checks across HTTP, WebSockets, UI caches, logs, metrics, runner, provider and backup flows. Add bounded admission, security headers, redaction and role tests where coverage is incomplete. Record evidence and remaining risk in the security guide.

## Acceptance checks

- [ ] Delete a room with a live guest and a pending result. Admit no subsequent reads or writes. Interrupt purge halfway and retry. Verify no resurrection after restoring a disposable test snapshot and no retained identifiers in telemetry. Spec 26 extends this to a packaged encrypted backup.

- [ ] Run the whole role matrix with two owners, two guests and an operator. Check expiry with a fake clock, log canaries and a denied runtime preflight on the actual runner.

## Try it yourself

1. Create two throwaway rooms and delete one while its guest is connected. Check that the guest loses access and the second room remains usable.

2. Run the new `pnpm test:privacy` against synthetic records. Inspect the deletion, restore and redaction reports.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain why immediate revocation and eventual physical deletion are separate, including what can persist in backups or provider systems. Point to the relevant code and explain one trade-off.

Next in sequence is [24 Live operations and tracing](24-observability.spec.md).
