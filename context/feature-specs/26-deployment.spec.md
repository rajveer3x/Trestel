# 26 Reproducible deployment, backups and rollback

Operate a complete ₹0 installation on existing hardware with a verified restore and rollback path.

**Build order** — [25 Fair scheduling, scaling and failure drills](25-scheduling-benchmarks.spec.md)

**Milestone and requirements** — M8 R2 R7 R8 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Deployment and benchmarks](../../docs/engineering/deployment.md), [Threat model](../../docs/engineering/security.md), [Protocols and diagrams](../../docs/engineering/system.md).

1. Package web, API, collaboration, relay, grader, copilot and supporting services using pinned images and separate identities. Provide an authenticated HTTPS/WSS reverse proxy, local hostname, persistent volumes, health checks, log rotation and start, stop, status and drain commands. Keep the runner in the separate Linux environment.

2. Write an operator runbook for a local installation and a trusted second device. Include private certificate trust, firewall policy, provisioning owners, key rotation, Groq Free or disabled mode, quotas, updates, recovery and shutdown. Implement a preflight that rejects an unsafe runner, exposed data service or unexpected paid configuration.

3. Create CI checks for contracts, accessibility, migrations, build and integration. Run isolation checks on a designated controlled host. Rehearse an encrypted backup, fresh restore with deletion reconciliation and rollback to compatible images. Document recovery time and data loss observed.

## Acceptance checks

- [ ] Start from a clean copy with example configuration and privately supplied secrets. Reboot, reconnect from another device over HTTPS and verify a real isolated run. Confirm no public database, Redis, runner, model secret or runtime socket.

- [ ] Deploy a deliberately unhealthy test image in a disposable installation. Recover the prior release and restore an encrypted database copy. Check memberships, hashes, deletion receipts and zero duplicate results.

## Try it yourself

1. Follow the new installation guide from its prerequisites. Run `pnpm deploy:doctor` and open the printed HTTPS address from a trusted second browser or device.

2. Run `pnpm recovery:rehearse` on disposable volumes. Check the restored review and the report showing that a deleted interview stayed deleted.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain which machine owns each service, why credentials and networks differ, and the availability limits of an installation on existing hardware. Point to the relevant code and explain one trade-off.

Next in sequence is [27 Complete interview and release acceptance](27-release-verification.spec.md).
