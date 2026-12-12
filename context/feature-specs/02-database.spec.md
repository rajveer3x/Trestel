# 02 Migrations, data ownership and seed

Recreate a consistent database and one reusable reference assessment without editing rows by hand.

**Build order** — [01 Workspace, API and local services](01-foundation.spec.md)

**Milestone and requirements** — M0 R1 R2 in the [project overview](../project-overview.md).

## Implementation brief

Read [AGENTS.md](../../AGENTS.md) and its six context files. Check prior work against the [tracker](../progress-tracker.md). Implement this feature in the existing project, including the tests and user-facing verification below. Use the ₹0 configuration. Stop at this spec’s boundary after the handoff.

Use [Data model](../../docs/engineering/database.md), [SQL baseline](../../docs/engineering/schema.sql), [Threat model](../../docs/engineering/security.md).

1. Create packages/db with a migration ledger, connection pools, transaction helper and domain repositories. Convert the supplied baseline into ordered migrations. Use a privileged migration identity and narrower application, room, grader, copilot and cleanup identities. Avoid loading a second copy of the baseline on restart.

2. Implement pnpm db:migrate, db:status and db:seed. Seed two synthetic owners, an operator and a reviewed First occurrence assessment with a 30-minute version, four rubric anchors and a JavaScript starter. Record an approved runtime image digest in the seed manifest and require spec 13 to verify that exact digest before execution. Keep private fixtures in the grader projection.

3. Seed public duplicates and a missing target, with hidden empty, one-element, negative and long duplicate inputs. Re-running seed must preserve other data. Provide a disposable test database and a rollback or restore procedure.

## Acceptance checks

- [ ] Repeat migration and seed on a fresh database and verify stable IDs, counts and seed version. Reject a fourth attempt, a foreign revision, another final review and duplicated outcomes.

- [ ] Verify role grants by connecting as each identity. Check a public projection for absence of expected hidden values and reference source. Confirm runtime roles cannot rewrite a published version.

## Try it yourself

1. Run `pnpm db:migrate`, `pnpm db:seed` twice and `pnpm db:status`. Expect one published seed and zero pending migrations.

2. Run the new `pnpm test:db` against its isolated database. Find the test proving a foreign-room reference fails and inspect the constraint named in the handoff.

## Required four-part handoff

Run the checks yourself. Record actual commands, outcomes, skipped checks and the next step in the [tracker](../progress-tracker.md). Use these four headings in your reply, even if a check is blocked.

1. **What we built** — Describe the new behavior in plain language and report which checks passed, failed or remain open.
2. **How you can check it yourself** — Turn the walkthrough above into exact commands or clicks using the implemented paths. Include setup, expected results, one failure case and how to restore normal operation.
3. **Which files changed** — List each actual created, edited, moved or deleted path and its responsibility. Include tests, configuration and documentation.
4. **Why we built it this way** — Explain composite foreign keys, per-room sequence allocation and why an application-level lookup alone cannot prevent concurrent duplicates. Point to the relevant code and explain one trade-off.

Next in sequence is [03 The shared interface and responsive shell](03-interface.spec.md).
